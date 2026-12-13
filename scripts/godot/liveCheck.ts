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
 * pixel the current client's frames, each character with the status badge
 * and speech bubble the current client would draw over it. The overlays are
 * then held to the current client's in overlayCheck.
 */
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { Page } from '@playwright/test';

import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import type { OfficeLayout } from '../../webview-ui/src/office/types.js';
import { sendCommand } from './castCheck.js';
import {
  ExpectedAgents,
  HUE_SHIFT_MIN_DEG,
  HUE_SHIFT_RANGE_DEG,
  SeatRules,
} from './liveExpectations.js';
import { compareLive, type CompareFrame, readLive, waitForLive } from './liveState.js';
import type { Raster, ReferenceCharacter } from './officeReference.js';
import { OmpSessions } from './ompSessions.js';
import { checkOverlays, type View } from './overlayCheck.js';
import {
  type Message,
  POLL_MS,
  SERVER_TIMEOUT_MS,
  type ServerFrame,
  ServerWatch,
  type TransportProxy,
} from './transportProxy.js';

const LATENCY_BUDGET_MS = 2000;
/** The client retries at most RETRY_MAX_SEC (4 s) apart, then takes the whole handshake. */
const RESYNC_TIMEOUT_MS = 15_000;
/** Long enough cut off for the client's backoff to reach its cap. */
const OUTAGE_MS = 8000;
/** Past the client's STALL_RESYNC_MSEC (10 s), after which it reopens its transport. */
const STALL_MS = 11_000;
/** How long the office must stay as it was after the malformed frames. */
const QUIET_MS = 1000;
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
const READING_TOOL = 'read';
const TYPING_TOOL = 'bash';
const TYPING = 'typing';
const READING = 'reading';
const RESTING = 'rest';
const IDLE = 'idle';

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
  /** Any URL of the server, for a transport of the check's own beside the page's. */
  serverUrl: string;
  /** Compares the canvas, at the fitted view, with the reference office holding `characters`. */
  compare: CompareFrame;
  /** Compares the canvas, at the view the page shows, with the reference office holding `characters`. */
  compareView: CompareFrame;
  /** The reference office holding `characters` at `view`, as the comparisons render it, or null for an office drawn with no reference canvas. */
  render: ((view: View, characters: readonly ReferenceCharacter[]) => Raster) | null;
  /** The view the page last published. */
  readView(): Promise<View | null>;
  /** The page's viewport, in browser px, and how many of them a Godot frame pixel spans there. */
  viewport: { width: number; height: number; stretch: number };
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
  const rules = new SeatRules(check.plan.layout);
  const agentSheets = check.manifest.characters.sheets
    .filter((s) => s.role === 'agent')
    .map((s) => s.id);
  const expected = new ExpectedAgents(agentSheets, rules);
  const { savedAgent, areaAgent, failures } = await checkJoinsAndActivity(check, expected, rules);
  failures.push(...(await checkMalformedFrames(check, savedAgent, areaAgent)));
  failures.push(...(await checkUnreportedAgents(check, expected, rules, agentSheets)));
  failures.push(
    ...(await expectServerChange(
      check,
      expected,
      'agent ends its turn after the bad frames',
      () => {
        check.sessions.endTurn(SAVED_FOLDER);
        expected.endTurn(savedAgent, RESTING);
      },
      (m) => m.type === 'agentStatus' && m.id === savedAgent && m.status === 'waiting',
    )),
  );
  failures.push(...(await checkResync(check, expected, rules, savedAgent, areaAgent)));
  failures.push(...(await compareLiveAtFit(check, expected, agentSheets, 'live: resynchronised')));
  failures.push(...(await checkStall(check, expected, areaAgent)));
  failures.push(
    ...(await expectServerChange(
      check,
      expected,
      'agent gone from the server',
      () => {
        check.sessions.remove(AREA_FOLDER);
        expected.leave(areaAgent);
      },
      (m) => m.type === 'agentClosed' && m.id === areaAgent,
    )),
  );
  failures.push(...(await compareLiveAtFit(check, expected, agentSheets, 'live: an agent left')));
  failures.push(...(await checkOverlays(check, expected, agentSheets)));
  return failures;
}

async function compareLiveAtFit(
  check: LiveCheck,
  expected: ExpectedAgents,
  agentSheets: string[],
  label: string,
): Promise<string[]> {
  const { failures } = await compareLive(check.page, check.compare, expected, agentSheets, label);
  return failures;
}

/**
 * The agent there before the page, on its saved seat, then one joining in
 * its area, one starting to read and one ending its turn.
 */
async function checkJoinsAndActivity(
  check: LiveCheck,
  expected: ExpectedAgents,
  rules: SeatRules,
): Promise<{ savedAgent: number; areaAgent: number; failures: string[] }> {
  const { page, proxy, sessions } = check;
  const snapshot = await proxy.waitForFrame((m) => m.type === 'existingAgents', 0);
  const savedAgent = (snapshot.message.agents as number[])[0];
  const savedMeta = (snapshot.message.agentMeta as Record<string, Message>)[String(savedAgent)];
  expected.join(
    savedAgent,
    savedMeta,
    rules.allowed(check.plan.savedSeatId, [], expected.takenSeats()),
    TYPING,
  );
  const failures = await expectSettled(
    check,
    expected,
    'agent there before the page, on its saved seat',
  );
  await sendCommand(page, { op: 'advance', seconds: 0, steps: 1 });

  const since = proxy.frames.length;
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

  failures.push(
    ...(await expectServerChange(
      check,
      expected,
      'agent starts reading',
      () => {
        sessions.startTool(SAVED_FOLDER, READING_TOOL, { path: '/work/saved/PLAN.md' });
        expected.startTool(savedAgent, READING);
      },
      (m) => m.type === 'agentToolStart' && m.id === savedAgent,
    )),
  );
  failures.push(
    ...(await expectServerChange(
      check,
      expected,
      'agent ends its turn',
      () => {
        sessions.endTurn(AREA_FOLDER);
        expected.endTurn(areaAgent, RESTING);
      },
      (m) => m.type === 'agentStatus' && m.id === areaAgent && m.status === 'waiting',
    )),
  );
  return { savedAgent, areaAgent, failures };
}

