import { INDUSTRY_BONUSES } from '../../game/economy/industry';
import { createCountryFlag } from '../flags';
import { createIcon, RESOURCE_ICON, type IconName } from '../icons';
import type { ProvinceQueueKind } from '@ironfronts/protocol';
import { bindTooltip } from '../tooltip';
import { createUnitPortrait, UNIT_ROLE_NOTE } from '../unit-portraits';
import { createCatalogDossier, BUILDING_ICON } from '../catalog-dossier';
import { createRankInsignia, catalogueLevel } from '../rank-insignia';
import type { QueueItem, StrategicUiState, UiStore } from '../ui-state';
import type { GameUiActions } from './actions';
import { el, formatEta, numberFormat } from './dom';
import { createProvinceQueue } from './province-queue';
import { bindWindowDrag } from '../window-drag';

/** Mirrors game/phase.ts's PHASE_LABELS — kept local rather than imported
 *  since the UI only ever sees the projected tier number, never game-core. */
const COUNTRY_PHASE_LABELS: Record<number, string> = { 1: 'Phase I', 2: 'Phase II', 3: 'Phase III' };

const PROVINCE_FIELDS = ['Allegiance', 'Terrain'] as const;
type ProvinceFieldKey = (typeof PROVINCE_FIELDS)[number];

const FACILITY_CHIPS: ReadonlyArray<{
  key: keyof typeof BUILDING_ICON; label: string;
}> = [
  { key: 'barracks', label: 'Barracks' },
  { key: 'tankPlant', label: 'Tank plant' },
  { key: 'ordnance', label: 'Ordnance works' },
  { key: 'shipyard', label: 'Shipyard' },
  { key: 'missileSite', label: 'Missile site' },
  { key: 'industry', label: 'Industry' },
];

/** Use the same facility artwork in the picker, queue, and dossier. */
const FACILITY_ICON: Record<string, IconName> = BUILDING_ICON;

/** Compact painted marks for production types that lacked button icons. */
const UNIT_PRODUCTION_ICON: Readonly<Partial<Record<string, IconName>>> = {
  'armored-car': 'unit-armored-car',
  'light-tank': 'unit-light-tank',
  'medium-tank': 'unit-medium-tank',
};

/** Building id → one-line note for the Build tooltip. */
const FACILITY_NOTE: Record<string, string> = {
  barracks: 'Trains infantry and militia.',
  tankPlant: 'Builds armoured cars and tanks.',
  ordnance: 'Builds artillery and heavy ordnance.',
  shipyard: 'Builds warships in cities with navigable sea access.',
  missileSite: 'Stockpiles strategic warheads and launches strikes within range.',
};

