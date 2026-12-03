import type { GameNotification, UiStore } from '../ui/ui-state';
import { autoDismissDelay, isSticky } from '../ui/notification-lifecycle';

export function createNotifications(uiStore: UiStore) {
  /** id -> auto-dismiss timer handle. Cleared on manual dismiss and on teardown. */
  const notificationTimers = new Map<string, number>();

  function clearNotificationTimer(id: string): void {
    const timer = notificationTimers.get(id);
    if (timer !== undefined) { window.clearTimeout(timer); notificationTimers.delete(id); }
  }

  /** Remove one notification by id (not by title) and clear its timer. */
  function removeNotification(id: string): void {
    clearNotificationTimer(id);
    const next = uiStore.get().notifications.filter((entry) => entry.id !== id);
    if (next.length !== uiStore.get().notifications.length) uiStore.patch({ notifications: next });
  }

  function clearAllNotificationTimers(): void {
    for (const timer of notificationTimers.values()) window.clearTimeout(timer);
    notificationTimers.clear();
  }

  function pushNotification(
    kind: GameNotification['kind'], title: string, body?: string,
    options: { sticky?: boolean; focus?: { x: number; z: number } } = {},
  ): void {
    const sticky = isSticky(kind, options.sticky);
    const previous = uiStore.get().notifications;
    const delay = autoDismissDelay(kind, options.sticky);

    // Fold a burst of identical events (same kind + title, e.g. "Province captured"
    // through an offensive) into the existing toast with a running "×N" tally
    // rather than letting near-duplicate cards crowd the stack. Never merge a
    // toast that carries a focus point (a located battle you can click to fly to)
    // or a sticky one — each of those points somewhere specific.
    const twin = options.focus
      ? undefined
      : previous.find((entry) => entry.kind === kind && entry.title === title
          && !entry.sticky && !entry.focus);
    if (twin) {
      const merged = { ...twin, body, at: Date.now(), count: (twin.count ?? 1) + 1 };
      uiStore.patch({ notifications: previous.map((entry) => (entry.id === twin.id ? merged : entry)) });
      if (delay !== null) {
        clearNotificationTimer(twin.id);
        notificationTimers.set(twin.id, window.setTimeout(() => removeNotification(twin.id), delay));
      }
      return;
    }

    const id = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const notifications = [...previous, { id, kind, title, body, at: Date.now(), sticky, focus: options.focus }].slice(-4);
    // Anything the last-4 cap just dropped no longer needs its auto-dismiss timer.
    const kept = new Set(notifications.map((entry) => entry.id));
    for (const entry of previous) if (!kept.has(entry.id)) clearNotificationTimer(entry.id);
    uiStore.patch({ notifications });
    if (delay !== null) {
      notificationTimers.set(id, window.setTimeout(() => removeNotification(id), delay));
    }
  }

  return { pushNotification, removeNotification, clearAllNotificationTimers };
}

export type Notify = ReturnType<typeof createNotifications>['pushNotification'];
