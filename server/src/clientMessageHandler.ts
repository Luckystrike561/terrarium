import { CHAR_COUNT } from '../../core/src/assets/constants.js';
import type { HookInstaller } from '../../core/src/provider.js';
import { resendAgentActivity } from './agentActivityResend.js';
import type { AgentRuntime } from './agentRuntime.js';
import type { AgentStateStore } from './agentStateStore.js';
import type { LoadedAssets, LoadedCharacterSprites, LoadedPetSprites } from './assetLoader.js';
import {
  getHooksConsent,
  getHooksEnabled,
  readConfig,
  setHooksEnabled,
  writeConfig,
} from './configPersistence.js';
import { type ConnectionDraft, parseConnectionDraft } from './connectionSettings.js';
import { HUE_SHIFT_MAX_DEG } from './constants.js';
import { listFloors } from './floors.js';
import { readLayoutFromFile } from './layoutPersistence.js';
import type { MultiplexerConnections } from './multiplexerConnections.js';
import type { ConsentEffects } from './providers/consentExecutor.js';
import { applyConsentChoice } from './providers/consentExecutor.js';
import { hooksConsentRequest } from './providers/consentGate.js';
import type { HookModule, ModuleSet } from './providers/index.js';
import {
  anyHooksEnabled,
  findHookModule,
  HEURISTIC_TIMER_SUBJECT_ID,
  hookModules,
  loadEnabledModules,
  providerCapabilitiesMessage,
} from './providers/index.js';

/** The modules this connection's process runs: the runtime's, or the configured set when no runtime is wired. */
function modulesOf(ctx: ClientMessageContext): ModuleSet {
  return ctx.runtime?.modules ?? loadEnabledModules();
}

type WsSend = (message: Record<string, unknown>) => void;

/** Async hook toggle side effect (install/uninstall + script copy) for one (module, subject) pair. Provided by
 *  cli.ts. */
export type SetHooksEnabledSideEffect = (
  providerId: string,
  subjectId: string,
  enabled: boolean,
) => Promise<void> | void;

/** Cached assets loaded at server startup. Sent to each WebSocket client on webviewReady. */
export interface AssetCache {
  characters: LoadedCharacterSprites | null;
  pets: LoadedPetSprites | null;
  floorTiles: string[][][] | null;
  wallTiles: string[][][][] | null;
  carpetTiles: string[][][][] | null;
  furniture: LoadedAssets | null;
  defaultLayout: Record<string, unknown> | null;
}

export interface ClientMessageContext {
  store: AgentStateStore;
  runtime?: AgentRuntime;
  cache: AssetCache | null;
  /** Install/uninstall hooks side effect. Needs server url+token known only to cli.ts. */
  onSetHooksEnabled?: SetHooksEnabledSideEffect;
  /**
   * Whether this client may send messages that reach OUTSIDE `~/.terrarium/`:
   * `hooksConsentResponse`, which grants machine-wide consent to modify
   * `~/.claude/settings.json`, and the connection messages, which open SSH
   * sessions to other machines. Decided per-connection by the transport
   * (httpServer's standaloneTokenValid); defaults to false so a caller that
   * forgets to pass it gets the safe answer.
   */
  privileged?: boolean;
}

// ── Setting key constants ──
const KEY_LAST_SEEN_VERSION = 'terrarium.lastSeenVersion';
const KEY_HOOKS_INFO_SHOWN = 'terrarium.hooksInfoShown';

/**
 * Handle incoming ClientMessage from a WebSocket client.
 *
 * In standalone mode, the server is the authority for all state: assets,
 * layout, settings, agents. Assets are loaded once at startup and cached
 * in memory. Each connecting client receives the full state on webviewReady.
 */
