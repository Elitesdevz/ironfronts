import type {
  DiplomacyBusyAction, DiplomacyCountryView, DiplomacyMessageView,
  DiplomacyProposalView, DiplomacyView, UiStore
} from '../ui/ui-state';
import { RemoteGameSession } from '../client/remote-session';
import type { Notify } from './notifications';

export function diplomacyRelation(session: RemoteGameSession, countryId: number): 'neutral' | 'allied' | 'war' {
  const a = Math.min(session.playerCountryId, countryId);
  const b = Math.max(session.playerCountryId, countryId);
  const relation = session.state.relations[`${a}:${b}`] ?? 'peace';
  return relation === 'allied' || relation === 'war' ? relation : 'neutral';
}

export function createDiplomacyPresentation(uiStore: UiStore, pushNotification: Notify) {
  const readDiplomacyMessages = new Set<string>();
  const announcedDiplomacyItems = new Set<string>();
  const diplomacyProposalStatuses = new Map<string, string>();
  const tradeProposalStatuses = new Map<string, string>();
  let diplomacyBootstrapped = false;
  function sameDiplomacyView(previous: DiplomacyView, next: DiplomacyView): boolean {
    const sameCountries = previous.countries.length === next.countries.length
      && previous.countries.every((country: DiplomacyCountryView, index) => {
        const candidate = next.countries[index];
        return country.id === candidate.id && country.name === candidate.name
          && country.color === candidate.color && country.controller === candidate.controller
          && country.alive === candidate.alive && country.relation === candidate.relation
          && country.unreadCount === candidate.unreadCount
          && country.incomingProposalCount === candidate.incomingProposalCount;
      });
    const sameMessages = previous.messages.length === next.messages.length
      && previous.messages.every((message: DiplomacyMessageView, index) => {
        const candidate = next.messages[index];
        return message.id === candidate.id && message.fromCountryId === candidate.fromCountryId
          && message.toCountryId === candidate.toCountryId && message.body === candidate.body
          && message.sentAtTick === candidate.sentAtTick;
      });
    const sameProposals = previous.proposals.length === next.proposals.length
      && previous.proposals.every((proposal: DiplomacyProposalView, index) => {
        const candidate = next.proposals[index];
        return proposal.id === candidate.id && proposal.fromCountryId === candidate.fromCountryId
          && proposal.toCountryId === candidate.toCountryId && proposal.kind === candidate.kind
          && proposal.status === candidate.status && proposal.createdAtTick === candidate.createdAtTick
          && proposal.resolvedAtTick === candidate.resolvedAtTick;
      });
    const sameTradeProposals = previous.tradeProposals.length === next.tradeProposals.length
      && previous.tradeProposals.every((proposal, index) => {
        const candidate = next.tradeProposals[index];
        return proposal.id === candidate.id && proposal.status === candidate.status
          && proposal.resolvedAtTick === candidate.resolvedAtTick;
      });
    return previous.viewerCountryId === next.viewerCountryId
      && previous.selectedCountryId === next.selectedCountryId
      && previous.busy === next.busy && previous.feedback === next.feedback
      && sameCountries && sameMessages && sameProposals && sameTradeProposals;
  }

  /**
   * Cheap fingerprint of everything the diplomacy view actually depends on.
   * `session.state` is a fresh `structuredClone` on every server update (see
   * replica-store.ts), so `projection.countries`/`.relations`/`.diplomacy` never
   * hold a stable reference to compare against even when nothing diplomatic
   * changed — only a value-based signature can tell. Linear in country count
   * with plain string concatenation, versus the full rebuild below which sorts
   * the roster and, for every country, filters the messages/proposals arrays.
   */
  let lastDiplomacySignature = '';
  function diplomacySignature(projection: RemoteGameSession['state']): string {
    const diplomacy = projection.diplomacy ?? { messages: [], proposals: [], tradeProposals: [] };
    const relations = Object.keys(projection.relations).sort()
      .map((key) => `${key}:${projection.relations[key]}`).join(',');
    const messages = diplomacy.messages.map((m) => `${m.id}:${m.toCountryId}`).join(',');
    const proposals = diplomacy.proposals.map((p) => `${p.id}:${p.status}`).join(',');
    const tradeProposals = (diplomacy.tradeProposals ?? []).map((p) => `${p.id}:${p.status}`).join(',');
    // name/color/controller are effectively immutable once a country exists;
    // only id + alive (capitulation) actually needs to be tracked here.
    let countries = '';
    for (const country of Object.values(projection.countries)) countries += `${country.id}${country.alive ? 1 : 0}`;
    return `${relations}|${messages}|${proposals}|${tradeProposals}|${countries}`;
  }

  function syncDiplomacyView(session: RemoteGameSession, selectedCountryId?: number): void {
    const projection = session.state;
    const diplomacy = projection.diplomacy ?? { messages: [], proposals: [], tradeProposals: [] };
    const tradeProposals = diplomacy.tradeProposals ?? [];
    if (!diplomacyBootstrapped) {
      for (const message of diplomacy.messages) announcedDiplomacyItems.add(`message:${message.id}`);
      for (const proposal of diplomacy.proposals) announcedDiplomacyItems.add(`proposal:${proposal.id}`);
      for (const proposal of tradeProposals) announcedDiplomacyItems.add(`trade:${proposal.id}`);
      diplomacyBootstrapped = true;
    }
    for (const message of diplomacy.messages) {
      const key = `message:${message.id}`;
      if (!announcedDiplomacyItems.has(key) && message.toCountryId === projection.viewerCountryId) {
        pushNotification('diplomacy', 'Incoming diplomatic cable',
          `${projection.countries[message.fromCountryId]?.name ?? 'Foreign office'} sent a message.`);
        announcedDiplomacyItems.add(key);
      }
    }
    for (const proposal of diplomacy.proposals) {
      const key = `proposal:${proposal.id}`;
      const previousStatus = diplomacyProposalStatuses.get(proposal.id);
      if (previousStatus && previousStatus !== proposal.status && proposal.fromCountryId === projection.viewerCountryId) {
        const other = projection.countries[proposal.toCountryId]?.name ?? 'Foreign office';
        pushNotification('diplomacy', 'Diplomatic proposal resolved', `${other} ${proposal.status} your ${proposal.kind} proposal.`);
      }
      diplomacyProposalStatuses.set(proposal.id, proposal.status);
      if (!announcedDiplomacyItems.has(key) && proposal.toCountryId === projection.viewerCountryId
        && proposal.status === 'pending') {
        pushNotification('diplomacy', 'Diplomatic proposal received',
          `${projection.countries[proposal.fromCountryId]?.name ?? 'Foreign office'} sent a ${proposal.kind} proposal.`);
        announcedDiplomacyItems.add(key);
      }
    }
    for (const proposal of tradeProposals) {
      const key = `trade:${proposal.id}`;
      const previousStatus = tradeProposalStatuses.get(proposal.id);
      if (previousStatus && previousStatus !== proposal.status && proposal.fromCountryId === projection.viewerCountryId) {
        const other = projection.countries[proposal.toCountryId]?.name ?? 'Foreign office';
        pushNotification('diplomacy', 'Trade offer resolved', `${other} ${proposal.status} your trade offer.`);
      }
      tradeProposalStatuses.set(proposal.id, proposal.status);
      if (!announcedDiplomacyItems.has(key) && proposal.toCountryId === projection.viewerCountryId
        && proposal.status === 'pending') {
        pushNotification('diplomacy', 'Trade offer received',
          `${projection.countries[proposal.fromCountryId]?.name ?? 'Foreign office'} sent a trade offer.`);
        announcedDiplomacyItems.add(key);
      }
    }
    // The explicit-selection call sites (picking a country in the panel) always
    // need to rebuild since `target` below can change with nothing else
    // different; the periodic/event-driven calls only need to when something
    // diplomacy actually cares about changed.
    if (selectedCountryId === undefined) {
      const signature = diplomacySignature(projection);
      if (signature === lastDiplomacySignature) return;
      lastDiplomacySignature = signature;
    } else {
      lastDiplomacySignature = diplomacySignature(projection);
    }
    const current = uiStore.get().diplomacy;
    const target = selectedCountryId ?? current.selectedCountryId;
    const countries = Object.values(projection.countries)
      .filter((country) => country.id !== projection.viewerCountryId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((country) => {
        const messages = diplomacy.messages.filter((message) =>
          (message.fromCountryId === projection.viewerCountryId && message.toCountryId === country.id)
          || (message.toCountryId === projection.viewerCountryId && message.fromCountryId === country.id));
        const incoming = diplomacy.proposals.filter((proposal) =>
          proposal.status === 'pending' && proposal.toCountryId === projection.viewerCountryId
          && proposal.fromCountryId === country.id).length
          + tradeProposals.filter((proposal) =>
            proposal.status === 'pending' && proposal.toCountryId === projection.viewerCountryId
            && proposal.fromCountryId === country.id).length;
        return {
          id: country.id, name: country.name, color: country.color, controller: country.controller,
          alive: country.alive, relation: diplomacyRelation(session, country.id),
          unreadCount: messages.filter((message) => message.toCountryId === projection.viewerCountryId
            && !readDiplomacyMessages.has(message.id)).length,
          incomingProposalCount: incoming,
        };
      });
    const selected = countries.some((country) => country.id === target) ? target : (countries[0]?.id ?? null);
    const selectedMessages = selected === null ? [] : diplomacy.messages.filter((message) =>
      (message.fromCountryId === projection.viewerCountryId && message.toCountryId === selected)
      || (message.toCountryId === projection.viewerCountryId && message.fromCountryId === selected));
    const selectedProposals = selected === null ? [] : diplomacy.proposals.filter((proposal) =>
      proposal.fromCountryId === selected || proposal.toCountryId === selected);
    const selectedTradeProposals = selected === null ? [] : tradeProposals.filter((proposal) =>
      proposal.fromCountryId === selected || proposal.toCountryId === selected);
    const next: DiplomacyView = {
      viewerCountryId: projection.viewerCountryId,
      countries,
      selectedCountryId: selected,
      messages: selectedMessages,
      proposals: selectedProposals,
      tradeProposals: selectedTradeProposals,
      busy: current.busy,
      feedback: current.feedback,
    };
    if (!sameDiplomacyView(current, next)) uiStore.patch({ diplomacy: next });
  }

  function markDiplomacyRead(session: RemoteGameSession, countryId: number): void {
    for (const message of session.state.diplomacy?.messages ?? []) {
      if (message.fromCountryId === countryId || message.toCountryId === countryId) readDiplomacyMessages.add(message.id);
    }
  }

  function diplomacyCommand(
    session: RemoteGameSession, action: DiplomacyBusyAction, send: (done: (ok: boolean) => void) => { ok: true },
  ): void {
    uiStore.patch({ diplomacy: { ...uiStore.get().diplomacy, busy: action, feedback: null } });
    send((ok) => {
      const labels: Record<DiplomacyBusyAction, string> = {
        message: 'Cable sent.', alliance: 'Alliance proposal sent.', peace: 'Peace offer sent.',
        'declare-war': 'War declared.', 'end-alliance': 'Alliance ended.', 'proposal-response': 'Proposal response sent.',
        'trade-offer': 'Trade offer sent.', 'trade-response': 'Trade response sent.',
      };
      uiStore.patch({ diplomacy: { ...uiStore.get().diplomacy, busy: null, feedback: ok ? labels[action] : 'Command rejected.' } });
      syncDiplomacyView(session);
    });
  }

  function marketCommand(send: (done: (ok: boolean) => void) => { ok: true }): void {
    uiStore.patch({ market: { busy: true, feedback: null } });
    send((ok) => {
      uiStore.patch({ market: { busy: false, feedback: ok ? null : 'Trade rejected.' } });
    });
  }

  return { syncDiplomacyView, markDiplomacyRead, diplomacyCommand, marketCommand };
}
