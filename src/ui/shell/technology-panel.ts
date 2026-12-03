import { createIcon, type IconName } from '../icons';
import { bindTooltip } from '../tooltip';
import { createUnitPortrait } from '../unit-portraits';
import { createCatalogDossier, BUILDING_ICON } from '../catalog-dossier';
import { createRankInsignia } from '../rank-insignia';
import type {
  StrategicUiState, TechnologyBranch,
  TechnologyCategory, UiStore
} from '../ui-state';
import type { GameUiActions } from './actions';
import { el, formatEta } from './dom';

// below for the id -> filename mapping). Not every branch has art yet, so lookups
// are optional — the panel falls back to its plain background when art is missing.
const technologyBackdropAssets = import.meta.glob('../assets/technology/backdrop-*.jpg', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
const technologyBackdropUrl = (branch: TechnologyBranch): string | undefined => {
  const key = branch === 'resourceBuildings' ? 'resource-buildings' : branch;
  return technologyBackdropAssets[`../assets/technology/backdrop-${key}.jpg`];
};

interface TechnologyLineDefinition {
  readonly id: string;
  readonly technology?: TechnologyBranch;
  readonly label: string;
  readonly shortLabel: string;
  readonly icon: IconName;
  readonly description: string;
  readonly unlocks: string;
  readonly comingSoon?: boolean;
}

const TECHNOLOGY_CATEGORIES: ReadonlyArray<{
  id: TechnologyCategory; label: string; icon: IconName; lines: readonly TechnologyLineDefinition[];
}> = [
  { id: 'infantry', label: 'Infantry', icon: 'unit-infantry', lines: [
    { id: 'infantry', technology: 'infantry', label: 'Line Infantry', shortLabel: 'Infantry', icon: 'unit-infantry', description: 'Modernises the line battalions that hold and contest territory.', unlocks: 'Stronger infantry variants at every level' },
    { id: 'militia', technology: 'infantry', label: 'Territorial Militia', shortLabel: 'Militia', icon: 'tech-militia', description: 'Low-cost territorial infantry. Camouflage improves with Infantry Doctrine; armored cars can reveal it.', unlocks: 'Militia levels and camouflage' },
    { id: 'commandos', label: 'Commandos', shortLabel: 'Commandos', icon: 'tech-commandos', description: 'A future elite infiltration and raiding troop family.', unlocks: 'Planned troop line', comingSoon: true },
  ] },
  { id: 'resources', label: 'Resources', icon: 'resource-overlay', lines: [
    { id: 'engineers', technology: 'resources', label: 'Engineer Corps', shortLabel: 'Engineers', icon: 'unit-engineer', description: 'Improves engineer survivability, mobility and field output.', unlocks: 'Engineer unit levels' },
    { id: 'infrastructure', technology: 'resourceBuildings', label: 'Resource Infrastructure', shortLabel: 'Infrastructure', icon: 'resource-overlay', description: 'Advances fields, quarries, mines and oil pumps.', unlocks: 'Resource building tiers · prerequisite for advanced engineers' },
  ] },
  { id: 'training', label: 'Training', icon: 'industry', lines: [
    { id: 'training', technology: 'training', label: 'Training & Industry', shortLabel: 'Facilities', icon: 'structure-barracks', description: 'Expands military training and production methods.', unlocks: 'Barracks · tank plants · ordnance workshops' },
  ] },
  { id: 'hybrid', label: 'Support', icon: 'unit-armored-car', lines: [
    { id: 'hybrid', technology: 'hybrid', label: 'Mobile Support', shortLabel: 'Mobile Support', icon: 'unit-armored-car', description: 'Coordinates reconnaissance vehicles and artillery support.', unlocks: 'Armored cars · artillery · strategic systems at VIII' },
  ] },
  { id: 'armored', label: 'Armored', icon: 'unit-medium-tank', lines: [
    { id: 'armored', technology: 'armored', label: 'Armored Warfare', shortLabel: 'Armor', icon: 'unit-medium-tank', description: 'Improves tank protection, engines and heavy firepower.', unlocks: 'Light and medium tank levels' },
  ] },
  { id: 'navy', label: 'Navy', icon: 'tech-navy', lines: [
    { id: 'transport-service', technology: 'navy', label: 'Naval Logistics', shortLabel: 'Transports', icon: 'tech-navy', description: 'Improves the temporary transport fleet used by embarked land armies.', unlocks: 'Transport ship health, speed and defensive armament' },
    { id: 'surface-fleet', technology: 'navy', label: 'Surface Fleet', shortLabel: 'Surface Fleet', icon: 'tech-navy', description: 'Battleship artillery and destroyer anti-submarine escorts. Build at coastal Ordnance Works.', unlocks: 'Battleships · destroyers · reveal levels' },
    { id: 'submarines', technology: 'navy', label: 'Submarine Service', shortLabel: 'Submarines', icon: 'tech-navy', description: 'Concealed torpedo boats. Hold fire until ordered to attack; destroyers reveal submarines of equal or lower camouflage level.', unlocks: 'Submarine levels and camouflage' },
  ] },
  { id: 'airforce', label: 'Air Force', icon: 'tech-airforce', lines: [
    { id: 'fighters', label: 'Fighter Command', shortLabel: 'Fighters', icon: 'tech-airforce', description: 'Future air-superiority aircraft and doctrine.', unlocks: 'Planned air line', comingSoon: true },
    { id: 'bombers', label: 'Bomber Command', shortLabel: 'Bombers', icon: 'tech-airforce', description: 'Future strategic and tactical strike aircraft.', unlocks: 'Planned air line', comingSoon: true },
  ] },
];

/**
 * What reaching a given level actually unlocks, mirroring the real gating in
 * game/production.ts (unit tier = min(tech level, building tier)) and
 * game/construction.ts (building tier capped by tech level) — kept as a local
 * mirror rather than importing game-core, matching COUNTRY_PHASE_LABELS above.
 * Level 1 is the always-available baseline for every branch.
 */
function technologyLevelUnlockText(branch: TechnologyBranch, level: number): string {
  if (level === 1) return 'Baseline — always available.';
  switch (branch) {
    case 'infantry':
      return `Infantry & Militia Level ${level} (militia camouflage ${level}) — also needs Barracks Tier ${level}.`;
    case 'resources':
      return level >= 3
        ? `Engineer Level ${level} — also needs Barracks Tier ${level} and Resource Infrastructure Level ${level - 1}.`
        : `Engineer Level ${level} — also needs Barracks Tier ${level}.`;
    case 'resourceBuildings':
      return `Tier ${level} fields, quarries, mines and oil pumps where local resource potential supports it.`;
    case 'training':
      return `Tier ${level} Barracks, Tank Plant and Ordnance Works.`;
    case 'hybrid':
      return level === 8
        ? 'Armored Car & Artillery Level 8, and the Missile Site (strategic warheads).'
        : `Armored Car & Artillery Level ${level} — also needs Tank Plant/Ordnance Tier ${level}.`;
    case 'armored':
      return `Light & Medium Tank Level ${level} — also needs Tank Plant Tier ${level}.`;
    case 'navy':
      return `Fleet & Transport Level ${level}; submarine camouflage and destroyer reveal level ${level}. Warships need coastal Ordnance Works Tier ${level}.`;
  }
}

type TechnologyUnlock = { readonly kind: 'unit' | 'building'; readonly id: string; readonly level: number; readonly label: string };
const leveledUnitId = (family: string, level: number): string => level === 1 ? family : `${family}-l${level}`;
function technologyUnlocks(branch: TechnologyBranch, level: number): readonly TechnologyUnlock[] {
  const unit = (id: string, label: string): TechnologyUnlock => ({ kind: 'unit', id: leveledUnitId(id, level), level, label });
  const building = (id: string, label: string, buildingLevel = level): TechnologyUnlock => ({ kind: 'building', id, level: buildingLevel, label });
  switch (branch) {
    case 'infantry': return [unit('infantry', 'Infantry'), unit('militia', 'Militia')];
    case 'resources': return [unit('engineer', 'Engineer')];
    case 'resourceBuildings': return [building('fields', 'Fields'), building('quarry', 'Quarry'), building('mine', 'Mine'), building('oilPump', 'Oil pump')];
    case 'training': return [building('barracks', 'Barracks'), building('tankPlant', 'Tank plant'), building('ordnance', 'Ordnance')];
    case 'hybrid': return [unit('armored-car', 'Armored car'), unit('artillery', 'Artillery'), ...(level === 8 ? [building('missileSite', 'Missile site', 1)] : [])];
    case 'armored': return [unit('light-tank', 'Light tank'), unit('medium-tank', 'Medium tank')];
    case 'navy': return [unit('battleship', 'Battleship'), unit('destroyer', 'Destroyer'), unit('submarine', 'Submarine')];
  }
}

/** Real, always-available province fields (populated per selection). */

export function createTechnologyPanel(
  store: Pick<UiStore, 'get'>,
  actions: Pick<GameUiActions, 'navSelect' | 'researchTechnology'>,
  dossier: ReturnType<typeof createCatalogDossier>,
) {
  const technologyPanel = el('section', 'ifg-tech');
  technologyPanel.id = 'ifg-technology-panel';
  technologyPanel.hidden = true;
  technologyPanel.setAttribute('role', 'dialog');
  technologyPanel.setAttribute('aria-modal', 'false');
  technologyPanel.setAttribute('aria-label', 'Technology');
  const techHead = el('header', 'ifg-tech__head');
  techHead.append(el('span', 'ifg-tech__eyebrow', 'National development'), el('h2', undefined, 'Technology'));
  const techClose = el('button', 'ifg-tech__close');
  techClose.type = 'button';
  techClose.setAttribute('aria-label', 'Close technology');
  techClose.append(createIcon('close'));
  techClose.addEventListener('click', () => actions.navSelect('research'));
  techHead.append(techClose);
  const techTabs = el('div', 'ifg-tech__tabs');
  techTabs.setAttribute('role', 'tablist');
  const techBody = el('div', 'ifg-tech__body');
  technologyPanel.append(techHead, techTabs, techBody);
  let selectedTechTab: TechnologyCategory = 'infantry';
  let selectedTechnology: TechnologyBranch = 'infantry';
  let selectedTechnologyLevel = 0;
  let techRenderKey = '';
  const renderTechnology = (state: StrategicUiState): void => {
    const activeKey = state.technology.slots.map((active) => active
      ? `${active.branch}:${active.targetLevel}:${Math.round(active.progress * 1000)}:${Math.round(active.etaSeconds)}` : '-').join('|');
    const quoteKey = Object.values(state.technology.levelQuotes).flat().map((quote) =>
      `${quote.affordable}:${quote.lockedReason ?? ''}:${Object.values(quote.cost).join(',')}`).join('|');
    const nextKey = `${selectedTechTab}|${selectedTechnology}:${selectedTechnologyLevel}|${Object.values(state.technology.levels).join(',')}|${activeKey}|${quoteKey}|${state.technology.pending}`;
    if (nextKey === techRenderKey) return;
    techRenderKey = nextKey;
    const current = TECHNOLOGY_CATEGORIES.find((category) => category.id === selectedTechTab)!;
    const allLines = TECHNOLOGY_CATEGORIES.flatMap((category) => [...category.lines]);
    const definitionFor = (branch: TechnologyBranch): TechnologyLineDefinition =>
      allLines.find((line) => line.technology === branch)!;
    if (selectedTechnologyLevel === 0) {
      selectedTechnologyLevel = Math.min(8, state.technology.levels[selectedTechnology] + 1);
    }
    const backdrop = technologyBackdropUrl(selectedTechnology);
    techBody.style.setProperty('--ifg-tech-backdrop', backdrop ? `url("${backdrop}")` : 'none');
    techTabs.replaceChildren(...TECHNOLOGY_CATEGORIES.map((category) => {
      const tab = el('button', 'ifg-tech__tab');
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(category.id === selectedTechTab));
      tab.classList.toggle('is-active', category.id === selectedTechTab);
      const liveLines = category.lines.filter((line) => line.technology);
      const categoryLevel = liveLines.length ? Math.min(...liveLines.map((line) => state.technology.levels[line.technology!])) : null;
      tab.append(createIcon(category.icon), el('span', undefined, category.label), el('b', undefined, categoryLevel === null ? 'Soon' : `L${categoryLevel}`));
      tab.onclick = () => {
        selectedTechTab = category.id;
        const first = category.lines.find((line) => line.technology)?.technology;
        if (first) {
          selectedTechnology = first;
          selectedTechnologyLevel = Math.min(8, state.technology.levels[first] + 1);
        }
        techRenderKey = '';
        renderTechnology(store.get());
      };
      return tab;
    }));
    const workspace = el('div', 'ifg-tech__workspace');
    const tree = el('div', 'ifg-tech__tree');
    const futureCategory = current.lines.every((line) => line.comingSoon);
    tree.classList.toggle('is-future-category', futureCategory);
    const timeline = el('div', 'ifg-tech__timeline');
    timeline.append(el('span', undefined, 'Available technology'));
    for (let level = 1; level <= 8; level += 1) timeline.append(el('b', undefined, `Level ${level}`));
    tree.append(timeline);

    for (const line of current.lines) {
      const row = el('section', `ifg-tech__line${line.comingSoon ? ' is-coming-soon' : ''}`);
      const label = el('header', 'ifg-tech__line-label');
      label.append(createIcon(line.icon), el('strong', undefined, line.shortLabel));
      if (line.comingSoon) label.append(el('small', undefined, 'Future troop line'));
      row.append(label);
      const track = el('div', 'ifg-tech__track');
      const branch = line.technology;
      const currentLevel = branch ? state.technology.levels[branch] : 0;
      for (let candidate = 1; candidate <= 8; candidate += 1) {
        const cell = el('div', 'ifg-tech__cell');
        const node = el('button', 'ifg-tech__node');
        node.type = 'button';
        node.disabled = !branch;
        node.classList.toggle('is-complete', Boolean(branch && candidate <= currentLevel));
        node.classList.toggle('is-next', Boolean(branch && candidate === currentLevel + 1));
        node.classList.toggle('is-selected', Boolean(branch === selectedTechnology && candidate === selectedTechnologyLevel));
        node.classList.toggle('is-researching', state.technology.slots.some((slot) =>
          slot !== null && slot.branch === branch && slot.targetLevel === candidate));
        const nodeIcon = el('span', 'ifg-tech__node-visual');
        nodeIcon.append(createIcon(line.icon));
        if (candidate > 1 && branch && branch !== 'resourceBuildings' && branch !== 'training') nodeIcon.append(createRankInsignia(candidate, 'ifg-tech__node-rank'));
        node.append(nodeIcon, el('small', undefined, `Lvl. ${candidate}`));
        if (branch === 'resourceBuildings' && candidate < 8) {
          cell.append(el('i', 'ifg-tech__dependency'));
        }
        bindTooltip(node, () => ({
          title: `${line.label} · Level ${candidate}`,
          description: branch
            ? technologyLevelUnlockText(branch, candidate)
            : `${line.description} This technology line is coming soon.`,
          status: branch
            ? candidate <= currentLevel ? 'Unlocked' : candidate === currentLevel + 1 ? 'Next' : 'Locked'
            : 'Coming soon',
        }));
        if (branch) node.onclick = () => {
          selectedTechnology = branch;
          selectedTechnologyLevel = candidate;
          techRenderKey = '';
          renderTechnology(store.get());
        };
        cell.append(node);
        track.append(cell);
      }
      row.append(track);
      if (line.comingSoon) row.append(el('div', 'ifg-tech__coming-soon', 'Coming soon'));
      tree.append(row);
    }
    if (futureCategory) tree.append(el('div', 'ifg-tech__future-veil', `${current.label} technology coming soon`));

    const rail = el('aside', 'ifg-tech__rail');
    const researchPanel = el('section', 'ifg-tech__rail-section ifg-tech__research');
    researchPanel.append(el('h3', undefined, 'Current research'));
    for (let slotIndex = 0; slotIndex < 2; slotIndex += 1) {
      const active = state.technology.slots[slotIndex] ?? null;
      const slot = el('article', `ifg-tech__slot${active ? ' is-active' : ''}`);
      if (active) {
        const activeDef = definitionFor(active.branch);
        slot.append(createIcon(activeDef.icon, 'ifg-tech__slot-icon'));
        const copy = el('span');
        copy.append(el('b', undefined, `${activeDef.label} · Level ${active.targetLevel}`),
          el('small', undefined, `${Math.round(active.progress * 100)}% · ${formatEta(active.etaSeconds)} remaining`));
        const bar = el('span', 'ifg-tech__bar');
        const fill = el('i'); fill.style.width = `${Math.round(active.progress * 100)}%`; bar.append(fill);
        copy.append(bar); slot.append(copy);
      } else {
        slot.append(createIcon('objectives', 'ifg-tech__slot-icon'),
          el('span', undefined, `<b>Free research slot #${slotIndex + 1}</b><small>Select an available technology</small>`));
      }
      researchPanel.append(slot);
    }

    if (futureCategory) {
      const futureDetails = el('section', 'ifg-tech__rail-section ifg-tech__details ifg-tech__future-details');
      futureDetails.append(el('h3', undefined, `${current.label} development`), createIcon(current.icon),
        el('strong', undefined, 'Coming soon'), el('p', undefined, 'This service branch is reserved for a future expansion. Its technology, units and costs are not yet active.'));
      rail.append(researchPanel, futureDetails);
      workspace.append(tree, rail);
      techBody.replaceChildren(workspace);
      return;
    }

    const selectedDef = definitionFor(selectedTechnology);
    const selectedLevel = state.technology.levels[selectedTechnology];
    const quote = state.technology.levelQuotes[selectedTechnology][selectedTechnologyLevel - 1]
      ?? state.technology.quotes[selectedTechnology];
    const selectedActive = state.technology.slots.find((slot) =>
      slot !== null && slot.branch === selectedTechnology && slot.targetLevel === selectedTechnologyLevel);
    const isComplete = selectedTechnologyLevel <= selectedLevel;
    const isNext = selectedTechnologyLevel === selectedLevel + 1;
    const slotsFull = state.technology.slots.every(Boolean);
    const details = el('section', 'ifg-tech__rail-section ifg-tech__details');
    details.append(el('h3', undefined, 'Research details'));
    const detailHero = el('div', 'ifg-tech__detail-hero');
    const selectedVisual = el('span', 'ifg-tech__detail-visual');
    selectedVisual.append(createIcon(selectedDef.icon));
    if (selectedTechnologyLevel > 1 && selectedTechnology !== 'resourceBuildings' && selectedTechnology !== 'training') selectedVisual.append(createRankInsignia(selectedTechnologyLevel, 'ifg-tech__detail-rank'));
    detailHero.append(selectedVisual);
    const detailCopy = el('span');
    detailCopy.append(el('b', undefined, `${selectedDef.label} · Level ${selectedTechnologyLevel}`),
      el('small', undefined, selectedDef.description));
    detailHero.append(detailCopy); details.append(detailHero);
    const unlocks = el('div', 'ifg-tech__unlocks');
    unlocks.append(el('small', undefined, 'Unlocks'));
    const unlockGrid = el('div', 'ifg-tech__unlock-grid');
    for (const unlock of technologyUnlocks(selectedTechnology, selectedTechnologyLevel)) {
      const tile = el('button', 'ifg-tech__unlock'); tile.type = 'button';
      const visual = el('span', 'ifg-tech__unlock-visual');
      visual.append(unlock.kind === 'unit' ? createUnitPortrait(unlock.id, unlock.label) : createIcon((BUILDING_ICON as Partial<Record<string, IconName>>)[unlock.id] ?? 'industry'));
      if (unlock.level > 1) visual.append(createRankInsignia(unlock.level, 'ifg-tech__unlock-rank'));
      tile.append(visual, el('b', undefined, unlock.label), el('small', undefined, `Level ${unlock.level}`));
      tile.addEventListener('click', () => unlock.kind === 'unit' ? dossier.openUnit(unlock.id) : dossier.openBuilding(unlock.id, unlock.level));
      unlockGrid.append(tile);
    }
    unlocks.append(unlockGrid, el('p', undefined, technologyLevelUnlockText(selectedTechnology, selectedTechnologyLevel)));
    details.append(unlocks);
    const costRow = el('div', 'ifg-tech__costs');
    for (const resource of ['funds', 'food', 'metal', 'oil'] as const) {
      const amount = quote.cost[resource];
      if (!amount) continue;
      const item = el('span');
      item.append(createIcon(resource), el('b', undefined, amount.toLocaleString()));
      costRow.append(item);
    }
    const duration = el('span');
    duration.append(createIcon('objectives'), el('b', undefined, `${quote.hours} game h`));
    costRow.append(duration); details.append(costRow);
    const action = el('button', 'ifg-tech__start');
    action.type = 'button';
    let disabledReason = '';
    if (isComplete) disabledReason = 'Technology already unlocked';
    else if (!isNext) disabledReason = `Develop Level ${selectedLevel + 1} first`;
    else if (selectedActive) disabledReason = 'Research already in progress';
    else if (quote.lockedReason) disabledReason = quote.lockedReason;
    else if (slotsFull) disabledReason = 'Both research slots are occupied';
    else if (!quote.affordable) disabledReason = 'Insufficient resources';
    else if (state.technology.pending) disabledReason = 'Awaiting server confirmation';
    action.disabled = Boolean(disabledReason);
    action.textContent = disabledReason || `Research Level ${selectedTechnologyLevel}`;
    action.onclick = () => actions.researchTechnology(selectedTechnology);
    details.append(action);
    rail.append(researchPanel, details);
    workspace.append(tree, rail);
    techBody.replaceChildren(workspace);
  };

  return {
    element: technologyPanel,
    render(state: StrategicUiState) {
      const open = state.activeSidePanel === 'research';
      technologyPanel.hidden = !open;
      if (open) renderTechnology(state);
    },
  };
}
