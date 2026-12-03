import type { ResourceLine, TechnologyBranch, UiStore } from '../ui/ui-state';
import type { WorldRenderer } from '../renderer';
import { RemoteGameSession } from '../client/remote-session';
import { GAME_PACE } from '../game/pacing';
import {
  TECHNOLOGY_BRANCHES, TECHNOLOGY_HOURS_BY_LEVEL, TECHNOLOGY_LABELS,
  researchPrerequisiteReason, technologyCost,
} from '../game/technology';
import { required } from './dom';
import { createDiplomacyPresentation } from './diplomacy-presentation';
import type { Selection } from './selection';
import type { ArmyPresentation } from './army-presentation';
import { showGameConfirmation } from './game-confirmation';
import type { CampaignLaunch } from './launch-attempt';
import type { Notify } from './notifications';
import type { bindCampaignInspector } from './campaign-inspector';

export function bindSessionPresentation(
  renderer: WorldRenderer, session: RemoteGameSession, uiStore: UiStore,
  selection: Selection, presentation: ArmyPresentation, pushNotification: Notify,
  syncDiplomacyView: ReturnType<typeof createDiplomacyPresentation>['syncDiplomacyView'],
  inspector: ReturnType<typeof bindCampaignInspector>, attempt: CampaignLaunch,
): void {
  const attemptListener = { signal: attempt.signal };
  const timeLink = required<HTMLButtonElement>('debug-time-link');
  const dateTime = required<HTMLInputElement>('debug-datetime');
  // Player identity -> renderer flag/tint + HUD.
  const player = session.ownCountry;
  // The world package contains scenario-start ownership. A continued session
  // must apply its authoritative snapshot before the first rendered frame;
  // capture events only cover changes that happen after this connection.
  renderer.setProvinceOwners(Object.entries(session.state.provinceOwners).map(([provinceId, countryId]) => ({
    provinceId: Number(provinceId), countryId,
  })));
  renderer.setProvinceResourcePotentials(session.state.provinceEconomies);
  renderer.setPlayerCountryByName(player.name);
  renderer.setDiplomaticRelations(session.state.relations);
  const { x, z, distance } = session.state.startCamera;
  // Deterministic near-top-down view centred on the player's homeland; no prior
  // orbit orientation carries over. The player can orbit away afterwards.
  renderer.focusPlayerStart(x, z, distance);

  // Left-tap -> army selection / armed-order placement (does not also select a
  // province if it was consumed). Right-click -> direct move/attack order for
  // the selected army, the primary fast interaction.
  renderer.onMapClick = selection.mapClick;
  renderer.onMapCommand = selection.mapCommand;
  session.addEventListener('war-confirmation', (event) => {
    const detail = (event as CustomEvent<{
      countryIds: number[]; respond: (confirmed: boolean) => void;
    }>).detail;
    const names = detail.countryIds.map((id) => session.state.countries[id]?.name ?? `Country ${id}`);
    void showGameConfirmation(
      'Declare war?',
      `This order requires war with ${names.join(', ')}. Declaration and order will be committed together.`,
      attempt.signal,
    ).then(detail.respond);
  }, attemptListener);
  let presentationGeneration = session.baselineGeneration;
  const syncDiplomaticRelations = (): void => {
    renderer.setDiplomaticRelations(session.state.relations);
    renderer.setProvinceOwners(Object.entries(session.state.provinceOwners).map(([provinceId, countryId]) => ({ provinceId: Number(provinceId), countryId })));
    renderer.setProvinceResourcePotentials(session.state.provinceEconomies);
    if (presentationGeneration !== session.baselineGeneration) {
      presentation.resetBaseline(); presentationGeneration = session.baselineGeneration;
    }
    presentation.syncArmyMarkers();
  };
  session.addEventListener('change', syncDiplomaticRelations, attemptListener);
  const onDiplomacySessionChange = (): void => syncDiplomacyView(session);
  session.addEventListener('change', onDiplomacySessionChange, attemptListener);
  syncDiplomacyView(session);

  uiStore.patch({
    playerCountry: { name: player.name, color: player.color },
    resources: playerResourceLines(session),
    resourceOverlay: false,
    countryPhase: session.ownCountry.phase,
    technology: technologyView(session),
  });

  // Initial marker upload (before the first sim tick) so armies show at once.
  presentation.syncArmyMarkers();

  // Persistent visual world time is interpolated locally at real 1x. It only
  // drives sunlight and the analogue HUD; gameplay uses simulation elapsed time.
  renderer.setTimeMultiplier(0);
  const updateCivilClock = (): void => {
    const clock = session.readClock();
    uiStore.patch({ clock });
    renderer.setTimeOfDay(clock.hour + clock.minute / 60 + clock.second / 3_600);
    timeLink.setAttribute('aria-pressed', String(clock.timezoneLinked));
    timeLink.textContent = clock.timezoneLinked
      ? `Timezone linked: ${clock.timeZone ?? 'browser'}` : 'Use browser timezone';
    if (document.activeElement !== dateTime) {
      dateTime.value = new Date(session.readEpochMs() + clock.utcOffsetMinutes * 60_000).toISOString().slice(0, 19);
    }
  };
  updateCivilClock();
  const civilClockTimer = window.setInterval(updateCivilClock, 250);

  // Replica/HUD refresh, decoupled from the authoritative simulation.
  let knownTechnologyLevels = { ...technologyView(session).levels };
  const hudTimer = window.setInterval(() => {
    // Fog visibility is O(foreignArmies × visionSources); compute it once per
    // HUD tick and share it between the marker upload and the selection card.
    const nextTechnology = technologyView(session);
    for (const branch of TECHNOLOGY_BRANCHES as readonly TechnologyBranch[]) {
      if (nextTechnology.levels[branch] > knownTechnologyLevels[branch]) {
        pushNotification('completed', 'Technology developed', `${TECHNOLOGY_LABELS[branch]} Level ${nextTechnology.levels[branch]} is now available.`);
      }
    }
    knownTechnologyLevels = { ...nextTechnology.levels };
    uiStore.patch({ resources: playerResourceLines(session), countryPhase: session.ownCountry.phase, technology: nextTechnology });
    presentation.syncArmyMarkers();
    presentation.syncCombatMarkers();
    presentation.spawnOngoingBattleFx();
    selection.refreshArmy();
    selection.refreshProvince(); // keep production / construction % live
    presentation.drainSessionEvents();
    inspector.syncSimSpeedUi();
    inspector.syncWeatherUi(session, renderer);
    inspector.syncServerDiagnostics(session);
  }, 400);
  window.addEventListener('keydown', selection.onKey, attemptListener);

  attempt.onDispose(() => {
    window.clearInterval(hudTimer);
    window.clearInterval(civilClockTimer);
  });
}

