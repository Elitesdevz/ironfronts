import type { GameState } from '../game-state';
import { GAME_PACE } from '../pacing';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const STRATEGY_SPREAD_MS = 30_000;
const ECONOMY_SPREAD_MS = 10 * MINUTE_MS;
const localHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Amsterdam',
  hour: '2-digit',
  hourCycle: 'h23',
});

export interface AiChecks {
  readonly economy: boolean;
}

export function canAiIssueMovement(epochMs: number): boolean {
  const hour = Number(localHour.format(epochMs));
  return hour >= 8 && hour < 23;
}

/** Give each country a stable offset and a slightly different interval. */
function spread(countryId: number, windowMs: number): number {
  const hash = Math.imul(countryId, 0x9e3779b1) >>> 0;
  return Math.floor(hash / 0x100000000 * windowMs);
}

function strategyDueAt(
  timers: NonNullable<GameState['aiSchedule']>[number], combatSpeed: number, offset: number,
): number {
  if (timers.lastStrategyAtMs === undefined) return timers.strategyAtMs;
  const interval = Math.max(MINUTE_MS, GAME_PACE.clock.aiPlanningHours * HOUR_MS / combatSpeed);
  return Math.max(timers.strategyAtMs, timers.lastStrategyAtMs + interval + offset);
}

export function dueAiChecks(state: GameState, now: number, combatSpeed: number): ReadonlyMap<number, AiChecks> {
  const due = new Map<number, AiChecks>();
  const schedule = state.aiSchedule ??= {};
  for (const country of Object.values(state.countries)) {
    if (country.controller !== 'ai') continue;
    const strategyOffset = spread(country.id, STRATEGY_SPREAD_MS);
    const economyOffset = spread(country.id + 313, ECONOMY_SPREAD_MS);
    const timers = schedule[country.id] ??= {
      strategyAtMs: now + strategyOffset,
      economyAtMs: now + economyOffset,
    };
    if (now < strategyDueAt(timers, combatSpeed, strategyOffset)) continue;
    const economy = now >= timers.economyAtMs;
    timers.lastStrategyAtMs = now;
    if (economy) timers.economyAtMs = now + HOUR_MS + economyOffset;
    due.set(country.id, { economy });
  }
  return due;
}

/** Rephase overdue checks after downtime without clearing their minimum intervals. */
export function staggerOverdueAiChecks(state: GameState, now: number, combatSpeed: number): void {
  for (const [id, timers] of Object.entries(state.aiSchedule ?? {})) {
    const countryId = Number(id);
    const strategyOffset = spread(countryId, STRATEGY_SPREAD_MS);
    if (strategyDueAt(timers, combatSpeed, strategyOffset) <= now) {
      timers.strategyAtMs = now + strategyOffset;
    }
    if (timers.economyAtMs <= now) timers.economyAtMs = now + spread(countryId + 313, ECONOMY_SPREAD_MS);
  }
}
