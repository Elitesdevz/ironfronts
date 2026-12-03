import { createFlag } from '../flags';
import { createIcon, RESOURCE_ICON, type IconName } from '../icons';
import { groupQueueItems, type QueueGroup } from '../queue-presentation';
import { bindTooltip } from '../tooltip';
import { createUnitPortrait, UNIT_ROLE_NOTE } from '../unit-portraits';
import { createCatalogDossier, BUILDING_ICON } from '../catalog-dossier';
import { createRankInsignia, catalogueLevel } from '../rank-insignia';
import type { ProvinceResourceTotals, QueueItem, StrategicUiState, UiStore } from '../ui-state';
import type { GameUiActions } from './actions';
import { el, formatEta, numberFormat } from './dom';

const RESOURCE_CHIPS: ReadonlyArray<{ key: keyof ProvinceResourceTotals; label: string; icon: IconName }> = [
  { key: 'stone', label: 'Stone', icon: 'node-stone' },
  { key: 'metal', label: 'Metal', icon: 'node-metal' },
  { key: 'oil', label: 'Oil', icon: 'node-oil' },
];

/** Mirrors game/phase.ts's PHASE_LABELS — kept local rather than imported
 *  since the UI only ever sees the projected tier number, never game-core. */
const COUNTRY_PHASE_LABELS: Record<number, string> = { 1: 'Phase I', 2: 'Phase II', 3: 'Phase III' };

const PROVINCE_FIELDS = ['Allegiance', 'Terrain', 'Deposits', 'Extraction'] as const;
type ProvinceFieldKey = (typeof PROVINCE_FIELDS)[number];

const FACILITY_CHIPS: ReadonlyArray<{
  key: 'barracks' | 'tankPlant' | 'ordnance' | 'missileSite' | 'fields' | 'quarry' | 'mine' | 'oilPump'; label: string; icon: IconName;
}> = [
  { key: 'barracks', label: 'Barracks', icon: 'structure-barracks' },
  { key: 'tankPlant', label: 'Tank plant', icon: 'structure-plant' },
  { key: 'ordnance', label: 'Ordnance works', icon: 'structure-ordnance' },
  { key: 'missileSite', label: 'Missile site', icon: 'structure-missile' },
  { key: 'fields', label: 'Fields', icon: 'building-fields' },
  { key: 'quarry', label: 'Quarry', icon: 'building-quarry' },
  { key: 'mine', label: 'Mine', icon: 'building-mine' },
  { key: 'oilPump', label: 'Oil pump', icon: 'building-oil-pump' },
];

/** Building id → 0 A.D. facility icon, for the graphical Build row. */
const FACILITY_ICON: Record<string, IconName> = BUILDING_ICON;

/** Compact painted marks for production types that lacked button icons. */
const UNIT_PRODUCTION_ICON: Readonly<Partial<Record<string, IconName>>> = {
  engineer: 'unit-engineer',
  'armored-car': 'unit-armored-car',
  'light-tank': 'unit-light-tank',
  'medium-tank': 'unit-medium-tank',
};

/** Building id → one-line note for the Build tooltip. */
const FACILITY_NOTE: Record<string, string> = {
  barracks: 'Trains infantry and engineers.',
  tankPlant: 'Builds armoured cars and tanks.',
  ordnance: 'Builds artillery and heavy ordnance.',
  missileSite: 'Stockpiles strategic warheads and launches strikes within range.',
};

interface QueueSlot {
  readonly root: HTMLDivElement;
  readonly mask: HTMLSpanElement;
  readonly count: HTMLSpanElement;
  readonly meta: HTMLDivElement;
  readonly percent: HTMLSpanElement;
  readonly eta: HTMLSpanElement;
  readonly bar: HTMLDivElement;
  readonly fill: HTMLElement;
  item: QueueGroup;
}

interface QueueView {
  readonly slots: Map<string, QueueSlot>;
  orderKey: string;
}

const queueViews = new WeakMap<HTMLElement, QueueView>();

