import type { ArmyUpgradeQuote } from '@ironfronts/protocol';
import { realSecondsForHours } from '../game/session/simulation-speeds';
import { unitType } from '../game/units/unit-catalog';
import { canAffordArmyUpgrade, priceArmyUpgrade, type ArmyUpgradeSelection } from '../game/units/upgrades';
import type { ResourceCost } from '../game/units/unit-types';
import { createIcon, RESOURCE_ICON } from './icons';
import { el, formatEta } from './shell/dom';
import { createTroopAllocation, troopAllocationPortrait } from './troop-allocation';
import { bindWindowDrag } from './window-drag';
import './styles/split-army-dialog.css';
import './styles/army-upgrade-dialog.css';

interface UpgradeDialogOptions {
  armyName: string;
  quote: ArmyUpgradeQuote;
  healthByType: ReadonlyMap<string, number>;
  stockpile: ResourceCost;
  trainingSpeed: number;
  signal: AbortSignal;
}

export function chooseArmyUpgrade(options: UpgradeDialogOptions): Promise<ArmyUpgradeSelection[] | null> {
  const { armyName, quote, healthByType, stockpile, trainingSpeed, signal } = options;
  if (signal.aborted || !quote.canStart || !quote.entries.length) return Promise.resolve(null);

  return new Promise((resolve) => {
    const dialog = el('dialog', 'ifg-split-dialog ifg-upgrade-dialog');
    dialog.setAttribute('aria-label', 'Upgrade army');
    const header = el('header', 'ifg-split-dialog__header');
    const title = el('h2', '', 'Upgrade army');
    const name = el('small');
    name.textContent = armyName;
    const close = el('button', 'ifg-split-dialog__close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close upgrade dialog');
    close.append(createIcon('close'));
    header.append(title, name, close);

    const preview = el('section', 'ifg-split-dialog__preview');
    const heading = el('div', 'ifg-split-dialog__preview-heading');
    const selectedCount = el('output');
    selectedCount.setAttribute('aria-label', 'Troops selected');
    heading.append(el('h3', '', 'After refit'), selectedCount);
    const roster = el('div', 'ifg-split-dialog__roster');
    const empty = el('span', 'ifg-split-dialog__empty', 'No troops selected');
    roster.append(empty);
    const stats = el('div', 'ifg-split-dialog__stats');
    const strength = el('output');
    strength.setAttribute('aria-label', 'Strength after refit');
    const time = el('output');
    time.setAttribute('aria-label', 'Refit time');
    const strengthStat = el('span');
    strengthStat.append(createIcon('stat-health'), el('small', '', 'Strength'), strength);
    const timeStat = el('span');
    timeStat.append(createIcon('stat-speed'), el('small', '', 'Refit time'), time);
    preview.append(heading, roster, stats);
    stats.append(strengthStat, timeStat);

    const list = el('ul', 'ifg-split-dialog__units');
    const rows = quote.entries.map((entry) => {
      const current = unitType(entry.typeId), target = unitType(entry.targetTypeId);
      const row = el('li', 'ifg-split-dialog__unit');
      const identity = el('div', 'ifg-split-dialog__unit-identity');
      const levels = el('span', 'ifg-split-dialog__unit-name');
      levels.append(el('span', '', unitType(current.baseId).name),
        el('small', 'ifg-upgrade-dialog__levels', `Level ${current.level} → ${target.level}`));
      identity.append(troopAllocationPortrait(current.id, current.name,
        el('b', 'ifg-split-dialog__count', String(entry.count))), levels);

      const count = el('b', 'ifg-split-dialog__count');
      const card = troopAllocationPortrait(target.id, target.name, count);
      card.append(el('span', 'ifg-upgrade-dialog__level', `L${target.level}`));
      card.hidden = true;
      roster.append(card);
      const state = { ...entry, selected: 0 };
      const allocation = createTroopAllocation(current.name, entry.count, (amount) => {
        state.selected = amount;
        count.textContent = String(amount);
        card.hidden = amount === 0;
        refresh();
      });
      row.append(identity, allocation.element);
      list.append(row);
      return { state, allocation, hpPerUnit: target.maxHp * (healthByType.get(entry.typeId) ?? 1) };
    });

    const footer = el('footer', 'ifg-split-dialog__footer');
    const costLine = el('div', 'ifg-upgrade-dialog__cost');
    const costValues = el('div', 'ifg-upgrade-dialog__cost-values');
    costLine.append(el('small', '', 'Refit cost'), costValues);
    const status = el('p', 'ifg-split-dialog__status');
    status.setAttribute('role', 'status');
    const all = el('button', 'ifg-split-dialog__action ifg-upgrade-dialog__select', 'Select all');
    all.type = 'button';
    const confirm = el('button', 'ifg-split-dialog__action', 'Upgrade selected');
    confirm.type = 'button';
    confirm.prepend(createIcon('cmd-upgrade'));
    footer.append(costLine, status, all, confirm);
    const total = quote.entries.reduce((sum, entry) => sum + entry.count, 0);
    let selected: ArmyUpgradeSelection[] = [];

    function refresh(): void {
      const entries = rows.filter(({ state }) => state.selected > 0).map(({ state }) => ({
        typeId: state.typeId, targetTypeId: state.targetTypeId, count: state.selected,
      }));
      selected = entries.map(({ typeId, count }) => ({ typeId, count }));
      const units = entries.reduce((sum, entry) => sum + entry.count, 0);
      const hp = rows.reduce((sum, { state, hpPerUnit }) => sum + state.selected * hpPerUnit, 0);
      const { cost, totalHours } = priceArmyUpgrade(entries);
      const affordable = canAffordArmyUpgrade(cost, stockpile);
      empty.hidden = units !== 0;
      selectedCount.textContent = `${units} / ${total}`;
      strength.textContent = units ? `${Math.round(hp).toLocaleString()} HP` : '—';
      time.textContent = units ? formatEta(realSecondsForHours(totalHours, trainingSpeed)) : '—';
      all.textContent = units === total ? 'Clear selection' : 'Select all';
      confirm.disabled = units === 0 || !affordable;
      status.hidden = affordable;
      status.textContent = affordable ? '' : 'Insufficient resources';
      costValues.replaceChildren();
      for (const resource of Object.keys(RESOURCE_ICON) as Array<keyof ResourceCost>) {
        const amount = cost[resource];
        if (!amount) continue;
        const chip = el('span', 'ifg-upgrade-dialog__cost-chip');
        chip.title = resource;
        if ((stockpile[resource] ?? 0) < amount) chip.classList.add('is-short');
        chip.append(createIcon(RESOURCE_ICON[resource]), el('b', '', amount.toLocaleString()));
        costValues.append(chip);
      }
      if (!costValues.childElementCount) costValues.textContent = units ? 'Free' : '—';
    }

    function finish(value: ArmyUpgradeSelection[] | null): void {
      signal.removeEventListener('abort', abort);
      dialog.close();
      dialog.remove();
      resolve(value);
    }
    const abort = (): void => finish(null);
    close.addEventListener('click', abort);
    all.addEventListener('click', () => {
      const clear = selected.reduce((sum, entry) => sum + entry.count, 0) === total;
      for (const { state, allocation } of rows) allocation.setCount(clear ? 0 : state.count);
    });
    confirm.addEventListener('click', () => finish(selected));
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); abort(); });
    signal.addEventListener('abort', abort, { once: true });
    dialog.append(header, preview, list, footer);
    bindWindowDrag(dialog, header);
    refresh();
    document.body.append(dialog);
    dialog.showModal();
  });
}
