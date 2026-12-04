import type { SimContext } from '../sim-context';
import type { EdgeAllowed } from './pathfind';
import { relationOf } from '../game-state';
import { edgeIdBetween, edgePolyline } from './graph';
import { canAiEnterProvince, canAiUseSeaAgainst } from '../ai/invasion-policy';

const EDGE_SAMPLE_DISTANCE = 18;
const edgeProvinceCache = new WeakMap<object, Map<string, number[]>>();

function edgeProvinceIds(session: SimContext, from: number, to: number): number[] {
  const { graph, world } = session;
  const cache = edgeProvinceCache.get(graph) ?? new Map<string, number[]>();
  edgeProvinceCache.set(graph, cache);
  const key = `${from}:${to}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const ids: number[] = [];
  const edgeId = edgeIdBetween(graph, from, to);
  const points = edgeId >= 0 ? edgePolyline(graph, edgeId, from) : [
    { x: graph.nodeX[from], z: graph.nodeZ[from] }, { x: graph.nodeX[to], z: graph.nodeZ[to] },
  ];
  for (let p = 1; p < points.length; p += 1) {
    const a = points[p - 1], b = points[p];
    let dx = b.x - a.x;
    if (dx > world.width / 2) dx -= world.width;
    else if (dx < -world.width / 2) dx += world.width;
    const dz = b.z - a.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / EDGE_SAMPLE_DISTANCE));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const provinceId = world.provinceAt(a.x + dx * t, a.z + dz * t);
      if (provinceId !== ids.at(-1)) ids.push(provinceId);
    }
  }
  cache.set(key, ids);
  return ids;
}

function countriesOnEdge(session: SimContext, from: number, to: number): number[] {
  const countries = new Set<number>();
  for (const provinceId of edgeProvinceIds(session, from, to)) {
    const countryId = session.state.provinceOwners[provinceId] ?? 0;
    if (countryId > 0) countries.add(countryId);
  }
  return [...countries];
}

/** Also used while looking for routes that would require declaring a war. */
export function invasionEdgeAllowed(session: SimContext, countryId: number, allowSea = true): EdgeAllowed {
  if (session.state.countries[countryId]?.controller !== 'ai') return () => true;
  return (from, to) => {
    const { state, world, graph } = session;
    if (graph.seaAdjacency[from]?.includes(to)) {
      const province = world.provinceAt(graph.nodeX[to], graph.nodeZ[to]);
      return allowSea && canAiEnterProvince(session, countryId, province)
        && canAiUseSeaAgainst(session, countryId, state.provinceOwners[province] ?? 0);
    }
    // Let a stack leave its current province, including after a change of owner.
    const provinces = edgeProvinceIds(session, from, to);
    for (let i = 1; i < provinces.length; i += 1) {
      if (!canAiEnterProvince(session, countryId, provinces[i])) return false;
    }
    return true;
  };
}

/** Edge predicate used by movement, pursuit, and friendly-only retreat routing. */
export function movementEdgeAllowed(
  session: SimContext, countryId: number, friendlyOnly = false,
  prospectiveWars: ReadonlySet<number> = new Set(), allowSea = true,
): EdgeAllowed {
  const invasionAllowed = invasionEdgeAllowed(session, countryId, allowSea);
  return (from, to) => invasionAllowed(from, to) && countriesOnEdge(session, from, to).every((ownerId) => (
    ownerId === countryId || relationOf(session.state, countryId, ownerId) === 'allied' || (!friendlyOnly && (
      relationOf(session.state, countryId, ownerId) === 'war' || prospectiveWars.has(ownerId)
    ))
  ));
}

export function warsRequiredForPath(session: SimContext, countryId: number, path: readonly number[]): number[] {
  const required = new Set<number>();
  for (let i = 1; i < path.length; i += 1) {
    for (const ownerId of countriesOnEdge(session, path[i - 1], path[i])) {
      const relation = relationOf(session.state, countryId, ownerId);
      if (ownerId !== countryId && relation !== 'war' && relation !== 'allied') {
        required.add(ownerId);
      }
    }
  }
  return [...required].sort((a, b) => a - b);
}

