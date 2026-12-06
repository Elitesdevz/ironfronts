import type { GameState, WorldData } from '@ironfronts/game-core';
import type { CountryTerritory } from '@ironfronts/protocol';

type WorldProvince = WorldData['provinces'][number];

interface TerritorialSummary {
  landProvinces: number;
  rankedCountries: number;
  countries: ReadonlyMap<number, CountryTerritory>;
}

const cache = new WeakMap<GameState, {
  world: WorldData;
  owners: ReadonlyArray<number | undefined>;
  summary: TerritorialSummary;
}>();

/**
 * Ownership is mutated in place by captures. Compare the public owner IDs
 * before rebuilding the homeland counts and rankings across projections.
 */
export function projectTerritory(state: GameState, world: WorldData): TerritorialSummary {
  const cached = cache.get(state);
  if (cached?.world === world && world.provinces.every((province, index) =>
    state.provinceOwners[province.id] === cached.owners[index])) return cached.summary;

  const byCountry = new Map<number, { controlled: number; homeland: number; retained: number; location?: WorldProvince }>();
  const byProvince = new Map<number, WorldProvince>();
  const owners: Array<number | undefined> = [];
  for (const country of Object.values(state.countries)) {
    byCountry.set(country.id, { controlled: 0, homeland: 0, retained: 0 });
  }
  for (const province of world.provinces) {
    const owner = state.provinceOwners[province.id];
    const original = world.provinceOwner(province.id);
    owners.push(owner);
    byProvince.set(province.id, province);

    const homeland = byCountry.get(original);
    if (homeland) {
      homeland.homeland++;
      if (original === owner) homeland.retained++;
    }
    const controller = owner === undefined ? undefined : byCountry.get(owner);
    if (controller) {
      controller.controlled++;
      if (!controller.location || province.id < controller.location.id) controller.location = province;
    }
  }

  const ranked = [...byCountry].filter(([, entry]) => entry.controlled > 0)
    .sort(([idA, a], [idB, b]) => b.controlled - a.controlled || idA - idB);
  const ranks = new Map<number, number>();
  let rank = 0;
  for (const [index, [id, entry]] of ranked.entries()) {
    if (index === 0 || ranked[index - 1][1].controlled !== entry.controlled) rank = index + 1;
    ranks.set(id, rank);
  }
  const capitals = new Map(world.countries.map(country => [country.id, byProvince.get(country.capitalProvinceId)]));
  const countries = new Map<number, CountryTerritory>();
  for (const [id, entry] of byCountry) {
    const capital = capitals.get(id);
    const holdsCapital = capital !== undefined && state.provinceOwners[capital.id] === id;
    const destination = holdsCapital ? capital : entry.location ?? capital;
    countries.set(id, {
      controlled: entry.controlled, homeland: entry.homeland, retained: entry.retained,
      rank: ranks.get(id) ?? null,
      capital: capital ? { name: capital.name, controlled: holdsCapital } : undefined,
      locate: destination ? { x: destination.center[0], z: destination.center[1] } : undefined,
    });
  }
  const summary = { landProvinces: world.provinces.length, rankedCountries: ranked.length, countries };
  cache.set(state, { world, owners, summary });
  return summary;
}
