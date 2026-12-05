import type { PlayerProjection, ProjectionDelta } from '@ironfronts/protocol';

const COLLECTIONS = [
  'countries', 'provinceOwners', 'provinceBuildings', 'provinceActions', 'productionQueues',
  'constructionQueues', 'provinceEconomies', 'rallyPoints', 'armies', 'relations',
] as const;

export function applyDelta(state: PlayerProjection, delta: ProjectionDelta): PlayerProjection {
  const { marketOrders, marketSummary, ...replicated } = state;
  const next: PlayerProjection = structuredClone(replicated);
  Object.assign(next, delta.changed);
  for (const key of COLLECTIONS) {
    const target = (next[key] ??= {}) as Record<string, unknown>;
    Object.assign(target, delta.upserts[key] ?? {});
    for (const id of delta.removals[key] ?? []) delete target[id];
  }
  const updates = delta.upserts.marketOrders as PlayerProjection['marketOrders'];
  const removed = delta.removals.marketOrders;
  if (updates || removed) {
    const orders = { ...marketOrders, ...updates };
    for (const id of removed ?? []) delete orders[id];
    next.marketOrders = orders;
  } else {
    next.marketOrders = marketOrders;
  }
  next.marketSummary = delta.changed.marketSummary ?? marketSummary;
  return next;
}
