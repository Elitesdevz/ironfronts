import type { RemoteGameSession } from '../client/remote-session';
import type { ProjectedArmy } from '@ironfronts/protocol';
import { aggregateTroopStat, armyActivityLabel, summarizeBattleFronts } from '../ui/army-presentation';
import type { ArmyStackView, SelectedProvince } from '../ui/ui-state';
import { formatEta } from '../ui/shell/dom';
import { realSecondsForHours } from '../game/session/simulation-speeds';
import { createCatalogPresentation, costLabelFrom, type BuildingId, type WorkOrderView } from './catalog-presentation';

const NAVAL_TRANSIT_STATUSES = new Set(['embarking', 'atSea', 'disembarking']);

export type TargetingMode = 'move' | 'attack' | 'retreat' | 'split' | 'strike' | null;

export function armyCommandAvailability(view: ProjectedArmy, fresh: boolean, targetingMode: TargetingMode, now = Date.now()) {
  const inCloseCombat = view.status === 'engaged' && Boolean(view.battleFronts?.length);
  const nativeFleet = view.composition?.domain === 'naval' && !view.composition.transport;
  const inTransit = NAVAL_TRANSIT_STATUSES.has(view.status) && !nativeFleet;
  const anchoredAtSea = view.status === 'atSea' && !view.moveOrder;
  const ready = fresh && view.own && !view.upgrade;
  const canAct = ready && view.status !== 'engaged' && view.status !== 'retreating' && !inTransit;
  const delayActive = (view.movementDelay?.wait?.resumeAtEpochMs ?? 0) > now;
  const delayDisabledReason = !fresh ? 'Waiting for an update from the game server.'
    : !view.own ? 'Only your armies can receive orders.'
      : view.movementDelay?.unavailable ?? (view.movementDelay?.orderSerial === undefined
        ? 'Issue a movement order first.' : undefined);
  return {
    canMove: ready && !inCloseCombat && view.status !== 'retreating' && (!inTransit || anchoredAtSea),
    canAttack: canAct, canSplit: canAct && !delayActive,
    canDelay: !delayDisabledReason,
    delayDisabledReason,
    delayActive,
    canRetreat: ready && view.status === 'engaged' && Boolean(view.legalRetreatExits?.length),
    canStop: canAct && Boolean(view.moveOrder || view.artillery?.targetArmyId || view.queuedOrders?.length || targetingMode),
    canUpgrade: ready && view.upgradeQuote?.canStart === true,
    canSetStance: fresh && view.own,
  };
}

