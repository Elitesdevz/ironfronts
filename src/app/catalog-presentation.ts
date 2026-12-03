import type { RemoteGameSession } from '../client/remote-session';
import { GAME_PACE } from '../game/pacing';

export type BuildingId = 'barracks' | 'tankPlant' | 'ordnance' | 'missileSite' | 'fields' | 'quarry' | 'mine' | 'oilPump';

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
  const orderEtaSeconds = (o: WorkOrderView): number => Math.max(0,
    ((o.totalWork ?? o.totalHours ?? 0) - (o.progressWork ?? o.progressHours ?? 0))
      / Math.max(0.01, o.workRate ?? 1)
      / (GAME_PACE.clock.simulationHoursPerRealSecond * session.devSimSpeed));

  return { gameUnit, gameUnitLabel, unitCostItems, buildingLabel, buildingCostItems, orderPercent, orderEtaSeconds };
}
