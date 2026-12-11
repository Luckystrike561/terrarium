/**
 * The live state part of `npm run godot:check`. The agents are real: omp
 * sessions written into the server's HOME exactly as a running omp writes
 * them. The page's /ws runs through a proxy the check holds, which forwards
 * every frame between the Godot client and the server, notes when each
 * server message reached the page, sends frames of its own and can cut the
 * page off while the server goes on. The client must draw a server change
 * within LATENCY_BUDGET_MS, ignore malformed and stale frames, come back
 * from a dropped transport with the server's agents and no others, drop an
 * agent the server drops, seat every agent where the current client's rule
 * allows and play what the agent is doing, and draw exactly that, pixel for
 * pixel the current client's frames.
 */
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { Page, WebSocketRoute } from '@playwright/test';

import type { CharacterAnimationName } from '../../core/src/assets/constants.js';
import type { Facing, OfficeManifest } from '../../core/src/assets/officeManifest.js';
import { computeOfficeTiles, findCtoSeatId } from '../../webview-ui/src/office/engine/ctoOffice.js';
import { computeRestSeats, seatZone } from '../../webview-ui/src/office/engine/seatAssignment.js';
import {
  getBlockedTiles,
  layoutToSeats,
  layoutToTileMap,
} from '../../webview-ui/src/office/layout/layoutSerializer.js';
import { getWalkableTiles } from '../../webview-ui/src/office/layout/tileMap.js';
import type { OfficeLayout, Seat } from '../../webview-ui/src/office/types.js';
import { sendCommand } from './castCheck.js';
import type { ReferenceCharacter } from './officeReference.js';

/** The Godot client's LiveCheckHook. */
const STATE_HOOK = '__terrariumGodotLive';
const LATENCY_BUDGET_MS = 2000;
/** omp finds a new or deleted session within 3 s and reads a live one every second. */
const SERVER_TIMEOUT_MS = 15_000;
/** The client retries at most RETRY_MAX_SEC (4 s) apart, then takes the whole handshake. */
const RESYNC_TIMEOUT_MS = 15_000;
/** Long enough cut off for the client's backoff to reach its cap. */
const OUTAGE_MS = 8000;
/** Past the client's STALL_RESYNC_MSEC (10 s), after which it reopens its transport. */
const STALL_MS = 11_000;
/** How long the office must stay as it was after the malformed frames. */
const QUIET_MS = 1000;
const POLL_MS = 20;
const DROP_CLOSE_CODE = 1001;
const REFUSE_CLOSE_CODE = 1013;
/** The area two desks are put in, and the folder whose agents prefer it. */
const AREA = 'alpha';
const AREA_FOLDER = 'alpha';
/** The agent there before the page, with a saved seat. */
const SAVED_FOLDER = 'saved';
const LATE_FOLDER = 'gamma';
/**
 * Agents the server never reports: one it sends no palette for, one on
 * another floor, and on this floor enough to take every seat left and
 * STANDING_GHOSTS more, those past the last sheet each at its own hue
 * shift, as the server shifts a palette it hands out again.
 */
const UNPAINTED_AGENT = { id: 899, machineId: 'local' };
const OTHER_FLOOR_AGENT = { id: 900, machineId: 'another-floor', palette: 0, hueShift: 0 };
const FIRST_GHOST_ID = 901;
const STANDING_GHOSTS = 2;
/** Spaces the ghosts' hue shifts so that no two repeats share one. */
const GHOST_HUE_STEP_DEG = 37;
/** The current client's hue shifts for a palette handed out again: from HUE_SHIFT_MIN_DEG, HUE_SHIFT_RANGE_DEG of them. */
const HUE_SHIFT_MIN_DEG = 45;
const HUE_SHIFT_RANGE_DEG = 271;
const READING_TOOL = 'read';
const TYPING_TOOL = 'bash';
const TYPING = 'typing';
const READING = 'reading';
const RESTING = 'rest';
const IDLE = 'idle';

type Tile = [col: number, row: number];
type Message = Record<string, unknown>;

/** A character drawn for an agent, as the Godot client reports it. */
interface LiveCharacter {
  id: number;
  sheet: string;
  hueShift: number;
  seat: string | null;
  tile: Tile;
  animation: string;
}

interface LiveState {
  snapshots: number;
  characters: LiveCharacter[];
}

/** A server message the proxy saw. */
interface ServerFrame {
  message: Message;
  /** When it reached the page, or null when the page was cut off. */
  deliveredAt: number | null;
}

/** The page globals the check reaches, typed here because scripts compile without the DOM library. */
type PageGlobals = Record<string, unknown>;

