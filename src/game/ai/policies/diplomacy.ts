import { combatTimeHours } from '../../session/time';
import type { SimContext } from '../../sim-context';
import { applyCommand } from '../../commands';
import type { AiMemory, Assessment } from '../assessment';

/** Preserve the prototype's two-week peace-offer pacing on the 1:1 timeline. */
const PEACE_OFFER_COOLDOWN_HOURS = 336;
/** Wars being fought at once before peace looks better than pride. */
const MULTI_FRONT_WARS = 3;

/**
 * 9. Answer peace offers honestly — accept while losing, refuse while winning —
 * and sue for peace when a losing country is fighting too many wars at once.
 * `proposeDiplomacy` only accepts a player-controlled recipient, so an offer
 * can only ever reach a human belligerent.
 */
export function negotiate(session: SimContext, memory: AiMemory, situation: Assessment): void {
  const state = session.state;
  for (const proposal of Object.values(state.diplomacyProposals ?? {})) {
    if (proposal.status !== 'pending' || proposal.kind !== 'peace') continue;
    if (proposal.toCountryId !== situation.countryId) continue;
    applyCommand(session, {
      type: 'respondDiplomacy', countryId: situation.countryId,
      proposalId: proposal.id, accept: situation.losing,
    });
    return;
  }
  if (!situation.losing || situation.enemyIds.size < MULTI_FRONT_WARS) return;
  const now = combatTimeHours(state.clock);
  const last = memory.lastPeaceOfferHours.get(situation.countryId);
  if (last !== undefined && now - last < PEACE_OFFER_COOLDOWN_HOURS) return;

  let target = -1;
  let targetSize = 0;
  for (const enemyId of situation.enemyIds) {
    if (state.countries[enemyId]?.controller !== 'player') continue;
    const size = situation.enemySizes.get(enemyId) ?? 0;
    if (size > targetSize) {
      targetSize = size;
      target = enemyId;
    }
  }
  if (target < 0) return;
  const done = applyCommand(session, {
    type: 'proposeDiplomacy', countryId: situation.countryId,
    targetCountryId: target, proposal: 'peace',
  }).ok;
  if (done) memory.lastPeaceOfferHours.set(situation.countryId, now);
}
