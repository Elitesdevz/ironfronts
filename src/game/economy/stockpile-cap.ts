import { emptyStockpile, RESOURCE_KEYS, type CountryState, type GameState, type ResourceKey } from '../game-state';

const STORAGE_HOURS = 78;

export function stockpileCapDay(state: GameState): number {
  return Math.floor((state.clock.gameTimeHours + 1e-9) / 24);
}

/** Once per campaign day, sample domestic production across all surviving countries. */
export function refreshStockpileCaps(state: GameState, speed: number): void {
  if (!state.economyEnabled) return;
  const day = stockpileCapDay(state);
  if (state.stockpileCapBaseline?.day !== day) {
    const active = new Set(Object.values(state.provinceOwners));
    const countries = Object.values(state.countries).filter(country => active.has(country.id));
    const average = emptyStockpile();
    for (const resource of RESOURCE_KEYS) {
      average[resource] = countries.reduce((total, country) => total + country.income[resource], 0)
        / Math.max(1, countries.length);
    }
    state.stockpileCapBaseline = { day, average };
  }
  const { average } = state.stockpileCapBaseline;
  for (const country of Object.values(state.countries)) {
    const cap = country.stockpileCap ??= emptyStockpile();
    for (const resource of RESOURCE_KEYS) {
      cap[resource] = (country.income[resource] || average[resource]) * STORAGE_HOURS * speed;
    }
    clampStockpile(country);
  }
}

export function clampStockpile(country: CountryState): void {
  if (!country.stockpileCap) return;
  for (const resource of RESOURCE_KEYS) {
    country.stockpile[resource] = Math.min(country.stockpile[resource], spendableStorage(country, resource));
  }
}

function spendableStorage(country: CountryState, resource: ResourceKey): number {
  return Math.max(0, (country.stockpileCap?.[resource] ?? Infinity) - (country.marketReserved?.[resource] ?? 0));
}

export function stockpileRoom(country: CountryState, resource: ResourceKey): number {
  return Math.max(0, spendableStorage(country, resource) - country.stockpile[resource]);
}

export function fitsStockpile(country: CountryState, resource: ResourceKey, increase: number): boolean {
  return country.stockpile[resource] + increase <= spendableStorage(country, resource) + 1e-9;
}
