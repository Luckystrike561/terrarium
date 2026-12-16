import fastifyCors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import * as crypto from 'crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import Fastify from 'fastify';
import * as fs from 'fs';
import * as path from 'path';

import {
  CONNECTIONS_PAGE_FILE,
  GODOT_CONNECTIONS_LAUNCHER_FILE,
} from '../../core/src/constants.js';
import type { AgentRuntime } from './agentRuntime.js';
import type { AgentStateStore } from './agentStateStore.js';
import type { AssetCache, SetHooksEnabledSideEffect } from './clientMessageHandler.js';
import { handleClientMessage } from './clientMessageHandler.js';
import {
  ASSETS_ROUTE_PREFIX,
  DEFAULT_GODOT_SCENE,
  DEFAULT_ROOT_CLIENT,
  GODOT_INDEX_FILE,
  GODOT_ROUTE_PREFIX,
  HOOK_API_PREFIX,
  MAX_HOOK_BODY_SIZE,
  type OFFICE_CLIENTS,
  PIXI_ROUTE_PREFIX,
  WS_CLOSE_FORBIDDEN_ORIGIN,
} from './constants.js';
import type { GodotScene } from './godotLaunchPage.js';
import {
  encodePage,
  pickPageEncoding,
  withConnectionsLauncher,
  withLaunchScene,
} from './godotLaunchPage.js';
import type { AgentState } from './types.js';

/** The Pixi client's page holding the Connections menu, which the Godot client's launcher opens. */
const CONNECTIONS_PAGE_URL = `${PIXI_ROUTE_PREFIX}/${CONNECTIONS_PAGE_FILE}`;

/** An office client the server can serve while the Godot client replaces the Pixi one. */
export type OfficeClient = (typeof OFFICE_CLIENTS)[number];

/** Options for creating the HTTP + WebSocket server. */
export interface HttpServerOptions {
  /** Host to bind to. Default: '127.0.0.1' */
  host?: string;
  /** Port to listen on. Default: 0 (auto-assign) */
  port?: number;
  /** Bearer auth token for hook and WebSocket endpoints */
  token: string;
  /** AgentStateStore for WebSocket broadcast piping */
  store: AgentStateStore;
  /** Shared agent lifecycle core (toggle side effects, closing agents, connections). */
  runtime?: AgentRuntime;
  /** Path to the Pixi client's build, served under PIXI_ROUTE_PREFIX (standalone only) */
  pixiDir?: string;
  /** Path to the Godot client's web export, served under GODOT_ROUTE_PREFIX when it was built (standalone only) */
  godotDir?: string;
  /** The client the root route serves. Default: DEFAULT_ROOT_CLIENT */
  rootClient?: OfficeClient;
  /** The scene the Godot export launches into. Default: DEFAULT_GODOT_SCENE */
  godotScene?: GodotScene;
  /** Cached assets loaded at startup (standalone only) */
  assetCache?: AssetCache;
  /** Callback when a hook event is received */
  onHookEvent?: (providerId: string, event: Record<string, unknown>) => void;
  /** Invoked to install/uninstall a module's hooks when the user answers the consent dialog. */
  onSetHooksEnabled?: SetHooksEnabledSideEffect;
}

/** Result of createHttpServer(). */
export interface HttpServerHandle {
  app: FastifyInstance;
  port: number;
}

const startTime = Date.now();

/**
 * Create a Fastify server with hook endpoint, health check, and WebSocket support.
 *
 * All Fastify-specific code lives in this file. The rest of the server layer is
 * framework-agnostic. If Fastify is ever replaced, only this file changes.
 */
