import {
  armyUpgradeQuote, extractionEligibility, computeArmyVisibility, projectArmyView,
  currentMovementLeg, remainingOrderTravelHours, legalRetreatPaths, UNIT_TYPES, BUILDINGS, buildOptions, producibleUnits,
  provinceResourceOutputBreakdown,
  buildEngineerAssignmentIndex, engineerAssignmentKey,
  unitProductionWorkRate,
  GAME_PACE,
  type GameState, type LandGraph, type WorldData
} from '@ironfronts/game-core';
import type { PlayerProjection, PublicCountry } from '@ironfronts/protocol';

import { orderRouteForClient, rallyRouteForClient, retreatExitsForClient, roadRouteForClient } from './projection-routes';

export { bearingLabel, orderRouteForClient, rallyRouteForClient, retreatExitsForClient, roadRouteForClient } from './projection-routes';
export { diffProjection } from './projection-delta';

export function projectFor(
  state: GameState, world: WorldData, graph: LandGraph, viewerCountryId: number,
  gameHoursPerRealSecond = 1 / 3_600, sampledAtEpochMs = Date.now(),
  debugPotential = false,
): PlayerProjection {
  const aliveCountries = new Set(Object.values(state.provinceOwners));
  const countries: Record<number, PublicCountry> = {};
  for (const country of Object.values(state.countries)) {
    countries[country.id] = {
      id: country.id,
      name: country.name,
      color: country.color,
      controller: country.controller,
      alive: aliveCountries.has(country.id),
    };
  }
  const ownProvince = (id: string): boolean => state.provinceOwners[Number(id)] === viewerCountryId;
  const privateMap = <T>(source: Record<number, T>): Record<number, T> => Object.fromEntries(
    Object.entries(source).filter(([id]) => ownProvince(id)),
  ) as Record<number, T>;
  const visibility = computeArmyVisibility(state, world, viewerCountryId);
  const armies = Object.fromEntries(Object.keys(state.armies).flatMap((armyId) => {
    const army = projectArmyView(
      state, world, viewerCountryId, armyId, visibility, gameHoursPerRealSecond,
    );
    if (!army) return [];
    const queue = army.own ? state.armies[army.id]?.queuedOrders : undefined;
    let projected: import('@ironfronts/protocol').ProjectedArmy = army.own ? { ...army, queuedOrders: queue?.map(order => ({ ...order })) ?? [], queuedOrderError: state.armies[army.id]?.queuedOrderError ?? null } : army;
    if (army.own) {
      const source = state.armies[army.id];
      projected = { ...projected, upgradeQuote: armyUpgradeQuote({state}, source), upgrade: source.upgrade ? { remainingHours: source.upgrade.remainingHours, totalHours: source.upgrade.totalHours } : null };
    }
    if (graph && army.own) {
      const eligibility = extractionEligibility({ state, world, graph }, army.id);
      projected = { ...projected, actions: { canExtract: eligibility.ok, extractionProvinceId: eligibility.provinceId ?? null,
        extractableResources: [...(eligibility.resources ?? [])],
        ...(eligibility.reason ? { extractReason: eligibility.reason } : {}) } };
    }
    if (graph && army.own && army.status === 'engaged') {
      projected = {
        ...projected,
        legalRetreatExits: retreatExitsForClient(
          legalRetreatPaths({ state, world, graph }, army.id), graph, world.width, army.x, army.z,
        ),
      };
    }
    // Full routes travel as stable edge references; the verified client world
    // package expands them without bloating every projection snapshot.
    if (graph && army.own) {
      const order = state.armies[army.id]?.order;
      const source = state.armies[army.id];
      const returnAnchor = source?.navalCrossing?.returningToAnchor
        ? { x: graph.nodeX[source.graphNodeId], z: graph.nodeZ[source.graphNodeId] } : undefined;
      const roadRoute = order && !source?.navalRoute?.length && !order.seaDestination && !returnAnchor
        ? roadRouteForClient(order, graph, source?.graphNodeId ?? -1, source?.edge) : null;
      const route = order && source?.navalRoute?.length ? [{x:army.x,z:army.z}, ...source.navalRoute.map(point=>({...point}))] : order && !roadRoute
        ? orderRouteForClient(order, graph, army.x, army.z, source?.edge, returnAnchor) : null;
      if (roadRoute || route) projected = {
        ...projected, ...(roadRoute ? { moveRoadRoute: roadRoute } : { moveRoute: route! }),
        moveIntent: order!.intent,
      };
    }
    if (graph && army.status !== 'unknown' && gameHoursPerRealSecond > 0) {
      const source = state.armies[army.id];
      const remainingTravelHours = source?.order && army.own
        ? remainingOrderTravelHours({ state, world, graph }, source) : null;
      if (remainingTravelHours !== null && Number.isFinite(remainingTravelHours)) {
        projected = {
          ...projected,
          arrival: {
            remainingMs: Math.max(0, remainingTravelHours / gameHoursPerRealSecond * 1_000),
            sampledAtEpochMs,
          },
        };
      }
      if (source?.navalCrossing
        && (source.status === 'embarking' || source.status === 'disembarking')) {
        projected = {
          ...projected,
          navalPhase: {
            kind: source.status,
            durationMs: GAME_PACE.movement.navalDwellHours / gameHoursPerRealSecond * 1_000,
            remainingMs: Math.max(0, source.navalCrossing.hoursRemaining / gameHoursPerRealSecond * 1_000),
            sampledAtEpochMs,
          },
        };
      }
      const leg = source ? currentMovementLeg({ state, world, graph }, source) : null;
      if (leg && leg.worldUnitsPerGameHour > 0) {
        const returnAnchor = source?.navalCrossing?.returningToAnchor
          ? { x: graph.nodeX[source.graphNodeId], z: graph.nodeZ[source.graphNodeId] } : undefined;
        const route = source?.navalRoute?.length ? [{x:source.x,z:source.z}, {...source.navalRoute[0]}] : returnAnchor ? [{ x: source!.x, z: source!.z }, returnAnchor]
          : !source!.order?.path.length && !source!.order?.seaDestination ? undefined
          : orderRouteForClient(
            { path: source!.order.path.length ? [source!.order.path[0]] : [],
              ...(source!.order.seaDestination && !source!.order.path.length
                ? { seaDestination: source!.order.seaDestination } : {}),
              ...(source!.order.path.length === 1 && source!.order.roadDestination
                ? { roadDestination: source!.order.roadDestination } : {}) },
            graph, source!.x, source!.z, source!.edge,
          ) ?? undefined;
        projected = {
          ...projected,
          motion: {
            sampledAtEpochMs, generation: state.clock.generation ?? 0,
            targetX: leg.targetX,
            targetZ: leg.targetZ,
            progress: (source!.order?.edgeProgress ?? 0) + leg.distance > 0
              ? Math.min(1, Math.max(0,
                (source!.order?.edgeProgress ?? 0) / ((source!.order?.edgeProgress ?? 0) + leg.distance),
              )) : 1,
            route,
            durationMs: leg.distance / (leg.worldUnitsPerGameHour * gameHoursPerRealSecond) * 1_000,
          },
        };
      }
    }
    return [[army.id, projected]];
  }));
  const own = state.countries[viewerCountryId];
  const owned = world.provinces.filter((province) => state.provinceOwners[province.id] === viewerCountryId);
  const provinceActions = Object.fromEntries(owned.map((province) => {
    const productionAvailable = new Set(producibleUnits({ state, world, graph: graph! }, province.id, viewerCountryId));
    const constructionOptions = new Map(buildOptions({ state, world, graph: graph! }, province.id, viewerCountryId).map((option) => [option.id, option]));
    return [province.id, {
      production: UNIT_TYPES.filter((unit) => productionAvailable.has(unit.id)).map((unit) => {
        const available = productionAvailable.has(unit.id);
        const affordable = Object.entries(unit.buildCost).every(([key, value]) => (own?.stockpile[key as keyof typeof own.stockpile] ?? 0) >= (value ?? 0));
        return { unitTypeId: unit.id, available, affordable,
          ...(!available ? { reason: `Requires a ${unit.requiredBuilding}.` } : !affordable ? { reason: 'Insufficient resources.' } : {}) };
      }),
      construction: Object.keys(BUILDINGS).map((buildingId) => {
        const id = buildingId as keyof typeof BUILDINGS;
        const option = constructionOptions.get(id);
        return { buildingId: id, available: Boolean(option && !option.reason), affordable: option?.affordable ?? false,
          targetTier: option?.targetTier,
          ...(option?.reason ? { reason: option.reason } : {}) };
      }),
      canSetRally: Boolean(graph), ...(!graph ? { rallyReason: 'Movement network unavailable.' } : {}),
      // Anti-snowball economy penalty (see economy.ts) — surfaced here so the
      // player can see *why* a captured city's output is discounted.
      occupied: world.provinceOwner(province.id) !== 0 && world.provinceOwner(province.id) !== viewerCountryId,
    }];
  }));
  const capitalId = world.countries.find((country) => country.id === viewerCountryId)?.capitalProvinceId;
  const capital = world.provinces.find((province) => province.id === capitalId) ?? owned[0];
  const diplomacy = {
    messages: Object.values(state.diplomacyMessages ?? {})
      .filter((message) => message.fromCountryId === viewerCountryId || message.toCountryId === viewerCountryId)
      .map((message) => ({ ...message }))
      .sort((a, b) => a.sentAtTick - b.sentAtTick || a.id.localeCompare(b.id)),
    proposals: Object.values(state.diplomacyProposals ?? {})
      .filter((proposal) => proposal.fromCountryId === viewerCountryId || proposal.toCountryId === viewerCountryId)
      .map((proposal) => ({ ...proposal }))
      .sort((a, b) => a.createdAtTick - b.createdAtTick || a.id.localeCompare(b.id)),
    tradeProposals: Object.values(state.resourceTradeProposals ?? {})
      .filter((proposal) => proposal.fromCountryId === viewerCountryId || proposal.toCountryId === viewerCountryId)
      .map((proposal) => ({ ...proposal }))
      .sort((a, b) => a.createdAtTick - b.createdAtTick || a.id.localeCompare(b.id)),
  };
  const visibleEconomies = debugPotential ? (state.provinceEconomies ?? {}) : privateMap(state.provinceEconomies ?? {});
  const engineerAssignments = buildEngineerAssignmentIndex({ state, world, graph });
  const provinceEconomies = Object.fromEntries(Object.entries(visibleEconomies).map(([rawId, economy]) => {
    const provinceId = Number(rawId);
    return [provinceId, {
      ...economy,
      productionBreakdown: Object.fromEntries((['food', 'stone', 'metal', 'oil'] as const)
        .map((resource) => [resource, provinceResourceOutputBreakdown(
          { state, world, graph }, provinceId, resource, economy,
          engineerAssignments.get(engineerAssignmentKey(provinceId, resource)) ?? 0,
        )])),
    }];
  }));
  const productionQueues = Object.fromEntries(Object.entries(privateMap(state.productionQueues)).map(([rawId, queue]) => {
    const provinceId = Number(rawId);
    return [provinceId, queue.map((order) => ({ ...order,
      workRate: unitProductionWorkRate({ state, world, graph }, provinceId, order.unitTypeId) }))];
  }));
  return structuredClone({
    timeline: { elapsedSeconds: state.clock.gameTimeHours * 3_600, speed: gameHoursPerRealSecond * 3_600,
      sampledAtEpochMs, generation: state.clock.generation ?? 0 },
    simulationTick: state.simulationTick,
    viewerCountryId,
    startCamera: homelandCamera(
      owned.map((province) => province.center),
      capital?.center ?? null,
      world.width, world.height,
    ),
    countries,
    provinceOwners: { ...state.provinceOwners },
    provinceBuildings: privateMap(state.provinceBuildings),
    // Exact potential outside owned land is privileged developer information.
    // Normal snapshots (including reconnects) only ever contain owned records.
    provinceEconomies,
    provinceActions,
    productionQueues,
    constructionQueues: privateMap(state.constructionQueues),
    rallyPoints: graph
      ? Object.fromEntries(Object.entries(privateMap(state.rallyPoints)).map(([id, point]) => [
        id, { ...point, route: rallyRouteForClient(world, graph, Number(id), point, state, viewerCountryId) ?? undefined },
      ]))
      : privateMap(state.rallyPoints),
    armies,
    ownCountry: own ? {
      id: own.id, name: own.name, color: own.color, controller: own.controller,
      stockpile: { ...own.stockpile }, income: { ...own.income }, industryCapacity: own.industryCapacity,
      upkeep: { ...(own.upkeep ?? {}) }, netIncome: { ...(own.netIncome ?? {}) },
      coverage: { ...(own.coverage ?? {}) }, reserveHours: { ...(own.reserveHours ?? {}) },
      shortages: structuredClone(own.shortages ?? {}),
      warheads: Math.floor(own.warheads ?? 0),
      phase: own.phase ?? 1,
      technologies: { infantry: 1, resources: 1, resourceBuildings: 1, training: 1, hybrid: 1, armored: 1, navy: 1, ...(own.technologies ?? {}) },
      researchSlots: (own.researchSlots ?? [own.research ?? null, null]).map((research) =>
        research ? { ...research } : null),
    } : null,
    relations: { ...state.relations },
    weather: state.weather ? { ...state.weather } : undefined,
    diplomacy,
  });
}

