import { setDebugHandles } from '../client/debug-access';
import { AudioManager } from '../audio/audio-manager';
import type { UiStore } from '../ui/ui-state';
import type { WorldRenderer, TimeOfDayState } from '../renderer';
import type { FrameStats } from '../rendering/types';
import { RemoteGameSession } from '../client/remote-session';
import { CombatEffectPool } from '../rendering/combat-effects';
import { required } from './dom';
import { formatBytes, formatCompact } from './formatting';
import { createCatalogPresentation, type BuildingId } from './catalog-presentation';
import type { Notify } from './notifications';

export function bindCampaignInspector(
  session: RemoteGameSession, renderer: WorldRenderer, canvas: HTMLCanvasElement,
  uiStore: UiStore, audio: AudioManager, pushNotification: Notify, attemptListener: AddEventListenerOptions,
  combatEffects: CombatEffectPool,
) {
  const diagnostics = required<HTMLElement>('diagnostics');
  const diagnosticsStats = required<HTMLElement>('diagnostics-stats');
  const diagnosticsPerformance = required<HTMLElement>('diagnostics-performance');
  const debugDateTime = required<HTMLInputElement>('debug-datetime');
  const debugTimeState = required<HTMLOutputElement>('debug-time-state');
  const debugTimeApply = required<HTMLButtonElement>('debug-time-apply');
  const debugTimeLink = required<HTMLButtonElement>('debug-time-link');
  const debugTimePresets = [...document.querySelectorAll<HTMLButtonElement>('[data-debug-time]')];
  const debugWeatherMode = required<HTMLSelectElement>('debug-weather-mode');
  const debugWeatherState = required<HTMLOutputElement>('debug-weather-state');
  const debugThunder = required<HTMLButtonElement>('debug-thunder');
  const debugSimSpeedState = required<HTMLOutputElement>('debug-sim-speed-state');
  const debugSimSpeedInput = required<HTMLInputElement>('debug-sim-speed');
  const debugSimSpeedNumber = required<HTMLInputElement>('debug-sim-speed-number');
  const debugSimSpeedButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-sim-speed]')];
  const debugServerHealth = required<HTMLElement>('debug-server-health');
  const debugServerWarning = required<HTMLElement>('debug-server-warning');
  const debugView = required<HTMLSelectElement>('debug-view');
  const debugConnections = required<HTMLInputElement>('debug-connections');
  const debugRivers = required<HTMLInputElement>('debug-rivers');
  const debugWireframe = required<HTMLInputElement>('debug-wireframe');
  const debugBorders = required<HTMLInputElement>('debug-borders');
  const debugCountries = required<HTMLInputElement>('debug-countries');
  const debugRoads = required<HTMLInputElement>('debug-roads');
  const debugHidden = required<HTMLInputElement>('debug-hidden');
  const debugWaterways = required<HTMLInputElement>('debug-waterways');
  const debugProps = required<HTMLInputElement>('debug-props');
  const debugDescription = required<HTMLElement>('debug-description');
  const debugLegend = required<HTMLElement>('debug-legend');
  const debugTabs = [...document.querySelectorAll<HTMLButtonElement>('[data-debug-tab]')];
  const debugPanels = [...document.querySelectorAll<HTMLElement>('[data-debug-panel]')];
  const debugCheatBuilding = required<HTMLFormElement>('debug-cheat-building');
  const debugCheatBuildingProvince = required<HTMLInputElement>('debug-cheat-building-province');
  const debugCheatBuildingChoice = required<HTMLSelectElement>('debug-cheat-building-choice');
  const debugCheatUnit = required<HTMLFormElement>('debug-cheat-unit');
  const debugCheatUnitProvince = required<HTMLInputElement>('debug-cheat-unit-province');
  const debugCheatUnitCountry = required<HTMLInputElement>('debug-cheat-unit-country');
  const debugCheatUnitChoice = required<HTMLSelectElement>('debug-cheat-unit-choice');
  const debugCheatResource = required<HTMLFormElement>('debug-cheat-resource');
  const debugCheatResourceCountry = required<HTMLInputElement>('debug-cheat-resource-country');
  const debugCheatResourceKind = required<HTMLSelectElement>('debug-cheat-resource-kind');
  const debugCheatResourceAmount = required<HTMLInputElement>('debug-cheat-resource-amount');
  const debugCheatStatus = required<HTMLElement>('debug-cheat-status');
  /** Last server weather state applied locally, so the 400ms HUD poll only
   *  touches the renderer/audio when a broadcast actually changed something —
   *  including when this client itself is the one that just sent it. */
  let lastAppliedWeather: { raining: boolean; mode: string } | null = null;
  // Starts locked. The game-server deployment gate grants access after handshake.
  let debugEnabled = false;

  const { buildingLabel, gameUnitLabel } = createCatalogPresentation(session);

  function syncDebugAccess(): void {
    const newlyUnlocked = !debugEnabled && session.debugEnabled;
    debugEnabled = session.debugEnabled;
    if (newlyUnlocked) { diagnostics.hidden = false; uiStore.patch({ paused: false }); }
    if (!debugEnabled) diagnostics.hidden = true;
    uiStore.patch({ debugEnabled, debugUnlockAvailable: session.debugUnlockAvailable });
    setDebugHandles(window as unknown as Record<string, unknown>, debugEnabled, {
      renderer, combatEffects, session,
    });
  }
  syncDebugAccess();

  function requestDebugAccess(): void {
    if (session.debugEnabled) { diagnostics.hidden = false; uiStore.patch({ paused: false }); return; }
    if (!session.debugUnlockAvailable) return;
    const password = window.prompt('World Inspector password');
    if (password) session.unlockDebug(password);
  }
  debugTimeLink.addEventListener('click', () => {
    session.linkDevClockToTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  }, attemptListener);

  const setVisualHour = (hour: number): void => {
    const reading = session.readClock();
    const offsetMs = reading.utcOffsetMinutes * 60_000;
    const shifted = new Date(session.readEpochMs() + offsetMs);
    const wholeHour = Math.floor(hour);
    shifted.setUTCHours(wholeHour, Math.round((hour - wholeHour) * 60), 0, 0);
    session.setDevClock(shifted.getTime() - offsetMs);
  };

  debugTimeApply.addEventListener('click', () => {
    const reading = session.readClock();
    const localEpoch = Date.parse(`${debugDateTime.value}Z`);
    if (Number.isFinite(localEpoch)) session.setDevClock(localEpoch - reading.utcOffsetMinutes * 60_000);
  }, attemptListener);
  for (const preset of debugTimePresets) {
    preset.addEventListener('click', () => {
      const hour = Number(preset.dataset.debugTime);
      setVisualHour(hour);
    }, attemptListener);
  }
  debugWeatherMode.addEventListener('change', () => {
    session.setDevWeather(debugWeatherMode.value as 'automatic' | 'forced-clear' | 'forced-rain');
  }, attemptListener);
  debugThunder.addEventListener('click', () => {
    void audio.playThunder();
  }, attemptListener);

  for (const tab of debugTabs) {
    tab.addEventListener('click', () => {
      const selected = tab.dataset.debugTab;
      for (const candidate of debugTabs) candidate.setAttribute('aria-selected', String(candidate === tab));
      for (const panel of debugPanels) panel.hidden = panel.dataset.debugPanel !== selected;
    }, attemptListener);
  }

  const buildingIds: BuildingId[] = ['barracks', 'tankPlant', 'ordnance', 'missileSite', 'fields', 'quarry', 'mine', 'oilPump'];
  debugCheatBuildingChoice.replaceChildren(...buildingIds.flatMap((buildingId) =>
    Array.from({ length: 8 }, (_, index) => {
      const option = document.createElement('option');
      option.value = `${buildingId}:${index + 1}`;
      option.textContent = `${buildingLabel(buildingId)} — Level ${index + 1}`;
      return option;
    })));
  debugCheatUnitChoice.replaceChildren(...session.catalogs.units.map((definition) => {
    const unitId = String(definition.id);
    const option = document.createElement('option');
    option.value = unitId; option.textContent = gameUnitLabel(unitId); return option;
  }));
  debugCheatBuilding.addEventListener('submit', (event) => {
    event.preventDefault();
    const [buildingId, rawLevel] = debugCheatBuildingChoice.value.split(':');
    session.devCheatBuild(Number(debugCheatBuildingProvince.value), buildingId as BuildingId, Number(rawLevel));
    debugCheatStatus.textContent = 'Applying building cheat…';
  }, attemptListener);
  debugCheatUnit.addEventListener('submit', (event) => {
    event.preventDefault();
    session.devCheatSpawnUnit(Number(debugCheatUnitProvince.value), Number(debugCheatUnitCountry.value), debugCheatUnitChoice.value);
    debugCheatStatus.textContent = 'Spawning unit…';
  }, attemptListener);
  debugCheatResource.addEventListener('submit', (event) => {
    event.preventDefault();
    session.devCheatGiveResource(
      Number(debugCheatResourceCountry.value),
      debugCheatResourceKind.value as 'funds' | 'manpower' | 'food' | 'stone' | 'metal' | 'oil',
      Number(debugCheatResourceAmount.value),
    );
    debugCheatStatus.textContent = 'Granting resource…';
  }, attemptListener);
  session.addEventListener('dev-cheat-result', (event) => {
    const result = (event as CustomEvent<{ ok: boolean; message: string }>).detail;
    debugCheatStatus.textContent = result.message;
    debugCheatStatus.classList.toggle('is-error', !result.ok);
  }, attemptListener);

  const applyDebugView = () => {
    const mode = Number(debugView.value);
    renderer.setDebugView(mode);
    updateDebugHelp(mode);
  };
  const toggleDiagnostics = () => {
    if (!debugEnabled) return;
    diagnostics.hidden = !diagnostics.hidden;
  };
  let debugChordArmed = false;
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.code === 'KeyD') {
      event.preventDefault();
      debugChordArmed = true;
      return;
    }
    if (debugChordArmed && event.code === 'KeyE') {
      event.preventDefault();
      debugChordArmed = false;
      toggleDiagnostics();
      return;
    }
    if (diagnostics.hidden || (event.code !== 'BracketLeft' && event.code !== 'BracketRight')) return;
    event.preventDefault();
    const direction = event.code === 'BracketRight' ? 1 : -1;
    const count = debugView.options.length;
    debugView.selectedIndex = (debugView.selectedIndex + direction + count) % count;
    applyDebugView();
  }, attemptListener);
  window.addEventListener('keyup', (event) => {
    if (event.code === 'Escape') debugChordArmed = false;
  }, attemptListener);
  debugView.addEventListener('change', applyDebugView, attemptListener);
  debugWireframe.addEventListener('change', () => renderer.setWireframe(debugWireframe.checked), attemptListener);
  debugCountries.addEventListener('change', () => renderer.setCountryOverlayVisible(debugCountries.checked), attemptListener);
  debugBorders.addEventListener('change', () => renderer.setBordersVisible(debugBorders.checked), attemptListener);
  debugRoads.addEventListener('change', () => renderer.setRoadsVisible(debugRoads.checked), attemptListener);
  debugHidden.addEventListener('change', () => renderer.setHiddenConnectionsVisible(debugHidden.checked), attemptListener);
  debugWaterways.addEventListener('change', () => renderer.setWaterwaysVisible(debugWaterways.checked), attemptListener);
  debugProps.addEventListener('change', () => renderer.setPropsVisible(debugProps.checked), attemptListener);
  debugConnections.addEventListener('change', async () => {
    debugConnections.disabled = true;
    try {
      await renderer.setConnectionsVisible(debugConnections.checked);
    } catch (error) {
      if (attemptListener.signal?.aborted) return;
      debugConnections.checked = false;
      await renderer.setConnectionsVisible(false);
      pushNotification('warning', 'Debug overlay', `Movement graph failed to load: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      if (!attemptListener.signal?.aborted) debugConnections.disabled = false;
    }
  }, attemptListener);
  debugRivers.addEventListener('change', async () => {
    debugRivers.disabled = true;
    try {
      await renderer.setWaterwayNetworkVisible(debugRivers.checked);
    } catch (error) {
      if (attemptListener.signal?.aborted) return;
      debugRivers.checked = false;
      await renderer.setWaterwayNetworkVisible(false);
      pushNotification('warning', 'Debug overlay', `Waterway graph failed to load: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      if (!attemptListener.signal?.aborted) debugRivers.disabled = false;
    }
  }, attemptListener);
  function updateTimeControls(state: TimeOfDayState): void {
    debugTimeState.textContent = `${state.stage} · ${state.clock}`;
  }

  const simSpeedGroup = debugSimSpeedButtons[0]?.closest<HTMLElement>('.sim-speed-controls');
  const clampDebugSpeed = (value: number): number => Math.max(1, Math.min(10_000, Math.round(value * 10) / 10));
  /**
   * Dev-only simulation-speed control: server-authoritative, shared by every
   * connected player. Hidden (not just disabled) against a production server so
   * it never offers a lever that would silently do nothing.
   */
  function syncSimSpeedUi(): void {
    if (simSpeedGroup) simSpeedGroup.hidden = !session.devSimSpeedEnabled;
    debugSimSpeedState.textContent = `${session.devSimSpeed.toLocaleString(undefined, { maximumFractionDigits: 1 })}×`;
    if (document.activeElement !== debugSimSpeedInput) debugSimSpeedInput.value = String(Math.log10(session.devSimSpeed));
    if (document.activeElement !== debugSimSpeedNumber) debugSimSpeedNumber.value = session.devSimSpeed.toFixed(1);
    for (const button of debugSimSpeedButtons) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.simSpeed) === session.devSimSpeed));
    }
  }
  debugSimSpeedInput.addEventListener('input', () => {
    const multiplier = clampDebugSpeed(10 ** Number(debugSimSpeedInput.value));
    debugSimSpeedNumber.value = multiplier.toFixed(1);
    debugSimSpeedState.textContent = `${multiplier.toLocaleString(undefined, { maximumFractionDigits: 1 })}×`;
  }, attemptListener);
  debugSimSpeedInput.addEventListener('change', () => {
    const multiplier = clampDebugSpeed(10 ** Number(debugSimSpeedInput.value));
    session.setDevSimSpeed(multiplier);
  }, attemptListener);
  debugSimSpeedNumber.addEventListener('change', () => {
    const multiplier = clampDebugSpeed(Number(debugSimSpeedNumber.value) || 1);
    debugSimSpeedNumber.value = multiplier.toFixed(1);
    debugSimSpeedInput.value = String(Math.log10(multiplier));
    session.setDevSimSpeed(multiplier);
  }, attemptListener);
  for (const button of debugSimSpeedButtons) {
    button.addEventListener('click', () => {
      session.setDevSimSpeed(Number(button.dataset.simSpeed));
    }, attemptListener);
  }

  /**
   * Apply the server-broadcast debug time-of-day/rain override to this client's
   * renderer + audio, same as every other connected player sees — mirrors
   * syncSimSpeedUi's shared-server-state model. Runs every HUD tick but only
   * touches the renderer when the broadcast value actually changed, so it is a
   * no-op for a server with no active override (the common case).
   */
  function syncWeatherUi(session: RemoteGameSession, renderer: WorldRenderer): void {
    const weather = session.state.weather;
    const next = { raining: weather?.raining ?? false, mode: weather?.mode ?? 'automatic' };
    if (lastAppliedWeather
      && lastAppliedWeather.raining === next.raining && lastAppliedWeather.mode === next.mode) return;
    lastAppliedWeather = next;
    renderer.setRainEnabled(next.raining);
    void audio.setRainEnabled(next.raining);
    debugWeatherMode.value = next.mode;
    debugWeatherState.textContent = next.raining ? 'Raining now' : 'Clear now';
    uiStore.patch({ weather: { raining: next.raining, label: next.raining ? 'Rain' : 'Clear' } });
  }

  function syncServerDiagnostics(session: RemoteGameSession): void {
    const d = session.devDiagnostics;
    debugServerHealth.textContent = [
      `requested  ${d.requestedSpeed.toFixed(1)}×`,
      `effective  ${d.effectiveSpeed.toFixed(1)}×`,
      `debt       ${d.pendingSimulationSeconds.toFixed(2)} sim seconds`,
      `last pump  ${d.lastPumpSteps} steps / ${d.lastPumpMilliseconds.toFixed(2)} ms`,
    ].join('\n');
    debugServerWarning.hidden = !d.overloaded;
    debugServerWarning.textContent = d.overloaded ? 'Server is accumulating simulation debt and cannot currently maintain the requested speed.' : '';
  }
  function updateDiagnostics(stats: FrameStats): void {
    diagnosticsStats.textContent = [
      `${stats.fps.toFixed(0).padStart(3)} FPS  ${stats.frameMs.toFixed(1).padStart(5)} ms`,
      `map  ${stats.camera[0].toFixed(0).padStart(5)}, ${stats.camera[1].toFixed(0).padStart(4)}`,
      `alt  ${stats.camera[2].toFixed(0).padStart(5)}   zoom ${stats.distance.toFixed(0)}`,
      `target    ${stats.targetProvince ?? 'water'} @ ${stats.targetElevation.toFixed(2)}`,
      `province  ${stats.hoveredProvince ?? '—'}`,
      renderer
        ? `graphics  ${renderer.graphicsQuality} @ ${renderer.effectiveRenderScale.toFixed(2)}x  ${canvas.width}x${canvas.height}`
        : 'graphics  —',
      renderer
        ? (() => {
          const q = renderer.qualityReadout;
          return `preset    prop ${q.propDistanceScale.toFixed(2)}x  lod ${q.terrainLodScale.toFixed(2)}x  detail ${q.detailFactor.toFixed(2)}  furniture ${q.furniture ? 'on' : 'off'}`;
        })()
        : 'preset    —',
      renderer
        ? (() => {
          const q = renderer.qualityReadout;
          return `budgets   trees ${q.treeBudget.toLocaleString()}  bldg ${q.buildingBudget.toLocaleString()}  3D army <${q.armyModelRange}u (${q.armyModelCount} now)`;
        })()
        : 'budgets   —',
      `trees     ${stats.trees.toLocaleString()}`,
      `buildings ${stats.buildings.toLocaleString()}`,
      `roads     ${stats.emittedRoads.toLocaleString()} + ${stats.hiddenRoads} dotted`,
      `rivers    ${stats.riverSystems} systems / ${stats.riverSegments} edges`,
      `canals    ${stats.canalSegments} edges`,
      `borders   ${stats.borderEdges.toLocaleString()}`,
    ].join('\n');

    const timing = stats.performance;
    const phaseRanking = Object.entries(timing.phases)
      .sort(([, a], [, b]) => b.average - a.average)
      .slice(0, 3)
      .map(([name, values]) => `${name} ${values.average.toFixed(2)}`)
      .join('  ');
    const geometryRanking = Object.entries(timing.workload.trianglesByCategory)
      .filter(([, triangles]) => triangles > 0)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([name, triangles]) => `${name} ${formatCompact(triangles)}`)
      .join('  ');
    const browserPerformance = performance as Performance & {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
    };
    const memory = browserPerformance.memory;
    diagnosticsPerformance.textContent = [
      `frame  avg ${timing.frame.average.toFixed(2)}  p95 ${timing.frame.p95.toFixed(2)}  max ${timing.frame.maximum.toFixed(1)} ms`,
      `CPU    avg ${timing.mainThread.average.toFixed(2)}  p95 ${timing.mainThread.p95.toFixed(2)} ms`,
      timing.gpu
        ? `GPU    avg ${timing.gpu.average.toFixed(2)}  p95 ${timing.gpu.p95.toFixed(2)} ms  n=${timing.gpuSampleCount}`
        : `GPU    timestamp ${timing.gpuTimingSupported ? 'warming up' : 'unavailable'}`,
      `hot CPU  ${phaseRanking || 'collecting samples'}`,
      `draws  ${timing.workload.drawCalls}   instances ${formatCompact(timing.workload.instances)}`,
      `tris   ${formatCompact(timing.workload.triangles)}   labels ${timing.workload.labels}`,
      `hot geo  ${geometryRanking || 'none'}`,
      `chunks terrain ${timing.workload.visibleChunks.terrain}  trees ${timing.workload.visibleChunks.trees}  buildings ${timing.workload.visibleChunks.buildings}`,
      `chunks road ${timing.workload.visibleChunks.roads}  river ${timing.workload.visibleChunks.waterways}  border ${timing.workload.visibleChunks.borders}  links ${timing.workload.visibleChunks.hiddenLinks}`,
      `LOD terrain ${timing.workload.lodInstances.terrain.join('/')}  trees ${timing.workload.lodInstances.trees.join('/')}  buildings ${timing.workload.lodInstances.buildings.join('/')}`,
      memory ? `JS heap ${formatBytes(memory.usedJSHeapSize)} / ${formatBytes(memory.jsHeapSizeLimit)}` : 'JS heap unavailable',
    ].join('\n');
  }

  const DEBUG_HELP: Record<number, { description: string; legend: Array<[string, string]> }> = {
    0: { description: 'Normal rendered world.', legend: [] },
    1: { description: 'Normalized final terrain elevation after topology conditioning.', legend: [['low', '#151b1d'], ['high', '#f2f2ee']] },
    2: { description: 'Authored terrain classes used by topography and placement.', legend: [['plain', '#65ad52'], ['hill', '#ab943f'], ['mountain', '#94918c'], ['forest', '#1f6b33']] },
    3: { description: 'Deterministic color per province for geometry and adjacency inspection.', legend: [['province', '#c880d4']] },
    4: { description: 'Final heightfield normals; abrupt color changes reveal terrain discontinuities.', legend: [['normal XYZ', '#8ab9dc']] },
    5: { description: 'Terrain steepness heatmap for finding cliffs, harsh passes, and topology artifacts.', legend: [['gentle', '#145038'], ['steep', '#f43814']] },
    6: { description: 'Waterway overlay mask used for draped rivers, placement clearance, and border routing.', legend: [['river', '#05efff'], ['canal', '#f9b71a']] },
    7: { description: 'Static land/coast classification and open-water depth.', legend: [['land', '#299e4c'], ['coast', '#bd6b29'], ['deep water', '#041c47']] },
    8: { description: 'Full dirt-road core and verge footprint independent of nearby 3D geometry.', legend: [['verge', '#ef9e1a'], ['core', '#f22e14']] },
    9: { description: 'Navigation composite for comparing roads, static water, rivers, and canals.', legend: [['road', '#f59c1e'], ['river', '#05c7f9'], ['canal', '#c46bf5'], ['ocean/lake', '#062e66']] },
    10: { description: 'Server-generated food potential. Exact foreign values require a debug-enabled deployment.', legend: [['low', '#071017'], ['medium', '#1abcaa'], ['world class', '#ffca1f']] },
    11: { description: 'Server-generated stone potential. Exact foreign values require a debug-enabled deployment.', legend: [['low', '#071017'], ['medium', '#1abcaa'], ['world class', '#ffca1f']] },
    12: { description: 'Server-generated metal potential. Exact foreign values require a debug-enabled deployment.', legend: [['low', '#071017'], ['medium', '#1abcaa'], ['world class', '#ffca1f']] },
    13: { description: 'Server-generated oil potential. Exact foreign values require a debug-enabled deployment.', legend: [['low', '#071017'], ['medium', '#1abcaa'], ['world class', '#ffca1f']] },
  };

  function updateDebugHelp(mode: number): void {
    const help = DEBUG_HELP[mode] ?? DEBUG_HELP[0];
    debugDescription.textContent = help.description;
    debugLegend.replaceChildren(...help.legend.map(([label, color]) => {
      const item = document.createElement('span');
      const swatch = document.createElement('i');
      swatch.style.setProperty('--legend', color);
      item.append(swatch, label);
      return item;
    }));
  }

  return {
    get enabled() { return debugEnabled; },
    syncDebugAccess, requestDebugAccess, applyDebugView, updateTimeControls, syncSimSpeedUi, syncWeatherUi, syncServerDiagnostics,
    renderStats(stats: FrameStats) { if (!diagnostics.hidden) updateDiagnostics(stats); },
    dispose() {
      diagnostics.hidden = true;
      debugConnections.disabled = false;
      debugRivers.disabled = false;
      setDebugHandles(window as unknown as Record<string, unknown>, false, {});
    },
  };
}
