# Server runtime

`server/src/server.ts` composes the pieces below, and `server/src/cli.ts` starts it. Only the `StateAdapter` namespace and the `MessageTransport` differ between a running server and its tests.

## AgentRuntime

`AgentRuntime` (`server/src/agentRuntime.ts`) is the shared lifecycle core.

```typescript
export class AgentRuntime {
  constructor(store: AgentStateStore, modules: ModuleSet);
  connections: MultiplexerConnections | undefined; // with a multiplexer module, or an agent module that reads over SSH
  startModules(); // agent modules, their hooks preference, persisted agents, then the connections
  setHooksEnabled(moduleId, enabled);
  handleHookEvent(providerId, payload); // → that module's receiveHook
  closeAgent(id); // every module reporting the agent dismisses it, then the agent goes
  removeAgent(id);
  dispose(); // stops modules, drops agents, keeps the persisted list for the next start
}
```

It knows no CLI: no transcript, hook or team logic lives here. `AgentEventHandler` (`server/src/agentEventHandler.ts`) applies each module's `AgentEvent` to CLI-neutral `AgentState` and broadcasts what the office shows. A session's restore goes through its module: `startModules` reads the persisted agents before starting any module, reserves their ids, then hands each to its module's `restoreSession`, leads first.

## AgentStateStore

An EventEmitter-backed container in `server/src/agentStateStore.ts` with typed mutations and typed events (`agentAdded`, `agentRemoved`, `agentUpdated`, `broadcast`). The broadcast layer subscribes once at boot and translates `StoreEvents` into `ServerMessage` over the active transport. **No module under `server/` calls a transport method directly.**

## SessionRouter and DismissalTracker

Two classes that replaced ad-hoc module state.

- `SessionRouter` owns the `session_id → agent_id` mapping, pre-registration event buffering, and pending sessions. It is generic over the routed event and the pending record: the runtime routes module sessions with one, and the Claude module routes its hooks with another (`ClaudePendingSession` carries `transcriptPath`).
- `DismissalTracker` (Claude-internal, `providers/claude/dismissalTracker.ts`) unifies transcript dismissal (closed by the user, replaced by `/clear`, seeded mtimes, pending clears) into one class with typed reasons.

## HTTP and WebSocket server

Fastify v5 with `@fastify/cors`, `@fastify/websocket` and `@fastify/static` (`server/src/httpServer.ts`):

| Method | Path                     | Purpose                                                                              |
| ------ | ------------------------ | ------------------------------------------------------------------------------------ |
| POST   | `/api/hooks/:providerId` | Bearer-authenticated hook event ingress                                              |
| GET    | `/api/health`            | Liveness: `{ ok, version, port, pid }`                                               |
| GET    | `/ws`                    | Bidirectional protocol channel                                                       |
| GET    | `/godot/*`               | Godot client web export, when built                                                  |
| GET    | `/pixi/*`                | Webview SPA (the Pixi client)                                                        |
| GET    | `/*`                     | The root client: the webview SPA, or the Godot export under `TERRARIUM_CLIENT=godot` |