/**
 * Frame the player's whole homeland at spawn, not just the capital: centre on
 * the owned-province centroid (nudged toward the capital so it stays in shot)
 * and pull the camera back to fit the homeland's larger axis. Handles the
 * world-x seam by unwrapping every province around an anchor. Falls back to the
 * capital, then the map centre, when a country holds no provinces.
 */
export function homelandCamera(
  ownedCenters: ReadonlyArray<readonly [number, number] | readonly number[]>,
  capitalCenter: readonly number[] | null,
  worldWidth: number, worldHeight: number,
): { x: number; z: number; distance: number } {
  if (!ownedCenters.length) {
    return capitalCenter
      ? { x: capitalCenter[0], z: capitalCenter[1], distance: 1_600 }
      : { x: worldWidth / 2, z: worldHeight / 2, distance: 3_000 };
  }
  const anchorX = capitalCenter?.[0] ?? ownedCenters[0][0];
  const unwrap = (x: number): number => {
    let d = x - anchorX;
    if (d > worldWidth / 2) d -= worldWidth;
    else if (d < -worldWidth / 2) d += worldWidth;
    return anchorX + d;
  };
  let sumX = 0;
  let sumZ = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const center of ownedCenters) {
    const ux = unwrap(center[0]);
    sumX += ux;
    sumZ += center[1];
    minX = Math.min(minX, ux);
    maxX = Math.max(maxX, ux);
    minZ = Math.min(minZ, center[1]);
    maxZ = Math.max(maxZ, center[1]);
  }
  const centroidX = sumX / ownedCenters.length;
  const centroidZ = sumZ / ownedCenters.length;
  // Keep the capital comfortably in frame by biasing the look-at toward it.
  const x = capitalCenter ? centroidX * 0.68 + unwrap(capitalCenter[0]) * 0.32 : centroidX;
  const z = capitalCenter ? centroidZ * 0.68 + capitalCenter[1] * 0.32 : centroidZ;
  const span = Math.max(maxX - minX, maxZ - minZ);
  const distance = Math.min(4_200, Math.max(1_100, span * 0.95 + 700));
  return {
    x: ((x % worldWidth) + worldWidth) % worldWidth,
    z, distance,
  };
}