/** The office the live check runs in: the default layout with two desks in AREA, agent 1's seat saved. */
export interface LiveOfficePlan {
  layout: OfficeLayout;
  savedSeatId: string;
}

export interface LiveCheck {
  page: Page;
  proxy: TransportProxy;
  sessions: OmpSessions;
  manifest: OfficeManifest;
  plan: LiveOfficePlan;
  /** Compares the canvas with the reference office holding `characters`. */
  compare(label: string, characters: readonly ReferenceCharacter[]): Promise<string[]>;
}

/** Plans the live office on the default layout. Needs the furniture catalog loaded. */
export function planLiveOffice(defaultLayout: OfficeLayout): LiveOfficePlan {
  const desks = new SeatRules(defaultLayout).desks();
  if (desks.length < 4)
    throw new Error(`the default layout has ${desks.length} desks, the check needs 4`);
  const areaTiles: Array<string | null> = new Array(defaultLayout.cols * defaultLayout.rows).fill(
    null,
  );
  for (const desk of desks.slice(1, 3))
    areaTiles[desk.seatRow * defaultLayout.cols + desk.seatCol] = AREA;
  return { layout: { ...defaultLayout, areaTiles }, savedSeatId: desks[desks.length - 1].uid };
}

/** Writes what the server must find on startup: the area mapping, agent 1's saved seat and its session. */
export function prepareLiveHome(home: string, plan: LiveOfficePlan): void {
  const terrarium = path.join(home, '.terrarium');
  fs.mkdirSync(terrarium, { recursive: true });
  fs.writeFileSync(
    path.join(terrarium, 'config.json'),
    JSON.stringify({ standalone: { areaMappings: { [AREA_FOLDER]: [AREA] } } }),
  );
  fs.writeFileSync(
    path.join(terrarium, 'standalone-state.json'),
    JSON.stringify({ agents: [], seats: { 1: { seatId: plan.savedSeatId } } }),
  );
  new OmpSessions(home).start(SAVED_FOLDER);
}