/**
 * Agents the server never reports, sent straight to the page: one with no
 * palette, then one on another floor and enough on this floor to take every
 * seat left and STANDING_GHOSTS more.
 */
async function checkUnreportedAgents(
  check: LiveCheck,
  expected: ExpectedAgents,
  rules: SeatRules,
  agentSheets: string[],
): Promise<string[]> {
  const { proxy } = check;
  proxy.send([
    JSON.stringify({ type: 'agentCreated', folderName: 'unpainted', ...UNPAINTED_AGENT }),
  ]);
  const unpaintedAt = Date.now();
  expected.joinWithoutPalette(
    UNPAINTED_AGENT.id,
    rules.allowed(undefined, [], expected.takenSeats()),
    TYPING,
  );
  const failures = await expectChange(
    check,
    expected,
    { message: { type: 'agentCreated' }, deliveredAt: unpaintedAt },
    'an agent the server sent no palette for',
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
  const everySeat = `live: every seat taken, ${STANDING_GHOSTS} standing, ${hueShifted} hue-shifted`;
  const compared = await compareLive(check.page, check.compare, expected, agentSheets, everySeat);
  failures.push(...compared.failures);
  failures.push(...(await checkOverlaysOverFurniture(check, compared.characters, everySeat)));
  return failures;
}

/** Acts on the server through `act`, then expects the message `accept` takes drawn as `expected` holds. */
async function expectServerChange(
  check: LiveCheck,
  expected: ExpectedAgents,
  label: string,
  act: () => void,
  accept: (message: Message) => boolean,
): Promise<string[]> {
  const since = check.proxy.frames.length;
  act();
  return expectChange(check, expected, await check.proxy.waitForFrame(accept, since), label);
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
    JSON.stringify({ type: 'agentToolDone', id: areaAgent, toolId: 7 }),
    JSON.stringify({ type: 'agentTeamInfo', id: areaAgent, isTeamLead: 'yes' }),
    JSON.stringify({ type: 'agentTeamInfo', id: areaAgent, agentName: 3 }),
    JSON.stringify({
      type: 'agentContextUsage',
      id: areaAgent,
      contextTokens: '9000',
      maxContextTokens: 200000,
    }),
    JSON.stringify({
      type: 'agentContextUsage',
      id: areaAgent,
      contextTokens: 9000,
      maxContextTokens: 0,
    }),
    JSON.stringify({ type: 'agentInfo', id: areaAgent, task: 42 }),
    JSON.stringify({ type: 'agentInfo', id: areaAgent, name: null }),
    JSON.stringify({ type: 'quotaUpdate', meters: 'full' }),
    JSON.stringify({
      type: 'quotaUpdate',
      meters: [{ id: 'q', providerId: 'p', label: 'Q', observedAt: 1, stale: 'no' }],
    }),
    JSON.stringify({
      type: 'quotaUpdate',
      meters: [
        { id: 'q', providerId: 'p', label: 'Q', observedAt: 1, stale: false, unit: 'beans' },
      ],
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
    JSON.stringify({ type: 'agentToolDone', id: 999, toolId: 't' }),
    JSON.stringify({ type: 'agentTeamInfo', id: 999, isTeamLead: true }),
    JSON.stringify({ type: 'agentContextUsage', id: 999, contextTokens: 1, maxContextTokens: 2 }),
    JSON.stringify({ type: 'agentInfo', id: 999, task: 'ghost work' }),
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
  const server = await ServerWatch.open(check.serverUrl);
  let isHeld = true;
  const held = page
    .evaluate((ms) => {
      const end = Date.now() + ms;
      while (Date.now() < end);
    }, STALL_MS)
    .then(() => {
      isHeld = false;
    });
  sessions.endTurn(AREA_FOLDER);
  try {
    await server.waitForMessage(
      (m) => m.type === 'agentStatus' && m.id === areaAgent && m.status === 'waiting',
    );
  } finally {
    server.close();
  }
  if (!isHeld) return ['stall: the server ended the turn only after the main thread ran again'];
  await held;
  const resumedAt = Date.now();
  expected.resetActivity(areaAgent);
  expected.endTurn(areaAgent, RESTING);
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
  expected.resetActivity(areaAgent);
  expected.startTool(areaAgent, TYPING);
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
 * Requires some overlay drawn over a wall or furniture at `label`'s fitted
 * view, which the comparison then proves the client draws on top, as the
 * current client does.
 */
async function checkOverlaysOverFurniture(
  check: LiveCheck,
  characters: readonly ReferenceCharacter[],
  label: string,
): Promise<string[]> {
  if (!check.render) {
    console.log(
      `[godot:check] ${label}: no reference canvas to find overlays over walls and furniture in`,
    );
    return [];
  }
  const view = await check.readView();
  if (!view) return [`${label}: Godot never published its view`];
  const covered = check.render(view, characters).overlayOverFurniture;
  console.log(`[godot:check] ${label}: ${covered} overlay pixels over walls and furniture`);
  return covered > 0
    ? []
    : [`${label}: no overlay lies over a wall or furniture to prove it on top`];
}
