import { relationKey, relationOf, type GameState } from '../game-state';
import type { Treaty, TreatyKind } from '../treaty-rules';

interface TreatyIndex { pairs: Map<string, Treaty[]>; ceasefireCountries: Set<number> }
const indexes = new WeakMap<Record<string, Treaty>, TreatyIndex>();

function indexFor(treaties: Record<string, Treaty>): TreatyIndex {
  const cached = indexes.get(treaties);
  if (cached) return cached;
  const pairs = new Map<string, Treaty[]>();
  const ceasefireCountries = new Set<number>();
  for (const treaty of Object.values(treaties)) {
    const key = relationKey(treaty.fromCountryId, treaty.toCountryId);
    const pair = pairs.get(key) ?? [];
    pair.push(treaty);
    pairs.set(key, pair);
    if (treaty.status === 'active' && treaty.kind === 'ceasefire') {
      ceasefireCountries.add(treaty.fromCountryId);
      ceasefireCountries.add(treaty.toCountryId);
    }
  }
  const index = { pairs, ceasefireCountries };
  indexes.set(treaties, index);
  return index;
}

export function pairTreaties(state: GameState, a: number, b: number): readonly Treaty[] {
  return state.treaties ? indexFor(state.treaties).pairs.get(relationKey(a, b)) ?? [] : [];
}

export function saveTreaty(state: GameState, treaty: Treaty): void {
  state.treaties = { ...state.treaties, [treaty.id]: treaty };
}

export function activeTreaty(state: GameState, a: number, b: number, kind: TreatyKind): Treaty | undefined {
  return pairTreaties(state, a, b).find(treaty => treaty.status === 'active' && treaty.kind === kind);
}

export function hasCeasefire(state: GameState, countryId: number): boolean {
  return state.treaties ? indexFor(state.treaties).ceasefireCountries.has(countryId) : false;
}

export function areHostile(state: GameState, a: number, b: number): boolean {
  return relationOf(state, a, b) === 'war' && !activeTreaty(state, a, b, 'ceasefire');
}

export function hasPassage(state: GameState, a: number, b: number): boolean {
  return a === b || relationOf(state, a, b) === 'allied' || Boolean(activeTreaty(state, a, b, 'rightOfWay'));
}

export function sharesVision(state: GameState, a: number, b: number): boolean {
  return a === b || relationOf(state, a, b) === 'allied' || Boolean(activeTreaty(state, a, b, 'intelligence'));
}

export function permitsDirectTrade(state: GameState, a: number, b: number): boolean {
  return relationOf(state, a, b) === 'allied' || Boolean(activeTreaty(state, a, b, 'tradeAccord'));
}

export function withdrawDirectTrades(state: GameState, a: number, b: number): void {
  if (permitsDirectTrade(state, a, b)) return;
  for (const proposal of Object.values(state.resourceTradeProposals ?? {})) {
    if (proposal.status !== 'pending' || relationKey(proposal.fromCountryId, proposal.toCountryId) !== relationKey(a, b)) continue;
    proposal.status = 'withdrawn';
    proposal.resolvedAtTick = state.simulationTick;
  }
}