export async function checkLiveState(check: LiveCheck): Promise<string[]> {
  const { page, proxy, sessions } = check;
  const rules = new SeatRules(check.plan.layout);
  const agentSheets = check.manifest.characters.sheets
    .filter((s) => s.role === 'agent')
    .map((s) => s.id);
  const expected = new ExpectedAgents(agentSheets, rules);
  const failures: string[] = [];

  const snapshot = await proxy.waitForFrame((m) => m.type === 'existingAgents', 0);
  const savedAgent = (snapshot.message.agents as number[])[0];
  const savedMeta = (snapshot.message.agentMeta as Record<string, Message>)[String(savedAgent)];
  expected.join(
    savedAgent,
    savedMeta,
    rules.allowed(check.plan.savedSeatId, [], expected.takenSeats()),
    TYPING,
  );
  failures.push(
    ...(await expectSettled(check, expected, 'agent there before the page, on its saved seat')),
  );
  await sendCommand(page, { op: 'advance', seconds: 0, steps: 1 });

  let since = proxy.frames.length;
  sessions.start(AREA_FOLDER);
  const created = await proxy.waitForFrame((m) => m.type === 'agentCreated', since);
  const areaAgent = created.message.id as number;
  expected.join(
    areaAgent,
    created.message,
    rules.allowed(undefined, [AREA], expected.takenSeats()),
    TYPING,
  );
  failures.push(...(await expectChange(check, expected, created, 'agent joins in its area')));

  since = proxy.frames.length;
  sessions.startTool(SAVED_FOLDER, READING_TOOL, { path: '/work/saved/PLAN.md' });
  expected.play(savedAgent, READING);
  failures.push(
    ...(await expectChange(
      check,
      expected,
      await proxy.waitForFrame((m) => m.type === 'agentToolStart' && m.id === savedAgent, since),
      'agent starts reading',
    )),
  );

  since = proxy.frames.length;
  sessions.endTurn(AREA_FOLDER);
  expected.play(areaAgent, RESTING);
  failures.push(
    ...(await expectChange(
      check,
      expected,
      await proxy.waitForFrame(
        (m) => m.type === 'agentStatus' && m.id === areaAgent && m.status === 'waiting',
        since,
      ),
      'agent ends its turn',
    )),
  );

  failures.push(...(await checkMalformedFrames(check, savedAgent, areaAgent)));

  proxy.send([
    JSON.stringify({ type: 'agentCreated', folderName: 'unpainted', ...UNPAINTED_AGENT }),
  ]);
  const unpaintedAt = Date.now();
  expected.joinWithoutPalette(
    UNPAINTED_AGENT.id,
    rules.allowed(undefined, [], expected.takenSeats()),
    TYPING,
  );
  failures.push(
    ...(await expectChange(
      check,
      expected,
      { message: { type: 'agentCreated' }, deliveredAt: unpaintedAt },
      'an agent the server sent no palette for',
    )),
  );

  const ghostSeats = rules.allowedInTurn(
    expected.takenSeats(),
    rules.agentSeats().length - expected.takenSeats().size + STANDING_GHOSTS,
  );
  const ghosts = ghostSeats.map((_, i) => ({
    id: FIRST_GHOST_ID + i,
    machineId: 'local',
    palette: i % agentSheets.length,
    hueShift:
      i < agentSheets.length
        ? 0
        : HUE_SHIFT_MIN_DEG + ((i * GHOST_HUE_STEP_DEG) % HUE_SHIFT_RANGE_DEG),
  }));
  const hueShifted = ghosts.filter((ghost) => ghost.hueShift !== 0).length;
  proxy.send(
    [OTHER_FLOOR_AGENT, ...ghosts].map((agent) =>
      JSON.stringify({ type: 'agentCreated', folderName: 'ghost', ...agent }),
    ),
  );
  const sentAt = Date.now();
  ghosts.forEach((ghost, i) =>
    expected.join(ghost.id, ghost, ghostSeats[i], ghostSeats[i] ? TYPING : IDLE),
  );
  failures.push(
    ...(await expectChange(
      check,
      expected,
      { message: { type: 'agentCreated' }, deliveredAt: sentAt },
      `${ghosts.length} agents the server never reported, ${hueShifted} hue-shifted, ${STANDING_GHOSTS} past the last seat, and one on another floor`,
    )),
  );
  failures.push(
    ...(await compareLive(
      check,
      agentSheets,
      `live: every seat taken, ${STANDING_GHOSTS} standing, ${hueShifted} hue-shifted`,
    )),
  );

  since = proxy.frames.length;
  sessions.endTurn(SAVED_FOLDER);
  expected.play(savedAgent, RESTING);
  failures.push(
    ...(await expectChange(
      check,
      expected,
      await proxy.waitForFrame(
        (m) => m.type === 'agentStatus' && m.id === savedAgent && m.status === 'waiting',
        since,
      ),
      'agent ends its turn after the bad frames',
    )),
  );

  failures.push(...(await checkResync(check, expected, rules, savedAgent, areaAgent)));
  failures.push(...(await compareLive(check, agentSheets, 'live: resynchronised')));
  failures.push(...(await checkStall(check, expected, areaAgent)));

  since = proxy.frames.length;
  sessions.remove(AREA_FOLDER);
  expected.leave(areaAgent);
  failures.push(
    ...(await expectChange(
      check,
      expected,
      await proxy.waitForFrame((m) => m.type === 'agentClosed' && m.id === areaAgent, since),
      'agent gone from the server',
    )),
  );
  failures.push(...(await compareLive(check, agentSheets, 'live: an agent left')));
  return failures;
}

/**
 * Frames no server sends, and frames about agents the office does not hold.
 * The office must stay as it was.
 */
async function checkMalformedFrames(
  check: LiveCheck,
  savedAgent: number,
  areaAgent: number,
): Promise<string[]> {
  const before = await readLive(check.page);
  const frames: Array<string | Buffer> = [
    'not json',
    '{"type":',
    '',
    '[]',
    '42',
    'null',
    '"agentClosed"',
    '{}',
    JSON.stringify({ type: 5, id: savedAgent }),
    JSON.stringify({ type: 'agentTeleported', id: savedAgent }),
    JSON.stringify({
      type: 'existingAgents',
      agents: 'everyone',
      agentMeta: {},
      folderNames: {},
      machineIds: {},
    }),
    JSON.stringify({
      type: 'existingAgents',
      agents: [savedAgent, 'two'],
      agentMeta: {},
      folderNames: {},
      machineIds: {},
    }),
    JSON.stringify({
      type: 'existingAgents',
      agents: [],
      agentMeta: [],
      folderNames: {},
      machineIds: {},
    }),
    JSON.stringify({ type: 'agentClosed' }),
    JSON.stringify({ type: 'agentClosed', id: String(savedAgent) }),
    JSON.stringify({ type: 'agentClosed', id: savedAgent + 0.5 }),
    JSON.stringify({ type: 'agentCreated', id: 'ghost', machineId: 'local' }),
    JSON.stringify({ type: 'agentCreated', id: 1e300, machineId: 'local' }),
    JSON.stringify({ type: 'agentCreated', id: 902, machineId: 7 }),
    JSON.stringify({ type: 'agentStatus', id: savedAgent, status: 'sleeping' }),
    JSON.stringify({ type: 'agentStatus', id: areaAgent, status: 'active', awaitingInput: 'yes' }),
    JSON.stringify({ type: 'agentToolStart', id: areaAgent, toolId: 7, status: 'Running ls' }),
    JSON.stringify({
      type: 'agentToolStart',
      id: areaAgent,
      toolId: 't',
      status: 'Running ls',
      toolName: 3,
    }),
    JSON.stringify({
      type: 'agentToolStart',
      id: areaAgent,
      toolId: 't',
      status: 'Running ls',
      permissionActive: 'no',
    }),
    JSON.stringify({ type: 'providerCapabilities', providers: [{ readingTools: 'read' }] }),
    JSON.stringify({ type: 'layoutLoaded', layout: null }),
    Buffer.from([0xde, 0xad, 0xbe, 0xef]),
    JSON.stringify({ type: 'agentClosed', id: 999 }),
    JSON.stringify({
      type: 'agentToolStart',
      id: 999,
      toolId: 't',
      status: 'Reading x',
      toolName: 'read',
    }),
    JSON.stringify({ type: 'agentStatus', id: 999, status: 'waiting' }),
    JSON.stringify({ type: 'agentToolPermission', id: 999 }),
    JSON.stringify({ type: 'agentToolsClear', id: 999 }),
  ];
  check.proxy.send(frames);
  await sleep(QUIET_MS);
  const after = await readLive(check.page);
  console.log(`[godot:check] live: ${frames.length} malformed and stale frames sent`);
  if (JSON.stringify(after) === JSON.stringify(before)) return [];
  return [
    `malformed or stale frames changed the office from ${JSON.stringify(before)} to ${JSON.stringify(after)}`,
  ];
}

