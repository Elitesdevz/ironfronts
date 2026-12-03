import type { SimContext } from '../../sim-context';
import { applyCommand } from '../../commands';
import { stackHealthFraction, type ArmyStack } from '../../units/army';
import { wrappedDistance } from '../../geometry';
import { combatStrength, strengthNear, type Assessment, type CityStatus } from '../assessment';

/** A threatened city keeps this much more weight than is bearing down on it. */
const DEFENCE_MARGIN = 1.5;
/** ~3 infantry: the token the capital always keeps back. */
const MIN_GARRISON_STRENGTH = 300;
/** Enemy weight counted around an engaged stack when judging the battle. */
const MELEE_RADIUS = 150;
/** Break off below this share of full hp... */
const RETREAT_HEALTH = 0.35;
/** ...or below this share of the enemy weight pressing us. */
const RETREAT_RATIO = 0.6;

/** Reinforce distinct pressed fronts in one pass instead of feeding one axis. */
const FRONT_REINFORCEMENT_ORDERS_PER_PASS = 2;

/** Send one available reserve to each of the worst outmatched active fronts. */
export function reinforceThreatenedFronts(session: SimContext, situation: Assessment): void {
  const available = availableStacks(situation);
  let issued = 0;
  for (const front of situation.threatenedFronts) {
    const reserve = available
      .sort((a, b) => wrappedDistance(a.x, a.z, front.x, front.z, session.world.width)
        - wrappedDistance(b.x, b.z, front.x, front.z, session.world.width))[0];
    if (!reserve) return;
    const done = applyCommand(session, {
      type: 'moveArmy', countryId: situation.countryId, armyId: reserve.id,
      x: front.x, z: front.z,
    }).ok;
    if (!done) continue;
    available.splice(available.indexOf(reserve), 1);
    if ((issued += 1) >= FRONT_REINFORCEMENT_ORDERS_PER_PASS) return;
  }
}

/**
 * What a city must keep back: cover for whatever is bearing down on it, a token
 * force at the capital whatever the map looks like, and nothing at all at a
 * quiet rear city — a province no one is near does not tie down a field army.
 */
export function requiredGarrison(city: CityStatus): number {
  if (city.threatStrength > 0) {
    return Math.max(city.threatStrength * DEFENCE_MARGIN, MIN_GARRISON_STRENGTH);
  }
  return city.isCapital ? MIN_GARRISON_STRENGTH : 0;
}

/**
 * Stacks free to be given a new job. A stack standing on one of our cities may
 * only leave if the city still covers the threat against it once he is gone —
 * so the last defender of the capital or of a pressed city is never stripped,
 * while a garrison sitting on ten times what it needs is not frozen either.
 * Strengths are re-read live, so a split earlier in this pass counts.
 */
export function availableStacks(situation: Assessment): ArmyStack[] {
  const spareByNode = new Map<number, number>();
  for (const city of situation.cities) {
    let held = 0;
    for (const army of city.garrison) held += combatStrength(army);
    const spare = held - requiredGarrison(city);
    spareByNode.set(city.node, Math.min(spareByNode.get(city.node) ?? Infinity, spare));
  }
  return situation.armies.filter((army) => {
    if (army.order || army.status !== 'idle' || army.extractingNodeId !== null) return false;
    const strength = combatStrength(army);
    if (strength <= 0) return false;
    const spare = spareByNode.get(army.graphNodeId);
    return spare === undefined || strength <= spare;
  });
}

/** 1. A stack that is losing its battle walks back into friendly territory. */
export function retreatBrokenStack(session: SimContext, situation: Assessment): void {
  for (const army of situation.armies) {
    if (army.status !== 'engaged' || !army.battleFrontIds?.length) continue;
    const pressure = strengthNear(
      situation.enemyArmies, army.x, army.z, MELEE_RADIUS, session.world.width,
    );
    if (stackHealthFraction(army) >= RETREAT_HEALTH
      && combatStrength(army) >= pressure * RETREAT_RATIO) continue;
    // `retreatArmy` picks the adjacent road node best aimed at the point we
    // give it, so aim exactly at the exit we want. Two candidates at most:
    // each attempt re-plans every friendly escape route and is not cheap.
    for (const exit of escapeNodes(session, situation, army).slice(0, 2)) {
      const done = applyCommand(session, {
        type: 'retreatArmy', countryId: situation.countryId, armyId: army.id,
        x: session.graph.nodeX[exit], z: session.graph.nodeZ[exit],
      }).ok;
      if (done) return;
    }
    return;
  }
}

/** Neighbouring road nodes that do not face the enemy, homeward first. */
function escapeNodes(
  session: SimContext, situation: Assessment, army: ArmyStack,
): number[] {
  const battleIds = new Set(
    (army.battleFrontIds ?? []).map((id) => session.state.battleFronts[id]?.battleId),
  );
  const facingEnemy = new Set<number>();
  for (const front of Object.values(session.state.battleFronts)) {
    if (!battleIds.has(front.battleId)) continue;
    for (const side of [front.sideA, front.sideB]) {
      if (side.countryId !== situation.countryId) facingEnemy.add(side.directionNodeId);
    }
  }
  const homeDistance = (node: number): number => {
    let best = Infinity;
    for (const province of situation.provinces) {
      best = Math.min(best, wrappedDistance(
        session.graph.nodeX[node], session.graph.nodeZ[node],
        province.center[0], province.center[1], session.world.width,
      ));
    }
    return best;
  };
  return (session.graph.adjacency[army.graphNodeId] ?? [])
    .filter((node) => !facingEnemy.has(node))
    .sort((a, b) => homeDistance(a) - homeDistance(b));
}

/** 2. Send the nearest spare stack to the worst-held city (capital first). */
export function defendCities(session: SimContext, situation: Assessment): void {
  const available = availableStacks(situation);
  if (available.length === 0) return;
  for (const city of situation.cities) {
    if (city.threatStrength <= city.garrisonStrength) continue;
    const relief = available
      .filter((army) => army.graphNodeId !== city.node)
      .sort((a, b) => wrappedDistance(
        a.x, a.z, city.province.center[0], city.province.center[1], session.world.width,
      ) - wrappedDistance(
        b.x, b.z, city.province.center[0], city.province.center[1], session.world.width,
      ))[0];
    if (!relief) continue;
    const done = applyCommand(session, {
      type: 'moveArmy', countryId: situation.countryId, armyId: relief.id,
      x: city.province.center[0], z: city.province.center[1],
    }).ok;
    if (done) return;
  }
}