export function handleClientMessage(
  msg: Record<string, unknown>,
  send: WsSend,
  ctx: ClientMessageContext,
): void {
  const { store, runtime, cache } = ctx;
  const adapter = store.getAdapter();

  switch (msg.type) {
    case 'webviewReady':
      handleWebviewReady(msg, send, ctx);
      break;

    case 'closeAgent': {
      // closeAgent stops every module reporting the agent (so its own discovery does not re-adopt it at once), then
      // removes it: the agentRemoved store event becomes the agentClosed broadcast.
      const id = msg.id as number;
      if (store.has(id)) runtime?.closeAgent(id);
      break;
    }

    case 'saveAgentSeats':
      if (msg.seats) {
        const seats = msg.seats as Record<
          string,
          { palette?: number; hueShift?: number; seatId?: string }
        >;
        // Sync palette/hueShift back to AgentState so existingAgents stays
        // consistent across reconnects. Validate ranges to keep a remote
        // client (or a hand-edited payload) from corrupting the stored
        // values with out-of-range inputs that would render as a glitch.
        // Palette ceiling is dynamic: external asset directories can add
        // char_N.png beyond the bundled sheets, so read the count from the
        // asset cache instead of hardcoding CHAR_COUNT.
        const paletteCount = cache?.characters?.characters.length ?? CHAR_COUNT;
        for (const [idStr, meta] of Object.entries(seats)) {
          const id = Number(idStr);
          const agent = store.get(id);
          if (agent) {
            if (
              meta.palette !== undefined &&
              Number.isInteger(meta.palette) &&
              meta.palette >= 0 &&
              meta.palette < paletteCount
            ) {
              agent.palette = meta.palette;
            }
            if (
              meta.hueShift !== undefined &&
              Number.isInteger(meta.hueShift) &&
              meta.hueShift >= 0 &&
              meta.hueShift <= HUE_SHIFT_MAX_DEG
            ) {
              agent.hueShift = meta.hueShift;
            }
          }
        }
        adapter?.saveSeats(seats);
      }
      break;

    case 'setLastSeenVersion':
      adapter?.setSetting(KEY_LAST_SEEN_VERSION, msg.version as string);
      break;

    case 'hooksConsentResponse': {
      // Privilege: the request is only ever sent to tokened connections, so a
      // response from an untokened one is a crafted message — ignored.
      if (!ctx.privileged) {
        console.warn(
          '[Terrarium] Ignoring hooksConsentResponse from an untokened client — installing hooks needs approval from this machine (open the tokened URL the CLI printed).',
        );
        break;
      }
      // Fail-closed on the module and subject exactly like on the choice: an
      // id naming no enabled module, or no subject of it, writes nothing.
      const module = findHookModule(modulesOf(ctx), msg.providerId);
      const subject = module?.hooks.find((s) => s.id === msg.subjectId);
      if (!module || !subject) break;
      void applyConsentChoice(
        module.id,
        subject.id,
        msg.choice,
        standaloneConsentEffects(ctx, send, module, subject),
      );
      break;
    }

    case 'setHooksInfoShown':
      adapter?.setSetting(KEY_HOOKS_INFO_SHOWN, true);
      break;

    case 'saveAreaMappings': {
      const rawMappings = msg.mappings;
      if (!rawMappings || typeof rawMappings !== 'object') {
        break;
      }
      const cfg = readConfig();
      cfg.standalone.areaMappings = rawMappings as Record<string, string[]>;
      writeConfig(cfg);
      break;
    }

    case 'addConnection':
      answerConnectionRequest(msg, send, ctx, 'connectionSaveResult', (connections, draft) =>
        connections.add(draft),
      );
      break;

    case 'editConnection':
      answerConnectionRequest(msg, send, ctx, 'connectionSaveResult', (connections, draft) =>
        connections.edit(String(msg.id), draft),
      );
      break;

    case 'checkConnection':
      answerConnectionRequest(msg, send, ctx, 'connectionCheckResult', (connections, draft) =>
        connections.checkDraft(draft, typeof msg.id === 'string' ? msg.id : undefined),
      );
      break;

    case 'updateConnection': {
      const connections = changeableConnections(ctx);
      const error =
        typeof connections === 'string'
          ? connections
          : connections.update(String(msg.id), msg.enabled);
      if (error) console.warn(`[Terrarium] updateConnection ignored: ${error}`);
      break;
    }

    case 'removeConnection': {
      const connections = changeableConnections(ctx);
      const error =
        typeof connections === 'string' ? connections : connections.remove(String(msg.id));
      if (error) console.warn(`[Terrarium] removeConnection ignored: ${error}`);
      break;
    }

    default:
      break;
  }
}