/**
 * Holds the page's main thread past the client's stall limit, as a hidden
 * tab stops its main loop, while the server ends an agent's turn: the
 * transport must reopen and the office come back whole.
 */
async function checkStall(
  check: LiveCheck,
  expected: ExpectedAgents,
  areaAgent: number,
): Promise<string[]> {
  const { page, proxy, sessions } = check;
  const before = await readLive(page);
  const opens = proxy.opens;
  const since = proxy.frames.length;
  const stalled = page.evaluate((ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end);
  }, STALL_MS);
  sessions.endTurn(AREA_FOLDER);
  await proxy.waitForFrame(
    (m) => m.type === 'agentStatus' && m.id === areaAgent && m.status === 'waiting',
    since,
  );
  await stalled;
  const resumedAt = Date.now();
  expected.play(areaAgent, RESTING);
  try {
    const { at } = await waitForLive(
      page,
      (s) =>
        s.snapshots > (before?.snapshots ?? 0) &&
        proxy.opens > opens &&
        expected.mismatches(s, '').length === 0,
      RESYNC_TIMEOUT_MS,
    );
    console.log(
      `[godot:check] live: main thread held for ${STALL_MS / 1000} s, resynchronised ${at - resumedAt} ms after it ran again, transport reopened ${proxy.opens - opens} time(s)`,
    );
    return [];
  } catch {
    const state = await readLive(page);
    return [
      `stall: no resynchronisation ${RESYNC_TIMEOUT_MS} ms after the main thread ran again (transport reopened ${proxy.opens - opens} time(s))`,
      ...(state ? expected.mismatches(state, 'stall') : []),
    ];
  }
}

/**
 * Cuts the page off while the server drops one agent, adopts another and
 * puts a third to work, then lets it back: the client must show the
 * server's agents and only them, each once, the ghosts the server never
 * reported gone too.
 */
async function checkResync(
  check: LiveCheck,
  expected: ExpectedAgents,
  rules: SeatRules,
  savedAgent: number,
  areaAgent: number,
): Promise<string[]> {
  const { page, proxy, sessions } = check;
  const before = await readLive(page);
  const opens = proxy.opens;
  const since = proxy.frames.length;
  const droppedAt = Date.now();
  proxy.drop();
  sessions.remove(SAVED_FOLDER);
  sessions.startTool(AREA_FOLDER, TYPING_TOOL, { command: 'ls' });
  sessions.start(LATE_FOLDER);
  await proxy.waitForFrame((m) => m.type === 'agentClosed' && m.id === savedAgent, since);
  await proxy.waitForFrame((m) => m.type === 'agentToolStart' && m.id === areaAgent, since);
  const created = await proxy.waitForFrame((m) => m.type === 'agentCreated', since);
  await sleep(Math.max(0, droppedAt + OUTAGE_MS - Date.now()));
  const missed = proxy.frames.slice(since).filter((f) => f.deliveredAt === null).length;

  for (const id of expected.ids()) {
    if (id !== areaAgent) expected.leave(id);
  }
  expected.play(areaAgent, TYPING);
  const lateAgent = created.message.id as number;
  expected.join(
    lateAgent,
    created.message,
    rules.allowed(undefined, [], expected.takenSeats()),
    TYPING,
  );
  const restoredAt = Date.now();
  proxy.restore();
  try {
    const { state, at } = await waitForLive(
      page,
      (s) => s.snapshots > (before?.snapshots ?? 0) && expected.mismatches(s, '').length === 0,
      RESYNC_TIMEOUT_MS,
    );
    expected.settle(state);
    console.log(
      `[godot:check] live: cut off for ${Math.round((restoredAt - droppedAt) / 1000)} s, ${missed} server messages missed, resynchronised ${at - restoredAt} ms after the server was back, transport reopened ${proxy.opens - opens} time(s)`,
    );
    return [];
  } catch {
    const state = await readLive(page);
    return [
      `resynchronisation: not done ${RESYNC_TIMEOUT_MS} ms after the server was back`,
      ...(state ? expected.mismatches(state, 'resynchronisation') : []),
    ];
  }
}

