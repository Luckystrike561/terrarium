#!/usr/bin/env node

/**
 * Standalone CLI entry point: `terrarium`
 *
 * Starts the Fastify server in standalone mode with SPA serving and WebSocket.
 * Loads all assets (PNGs -> SpriteData) on startup and caches in memory.
 * Each connecting WebSocket client receives the full state on webviewReady.
 */

import * as path from 'path';

import type { HookInstaller } from '../../core/src/provider.js';
import { AgentRuntime } from './agentRuntime.js';
import { AgentStateStore } from './agentStateStore.js';
import { buildAssetCache } from './assetReload.js';
import type { AssetCache } from './clientMessageHandler.js';
import {
  getHooksConsent,
  getHooksEnabled,
  grantHooksConsent,
  setEnabledModuleIds,
  setHooksEnabled,
} from './configPersistence.js';
import {
  DEFAULT_GODOT_SCENE,
  DEFAULT_ROOT_CLIENT,
  GODOT_EXPORT_DIR,
  GODOT_SCENE_ENV,
  GODOT_SCENES,
  MAX_PORT,
  MIN_PORT,
  OFFICE_CLIENTS,
  ROOT_CLIENT_ENV,
  SERVER_TOKEN_ENV,
  SERVER_TOKEN_MIN_LENGTH,
} from './constants.js';
import { FileStateAdapter } from './fileStateAdapter.js';
import type { GodotScene } from './godotLaunchPage.js';
import type { OfficeClient } from './httpServer.js';
import type { HookModule } from './providers/index.js';
import {
  allHookModules,
  findHookModule,
  HEURISTIC_TIMER_SUBJECT_ID,
  hookModules,
  loadEnabledModules,
  registeredModuleIds,
  unknownModuleIds,
} from './providers/index.js';
import { TerrariumServer } from './server.js';
import { migrateLegacyStateDir } from './stateDirMigration.js';

// ── Argument parsing ──────────────────────────────────────────

export interface CliArgs {
  /** Unset -> ephemeral (OS-assigned) port, so multiple standalone instances
   *  can run at once without a collision. --port picks a fixed one. */
  port?: number;
  host: string;
  /** Provider modules chosen with --provider. Unset -> the set saved by the last --provider, else the default. */
  moduleIds?: string[];
  /** --uninstall-hooks: remove every registered provider's hooks and exit, no server started. */
  uninstallHooks: boolean;
}

/** Thrown by parseArgs on an invalid argument. Kept separate from process.exit so
 *  the parsing logic stays a pure, unit-testable function -- main() is the only
 *  place that turns a bad argument into an exit code. */
export class CliArgsError extends Error {}

function parseModuleIds(raw: string): string[] {
  const ids = raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  if (ids.length === 0) {
    throw new CliArgsError(
      `Empty --provider: name at least one of ${registeredModuleIds.join(', ')}.`,
    );
  }
  const unknown = unknownModuleIds(ids);
  if (unknown.length > 0) {
    throw new CliArgsError(
      `Unknown provider ${unknown.map((id) => `"${id}"`).join(', ')} in --provider. Available: ${registeredModuleIds.join(', ')}.`,
    );
  }
  return [...new Set(ids)];
}