export async function createHttpServer(options: HttpServerOptions): Promise<HttpServerHandle> {
  const app = Fastify({
    logger: true,
    bodyLimit: MAX_HOOK_BODY_SIZE,
  });

  await app.register(fastifyCors, { origin: true });
  await app.register(fastifyWebsocket);

  await registerOfficeClientRoutes(app, options);

  // ── Routes ──────────────────────────────────────────────────

  registerHealthRoute(app);
  registerHookRoute(app, options);
  registerWebSocketRoute(app, options);

  // ── Listen ──────────────────────────────────────────────────

  await app.listen({ host: options.host ?? '127.0.0.1', port: options.port ?? 0 });
  const address = app.server.address();
  const port = typeof address === 'object' ? (address?.port ?? 0) : 0;

  return { app, port };
}

// ── Office clients ─────────────────────────────────────────────

/**
 * Serves every built client on its own route, `/pixi/` and `/godot/`, and the
 * root client at `/` as well. Throws when the root client is the Godot client
 * and its export was never built, so a server never starts with a root route
 * that cannot load, and when the export's page cannot launch the scene asked for.
 */
async function registerOfficeClientRoutes(
  app: FastifyInstance,
  options: HttpServerOptions,
): Promise<void> {
  const { pixiDir } = options;
  const godotDir =
    options.godotDir !== undefined && fs.existsSync(options.godotDir)
      ? options.godotDir
      : undefined;

  const rootIsGodot = (options.rootClient ?? DEFAULT_ROOT_CLIENT) === 'godot';
  if (rootIsGodot) {
    if (godotDir === undefined) {
      throw new Error(
        `The root route is set to the Godot client, but its export was not found at ${options.godotDir ?? '(no path)'}. Build it with \`npm run godot:export\`.`,
      );
    }
    await registerGodotAtRoot(app, godotDir, pixiDir);
  } else if (pixiDir !== undefined) {
    await registerPixiAtRoot(app, pixiDir);
  }

  if (pixiDir !== undefined) {
    await registerClientRoute(app, PIXI_ROUTE_PREFIX, { root: pixiDir, preCompressed: false });
  }
  if (godotDir !== undefined) {
    await registerClientRoute(app, GODOT_ROUTE_PREFIX, { root: godotDir, preCompressed: true });
    const pages = [`${GODOT_ROUTE_PREFIX}/`, `${GODOT_ROUTE_PREFIX}/${GODOT_INDEX_FILE}`];
    const rootPages = rootIsGodot ? ['/', `/${GODOT_INDEX_FILE}`] : [];
    registerGodotPage(
      app,
      godotDir,
      {
        scene: options.godotScene ?? DEFAULT_GODOT_SCENE,
        launcherPath: connectionsLauncherPath(pixiDir),
      },
      [...pages, ...rootPages],
    );
  }
}

/** The Connections launcher the Pixi client's build holds, or undefined when there is no build to open it from. */
function connectionsLauncherPath(pixiDir: string | undefined): string | undefined {
  if (pixiDir === undefined) return undefined;
  const launcherPath = path.join(pixiDir, GODOT_CONNECTIONS_LAUNCHER_FILE);
  if (fs.existsSync(launcherPath)) return launcherPath;
  console.warn(
    `[Terrarium] ${launcherPath} is missing: the Godot client is served without its Connections menu. Rebuild with \`npm run build\`.`,
  );
  return undefined;
}

interface GodotPageAdditions {
  readonly scene: GodotScene;
  readonly launcherPath?: string;
}

function godotPage(
  indexHtml: string,
  launcherSource: string | undefined,
  scene: GodotScene,
): string {
  const launched = scene === DEFAULT_GODOT_SCENE ? indexHtml : withLaunchScene(indexHtml, scene);
  if (launcherSource === undefined) return launched;
  return withConnectionsLauncher(launched, launcherSource, CONNECTIONS_PAGE_URL);
}

/**
 * The export's page at `urls`, launching its engine into the scene asked for and carrying the Connections launcher,
 * in place of the file as `npm run godot:export` wrote it. Read per request like the export's other files, so a
 * re-export is served at once, and compressed as its precompressed siblings would be. Checks the page once up front.
 */