/** Waits for the expected office, once the page has drawn it at all. */
async function expectSettled(
  check: LiveCheck,
  expected: ExpectedAgents,
  label: string,
): Promise<string[]> {
  try {
    const { state } = await waitForLive(
      check.page,
      (s) => expected.mismatches(s, label).length === 0,
      SERVER_TIMEOUT_MS,
    );
    expected.settle(state);
    console.log(`[godot:check] live: ${label}`);
    return [];
  } catch {
    const state = await readLive(check.page);
    return state ? expected.mismatches(state, label) : [`${label}: Godot published no live state`];
  }
}

/** Requires the expected office drawn within LATENCY_BUDGET_MS of `frame` reaching the page. */
async function expectChange(
  check: LiveCheck,
  expected: ExpectedAgents,
  frame: ServerFrame,
  label: string,
): Promise<string[]> {
  if (frame.deliveredAt === null)
    return [`${label}: the server's ${frame.message.type} never reached the page`];
  const deadline = frame.deliveredAt + LATENCY_BUDGET_MS;
  let state = await readLive(check.page);
  while (Date.now() < deadline && !(state && expected.mismatches(state, label).length === 0)) {
    await sleep(POLL_MS);
    state = await readLive(check.page);
  }
  const shownAt = Date.now();
  if (!state) return [`${label}: Godot published no live state`];
  const failures = expected.mismatches(state, label);
  if (failures.length > 0) {
    return [
      `${label}: not drawn within ${LATENCY_BUDGET_MS} ms of ${frame.message.type}`,
      ...failures,
    ];
  }
  expected.settle(state);
  console.log(
    `[godot:check] live: ${label}, drawn ${shownAt - frame.deliveredAt} ms after ${frame.message.type}`,
  );
  return [];
}

/**
 * Stops the frame clock (the cast check hook's first command does), then
 * compares the canvas with the reference office holding the characters the
 * cast reports, drawn from the sheets and hues the live state reports.
 */
async function compareLive(
  check: LiveCheck,
  agentSheets: string[],
  label: string,
): Promise<string[]> {
  const cast = await sendCommand(check.page, { op: 'advance', seconds: 0, steps: 1 });
  const live = await readLive(check.page);
  const liveIds = (live?.characters ?? []).map((c) => String(c.id)).sort();
  const castIds = cast.characters.map((c) => c.id).sort();
  if (JSON.stringify(liveIds) !== JSON.stringify(castIds)) {
    return [`${label}: the cast holds ${castIds.join(', ')}, the live state ${liveIds.join(', ')}`];
  }
  const characters = cast.characters.map((ch): ReferenceCharacter => {
    const drawn = live!.characters.find((c) => String(c.id) === ch.id)!;
    return {
      palette: agentSheets.indexOf(drawn.sheet),
      hueShift: drawn.hueShift,
      facing: ch.facing as Facing,
      animation: ch.animation as CharacterAnimationName,
      step: ch.step,
      point: { x: ch.point[0], y: ch.point[1] },
      position: { x: ch.position[0], y: ch.position[1] },
    };
  });
  return check.compare(label, characters);
}

async function readLive(page: Page): Promise<LiveState | null> {
  return page.evaluate(
    (hook) => ((globalThis as unknown as PageGlobals)[hook] as LiveState | undefined) ?? null,
    STATE_HOOK,
  );
}

async function waitForLive(
  page: Page,
  accept: (state: LiveState) => boolean,
  timeoutMs: number,
): Promise<{ state: LiveState; at: number }> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const state = await readLive(page);
    if (state && accept(state)) return { state, at: Date.now() };
    if (Date.now() > deadline) throw new Error(`the live state stayed ${JSON.stringify(state)}`);
    await sleep(POLL_MS);
  }
}

