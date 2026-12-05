import type { SimContext } from '../../sim-context';
import { relationOf, type TradeLeg } from '../../game-state';
import { AI_TREATY_ACCEPTANCE, treatyAcceptance, type Treaty, type TreatyKind } from '../../treaty-rules';
import { assessDiplomacy, assessTreaty, type DiplomacyAssessment } from '../../diplomacy/assessment';
import { pairTreaties } from '../../diplomacy/treaty-effects';
import { proposeTreaty, respondTreaty } from '../../diplomacy/treaties';
import { MARKET_REFERENCE_CENTS } from '../../economy/market-rules';
import { respondResourceTrade } from '../../trade';

const MINUTE = 60_000;
const alternative: Partial<Record<TreatyKind, TreatyKind>> = {
  alliance: 'intelligence', defensivePact: 'intelligence', rightOfWay: 'tradeAccord', peace: 'ceasefire',
};

function decide(ctx: SimContext, intel: DiplomacyAssessment, treaty: Treaty): void {
  const { state } = ctx;
  const { fromCountryId: from, toCountryId: to, kind, durationDays, id } = treaty;
  const assessment = assessTreaty(state, intel, from, to, kind, id);
  const score = treatyAcceptance(assessment, durationDays);
  if (score >= AI_TREATY_ACCEPTANCE && respondTreaty(ctx, to, id, 'accept').ok) return;
  if (!treaty.amendedFromId && !assessment.unavailable && score >= 35) {
    for (let days = Math.min(7, durationDays - 1); days >= 1; days--) {
      if (treatyAcceptance(assessment, days) >= AI_TREATY_ACCEPTANCE && proposeTreaty(ctx, to, from, { kind, durationDays: days }, id).ok) return;
    }
    const fallback = alternative[kind];
    if (fallback && treatyAcceptance(assessTreaty(state, intel, from, to, fallback, id), 2) >= AI_TREATY_ACCEPTANCE
      && proposeTreaty(ctx, to, from, { kind: fallback, durationDays: 2 }, id).ok) return;
  }
  respondTreaty(ctx, to, id, 'reject');
}

function initiate(ctx: SimContext, intel: DiplomacyAssessment, from: number, now: number): void {
  const { state } = ctx;
  const foes = intel.enemies.get(from) ?? new Set<number>();
  const neighbors = intel.neighbors.get(from) ?? new Set<number>();
  let best: { to: number; kind: TreatyKind; days: number; interest: number } | undefined;
  for (const to of new Set([...foes, ...neighbors])) {
    if (!intel.live.has(to)) continue;
    const previous = pairTreaties(state, from, to);
    if (previous.some(t => t.status === 'pending' || (t.fromCountryId === from && now - t.createdAtEpochMs < 120 * MINUTE))) continue;
    const war = relationOf(state, from, to) === 'war';
    const sharedThreat = [...foes].some(id => intel.enemies.get(to)?.has(id));
    const candidates: TreatyKind[] = war ? ['peace', 'ceasefire']
      : sharedThreat ? ['defensivePact', 'alliance', 'intelligence'] : ['tradeAccord', 'rightOfWay'];
    for (const kind of candidates) {
      const days = war ? 1 : 3;
      const interest = treatyAcceptance(assessTreaty(state, intel, to, from, kind), days);
      const other = treatyAcceptance(assessTreaty(state, intel, from, to, kind), days);
      if (interest < (war ? 74 : 72) || (state.countries[to]?.controller !== 'player' && other < AI_TREATY_ACCEPTANCE)) continue;
      const priority = interest + (war ? 15 : sharedThreat ? 9 : 0);
      if (!best || priority > best.interest) best = { to, kind, days, interest: priority };
    }
  }
  if (best) proposeTreaty(ctx, from, best.to, { kind: best.kind, durationDays: best.days });
}

function tradeValue(leg: TradeLeg): number {
  return leg.amount * (leg.resource === 'funds' ? 1 : MARKET_REFERENCE_CENTS[leg.resource] / 100);
}

export function stepAiTreaties(ctx: SimContext, now: number, staggerOverdue = false): void {
  const { state } = ctx;
  const schedule = state.treatyAiSchedule ??= {};
  const active = new Set(Object.values(state.provinceOwners));
  let intel: DiplomacyAssessment | undefined;
  const proposals = Object.values(state.treaties ?? {}).filter(t => t.status === 'pending');
  const offers = Object.values(state.resourceTradeProposals ?? {}).filter(t => t.status === 'pending');
  for (const country of Object.values(state.countries)) {
    if (country.controller === 'player' || !active.has(country.id)) continue;
    const offset = (Math.imul(country.id, 0x9e3779b1) >>> 0) / 0x100000000;
    const timer = schedule[country.id] ??= { checkAt: now + offset * MINUTE, offerAt: now + (5 + offset * 40) * MINUTE };
    if (staggerOverdue && timer.checkAt < now) timer.checkAt = now + offset * MINUTE;
    if (staggerOverdue && timer.offerAt < now) timer.offerAt = now + (5 + offset * 40) * MINUTE;
    if (now < timer.checkAt) continue;
    timer.checkAt = now + (1 + offset * .5) * MINUTE;
    const proposal = proposals.find(t => t.toCountryId === country.id);
    if (proposal) decide(ctx, intel ??= assessDiplomacy(state, ctx.world), proposal);
    const offer = offers.find(t => t.toCountryId === country.id);
    if (offer) {
      const accept = tradeValue(offer.offer) >= tradeValue(offer.request) * 1.05;
      if (!respondResourceTrade(state, country.id, offer.id, accept).ok && accept) respondResourceTrade(state, country.id, offer.id, false);
    }
    if (now < timer.offerAt) continue;
    timer.offerAt = now + (45 + offset * 45) * MINUTE;
    if (!proposal) initiate(ctx, intel ??= assessDiplomacy(state, ctx.world), country.id, now);
  }
}