export function createProvincePanel(
  store: Pick<UiStore, 'get'>,
  actions: Pick<GameUiActions, 'clearSelection' | 'focusSelected' | 'produceUnit' | 'buildStructure' | 'cancelProvinceOrder'>,
  dossier: ReturnType<typeof createCatalogDossier>,
) {
  const selection = el('div', 'ifg-province-selection');
  selection.hidden = true;
  const provinceCard = el('section', 'ifg-card ifg-card--province');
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
  const pvHead = el('header', 'ifg-province-panel__header');
  const pvHeadText = el('span', 'ifg-province-panel__identity');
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
  const pvHeaderControls = el('span', 'ifg-province-panel__header-controls');
  pvHeaderControls.append(pvRally, pvFocusBtn);
  pvHeadText.prepend(pvFlagHost);
  pvHead.append(pvHeadText, pvHeaderControls, pvClose);

  const pvGrid = el('div', 'ifg-card__grid');
  const pvFieldValue = new Map<ProvinceFieldKey, HTMLElement>();
  for (const label of PROVINCE_FIELDS) {
    const cell = el('span', 'ifg-field');
    const value = el('b', undefined, '--');
    cell.append(el('small', undefined, label), value);
    pvFieldValue.set(label, value);
    pvGrid.append(cell);
  }

  // FACILITIES — production structures standing in the province (own only).
  const pvFacilities = el('div', 'ifg-card__facilities');
  pvFacilities.append(el('small', 'ifg-card__restitle', 'Facilities'));
  const pvFacChips = el('div', 'ifg-card__facchips');
  const pvFacChipByKey = new Map<string, { card: HTMLElement; level: HTMLElement }>();
  for (const { key, label } of FACILITY_CHIPS) {
    const card = el('button', 'ifg-facility-card');
    card.type = 'button';
    card.title = label;
    const level = el('small', 'ifg-facility-card__level', 'L1');
    card.append(createIcon(BUILDING_ICON[key], 'ifg-facility-card__icon'), el('b', 'ifg-facility-card__name', label), level);
    card.addEventListener('click', () => dossier.openBuilding(key, Number(level.dataset.level ?? 1)));
    pvFacChipByKey.set(key, { card, level });
    pvFacChips.append(card);
  }
  pvFacilities.append(pvFacChips);

  const production = el('div', 'ifg-card__resources');
  const productionHeading = el('div', 'ifg-card__production-heading');
  const occupationNote = el('small', 'ifg-card__occupation', 'Reduced Output');
  occupationNote.hidden = true;
  occupationNote.tabIndex = 0;
  bindTooltip(occupationNote, () => ({
    title: 'Reduced Output',
    description: 'Occupied territory produces 50% of funds and resources, and 25% of manpower.',
  }));
  productionHeading.append(el('small', 'ifg-card__restitle', 'Daily production'), occupationNote);
  const productionChips = el('div', 'ifg-card__reschips');
  production.append(productionHeading, productionChips);
  let productionKey = '';

  const cancelOrder = (queue: ProvinceQueueKind, orderId: string): void => {
    const selected = store.get().selectedProvince;
    if (!selected?.isOwn || selected.commandPending) return;
    const orders = queue === 'training' ? selected.queue : selected.construction;
    if (orders?.[0]?.orderId === orderId) actions.cancelProvinceOrder(selected.id, queue, orderId);
  };
  const trainingQueue = createProvinceQueue('Training', createIcon('unit-infantry'),
    (item) => createUnitPortrait(item.id, item.label),
    (orderId) => cancelOrder('training', orderId));
  const constructionQueue = createProvinceQueue('Construction', createIcon('structure-plant'),
    (item) => createIcon(FACILITY_ICON[item.id] ?? 'structure-plant'),
    (orderId) => cancelOrder('construction', orderId));

  const pvDetails = el('div', 'ifg-card__province-details');
  pvDetails.append(pvGrid, production);
  const pvOverview = el('div', 'ifg-card__overview');
  pvOverview.append(pvFacilities);
  const pvActivity = el('div', 'ifg-card__activity');
  pvActivity.append(trainingQueue.element, constructionQueue.element);
  const pvBody = el('div', 'ifg-card__body');
  pvBody.append(pvDetails, pvOverview, pvActivity);
  provinceCard.append(pvHead, pvBody);

  const pvCommandBar = el('div', 'ifg-province-commands');
  pvCommandBar.hidden = true;
  const makeProvinceCommand = (label: string, defaultIcon: IconName) => {
    const button = el('button', `ifg-province-command ifg-province-command--${label.toLowerCase()}`);
    button.type = 'button';
    const artwork = el('span', 'ifg-province-command__artwork');
    artwork.setAttribute('aria-hidden', 'true');
    artwork.append(createIcon(defaultIcon));
    let artworkKey: string = defaultIcon;
    const copy = el('span', 'ifg-province-command__copy');
    const detail = el('span', 'ifg-province-command__detail');
    detail.hidden = true;
    copy.append(el('span', 'ifg-province-command__label', label), detail);
    const progress = el('span', 'ifg-province-command__progress');
    progress.setAttribute('aria-hidden', 'true');
    progress.hidden = true;
    const fill = el('i');
    progress.append(fill);
    button.append(artwork, copy, progress);

    const render = (active?: QueueItem, itemIcon?: IconName): void => {
      const nextArtworkKey = itemIcon ?? (active ? `portrait:${active.id}` : defaultIcon);
      if (nextArtworkKey !== artworkKey) {
        artworkKey = nextArtworkKey;
        artwork.replaceChildren(itemIcon ? createIcon(itemIcon)
          : active ? createUnitPortrait(active.id, active.label)
          : createIcon(defaultIcon));
      }
      detail.hidden = !active;
      progress.hidden = !active;
      if (active) {
        const percent = Math.round(active.progress * 100);
        if (detail.textContent !== active.label) detail.textContent = active.label;
        detail.title = active.label;
        fill.style.width = `${percent}%`;
        const status = active.paused ? 'paused' : `${formatEta(active.etaSeconds)} remaining`;
        button.setAttribute('aria-label', `${label}: ${active.label}, ${percent} percent, ${status}`);
      } else {
        button.removeAttribute('aria-label');
      }
    };
    return { button, render };
  };
  const trainCommand = makeProvinceCommand('Train', 'unit-infantry');
  const buildCommand = makeProvinceCommand('Build', 'structure-plant');
  pvCommandBar.append(trainCommand.button, buildCommand.button);
  selection.append(pvCommandBar, provinceCard);
  bindWindowDrag(selection, pvHead);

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
  bindWindowDrag(pvPickerCard, pvPickerHead);
  const closeProvincePicker = (): void => { pvPicker.hidden = true; };
  pvPickerClose.addEventListener('click', closeProvincePicker);
  pvPicker.addEventListener('click', (event) => { if (event.target === pvPicker) closeProvincePicker(); });

  const openProvincePicker = (mode: 'train' | 'build'): void => {
    const selected = store.get().selectedProvince;
    if (!selected?.isOwn || selected.commandPending) return;
    const options = mode === 'train' ? (selected.producible ?? []) : (selected.buildable ?? []);
    const queued = mode === 'train' ? selected.queue?.length : selected.construction?.length;
    const action = mode === 'train' ? (queued ? 'Queue training' : 'Train') : (queued ? 'Queue construction' : 'Build');
    pvPickerTitle.textContent = `${action} in ${selected.name}`;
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
      const industryBonus = option.id === 'industry' ? INDUSTRY_BONUSES[level] : undefined;
      bindTooltip(button, () => ({
        title: option.name,
        description: mode === 'build'
          ? (industryBonus
            ? `+${industryBonus.resource}% local resource output and +${industryBonus.funds}% funds at this level.`
            : FACILITY_NOTE[option.id])
          : UNIT_ROLE_NOTE[family],
        costItems: option.costItems,
        disabledReason: option.reason ?? (!option.affordable ? 'Not enough resources.' : undefined),
      }));
      if (!unavailable) button.addEventListener('click', () => {
        closeProvincePicker();
        if (mode === 'train') {
          actions.produceUnit(selected.id, option.id);
        } else {
          actions.buildStructure(selected.id, option.id);
        }
      });
      button.replaceChildren(badgeHost, copy);
      return button;
    }));
    pvPicker.hidden = false;
    pvPickerList.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  };
  trainCommand.button.addEventListener('click', () => openProvincePicker('train'));
  buildCommand.button.addEventListener('click', () => openProvincePicker('build'));

  let pvFlagKey = '';
  let selectedProvinceId: number | null = null;

  function render(state: Pick<StrategicUiState, 'selectedProvince' | 'countryPhase'>): void {
    const province = state.selectedProvince;
    if ((province?.id ?? null) !== selectedProvinceId) {
      selectedProvinceId = province?.id ?? null;
      closeProvincePicker();
    }
    selection.hidden = !province;
    pvCommandBar.hidden = !province?.isOwn;
    if (!province) return;

    const ownTag = province.isOwn === true ? ' · Your territory'
      : province.isOwn === false ? ' · Foreign' : '';
    pvName.textContent = province.name;
    pvSub.textContent = `${province.owner} · ${province.terrain}${ownTag}`;
    provinceCard.classList.toggle('is-foreign', province.isOwn === false);
    const nextPvFlagKey = `${province.owner}|${province.ownerColor}|${province.ownerUsername ?? ''}`;
    if (nextPvFlagKey !== pvFlagKey) {
      pvFlagKey = nextPvFlagKey;
      pvFlagHost.replaceChildren(createCountryFlag(province.owner, province.ownerColor, 'inline', province.ownerUsername));
    }
    pvFieldValue.get('Allegiance')!.textContent = province.isOwn
      ? (province.occupied ? 'Your command (occupied)' : 'Your command')
      : province.owner;
    pvFieldValue.get('Terrain')!.textContent = province.terrain;
    const daily = province.dailyProduction;
    const nextProductionKey = JSON.stringify(daily);
    production.hidden = !daily;
    occupationNote.hidden = !province.occupied;
    if (daily && nextProductionKey !== productionKey) {
      productionChips.replaceChildren(...([
        ['funds', daily.funds], ['manpower', daily.manpower], [daily.resource, daily.amount],
      ] as const).map(([resource, amount]) => {
        const label = resource[0].toUpperCase() + resource.slice(1);
        const chip = el('span', 'ifg-rchip');
        chip.title = `${label} per real day`;
        chip.append(createIcon(RESOURCE_ICON[resource], 'ifg-rchip__icon'),
          el('b', 'ifg-rchip__value', numberFormat.format(Math.round(amount))));
        return chip;
      }));
      productionKey = nextProductionKey;
    }

    const buildings = province.buildings;
    for (const { key } of FACILITY_CHIPS) {
      const chip = pvFacChipByKey.get(key)!;
      const level = buildings?.[key] ?? 0;
      chip.card.hidden = level <= 0;
      chip.level.textContent = `Level ${level}`;
      chip.level.dataset.level = String(level);
    }

    const isOwn = province.isOwn === true;
    const pending = province.commandPending === true;
    const prod = province.producible ?? [];
    const buildable = province.buildable ?? [];
    const training = province.queue ?? [];
    const construction = province.construction ?? [];
    pvRally.hidden = !(isOwn && prod.length > 0 && province.rally);
    const phase = isOwn && state.countryPhase ? COUNTRY_PHASE_LABELS[state.countryPhase] : undefined;
    constructionQueue.heading.textContent = phase ? `Construction · ${phase}` : 'Construction';
    trainingQueue.render(training, isOwn, pending);
    constructionQueue.render(construction, isOwn, pending);

    const trainingHead = isOwn ? training[0] : undefined;
    const constructionHead = isOwn ? construction[0] : undefined;
    trainCommand.render(trainingHead, trainingHead ? UNIT_PRODUCTION_ICON[trainingHead.id.replace(/-l[2-8]$/, '')] : undefined);
    buildCommand.render(constructionHead, constructionHead ? FACILITY_ICON[constructionHead.id] : undefined);
    trainCommand.button.disabled = pending || prod.length === 0;
    buildCommand.button.disabled = pending || buildable.length === 0;
  }

  return {
    selection,
    picker: pvPicker,
    closePicker: closeProvincePicker,
    render,
  };
}
