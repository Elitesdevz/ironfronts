const DEBUG_USERNAMES = new Set(['admin', 'pablo']);

/** Account-level entitlement only; the game server also requires its deployment gate. */
export function isDebugEntitledUsername(username: string): boolean {
  return DEBUG_USERNAMES.has(username.trim().toLocaleLowerCase('en-US'));
}