const technologyView = (session: RemoteGameSession) => {
  const levels = {
    infantry: 1, resources: 1, resourceBuildings: 1, training: 1, hybrid: 1, armored: 1, navy: 1,
    ...(session.ownCountry.technologies ?? {}),
  };
  const stockpile = session.ownCountry.stockpile;
  const quoteFor = (branch: TechnologyBranch, targetLevel: number) => {
    const cost = technologyCost(branch, targetLevel);
    const affordable = Object.entries(cost).every(([resource, amount]) =>
      stockpile[resource as keyof typeof stockpile] >= (amount ?? 0));
    return {
      level: targetLevel, hours: TECHNOLOGY_HOURS_BY_LEVEL[targetLevel],
      cost: cost as Partial<Record<'funds' | 'food' | 'metal' | 'oil', number>>, affordable,
      ...(targetLevel > levels[branch]
        ? { lockedReason: researchPrerequisiteReason(levels, branch, targetLevel) } : {}),
    };
  };
  const levelQuotes = Object.fromEntries(TECHNOLOGY_BRANCHES.map((branch) => [branch,
    Array.from({ length: 8 }, (_, index) => quoteFor(branch, index + 1)),
  ])) as unknown as import('../ui/ui-state').TechnologyView['levelQuotes'];
  const quotes = Object.fromEntries(TECHNOLOGY_BRANCHES.map((branch) => {
    const targetLevel = Math.min(8, levels[branch] + 1);
    const { level: _level, ...quote } = levelQuotes[branch][targetLevel - 1];
    return [branch, quote];
  })) as import('../ui/ui-state').TechnologyView['quotes'];
  return {
    levels,
    pending: session.pendingResearch(),
    quotes, levelQuotes,
    slots: (session.ownCountry.researchSlots ?? [null, null]).map((research) => research ? {
      branch: research.branch,
      targetLevel: research.targetLevel,
      progress: Math.min(1, research.progressHours / research.totalHours),
      etaSeconds: Math.max(0, research.totalHours - research.progressHours)
        / (GAME_PACE.clock.simulationHoursPerRealSecond * session.devSimSpeed),
    } : null),
  };
};
/**
 * Map the player country's authoritative stockpile onto the HUD's physical
 * stockpile row: Funds · Manpower · Food · Stone · Metal · Oil. Industry
 * Capacity is a throughput stat, not a stockpile — it belongs in the economy
 * panel, not this row.
 */
function playerResourceLines(session: RemoteGameSession): ResourceLine[] {
  const country = session.ownCountry;
  const s = country.stockpile;
  const inc = country.income;
  // Authoritative production and upkeep include passive sources, developed
  // buildings and assigned engineers; net rates drive the displayed trend.
  const line = (
    id: ResourceLine['id'], label: string, value: number, key?: keyof typeof s,
  ): ResourceLine => ({
    id, label, value: Math.round(value),
    delta: key ? Number((country.netIncome?.[key] ?? inc[key]).toFixed(1)) : undefined,
    production: key ? Number(inc[key].toFixed(1)) : undefined,
    upkeep: key ? Number((country.upkeep?.[key] ?? 0).toFixed(1)) : undefined,
    coverage: key && key !== 'manpower' && key !== 'stone' ? country.coverage?.[key] : 1,
    reserveHours: key && key !== 'manpower' && key !== 'stone' ? country.reserveHours?.[key] : null,
    shortageSeverity: key && key !== 'manpower' && key !== 'stone' ? country.shortages?.[key]?.severity : 0,
  });
  const lines = [
    line('money', 'Funds', s.funds, 'funds'),
    line('manpower', 'Manpower', s.manpower, 'manpower'),
    line('food', 'Food', s.food, 'food'),
    // Physical resources include passive source/building output and engineers.
    line('stone', 'Stone', s.stone, 'stone'),
    line('metal', 'Metal', s.metal, 'metal'),
    line('oil', 'Oil', s.oil, 'oil'),
  ];
  // Only surfaced once a warhead is ready — a rare mechanic, not permanent
  // clutter. The chip is the discovery hook for the N-to-strike order.
  const warheads = Math.floor(country.warheads ?? 0);
  if (warheads >= 1) lines.push(line('warheads', 'Warheads', warheads));
  return lines;
}