export function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { host: '127.0.0.1', uninstallHooks: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port' || argv[i] === '-p') {
      const raw = argv[i + 1];
      if (raw === undefined) {
        throw new CliArgsError(
          `Missing value for ${argv[i]}: expected an integer between ${MIN_PORT} and ${MAX_PORT}.`,
        );
      }
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed < MIN_PORT || parsed > MAX_PORT) {
        throw new CliArgsError(
          `Invalid --port "${raw}": must be an integer between ${MIN_PORT} and ${MAX_PORT}.`,
        );
      }
      args.port = parsed;
      i++;
    } else if (argv[i] === '--host' && argv[i + 1]) {
      args.host = argv[i + 1];
      i++;
    } else if (argv[i] === '--provider') {
      const raw = argv[i + 1];
      if (raw === undefined) {
        throw new CliArgsError(
          `Missing value for --provider: expected a comma-separated list of ${registeredModuleIds.join(', ')}.`,
        );
      }
      args.moduleIds = parseModuleIds(raw);
      i++;
    } else if (argv[i] === '--uninstall-hooks') {
      args.uninstallHooks = true;
    } else if (argv[i] === '--help') {
      console.log(`Usage: terrarium [options]

Options:
  --port, -p <number>   Port to listen on (default: OS-assigned ephemeral port)
  --host <string>       Host to bind to (default: 127.0.0.1)
  --provider <ids>      Provider modules to run, comma-separated: ${registeredModuleIds.join(', ')}.
                        Saved for later runs (default: the last saved set, else "claude")
  --uninstall-hooks     Remove Terrarium hooks from every provider's settings file and exit
  --help                Show this help message

Environment:
  ${ROOT_CLIENT_ENV}      Client the root route serves: ${OFFICE_CLIENTS.join(' or ')} (default: ${DEFAULT_ROOT_CLIENT}).
                        Each client stays on its own route: /pixi/, and /godot/ once exported
  ${GODOT_SCENE_ENV} Scene the Godot export launches into: ${GODOT_SCENES.join(' or ')} (default: ${DEFAULT_GODOT_SCENE})
  ${SERVER_TOKEN_ENV}       Token the printed URL carries, at least ${SERVER_TOKEN_MIN_LENGTH} URL-safe characters, so the URL
                        survives a restart (default: a random token on every start)`);
      process.exit(0);
    }
  }
  return args;
}

/** The client the root route serves, read from ROOT_CLIENT_ENV. Unset or empty means the default. */
export function parseRootClient(raw: string | undefined): OfficeClient {
  if (raw === undefined || raw === '') return DEFAULT_ROOT_CLIENT;
  const client = OFFICE_CLIENTS.find((id) => id === raw);
  if (client === undefined) {
    throw new CliArgsError(
      `Invalid ${ROOT_CLIENT_ENV} "${raw}": must be one of ${OFFICE_CLIENTS.join(', ')}.`,
    );
  }
  return client;
}

/** The scene the Godot export launches into, read from GODOT_SCENE_ENV. Unset or empty means the default. */
export function parseGodotScene(raw: string | undefined): GodotScene {
  if (raw === undefined || raw === '') return DEFAULT_GODOT_SCENE;
  const scene = GODOT_SCENES.find((id) => id === raw);
  if (scene === undefined) {
    throw new CliArgsError(
      `Invalid ${GODOT_SCENE_ENV} "${raw}": must be one of ${GODOT_SCENES.join(', ')}.`,
    );
  }
  return scene;
}

