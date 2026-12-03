import { buildLandGraph } from '../../src/game/movement/graph';
import { describe, expect, it } from 'vitest';
import { issueAttack } from '../../src/game/commands/attack';
import { GAME_STATE_VERSION, emptyStockpile, type GameState } from '../../src/game/game-state';
import type { WorldData } from '../../src/game/world-data';
import { makeGroup, type ArmyStack } from '../../src/game/units/army';

function army(id: string, owner: number, x: number, z: number): ArmyStack {
  return {
    id, ownerCountryId: owner, name: id, x, z, graphNodeId: x === 0 ? 0 : 1,
    units: [makeGroup('infantry', 3)], status: 'idle', order: null, extractingNodeId: null,
  };
}

function state(armies: ArmyStack[]): GameState {
  return {
    version: GAME_STATE_VERSION, seed: 1, scenarioId: 'OP-1939-01', mode: 'campaign',
    fogOfWar: true, economyEnabled: true,
    clock: { gameTimeHours: 0, startDate: 'x' }, simulationTick: 0,
    countries: {
      1: { id: 1, name: 'A', color: '#fff', controller: 'player', stockpile: emptyStockpile(), income: emptyStockpile(), industryCapacity: 1 },
      2: { id: 2, name: 'B', color: '#000', controller: 'neutral', stockpile: emptyStockpile(), income: emptyStockpile(), industryCapacity: 1 },
    },
    provinceOwners: {}, provinceBuildings: {}, productionQueues: {}, constructionQueues: {}, rallyPoints: {},
    armies: Object.fromEntries(armies.map((a) => [a.id, a])),
    resourceNodes: {}, relations: {}, battles: {}, battleFronts: {},
    nextArmyId: 99, nextBattleId: 1, nextOrderId: 1, nextEventId: 1,
  };
}

const world: WorldData = {
  width: 10_000, height: 5_000, provinces: [], countries: [],
  provinceOwner: () => 0, provinceAt: () => -1, terrainClassAt: () => -1,
  connections: new Float32Array(0), resourceNodes: [],
};

const ctx = (armies: ArmyStack[]) => ({ state: state(armies), world, graph: buildLandGraph(new Float32Array([0,0,130,0,1,0,0,0]), world.width, world.height) });

function attackDetectedTarget(distance: number) {
  const c = ctx([army('p', 1, 0, 0), army('e', 2, distance, 0)]);
  const result = issueAttack(c as never, {
    type: 'attackArmy', countryId: 1, armyId: 'p',
    target: { kind: 'army', armyId: 'e' }, confirmedWarCountryIds: [2],
  });
  return { c, result };
}

// infantry visionInner 90 (=> 'visible'), visionOuter 180 (=> 'contact').
describe('direct army attack accepts any currently detected target', () => {
  it('passes the detection gate for a contact-range target', () => {
    const { c, result } = attackDetectedTarget(130);
    expect(result.ok).toBe(true);
    expect(c.state.armies.p.order?.target).toMatchObject({ kind: 'army', armyId: 'e' });
  });

  it('rejects a strike on an undetected target', () => {
    const { result } = attackDetectedTarget(5_000);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/no valid hostile force/i);
  });

  it('passes the identification gate for a target in direct view', () => {
    const { result } = attackDetectedTarget(60);
    expect(result.ok).toBe(true);
  });
});