function createQueueSlot(
  item: QueueGroup, thumbFor: (id: string, label: string) => HTMLElement,
): QueueSlot {
  const root = el('div', 'ifg-queue__item');
  root.setAttribute('role', 'listitem');

  const portrait = el('div', 'ifg-queue__portrait');
  const mask = el('span', 'ifg-queue__progress-mask');
  mask.setAttribute('aria-hidden', 'true');
  const count = el('span', 'ifg-queue__count');
  count.setAttribute('aria-hidden', 'true');
  portrait.append(thumbFor(item.id, item.label), mask, count);

  const percent = el('span', 'ifg-queue__percent');
  const eta = el('span', 'ifg-queue__eta');
  const status = el('div', 'ifg-queue__status');
  status.append(percent, eta);
  const bar = el('div', 'ifg-queue__bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  const fill = el('i');
  bar.append(fill);
  const meta = el('div', 'ifg-queue__meta');
  meta.append(status, bar);
  root.append(portrait, meta);

  const slot: QueueSlot = { root, mask, count, meta, percent, eta, bar, fill, item };
  bindTooltip(root, () => {
    const current = slot.item;
    const queued = current.count > 1 ? ` · ${current.count - 1} queued` : '';
    return {
      title: current.label,
      status: current.active
        ? `${Math.round(current.progress * 100)}% · ${formatEta(current.etaSeconds)} left${queued}`
        : current.count > 1 ? `${current.count} queued` : 'Queued',
    };
  });
  return slot;
}

/**
 * Update persistent queue slots in place. Progress ticks never replace the
 * artwork or fill nodes, so the clipped overlay and bar can move smoothly.
 */
function updateQueue(
  container: HTMLElement, items: readonly import('../ui-state').QueueItem[],
  thumbFor: (id: string, label: string) => HTMLElement,
): void {
  const grouped = groupQueueItems(items);
  let view = queueViews.get(container);
  if (!view) {
    view = { slots: new Map(), orderKey: '' };
    queueViews.set(container, view);
  }

  const liveKeys = new Set(grouped.map((item) => item.key));
  for (const key of view.slots.keys()) {
    if (!liveKeys.has(key)) view.slots.delete(key);
  }

  const roots = grouped.map((item) => {
    let slot = view.slots.get(item.key);
    if (!slot) {
      slot = createQueueSlot(item, thumbFor);
      view.slots.set(item.key, slot);
    }
    slot.item = item;

    const progress = Math.max(0, Math.min(100, Math.round(item.progress * 100)));
    slot.root.classList.toggle('is-active', item.active);
    slot.root.classList.toggle('is-queued', !item.active);
    slot.root.dataset.count = String(item.count);
    slot.meta.hidden = !item.active;
    slot.count.hidden = item.count < 2;
    slot.count.textContent = `×${item.count}`;
    slot.mask.style.transform = `translateY(${item.active ? progress : 0}%)`;
    slot.fill.style.width = `${progress}%`;
    slot.percent.textContent = `${progress}%`;
    slot.eta.textContent = `${formatEta(item.etaSeconds)} left`;
    slot.bar.setAttribute('aria-valuenow', String(progress));
    slot.bar.setAttribute('aria-label', `${item.label} progress`);
    slot.root.setAttribute('aria-label', item.active
      ? `${item.label}, ${progress} percent, ${formatEta(item.etaSeconds)} remaining${item.count > 1 ? `, ${item.count - 1} more queued` : ''}`
      : `${item.label}, ${item.count > 1 ? `${item.count} orders queued` : 'queued'}`);
    return slot.root;
  });

  const nextOrderKey = grouped.map((item) => item.key).join('|');
  if (view.orderKey !== nextOrderKey) {
    container.replaceChildren(...roots);
    view.orderKey = nextOrderKey;
  }
}

export function createProvincePanel(
  store: Pick<UiStore, 'get'>,
  actions: Pick<GameUiActions, 'clearSelection' | 'focusSelected' | 'produceUnit' | 'buildStructure'>,
  dossier: ReturnType<typeof createCatalogDossier>,
) {
  const provinceCard = el('section', 'ifg-card ifg-card--province');
  provinceCard.hidden = true;
  provinceCard.setAttribute('aria-live', 'polite');

  const pvName = el('strong', 'ifg-card__title', '');
  const pvSub = el('span', 'ifg-card__sub', '');
  const pvClose = el('button', 'ifg-card__close');
  pvClose.type = 'button';
  pvClose.title = 'Clear selection';
  pvClose.setAttribute('aria-label', 'Clear selection');
  pvClose.append(createIcon('close'));
  pvClose.addEventListener('click', () => actions.clearSelection());

  const pvFlagHost = el('span', 'ifg-card__flag');
  const pvHead = el('header', 'ifg-army-panel__header ifg-province-panel__header');
  const pvHeadText = el('span', 'ifg-army-panel__identity ifg-province-panel__identity');
  pvHeadText.append(pvName, pvSub);

  // Set/cleared by right-clicking the map (see main.ts) — a read-only status
  // badge, not a control, kept in the always-visible header rather than the
  // scrollable body so it's never hidden behind an empty production queue.
  const pvRally = el('span', 'ifg-card__iconbtn ifg-card__rally-status');
  pvRally.hidden = true;
  pvRally.append(createIcon('rally'));
  bindTooltip(pvRally, () => ({
    title: 'Rally point set',
    description: 'Right-click the map to move it, or right-click this city to clear it.',
  }));

  const pvFocusBtn = el('button', 'ifg-card__iconbtn');
  pvFocusBtn.type = 'button';
  pvFocusBtn.title = 'Centre map on province';
  pvFocusBtn.setAttribute('aria-label', 'Centre map on province');
  pvFocusBtn.append(createIcon('focus'));
  if (actions.focusSelected) {
    pvFocusBtn.addEventListener('click', () => actions.focusSelected?.());
  } else {
    pvFocusBtn.disabled = true;
    pvFocusBtn.title = 'Centre map — not available yet';
  }
  const pvHeaderControls = el('span', 'ifg-army-panel__header-controls ifg-province-panel__header-controls');
  pvHeaderControls.append(pvRally, pvFocusBtn);
  pvHeadText.prepend(pvFlagHost);
  pvHead.append(pvHeadText, pvHeaderControls, pvClose);

  const pvGrid = el('div', 'ifg-card__grid');
  const pvFieldValue = new Map<ProvinceFieldKey, HTMLElement>();
  for (const label of PROVINCE_FIELDS) {
    const cell = el('span', 'ifg-field');
    const isResourceRow = label === 'Deposits' || label === 'Extraction';
    const value = el('b', isResourceRow ? 'ifg-card__resource-row' : undefined, isResourceRow ? undefined : '--');
    cell.append(el('small', undefined, label), value);
    pvFieldValue.set(label, value);
    pvGrid.append(cell);
  }

  // FACILITIES — production structures standing in the province (own only).
  const pvFacilities = el('div', 'ifg-card__facilities');
  pvFacilities.hidden = true;
  pvFacilities.append(el('small', 'ifg-card__restitle', 'Facilities'));
  const pvFacChips = el('div', 'ifg-card__facchips');
  const pvFacChipByKey = new Map<string, { card: HTMLElement; level: HTMLElement }>();
  for (const { key, label, icon } of FACILITY_CHIPS) {
    const card = el('article', 'ifg-facility-card');
    card.title = label;
    card.tabIndex = 0; card.setAttribute('role', 'button');
    const level = el('small', 'ifg-facility-card__level', 'L1');
    card.append(createIcon(icon, 'ifg-facility-card__icon'), el('b', 'ifg-facility-card__name', label), level);
    const inspect = (): void => dossier.openBuilding(key, Number(level.dataset.level ?? 1));
    card.addEventListener('click', inspect);
    card.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); inspect(); } });
    pvFacChipByKey.set(key, { card, level });
    pvFacChips.append(card);
  }
  pvFacilities.append(pvFacChips);

  // RESOURCES — deposit abundance in the province (not production/day). Hidden
  // when the province holds no known deposits, or (under fog) for foreign land.
  const pvResources = el('div', 'ifg-card__resources');
  pvResources.hidden = true;
  pvResources.append(el('small', 'ifg-card__restitle', 'Deposits'));
  const pvResChips = el('div', 'ifg-card__reschips');
  const pvResChipByKey = new Map<keyof ProvinceResourceTotals, { chip: HTMLElement; value: HTMLElement }>();
  for (const { key, label, icon } of RESOURCE_CHIPS) {
    const chip = el('span', 'ifg-rchip');
    chip.title = `${label} deposits (strategic abundance)`;
    chip.append(createIcon(icon, 'ifg-rchip__icon'));
    const value = el('b', 'ifg-rchip__value', '0');
    chip.append(value);
    pvResChipByKey.set(key, { chip, value });
    pvResChips.append(chip);
  }
  const pvCoastalChip = el('span', 'ifg-rchip ifg-rchip--coastal');
  pvCoastalChip.title = 'Sea access';
  pvCoastalChip.append(createIcon('resource-water', 'ifg-rchip__icon'), el('b', 'ifg-rchip__value', 'Coast'));
  pvCoastalChip.hidden = true;
  pvResChips.append(pvCoastalChip);
  pvResources.append(pvResChips);
  const pvResStatus = el('small', 'ifg-card__resstatus');
  pvResStatus.hidden = true;
  pvResources.append(pvResStatus);

  // PRODUCE — real unit queue for an owned province with the right building.
  const pvProduce = el('div', 'ifg-card__resources ifg-card__queue-section');
  pvProduce.hidden = true;
  pvProduce.append(el('small', 'ifg-card__restitle', 'Training'));
  const pvQueue = el('div', 'ifg-queue ifg-queue--production');
  pvQueue.setAttribute('role', 'list');
  pvQueue.setAttribute('aria-label', 'Unit production queue');
  pvQueue.hidden = true;
  pvProduce.append(pvQueue);

  // BUILD — construct a production building in an owned urban province.
  const pvBuild = el('div', 'ifg-card__resources ifg-card__queue-section');
  pvBuild.hidden = true;
  const pvBuildTitle = el('small', 'ifg-card__restitle', 'Build');
  pvBuild.append(pvBuildTitle);
  const pvConstruction = el('div', 'ifg-queue ifg-queue--construction');
  pvConstruction.setAttribute('role', 'list');
  pvConstruction.setAttribute('aria-label', 'Building construction queue');
  pvConstruction.hidden = true;
  pvBuild.append(pvConstruction);

  const pvOverview = el('div', 'ifg-card__overview');
  pvOverview.append(pvFacilities, pvResources);
  const pvActivity = el('div', 'ifg-card__activity');
  pvActivity.append(pvProduce, pvBuild);
  const pvBody = el('div', 'ifg-card__body');
  pvBody.append(pvGrid, pvOverview, pvActivity);
  provinceCard.append(pvHead, pvBody);

  // Large, thumb-friendly commands float above the compact card. They open a
  // client-only chooser and continue to call the existing game actions.
  const pvCommandBar = el('div', 'ifg-province-commands');
  pvCommandBar.hidden = true;
  const makeProvinceCommand = (label: string, icon: IconName): HTMLButtonElement => {
    const button = el('button', `ifg-province-command ifg-province-command--${label.toLowerCase()}`);
    button.type = 'button';
    button.append(createIcon(icon, 'ifg-province-command__icon'), el('span', 'ifg-province-command__label', label));
    const progress = el('span', 'ifg-province-command__progress');
    progress.append(el('i'));
    button.append(progress);
    return button;
  };
  const pvTrainCommand = makeProvinceCommand('Train', 'stat-troops');
  const pvBuildCommand = makeProvinceCommand('Build', 'industry');
  pvCommandBar.append(pvTrainCommand, pvBuildCommand);
  const paintProvinceCommand = (
    button: HTMLButtonElement, defaultLabel: string, defaultIcon: IconName,
    active: QueueItem | undefined, itemIcon: IconName | undefined,
  ): void => {
    const icon = itemIcon ? createIcon(itemIcon, 'ifg-province-command__icon')
      : active ? createUnitPortrait(active.id, active.label)
      : createIcon(defaultIcon, 'ifg-province-command__icon');
    icon.classList.add('ifg-province-command__icon');
    const label = el('span', 'ifg-province-command__label', active ? active.label : defaultLabel);
    const progress = el('span', 'ifg-province-command__progress');
    const fill = el('i');
    fill.style.width = `${Math.round((active?.progress ?? 0) * 100)}%`;
    progress.append(fill);
    if (active) {
      button.classList.add('is-progressing');
      button.setAttribute('aria-label', `${active.label}, ${Math.round(active.progress * 100)} percent, ${formatEta(active.etaSeconds)} remaining`);
    } else {
      button.classList.remove('is-progressing');
      button.setAttribute('aria-label', defaultLabel);
    }
    button.replaceChildren(icon, label, progress);
  };

  const pvPicker = el('div', 'ifg-province-picker');
  pvPicker.hidden = true;
  pvPicker.setAttribute('role', 'dialog');
  pvPicker.setAttribute('aria-modal', 'true');
  const pvPickerCard = el('section', 'ifg-province-picker__card');
  const pvPickerTitle = el('h2', 'ifg-province-picker__title');
  const pvPickerClose = el('button', 'ifg-province-picker__close');
  pvPickerClose.type = 'button';
  pvPickerClose.setAttribute('aria-label', 'Close');
  pvPickerClose.append(createIcon('close'));
  const pvPickerHead = el('header', 'ifg-province-picker__head');
  pvPickerHead.append(pvPickerTitle, pvPickerClose);
  const pvPickerList = el('div', 'ifg-province-picker__list');
  pvPickerCard.append(pvPickerHead, pvPickerList);
  pvPicker.append(pvPickerCard);
  const closeProvincePicker = (): void => { pvPicker.hidden = true; };
  let optimisticTrain: QueueItem | undefined;
  let optimisticBuild: QueueItem | undefined;
  pvPickerClose.addEventListener('click', closeProvincePicker);
  pvPicker.addEventListener('click', (event) => { if (event.target === pvPicker) closeProvincePicker(); });

  const openProvincePicker = (mode: 'train' | 'build'): void => {
    const selected = store.get().selectedProvince;
    if (!selected || !selected.isOwn) return;
    const options = mode === 'train' ? (selected.producible ?? []) : (selected.buildable ?? []);
    pvPickerTitle.textContent = mode === 'train' ? `Train in ${selected.name}` : `Build in ${selected.name}`;
    pvPicker.setAttribute('aria-label', pvPickerTitle.textContent);
    pvPickerList.replaceChildren(...options.map((option) => {
      const button = el('button', 'ifg-province-picker__option');
      button.type = 'button';
      const family = option.id.replace(/-l[2-8]$/, '');
      const icon = mode === 'build' ? FACILITY_ICON[option.id] : UNIT_PRODUCTION_ICON[family];
      const thumb = icon ? createIcon(icon, 'ifg-province-picker__thumb') : createUnitPortrait(option.id, option.name);
      thumb.classList.add('ifg-province-picker__thumb');
      const costRow = el('small', 'ifg-province-picker__cost');
      costRow.setAttribute('aria-label', option.costLabel);
      for (const item of option.costItems) {
        const chip = el('span', 'ifg-province-picker__cost-chip');
        chip.append(createIcon(RESOURCE_ICON[item.resource], 'ifg-province-picker__cost-icon'), el('b', undefined, String(item.amount)));
        costRow.append(chip);
      }
      const copy = el('span', 'ifg-province-picker__copy');
      copy.append(el('b', undefined, option.name), costRow);
      button.append(thumb, copy);
      const unavailable = selected.commandPending === true || !option.affordable || !option.available;
      button.setAttribute('aria-disabled', String(unavailable));
      button.classList.toggle('is-locked', !option.available);
      const level = mode === 'train' ? catalogueLevel(option.id)
        : (Number((option as { targetTier?: number }).targetTier) || 1);
      const badgeHost = el('span', 'ifg-province-picker__badge-host');
      badgeHost.append(thumb);
      if (level > 1) badgeHost.append(createRankInsignia(level, 'ifg-province-picker__rank'));
      badgeHost.addEventListener('click', (event) => {
        event.stopPropagation();
        if (mode === 'train') dossier.openUnit(option.id); else dossier.openBuilding(option.id, level);
      });
      bindTooltip(button, () => ({
        title: option.name,
        description: mode === 'build' ? FACILITY_NOTE[option.id] : UNIT_ROLE_NOTE[family],
        costItems: option.costItems,
        disabledReason: option.reason ?? (!option.affordable ? 'Not enough resources.' : undefined),
      }));
      if (!unavailable) button.addEventListener('click', () => {
        closeProvincePicker();
        const optimistic: QueueItem = { id: option.id, label: option.name, active: true, progress: 0, etaSeconds: 0 };
        if (mode === 'train') {
          optimisticTrain = optimistic;
          paintProvinceCommand(pvTrainCommand, 'Train', 'stat-troops', optimistic, UNIT_PRODUCTION_ICON[family]);
          actions.produceUnit(selected.id, option.id);
        } else {
          optimisticBuild = optimistic;
          paintProvinceCommand(pvBuildCommand, 'Build', 'industry', optimistic, FACILITY_ICON[option.id]);
          actions.buildStructure(selected.id, option.id);
        }
      });
      button.replaceChildren(badgeHost, copy);
      return button;
    }));
    pvPicker.hidden = false;
    pvPickerList.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  };
  pvTrainCommand.addEventListener('click', () => openProvincePicker('train'));
  pvBuildCommand.addEventListener('click', () => openProvincePicker('build'));

  // ---------------- centered selected-army command overlay ----------------

  let pvFlagKey = '';
  let pvResourceKey = '';
  let selectedProvinceId: number | null = null;

  function render(state: Pick<StrategicUiState, 'selectedProvince' | 'countryPhase'>): void {
    const province = state.selectedProvince;
    if ((province?.id ?? null) !== selectedProvinceId) {
      selectedProvinceId = province?.id ?? null;
      optimisticTrain = undefined;
      optimisticBuild = undefined;
      closeProvincePicker();
    }
    provinceCard.hidden = !province;
    pvCommandBar.hidden = !province?.isOwn;
    if (!province) closeProvincePicker();
    if (province) {
      const ownTag = province.isOwn === true ? ' · Your territory'
        : province.isOwn === false ? ' · Foreign' : '';
      pvName.textContent = province.name;
      pvSub.textContent = `${province.owner} · ${province.terrain}${ownTag}`;
      provinceCard.classList.toggle('is-foreign', province.isOwn === false);
      const nextPvFlagKey = `${province.owner}|${province.ownerColor}`;
      if (nextPvFlagKey !== pvFlagKey) {
        pvFlagKey = nextPvFlagKey;
        pvFlagHost.replaceChildren(createFlag(province.owner, province.ownerColor, 'inline'));
      }
      // Owner colour drives the panel's left edge, matching the army panel.
      provinceCard.style.setProperty('--pv-country', province.ownerColor || 'var(--ifg-brass)');

      // Real, always-present fields (replaces the old --/pending placeholders).
      const depositKinds = province.resources
        ? (['stone', 'metal', 'oil'] as const).filter((k) => province.resources![k] > 0)
        : [];
      pvFieldValue.get('Allegiance')!.textContent = province.isOwn === true
        ? (province.occupied ? 'Your command (occupied)' : 'Your command')
        : province.isOwn === false ? province.owner : '—';
      pvFieldValue.get('Terrain')!.textContent = province.terrain || '—';
      const physical = province.resourceEconomy;
      const depositsCell = pvFieldValue.get('Deposits')!;
      if (physical) {
        depositsCell.replaceChildren(...(['food', 'stone', 'metal', 'oil'] as const)
          .filter((key) => physical.potential[key] > 0 || physical.productionBreakdown?.[key])
          .map((key) => {
            const tier = physical.productionBreakdown?.[key];
            const chip = el('span', 'ifg-card__resource-chip');
            chip.append(createIcon(RESOURCE_ICON[key], 'ifg-card__resource-icon'),
              el('b', undefined, `${Math.round(physical.potential[key] * 100)}%`));
            bindTooltip(chip, () => ({
              title: `${key[0].toUpperCase()}${key.slice(1)} deposit`,
              status: tier ? `Tier ${tier.currentTier} / ${tier.maximumTier}` : undefined,
            }));
            return chip;
          }));
        if (!depositsCell.childElementCount) depositsCell.textContent = province.isOwn === false ? 'Unknown' : 'None';
      } else if (depositKinds.length) {
        depositsCell.replaceChildren(...depositKinds.map((key) => {
          const chip = el('span', 'ifg-card__resource-chip');
          chip.append(createIcon(RESOURCE_ICON[key], 'ifg-card__resource-icon'));
          return chip;
        }));
      } else {
        depositsCell.textContent = province.isOwn === false ? 'Unknown' : 'None';
      }
      // Plain-language: either an engineer is mining, or the action the player
      // needs to take is to send one. "Controlled / Uncontrolled" read as jargon.
      const extractionCell = pvFieldValue.get('Extraction')!;
      if (physical?.productionBreakdown) {
        extractionCell.replaceChildren(...(['food', 'stone', 'metal', 'oil'] as const)
          .filter((key) => physical.productionBreakdown![key].total > 0)
          .map((key) => {
            const value = physical.productionBreakdown![key];
            const chip = el('span', 'ifg-card__resource-chip');
            chip.append(createIcon(RESOURCE_ICON[key], 'ifg-card__resource-icon'),
              el('b', undefined, `${value.total.toFixed(1)}/h`));
            bindTooltip(chip, () => ({
              title: `${key[0].toUpperCase()}${key.slice(1)} extraction`,
              description: `${value.base.toFixed(1)} base + ${value.passive.toFixed(1)} infrastructure + ${value.engineer.toFixed(1)} engineer`,
            }));
            return chip;
          }));
        if (!extractionCell.childElementCount) extractionCell.textContent = '—';
      } else {
        extractionCell.textContent = province.isOwn === false ? 'Unknown' : '—';
      }

      // Facilities row — own provinces only, shown when at least one stands.
      const b = province.buildings;
      const anyFacility = Boolean((b && (b.barracks > 0 || b.tankPlant > 0 || b.ordnance > 0 || b.missileSite > 0))
        || (physical && Object.values(physical.buildings).some((level) => level > 0)));
      pvFacilities.hidden = !anyFacility;
      for (const { key } of FACILITY_CHIPS) {
        const chip = pvFacChipByKey.get(key)!;
        const level = b && key in b ? (b[key as keyof typeof b] ?? 0)
          : (physical?.buildings[key as keyof NonNullable<typeof physical>['buildings']] ?? 0);
        chip.card.hidden = level <= 0;
        chip.level.textContent = `Level ${level}`;
        chip.level.dataset.level = String(level);
      }
      const res = province.resources;
      const dep = province.deposits ?? null;
      const nextPvResourceKey = [
        res ? `${res.stone}/${res.metal}/${res.oil}` : '-',
        province.coastal ? 'c' : '',
        dep ? `${dep.controlled ? 'C' : ''}${dep.extracting ? 'E' : ''}` : '',
        province.isOwn,
        (province.producible ?? []).map((u) => `${u.id}:${u.available}:${u.affordable}`).join(','),
        (province.queue ?? []).map((q) => `${q.id}:${Math.round(q.progress * 100)}:${Math.round(q.etaSeconds)}`).join(','),
        (province.buildable ?? []).map((b) => `${b.id}:${b.available}${b.affordable ? '+' : '-'}`).join(','),
        (province.construction ?? []).map((q) => `${q.id}:${Math.round(q.progress * 100)}:${Math.round(q.etaSeconds)}`).join(','),
        province.rally ? `${Math.round(province.rally.x)},${Math.round(province.rally.z)}` : '-',
        province.commandPending ? 'pending' : '',
        province.canSetRally ? 'rally-ok' : 'rally-blocked',
        physical?.productionBreakdown
          ? Object.values(physical.productionBreakdown).map((value) => `${value.total}:${value.currentTier}:${value.maximumTier}`).join(',')
          : '-',
      ].join('|');
      if (nextPvResourceKey !== pvResourceKey) {
        pvResourceKey = nextPvResourceKey;
        const hasDeposits = Boolean(res && (res.stone > 0 || res.metal > 0 || res.oil > 0));
        pvResources.hidden = !hasDeposits && !province.coastal;
        if (res) {
          for (const { key } of RESOURCE_CHIPS) {
            const slot = pvResChipByKey.get(key)!;
            const amount = res[key];
            slot.chip.hidden = amount <= 0;
            slot.value.textContent = numberFormat.format(amount);
          }
        } else {
          for (const { key } of RESOURCE_CHIPS) pvResChipByKey.get(key)!.chip.hidden = true;
        }
        pvCoastalChip.hidden = province.coastal !== true;

        // PRODUCE panel.
        const prod = province.producible ?? [];
        const q = province.queue ?? [];
        pvProduce.hidden = !(province.isOwn && q.length > 0);
        // Rally point: where finished units march. Set/moved/cleared by
        // right-clicking the map — this chip just shows whether one is set.
        pvRally.hidden = !(province.isOwn && prod.length > 0 && province.rally);
        pvQueue.hidden = q.length === 0;
        updateQueue(pvQueue, q, (id, label) => {
          const thumb = createUnitPortrait(id, label);
          thumb.classList.add('ifg-queue__thumb');
          return thumb;
        });

        // BUILD panel — offered buildings and anything under construction.
        const buildable = province.buildable ?? [];
        const construction = province.construction ?? [];
        pvBuild.hidden = !province.isOwn || construction.length === 0;
        if (!pvBuild.hidden) {
          const phaseLabel = state.countryPhase ? COUNTRY_PHASE_LABELS[state.countryPhase] : undefined;
          pvBuildTitle.textContent = phaseLabel ? `Construction · ${phaseLabel}` : 'Construction';
        }
        pvConstruction.hidden = construction.length === 0;
        updateQueue(pvConstruction, construction, (id, label) => {
          const icon = FACILITY_ICON[id];
          const thumb = icon ? createIcon(icon, 'ifg-queue__thumb ifg-icon') : el('span', 'ifg-queue__thumb');
          if (!icon) thumb.textContent = label.slice(0, 1);
          return thumb;
        });

        const queuedTraining = q.find((item) => item.active) ?? q[0];
        const queuedConstruction = construction.find((item) => item.active) ?? construction[0];
        if (queuedTraining) optimisticTrain = undefined;
        if (queuedConstruction) optimisticBuild = undefined;
        const activeTraining = queuedTraining ?? (province.commandPending ? optimisticTrain : undefined);
        const activeConstruction = queuedConstruction ?? (province.commandPending ? optimisticBuild : undefined);
        paintProvinceCommand(
          pvTrainCommand, 'Train', 'stat-troops', activeTraining,
          activeTraining ? UNIT_PRODUCTION_ICON[activeTraining.id.replace(/-l[2-8]$/, '')] : undefined,
        );
        paintProvinceCommand(
          pvBuildCommand, 'Build', 'industry', activeConstruction,
          activeConstruction ? FACILITY_ICON[activeConstruction.id] : undefined,
        );
        pvTrainCommand.disabled = province.commandPending === true || prod.length === 0;
        pvBuildCommand.disabled = province.commandPending === true || buildable.length === 0;

        if (dep && hasDeposits) {
          pvResStatus.hidden = false;
          pvResStatus.textContent = dep.extracting
            ? 'Extraction under way'
            : dep.controlled ? 'Controlled — secure with an army to extract' : 'Uncontrolled';
          pvResStatus.classList.toggle('is-active', dep.extracting);
        } else {
          pvResStatus.hidden = true;
        }
      }
    }
  }

  return {
    card: provinceCard,
    commands: pvCommandBar,
    picker: pvPicker,
    closePicker: closeProvincePicker,
    render,
  };
}