/**
 * The connection list this client may change or check, or why it may not. Adding, editing, checking or removing a
 * connection makes this server open or close SSH sessions to other machines, so it takes the server token, like a
 * hooks install.
 */
function changeableConnections(ctx: ClientMessageContext): MultiplexerConnections | string {
  if (!ctx.privileged) {
    return 'Changing connections needs the tokened URL the server printed at startup';
  }
  return (
    ctx.runtime?.connections ??
    'No module on this server watches connections (start it with --provider herdr, or hermes)'
  );
}

/** Validate an addConnection, editConnection or checkConnection, run it, and answer the client that asked. */
function answerConnectionRequest(
  msg: Record<string, unknown>,
  send: WsSend,
  ctx: ClientMessageContext,
  resultType: 'connectionSaveResult' | 'connectionCheckResult',
  run: (connections: MultiplexerConnections, draft: ConnectionDraft) => Promise<string | undefined>,
): void {
  const requestId = typeof msg.requestId === 'string' ? msg.requestId : '';
  const answer = (error: string | undefined): void => send({ type: resultType, requestId, error });
  const connections = changeableConnections(ctx);
  if (typeof connections === 'string') return answer(connections);
  const draft = parseConnectionDraft(msg);
  if ('error' in draft) return answer(draft.error);
  void run(connections, draft).then(answer);
}

/**
 * Run the install/uninstall side effect, then persist the subject's preference — only after it settled and only when
 * the on-disk result agrees. Writing it first strands the user when an uninstall fails: the write keeps firing while
 * the persisted off-preference makes the next startup skip the gate entirely. Shared by the consent dialog's Install
 * and the hooksConsentResponse flow (both are grants). Never rejects — it is fire-and-forget and bound by the
 * ConsentEffects contract, so a failure surfaces on the console here or nowhere.
 */
async function applyHooksPreference(
  ctx: ClientMessageContext,
  send: WsSend,
  module: HookModule,
  subject: HookInstaller,
  enabled: boolean,
): Promise<void> {
  try {
    await ctx.onSetHooksEnabled?.(module.id, subject.id, enabled);
    const installed = await subject.areHooksInstalled();
    if (installed === enabled) {
      setHooksEnabled(module.id, subject.id, enabled);
      // The heuristic-timer gate is module-scoped and reads only the hooks-entries subject's preference — the
      // status line has no bearing on detection, only on whether quota jars render.
      if (subject.id === HEURISTIC_TIMER_SUBJECT_ID)
        ctx.runtime?.setHooksEnabled(module.id, enabled);
    }
    // Always report the ACTUAL install state — the toggle expresses intent,
    // not outcome (the installer refuses to touch an unparseable file).
    send({ type: 'hooksStatus', providerId: module.id, subjectId: subject.id, installed });
  } catch (err) {
    console.error('[Terrarium] Applying the hooks preference failed:', err);
  }
}

/**
 * This surface's half of carrying out a consent answer for one (module, subject) pair. The choice→action rule and
 * the write order live in the shared consent modules; only these effects are standalone-specific (console, socket),
 * each bound to the one subject being answered.
 */
