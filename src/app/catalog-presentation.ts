import type { RemoteGameSession } from '../client/remote-session';
import { realSecondsForHours } from '../game/session/simulation-speeds';

import type { BuildingId } from '../game/building-ids';
export type { BuildingId } from '../game/building-ids';

type CostItem = { resource: 'funds' | 'manpower' | 'food' | 'stone' | 'metal' | 'oil'; amount: number };
const costItemsFrom = (cost: Record<string, number>): CostItem[] => Object.entries(cost)
  .filter(([, amount]) => amount > 0)
  .map(([resource, amount]) => ({ resource: resource as CostItem['resource'], amount }));
export const costLabelFrom = (items: readonly CostItem[]): string => items.map((item) => `${item.amount} ${item.resource}`).join(' · ');
export type WorkOrderView = { progressWork?: number; totalWork?: number; progressHours?: number; totalHours?: number; workRate?: number };

export function createCatalogPresentation(session: RemoteGameSession) {
  const gameUnit = (typeId: string): Record<string, unknown> => session.unit(typeId) ?? { id: typeId, name: typeId, cost: {} };
  const gameUnitLabel = (typeId: string): string => String(gameUnit(typeId).name ?? typeId);
  const unitCostItems = (typeId: string): CostItem[] =>
    costItemsFrom((gameUnit(typeId).buildCost ?? gameUnit(typeId).cost ?? {}) as Record<string, number>);
  const buildingLabel = (id: BuildingId): string => String(session.building(id)?.label ?? id);
  const buildingCostItems = (id: BuildingId, tier = 1): CostItem[] => {
    const definition = session.building(id);
    const tiers = definition?.tiers as Array<{ cost?: Record<string, number> }> | undefined;
    const cost = tiers?.[tier - 1]?.cost ?? definition?.cost ?? {};
    return costItemsFrom(cost as Record<string, number>);
  };
  const orderPercent = (o: WorkOrderView): number => {
    const progress = o.progressWork ?? o.progressHours ?? 0;
    const total = o.totalWork ?? o.totalHours ?? 0;
    return total > 0 ? Math.min(99, Math.floor((progress / total) * 100)) : 0;
  };
  const orderEtaSeconds = (order: WorkOrderView, track: 'training' | 'construction'): number => {
    const remaining = (order.totalWork ?? order.totalHours ?? 0) - (order.progressWork ?? order.progressHours ?? 0);
    const hours = Math.max(0, remaining) / Math.max(0.01, order.workRate ?? 1);
    return realSecondsForHours(hours, session.speedFor(track));
  };

  return { gameUnit, gameUnitLabel, unitCostItems, buildingLabel, buildingCostItems, orderPercent, orderEtaSeconds };
}