function registerGodotPage(
  app: FastifyInstance,
  godotDir: string,
  additions: GodotPageAdditions,
  urls: readonly string[],
): void {
  const indexPath = path.join(godotDir, GODOT_INDEX_FILE);
  const { scene, launcherPath } = additions;
  godotPage(
    fs.readFileSync(indexPath, 'utf8'),
    launcherPath === undefined ? undefined : fs.readFileSync(launcherPath, 'utf8'),
    scene,
  );
  for (const url of urls) {
    app.get(url, async (req, reply) => {
      const page = godotPage(
        await fs.promises.readFile(indexPath, 'utf8'),
        launcherPath === undefined ? undefined : await fs.promises.readFile(launcherPath, 'utf8'),
        scene,
      );
      const encoding = pickPageEncoding(req.headers['accept-encoding']);
      reply
        .header('content-type', 'text/html; charset=utf-8')
        .header('cache-control', 'public, max-age=0')
        .header('vary', 'accept-encoding');
      if (encoding !== 'identity') reply.header('content-encoding', encoding);
      return reply.send(encodePage(page, encoding));
    });
  }
}

/** The Pixi client at `/`, with its index.html answering every unmatched route. */
async function registerPixiAtRoot(app: FastifyInstance, pixiDir: string): Promise<void> {
  await app.register(fastifyStatic, { root: pixiDir, prefix: '/' });
  app.setNotFoundHandler((_req, reply) => {
    reply.sendFile('index.html');
  });
}

/**
 * The Godot export at `/`. It loads the office manifest and sprite sheets from
 * `/assets/`, which the Pixi client's build holds and serves at `/` when that
 * client is the root one, so they are served from there here too.
 */
async function registerGodotAtRoot(
  app: FastifyInstance,
  godotDir: string,
  pixiDir: string | undefined,
): Promise<void> {
  await app.register(async (scope) => {
    await scope.register(fastifyStatic, {
      root: godotDir,
      prefix: '/',
      decorateReply: false,
      preCompressed: true,
    });
  });
  if (pixiDir === undefined) return;
  await app.register(
    async (scope) => {
      await scope.register(fastifyStatic, {
        root: path.join(pixiDir, ASSETS_ROUTE_PREFIX),
        prefix: '/',
        decorateReply: false,
      });
    },
    { prefix: ASSETS_ROUTE_PREFIX },
  );
}

/**
 * One client under its own prefix. `preCompressed` serves the `.br` / `.gz`
 * siblings `npm run godot:export` writes, picked by Accept-Encoding. Its own
 * scope so a missing file is a 404 instead of the root client's index.html.
 */
async function registerClientRoute(
  app: FastifyInstance,
  prefix: string,
  files: { root: string; preCompressed: boolean },
): Promise<void> {
  // Both clients load their files by relative URL, so they only work from the directory URL.
  app.get(prefix, (req, reply) => {
    const query = req.url.slice(prefix.length);
    return reply.redirect(`${prefix}/${query}`, 301);
  });
  await app.register(
    async (scope) => {
      await scope.register(fastifyStatic, {
        root: files.root,
        prefix: '/',
        decorateReply: false,
        preCompressed: files.preCompressed,
      });
      scope.setNotFoundHandler((_req, reply) => {
        reply.code(404).send({ error: 'Not found' });
      });
    },
    { prefix },
  );
}

// ── Health ──────────────────────────────────────────────────────

function registerHealthRoute(app: FastifyInstance): void {
  app.get('/api/health', async () => ({
    status: 'ok',
    uptime: Math.floor((Date.now() - startTime) / 1000),
    pid: process.pid,
  }));
}

// ── Hook Events ────────────────────────────────────────────────