`/godot/` exists only when `dist/godot/` was there when the server started (`npm run godot:export`, then restart the server: `npm run dev`'s `node --watch` does not watch `dist/`). A later re-export is served at once, because the files are read per request. It serves the export's `.br` or `.gz` sibling by `Accept-Encoding`, answers a missing file with 404 rather than the SPA, and redirects `/godot` to `/godot/`. Without an export the SPA fallback answers there as it always did. Details: [godot-client.md](godot-client.md).

`TERRARIUM_CLIENT` is the one switch for the root route, read at startup: unset or `pixi` serves the SPA there exactly as before, `godot` serves the Godot export there, with `/assets/` still served from the SPA build, and refuses to start when there is no export. `/pixi/` and `/godot/` stay up whatever it says, so rolling back is a restart without it. Details: [godot-client.md](godot-client.md#cutover).

`/ws` accepts same-origin connections and grants privileged messages only to a socket that presents the server token. The gate and why it is built that way are in [consent.md](consent.md#who-may-answer-the-ws-gate).

Server discovery is written to `~/.terrarium/server.json` as `{ port, pid, authToken }`. A second server detects an existing `server.json` and reuses or replaces it based on PID liveness. Every Docker container's server is PID 1, so `TerrariumServer` prunes an own-PID registry entry older than the process instead of reusing it.

## Client message dispatch

`handleClientMessage` in `server/src/clientMessageHandler.ts` is the single dispatch point for `ClientMessage`. Each variant calls into `AgentRuntime`, `AgentStateStore`, `layoutPersistence.ts` or `FileStateAdapter`, or delegates to host callbacks (`onSetHooksEnabled` in `cli.ts`, the install and uninstall side effects the consent executor runs).

The connection messages go to `runtime.connections` and, like `hooksConsentResponse`, are accepted only from a privileged (tokened) socket, because they open SSH sessions to other machines. `connectionsLoaded` is sent on the handshake and on every change, to privileged sockets only, because it names SSH targets. `floorsLoaded` goes to every socket: it names machines by their connection labels, never by target. A floor id, also on `agentCreated` and `existingAgents`, is `local` or an HMAC of the host keyed with a secret drawn at startup (`machineIdOf`), so it groups connections by host without naming it. Nothing stores a floor id, so a new key per process costs nothing. `AgentRuntime` recomputes the floor list (`listFloors`) on every connection change and broadcasts it only when it changed, after the removed connection's agents are gone.

`addConnection`, `editConnection` and `checkConnection` go through `answerConnectionRequest`: `parseConnectionDraft` validates the fields and the write-only `password`, then `MultiplexerConnections.add` or `.edit` checks the connection before saving it (a herdr probe, the reading agent module's `remote.probe` for a provider it reads over SSH such as `hermesDesktop`, or `checkSshLogin` for a provider no running module watches) and the handler answers `connectionSaveResult` on the asking socket. `checkConnection` is the form's **Test login**: `MultiplexerConnections.checkDraft` runs the same check and saves nothing, logging in with the stored password of the connection the draft edits (its `id`) when the draft brings none, and the handler answers `connectionCheckResult`. An edit that changes neither the destination, the login nor the password (a new label or default) is saved without a check and relabels the running feed. `updateConnection` only turns a connection on or off. Every `ssh` the server runs comes from `sshInvocation` (`server/src/sshLogin.ts`), which adds the password options and the askpass environment for a password login, and the host key options. For those it first asks `ssh -G` what the user's ssh_config says for the target. A host whose block sets `StrictHostKeyChecking` to anything but `ask` keeps it, with its own known_hosts files, and gets no host key option. Any other host gets `StrictHostKeyChecking=accept-new` and, unless ssh_config moved `UserKnownHostsFile`, `UserKnownHostsFile` naming `~/.terrarium/known_hosts` before OpenSSH's defaults: a new key is accepted on first connection and remembered on the data volume, a changed key fails with `Host key verification failed.`, and `ssh` never asks. Out of batch mode it would put that question to askpass, which answers every prompt with the password, so a password login also takes `UpdateHostKeys=no`. A failed login reports the last line `ssh` wrote to stderr (`describeSshFailure`), or its exit code, never the command line.

On `webviewReady` the handler sends assets, then `layoutLoaded`, then agent state. Agent state comes AFTER `layoutLoaded`, because the characters it targets only exist once the layout flush creates them. A client whose `webviewReady` says `includeAssets: false` gets no asset message at all: the Godot client draws from the office manifest's sheets, and the 6.4 MB of sprites would otherwise come before its agents. The asset order is in [assets.md](assets.md#load-order).

## AgentState

`server/src/types.ts` holds per-agent runtime data, CLI-neutral: `providerId` (always set), session id and `sessionRef`, tool state Maps and Sets (`backgroundToolIds`, `teammateSpawnToolIds` for the replay), waiting and permission flags, `folderName`/`task`, context usage (`contextTokens`, `maxContextTokens`), `team` (an `AgentTeam`: what the module last reported, with the lead resolved to its agent id), and palette. A module's own bookkeeping never lands here: Claude's transcript cursor, `hookDelivered`, hook correlation and team discovery live in its private `ClaudeAgentState` (`providers/claude/claudeAgentStore.ts`).

## Persistence

```
~/.terrarium/
  config.json              standalone, hooksConsent, hooksEnabled (both per provider), modules, connections
  connection-secrets.json  { <connection id>: password } for password logins, mode 0600, never sent to a client
  ssh-askpass              Prints TERRARIUM_SSH_PASSWORD for a password login's `ssh` (mode 0700, holds no secret)
  known_hosts              Host keys remembered for SSH hosts whose ssh_config sets no StrictHostKeyChecking (accept-new)
  herdr/<connection>.sock  Local end of each SSH connection's forwarded herdr socket (directory 0700)
  standalone-state.json    { agents, seats }
  layout.json              OfficeLayout, read-only, optional
  server.json              { port, pid, authToken }
  hooks/claude-hook.js     Bundled hook script (CJS, shebang)
```

`FileStateAdapter` backs persistence. Its settings are `lastSeenVersion`, `hooksInfoShown` and `areaMappings`. The hooks preference is per provider and machine-global, at the config top level. `connections` absent means the default `local` connection. A stored connection from before connections had a provider, a login method and a default reads as a herdr connection logging in through OpenSSH, not the default. Its password, if any, is in `connection-secrets.json`, written before `config.json` so a saved connection never needs a password it lacks. `list()` reports only `hasPassword`.

A leftover config key or state file from an older install (including the removed `watchAllSessions`, `soundEnabled`, `alwaysShowLabels`, `showAreas` and `externalAssetDirectories`) is ignored, never an error.

`migrateLegacyStateDir` (`server/src/stateDirMigration.ts`) runs first in the CLI. When `~/.pixel-agents/` exists and `~/.terrarium/` does not, it renames the old directory, so an install from before the rename keeps its settings, consent and seats. An existing `~/.terrarium/` is authoritative and is never merged with the old directory.

There is no settings panel. Every session on the machine is watched, the waiting chime always plays, and agent labels show on hover or selection (every label renders under the e2e harness, so specs can read overlay text).

`layout.json` is read-only: the server reads it on every `webviewReady` and serves the bundled default only when the file is missing. Nothing writes it.
