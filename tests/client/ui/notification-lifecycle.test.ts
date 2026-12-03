import { createNotifications } from '../../../src/app/notifications';
import { createInitialState, createUiStore } from '../../../src/ui/ui-state';
import { describe, expect, it, vi } from 'vitest';
import {
  NOTIFICATION_TTL_MS, isSticky, autoDismissDelay,
} from '../../../src/ui/notification-lifecycle';

/**
 * Playtest #17: normal toasts used to sit on screen forever (and the demo
 * fixtures were patched in raw with no timer at all). Each kind now has a
 * deliberate lifetime; action-required kinds stay until dismissed.
 */
describe('notification lifecycle', () => {
  it('auto-dismisses every default kind on a sensible ramp', () => {
    expect(autoDismissDelay('information')).toBe(5_000);
    expect(autoDismissDelay('completed')).toBe(6_000);
    expect(autoDismissDelay('diplomacy')).toBe(6_000);
    expect(autoDismissDelay('warning')).toBe(8_000);
    // combat war-news sits longest but still clears itself — it is news, not a prompt
    expect(autoDismissDelay('combat')).toBe(11_000);
    expect(isSticky('combat')).toBe(false);
    // info < success <= warning < combat
    expect(NOTIFICATION_TTL_MS.information!).toBeLessThan(NOTIFICATION_TTL_MS.completed!);
    expect(NOTIFICATION_TTL_MS.completed!).toBeLessThanOrEqual(NOTIFICATION_TTL_MS.warning!);
    expect(NOTIFICATION_TTL_MS.warning!).toBeLessThan(NOTIFICATION_TTL_MS.combat!);
  });

  it('makes a toast sticky only on an explicit override', () => {
    expect(isSticky('information', true)).toBe(true);
    expect(autoDismissDelay('information', true)).toBeNull();
    expect(isSticky('combat', true)).toBe(true);
    expect(autoDismissDelay('combat', true)).toBeNull();
    // and the override can force a normally-transient kind transient too
    expect(autoDismissDelay('combat', false)).toBe(11_000);
  });

  it('dismisses by id and cancels outstanding timers on teardown', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    try {
      const store = createUiStore(createInitialState());
      const notifications = createNotifications(store);
      notifications.pushNotification('information', 'Order received');
      notifications.pushNotification('information', 'Another order');
      const [first, second] = store.get().notifications;
      notifications.removeNotification(first.id);
      expect(store.get().notifications).toEqual([second]);
      notifications.clearAllNotificationTimers();
      vi.runAllTimers();
      expect(store.get().notifications).toEqual([second]);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