function registerHookRoute(app: FastifyInstance, options: HttpServerOptions): void {
  app.post<{
    Params: { providerId: string };
    Body: Record<string, unknown>;
  }>(
    `${HOOK_API_PREFIX}/:providerId`,
    {
      preHandler: bearerAuth(options.token),
      schema: {
        params: {
          type: 'object',
          properties: {
            providerId: { type: 'string', pattern: '^[a-z0-9-]+$' },
          },
          required: ['providerId'],
        },
      },
    },
    async (request, reply) => {
      const { providerId } = request.params;
      const event = request.body;

      if (event.session_id && event.hook_event_name) {
        options.onHookEvent?.(providerId, event);
      }

      reply.send('ok');
    },
  );
}

// ── WebSocket ──────────────────────────────────────────────────

function registerWebSocketRoute(app: FastifyInstance, options: HttpServerOptions): void {
  app.get('/ws', { websocket: true }, (socket, request) => {
    // CONNECTION gate: is this handshake same-origin? (isAllowedWebSocketOrigin).
    // A non-browser local client with no Origin can still watch the office.
    // What may be DONE over an accepted connection is a separate question,
    // decided below.
    if (!isAllowedWebSocketOrigin(request.headers.origin, request.headers.host)) {
      socket.close(WS_CLOSE_FORBIDDEN_ORIGIN, 'forbidden origin');
      return;
    }

    // Privilege is proved with an out-of-band secret: the `?token=` the CLI
    // printed in the local URL and the SPA forwarded on this handshake.
    // Nothing about a network POSITION is consulted, because every position
    // is reproducible by a forwarder.
    const privileged = standaloneTokenValid(request.url, options.token);

    const { store } = options;

    // Pipe store events to WebSocket client
    const onAgentAdded = (id: number, agent: AgentState) => {
      safeSend(socket, {
        type: 'agentCreated',
        id,
        folderName: agent.folderName,
        machineId: agent.machineId,
        isTeammate: agent.team?.leadAgentId !== undefined || undefined,
        teammateName: agent.team?.agentName,
        parentAgentId: agent.team?.leadAgentId,
        teamName: agent.team?.teamName,
        palette: agent.palette,
        hueShift: agent.hueShift,
      });
    };

    const onAgentRemoved = (id: number) => {
      safeSend(socket, { type: 'agentClosed', id });
    };

    const onBroadcast = (message: Record<string, unknown>) => {
      safeSend(socket, message);
    };

    store.on('agentAdded', onAgentAdded);
    store.on('agentRemoved', onAgentRemoved);
    store.on('broadcast', onBroadcast);

    // Connection state names SSH targets, and only a tokened client may change the list: it alone follows it.
    const connections = privileged ? options.runtime?.connections : undefined;
    const stopFollowingConnections = connections?.onChange(() =>
      safeSend(socket, { type: 'connectionsLoaded', connections: connections.list() }),
    );

    // Handle incoming client messages
    socket.on('message', (data: Buffer | string) => {
      try {
        const msg = JSON.parse(data.toString()) as Record<string, unknown>;
        if (msg.type) {
          console.log('[Terrarium] WS client message:', msg.type);
        }
        handleClientMessage(msg, (m) => safeSend(socket, m), {
          store,
          runtime: options.runtime,
          cache: options.assetCache ?? null,
          onSetHooksEnabled: options.onSetHooksEnabled,
          privileged,
        });
      } catch {
        // Malformed JSON, ignore
      }
    });

    socket.on('close', () => {
      store.off('agentAdded', onAgentAdded);
      store.off('agentRemoved', onAgentRemoved);
      store.off('broadcast', onBroadcast);
      stopFollowingConnections?.();
    });
  });
}

/**
 * Standalone `/ws` CONNECTION gate: is this handshake same-origin?
 *
 * WebSocket connects are NOT subject to CORS, so without this any web page the
 * user happens to visit could open a socket to 127.0.0.1 and start talking.
 * Comparing Origin's host against the request's own Host header makes the check
 * same-origin by construction — it tracks whatever --host/--port the server was
 * bound to with zero configuration, and treats `localhost` and `127.0.0.1`
 * correctly (a browser derives both headers from the URL that loaded the SPA).
 *
 * A missing Origin still connects: non-browser local clients send none, and the
 * standalone server's read surface is deliberately open to whatever address it
 * was told to bind (`--host 0.0.0.0` exposes the SPA to the LAN by design).
 *
 * This gate is NOT sufficient for privileged actions and never was. Both header
 * values are attacker-supplied, so a DNS-rebound page (`evil.com` → 127.0.0.1)
 * sends `Origin: http://evil.com:PORT` AND `Host: evil.com:PORT` and passes
 * equality. See standaloneTokenValid for what actually guards consent.
 */
