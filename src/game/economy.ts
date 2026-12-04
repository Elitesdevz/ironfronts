/** Authoritative province production, upkeep payment, and shortage pressure. */
import type { GameState, Stockpile } from './game-state';
import { emptyStockpile } from './game-state';
import type { WorldData } from './world-data';
import { provinceHourlyOutput } from './economy/province-output';
import { clampStockpile } from './economy/stockpile-cap';
import { applyUpkeepAndShortages, ensureCountryEconomy } from './economy/shortages';

export function recomputeIncome(state: GameState, world: WorldData): void {
  for (const country of Object.values(state.countries)) {
    ensureCountryEconomy(country);
    country.income = emptyStockpile();
  }
  for (const province of world.provinces) {
    const owner = state.provinceOwners[province.id];
    const country = state.countries[owner];
    if (!country) continue;
    const output = provinceHourlyOutput(state, world, province.id);
    for (const key of Object.keys(output) as (keyof Stockpile)[]) country.income[key] += output[key];
  }
}

/** Production is credited first, then upkeep is paid from the resulting reserve. */
export function applyIncome(state: GameState, dtHours: number): void {
  for (const country of Object.values(state.countries)) {
    for (const key of Object.keys(country.stockpile) as Array<keyof Stockpile>) {
      country.stockpile[key] += country.income[key] * dtHours;
    }
  }
  applyUpkeepAndShortages(state, dtHours);
  for (const country of Object.values(state.countries)) clampStockpile(country);
}