function standaloneConsentEffects(
  ctx: ClientMessageContext,
  send: WsSend,
  module: HookModule,
  subject: HookInstaller,
): ConsentEffects {
  return {
    setHooksEnabled: (enabled) => applyHooksPreference(ctx, send, module, subject, enabled),
    uninstallHooks: async () => {
      // The same side effect the toggle runs, minus the preference write. The
      // catch keeps the never-reject contract true by construction — the host
      // callback's own contract is unstated.
      try {
        await ctx.onSetHooksEnabled?.(module.id, subject.id, false);
      } catch (err) {
        console.error('[Terrarium] Hook uninstall failed:', err);
      }
    },
    areHooksInstalled: () => subject.areHooksInstalled(),
    // Durable writes are the executor's own atomic recordHooksDecline. This only
    // mirrors the live runtime ref, which follows the hooks-entries subject's preference alone.
    syncHooksPreferenceOff: () => {
      if (subject.id === HEURISTIC_TIMER_SUBJECT_ID) ctx.runtime?.setHooksEnabled(module.id, false);
    },
    reportHooksStatus: async () => {
      try {
        send({
          type: 'hooksStatus',
          providerId: module.id,
          subjectId: subject.id,
          installed: await subject.areHooksInstalled(),
        });
      } catch {
        // Never let a status broadcast mask the error already surfaced.
      }
    },
  };
}

