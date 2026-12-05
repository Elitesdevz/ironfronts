import { createIcon, type IconName } from './icons';
import { createUnitPortrait } from './unit-portraits';
import { el, numberFormat } from './shell/dom';
import './styles/split-army-dialog.css';
import { bindWindowDrag } from './window-drag';

export interface SplitUnit {
  readonly typeId: string;
  readonly label: string;
  readonly count: number;
  readonly hpPerUnit: number;
  readonly speed: number;
}

export interface SplitSelection {
  readonly action: 'move' | 'attack';
  readonly groups: Array<{ typeId: string; count: number }>;
}

function button(className: string, label: string): HTMLButtonElement {
  const control = el('button', className);
  control.type = 'button';
  control.textContent = label;
  return control;
}

function portrait(unit: SplitUnit, count: HTMLElement): HTMLElement {
  const card = el('span', 'ifg-split-dialog__portrait');
  card.title = unit.label;
  card.append(createUnitPortrait(unit.typeId, unit.label), count);
  return card;
}

export function chooseSplitArmy(
  armyName: string, units: readonly SplitUnit[], signal: AbortSignal,
): Promise<SplitSelection | null> {
  if (signal.aborted || units.length === 0) return Promise.resolve(null);
  const total = units.reduce((sum, unit) => sum + unit.count, 0);
  if (total < 2) return Promise.resolve(null);

  return new Promise((resolve) => {
    const dialog = el('dialog', 'ifg-split-dialog');
    dialog.setAttribute('aria-label', 'Split army');
    const header = el('header', 'ifg-split-dialog__header');
    const title = el('h2');
    title.textContent = 'Split army';
    const parentName = el('small');
    parentName.textContent = armyName;
    const close = button('ifg-split-dialog__close', '');
    close.setAttribute('aria-label', 'Close split army');
    close.append(createIcon('close'));
    header.append(title, parentName, close);

    const preview = el('section', 'ifg-split-dialog__preview');
    const previewLabel = el('div', 'ifg-split-dialog__preview-heading');
    const detachment = el('h3');
    detachment.textContent = 'Detachment';
    const totalLabel = el('output');
    totalLabel.setAttribute('aria-label', 'Units in the detachment');
    previewLabel.append(detachment, totalLabel);
    const roster = el('div', 'ifg-split-dialog__roster');
    const empty = el('span', 'ifg-split-dialog__empty');
    empty.textContent = 'No troops selected';
    roster.append(empty);
    const stats = el('div', 'ifg-split-dialog__stats');
    const stat = (label: string, icon: IconName): HTMLOutputElement => {
      const wrapper = el('span');
      const name = el('small');
      name.textContent = label;
      const value = el('output');
      value.setAttribute('aria-label', label);
      wrapper.append(createIcon(icon), name, value);
      stats.append(wrapper);
      return value;
    };
    const speed = stat('Speed', 'stat-speed');
    const strength = stat('Strength', 'stat-health');
    preview.append(previewLabel, roster, stats);

    const list = el('ul', 'ifg-split-dialog__units');
    const rows = units.map((unit) => {
      const row = el('li', 'ifg-split-dialog__unit');
      const available = el('b', 'ifg-split-dialog__count');
      available.textContent = String(unit.count);
      const name = el('span', 'ifg-split-dialog__unit-name');
      name.textContent = unit.label;
      const identity = el('div', 'ifg-split-dialog__unit-identity');
      identity.append(portrait(unit, available), name);

      const count = el('b', 'ifg-split-dialog__count');
      const card = portrait(unit, count);
      card.hidden = true;
      roster.append(card);

      const controls = el('div', 'ifg-split-dialog__controls');
      const less = button('ifg-split-dialog__step', '−');
      less.setAttribute('aria-label', `Remove one ${unit.label}`);
      const more = button('ifg-split-dialog__step', '+');
      more.setAttribute('aria-label', `Add one ${unit.label}`);
      const slider = el('input', 'ifg-split-dialog__slider');
      slider.type = 'range';
      slider.setAttribute('aria-label', `${unit.label} allocation`);
      const input = el('input', 'ifg-split-dialog__number');
      input.type = 'number';
      input.inputMode = 'numeric';
      input.setAttribute('aria-label', `${unit.label} count`);
      for (const control of [slider, input]) {
        control.min = '0';
        control.max = String(unit.count);
        control.step = '1';
        control.value = '0';
      }
      const entry = { unit, count: 0 };
      const setCount = (value: number, keepBlank = false): void => {
        entry.count = Number.isFinite(value) ? Math.min(unit.count, Math.max(0, Math.trunc(value))) : 0;
        const text = String(entry.count);
        slider.value = text;
        slider.style.setProperty('--split-progress', `${100 * entry.count / unit.count}%`);
        if (!keepBlank) input.value = text;
        card.hidden = entry.count === 0;
        count.textContent = text;
        less.disabled = entry.count === 0;
        more.disabled = entry.count === unit.count;
        refresh();
      };
      less.disabled = true;
      slider.addEventListener('input', () => setCount(slider.valueAsNumber));
      input.addEventListener('input', () => setCount(input.valueAsNumber, input.value === ''));
      input.addEventListener('blur', () => { input.value = String(entry.count); });
      less.addEventListener('click', () => setCount(entry.count - 1));
      more.addEventListener('click', () => setCount(entry.count + 1));
      controls.append(less, slider, more, input);
      row.append(identity, controls);
      list.append(row);
      return entry;
    });

    const footer = el('footer', 'ifg-split-dialog__footer');
    const status = el('p', 'ifg-split-dialog__status');
    status.setAttribute('aria-live', 'polite');
    status.hidden = true;
    const move = button('ifg-split-dialog__action', 'Move');
    const attack = button('ifg-split-dialog__action', 'Attack');
    move.prepend(createIcon('cmd-move'));
    attack.prepend(createIcon('cmd-attack'));
    footer.append(status, move, attack);

    function refresh(): void {
      let selected = 0;
      let hp = 0;
      let slowest = Infinity;
      for (const { unit, count } of rows) {
        if (count === 0) continue;
        selected += count;
        hp += count * unit.hpPerUnit;
        slowest = Math.min(slowest, unit.speed);
      }
      empty.hidden = selected !== 0;
      totalLabel.textContent = `${selected} / ${total}`;
      speed.textContent = selected ? `${Math.round(slowest).toLocaleString()}/h` : '—';
      strength.textContent = selected ? `${numberFormat.format(Math.round(hp))} HP` : '—';
      status.hidden = selected < total;
      status.textContent = status.hidden ? '' : 'Leave at least one unit in the original army.';
      move.disabled = attack.disabled = selected === 0 || selected >= total;
    }

    function finish(value: SplitSelection | null): void {
      signal.removeEventListener('abort', abort);
      dialog.close();
      dialog.remove();
      resolve(value);
    }
    const abort = (): void => finish(null);
    const accept = (action: SplitSelection['action']): void => {
      const groups = rows.filter(row => row.count > 0).map(({ unit, count }) => ({ typeId: unit.typeId, count }));
      finish({ action, groups });
    };
    close.addEventListener('click', abort);
    move.addEventListener('click', () => accept('move'));
    attack.addEventListener('click', () => accept('attack'));
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
    signal.addEventListener('abort', abort, { once: true });
    dialog.append(header, preview, list, footer);
    bindWindowDrag(dialog, header);
    refresh();
    document.body.append(dialog);
    dialog.showModal();
  });
}