/**
 * The page's transport to /ws, run through the check: every frame forwarded
 * both ways, each server message noted with when it reached the page.
 */
export class TransportProxy {
  /** Every server message seen, each time the transport opened, in order. */
  readonly frames: ServerFrame[] = [];
  /** How many times the page's transport opened through to the server. */
  opens = 0;
  private page: WebSocketRoute | null = null;
  private upstream: WebSocketRoute | null = null;
  private isRefusing = false;

  attach(page: Page): Promise<void> {
    return page.routeWebSocket(/\/ws$/, (ws) => this.accept(ws));
  }

  /** Sends `frames` to the page as if the server had. */
  send(frames: Array<string | Buffer>): void {
    if (!this.page) throw new Error('the page is cut off');
    for (const frame of frames) this.page.send(frame);
  }

  /** Cuts the page off and refuses to reopen its transport, while the server side stays open to see what it misses. */
  drop(): void {
    this.isRefusing = true;
    const page = this.page;
    this.page = null;
    page?.close({ code: DROP_CLOSE_CODE, reason: 'dropped by godot:check' });
  }

  /** Lets the page's next transport through. */
  restore(): void {
    this.isRefusing = false;
  }

  /** The first server message from index `since` on that `accept` takes, waiting for it. */
  async waitForFrame(accept: (message: Message) => boolean, since: number): Promise<ServerFrame> {
    const deadline = Date.now() + SERVER_TIMEOUT_MS;
    for (;;) {
      const frame = this.frames.slice(since).find((f) => accept(f.message));
      if (frame) return frame;
      if (Date.now() > deadline) {
        throw new Error(`no such server message within ${SERVER_TIMEOUT_MS} ms`);
      }
      await sleep(POLL_MS);
    }
  }

  private accept(ws: WebSocketRoute): void {
    if (this.isRefusing) {
      ws.close({ code: REFUSE_CLOSE_CODE, reason: 'refused by godot:check' });
      return;
    }
    this.upstream?.close();
    this.opens++;
    const upstream = ws.connectToServer();
    this.page = ws;
    this.upstream = upstream;
    ws.onMessage((frame) => upstream.send(frame));
    // A close the page starts is passed on and finished here. The page side
    // the check drops itself keeps its server side open, to see what it misses.
    ws.onClose((code, reason) => {
      if (this.page !== ws) return;
      this.page = null;
      upstream.close();
      ws.close({ code, reason });
    });
    upstream.onClose((code, reason) => {
      if (this.page !== ws) return;
      this.page = null;
      ws.close({ code, reason });
    });
    upstream.onMessage((frame) => {
      const isDelivered = this.page === ws;
      if (isDelivered) ws.send(frame);
      this.frames.push({
        message: parseMessage(frame),
        deliveredAt: isDelivered ? Date.now() : null,
      });
    });
  }
}

function parseMessage(frame: string | Buffer): Message {
  try {
    const message: unknown = JSON.parse(frame.toString());
    return message && typeof message === 'object' ? (message as Message) : {};
  } catch {
    return {};
  }
}

/** omp session files under the server's HOME, written as a running omp writes them. */
export class OmpSessions {
  constructor(private readonly home: string) {}

  /** A session in /work/`folder`, its prompt sent, so the agent is busy. */
  start(folder: string): void {
    fs.mkdirSync(path.dirname(this.file(folder)), { recursive: true });
    fs.writeFileSync(
      this.file(folder),
      jsonl(
        { type: 'session', cwd: `/work/${folder}` },
        { type: 'message', message: { role: 'user' } },
      ),
    );
  }

  startTool(folder: string, toolName: string, args: object): void {
    fs.appendFileSync(
      this.file(folder),
      jsonl({
        type: 'custom',
        customType: 'tool_execution_start',
        data: { toolCallId: `${toolName}-${Date.now()}`, toolName, args },
      }),
    );
  }

  endTurn(folder: string): void {
    fs.appendFileSync(
      this.file(folder),
      jsonl({ type: 'message', message: { role: 'assistant', stopReason: 'stop' } }),
    );
  }

  /** Deletes the session's transcript, which orphans its agent. */
  remove(folder: string): void {
    fs.rmSync(this.file(folder));
  }

  private file(folder: string): string {
    return path.join(this.home, '.omp', 'agent', 'sessions', `-work-${folder}`, 'session.jsonl');
  }
}

function jsonl(...records: object[]): string {
  return records.map((record) => `${JSON.stringify(record)}\n`).join('');
}