/** Builds HUD views from the fog-filtered session and local selection details. */
export function createSelectionViews(session: RemoteGameSession) {
  const { gameUnit, gameUnitLabel, unitCostItems, buildingLabel, buildingCostItems, orderPercent, orderEtaSeconds } =
    createCatalogPresentation(session);

  function projectSelectedArmy(
    view: NonNullable<ReturnType<RemoteGameSession['army']>>,
    awaitingMoveTarget: boolean,
    targetingMode: TargetingMode,
    showQueueCount = true,
  ): ArmyStackView {
    const now = session.serverNow();
    const wait = view.movementDelay?.wait;
    const isWaiting = wait !== undefined && wait.resumeAtEpochMs > now && view.status !== 'engaged';
    const waitRemainingMs = isWaiting ? wait.resumeAtEpochMs - now : 0;
    const waitDurationMs = isWaiting ? wait.resumeAtEpochMs - wait.scheduledAtEpochMs : 0;
    const comp = view.composition;
    const artillery = view.artillery;
    const artilleryTarget = artillery?.outgoingDamagePerGameHour !== undefined && artillery.targetArmyId
      ? session.army(artillery.targetArmyId)?.composition : undefined;
    const inCloseCombat = view.status === 'engaged' && Boolean(view.battleFronts?.length);
    const combat = view.status === 'moving' && !isWaiting ? 'moving'
      : inCloseCombat ? 'engaged'
      : view.status === 'retreating' ? 'retreating' : 'idle';
    const displayedGroups = comp?.transport?.cargo ?? comp?.groups;
    const groups = displayedGroups?.map((g) => ({
      typeId: g.typeId,
      camouflageLevel: comp?.transport ? 0 : Number(gameUnit(g.typeId).camouflageLevel ?? 0),
      revealLevel: comp?.transport ? 0 : Number(gameUnit(g.typeId).revealLevel ?? 0),
      label: comp?.transport ? `${gameUnitLabel(g.typeId)} cargo` : gameUnitLabel(g.typeId),
      count: 'shipCount' in g ? g.shipCount : g.count,
      health: g.health,
    }));
    const scaledManifestationProfile = (profile: { soft: number; light: number; heavy: number; ship?: number; submarine?: number } | undefined) =>
      profile ? {
        soft: profile.soft * (comp?.unitCount ?? 0),
        light: profile.light * (comp?.unitCount ?? 0),
        heavy: profile.heavy * (comp?.unitCount ?? 0),
        ship: (profile.ship ?? 0) * (comp?.unitCount ?? 0),
        submarine: (profile.submarine ?? 0) * (comp?.unitCount ?? 0),
      } : undefined;
    const baseActivity = [isWaiting ? 'Delayed' : armyActivityLabel(view.status, awaitingMoveTarget, view.own),
      showQueueCount && view.queuedOrders?.length
        ? `${view.queuedOrders.length} ${view.queuedOrders.length === 1 ? 'order' : 'orders'} queued` : null].filter(Boolean).join(' · ');
    const activity = !session.fresh ? 'Reconnecting ? state may be stale'
      : session.pendingForArmy(view.id) ? 'Order pending confirmation'
        : view.queuedOrderError ? `Queue stopped: ${view.queuedOrderError}`
          : comp?.transport ? `${baseActivity} · Transport Level ${comp.transport.level}` : baseActivity;
    const motionElapsedMs = view.motion?.sampledAtEpochMs === undefined
      ? 0 : Math.max(0, session.serverNow() - view.motion.sampledAtEpochMs);
    const motionDurationMs = view.motion?.durationMs ?? 0;
    const battle = inCloseCombat ? summarizeBattleFronts(view.battleFronts) : null;
    const navalElapsedMs = view.navalPhase
      ? Math.max(0, session.serverNow() - view.navalPhase.sampledAtEpochMs) : 0;
    const navalRemainingMs = view.navalPhase
      ? Math.max(0, view.navalPhase.remainingMs - navalElapsedMs) : 0;
    const movementRemainingMs = view.motion
      ? Math.max(0, motionDurationMs - motionElapsedMs) : 0;
    const arrivalElapsedMs = view.arrival
      ? Math.max(0, session.serverNow() - view.arrival.sampledAtEpochMs) : 0;
    const arrivalRemainingMs = view.arrival
      ? Math.max(0, view.arrival.remainingMs - arrivalElapsedMs) : undefined;
    const movementProgress = view.motion && motionDurationMs > 0
      ? Math.min(1, (view.motion.progress ?? 0)
        + motionElapsedMs / (motionDurationMs / Math.max(0.0001, 1 - (view.motion.progress ?? 0))))
      : undefined;
    const combatProgress = battle
      ? Math.max(0, Math.min(1, Math.max(
        battle.friendly.baselineHp > 0 ? 1 - battle.friendly.hp / battle.friendly.baselineHp : 0,
        battle.enemy.baselineHp > 0 ? 1 - battle.enemy.hp / battle.enemy.baselineHp : 0,
      ))) : undefined;
    const activityKind = view.status === 'engaged' ? 'combat'
      : isWaiting ? 'delayed'
      : view.status === 'retreating' ? 'retreating'
      : view.status === 'embarking' ? 'embarking'
      : view.status === 'atSea' ? 'atSea'
      : view.status === 'disembarking' ? 'disembarking'
      : view.status === 'moving' ? 'moving'
      : 'holding';
    const activityRemainingSeconds = isWaiting ? waitRemainingMs / 1_000 : battle?.estimatedRealSeconds
      ?? (arrivalRemainingMs !== undefined ? arrivalRemainingMs / 1_000
        : view.navalPhase ? navalRemainingMs / 1_000
          : view.motion ? movementRemainingMs / 1_000 : undefined);
    const activityProgress = isWaiting ? 1 - waitRemainingMs / waitDurationMs : view.navalPhase
      ? Math.min(1, Math.max(0, 1 - navalRemainingMs / Math.max(1, view.navalPhase.durationMs)))
      : battle ? combatProgress : movementProgress;
    const activityDurationSeconds = isWaiting ? waitDurationMs / 1_000 : view.navalPhase ? view.navalPhase.durationMs / 1_000
      : battle?.estimatedRealSeconds !== null && battle?.estimatedRealSeconds !== undefined
        ? battle.estimatedRealSeconds / Math.max(0.0001, 1 - (combatProgress ?? 0))
        : view.motion && movementRemainingMs > 0
          ? movementRemainingMs / 1_000 / Math.max(0.0001, 1 - (movementProgress ?? 0)) : undefined;
    const nativeFleet = comp?.domain === 'naval' && !comp.transport;
    const anchoredAtSea = view.status === 'atSea' && !view.moveOrder;
    const moveDisabledReason = !session.fresh
      ? 'Waiting for an authoritative update from the game server.'
      : inCloseCombat
        ? 'This formation is currently locked in close combat.'
        : view.status === 'retreating'
          ? 'This formation is withdrawing and cannot receive a new move order.'
          : NAVAL_TRANSIT_STATUSES.has(view.status) && !anchoredAtSea && !nativeFleet
            ? 'This formation is in transit and cannot receive a new move order yet.'
            : 'Movement is unavailable in the current state.';
    return {
      id: view.id,
      country: view.ownerName,
      countryColor: view.ownerColor,
      ownerUsername: session.state.countries[view.ownerCountryId]?.username,
      name: view.name,
      identified: comp !== null,
      unitCount: comp?.unitCount ?? 0,
      strength: comp ? Math.min(1, comp.unitCount / 12) : 0,
      health: comp?.health ?? 0,
      hp: comp?.hp,
      maxHp: comp?.maxHp,
      stance: comp?.stance,
      inSupply: comp?.inSupply,
      selected: true,
      combat,
      moveOrder: view.moveOrder,
      groups,
      speed: comp?.speed === undefined ? undefined : comp.speed * session.speedFor('movement'),
      combatSpeed: session.speedFor('combat'),
      resourceSpeed: session.speedFor('resources'),
      domain: comp?.domain,
      transportLevel: comp?.transport?.level,
      attack: scaledManifestationProfile(comp?.combatProfile?.attack)
        ?? aggregateTroopStat(groups, 'attack', gameUnit),
      defense: scaledManifestationProfile(comp?.combatProfile?.defense)
        ?? aggregateTroopStat(groups, 'defense', gameUnit),
      activity: view.upgrade
        ? `Upgrading · ${formatEta(realSecondsForHours(view.upgrade.remainingHours, session.speedFor('training')))} remaining`
        : activity,
      activityKind,
      upgrading: Boolean(view.upgrade),
      upgradeQuote: view.upgradeQuote,
      activityRemainingSeconds,
      activityDurationSeconds,
      activityProgress,
      activitySampledAtEpochMs: Date.now(),
      arrivalSeconds: arrivalRemainingMs !== undefined ? arrivalRemainingMs / 1_000 : undefined,
      delayedArrivalEpochMs: isWaiting && view.arrival ? view.arrival.sampledAtEpochMs + view.arrival.remainingMs : undefined,
      movementProgress,
      own: view.own,
      awaitingMoveTarget: view.own && awaitingMoveTarget,
      // 'strike' is a nation-level order, not an army targeting mode — the army
      // card never reflects it.
      targetingMode: view.own && targetingMode !== 'strike' ? targetingMode : null,
      ...armyCommandAvailability(view, session.fresh, targetingMode, now),
      moveDisabledReason: view.upgrade ? 'This army is upgrading and cannot move yet.' : moveDisabledReason,
      supply: view.supply,
      legalRetreatExits: view.legalRetreatExits,
      battleFronts: view.battleFronts,
      artillery: artilleryTarget && artillery
        ? { ...artillery, targetHealth: { hp: artilleryTarget.hp, maxHp: artilleryTarget.maxHp } }
        : artillery,
    };
  }

  /** Build the province card from fog-aware GameState + the renderer-supplied
   *  name/terrain for `provinceId` (which must be the selected province). */
  function projectSelectedProvince(
    provinceId: number, name: string, terrain: string,
  ): SelectedProvince {
    const summary = session.describeProvince(provinceId);
    const daily = summary.dailyProduction;
    const resourceSpeed = session.speedFor('resources');
    return {
      id: provinceId,
      name,
      owner: summary.ownerName,
      ownerColor: summary.ownerColor,
      ownerUsername: session.state.countries[summary.ownerId]?.username,
      terrain,
      dailyProduction: daily && {
        ...daily, amount: daily.amount * resourceSpeed, funds: daily.funds * resourceSpeed,
        manpower: daily.manpower * resourceSpeed,
      },
      isOwn: summary.isOwn,
      occupied: summary.occupied,
      coastal: false,
      buildings: summary.isOwn
        ? (session.state.provinceBuildings[provinceId] ?? { barracks: 0, tankPlant: 0, ordnance: 0, missileSite: 0 })
        : null,
      producible: summary.isOwn
        ? session.productionOptions(provinceId).map((option) => {
            const costItems = unitCostItems(option.unitTypeId);
            return {
              id: option.unitTypeId, name: gameUnitLabel(option.unitTypeId),
              costItems, costLabel: costLabelFrom(costItems),
              affordable: option.affordable, available: option.available, reason: option.reason,
            };
          })
        : [],
      // Only the head order is being worked; it carries live progress/eta.
      queue: summary.isOwn
        ? (session.state.productionQueues[provinceId] as Array<WorkOrderView & { id: string; unitTypeId: string }> ?? []).map((o, i) => ({
            orderId: o.id, id: o.unitTypeId, label: gameUnitLabel(o.unitTypeId),
            progress: i === 0 ? orderPercent(o) / 100 : 0,
            etaSeconds: i === 0 && o.workRate !== 0 ? orderEtaSeconds(o, 'training') : 0,
            paused: i === 0 && o.workRate === 0,
          }))
        : [],
      buildable: summary.isOwn
        ? session.buildable(provinceId).map(({ id, available, affordable, reason, targetTier }) => {
            const tier = targetTier ?? 1;
            const costItems = buildingCostItems(id, tier);
            return { id, name: `${buildingLabel(id)}${tier > 1 ? ` Level ${tier}` : ''}`,
              costItems, costLabel: costLabelFrom(costItems), affordable, available, reason, targetTier: tier };
          })
        : [],
      construction: summary.isOwn
        ? (session.state.constructionQueues[provinceId] as Array<WorkOrderView & { id: string; buildingId: BuildingId; targetTier?: number }> ?? []).map((o, i) => ({
            orderId: o.id, id: o.buildingId, label: `${buildingLabel(o.buildingId)}${(o.targetTier ?? 1) > 1 ? ` Level ${o.targetTier}` : ''}`,
            progress: i === 0 ? orderPercent(o) / 100 : 0, etaSeconds: i === 0 ? orderEtaSeconds(o, 'construction') : 0,
          }))
        : [],
      rally: summary.isOwn ? session.rallyPoint(provinceId) : null,
      commandPending: session.pendingForProvince(provinceId),
      canSetRally: summary.isOwn && session.canSetRally(provinceId),
    };
  }

  return { projectSelectedArmy, projectSelectedProvince };
}