/** Run a parser, turning its CliArgsError into the process's exit code. */
function parseOrExit<T>(parse: () => T): T {
  try {
    return parse();
  } catch (err) {
    console.error(`[Terrarium] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

// ── Hooks consent ─────────────────────────────────────────────
// First-run consent is asked IN THE APP, not here: the server sends a
// hooksConsentRequest to privileged (tokened) connections during the
// webviewReady handshake (clientMessageHandler.ts), and the browser renders
// the dialog. The CLI itself never
// prompts; a headless run just starts without hooks until consent is granted
// through the UI. The one exception that needs no dialog is the silent-grant
// migration below (our hooks already installed by a pre-consent version).

/**
 * Stage the files a module's hook entries run, reporting failure.
 *
 * Callers run this BEFORE installing any subject's entries and abort when it
 * returns false: an entry whose command points at a missing script makes the
 * CLI spawn a dead process for every event, which is strictly worse than no
 * hooks at all. Module-level, not per subject: every subject's command runs
 * the same staged script, so this runs once per module no matter how many of
 * its subjects are about to install.
 */
function stageHookFilesOrReport(module: HookModule, packageRoot: string, context = ''): boolean {
  if (module.stageHookFiles?.(packageRoot) ?? true) return true;
  console.error(`[Terrarium] Hooks NOT installed${context}: hook script missing.`);
  return false;
}

/** Install a module's subjects at startup, each gated independently on its own persisted preference and one-time
 *  consent. A subject already on disk with no recorded answer is granted silently (the pre-consent-version
 *  migration, generalized to apply per subject): for `hooks` that is the long-standing REDUCES-scope-only
 *  migration; for a future subject on disk from an earlier unreleased build of this one, the same silent grant
 *  applies. A subject that has never been asked for — never on disk, never answered — stays unasked here; it is
 *  asked, in full, in the browser UI when a tokened client connects (clientMessageHandler's webviewReady). */
async function installHooksOnStartup(
  module: HookModule,
  packageRoot: string,
  serverUrl: string,
  token: string,
): Promise<void> {
  const consentedSubjects: HookInstaller[] = [];
  for (const subject of module.hooks) {
    if (!getHooksEnabled(module.id, subject.id)) {
      // Without this line, a persisted off-preference makes startup skip this
      // subject's consent/install flow with zero output: indistinguishable from a bug.
      console.log(
        `[Terrarium] ${module.displayName}'s ${subject.id} is off. Delete hooksEnabled.${module.id}.${subject.id} ` +
          `from ~/.terrarium/config.json to reinstall it on the next start.`,
      );
      continue;
    }
    let consent = getHooksConsent(module.id, subject.id) === 'granted';
    if (!consent && (await subject.areHooksInstalled())) {
      grantHooksConsent(module.id, subject.id);
      consent = true;
    }
    if (!consent) {
      console.log(
        `[Terrarium] ${subject.id} not installed: writing ${module.displayName}'s settings needs one-time approval — open the URL below to review and approve it.`,
      );
      continue;
    }
    consentedSubjects.push(subject);
  }
  if (consentedSubjects.length === 0) return;
  if (!stageHookFilesOrReport(module, packageRoot)) return;
  for (const subject of consentedSubjects) {
    try {
      await subject.installHooks(serverUrl, token);
      console.log(`[Terrarium] ${module.displayName}'s ${subject.id} installed`);
    } catch (err) {
      console.error(`[Terrarium] ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

/**
 * The `--uninstall-hooks` command. Each subject's off-preference is persisted only once the on-disk read agrees its
 * write is gone: persisting it over a live write would make the next start skip that subject's consent gate while it
 * keeps firing. One summary line per module (matching the pre-subject log a user already searches console output
 * for), covering every subject's outcome.
 */
async function uninstallHooksCommand(modules: readonly HookModule[]): Promise<boolean> {
  let allRemoved = true;
  for (const module of modules) {
    let moduleOk = true;
    let anyWasInstalled = false;
    for (const subject of module.hooks) {
      try {
        if (await subject.areHooksInstalled()) anyWasInstalled = true;
        await subject.uninstallHooks();
        if (await subject.areHooksInstalled()) {
          throw new Error(`its ${subject.id} entries are still present after the uninstall`);
        }
        setHooksEnabled(module.id, subject.id, false);
      } catch (err) {
        console.error(
          `[Terrarium] Could not remove ${module.displayName}'s ${subject.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
        moduleOk = false;
      }
    }
    if (moduleOk) {
      console.log(
        anyWasInstalled
          ? `[Terrarium] ${module.displayName} hooks removed.`
          : `[Terrarium] No ${module.displayName} hooks were installed. They stay off.`,
      );
    } else {
      allRemoved = false;
    }
  }
  return allRemoved;
}