export function isAllowedWebSocketOrigin(
  origin: string | undefined,
  host: string | undefined,
): boolean {
  if (origin === undefined || origin === '') return true;
  try {
    return new URL(origin).host === host;
  } catch {
    // An unparseable Origin is not a same-origin browser request.
    return false;
  }
}

/**
 * Whether this socket may send PRIVILEGED messages — the ones that reach
 * outside `~/.terrarium/`. Today that is `hooksConsentResponse`, which can
 * grant durable, machine-wide consent to modify `~/.claude/settings.json` and
 * install (or remove) a 12-event hook set.
 *
 * The handshake must carry the server token in its `?token=` query. That token
 * is minted at startup (server.ts), printed by the CLI inside the LOCAL url it
 * emits to the operator's terminal, and forwarded by the SPA loaded from that
 * url (webview-ui/src/transport/index.ts). It is the Jupyter model.
 *
 * Why a secret rather than a network position: EVERY position is reproducible.
 * The predecessor of this function required a loopback peer address AND a
 * loopback `Host`, on the theory that only a real local browser satisfies both.
 * A dumb TCP forwarder bound to the LAN, piping bytes verbatim to 127.0.0.1,
 * presents the server exactly what the SPA presents — `remoteAddress` is
 * 127.0.0.1 because the forwarder terminated the hop there, and `Host` is
 * whatever the remote client typed. Reproduced against the real `dist/cli.js`:
 * a client on another machine acquired consent and a 12-event install. Peer
 * address and Host/Origin are all carried BY the channel a proxy speaks, so the
 * gate must ride something the channel never carries — an out-of-band secret
 * the operator's own URL delivers and the forwarded attacker never sees.
 *
 * A tokenless client is not locked out of Terrarium — it connects and
 * watches the office exactly as before (the connection gate,
 * isAllowedWebSocketOrigin, is separate and unchanged). It simply cannot
 * approve a change to a file in someone's home directory.
 */
function standaloneTokenValid(url: string | undefined, expected: string): boolean {
  // Defensive: an empty configured token would otherwise privilege every
  // handshake that omits the query (both sides compare equal as '').
  if (!expected) return false;
  let provided: string;
  try {
    // Parsed against a dummy base because `request.url` is path-relative. Read
    // from the raw url rather than a framework-parsed query so the gate does
    // not depend on @fastify/websocket populating one on the upgrade request.
    provided = new URL(url ?? '', 'http://localhost').searchParams.get('token') ?? '';
  } catch {
    return false;
  }
  return timingSafeStringEqual(provided, expected);
}

// ── Auth Helper ────────────────────────────────────────────────

/** Constant-time string compare, length-guarded (timingSafeEqual throws on a
 *  length mismatch). One implementation for all three token comparisons. */
function timingSafeStringEqual(actual: string, expected: string): boolean {
  const actualBuf = Buffer.from(actual);
  const expectedBuf = Buffer.from(expected);
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function bearerAuth(expectedToken: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!timingSafeStringEqual(request.headers.authorization ?? '', `Bearer ${expectedToken}`)) {
      reply.code(401).send('unauthorized');
    }
  };
}

// ── Utilities ──────────────────────────────────────────────────

function safeSend(
  socket: { send: (data: string) => void; readyState: number },
  message: Record<string, unknown>,
): void {
  // WebSocket.OPEN = 1
  if (socket.readyState === 1) {
    socket.send(JSON.stringify(message));
  }
}
