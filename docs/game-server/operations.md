# Configuration and Operations

## Requirements and commands

- Node.js 22 or newer
- Installed npm workspace dependencies
- A complete generated world package at `WORLD_DIRECTORY`
- Write access to the directory containing `GAME_DATA_PATH`

Development:

```sh
npm run build:world
npm run game:dev
```

Type-check the server workspace:

```sh
npm run check --workspace @ironfronts/game-server
```

The root `npm run check` covers every workspace, architecture checks, script linting, and the full automated suite.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `GAME_PORT` | `3002` | Positive TCP port for internal HTTP and gameplay WebSocket traffic. |
| `CLIENT_ORIGIN` | `http://127.0.0.1:5173` | Exact allowed WebSocket `Origin`. No list or wildcard matching is performed. |
| `WORLD_PUBLIC_URL` | `${CLIENT_ORIGIN}/world` | Browser-visible base URL announced in `hello`; trailing slash is removed. The game server does not serve these assets. |
| `WORLD_DIRECTORY` | `public/world` | Local authoritative world package, resolved from the process working directory. |
| `GAME_DATA_PATH` | `${DATA_DIRECTORY}/game.json` | Save path. Overrides `DATA_DIRECTORY`. |
| `DATA_DIRECTORY` | `data` | Default state directory when `GAME_DATA_PATH` is absent. |
| `DIAGNOSTICS_PATH` | unset | Optional JSONL diagnostics path. No diagnostics file or browser telemetry upload when unset. |
| `TICKET_SECRET` | local development value | HMAC secret used to verify gameplay tickets. Required to differ from the fallback in production. Must match the issuer. |
| `INTERNAL_SERVICE_SECRET` | local development value | Bearer secret protecting `/internal/v2/*`. Required to differ from the fallback in production. Must match callers. |
| `IRONFRONTS_DEBUG_CONTROLS_ENABLED` | `false` | Deployment gate for debug controls. Access additionally requires the signed `admin` account entitlement after password authentication. |
| `IRONFRONTS_DEV_SIM_SPEED` | `50` | Starting multiplier for the campaign timeline and all six systems on debug deployments, clamped to 1–10,000×. Standard deployments use 50×. |
| `IRONFRONTS_DEBUG_PASSWORD` | none | Server-side compatibility unlock secret. Use the admin account for automatic QA access. |
| `NODE_ENV` | unset | When equal to `production`, startup rejects either fallback secret. |

Paths are resolved against `process.cwd()`. Start the process from the repository root unless explicit absolute paths are supplied.

Example production-oriented environment:

```dotenv
NODE_ENV=production
GAME_PORT=3002
CLIENT_ORIGIN=https://play.example.com
WORLD_PUBLIC_URL=https://cdn.example.com/world-at-war-2
WORLD_DIRECTORY=/srv/ironfronts/world-at-war-2
GAME_DATA_PATH=/var/lib/ironfronts/game.json
TICKET_SECRET=replace-with-a-long-random-shared-secret
INTERNAL_SERVICE_SECRET=replace-with-a-different-long-random-secret
IRONFRONTS_DEBUG_CONTROLS_ENABLED=false
# IRONFRONTS_ADMIN_PASSWORD=configure-privately-on-the-auth-server
```

## Network exposure

The process binds only to `127.0.0.1`. A same-host auth service or reverse proxy can reach it; remote clients cannot connect directly without a proxy. Route only what is needed:

- `GET /health` may be exposed to infrastructure monitoring if desired.
- `/internal/v2/*` is service-to-service and should remain private even though it has bearer authentication.
- WebSocket upgrades for `/v2/game` may be proxied to players. Preserve the browser `Origin` header and configure `CLIENT_ORIGIN` to its exact expected value.

The world asset URL in `hello` should point to the static host/CDN. Do not proxy the heavy world package through this process.

## Health and logs

`GET /health` does not require credentials and returns:

```json
{
  "ok": true,
  "service": "game-server",
  "gameId": "world-at-war-2",
  "revision": 42
}
```

This proves that the HTTP loop is responding and the runtime was constructed. It is not a deep filesystem or timer-liveness probe.

Application logs are newline-delimited JSON on standard output. Every normal log includes `timestamp`, `level`, `service`, and `event`. Current high-value events are:

