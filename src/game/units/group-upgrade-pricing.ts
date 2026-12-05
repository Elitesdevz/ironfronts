import { priceArmyUpgrade, type ArmyUpgradeQuote } from './upgrades';
import type { ResourceCost } from './unit-types';

/** Refit timings run in parallel, and each army rounds its own material bill. */
export function priceSelectedRefits(refits: Iterable<readonly ArmyUpgradeQuote['entries'][number][]>): {
  cost: ResourceCost; totalHours: number;
} {
  const cost: Partial<Record<keyof ResourceCost, number>> = {};
  let totalHours = 0;
  for (const entries of refits) {
    const price = priceArmyUpgrade(entries);
    for (const resource of Object.keys(price.cost) as Array<keyof ResourceCost>) {
      cost[resource] = (cost[resource] ?? 0) + (price.cost[resource] ?? 0);
    }
    totalHours = Math.max(totalHours, price.totalHours);
  }
  return { cost, totalHours };
}
