import type { TreatyCommandPayload } from '@ironfronts/protocol';
import {
  AI_TREATY_ACCEPTANCE, MAX_TREATY_DAYS, TREATY_DETAILS, TREATY_KINDS, treatyAcceptance, treatyCancelableAt,
  type Treaty, type TreatyKind, type TreatyStatus,
} from '../game/treaty-rules';
import { createFlag } from './flags';
import { createIcon } from './icons';
import type { DiplomacyCountryView, DiplomacyView } from './ui-state';
import { bindWindowDrag } from './window-drag';
import './styles/treaties.css';

export type TreatySubmit = (command: TreatyCommandPayload) => Promise<{ ok: boolean; reason?: string }>;
export type TreatyAction = Extract<TreatyCommandPayload, { type: 'respondTreaty' }>['action'];

export const TREATY_STATUS_LABELS: Record<TreatyStatus, string> = {
  pending: 'Awaiting approval', active: 'Active', rejected: 'Rejected', withdrawn: 'Withdrawn',
  amended: 'Counterproposal sent', cancelled: 'Cancelled', breached: 'Breached',
};

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const formatTreatyTime = (time: number): string => timeFormat.format(time);
export const formatTreatyDays = (days: number): string => `${days} real ${days === 1 ? 'day' : 'days'}`;

export function treatyElement<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function treatyButton(label: string, primary = false): HTMLButtonElement {
  const button = treatyElement('button', `ifg-treaty-button${primary ? ' is-primary' : ''}`, label);
  button.type = 'button';
  return button;
}

export function treatyLabel(kind: TreatyKind): HTMLElement {
  const label = treatyElement('span', 'ifg-treaty-type', TREATY_DETAILS[kind].label);
  label.style.setProperty('--treaty-color', TREATY_DETAILS[kind].color);
  return label;
}

export function treatyActionButton(action: TreatyAction): HTMLButtonElement {
  const labels: Record<TreatyAction, string> = { accept: 'Accept Treaty', reject: 'Reject', withdraw: 'Withdraw', cancel: 'Cancel Treaty' };
  return treatyButton(labels[action], action === 'accept');
}

export function updateCancelButton(button: HTMLButtonElement, treaty: Treaty, now: number): void {
  const availableAt = treatyCancelableAt(treaty);
  button.disabled = now < availableAt;
  button.title = button.disabled && Number.isFinite(availableAt) ? `Can cancel from ${formatTreatyTime(availableAt)}` : '';
}

