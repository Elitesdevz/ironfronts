import type { SimContext } from '../../sim-context';
import { applyCommand } from '../../commands';
import { producibleUnits } from '../../production';
import { BUILDINGS, buildOptions, buildableBuildings } from '../../construction';
import type { ArmyStack } from '../../units/army';
import { baseUnitId, unitType } from '../../units/unit-catalog';
import type { BuildingId } from '../../units/unit-types';
import type { WorldProvince } from '../../world-data';
import { wrappedDistance } from '../../geometry';
import { nearestNode } from '../../movement/graph';
import type { CountryState, PhysicalResource, ResourceBuildingId, UpkeepResource } from '../../game-state';
import { engineersAssignedTo } from '../../economy/resource-production';
import {
  BUILDING_FOR_RESOURCE, effectiveEngineerCount, RESOURCE_TIER_ENGINEER_CAP,
  RESOURCE_TIER_ENGINEER_MULTIPLIER,
} from '../../economy/resources';
import type { Assessment } from '../assessment';

/** Never let a province sit on more than this many queued units. */
const MAX_QUEUED_UNITS = 2;
/** A city this close to the front builds to fight, not to industrialise. */
const FRONTLINE_RADIUS = 1200;

interface EconomyAiSituation {
  countryId: number;
  armies: readonly ArmyStack[];
  cities: ReadonlyArray<{ province: WorldProvince }>;
}

/** Lightweight economic slice of the live AI, shared with long-running
 * balance simulations so those tests do not pay for combat-front assessment. */
export function stepAiEconomy(session: SimContext, countryIds?: readonly number[]): void {
  const selected = countryIds ? new Set(countryIds) : null;
  for (const country of Object.values(session.state.countries)) {
    if (country.controller !== 'ai' || (selected && !selected.has(country.id))) continue;
    const situation: EconomyAiSituation = {
      countryId: country.id,
      armies: Object.values(session.state.armies).filter((army) => army.ownerCountryId === country.id),
      cities: session.world.provinces.filter((province) => province.urban
        && session.state.provinceOwners[province.id] === country.id).map((province) => ({ province })),
    };
    workDeposits(session, situation);
    developResources(session, situation);
    produceUnits(session, situation);
  }
}

/** 3. Put one idle engineer stack on a useful renewable province resource. */
export function workDeposits(
  session: SimContext, situation: Pick<EconomyAiSituation, 'countryId' | 'armies'>,
): void {
  const country = session.state.countries[situation.countryId];
  const priorities = (['food', 'metal', 'oil', 'stone'] as PhysicalResource[]).sort((a, b) =>
    ((country.coverage?.[a as 'food' | 'metal' | 'oil'] ?? 1) - (country.coverage?.[b as 'food' | 'metal' | 'oil'] ?? 1)));
  const sites = session.world.provinces.flatMap((province) => {
    if (session.state.provinceOwners[province.id] !== situation.countryId) return [];
    const economy = session.state.provinceEconomies?.[province.id];
    if (!economy) return [];
    return priorities.flatMap((resource) => economy.baseProduction[resource] > 0
      ? [{ province, resource, economy }] : []);
  });
  if (!sites.length) return;
  for (const army of situation.armies) {
    if (army.order || army.status !== 'idle' || army.extractionAssignment !== null) continue;
    if (!army.units.some((group) => baseUnitId(group.typeId) === 'engineer' && group.count > 0)) continue;
    const incoming = army.units.filter((group) => baseUnitId(group.typeId) === 'engineer').reduce((sum, group) => sum + group.count, 0);
    const target = sites.map((site) => {
      const building = BUILDING_FOR_RESOURCE[site.resource];
      const tier = site.economy.resourceBuildings[building];
      const cap = RESOURCE_TIER_ENGINEER_CAP[tier];
      const assigned = engineersAssignedTo(session, site.province.id, site.resource);
      const marginal = (effectiveEngineerCount(assigned + incoming, cap) - effectiveEngineerCount(assigned, cap))
        * RESOURCE_TIER_ENGINEER_MULTIPLIER[tier];
      const coverage = site.resource === 'stone' ? 1 : country.coverage?.[site.resource] ?? 1;
      const distance = wrappedDistance(army.x, army.z, site.province.center[0], site.province.center[1], session.world.width);
      return { ...site, score: marginal * (2.2 - Math.min(1, coverage)) * (0.7 + site.economy.resourcePotential[site.resource])
        / (1 + distance / 2_500) };
    }).sort((a, b) => b.score - a.score)[0];
    if (!target || target.score <= 0.01) continue;
    const targetNode = nearestNode(session.graph, target.province.center[0], target.province.center[1]);
    applyCommand(session, army.graphNodeId === targetNode
      ? { type: 'extract', countryId: situation.countryId, armyId: army.id, resource: target.resource }
      : {
        type: 'moveArmy', countryId: situation.countryId, armyId: army.id,
        x: target.province.center[0], z: target.province.center[1],
      });
    return;
  }
}

/** Develop renewable rural sites before expanding the army. Marginal passive
 * output, engineer headroom, pressure, work, and total recipe burden all feed
 * the same score; queued prerequisites are already reflected by buildOptions. */
