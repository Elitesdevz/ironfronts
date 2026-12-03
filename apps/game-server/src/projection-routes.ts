import {
  edgeIdBetween, edgePolyline, findPath, movementEdgeAllowed, nearestNode,
  type GameState, type LandGraph, type WorldData
} from '@ironfronts/game-core';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/** 8-point compass label for a world-space delta (north is -z, east is +x). */
export function bearingLabel(dx: number, dz: number): string {
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const index = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return COMPASS[index];
}

/**
 * `legalRetreatPaths` returns one route per (escape edge x owned province) pair,
 * which for a large country is dozens of entries that all mean the same thing to
 * the player: break contact through this edge. Collapse them to the distinct
 * first nodes (the list is already shortest-first, so the first hit per node is
 * the nearest safe destination) and tag each with a compass bearing so the UI
 * can offer "withdraw NE / withdraw S" instead of 25 numbered buttons.
 */
/**
 * World-space polyline for an own army's active order: its live position, then
 * every remaining road-graph node up to the destination. Returns null when the
 * order carries no path (e.g. an already-arrived order still being cleaned up).
 */
export function orderRouteForClient(
  order: { path: readonly number[]; roadDestination?: { edgeId: number; from: number; to: number; distanceAlongEdge: number };
    seaDestination?: { x: number; z: number } },
  graph: LandGraph | { nodeX: ArrayLike<number>; nodeZ: ArrayLike<number> },
  armyX: number, armyZ: number,
  occupied?: { edgeId?: number; from: number; to: number; distanceAlongEdge?: number } | null,
  returnAnchor?: { x: number; z: number },
): Array<{ x: number; z: number }> | null {
  if (!order.path.length && !order.seaDestination && !returnAnchor) return null;
  if (!('edges' in graph)) return [
    { x: armyX, z: armyZ },
    ...(returnAnchor ? [returnAnchor] : []),
    ...Array.from(order.path, (nodeId) => ({ x: graph.nodeX[nodeId], z: graph.nodeZ[nodeId] })),
    ...(order.seaDestination ? [{ x: order.seaDestination.x, z: order.seaDestination.z }] : []),
  ];
  const route = [{ x: armyX, z: armyZ }, ...(returnAnchor ? [returnAnchor] : [])];
  let from = occupied?.from ?? nearestNode(graph,
    returnAnchor?.x ?? armyX, returnAnchor?.z ?? armyZ, 0.1);
  for (const to of order.path) {
    const firstOccupied = occupied && route.length === 1;
    const edgeId = firstOccupied
      ? (occupied.edgeId ?? edgeIdBetween(graph, occupied.from, occupied.to))
      : edgeIdBetween(graph, from, to);
    if (edgeId >= 0) {
      const edge = graph.edges[edgeId];
      const start = to === edge.to ? edge.from : edge.to;
      const rawProgress = firstOccupied ? (occupied.distanceAlongEdge ?? 0) : 0;
      const progress = firstOccupied && occupied.from !== start ? edge.length - rawProgress : rawProgress;
      const end = order.path[order.path.length - 1] === to
        && order.roadDestination?.edgeId === edgeId
        ? (start === order.roadDestination.from
          ? order.roadDestination.distanceAlongEdge
          : edge.length - order.roadDestination.distanceAlongEdge) : Infinity;
      route.push(...edgePolyline(graph, edgeId, start, progress, end).slice(1));
    } else route.push({ x: graph.nodeX[to], z: graph.nodeZ[to] });
    from = to;
  }
  if (order.seaDestination) route.push({ x: order.seaDestination.x, z: order.seaDestination.z });
  return route;
}

/**
 * Road polyline from a province's own movement node to its rally point, using
 * the same planner a freshly produced unit walks. First point is the province
 * node so the client can draw it without knowing province centres. Null when the
 * province, its node, or a path can't be resolved.
 */