export function openTreatyDialog(
  country: DiplomacyCountryView, initial: Treaty | null, readView: () => DiplomacyView,
  now: () => number, submit: TreatySubmit, onClose: () => void,
) {
  let mode: 'draft' | 'detail' = initial ? 'detail' : 'draft';
  let amending = false;
  let busy = false;
  let kind: TreatyKind = initial?.kind ?? (country.relation === 'war' ? 'ceasefire' : 'tradeAccord');
  const dialog = treatyElement('dialog', 'ifg-treaty');
  const header = treatyElement('header', 'ifg-treaty__header');
  const title = treatyElement('h2', '', initial ? 'View Treaty' : 'Propose Treaty');
  const closeButton = treatyButton('');
  closeButton.setAttribute('aria-label', 'Close treaty');
  closeButton.append(createIcon('close'));
  header.append(title, closeButton);
  bindWindowDrag(dialog, header);
  const identity = treatyElement('div', 'ifg-treaty__identity');
  identity.append(treatyElement('strong', '', readView().viewerName ?? 'Your command'), createIcon('nav-diplomacy'),
    createFlag(country.name, country.color, 'command'), treatyElement('strong', '', country.name));

  const form = treatyElement('form', 'ifg-treaty__form');
  const layout = treatyElement('div', 'ifg-treaty__layout');
  const roster = treatyElement('div', 'ifg-treaty__roster');
  roster.append(treatyElement('h3', '', 'Treaty types'));
  const choices = new Map<TreatyKind, HTMLButtonElement>();
  for (const type of TREATY_KINDS) {
    const option = treatyButton('');
    option.append(treatyLabel(type));
    option.addEventListener('click', () => { kind = type; refresh(); });
    choices.set(type, option);
    roster.append(option);
  }
  const terms = treatyElement('article', 'ifg-treaty__terms');
  const termTitle = treatyElement('h3');
  const description = treatyElement('p');
  const activeUntil = treatyElement('p', 'ifg-treaty__time');
  const activity = treatyElement('span', 'ifg-treaty__status');
  terms.append(termTitle, description, activeUntil, activity);
  const conditions = treatyElement('aside', 'ifg-treaty__conditions');
  const durationLabel = treatyElement('label', '', 'Minimum duration (real days)');
  const duration = treatyElement('input');
  duration.type = 'number'; duration.min = '1'; duration.max = String(MAX_TREATY_DAYS); duration.step = '1';
  duration.required = true; duration.value = String(initial?.durationDays ?? 3);
  durationLabel.append(duration);
  const presets = treatyElement('div', 'ifg-treaty__presets');
  for (const days of [1, 3, 7, 14]) {
    const button = treatyButton(`${days}d`);
    button.setAttribute('aria-label', formatTreatyDays(days));
    button.addEventListener('click', () => { duration.value = String(days); refresh(); });
    presets.append(button);
  }
  const note = treatyElement('p', '', 'The treaty stays active until a party cancels it.');
  const score = treatyElement('section', 'ifg-treaty__score');
  const scoreValue = treatyElement('strong');
  const scoreBar = treatyElement('progress'); scoreBar.max = 100; scoreBar.setAttribute('aria-label', 'AI acceptance');
  const scoreNote = treatyElement('small');
  score.append(treatyElement('h3', '', 'AI acceptance'), scoreValue, scoreBar, scoreNote);
  conditions.append(durationLabel, presets, note, score);
  layout.append(roster, terms, conditions);

  const footer = treatyElement('footer', 'ifg-treaty__footer');
  const feedback = treatyElement('p', 'ifg-treaty__feedback'); feedback.setAttribute('role', 'status');
  const controls = treatyElement('div', 'ifg-treaty__controls');
  const submitButton = treatyButton('Send Proposal', true); submitButton.type = 'submit';
  footer.append(feedback, controls);
  form.append(layout, footer);
  dialog.append(header, identity, form);
  let actionKey = '';

  const currentTreaty = () => readView().treaties?.find(item => item.id === initial?.id) ?? initial;
  const unavailable = (type: TreatyKind): string | undefined => {
    const view = readView();
    const currentCountry = view.countries.find(item => item.id === country.id) ?? country;
    if (!currentCountry.alive) return 'This country no longer holds territory.';
    const conflicting = view.treaties?.some(t => t.kind === type && (!amending || t.id !== initial?.id)
      && (t.status === 'pending' || t.status === 'active'));
    return conflicting ? 'A treaty of this type is already pending or active.' : view.treatyQuotes?.[type]?.unavailable;
  };

  async function send(command: TreatyCommandPayload): Promise<void> {
    if (busy) return;
    busy = true;
    feedback.textContent = '';
    refresh();
    const result = await submit(command);
    busy = false;
    if (!dialog.open) return;
    if (result.ok) dialog.close();
    else { feedback.textContent = result.reason ?? 'Treaty action was rejected.'; refresh(); }
  }

  function detailActions(treaty: Treaty): void {
    const viewer = readView().viewerCountryId;
    const incoming = viewer === treaty.toCountryId;
    const canCancel = now() >= treatyCancelableAt(treaty);
    const key = `${treaty.status}:${canCancel}:${busy}`;
    if (actionKey === key) return;
    actionKey = key;
    controls.replaceChildren();
    const add = (action: TreatyAction): void => {
      const button = treatyActionButton(action);
      if (action === 'cancel') updateCancelButton(button, treaty, now());
      button.disabled ||= busy;
      button.addEventListener('click', () => void send({ type: 'respondTreaty', treatyId: treaty.id, action }));
      controls.append(button);
    };
    if (treaty.status === 'active') add('cancel');
    if (treaty.status !== 'pending') return;
    if (!incoming) { add('withdraw'); return; }
    add('reject');
    const amend = treatyButton('Propose Amendments');
    amend.disabled = busy;
    amend.addEventListener('click', () => {
      amending = true; mode = 'draft'; actionKey = '';
      if (Number(duration.value) > 1) duration.value = String(Number(duration.value) - 1);
      refresh();
    });
    controls.append(amend);
    add('accept');
  }

  function refresh(): void {
    const treaty = currentTreaty();
    const draft = mode === 'draft';
    roster.hidden = !draft;
    conditions.hidden = !draft;
    layout.classList.toggle('is-detail', !draft);
    title.textContent = draft ? (amending ? 'Amend Treaty' : 'Propose Treaty') : 'View Treaty';
    dialog.setAttribute('aria-label', title.textContent);
    const type = draft ? kind : treaty?.kind ?? kind;
    const detail = TREATY_DETAILS[type];
    terms.style.setProperty('--treaty-color', detail.color);
    termTitle.textContent = detail.label;
    description.textContent = detail.description;
    activeUntil.hidden = draft;
    activity.hidden = draft;
    durationLabel.hidden = !draft;
    presets.hidden = !draft;
    note.hidden = !draft;
    score.hidden = !draft || country.controller === 'player';
    if (!draft && treaty) {
      activity.dataset.status = treaty.status;
      activity.textContent = TREATY_STATUS_LABELS[treaty.status];
      const start = treaty.acceptedAtEpochMs;
      const canCancelAt = treatyCancelableAt(treaty);
      activeUntil.textContent = `${formatTreatyDays(treaty.durationDays)} minimum${start !== undefined ? ` · Signed ${formatTreatyTime(start)}` : ''}`;
      if (treaty.status === 'active' && Number.isFinite(canCancelAt)) activeUntil.textContent += now() >= canCancelAt
        ? ' · Either party may cancel' : ` · Cancellation opens ${formatTreatyTime(canCancelAt)}`;
      if (treaty.endedAtEpochMs !== undefined) activeUntil.textContent += ` · Resolved ${formatTreatyTime(treaty.endedAtEpochMs)}`;
      detailActions(treaty);
      return;
    }
    for (const [option, button] of choices) {
      const reason = unavailable(option);
      button.disabled = busy || Boolean(reason);
      button.title = reason ?? '';
      button.setAttribute('aria-pressed', String(option === kind));
    }
    const duplicate = amending && initial?.kind === kind && initial.durationDays === duration.valueAsNumber;
    const reason = unavailable(kind);
    const assessment = readView().treatyQuotes?.[kind];
    const rating = assessment && !reason ? treatyAcceptance(assessment, duration.valueAsNumber || 1) : 0;
    scoreBar.value = rating;
    scoreValue.textContent = assessment && !reason ? `${rating}%` : '—';
    scoreNote.textContent = reason ?? (rating >= AI_TREATY_ACCEPTANCE ? 'Likely to accept' : rating >= 35 ? 'May counter or reject' : 'Likely to reject');
    if (!controls.contains(submitButton)) controls.replaceChildren(submitButton);
    submitButton.textContent = amending ? 'Send Counterproposal' : 'Send Proposal';
    submitButton.disabled = busy || !duration.validity.valid || Boolean(reason) || duplicate;
  }

  closeButton.addEventListener('click', () => dialog.close());
  duration.addEventListener('input', refresh);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (mode !== 'draft' || submitButton.disabled) return;
    void send({ type: 'proposeTreaty', targetCountryId: country.id, kind, durationDays: duration.valueAsNumber, amendId: amending ? initial?.id : undefined });
  });
  const timer = window.setInterval(refresh, 1_000);
  dialog.addEventListener('close', () => { window.clearInterval(timer); dialog.remove(); onClose(); }, { once: true });
  document.body.append(dialog);
  if (!initial && unavailable(kind)) kind = TREATY_KINDS.find(candidate => !unavailable(candidate)) ?? kind;
  refresh();
  dialog.showModal();
  return { refresh, close: () => dialog.close() };
}