- `listening`
- `client_connected`
- `country_claimed`
- `incompatible_save_archived`
- `game_save_failed`
- `shutdown`
- `final_game_save_failed`

Transport validation failures are sent to the relevant socket and are not currently logged server-side.

## Timers and capacity characteristics

| Work | Cadence |
|---|---|
| Authoritative simulation | 100 ms / 10 Hz |
| Projection diff and event publication | 250 ms / 4 Hz |
| Save snapshot | 5 seconds |
| Visual clock synchronization | 1 second |

The process is single-threaded. Simulation, projection construction, JSON serialization, HTTP, and WebSocket callbacks share the Node event loop. Projection work is deduplicated by country per publish pass, but all connected sockets and all visible state still affect cost.

The live campaign runs at 50× by default. Restore applies one simulation hour for each hour of downtime and clears queued presentation events after catch-up. The day and night cycle follows the server's wall clock by default. An inspector clock override persists in the save.

## Graceful shutdown

`SIGINT` and `SIGTERM`:

1. Stop all recurring timers.
2. Close gameplay sockets with code `1001` and reason `Server shutting down`.
3. Queue and flush a final snapshot.
4. Close the HTTP server and exit `0`.

If the final save fails, the process logs `final_game_save_failed`, closes the server, and exits `1`. A five-second hard timeout also exits `1`. Because save writes are serialized, shutdown waits behind any already queued save.

## Backup and restore

The live save is a self-contained JSON snapshot. For an operator backup, copy it while the server is stopped, or copy a known-complete file while running; atomic rename means readers observe the previous or next complete snapshot, not a partial write.

To restore, stop the process, preserve the current save and adjacent backups, deploy the matching complete world package, put the compatible snapshot at `GAME_DATA_PATH`, and restart. Review the [persistence contract](#state-format-and-compatibility) below. A mismatch is moved aside and a fresh game starts.

## Security notes

- Use independent high-entropy values for the two secrets.
- Keep the internal API on a trusted network boundary.
- Terminate TLS at the reverse proxy and expose the gameplay endpoint as `wss://` in production.
- Keep the save directory private; snapshots contain all countries' authoritative state and permanent account-to-country assignments.
- Ticket nonces are process-local and single-use. A restart clears the replay cache, while ticket expiry still applies.
- The gameplay server enforces a 32 KiB WebSocket message limit and a 32 KiB internal HTTP request-body limit.

`IRONFRONTS_ADMIN_PASSWORD` provisions the reserved `admin` account in the auth service. Password changes preserve its ID/campaign seats and revoke old sessions. Public registration cannot claim that name.


## State format and compatibility

`GAME_DATA_PATH` stores an atomically replaced JSON envelope with format version 2 and runtime version 2. The contained `GameState` is version 4. It includes the authoritative epoch, elapsed game hours, fractional fixed-step remainder, simulation tick, gameplay records, permanent account seats, and ID counters. Sockets, transport revisions, command deduplication, and presentation event backlogs are process-local.

The server serializes writes, writes a same-directory temporary file with restrictive permissions, then renames it over the destination. It snapshots after creation, country claims, accepted commands, every five seconds, and graceful shutdown. A crash can lose work since the last completed snapshot.

The current state schema requires `GameState` version 4. Additive fields supported within that version receive deterministic defaults, and selected legacy fields are normalized during parsing. Older state schemas are rejected during load. Valid envelopes with incompatible format, runtime, game, or world versions are archived before fresh state is created; malformed JSON or nested state fails startup. Restore validates world and graph cross-references.

Compatibility requires the current game ID, game version, envelope/runtime versions, and world identity. The current world identity is SHA-256 over a sorted map of SHA-256 hashes for `world.json`, province details, owners, province IDs, surface, height, and movement connections. The loader checks that the manifest refers to those identified canonical files. The browser receives the same map, verifies its aggregate identity, and verifies each gameplay artifact when downloaded.

The legacy raw-manifest hash is accepted only for a compatible `world-at-war@2` save. Other incompatible saves are moved to the adjacent timestamped backup path before a fresh game is created. Restore rebuilds immutable world lookups and graph caches, recomputes income, and validates seat uniqueness.

For manual recovery, stop the process, preserve the save and adjacent backups, deploy the matching complete world package, put the compatible snapshot at `GAME_DATA_PATH`, restart, and inspect structured startup logs and `/health`. Never edit a live save while queued snapshots can overwrite it.
