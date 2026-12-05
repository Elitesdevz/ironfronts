import { timingSafeEqual } from 'node:crypto';
import type { ClientMessage, ServerMessage } from '@ironfronts/protocol';
import type { GameplayConnection, GameplayGatewayOptions } from './gameplay-gateway';

function passwordMatches(supplied: string, expected: string | undefined): boolean {
  if (!expected) return false;
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

interface AuthenticatedTransport {
  send(connection: GameplayConnection, message: ServerMessage): boolean;
  broadcast(message: ServerMessage): void;
  sendDebugState(connection: GameplayConnection): void;
  broadcastDebugState(): void;
}

/** Dispatch already authenticated and validated messages. The gateway owns the socket. */
export function createAuthenticatedDispatch(options: GameplayGatewayOptions, transport: AuthenticatedTransport) {
  const recentCommands = new Map<string, Map<string, ServerMessage>>();
  return function dispatch(
    connection: GameplayConnection,
    socketId: number,
    message: Exclude<ClientMessage, { type: 'authenticate' | 'ping' | 'clientDiagnostic' }>,
  ): void {
    if (message.type === 'devUnlockDebug') {
      if (!connection.debugEntitled) {
        transport.send(connection, {
          type: 'error', code: 'unauthorized_debug',
          message: 'This account is not entitled to debug controls.',
        });
        return;
      }
      if (!passwordMatches(message.password, options.debugPassword)) {
        options.log('warn', 'debug_unlock_failed', { accountId: connection.accountId, countryId: connection.countryId });
        transport.send(connection, { type: 'devDebugAccess', enabled: false, message: 'Incorrect debug password.' });
        return;
      }
      if (!connection.debugEnabled) {
        connection.debugEnabled = true;
        connection.revision = options.revision();
        connection.projection = options.runtime.projection(
          connection.countryId, options.devSimSpeed.get(), true,
        );
        transport.send(connection, {
          type: 'baseline', revision: connection.revision, state: connection.projection,
          catalogs: options.runtime.catalogs, clock: options.clock.snapshot(),
        });
        options.log('info', 'debug_unlocked', { accountId: connection.accountId, countryId: connection.countryId });
      }
      transport.send(connection, { type: 'devDebugAccess', enabled: true, message: 'World Inspector unlocked.' });
      transport.sendDebugState(connection);
      return;
    }
    if (message.type === 'devSetSimSpeed' || message.type === 'devSetClock' || message.type === 'devLinkClockTimezone') {
      if (!connection.debugEnabled) {
        transport.send(connection, {
          type: 'error', code: 'unauthorized_debug',
          message: 'Debug controls are disabled on this deployment.',
        });
        return;
      }
      options.beforeDebugChange();
      if (message.type === 'devSetSimSpeed') {
        if (message.track) options.devSimSpeed.set(message.multiplier, message.track);
        else options.devSimSpeed.set(message.multiplier);
        options.publishNow();
        transport.broadcastDebugState();
        return;
      }
      if (message.type === 'devSetClock') options.clock.setEpoch(message.epochMs);
      else options.clock.linkTimezone(message.timeZone);
      options.publishNow();
      transport.broadcast({ type: 'clockSync', clock: options.clock.snapshot() });
      options.saveGameInBackground();
      transport.broadcastDebugState();
      return;
    }
    if (message.type === 'devSetWeather') {
      options.runtime.setWeatherMode(message.mode);
      options.publishNow();
      options.saveGameInBackground();
      return;
    }
    if (message.type === 'devCheatBuild' || message.type === 'devCheatSpawnUnit'
      || message.type === 'devCheatGiveResource') {
      const result = message.type === 'devCheatBuild'
        ? options.runtime.cheatBuild(message.provinceId, message.buildingId, message.level)
        : message.type === 'devCheatSpawnUnit'
          ? options.runtime.cheatSpawnUnit(message.provinceId, message.countryId, message.unitTypeId)
          : options.runtime.cheatGiveResource(message.countryId, message.resource, message.amount);
      const action = message.type === 'devCheatBuild' ? 'build'
        : message.type === 'devCheatSpawnUnit' ? 'spawn' : 'resource';
      options.log(result.ok ? 'info' : 'warn', 'debug_cheat', {
        action, accountId: connection.accountId, countryId: connection.countryId, result: result.message,
      });
      if (result.ok) {
        options.publishNow();
        options.saveGameInBackground();
      }
      transport.send(connection, { type: 'devCheatResult', action, ...result });
      return;
    }
    if (message.type === 'resync') {
      options.log('warn', 'client_resync_requested', {
        socketId, accountId: connection.accountId, countryId: connection.countryId,
        clientRevision: message.afterRevision ?? null, serverRevision: options.revision(),
        bufferedAmount: connection.socket.bufferedAmount,
      });
      const projection = options.runtime.projection(
        connection.countryId, options.devSimSpeed.get(), connection.debugEnabled,
      );
      connection.projection = projection;
      connection.revision = options.revision();
      transport.send(connection, {
        type: 'baseline', revision: connection.revision, state: projection,
        catalogs: options.runtime.catalogs, clock: options.clock.snapshot(),
      });
      return;
    }

    const accountCommands = recentCommands.get(connection.accountId)
      ?? new Map<string, ServerMessage>();
    recentCommands.set(connection.accountId, accountCommands);
    const existing = accountCommands.get(message.commandId);
    if (existing) {
      transport.send(connection, existing);
      return;
    }
    const commandStarted = performance.now();
    const result = options.runtime.command(connection.countryId, message.command);
    if (result.ok) { options.publishNow(); options.saveGameInBackground(); }
    const acknowledgement: ServerMessage = {
      type: 'commandAck', commandId: message.commandId, ok: result.ok,
      ...(result.ok ? { appliedRevision: connection.revision } : {}),
      ...(result.ok && result.armyId ? { armyId: result.armyId } : {}),
      ...(result.reason ? { reason: result.reason } : {}),
      ...(result.requiredWarCountryIds?.length
        ? { requiredWarCountryIds: result.requiredWarCountryIds } : {}),
    };
    accountCommands.set(message.commandId, acknowledgement);
    if (accountCommands.size > 256) accountCommands.delete(accountCommands.keys().next().value!);
    transport.send(connection, acknowledgement);
    options.log(result.ok ? 'info' : 'warn', 'command_processed', {
      socketId, accountId: connection.accountId, countryId: connection.countryId,
      commandId: message.commandId, commandType: message.command.type, ok: result.ok,
      reason: result.reason ?? null, revision: connection.revision,
      milliseconds: performance.now() - commandStarted,
    });
  };
}
