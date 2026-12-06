import type { SimContext } from '../../sim-context';
import { applyCommand } from '../../commands';
import type { Assessment } from '../assessment';

/** Compatibility for older command callers. New AI diplomacy runs through treaties. */
export function negotiate(session: SimContext, situation: Assessment): void {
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
}