export function developResources(session: SimContext, situation: Pick<EconomyAiSituation, 'countryId'>): void {
  const country = session.state.countries[situation.countryId];
  if (!country) return;
  const candidates: Array<{ provinceId: number; buildingId: ResourceBuildingId; score: number }> = [];
  for (const province of session.world.provinces) {
    if (province.urban || session.state.provinceOwners[province.id] !== situation.countryId) continue;
    if ((session.state.constructionQueues[province.id]?.length ?? 0) >= 2) continue;
    const economy = session.state.provinceEconomies?.[province.id];
    if (!economy) continue;
    for (const option of buildOptions(session, province.id, situation.countryId)) {
      if (option.reason || !option.affordable || !['fields', 'quarry', 'mine', 'oilPump'].includes(option.id)) continue;
      const buildingId = option.id as ResourceBuildingId;
      const resource = ({ fields: 'food', quarry: 'stone', mine: 'metal', oilPump: 'oil' } as const)[buildingId];
      const recipe = BUILDINGS[buildingId].tiers[option.targetTier - 1];
      if (!recipe) continue;
      const priorPassive = [0, 2, 5, 12, 20, 32][option.targetTier - 1] ?? 0;
      const nextPassive = [0, 2, 5, 12, 20, 32][option.targetTier] ?? priorPassive;
      const pressure = resource === 'stone' ? 1 : 1 + (1 - (country.coverage?.[resource] ?? 1)) * 4
        + (country.shortages?.[resource]?.severity ?? 0) / 25;
      const costBurden = Object.values(recipe.cost).reduce((sum, value) => sum + (value ?? 0), 0) / 500;
      const score = (nextPassive - priorPassive + option.targetTier * 0.6)
        * (0.5 + economy.resourcePotential[resource]) * pressure / (recipe.work + costBurden);
      candidates.push({ provinceId: province.id, buildingId, score });
    }
  }
  const pick = candidates.sort((a, b) => b.score - a.score)[0];
  if (pick) applyCommand(session, { type: 'build', countryId: situation.countryId,
    provinceId: pick.provinceId, buildingId: pick.buildingId });
}

/** 4. One unit order per pass, at the most pressed city that can take it. */
export function produceUnits(session: SimContext, situation: EconomyAiSituation): void {
  const country = session.state.countries[situation.countryId];
  if (!country) return;
  const miners = situation.armies.filter((army) => army.units.some((group) => baseUnitId(group.typeId) === 'engineer' && group.count > 0)).length;
  for (const city of situation.cities) {
    const provinceId = city.province.id;
    if ((session.state.productionQueues[provinceId]?.length ?? 0) >= MAX_QUEUED_UNITS) continue;
    const options = producibleUnits(session, provinceId, situation.countryId);
    const pick = chooseUnit(country, options, miners);
    if (!pick) continue;
    const done = applyCommand(session, {
      type: 'produce', countryId: situation.countryId, provinceId, unitTypeId: pick,
    }).ok;
    if (done) return;
  }
}

/**
 * Cheap infantry is the staple; armour only once the metal really covers it.
 *
 * Funds/food thresholds sit at roughly 1.5-2x the unit's actual cost (see
 * unit-catalog.ts) — enough headroom that a passing gate always affords the
 * unit outright, without starving the AI the way a leftover 3-4x buffer sized
 * for the old, much cheaper costs would against the current, slower economy.
 * Metal/oil/manpower gates are untouched: those costs did not change.
 */
function chooseUnit(
  country: CountryState,
  options: readonly string[], miners: number,
): string | null {
  const stockpile = country.stockpile;
  const option = (family: string): string | undefined => options.find((id) => baseUnitId(id) === family);
  const sustainable = (unitId: string): boolean => {
    const upkeep = unitType(unitId).upkeep;
    return (['funds', 'food', 'metal', 'oil'] as UpkeepResource[]).every((resource) => {
      const projectedDemand = (country.upkeep?.[resource] ?? 0) + (upkeep[`${resource}PerHour` as keyof typeof upkeep] ?? 0);
      const deficit = projectedDemand - (country.income[resource] ?? 0);
      return deficit <= 0 || country.stockpile[resource] / deficit >= 72;
    });
  };
  const engineer = option('engineer');
  const mediumTank = option('medium-tank');
  const lightTank = option('light-tank');
  const artillery = option('artillery');
  const infantry = option('infantry');
  if (miners < 2 && engineer
    && stockpile.funds > 120 && stockpile.manpower > 80 && sustainable(engineer)) return engineer;
  if (mediumTank
    && stockpile.metal > 400 && stockpile.oil > 200
    && stockpile.funds > 3_600 && stockpile.food > 675 && sustainable(mediumTank)) return mediumTank;
  if (lightTank
    && stockpile.metal > 220 && stockpile.oil > 120
    && stockpile.funds > 2_000 && stockpile.food > 450 && sustainable(lightTank)) return lightTank;
  if (artillery
    && stockpile.metal > 200 && stockpile.funds > 220 && sustainable(artillery)) return artillery;
  if (infantry
    && stockpile.manpower > 120 && stockpile.funds > 400 && stockpile.food > 150 && sustainable(infantry)) return infantry;
  return null;
}

/** 5. Frontline cities build to fight; rear cities industrialise. */
export function buildIndustry(session: SimContext, situation: Assessment): void {
  for (const city of situation.cities) {
    const provinceId = city.province.id;
    if ((session.state.constructionQueues[provinceId]?.length ?? 0) >= 1) continue;
    const options = buildableBuildings(session, provinceId, situation.countryId);
    if (options.length === 0) continue;
    const frontline = city.threatStrength > 0 || (situation.frontTarget !== null
      && wrappedDistance(
        city.province.center[0], city.province.center[1],
        situation.frontTarget.center[0], situation.frontTarget.center[1], session.world.width,
      ) < FRONTLINE_RADIUS);
    const order: BuildingId[] = frontline
      ? ['barracks', 'ordnance', 'tankPlant', 'missileSite']
      : ['tankPlant', 'ordnance', 'barracks', 'missileSite'];
    const pick = order.find((id) => options.includes(id));
    if (!pick) continue;
    const done = applyCommand(session, {
      type: 'build', countryId: situation.countryId, provinceId, buildingId: pick,
    }).ok;
    if (done) return;
  }
}
