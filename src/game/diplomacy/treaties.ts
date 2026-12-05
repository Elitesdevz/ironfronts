import { nextRecordId, validateCountries } from '../diplomacy';
import { relationOf, setRelation, type GameState } from '../game-state';
import type { CommandResult } from '../commands/types';
import type { SimContext } from '../sim-context';
import { MAX_TREATY_DAYS, REAL_DAY_MS, TREATY_KINDS, treatyCancelableAt, type TreatyTerms } from '../treaty-rules';
import { activeTreaty, pairTreaties, saveTreaty, withdrawDirectTrades } from './treaty-effects';
import { returnTransportToAnchor } from '../movement/naval';

type TreatyContext = Pick<SimContext, 'state' | 'wallTimeMs' | 'world'>;

export function treatyProposalIssue(state: GameState, from: number, to: number, terms: TreatyTerms, replacingId?: string): string | undefined {
  const { kind, durationDays } = terms;
  if (!TREATY_KINDS.includes(kind) || !Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_TREATY_DAYS) {
    return `Set a minimum duration of 1–${MAX_TREATY_DAYS} real days.`;
  }
  const relation = relationOf(state, from, to);
  if (kind === 'peace' || kind === 'ceasefire') {
    if (relation !== 'war') return 'This treaty requires an ongoing war.';
  } else if (relation === 'war') return 'End the war before proposing this treaty.';
  if (kind === 'alliance' && relation === 'allied') return 'These countries are already allied.';
  if (pairTreaties(state, from, to).some(treaty => treaty.id !== replacingId && treaty.kind === kind
    && (treaty.status === 'pending' || treaty.status === 'active'))) return 'A treaty of this type is already pending or active.';
  return undefined;
}

export function proposeTreaty(ctx: TreatyContext, from: number, to: number, terms: TreatyTerms, amendingId?: string): CommandResult {
  const { state } = ctx;
  const invalid = validateCountries(state, from, to);
  if (invalid) return invalid;
  const original = amendingId ? state.treaties?.[amendingId] : undefined;
  if (amendingId && (!original || original.status !== 'pending' || original.toCountryId !== from || original.fromCountryId !== to)) {
    return { ok: false, reason: 'Only the recipient can amend a pending treaty.' };
  }
  if (original?.kind === terms.kind && original.durationDays === terms.durationDays) {
    return { ok: false, reason: 'Change the treaty type or its minimum duration.' };
  }
  const reason = treatyProposalIssue(state, from, to, terms, original?.id);
  if (reason) return { ok: false, reason };
  const now = ctx.wallTimeMs ?? Date.now();
  const id = nextRecordId(state, 'treaty');
  if (original) saveTreaty(state, { ...original, status: 'amended', endedAtEpochMs: now, endedByCountryId: from });
  saveTreaty(state, { id, ...terms, fromCountryId: from, toCountryId: to, status: 'pending',
    createdAtTick: state.simulationTick, createdAtEpochMs: now, amendedFromId: original?.id });
  return { ok: true, orderId: id };
}

function haltOrdersBetween(ctx: TreatyContext, a: number, b: number): void {
  const { state, world } = ctx;
  for (const army of Object.values(state.armies)) {
    if (army.ownerCountryId !== a && army.ownerCountryId !== b) continue;
    const opponent = army.ownerCountryId === a ? b : a;
    const targetsOpponent = (order: typeof army.order): boolean => Boolean(order && (
      (order.target?.kind === 'army' && state.armies[order.target.armyId]?.ownerCountryId === opponent)
      || state.provinceOwners[world.provinceAt(order.destX, order.destZ)] === opponent));
    if (army.order && targetsOpponent(army.order) && army.status !== 'retreating') {
      if (army.navalCrossing && army.status !== 'disembarking') returnTransportToAnchor(army, army.order);
      else if (army.navalCrossing) army.order.path.length = 0;
      else {
        army.order = null;
        army.navalRoute = [];
        if (army.status === 'moving') army.status = 'idle';
      }
    }
    if (army.suspendedOrder && targetsOpponent(army.suspendedOrder)) army.suspendedOrder = null;
    if (army.artillery?.targetArmyId && state.armies[army.artillery.targetArmyId]?.ownerCountryId === opponent) {
      army.artillery.targetArmyId = null;
      army.artillery.manualTarget = false;
    }
    if (army.navalTargetArmyId && state.armies[army.navalTargetArmyId]?.ownerCountryId === opponent) army.navalTargetArmyId = null;
  }
}

