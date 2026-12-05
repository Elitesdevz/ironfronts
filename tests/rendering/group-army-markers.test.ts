import { describe, expect, it, vi } from 'vitest';
import type { ProjectedArmy } from '@ironfronts/protocol';
import { createArmyPresentation } from '../../src/app/army-presentation';
import type { Selection } from '../../src/app/selection';
import type { AudioManager } from '../../src/audio/audio-manager';
import type { RemoteGameSession } from '../../src/client/remote-session';
import type { WorldRenderer } from '../../src/renderer';

function stack(id: string, x: number, attack: boolean): ProjectedArmy {
  const composition = {
    unitCount: 1, health: 1, hp: 100, maxHp: 100, stance: 'attack-defend' as const, speed: 90, inSupply: true,
    domain: 'land' as const, groups: [{ typeId: 'artillery', count: 1, health: 1 }],
  };
  return {
    id, x, z: 100, own: true, ownerCountryId: 1, ownerColor: '#aa4400', ownerName: 'Alpha',
    name: id, contact: 'visible', status: 'moving', legalRetreatExits: [], composition,
    moveIntent: attack ? 'attack' : 'move', moveOrder: { x, z: 230 }, moveRoute: [{ x, z: 100 }, { x, z: 230 }],
    queuedOrders: [{ kind: 'move', x, z: 330 }],
    artillery: { range: 140, targetArmyId: null, manualTarget: false },
  };
}

describe('multi-army map presentation', () => {
  it('keeps clustered selections distinct, highlights markers and models, and draws both sets of routes and ranges', () => {
    const armies = { a: stack('a', 100, false), b: stack('b', 150, true), c: stack('c', 170, false) };
    const selector = { selectedArmyIds: new Set(['a', 'b']), selectedProvinceId: null, targetingMode: null } as unknown as Selection;
    const session = { state: { armies, relations: {} }, serverNow: () => 0 } as unknown as RemoteGameSession;
    const setArmyMarkers = vi.fn<(markers: Float32Array, count: number, picks: { id: string }[], models: Float32Array, modelCount: number) => void>();
    const setOrderRoutes = vi.fn<(records: Float32Array, count: number) => void>();
    const setSelectedArmyCenter = vi.fn();
    const renderer = { manifest: { world: { width: 2000, wrapX: false } }, camera: { distance: 4000 },
      setArmyMarkers, setOrderRoutes, setSelectedArmyCenter, setCampaignVision: vi.fn(), setArtilleryTargets: vi.fn(),
    } as unknown as WorldRenderer;
    const presentation = createArmyPresentation(session, renderer, selector, {} as AudioManager, vi.fn());
    presentation.syncArmyMarkers();
    const [markers, count, picks, models, modelCount] = setArmyMarkers.mock.calls[0];
    expect(picks.slice(0, 2).map(pick => pick.id)).toEqual(['a', 'b']);
    const records = Array.from({ length: count }, (_, i) => [...markers.subarray(i * 28, i * 28 + 28)]);
    expect(records.filter(record => record[3] === 1 && (record[6] & 1)).map(record => record[0])).toEqual([100, 150]);
    const ranges = records.filter(record => record[3] === 3);
    expect(ranges.map(record => [record[0], record[5]])).toEqual([[100, 0], [100, 1], [150, 0], [150, 1]]);
    expect(Array.from({ length: modelCount }, (_, i) => models[i * 16 + 6] & 1)).toEqual([1, 1, 0]);
    const [routes, routeCount] = setOrderRoutes.mock.calls[0];
    const segments = Array.from({ length: routeCount }, (_, i) => [...routes.subarray(i * 8, i * 8 + 8)]);
    expect(segments.filter(record => record[7] === 0).slice(0, 2).map(r => [r[0], r[4]])).toEqual([[100, 0], [150, 1]]);
    expect(segments.filter(record => record[7] === 3 && record[1] === 230).map(record => record[0])).toEqual([100, 150]);
    expect(setSelectedArmyCenter).toHaveBeenCalledWith(undefined);
  });
});
