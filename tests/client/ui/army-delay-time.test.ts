import { describe, expect, it } from 'vitest';
import { MAX_ARMY_WAIT_MS, planArmyArrival } from '../../../src/game/movement/delay-schedule';
import { localArrivalCandidates, localArrivalFields } from '../../../src/ui/army-delay-time';

const minute = 60_000;

describe('Delay dialog schedule preview', () => {
  it('keeps additional delay fixed as the travel estimates change', () => {
    const now = new Date(2026, 11, 5, 23, 50).getTime();
    const wait = { kind: 'offset', waitMs: 30 * minute } as const;
    const first = planArmyArrival(now, [80, 35, 60].map(minutes => minutes * minute), wait);
    expect(first.arrival).toBe(now + 110 * minute);
    expect([80, 35, 60].map(travel => (first.arrival - now) / minute - travel)).toEqual([30, 75, 50]);
    const updated = planArmyArrival(now + 10 * minute, [72, 35, 60].map(minutes => minutes * minute), wait);
    expect(updated.arrival).toBe(now + 112 * minute);
  });

  it('keeps a local clock appointment fixed across midnight while waits change', () => {
    const now = localArrivalCandidates('2026-12-05', '23:50')[0];
    const arrivalEpochMs = localArrivalCandidates('2026-12-06', '00:20')[0];
    expect(localArrivalFields(arrivalEpochMs)).toEqual({ day: '2026-12-06', time: '00:20' });
    expect(arrivalEpochMs - now).toBe(30 * minute);
    const exact = { kind: 'arrival', arrivalEpochMs } as const;
    expect(planArmyArrival(now, [20 * minute], exact)).toMatchObject({ arrival: arrivalEpochMs, error: undefined });
    expect(planArmyArrival(now + 5 * minute, [15 * minute], exact).arrival).toBe(arrivalEpochMs);
    expect(planArmyArrival(now + 12 * minute, [20 * minute], exact).error).toMatch(/earliest/);
    expect(localArrivalCandidates('2026-02-30', '12:00')).toEqual([]);
    expect(localArrivalCandidates('2026-12-06', '24:00')).toEqual([]);
  });

  it('limits the whole wait including the difference between travel times', () => {
    const now = 1_798_000_000_000;
    const travel = [10 * minute, 60 * minute];
    const maxOffset = MAX_ARMY_WAIT_MS - 50 * minute;
    expect(planArmyArrival(now, travel, { kind: 'offset', waitMs: maxOffset })).toMatchObject({ maxOffset, error: undefined });
    expect(planArmyArrival(now, travel, { kind: 'offset', waitMs: maxOffset + minute }).error).toMatch(/24 hours/);
    expect(planArmyArrival(now, [minute, MAX_ARMY_WAIT_MS + 2 * minute], { kind: 'offset', waitMs: 0 }).error)
      .toMatch(/Synchronizing/);
  });
});