function handleWebviewReady(
  msg: Record<string, unknown>,
  send: WsSend,
  ctx: ClientMessageContext,
): void {
  const { store, runtime, cache } = ctx;
  const adapter = store.getAdapter();
  const modules = modulesOf(ctx);

  // 1. Provider capabilities (must arrive before any agent messages)
  send({ ...providerCapabilitiesMessage(modules) });

  // 2. Assets (from server cache, loaded at startup via pngjs), unless the client draws from the office manifest's sheets
  if (cache && msg.includeAssets !== false) {
    if (cache.characters) {
      send({
        type: 'characterSpritesLoaded',
        characters: cache.characters.characters,
        cto: cache.characters.cto,
      });
    }
    if (cache.pets) {
      send({
        type: 'petSpritesLoaded',
        pets: cache.pets.pets,
        petNames: cache.pets.manifests.map((m) => m.name),
      });
    }
    if (cache.floorTiles) {
      send({ type: 'floorTilesLoaded', sprites: cache.floorTiles });
    }
    if (cache.wallTiles) {
      send({ type: 'wallTilesLoaded', sets: cache.wallTiles });
    }
    if (cache.carpetTiles) {
      send({ type: 'carpetTilesLoaded', sets: cache.carpetTiles });
    }
    if (cache.furniture) {
      send({
        type: 'furnitureAssetsLoaded',
        catalog: cache.furniture.catalog,
        sprites: Object.fromEntries(cache.furniture.sprites),
      });
    }
  }

  // 3. Layout is sent AFTER existingAgents — see step 6 below. The webview
  // buffers agents from existingAgents and only materializes them on the next
  // layoutLoaded (useExtensionMessages.ts: "Buffer agents — they'll be added
  // in layoutLoaded"), so layout-first would leave a client that connects
  // after agent creation with no characters.

  // 4. Settings (from adapter, with sensible defaults when adapter is absent)
  const cfg = readConfig();
  const hooksEnabled = anyHooksEnabled(modules);
  send({
    type: 'settingsLoaded',
    lastSeenVersion: adapter?.getSetting(KEY_LAST_SEEN_VERSION, '') ?? '',
    extensionVersion: process.env.TERRARIUM_VERSION ?? '',
    hooksEnabled,
    hooksInfoShown: adapter?.getSetting(KEY_HOOKS_INFO_SHOWN, false) ?? false,
  });

  // 4a. Actual install state, distinct from the hooksEnabled preference —
  // hooksEnabled defaults true while first-run consent is still pending. The
  // subject checks are async, so these land as follow-ups right after the
  // synchronous handshake; the webview's default (not installed) is the safe
  // assumption until each arrives. One status + at most one ask PER (provider, subject) pair.
  for (const module of hookModules(modules)) {
    for (const subject of module.hooks) {
      // One subject's unreadable settings file must degrade to
      // installed=false (matching the executor's fail-closed read: no choice
      // ever uninstalls on a guess) rather than surface as an unhandled
      // rejection that can take the process down — and must never block the
      // other subjects' statuses.
      void subject
        .areHooksInstalled()
        .catch((err: unknown) => {
          console.error(
            `[Terrarium] hooks status check failed for ${module.id}.${subject.id}:`,
            err,
          );
          return false;
        })
        .then((installed) => {
          send({ type: 'hooksStatus', providerId: module.id, subjectId: subject.id, installed });
          // 4a-bis. First-run consent, asked in the app: this connect is the moment the user can be asked, so the
          // ask rides the handshake and consentGate owns every condition. The record is re-read here rather than
          // taken from startup — another tab may have answered while this one loaded. Dismissing sends nothing, so
          // the ask returns on the next connect: fail-closed, never nagging in-session.
          const request = hooksConsentRequest(
            {
              installed,
              hooksEnabled: getHooksEnabled(module.id, subject.id),
              consentAnswered: getHooksConsent(module.id, subject.id) !== 'unanswered',
              privileged: ctx.privileged === true,
            },
            module.id,
            subject,
          );
          if (request) send({ ...request }); // spread: WsSend takes an index-signature shape
        });
    }
  }

  // 4b. Folder→Area mappings (must arrive before existingAgents so the
  // webview seat-preference logic has the dict when characters are created).
  send({
    type: 'areaMappingsLoaded',
    mappings: cfg.standalone.areaMappings ?? {},
  });

  // 4c. Connections, for the clients that may change them (the list names SSH targets).
  if (ctx.privileged && runtime?.connections) {
    send({ type: 'connectionsLoaded', connections: runtime.connections.list() });
  }

  // 4d. Account quotas, the whole board: a reconnect after a restart replaces whatever the client still draws.
  if (runtime) send({ ...runtime.quota.message() });

  // 4e. Floors, before existingAgents: every agent lands on its machine's floor.
  send({ type: 'floorsLoaded', floors: runtime?.floors() ?? listFloors([]) });

  // Sync runtime refs with the persisted settings so modules behave correctly
  // from the first tick after a server restart. Module-scoped, driven by the
  // hooks-entries subject's preference alone — see HEURISTIC_TIMER_SUBJECT_ID.
  if (runtime) {
    for (const module of hookModules(modules)) {
      runtime.setHooksEnabled(module.id, getHooksEnabled(module.id, HEURISTIC_TIMER_SUBJECT_ID));
    }
  }

  // 5. Existing agents (persisted ones were handed back to their modules at startup)
  const agentIds: number[] = [];
  const folderNames: Record<number, string> = {};
  const machineIds: Record<number, string> = {};
  const persistedSeats = adapter?.loadSeats() ?? {};
  const agentMeta: Record<number, { palette?: number; hueShift?: number; seatId?: string }> = {};
  for (const [id, agent] of store) {
    agentIds.push(id);
    if (agent.folderName) {
      folderNames[id] = agent.folderName;
    }
    machineIds[id] = agent.machineId;
    const persisted = persistedSeats[String(id)];
    agentMeta[id] = {
      palette: agent.palette,
      hueShift: agent.hueShift,
      seatId: persisted?.seatId,
    };
  }
  send({
    type: 'existingAgents',
    agents: agentIds,
    agentMeta,
    folderNames,
    machineIds,
  });

  // 6. Layout last (see step 3): flushes the webview's buffered existingAgents
  // into characters once seats are rebuilt.
  const savedLayout = readLayoutFromFile();
  const defaultLayout = cache?.defaultLayout ?? null;
  send({
    type: 'layoutLoaded',
    layout: savedLayout ?? defaultLayout,
    floorLayout: savedLayout && defaultLayout ? defaultLayout : undefined,
  });

  // 7. Agent state, AFTER layoutLoaded -- the characters they target only
  // exist once the layout flush creates them. Without this a reconnecting
  // client shows bare characters until each agent takes another turn.
  resendAgentActivity(send, store);
}