/** The current client's seat rule for an agent that joins, from its own functions. */
class SeatRules {
  readonly seats: Map<string, Seat>;
  private readonly lounge: Set<string>;
  private readonly ctoOffice: Set<string>;
  /** Floor tiles no furniture blocks, as `col,row`. */
  private readonly walkable: Set<string>;

  constructor(private readonly layout: OfficeLayout) {
    this.seats = layoutToSeats(layout.furniture);
    this.lounge = computeRestSeats(this.seats, layout.furniture);
    const tileMap = layoutToTileMap(layout);
    const types = new Map(layout.furniture.map((f) => [f.uid, f.type]));
    const ctoSeatId = findCtoSeatId(this.seats, types);
    const ctoSeat = ctoSeatId ? this.seats.get(ctoSeatId) : undefined;
    this.ctoOffice = ctoSeat ? computeOfficeTiles(tileMap, ctoSeat) : new Set();
    this.walkable = new Set(
      getWalkableTiles(tileMap, getBlockedTiles(layout.furniture)).map((t) => `${t.col},${t.row}`),
    );
  }

  /** Desks an agent may be given, in seat order. */
  desks(): Seat[] {
    return this.agentSeats().filter((s) => !this.lounge.has(s.uid));
  }

  /** Every seat outside the CTO's office, in seat order. */
  agentSeats(): Seat[] {
    return [...this.seats.values()].filter((s) => !this.ctoOffice.has(`${s.seatCol},${s.seatRow}`));
  }

  /** The seats the current client may give an agent joining with `saved` and `areas` while `taken` are held. */
  allowed(saved: string | undefined, areas: string[], taken: Set<string>): Set<string> {
    const free = this.agentSeats().filter((s) => !taken.has(s.uid));
    const freeDesks = free.filter((s) => !this.lounge.has(s.uid));
    const freeLounge = free.filter((s) => this.lounge.has(s.uid));
    if (saved && free.some((s) => s.uid === saved)) {
      if (!this.lounge.has(saved) || freeDesks.length === 0) return new Set([saved]);
    }
    const pool = freeDesks.length > 0 ? freeDesks : freeLounge;
    const inAreas = pool.filter((s) => areas.includes(this.areaOf(s) ?? ''));
    const outsideAreas = pool.filter((s) => this.areaOf(s) === null);
    const picks = inAreas.length > 0 ? inAreas : outsideAreas.length > 0 ? outsideAreas : pool;
    return new Set(picks.map((s) => s.uid));
  }

  /**
   * The seats the current client may give each of `count` agents of no area
   * joining one after the other while `taken` are held: the free seats of the
   * class it has reached, desks before lounge seats and outside areas before in one,
   * then null for an agent no seat is left for.
   */
  allowedInTurn(taken: Set<string>, count: number): Array<Set<string> | null> {
    const free = this.agentSeats().filter((s) => !taken.has(s.uid));
    const classes = [false, true].flatMap((isLounge) =>
      [true, false].map((isOutsideAreas) =>
        free.filter(
          (s) =>
            this.lounge.has(s.uid) === isLounge && (this.areaOf(s) === null) === isOutsideAreas,
        ),
      ),
    );
    const turns = classes.flatMap((seats) => seats.map(() => new Set(seats.map((s) => s.uid))));
    return Array.from({ length: count }, (_, i) => turns[i] ?? null);
  }

  /** Whether an agent no seat is left for may stand on `tile`: a walkable floor tile outside the CTO's office. */
  isStandingTile([col, row]: Tile): boolean {
    return this.walkable.has(`${col},${row}`) && !this.ctoOffice.has(`${col},${row}`);
  }

  tileOf(seatId: string): Tile | null {
    const seat = this.seats.get(seatId);
    return seat ? [seat.seatCol, seat.seatRow] : null;
  }

  private areaOf(seat: Seat): string | null {
    return seatZone(seat.uid, this.seats, this.layout.areaTiles, this.layout.cols);
  }
}

/** What one agent's character must show. */
interface ExpectedAgent {
  /** The palette, or null for an agent the server sent none for. */
  palette: number | null;
  /** The sheets it may be drawn from: its palette's, or the current client's pick until it took one. */
  sheets: Set<string>;
  /** Its hue shift, or null for any hue shift the current client gives a repeated palette. */
  hueShift: number | null;
  /**
   * The seats it may sit on: the current client's choice when it joined,
   * then the one it took. Null for an agent that joined with every seat taken.
   */
  seats: Set<string> | null;
  animation: string;
}

/** The agents the office must draw, followed through the scenario. */
class ExpectedAgents {
  private readonly agents = new Map<number, ExpectedAgent>();

  constructor(
    private readonly agentSheets: string[],
    private readonly rules: SeatRules,
  ) {}