export function rallyRouteForClient(
  world: WorldData, graph: LandGraph,
  provinceId: number, rally: { x: number; z: number }, state: GameState, countryId: number,
): Array<{ x: number; z: number }> | null {
  const province = world.provinces.find((p) => p.id === provinceId);
  if (!province) return null;
  const from = nearestNode(graph, province.center[0], province.center[1], 600);
  if (from < 0) return null;
  const to = nearestNode(graph, rally.x, rally.z, 600, graph.component[from]);
  if (to < 0) return null;
  const path = findPath(graph, from, to, movementEdgeAllowed({ state, world, graph }, countryId));
  if (!path || path.length < 2) return null;
  const route = [{ x: graph.nodeX[path[0]], z: graph.nodeZ[path[0]] }];
  for (let i = 1; i < path.length; i += 1) {
    const edgeId = edgeIdBetween(graph, path[i - 1], path[i]);
    if (edgeId >= 0) route.push(...edgePolyline(graph, edgeId, path[i - 1]).slice(1));
  }
  return route;
}

/** Stable edge references for full client route rendering. Sea routes fall
 * back to explicit world points because they are not road centerlines. */
export function roadRouteForClient(
  order: { path: readonly number[]; roadDestination?: { edgeId: number; from: number; to: number; distanceAlongEdge: number } }, graph: LandGraph,
  startNode: number,
  occupied?: { edgeId?: number; from: number; to: number; distanceAlongEdge?: number } | null,
): Array<{ edgeId: number; from: number; to: number; startDistance: number; endDistance?: number }> | null {
  if (!order.path.length) return null;
  const route: Array<{ edgeId: number; from: number; to: number; startDistance: number; endDistance?: number }> = [];
  let from = occupied?.from ?? startNode;
  for (let i = 0; i < order.path.length; i += 1) {
    const to = order.path[i];
    const firstOccupied = i === 0 && occupied;
    const edgeId = firstOccupied
      ? (occupied.edgeId ?? edgeIdBetween(graph, occupied.from, occupied.to))
      : edgeIdBetween(graph, from, to);
    const edge = graph.edges[edgeId];
    if (!edge) return null;
    const start = to === edge.to ? edge.from : edge.to;
    const rawProgress = firstOccupied ? (occupied.distanceAlongEdge ?? 0) : 0;
    const startDistance = firstOccupied && occupied.from !== start ? edge.length - rawProgress : rawProgress;
    const endDistance = i === order.path.length - 1 && order.roadDestination?.edgeId === edgeId
      ? (start === order.roadDestination.from
        ? order.roadDestination.distanceAlongEdge
        : edge.length - order.roadDestination.distanceAlongEdge) : edge.length;
    route.push({ edgeId, from: start, to, startDistance,
      ...(endDistance < edge.length - 1e-6 ? { endDistance } : {}) });
    from = to;
  }
  return route;
}

export function retreatExitsForClient(
  routes: ReadonlyArray<{ firstNodeId: number; destinationProvinceId: number }>,
  graph: { nodeX: ArrayLike<number>; nodeZ: ArrayLike<number> },
  worldWidth: number, armyX: number, armyZ: number,
): Array<{ firstNodeId: number; destinationProvinceId: number; x: number; z: number; bearing: string }> {
  const seen = new Set<number>();
  const exits: Array<{ firstNodeId: number; destinationProvinceId: number; x: number; z: number; bearing: string }> = [];
  for (const route of routes) {
    if (seen.has(route.firstNodeId)) continue;
    seen.add(route.firstNodeId);
    const x = graph.nodeX[route.firstNodeId];
    const z = graph.nodeZ[route.firstNodeId];
    let dx = x - armyX;
    if (dx > worldWidth / 2) dx -= worldWidth;
    if (dx < -worldWidth / 2) dx += worldWidth;
    exits.push({
      firstNodeId: route.firstNodeId,
      destinationProvinceId: route.destinationProvinceId,
      x, z, bearing: bearingLabel(dx, z - armyZ),
    });
  }
  return exits;
}
