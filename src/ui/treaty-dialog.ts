import type { TreatyCommandPayload } from '@ironfronts/protocol';
import {
  AI_TREATY_ACCEPTANCE, isMutualArticle, MAX_TREATY_DAYS, MAX_TREATY_NAME, MAX_TREATY_TRANSFER, packageAcceptance,
  TREATY_DETAILS, TREATY_KINDS, TREATY_RESOURCE_LABELS, TREATY_RESOURCES, TREATY_SIDES, treatyArticles, treatyCancelableAt,
  treatyHasArticle, treatyTitle, type LegacyTreatyKind, type Treaty, type TreatyArticle, type TreatyArticles, type TreatyKind,
  type TreatyResource, type TreatySide, type TreatyStatus,
} from '../game/treaty-rules';
import { createFlag } from './flags';
import { createIcon, RESOURCE_ICON } from './icons';
import type { DiplomacyCountryView, DiplomacyView, ResourceLine } from './ui-state';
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

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function treatyButton(label: string, primary = false): HTMLButtonElement {
  const button = node('button', `ifg-treaty-button${primary ? ' is-primary' : ''}`, label);
  button.type = 'button';
  return button;
}

export function treatyLabel(kind: LegacyTreatyKind): HTMLElement {
  const label = node('span', 'ifg-treaty-type', TREATY_DETAILS[kind].label);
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

function resourceIcon(resource: TreatyResource): HTMLElement {
  return createIcon(resource === 'warheads' ? 'structure-ordnance' : RESOURCE_ICON[resource]);
}

function articleKey(article: TreatyArticle): string {
  return article.kind === 'transfer' ? article.resource : article.kind;
}

export function openTreatyDialog(
  country: DiplomacyCountryView, initial: Treaty | null, readView: () => DiplomacyView,
  resources: () => readonly ResourceLine[], now: () => number, submit: TreatySubmit, onClose: () => void,
) {
  let drafting = initial === null;
  let amending = false;
  let busy = false;
  const articles: TreatyArticles = { from: [], to: [] };
  const viewerName = readView().viewerName ?? 'Your command';
  const countries = { from: viewerName, to: country.name };
  const dialog = node('dialog', 'ifg-treaty');
  const header = node('header', 'ifg-treaty__header');
  const title = node('h2', '', drafting ? 'Propose Treaty' : 'View Treaty');
  const closeButton = treatyButton('');
  closeButton.setAttribute('aria-label', 'Close treaty');
  closeButton.append(createIcon('close'));
  header.append(title, closeButton);
  bindWindowDrag(dialog, header);

  const form = node('form', 'ifg-treaty__form');
  const layout = node('div', 'ifg-treaty__layout');
  const sheet = node('section', 'ifg-treaty__sheet');
  const parties = node('div', 'ifg-treaty__parties');
  parties.append(createFlag(viewerName, '#9e8957', 'command'), node('strong', '', viewerName),
    createIcon('nav-diplomacy'), node('strong', '', country.name), createFlag(country.name, country.color, 'command'));

  const metadata = node('div', 'ifg-treaty__metadata');
  const nameLabel = node('label', '', 'Treaty name');
  const name = node('input');
  name.type = 'text'; name.maxLength = MAX_TREATY_NAME; name.value = initial?.name ?? '';
  name.placeholder = 'Name this agreement';
  nameLabel.append(name);
  const durationLabel = node('label', '', 'Minimum term in real days');
  const duration = node('input');
  duration.type = 'number'; duration.min = '1'; duration.max = String(MAX_TREATY_DAYS); duration.step = '1';
  duration.required = true; duration.value = String(initial?.durationDays ?? 3);
  durationLabel.append(duration);
  const durationField = node('div', 'ifg-treaty__duration');
  const presets = node('div', 'ifg-treaty__presets');
  for (const days of [1, 3, 7, 14]) {
    const button = treatyButton(`${days}d`);
    button.setAttribute('aria-label', formatTreatyDays(days));
    button.addEventListener('click', () => { duration.value = String(days); refresh(); });
    presets.append(button);
  }
  durationField.append(durationLabel, presets);
  metadata.append(nameLabel, durationField);

  const details = node('div', 'ifg-treaty__details');
  const detailsName = node('h3');
  const activity = node('span', 'ifg-treaty__status');
  const activeUntil = node('p', 'ifg-treaty__time');
  details.append(detailsName, activity, activeUntil);

  const terms = node('div', 'ifg-treaty__terms');
  const lists = new Map<TreatySide, HTMLElement>();
  for (const side of TREATY_SIDES) {
    const commitment = node('section', 'ifg-treaty__commitment');
    const caption = node('h3', '', side === 'from' ? 'You commit' : `${country.name} commits`);
    const list = node('div', 'ifg-treaty__articles');
    lists.set(side, list);
    commitment.append(caption, list);
    terms.append(commitment);
  }

  const rail = node('div', 'ifg-treaty__conditions');
  const note = node('p', '', 'Resource transfers settle once, on signing. The minimum term starts when the treaty is signed.');
  const score = node('section', 'ifg-treaty__score');
  const scoreValue = node('strong');
  const scoreBar = node('progress'); scoreBar.max = 100; scoreBar.setAttribute('aria-label', 'AI acceptance');
  const scoreNote = node('small');
  score.append(node('h3', '', 'AI acceptance'), scoreValue, scoreBar, scoreNote);
  rail.append(note, score);
  sheet.append(parties, metadata, details, terms, rail);

  function ownStock(resource: TreatyResource): number {
    const id = resource === 'funds' ? 'money' : resource;
    return Math.max(0, Math.floor(resources().find(line => line.id === id)?.value ?? 0));
  }

  const choices: Array<{ side: TreatySide; article: TreatyArticle; button: HTMLButtonElement }> = [];
  function catalog(side: TreatySide): HTMLElement {
    const section = node('aside', `ifg-treaty__catalog is-${side}`);
    section.append(node('h3', '', side === 'from' ? 'Your Articles' : `${country.name}’s Articles`));
    function option(article: TreatyArticle): void {
      const label = article.kind === 'transfer' ? TREATY_RESOURCE_LABELS[article.resource] : TREATY_DETAILS[article.kind].label;
      const button = treatyButton('');
      button.setAttribute('aria-label', `Add ${label} to ${countries[side]}’s commitments`);
      if (article.kind === 'transfer') button.append(resourceIcon(article.resource), node('span', '', label));
      else button.append(treatyLabel(article.kind));
      button.append(node('b', 'ifg-treaty__plus', '+'));
      button.addEventListener('click', () => {
        const added = { ...article };
        if (added.kind === 'transfer' && side === 'from') added.amount = Math.max(1, Math.min(added.amount, ownStock(added.resource)));
        articles[side].push(added);
        if (added.kind !== 'transfer' && isMutualArticle(added.kind)) articles[side === 'from' ? 'to' : 'from'].push({ ...added });
        renderArticles(); refresh();
        if (added.kind === 'transfer') lists.get(side)?.querySelector<HTMLInputElement>(`[data-resource="${added.resource}"]`)?.focus();
      });
      choices.push({ side, article, button });
      section.append(button);
    }
    for (const kind of TREATY_KINDS) option({ kind });
    section.append(node('h4', '', 'One-time transfers'));
    for (const resource of TREATY_RESOURCES) option({ kind: 'transfer', resource, amount: resource === 'funds' ? 1000 : resource === 'warheads' ? 1 : 100 });
    return section;
  }
  const yours = catalog('from'), theirs = catalog('to');
  layout.append(yours, sheet, theirs);

  const footer = node('footer', 'ifg-treaty__footer');
  const feedback = node('p', 'ifg-treaty__feedback'); feedback.setAttribute('role', 'status');
  const constraint = node('p', 'ifg-treaty__feedback');
  const notes = node('div'); notes.append(feedback, constraint);
  const controls = node('div', 'ifg-treaty__controls');
  const submitButton = treatyButton('Send Proposal', true); submitButton.type = 'submit';
  footer.append(notes, controls);
  form.append(layout, footer);
  dialog.append(header, form);
  let actionKey = '';

  const currentTreaty = () => readView().treaties?.find(item => item.id === initial?.id) ?? initial;
  function oriented(treaty: Treaty): TreatyArticles {
    const terms = treatyArticles(treaty);
    return treaty.fromCountryId === readView().viewerCountryId ? terms : { from: terms.to, to: terms.from };
  }

  function renderArticles(): void {
    const current = currentTreaty();
    const displayed = drafting || !current ? articles : oriented(current);
    for (const side of TREATY_SIDES) {
      const list = lists.get(side)!;
      list.replaceChildren();
      for (const article of displayed[side]) {
        const card = node('article', 'ifg-treaty__article');
        const heading = node('div', 'ifg-treaty__article-head');
        if (article.kind === 'transfer') {
          heading.append(resourceIcon(article.resource), node('b', '', TREATY_RESOURCE_LABELS[article.resource]));
          if (drafting) {
            const field = node('input'); field.type = 'number'; field.min = '1'; field.step = '1';
            field.value = String(article.amount); field.max = String(MAX_TREATY_TRANSFER); field.required = true;
            field.dataset.resource = article.resource;
            field.setAttribute('aria-label', `${TREATY_RESOURCE_LABELS[article.resource]} amount from ${countries[side]}`);
            field.addEventListener('input', () => { article.amount = field.valueAsNumber; refresh(); });
            card.append(heading, field);
          } else card.append(heading, node('strong', 'ifg-treaty__amount', article.amount.toLocaleString()));
        } else {
          heading.append(treatyLabel(article.kind));
          card.append(heading, node('small', '', TREATY_DETAILS[article.kind].description));
        }
        if (drafting) {
          const remove = treatyButton('');
          remove.setAttribute('aria-label', `Remove ${article.kind === 'transfer' ? TREATY_RESOURCE_LABELS[article.resource] : TREATY_DETAILS[article.kind].label} from ${countries[side]}`);
          remove.append(createIcon('close'));
          remove.addEventListener('click', () => {
            const key = articleKey(article);
            articles[side] = articles[side].filter(other => articleKey(other) !== key);
            if (article.kind !== 'transfer' && isMutualArticle(article.kind)) {
              const otherSide = side === 'from' ? 'to' : 'from';
              articles[otherSide] = articles[otherSide].filter(other => articleKey(other) !== key);
            }
            renderArticles(); refresh();
          });
          heading.append(remove);
        }
        list.append(card);
      }
      if (!list.childElementCount) list.append(node('p', 'ifg-treaty__empty', drafting ? 'Add articles from the side ledger.' : 'No commitments.'));
    }
  }

  function unavailable(side: TreatySide, kind: TreatyKind): string | undefined {
    const view = readView();
    const currentCountry = view.countries.find(item => item.id === country.id) ?? country;
    if (!currentCountry.alive) return 'This country no longer holds territory.';
    const committing = isMutualArticle(kind) ? undefined : side === 'from' ? view.viewerCountryId ?? undefined : country.id;
    if (view.treaties?.some(t => (!amending || t.id !== initial?.id) && (t.status === 'active' || t.status === 'pending')
      && treatyHasArticle(t, kind, committing))) return 'This commitment is already pending or active.';
    const endsWar = articles.from.some(article => article.kind === 'peace');
    const hasCeasefire = articles.from.some(article => article.kind === 'ceasefire');
    if ((kind === 'peace' && hasCeasefire) || (kind === 'ceasefire' && endsWar)) return 'Choose a Peace Treaty or Ceasefire.';
    const reason = view.treatyQuotes?.articles[kind]?.unavailable;
    if (endsWar && reason === 'End the war before proposing this article.') return undefined;
    return reason;
  }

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
    const incoming = readView().viewerCountryId === treaty.toCountryId;
    const key = `${treaty.status}:${now() >= treatyCancelableAt(treaty)}:${busy}`;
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
      const terms = oriented(treaty);
      articles.from = terms.from.map(article => ({ ...article }));
      articles.to = terms.to.map(article => ({ ...article }));
      name.value = treaty.name ?? '';
      duration.value = String(treaty.durationDays);
      amending = true; drafting = true; actionKey = '';
      renderArticles(); refresh();
    });
    controls.append(amend);
    add('accept');
  }

  function refresh(): void {
    const current = currentTreaty();
    title.textContent = drafting ? (amending ? 'Amend Treaty' : 'Propose Treaty') : 'View Treaty';
    dialog.setAttribute('aria-label', title.textContent);
    layout.classList.toggle('is-detail', !drafting);
    yours.hidden = !drafting; theirs.hidden = !drafting;
    metadata.hidden = !drafting; rail.hidden = !drafting; details.hidden = drafting;
    name.disabled = busy; duration.disabled = busy;
    terms.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button').forEach(control => { control.disabled = busy; });
    score.hidden = country.controller === 'player';
    if (!drafting && current) {
      detailsName.textContent = treatyTitle(current);
      activity.dataset.status = current.status;
      activity.textContent = TREATY_STATUS_LABELS[current.status];
      const start = current.acceptedAtEpochMs, canCancelAt = treatyCancelableAt(current);
      activeUntil.textContent = `${formatTreatyDays(current.durationDays)} minimum${start !== undefined ? ` · Signed ${formatTreatyTime(start)}` : ''}`;
      if (current.status === 'active' && Number.isFinite(canCancelAt)) activeUntil.textContent += now() >= canCancelAt
        ? ' · Either party may cancel' : ` · Cancellation opens ${formatTreatyTime(canCancelAt)}`;
      if (current.endedAtEpochMs !== undefined) activeUntil.textContent += ` · Resolved ${formatTreatyTime(current.endedAtEpochMs)}`;
      detailActions(current);
      return;
    }
    for (const { side, article, button } of choices) {
      const reason = articles[side].some(other => articleKey(other) === articleKey(article)) ? 'Already in the treaty.'
        : article.kind === 'transfer' ? undefined : unavailable(side, article.kind);
      button.disabled = busy || Boolean(reason);
      button.title = reason ?? (article.kind === 'transfer' ? 'Paid once when the treaty is signed.' : TREATY_DETAILS[article.kind].description);
    }
    let issue = '';
    for (const side of TREATY_SIDES) for (const article of articles[side]) {
      if (article.kind === 'transfer') {
        if (!Number.isInteger(article.amount) || article.amount < 1 || article.amount > MAX_TREATY_TRANSFER) issue ||= 'Enter whole quantities for the transfers.';
        else if (side === 'from' && article.amount > ownStock(article.resource)) issue ||= `You have ${ownStock(article.resource).toLocaleString()} ${TREATY_RESOURCE_LABELS[article.resource].toLowerCase()} available.`;
      } else issue ||= unavailable(side, article.kind) ?? '';
    }
    if (amending && current?.status !== 'pending') issue ||= 'The original proposal is no longer pending.';
    if (amending && current && (current.name ?? '') === name.value.trim() && current.durationDays === duration.valueAsNumber
      && JSON.stringify(oriented(current)) === JSON.stringify(articles)) issue ||= 'Change a term before sending the counterproposal.';
    constraint.textContent = issue;
    const count = articles.from.length + articles.to.length;
    const assessment = readView().treatyQuotes;
    const rating = assessment && count && !issue ? packageAcceptance(assessment, { durationDays: duration.valueAsNumber || 1, articles }) : undefined;
    scoreBar.value = rating ?? 0;
    scoreValue.textContent = rating === undefined ? '—' : `${rating}%`;
    scoreNote.textContent = rating === undefined ? '' : rating >= AI_TREATY_ACCEPTANCE ? 'Likely to accept' : rating >= 35 ? 'May counter or reject' : 'Likely to reject';
    if (!controls.contains(submitButton)) controls.replaceChildren(submitButton);
    submitButton.textContent = amending ? 'Send Counterproposal' : 'Send Proposal';
    submitButton.disabled = busy || !count || !duration.validity.valid || Boolean(issue);
  }

  closeButton.addEventListener('click', () => dialog.close());
  duration.addEventListener('input', refresh);
  name.addEventListener('input', refresh);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!drafting || submitButton.disabled) return;
    void send({ type: 'proposeTreaty', targetCountryId: country.id, name: name.value.trim(), articles,
      durationDays: duration.valueAsNumber, amendId: amending ? initial?.id : undefined });
  });
  const timer = window.setInterval(refresh, 1_000);
  dialog.addEventListener('close', () => { window.clearInterval(timer); dialog.remove(); onClose(); }, { once: true });
  document.body.append(dialog);
  renderArticles(); refresh();
  dialog.showModal();
  return { refresh, close: () => dialog.close() };
}