  join(id: number, look: Message, seats: Set<string> | null, animation: string): void {
    const palette = look.palette as number;
    this.agents.set(id, {
      palette,
      sheets: new Set([this.agentSheets[palette % this.agentSheets.length]]),
      hueShift: (look.hueShift as number | undefined) ?? 0,
      seats,
      animation,
    });
  }

  /**
   * An agent the server sent no palette for, drawn as the current client
   * picks one: a palette the fewest characters have, hue-shifted only once
   * every palette is taken.
   */
  joinWithoutPalette(id: number, seats: Set<string>, animation: string): void {
    const counts = this.agentSheets.map(() => 0);
    for (const agent of this.agents.values()) {
      if (agent.palette !== null) counts[agent.palette % counts.length]++;
    }
    const fewest = Math.min(...counts);
    this.agents.set(id, {
      palette: null,
      sheets: new Set(this.agentSheets.filter((_, palette) => counts[palette] === fewest)),
      hueShift: fewest === 0 ? 0 : null,
      seats,
      animation,
    });
  }

  leave(id: number): void {
    this.agents.delete(id);
  }

  play(id: number, animation: string): void {
    this.agents.get(id)!.animation = animation;
  }

  ids(): number[] {
    return [...this.agents.keys()];
  }

  /** The seats of the agents already settled. */
  takenSeats(): Set<string> {
    return new Set(
      [...this.agents.values()].flatMap((a) => (a.seats?.size === 1 ? [...a.seats] : [])),
    );
  }

  /** Pins each agent to the seat and the look it took. */
  settle(state: LiveState): void {
    for (const ch of state.characters) {
      const agent = this.agents.get(ch.id);
      if (!agent) continue;
      if (agent.seats && ch.seat) agent.seats = new Set([ch.seat]);
      if (agent.palette === null && agent.sheets.has(ch.sheet)) {
        agent.palette = this.agentSheets.indexOf(ch.sheet);
        agent.sheets = new Set([ch.sheet]);
        agent.hueShift = ch.hueShift;
      }
    }
  }

  mismatches(state: LiveState, label: string): string[] {
    const failures: string[] = [];
    const drawn = state.characters.map((c) => c.id);
    const twice = drawn.filter((id, i) => drawn.indexOf(id) !== i);
    if (twice.length > 0) failures.push(`${label}: ${twice.join(', ')} drawn twice`);
    const seats = state.characters.flatMap((c) => (c.seat ? [c.seat] : []));
    const shared = seats.filter((seat, i) => seats.indexOf(seat) !== i);
    if (shared.length > 0) failures.push(`${label}: seats ${shared.join(', ')} taken twice`);
    for (const id of drawn) {
      if (!this.agents.has(id))
        failures.push(`${label}: ${id} drawn, the server has no such agent here`);
    }
    for (const [id, agent] of this.agents) {
      const ch = state.characters.find((c) => c.id === id);
      if (!ch) {
        failures.push(`${label}: ${id} is not drawn`);
        continue;
      }
      const hueShiftMatches =
        agent.hueShift === null
          ? ch.hueShift >= HUE_SHIFT_MIN_DEG &&
            ch.hueShift < HUE_SHIFT_MIN_DEG + HUE_SHIFT_RANGE_DEG
          : ch.hueShift === agent.hueShift;
      if (!agent.sheets.has(ch.sheet) || !hueShiftMatches) {
        failures.push(
          `${label}: ${id} drawn from ${ch.sheet} at hue ${ch.hueShift}, expected one of ${[...agent.sheets].join(', ')} at ${agent.hueShift ?? 'a repeat hue shift'}`,
        );
      }
      if (ch.animation !== agent.animation) {
        failures.push(`${label}: ${id} plays ${ch.animation}, expected ${agent.animation}`);
      }
      failures.push(...this.placementMismatches(id, agent, ch, label));
    }
    return failures;
  }

  private placementMismatches(
    id: number,
    agent: ExpectedAgent,
    ch: LiveCharacter,
    label: string,
  ): string[] {
    if (!agent.seats) {
      if (ch.seat !== null || !this.rules.isStandingTile(ch.tile)) {
        return [
          `${label}: ${id} on seat ${ch.seat} at ${ch.tile}, expected standing on a walkable tile`,
        ];
      }
      return [];
    }
    if (!ch.seat || !agent.seats.has(ch.seat)) {
      return [`${label}: ${id} on seat ${ch.seat}, expected one of ${[...agent.seats].join(', ')}`];
    }
    const tile = this.rules.tileOf(ch.seat);
    if (JSON.stringify(ch.tile) !== JSON.stringify(tile)) {
      return [`${label}: ${id} on tile ${ch.tile}, its seat ${ch.seat} is on ${tile}`];
    }
    return [];
  }
}