export function respondTreaty(ctx: TreatyContext, countryId: number, id: string, action: 'accept' | 'reject' | 'withdraw' | 'cancel'): CommandResult {
  const { state } = ctx;
  const treaty = state.treaties?.[id];
  if (!treaty || (countryId !== treaty.fromCountryId && countryId !== treaty.toCountryId)) {
    return { ok: false, reason: 'Treaty unavailable.' };
  }
  const now = ctx.wallTimeMs ?? Date.now();
  const { fromCountryId: from, toCountryId: to, kind } = treaty;
  if (action === 'cancel') {
    if (treaty.status !== 'active') return { ok: false, reason: 'The treaty is no longer active.' };
    if (now < treatyCancelableAt(treaty)) return { ok: false, reason: 'The minimum treaty duration has not passed.' };
    saveTreaty(state, { ...treaty, status: 'cancelled', endedAtEpochMs: now, endedByCountryId: countryId });
    if (kind === 'alliance' && relationOf(state, from, to) === 'allied') setRelation(state, from, to, 'peace', now);
    withdrawDirectTrades(state, from, to);
    return { ok: true };
  }
  if (treaty.status !== 'pending' || countryId !== (action === 'withdraw' ? from : to)) {
    return { ok: false, reason: 'This treaty action is unavailable.' };
  }
  if (action !== 'accept') {
    saveTreaty(state, { ...treaty, status: action === 'withdraw' ? 'withdrawn' : 'rejected', endedAtEpochMs: now, endedByCountryId: countryId });
    return { ok: true };
  }
  const invalid = validateCountries(state, from, to);
  if (invalid) return invalid;
  const reason = treatyProposalIssue(state, from, to, treaty, treaty.id);
  if (reason) return { ok: false, reason };
  saveTreaty(state, { ...treaty, status: 'active', acceptedAtEpochMs: now });
  if (kind === 'alliance') setRelation(state, from, to, 'allied', now);
  if (kind === 'peace') {
    setRelation(state, from, to, 'peace', now);
    const ceasefire = activeTreaty(state, from, to, 'ceasefire');
    if (ceasefire) saveTreaty(state, { ...ceasefire, status: 'cancelled', endedAtEpochMs: now });
    for (const other of pairTreaties(state, from, to)) {
      if (other.status === 'pending' && other.kind === 'ceasefire') saveTreaty(state, { ...other, status: 'withdrawn', endedAtEpochMs: now });
    }
  }
  if (kind === 'ceasefire' || kind === 'peace') haltOrdersBetween(ctx, from, to);
  return { ok: true };
}

export function migrateLegacyTreaties(state: GameState, now = Date.now()): void {
  if (state.treaties) return;
  state.treaties = {};
  for (const [key, relation] of Object.entries(state.relations)) {
    if (relation !== 'allied') continue;
    const [fromCountryId, toCountryId] = key.split(':').map(Number);
    const id = nextRecordId(state, 'treaty');
    saveTreaty(state, { id, fromCountryId, toCountryId, kind: 'alliance', status: 'active', durationDays: 1,
      createdAtTick: 0, createdAtEpochMs: now - REAL_DAY_MS, acceptedAtEpochMs: now - REAL_DAY_MS });
  }
  for (const proposal of Object.values(state.diplomacyProposals ?? {})) {
    if (proposal.status !== 'pending') continue;
    const kind = proposal.kind;
    if (treatyProposalIssue(state, proposal.fromCountryId, proposal.toCountryId, { kind, durationDays: 1 })) continue;
    const id = nextRecordId(state, 'treaty');
    saveTreaty(state, { id, kind, fromCountryId: proposal.fromCountryId, toCountryId: proposal.toCountryId,
      durationDays: 1, status: 'pending', createdAtTick: proposal.createdAtTick, createdAtEpochMs: now });
    proposal.status = 'withdrawn';
    proposal.resolvedAtTick = state.simulationTick;
  }
}
