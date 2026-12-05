export const MAX_ARMY_WAIT_MS = 24 * 60 * 60 * 1_000;

export type DelaySchedule =
  | { readonly kind: 'offset'; readonly waitMs: number }
  | { readonly kind: 'arrival'; readonly arrivalEpochMs: number }
  | { readonly kind: 'resume' };

export interface DelayArmyOrder {
  readonly armyId: string;
  readonly orderSerial: number;
}

export function planArmyArrival(
  now: number, travelTimes: readonly number[], schedule: Exclude<DelaySchedule, { kind: 'resume' }>,
) {
  const longest = Math.max(...travelTimes);
  const shortest = Math.min(...travelTimes);
  const earliest = now + longest;
  const maxOffset = MAX_ARMY_WAIT_MS - (longest - shortest);
  const arrival = schedule.kind === 'arrival' ? schedule.arrivalEpochMs : earliest + schedule.waitMs;
  let error: string | undefined;
  if (!travelTimes.length) error = 'No eligible armies.';
  else if (maxOffset < 0) error = 'Synchronizing these armies would require a wait longer than 24 hours.';
  else if (!Number.isSafeInteger(arrival) || arrival < earliest) {
    error = 'Choose an arrival at or after the earliest possible arrival.';
  } else if (arrival - earliest > maxOffset) error = 'This schedule would make an army wait more than 24 hours.';
  return { arrival, earliest, maxOffset, error };
}
