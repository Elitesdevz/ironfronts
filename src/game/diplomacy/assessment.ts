import { relationKey, relationOf, type GameState } from '../game-state';
import { stackUnitCount } from '../units/army';
import type { WorldData } from '../world-data';
import { isMutualArticle, TREATY_KINDS, treatyHasArticle, type TreatyAssessment, type TreatyKind, type TreatyQuotes } from '../treaty-rules';
import { areHostile, pairTreaties } from './treaty-effects';
import { treatyArticleIssue } from './treaties';

export function assessDiplomacy(state: GameState, world: WorldData) {
  const strength = new Map<number, number>();
  const neighbors = new Map<number, Set<number>>();
  const enemies = new Map<number, Set<number>>();
  const live = new Set(Object.values(state.provinceOwners));
  const link = (index: Map<number, Set<number>>, a: number, b: number): void => {
    if (!index.has(a)) index.set(a, new Set());
    index.get(a)!.add(b);
  };
  for (const [provinceId, borders] of world.landNeighbors ?? []) {
    const owner = state.provinceOwners[provinceId];
    if (!owner) continue;
    for (const border of borders) {
      const neighbor = state.provinceOwners[border];
      if (neighbor && owner !== neighbor) link(neighbors, owner, neighbor);
    }
  }
  for (const army of Object.values(state.armies)) {
    strength.set(army.ownerCountryId, (strength.get(army.ownerCountryId) ?? 0) + stackUnitCount(army));
  }
  for (const [key, relation] of Object.entries(state.relations)) {
    if (relation !== 'war') continue;
    const [a, b] = key.split(':').map(Number);
    if (live.has(a) && live.has(b) && areHostile(state, a, b)) { link(enemies, a, b); link(enemies, b, a); }
  }
  return { strength, neighbors, enemies, live };
}

export type DiplomacyAssessment = ReturnType<typeof assessDiplomacy>;

export function assessTreaty(
  state: GameState, intel: DiplomacyAssessment, from: number, to: number, kind: TreatyKind, replacingId?: string,
): TreatyAssessment {
  if (!intel.live.has(from) || !intel.live.has(to)) return { base: 0, penaltyPerDay: 0, unavailable: 'A country no longer holds territory.' };
  let unavailable = treatyArticleIssue(state, from, to, kind, replacingId);
  if (!isMutualArticle(kind) && unavailable === 'A treaty of this type is already pending or active.') unavailable = undefined;
  const ours = intel.strength.get(to) ?? 0, theirs = intel.strength.get(from) ?? 0;
  const strength = Math.max(-1, Math.min(1, Math.log2((theirs + 8) / (ours + 8)) / 2));
  const ourWars = intel.enemies.get(to) ?? new Set<number>();
  const theirWars = intel.enemies.get(from) ?? new Set<number>();
  const neighbor = intel.neighbors.get(to)?.has(from) ? 1 : 0;
  const commonEnemies = Math.min(2, [...theirWars].filter(id => ourWars.has(id)).length);
  const hostileNeighbors = Math.min(3, [...ourWars].filter(id => intel.neighbors.get(to)?.has(id)).length);
  const previous = pairTreaties(state, from, to);
  const trust = previous.some(t => t.status === 'active') || relationOf(state, from, to) === 'allied' ? 12
    : previous.some(t => t.status === 'breached' && t.endedByCountryId === from) ? -16 : 0;
  const strain = Math.min(3, ourWars.size);
  const overseasWar = state.warStartedAtEpochMs?.[relationKey(from, to)] !== undefined && !neighbor ? 3 : 0;
  const values: Record<TreatyKind, readonly [number, number]> = {
    alliance: [48 + commonEnemies * 15 + strength * 11 + neighbor * 6 + trust - strain * 2, 1.15],
    defensivePact: [51 + commonEnemies * 12 + hostileNeighbors * 4 + strength * 10 + neighbor * 7 + trust - Math.min(3, theirWars.size) * 3, 1.25],
    rightOfWay: [58 + commonEnemies * 9 + neighbor * 6 + trust - Math.max(0, strength) * (neighbor ? 9 : 3), .9],
    ceasefire: [61 + strength * 19 + strain * 5 + overseasWar + trust, .65],
    intelligence: [66 + commonEnemies * 9 + trust + neighbor * 3 + strength * 3, .65],
    peace: [51 + strength * 23 + strain * 7 + overseasWar + trust, .8],
  };
  const [base, penaltyPerDay] = values[kind];
  return { base, penaltyPerDay, unavailable };
}

export function assessTreatyPackage(state: GameState, intel: DiplomacyAssessment, from: number, to: number, replacingId?: string): TreatyQuotes {
  const articles = Object.fromEntries(TREATY_KINDS.map(kind => {
    const incoming = pairTreaties(state, from, to).find(t => treatyHasArticle(t, kind) && t.status === 'pending' && t.toCountryId === from);
    return [kind, assessTreaty(state, intel, from, to, kind, replacingId ?? incoming?.id)];
  })) as TreatyQuotes['articles'];
  const nationalOutput = state.countries[to]?.income.funds ?? 0;
  const transferScale = 2 ** Math.round(Math.log2(Math.max(2_500, nationalOutput * 40)));
  return { articles, transferScale };
}

export function treatyQuotesFor(state: GameState, world: WorldData, viewer: number) {
  const intel = assessDiplomacy(state, world);
  return Object.fromEntries([...intel.live].filter(id => id > 0 && id !== viewer)
    .map(countryId => [countryId, assessTreatyPackage(state, intel, viewer, countryId)]));
}