// ── Main ──────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = parseOrExit(() => parseArgs(process.argv.slice(2)));

  migrateLegacyStateDir();

  if (args.uninstallHooks) {
    const ok = await uninstallHooksCommand(allHookModules);
    process.exit(ok ? 0 : 1);
  }

  const rootClient = parseOrExit(() => parseRootClient(process.env[ROOT_CLIENT_ENV]));
  const godotScene = parseOrExit(() => parseGodotScene(process.env[GODOT_SCENE_ENV]));

  // dist/ contains the CLI bundle and the assets/ + webview/ directories, and godot/ once `npm run godot:export` ran
  const distRoot = __dirname;
  const packageRoot = path.dirname(distRoot);
  const pixiDir = path.join(distRoot, 'webview');
  const godotDir = path.join(distRoot, GODOT_EXPORT_DIR);

  // ── Load assets on startup ──
  console.log('[Terrarium] Loading assets...');
  const assetCache: AssetCache = await buildAssetCache(distRoot);
  const charCount = assetCache.characters?.characters.length ?? 0;
  const petCount = assetCache.pets?.pets.length ?? 0;
  const furnitureCount = assetCache.furniture?.catalog.length ?? 0;
  console.log(
    `[Terrarium] Assets loaded: ${charCount} characters, ${petCount} pets, ${furnitureCount} furniture items`,
  );

  // ── Store + adapter (shared settings + standalone-scoped agents/seats) ──
  const store = new AgentStateStore();
  const adapter = new FileStateAdapter();
  store.setAdapter(adapter);

  // ── Create server ──
  const server = new TerrariumServer();

  try {
    if (args.moduleIds) setEnabledModuleIds(args.moduleIds);
    const modules = loadEnabledModules();
    const moduleIds = [...modules.agents, ...modules.multiplexers].map((m) => m.id);
    console.log(`[Terrarium] Provider modules: ${moduleIds.join(', ') || 'none'}`);

    // Create runtime first (before server.start, so we can pass it in)
    const runtime = new AgentRuntime(store, modules);

    // Wire hook events: HTTP POST -> runtime -> the module named in the route
    server.onHookEvent((providerId, event) => {
      runtime.handleHookEvent(providerId, event);
    });

    // onSetHooksEnabled side effect: install/uninstall the named (module, subject) pair's write
    // when the user toggles it in the UI (or answers the consent ask).
    // Captures config from the outer scope after server.start().
    let currentConfig: { port: number; token: string } | null = null;
    const onSetHooksEnabled = async (
      providerId: string,
      subjectId: string,
      enabled: boolean,
    ): Promise<void> => {
      if (!currentConfig) return;
      const module = findHookModule(modules, providerId);
      const subject = module?.hooks.find((s) => s.id === subjectId);
      if (!module || !subject) return; // unknown id: nothing to install into
      if (enabled) {
        // An explicit toggle in the UI IS the consent to modify this subject's write.
        grantHooksConsent(module.id, subject.id);
        if (!stageHookFilesOrReport(module, packageRoot, ' (user toggle)')) return;
        try {
          await subject.installHooks(`http://127.0.0.1:${currentConfig.port}`, currentConfig.token);
        } catch (err) {
          console.error(`[Terrarium] ${err instanceof Error ? err.message : String(err)}`);
          return;
        }
        console.log(`[Terrarium] ${subject.id} installed (user toggle)`);
      } else {
        try {
          await subject.uninstallHooks();
          console.log(`[Terrarium] ${subject.id} uninstalled (user toggle)`);
        } catch (err) {
          console.error(`[Terrarium] ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    };

    const config = await server.start({
      store,
      runtime,
      host: args.host,
      port: args.port,
      pixiDir,
      godotDir,
      rootClient,
      godotScene,
      assetCache,
      onSetHooksEnabled,
    });
    currentConfig = { port: config.port, token: config.token };

    // Sync runtime refs with persisted settings BEFORE the first scan tick. The heuristic-timer gate is
    // module-scoped, driven by the hooks-entries subject's preference alone (see HEURISTIC_TIMER_SUBJECT_ID).
    for (const module of hookModules(modules)) {
      runtime.setHooksEnabled(module.id, getHooksEnabled(module.id, HEURISTIC_TIMER_SUBJECT_ID));
    }

    runtime.startModules();

    for (const module of hookModules(modules)) {
      await installHooksOnStartup(
        module,
        packageRoot,
        `http://127.0.0.1:${config.port}`,
        config.token,
      );
    }

    // The URL the operator opens has to be REACHABLE (a wildcard bind address
    // is a bind target, not an address you can browse to — `--host 0.0.0.0`
    // used to print a dead `http://0.0.0.0:PORT`) and has to carry the token,
    // which is what makes the session it loads privileged enough to approve a
    // hook install (see standaloneTokenValid in httpServer.ts). Under `--host
    // 0.0.0.0` the office stays readable from the LAN at this machine's own
    // address; only the consent-bearing toggle needs the token.
    const displayHost =
      args.host === '0.0.0.0' || args.host === '::' || args.host === '' ? '127.0.0.1' : args.host;
    console.log(
      `[Terrarium] The root route serves the ${rootClient} client (${ROOT_CLIENT_ENV} selects it)`,
    );
    if (godotScene !== DEFAULT_GODOT_SCENE) {
      console.log(
        `[Terrarium] The Godot export launches the ${godotScene} scene (${GODOT_SCENE_ENV} selects it)`,
      );
    }
    console.log(
      `\n  Terrarium server running at http://${displayHost}:${config.port}/?token=${config.token}\n`,
    );

    // ── Graceful shutdown ──
    function shutdown(): void {
      console.log('\nShutting down...');
      runtime.dispose();
      server.stop();
      process.exit(0);
    }

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

// Only auto-run when this file is executed directly (`node dist/cli.js`), not
// when it's imported for its exports (e.g. `parseArgs` in tests) -- importing
// it unconditionally used to start a real server and install real Claude
// hooks as a side effect of module load.
if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
