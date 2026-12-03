import { showGameConfirmation } from './game-confirmation';
import { confirmArmyUpgrade } from '../ui/army-upgrade-dialog';
import { describeOrderFailure } from '../ui/order-feedback';
import { AudioManager } from '../audio/audio-manager';
import type { UiStore } from '../ui/ui-state';
import type { ArmyPanelCommand } from '../ui/army';
import type { WorldRenderer } from '../renderer';
import type { HoverInfo } from '../rendering/types';
import { RemoteGameSession } from '../client/remote-session';
import type { Notify } from './notifications';
import { createCatalogPresentation, type BuildingId } from './catalog-presentation';
import { createSelectionViews, type TargetingMode } from './selection-views';

type QueuedArmyOrder =
  | { kind: 'move'; x: number; z: number }
  | { kind: 'attackProvince'; provinceId: number; x: number; z: number }
  | { kind: 'attackArmy'; targetArmyId: string };
type QueuedAttackOrder = Exclude<QueuedArmyOrder, { kind: 'move' }>;

export function createSelection(
  session: RemoteGameSession,
  renderer: WorldRenderer,
  uiStore: UiStore,
  audio: AudioManager,
  pushNotification: Notify,
  syncArmyMarkers: () => void,
  signal: AbortSignal,
  canvas: HTMLCanvasElement,
) {
  const { gameUnitLabel, buildingLabel } = createCatalogPresentation(session);
  const { projectSelectedArmy, projectSelectedProvince } = createSelectionViews(session);

  let selectedArmyId: string | null = null;
  let awaitingMoveTarget = false;
  let targetingMode: TargetingMode = null;
  let pendingSplitGroups: Array<{ typeId: string; count: number }> | null = null;
  // Selected province: id + the renderer-supplied labels, kept so the card can be
  // re-projected from GameState (e.g. after a capture) without a reselect.
  let selectedProvinceId: number | null = null;
  let selectedProvinceName = '';
  let selectedProvinceTerrain = '';
  const lastArmyOrderMode = new Map<string, 'move' | 'attack'>();
  function handleProduce(provinceId: number, unitTypeId: string): void {
    const result = session.produce(provinceId, unitTypeId);
    if (!result.ok) {
      pushNotification('warning', 'Production', result.reason ?? 'Cannot build that here.');
      return;
    }
    pushNotification('information', `${gameUnitLabel(unitTypeId)} queued`, 'Now in the build queue.');
    if (selectedProvinceId === provinceId) refreshSelectedProvince();
  }

  /** Player starts a building from the selected-province BUILD panel. */
  function handleBuild(provinceId: number, buildingId: string): void {
    // Wait for the server ack before announcing "started": an invalid target
    // (e.g. a non-urban province) is refused server-side and surfaces its own
    // "Order rejected" notification, so an eager optimistic toast here would
    // contradict it.
    const result = session.build(provinceId, buildingId as BuildingId, () => {
      pushNotification('information', `${buildingLabel(buildingId as BuildingId)} started`,
        'Construction is under way.');
      if (selectedProvinceId === provinceId) refreshSelectedProvince();
    });
    if (!result.ok) {
      pushNotification('warning', 'Construction', result.reason ?? 'Cannot build that here.');
      return;
    }
    if (selectedProvinceId === provinceId) refreshSelectedProvince();
  }
  function chooseSplitGroups(session: RemoteGameSession, armyId: string): Promise<Array<{ typeId: string; count: number }> | null> {
    const army = session.army(armyId);
    if (!army?.composition || !army.composition.groups.length) return Promise.resolve(null);
    const groups = army.composition.groups;
    const armyName = army.name;
    const armyUnitCount = army.composition.unitCount;
    return new Promise((resolve) => {
      const dialog = document.createElement('dialog');
      dialog.className = 'ifg-command-dialog ifg-split-dialog';
      const heading = document.createElement('h2');
      heading.textContent = `Split ${armyName}`;
      const copy = document.createElement('p');
      copy.textContent = 'Choose units for the detachment. At least one unit must remain in the parent.';
      const rows = document.createElement('div');
      const inputs = groups.map((group) => {
        const row = document.createElement('label');
        row.textContent = gameUnitLabel(group.typeId);
        const input = document.createElement('input');
        input.type = 'number';
        input.min = '0';
        input.max = String(group.count);
        input.step = '1';
        input.value = '0';
        row.append(input, document.createTextNode(` / ${group.count}`));
        rows.append(row);
        return { typeId: group.typeId, input };
      });
      const actions = document.createElement('div');
      actions.className = 'ifg-command-dialog__actions';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Cancel';
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.textContent = 'Choose destination';
      confirm.className = 'is-primary';
      const abort = () => finish(null);
      const finish = (value: Array<{ typeId: string; count: number }> | null): void => {
        signal.removeEventListener('abort', abort);
        dialog.close();
        dialog.remove();
        resolve(value);
      };
      cancel.addEventListener('click', () => finish(null));
      confirm.addEventListener('click', () => {
        const selected = inputs.map(({ typeId, input }) => ({
          typeId, count: Math.max(0, Math.trunc(Number(input.value))),
        })).filter((group) => group.count > 0);
        const total = selected.reduce((sum, group) => sum + group.count, 0);
        if (total < 1 || total >= armyUnitCount) {
          copy.textContent = 'The parent and detachment must each contain at least one unit.';
          return;
        }
        finish(selected);
      });
      dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
      actions.append(cancel, confirm);
      dialog.append(heading, copy, rows, actions);
      document.body.append(dialog);
      signal.addEventListener('abort', abort, { once: true });
      dialog.showModal();
    });
  }

  // ---- army selection + orders --------------------------

  /** Arm strategic-strike targeting: the next map click on an enemy province asks
   *  for confirmation, then spends a warhead. Nation-level, no army selection. */
  function armStrike(session: RemoteGameSession): void {
    const ready = session.ownCountry.warheads ?? 0;
    if (ready < 1) {
      pushNotification('warning', 'No warhead ready',
        'Build a Missile Site to stockpile strategic warheads.');
      return;
    }
    targetingMode = 'strike';
    awaitingMoveTarget = false;
    pushNotification('warning', 'Strategic strike armed',
      `Click an enemy province within Missile Site range. ${ready} warhead${ready === 1 ? '' : 's'} ready · Esc to cancel.`);
  }

  /** A one-shot red reticle that snaps onto the click point and fades. Pure DOM,
   *  no renderer pipeline — the immediate "acknowledged" cue for an attack order. */
  let attackFlashEl: HTMLDivElement | null = null;
  function attackOrderAt(
    renderer: WorldRenderer, session: RemoteGameSession, selectedId: string,
    clientX: number, clientY: number,
  ): QueuedAttackOrder | { kind: 'invalid'; reason: string } {
    const ground = renderer.groundPointAt(clientX, clientY);
    const provinceId = ground ? renderer.provinceIdAtWorld(ground[0], ground[1]) : -1;
    const centerProvinceId = renderer.pickProvinceCenterAt(clientX, clientY);
    // Province centres win over co-located army markers. Use the exact centre,
    // not the marker's offset click point, so the authoritative target agrees.
    if (centerProvinceId !== null && !session.ownsProvince(centerProvinceId)) {
      const center = renderer.provinceCenter(centerProvinceId);
      if (center) return {
        kind: 'attackProvince', provinceId: centerProvinceId, x: center[0], z: center[1],
      };
    }
    const targetArmyId = renderer.pickArmyAt(clientX, clientY);
    const pickedTarget = targetArmyId && targetArmyId !== selectedId
      ? session.army(targetArmyId) : null;
    if (targetArmyId && targetArmyId !== selectedId && pickedTarget && !pickedTarget.own) {
      return { kind: 'attackArmy', targetArmyId };
    }
    if (!ground || provinceId < 0) {
      return { kind: 'invalid', reason: 'Aim at an enemy army or a province centre to attack.' };
    }
    if (session.ownsProvince(provinceId)) {
      return { kind: 'invalid', reason: "That is your own territory — you can't attack it." };
    }
    return { kind: 'attackProvince', provinceId, x: ground[0], z: ground[1] };
  }

  function flashAttackTarget(clientX: number, clientY: number): void {
    if (!attackFlashEl) {
      attackFlashEl = document.createElement('div');
      attackFlashEl.className = 'ifg-attack-flash';
      attackFlashEl.setAttribute('aria-hidden', 'true');
      document.body.append(attackFlashEl);
    }
    const el = attackFlashEl;
    el.style.left = `${clientX}px`;
    el.style.top = `${clientY}px`;
    el.classList.remove('is-firing');
    void el.offsetWidth; // restart the animation
    el.classList.add('is-firing');
  }

  function handleMapClick(
    renderer: WorldRenderer, session: RemoteGameSession, clientX: number, clientY: number,
    shiftKey = false,
  ): boolean {
    // 0. Armed strategic strike -> confirm, then spend a warhead on the province.
    if (targetingMode === 'strike') {
      const ground = renderer.groundPointAt(clientX, clientY);
      const provinceId = renderer.provinceIdAt(clientX, clientY);
      targetingMode = null;
      if (!ground || provinceId < 0) {
        pushNotification('warning', 'Strike aborted', 'Aim at land inside an enemy province.');
        return true;
      }
      if (session.ownsProvince(provinceId)) {
        pushNotification('warning', 'Strike aborted', 'That is your own territory.');
        return true;
      }
      const ownerId = session.state.provinceOwners[provinceId] ?? 0;
      const ownerName = session.state.countries[ownerId]?.name;
      void showGameConfirmation('Launch strategic strike?',
        ownerName
          ? `Devastate ${ownerName}'s province. This expends one warhead and forces open war.`
          : 'Devastate this province. This expends one warhead.',
        signal,
      ).then((confirmed) => {
        if (!confirmed) return;
        const result = session.orderStrike(provinceId, ground[0], ground[1], () => {
          void audio.playUiCue('confirm');
          pushNotification('combat', 'Strike authorised', 'The warhead is away.');
        });
        if (!result.ok) {
          pushNotification('warning', 'Strike failed', result.reason ?? 'The strike could not be ordered.');
        }
      });
      return true;
    }
    // 1. Armed destination order -> issue to the clicked ground point. Holding
    //    Shift queues it as a waypoint after the army's current/last-queued
    //    order instead, and keeps the Move command armed for more waypoints —
    //    like 0ad's shift-click move queue. A plain click always still cancels
    //    aiming and issues (or replaces) the immediate order.
    const queuedMode = shiftKey && selectedArmyId && session.ownsArmy(selectedArmyId)
      ? (targetingMode === 'move' || targetingMode === 'attack'
        ? targetingMode : lastArmyOrderMode.get(selectedArmyId) ?? session.army(selectedArmyId)?.moveIntent)
      : undefined;
    if (queuedMode && selectedArmyId) {
      const queued = queuedMode === 'move'
        ? (() => {
          const ground = renderer.groundPointAt(clientX, clientY);
          return ground ? { kind: 'move' as const, x: ground[0], z: ground[1] }
            : { kind: 'invalid' as const, reason: 'Choose a destination on land.' };
        })()
        : attackOrderAt(renderer, session, selectedArmyId, clientX, clientY);
      if (queued.kind === 'invalid') {
        pushNotification('warning', 'Invalid queued order', queued.reason);
      } else {
        const result = session.queueArmyOrder(selectedArmyId, queued);
        if (!result.ok) { pushNotification('warning', 'Order queue rejected', result.reason); return true; }
        lastArmyOrderMode.set(selectedArmyId, queuedMode);
        void audio.playUiCue(queuedMode === 'move' ? 'move' : 'confirm');
        pushNotification('information', `${queuedMode === 'move' ? 'Move' : 'Attack'} queued`,
          'Shift-click to add orders. Dashed arrows mark queued destinations; the server executes them while you are away.');
        syncArmyMarkers();
        refreshSelectedArmy(session);
      }
      return true;
    }
    if ((targetingMode === 'move' || targetingMode === 'split')
      && selectedArmyId && session.ownsArmy(selectedArmyId)) {
      const ground = renderer.groundPointAt(clientX, clientY);
      if (ground) {
        const result = targetingMode === 'split' && pendingSplitGroups
          ? session.orderSplit(selectedArmyId, pendingSplitGroups, ground[0], ground[1])
          : session.orderMove(selectedArmyId, ground[0], ground[1], 'move');
        if (!result.ok) {
          const { title, body } = describeOrderFailure(result.reason ?? 'No route.');
          pushNotification('warning', targetingMode === 'split' ? 'Split failed' : title, body);
        } else {
          void audio.playUiCue('move');
          // A fresh, unqueued order supersedes anything still waiting.
          if (targetingMode === 'move') lastArmyOrderMode.set(selectedArmyId, 'move');
        }
        awaitingMoveTarget = false;
        targetingMode = null;
        pendingSplitGroups = null;
        syncArmyMarkers();
        refreshSelectedArmy(session);
        return true;
      }
    }
    if (targetingMode === 'attack' && selectedArmyId && session.ownsArmy(selectedArmyId)) {
      const attack = attackOrderAt(renderer, session, selectedArmyId, clientX, clientY);
      const targetArmyId = attack.kind === 'attackArmy' ? attack.targetArmyId : null;
      const ground = attack.kind === 'attackProvince' ? [attack.x, attack.z] as const : [0, 0] as const;
      const provinceId = attack.kind === 'attackProvince' ? attack.provinceId : -1;
      // Fired once the server accepts the order — which is *after* any "Declare
      // war?" confirmation but still before combat opens. Do not run it
      // before acceptance: a cancelled war declaration must not leave the player
      // told their attack was "issued". Reticle on the target, an order cue and
      // a toast; pending intent already reports that the command is awaiting confirmation.
      const acknowledgeAttack = (): void => {
        flashAttackTarget(clientX, clientY);
        void audio.playUiCue('confirm');
        pushNotification('information', 'Attack order issued',
          'Your force is advancing to engage.');
      };
      const result = attack.kind === 'invalid'
        ? { ok: false as const, reason: attack.reason }
        : targetArmyId
          ? session.orderAttackArmy(selectedArmyId, targetArmyId, acknowledgeAttack)
          : session.orderAttackProvince(
            selectedArmyId, provinceId, ground[0], ground[1], acknowledgeAttack,
          );
      if (!result.ok) {
        const { title, body } = describeOrderFailure(result.reason ?? 'Invalid target.');
        pushNotification('warning', title, body);
      } else {
        lastArmyOrderMode.set(selectedArmyId, 'attack');
      }
      targetingMode = null;
      syncArmyMarkers();
      refreshSelectedArmy(session);
      return true;
    }
    if (targetingMode === 'retreat' && selectedArmyId && session.ownsArmy(selectedArmyId)) {
      const ground = renderer.groundPointAt(clientX, clientY);
      if (ground) {
        const result = session.orderRetreat(selectedArmyId, ground[0], ground[1]);
        if (!result.ok) pushNotification('warning', 'Retreat', result.reason ?? 'No legal retreat.');
        targetingMode = null;
        refreshSelectedArmy(session);
        syncArmyMarkers();
        return true;
      }
    }
    // 2. Army pick. Clicking a different army selects it. Clicking the army that
    //    is already selected drops it and falls through to the province beneath —
    //    so a city with a garrison sitting on it is still selectable to queue
    //    production or start a building. Unless another stack is co-located
    //    (e.g. the two sides of a battle occupying the same node), in which
    //    case the repeat click cycles to that other stack instead of dropping
    //    the selection — otherwise the opposing force is never reachable.
    const hit = renderer.pickArmyAt(clientX, clientY);
    if (hit && hit !== selectedArmyId) {
      selectArmy(session, hit);
      return true;
    }
    if (hit && hit === selectedArmyId) {
      const other = renderer.pickArmiesAt(clientX, clientY).find((id) => id !== hit);
      if (other) { selectArmy(session, other); return true; }
    }
    // 3. Nothing new picked — drop any army selection and let province
    //    selection proceed on this same click.
    if (selectedArmyId) deselectArmy();
    return false;
  }

  /**
   * Right-click order for the selected army: attack a detected hostile army under
   * the cursor, otherwise move to the ground point. War confirmation and routing
   * rules are the same ones the armed Move/Attack buttons use — this is just a
   * faster way to reach them.
   */
  function handleMapCommand(
    renderer: WorldRenderer, session: RemoteGameSession, clientX: number, clientY: number,
  ): boolean {
    // A selected army takes right-click as an order (attack/move); otherwise, a
    // selected own city takes it as a rally-point placement — right-clicking the
    // city itself clears the rally rather than setting one on top of it.
    if (!selectedArmyId || !session.ownsArmy(selectedArmyId)) {
      if (selectedProvinceId === null || !session.ownsProvince(selectedProvinceId)) return false;
      const clickedProvinceId = renderer.provinceIdAt(clientX, clientY);
      if (clickedProvinceId === selectedProvinceId) {
        session.clearRally(selectedProvinceId, () => refreshSelectedProvince());
        refreshSelectedProvince();
        return true;
      }
      const ground = renderer.groundPointAt(clientX, clientY);
      if (!ground) return true;
      session.setRally(selectedProvinceId, ground[0], ground[1], () => {
        void audio.playUiCue('move');
        refreshSelectedProvince();
      });
      return true;
    }
    // A direct order supersedes any armed targeting mode.
    targetingMode = null;
    awaitingMoveTarget = false;
    pendingSplitGroups = null;

    const orderFeedback = (reason: string): void => {
      const { title, body } = describeOrderFailure(reason);
      pushNotification('warning', title, body);
    };

    const targetArmyId = renderer.pickArmyAt(clientX, clientY);
    if (targetArmyId && targetArmyId !== selectedArmyId) {
      const target = session.army(targetArmyId);
      if (target && !target.own) {
        const result = session.orderAttackArmy(selectedArmyId, targetArmyId);
        if (!result.ok) orderFeedback(result.reason ?? 'Invalid target.');
        refreshSelectedArmy(session);
        syncArmyMarkers();
        return true;
      }
    }

    const ground = renderer.groundPointAt(clientX, clientY);
    if (!ground) {
      pushNotification('warning', 'No path there', 'Right-click on your own territory or a discovered area to move.');
      return true;
    }
    const result = session.orderMove(selectedArmyId, ground[0], ground[1], 'move');
    if (!result.ok) orderFeedback(result.reason ?? 'No route.');
    else void audio.playUiCue('move');
    refreshSelectedArmy(session);
    syncArmyMarkers();
    return true;
  }

  function selectArmy(session: RemoteGameSession, armyId: string): void {
    void audio.playUiCue('select');
    selectedArmyId = armyId;
    awaitingMoveTarget = false;
    targetingMode = null;
    pendingSplitGroups = null;
    clearMapProvinceSelection();
    refreshSelectedArmy(session);
    syncArmyMarkers();
  }

  function deselectArmy(): void {
    selectedArmyId = null;
    awaitingMoveTarget = false;
    targetingMode = null;
    pendingSplitGroups = null;
    uiStore.patch({ selectedArmy: null });
    syncArmyMarkers();
  }

  function clearMapProvinceSelection(): void {
    renderer.clearProvinceSelection();
  }

  function handleArmyCommand(command: ArmyPanelCommand): void {
    if (!session || !selectedArmyId) { if (command === 'deselect') deselectArmy(); return; }
    if (command === 'deselect') { deselectArmy(); return; }
    if (command === 'upgrade') {
      const armyId = selectedArmyId;
      const quote = session.army(armyId)?.upgradeQuote;
      if (quote?.entries.length) void confirmArmyUpgrade(quote, gameUnitLabel, signal).then((accepted) => {
        if (accepted && !signal.aborted) session.orderUpgrade(armyId, quote.key);
      });
      return;
    }
    if (command === 'move') {
      targetingMode = 'move'; awaitingMoveTarget = true; refreshSelectedArmy(session); return;
    }
    if (command === 'attack') {
      targetingMode = 'attack'; awaitingMoveTarget = false; refreshSelectedArmy(session); return;
    }
    if (command === 'split') {
      void chooseSplitGroups(session, selectedArmyId).then((groups) => {
        if (!groups || !selectedArmyId) return;
        pendingSplitGroups = groups;
        targetingMode = 'split';
        awaitingMoveTarget = false;
        refreshSelectedArmy(session);
      });
      return;
    }
    if (command === 'retreat') {
      targetingMode = 'retreat';
      awaitingMoveTarget = false;
      pushNotification('information', 'Choose retreat destination', 'Choose friendly ground away from the enemy line.');
      refreshSelectedArmy(session);
      syncArmyMarkers();
      return;
    }
    if (command === 'stop') {
      lastArmyOrderMode.delete(selectedArmyId);
      session.orderStop(selectedArmyId);
      awaitingMoveTarget = false;
      targetingMode = null;
      refreshSelectedArmy(session);
      return;
    }
    if (command.startsWith('extract-')) {
      const resource = command.slice('extract-'.length) as 'food' | 'stone' | 'metal' | 'oil';
      const result = session.orderExtract(selectedArmyId, resource);
      if (!result.ok) pushNotification('warning', 'Extract', result.reason ?? 'Cannot extract here.');
      else pushNotification('information', 'Production amplified', `Engineers are increasing ${resource} output.`);
      refreshSelectedArmy(session);
      return;
    }
    if (command.startsWith('stance-')) {
      session.orderStance(selectedArmyId, command.slice('stance-'.length) as Parameters<typeof session.orderStance>[1]);
      refreshSelectedArmy(session);
    }
  }

  function refreshSelectedArmy(
    session: RemoteGameSession,
  ): void {
    if (!selectedArmyId) { if (uiStore.get().selectedArmy) uiStore.patch({ selectedArmy: null }); return; }
    // Everything the card shows comes from the fog-aware projection — the raw
    // ArmyStack (exact groups / hp / speed) never reaches the HUD for a foreign
    // stack the player has not fully identified.
    const view = session.army(selectedArmyId);
    if (!view) { deselectArmy(); return; } // gone, or degraded to hidden
    uiStore.patch({ selectedArmy: projectSelectedArmy(view, awaitingMoveTarget, targetingMode) });
  }

  /** Re-project the province card in place — used after a capture flips the
   *  selected province's owner, so it doesn't need a reselect to update. */
  function refreshSelectedProvince(): void {
    if (selectedProvinceId === null) return;
    if (uiStore.get().selectedProvince?.id !== selectedProvinceId) return;
    uiStore.patch({ selectedProvince: projectSelectedProvince(selectedProvinceId, selectedProvinceName, selectedProvinceTerrain) });
  }

  // Attack-order cursor feedback. With an own army selected, the world cursor
  // becomes the 0 A.D. attack cursor over any detected enemy stack, and
  // the "no" cursor while aiming an attack at anything that can't be struck.
  // contact-only stacks remain composition-redacted even though their known
  // map position can now receive an attack order.
  function updateWorldCursor(clientX: number, clientY: number): void {
    // Rally-point placement is province-scoped, not army-scoped: right-click
    // on the map sets it directly (right-click on the city itself clears it)
    // whenever an own city is selected and no army is armed for an order.
    if (selectedProvinceId !== null && (!selectedArmyId || !session.ownsArmy(selectedArmyId))
      && session.ownsProvince(selectedProvinceId)) {
      canvas.style.cursor = 'url(/cursors/cursor-rally.png) 5 31, crosshair';
      return;
    }
    if (!selectedArmyId || !session.ownsArmy(selectedArmyId)) {
      canvas.style.cursor = '';
      return;
    }
    // Panning/orbiting fires a pointermove per pixel of drag; the player is
    // repositioning the view, not aiming an order, so skip the raycast +
    // army-picker spatial query entirely rather than repeat it uselessly for
    // every one of those moves. The cursor just holds its last state until
    // the drag ends and a real hover position resumes driving it.
    if (renderer.camera.isDragging) return;
    const hoveredId = renderer.pickArmyAt(clientX, clientY);
    const hovered = hoveredId && hoveredId !== selectedArmyId ? session.army(hoveredId) : null;
    const strikable = Boolean(hovered && !hovered.own);
    // In attack mode a click also lands on enemy/neutral *territory* (an
    // orderAttackProvince fallback), so the cursor must accept a province the
    // same way the click does — otherwise it reads "not allowed" over ground
    // the order will happily take.
    const groundStrikable = targetingMode === 'attack' && !strikable && (() => {
      const ground = renderer.groundPointAt(clientX, clientY);
      if (!ground) return false;
      const provinceId = renderer.provinceIdAt(clientX, clientY);
      return provinceId >= 0 && !session.ownsProvince(provinceId);
    })();
    if (strikable || groundStrikable) {
      canvas.style.cursor = 'url(/cursors/action-attack.png) 1 1, crosshair';
    } else if (targetingMode === 'attack') {
      canvas.style.cursor = 'url(/cursors/cursor-no.png) 13 14, not-allowed';
    } else if (targetingMode === 'move' || targetingMode === 'split' || targetingMode === 'retreat' || awaitingMoveTarget) {
      // Aiming a ground order — a plain precision cursor (0 A.D. has no bare
      // "move" cursor clean enough to vendor).
      canvas.style.cursor = 'crosshair';
    } else {
      canvas.style.cursor = '';
    }
  }
  function selectProvince(info: HoverInfo | null) {
    if (!info) {
      selectedProvinceId = null;
      uiStore.patch({ selectedProvince: null });
      return;
    }
    const isNewProvinceSelection = info.id !== selectedProvinceId;
    if (isNewProvinceSelection) void audio.playUiCue('select');
    selectedProvinceId = info.id;
    selectedProvinceName = info.name;
    selectedProvinceTerrain = info.terrain;
    uiStore.patch({ selectedProvince: projectSelectedProvince(info.id, info.name, info.terrain) });
    selectedArmyId = null;
    awaitingMoveTarget = false;
    targetingMode = null;
    pendingSplitGroups = null;
  }
  const typingInField = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
  };
  function onKey(event: KeyboardEvent): void {
    if (event.repeat || typingInField(event.target)) return;
    // Strategic strike is a nation-level order, not an army order, so it has a
    // keyboard arm (N) — the only keyed order in the game. It needs no
    // selection; the next map click picks the target province.
    if (event.code === 'KeyN' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      armStrike(session);
      return;
    }
    if (event.key === 'Escape' && targetingMode === 'strike') {
      targetingMode = null;
      pushNotification('information', 'Strike cancelled', 'The strategic strike was called off.');
      return;
    }
    if (!selectedArmyId) return;
    // Army commands are intentionally click-only so camera/navigation keys can
    // never issue an order. Escape remains the universal cancel/deselect key.
    if (event.key === 'Escape') deselectArmy();
  }

  return {
    get selectedArmyId() { return selectedArmyId; },
    get selectedProvinceId() { return selectedProvinceId; },
    get targetingMode() { return targetingMode; },
    selectProvince, updateWorldCursor, onKey,
    mapClick: (x: number, y: number, shift: boolean) => handleMapClick(renderer, session, x, y, shift),
    mapCommand: (x: number, y: number) => handleMapCommand(renderer, session, x, y),
    handleArmyCommand,
    armStrike: () => armStrike(session),
    refreshArmy: () => refreshSelectedArmy(session),
    refreshProvince: () => refreshSelectedProvince(),
    handleProduce, handleBuild,
    dispose: () => { attackFlashEl?.remove(); },
  };
}

export type Selection = ReturnType<typeof createSelection>;
