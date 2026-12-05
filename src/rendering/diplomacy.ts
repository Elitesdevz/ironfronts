import type { CountryRecord, DiplomaticRelation } from './types';
import { TREATY_DETAILS, TREATY_KINDS, treatyHasArticle, type Treaty, type TreatyKind } from '../game/treaty-rules';

// Neutral land sits well above the ~0.34 luminance of hostile red so "nobody
// you're fighting" reads as inert pale stone, never as a dim enemy province.
const NEUTRAL_GREY_MIN = 0.55;
const NEUTRAL_GREY_RANGE = 0.08;

export function findCountryByName(countries: readonly CountryRecord[], input: string): CountryRecord | undefined {
  const normalized = input.trim().toLocaleLowerCase();
  if (!normalized) return undefined;
  return countries.find((country) => country.name.toLocaleLowerCase() === normalized);
}

export function activeTreatyColors(treaties: readonly Treaty[], viewer: number): Map<number, TreatyKind> {
  const result = new Map<number, TreatyKind>();
  for (const kind of [...TREATY_KINDS].reverse()) for (const treaty of treaties) {
    if (treaty.status !== 'active' || !treatyHasArticle(treaty, kind)) continue;
    const other = treaty.fromCountryId === viewer ? treaty.toCountryId : treaty.toCountryId === viewer ? treaty.fromCountryId : 0;
    if (other) result.set(other, kind);
  }
  return result;
}

export function buildDiplomacyColorData(
  countries: readonly CountryRecord[],
  relations: ReadonlyMap<number, DiplomaticRelation>,
  playerCountryId: number,
  activeTreaties?: ReadonlyMap<number, TreatyKind>,
): Uint8Array {
  const maximumId = countries.reduce((maximum, country) => Math.max(maximum, country.id), 0);
  const data = new Uint8Array((maximumId + 1) * 4);
  for (const country of countries) {
    const offset = country.id * 4;
    const relation = relations.get(country.id) ?? 'neutral';
    const kind = activeTreaties?.get(country.id);
    let color: readonly [number, number, number];
    const isPlayer = country.id === playerCountryId;
    // Muted, Call-of-War-register hues — separable but never lurid: your land =
    // soft wheat, enemies = dusty brick, allies = steel blue, neutrals = stone.
    if (isPlayer) color = [0.83, 0.69, 0.38];
    else if (kind && (relation !== 'war' || kind === 'ceasefire')) {
      const rgb = Number.parseInt(TREATY_DETAILS[kind].color.slice(1), 16);
      color = [((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
    }
    else if (relation === 'war') color = [0.72, 0.34, 0.32];
    else if (relation === 'allied') color = [0.38, 0.55, 0.70];
    else {
      const variation = ((country.id * 47) % 101) / 100;
      const grey = NEUTRAL_GREY_MIN + variation * NEUTRAL_GREY_RANGE;
      color = [grey * 0.985, grey, grey * 0.995];
    }
    data[offset] = Math.round(color[0] * 255);
    data[offset + 1] = Math.round(color[1] * 255);
    data[offset + 2] = Math.round(color[2] * 255);
    // Alpha encodes the overlay role: 0 neutral, 128 player, 255 relationship.
    // This keeps all lookups in one tiny texture while preserving grey neutrals.
    data[offset + 3] = isPlayer ? 128 : relation === 'neutral' && !kind ? 0 : 255;
  }
  return data;
}
