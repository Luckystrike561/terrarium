/**
 * The 3D office's live agents end to end, for `npm run godot:office3d`. The
 * page's /ws runs through the check's proxy, which sends agents and what
 * they do as the server would, and LiveCheckHook3D tells what the office
 * draws for them. Before any agent comes in, the CTO types at its desk in
 * the CTO's office, its PC on, and it never becomes one of the characters.
 * Then:
 *
 * - twenty agents join on the server's own machine and come in through the
 *   doorway of their room on the CTO's office's side, which fill four
 *   machine rooms of five workstations, walk the free floor of the office
 *   from room to room only through open doorways and without cutting a
 *   corner of furniture to the tile their seat is approached from, and sit
 *   down at a workstation each, typing, each workstation's PC on, the
 *   camera never under zoom 1;
 * - six of them, seated side by side, think, type and read at their
 *   workstations, wait for input and are done and walk to the break room,
 *   and are blocked on a permission and walk to the CTO's office: each plays
 *   what that is and shows that state's work icon, every icon stands out
 *   from the mint wall and the walnut floor, and they are saved at zooms 1,
 *   2 and 3 around where the six sat, each icon the same size in the frame
 *   at every zoom;
 * - agents join until the machine needs one more room than it has open: the
 *   room opens empty, joined to the floor plan by a doorway, and agents at
 *   work join on until three outnumber the workstations of the first four
 *   rooms, who come in through the new room's entrance and type at its
 *   workstations, the camera at zoom 1 throughout;
 * - those three and enough others leave for the roster to fit four rooms
 *   again, and the rooms nobody is in close;
 * - quota meters stand as jars on the break room's coffee machine, a hovered
 *   character shows its label, and wheeled in to the frame's corner, where
 *   most characters are off the frame, no icon, label or jar leaves it;
 *   every character is drawn with its far body at zoom 1 and its near one
 *   wheeled in;
 * - every agent leaves and the office is empty again.
 *
 * The machines and the rosters of one, eight, twenty-four and forty agents
 * run on a page of their own, whose view was never moved
 * (office3dMachines.ts, office3dRosters.ts).
 *
 * And on a page of its own, booted on a server whose snapshot already holds
 * the production roster's shape (twenty-four agents, every one done but the
 * last): the handshake carries no asset message ahead of the agents, the
 * page's boot record counts all of them applied and spawned, and once settled
 * the one at work types at a workstation and every other rests in the break
 * room.
 *
 * Every read of the office, in every step, fails the run the moment it draws
 * fewer characters than the roster it received. Frame times are sampled from
 * the page's own animation frames.
 */
import { setTimeout as sleep } from 'node:timers/promises';

import type { Page } from '@playwright/test';

import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import { CHARACTER_HIT_HALF_WIDTH } from '../../webview-ui/src/constants.js';
import { floorPlanFailures, type OfficeScene3D, viewFailures } from './office3dExpectations.js';
import {
  type Activity,
  CLIPS,
  ctoFailures,
  detailFailures,
  expectedClip,
  iconContrastFailures,
  type LiveCharacter3D,
  type LiveState3D,
  machineRooms,
  overlayFailures,
  PC_ON,
  placeFailures,
  settledFailures,
  trailFailures,
  type WorkState,
  WORKSTATION_POSE,
} from './office3dLiveExpectations.js';
import type { Message, TransportProxy } from './transportProxy.js';

const REQUEST_HOOK = '__terrariumOffice3dLive';
const STATE_HOOK = '__terrariumOffice3dLiveState';
/** How many agents the frame time is measured with on screen. */
export const AGENTS_ON_SCREEN = 20;
const FIRST_AGENT_ID = 9001;
/** The machine the server runs on, whose rooms the live run fills. */
export const LOCAL_MACHINE = 'local';
/** The workstations of a machine room: a machine opens another room once its agents outnumber them. */
export const DESKS_PER_ROOM = 5;
/** Agents at work past the first rooms' workstations, who take the next room's. */
const EXTRA_ROOM_AGENTS = 3;
const READING_TOOL = 'Read';
const WORKING_TOOL = 'Edit';
/** Walking in from an entrance to the farthest seat at 1.5 m a second, sitting, with room to spare. */
export const SETTLE_TIMEOUT_MS = 90_000;
const CHANGE_TIMEOUT_MS = 5_000;
const POLL_MS = 100;
/** How long the frame time is sampled for. */
export const FRAME_SAMPLE_MS = 5_000;
/** Wheel gestures are events more than the camera's 150 ms apart. */
const WHEEL_GESTURE_MS = 250;
const ZOOM_STEPS = 3;
/** The zooms the six work states are saved at. */
export const ICON_ZOOMS = [1, 2, 3];
const WORK_STATE_AGENTS = 6;
/** How far a work icon reaches from the top of its character's head, in frame px: its 3 px gap, its 13 px, and to its side. */
const ICON_REACH_PX = 16;

/** The page globals the check reaches, typed here because scripts compile without the DOM library. */
type PageGlobals = Record<string, unknown>;

/** What `office3d.gd` marks the page with at the end of its boot. */
export interface BootRecord {
  appliedAgents: number;
  spawnedCharacters: number;
}

/** A page booted on a server whose snapshot holds `agents` agents, the one in `workingFolder` at work, every other done. */
export interface BootRun {
  page: Page;
  proxy: TransportProxy;
  scene: OfficeScene3D;
  record: BootRecord;
  agents: number;
  workingFolder: string;
}

/** The handshake messages a client drawing from the office manifest's sheets asks the server to leave out. */
const ASSET_MESSAGES = [
  'characterSpritesLoaded',
  'petSpritesLoaded',
  'floorTilesLoaded',
  'wallTilesLoaded',
  'carpetTilesLoaded',
  'furnitureAssetsLoaded',
];

export interface FrameTimes {
  frames: number;
  medianMs: number;
  p95Ms: number;
}

export interface LiveRun {
  page: Page;
  proxy: TransportProxy;
  scene: OfficeScene3D;
  manifest: OfficeManifest;
  frame: { width: number; height: number };
  /** How many screen px a frame px spans. */
  stretch: number;
  /** Saves the canvas as the office's image. */
  screenshot: () => Promise<void>;
  /** Saves the canvas as `fileName` beside the office's image. */
  shoot: (fileName: string) => Promise<void>;
}

/** The live office as the page draws it, which never holds fewer characters than the roster it received. */
export async function readLive3D(page: Page): Promise<LiveState3D> {
  const live = await page.evaluate(
    ({ request, state }) => {
      const globals = globalThis as unknown as PageGlobals;
      (globals[request] as () => void)();
      return globals[state] as LiveState3D;
    },
    { request: REQUEST_HOOK, state: STATE_HOOK },
  );
  if (live.characters.length < live.roster) {
    throw new Error(
      `the office draws ${live.characters.length} characters for a roster of ${live.roster} agents`,
    );
  }
  return live;
}

export async function waitForLive3D(
  page: Page,
  accept: (state: LiveState3D) => boolean,
  timeoutMs: number,
  what: string,
): Promise<LiveState3D> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const state = await readLive3D(page);
    if (accept(state)) return state;
    if (Date.now() > deadline) {
      const moving = state.characters.filter((character) => character.moving).length;
      throw new Error(
        `${what} not within ${timeoutMs} ms: ${state.characters.length} characters, ${moving} moving, ${state.leaving} leaving`,
      );
    }
    await sleep(POLL_MS);
  }
}

/**
 * The page's animation frames over `durationMs`: how long each took. The
 * sampler runs as source text, since tsx would name its callbacks with a
 * helper the page does not have.
 */
export async function measureFrames(page: Page, durationMs = FRAME_SAMPLE_MS): Promise<FrameTimes> {
  const intervals = await page.evaluate<number[]>(`new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    const end = last + ${durationMs};
    const tick = (now) => {
      times.push(now - last);
      last = now;
      if (now < end) requestAnimationFrame(tick);
      else resolve(times);
    };
    requestAnimationFrame(tick);
  })`);
  intervals.sort((a, b) => a - b);
  const [medianMs, p95Ms] = [0.5, 0.95].map(
    (share) => Math.round(intervals[Math.floor(intervals.length * share)] * 10) / 10,
  );
  return { frames: intervals.length, medianMs, p95Ms };
}

export const settled = (count: number) => (state: LiveState3D) =>
  state.characters.length === count &&
  state.characters.every((c) => !c.moving) &&
  state.leaving === 0;

/** How many machine rooms a machine with `agents` agents has open: one at least, another for every five. */
export function roomsNeeded(agents: number): number {
  return Math.max(1, Math.ceil(agents / DESKS_PER_ROOM));
}

/** The camera's view in the shape `viewFailures` holds to the rules. */
export function viewOf(state: LiveState3D) {
  return { zoom: state.zoom, origin: state.origin, bounds: state.frameBounds };
}

/** A `floorsLoaded` message listing `machines`, as the server sends when its connections change. */
export function floorsMessage(machines: Array<{ id: string; name: string }>): string {
  return JSON.stringify({ type: 'floorsLoaded', floors: machines });
}

/**
 * The state once every PC shows what its agent does. A character's clip
 * changes a frame before the office turns its PC on, so a read the moment
 * everyone is settled may still see the last PC off: the one after the next
 * frame does not.
 */
async function withScreensAgreeing(run: LiveRun, state: LiveState3D): Promise<LiveState3D> {
  if (screenFailures(state, run.scene).length === 0) return state;
  try {
    return await waitForLive3D(
      run.page,
      (s) => screenFailures(s, run.scene).length === 0,
      CHANGE_TIMEOUT_MS,
      'every PC shown as its agent works',
    );
  } catch {
    return readLive3D(run.page);
  }
}

/**
 * Twenty agents in through the entrances of their rooms and seated, typing, and the
 * triangles the office then draws: all on the server's own machine, which
 * fills four rooms, or five on each of `machines`, a room each.
 */
export async function seatAgents(
  run: LiveRun,
  machines: string[] = [LOCAL_MACHINE],
): Promise<{ failures: string[]; ids: number[]; triangles: number }> {
  const ids = Array.from({ length: AGENTS_ON_SCREEN }, (_, index) => FIRST_AGENT_ID + index);
  const machineOf = (index: number) => machines[Math.floor((index * machines.length) / ids.length)];
  run.proxy.send([
    JSON.stringify({ type: 'providerCapabilities', providers: [{ readingTools: [READING_TOOL] }] }),
    ...ids.map((id, index) =>
      JSON.stringify({
        type: 'agentCreated',
        id,
        palette: index,
        folderName: `project-${index}`,
        machineId: machineOf(index),
      }),
    ),
  ]);
  const wanted = machines.reduce(
    (sum, machine) =>
      sum + roomsNeeded(ids.filter((_, index) => machineOf(index) === machine).length),
    0,
  );
  const settledState = await waitForLive3D(
    run.page,
    (s) => settled(ids.length)(s) && machineRooms(s).length === wanted,
    SETTLE_TIMEOUT_MS,
    `${ids.length} agents seated in ${wanted} rooms`,
  );
  const state = await withScreensAgreeing(run, settledState);
  const failures: string[] = [];
  for (const character of state.characters) {
    failures.push(...trailFailures(character, state, run.scene));
    failures.push(...settledFailures(character, 'typing'));
  }
  for (const room of machineRooms(state)) {
    const seated = state.characters.filter((c) => c.room === room.id).length;
    if (seated > room.desks)
      failures.push(`${seated} agents in room ${room.id}, ${room.desks} desks`);
  }
  failures.push(...placeFailures(state, run.scene));
  failures.push(...screenFailures(state, run.scene));
  failures.push(...ctoFailures(state, run.scene));
  failures.push(
    ...viewFailures('twenty agents', viewOf(state), run.frame, state.rooms, { fitted: true }),
  );
  return { failures: failures.map((f) => `seat: ${f}`), ids, triangles: state.triangles };
}

/**
 * Six agents seated side by side: one thinks, one types and one reads at
 * their workstations, one waits for input and one is done and both walk to
 * the break room, and one is blocked on a permission and walks to the CTO's
 * office.
 */
export async function changeActivities(run: LiveRun, ids: number[]): Promise<string[]> {
  const { group } = sideBySide((await readLive3D(run.page)).characters, run.frame);
  const where = centreOf(group);
  await dragView(run, run.frame.width / 2 - where[0], run.frame.height / 2 - where[1]);
  const moved = (await readLive3D(run.page)).characters.filter((c) =>
    group.some((member) => member.id === c.id),
  );
  const centre = centreOf(moved);
  const [thinker, typist, reader, waiter, asker, finisher] = group.map((c) => c.id);
  run.proxy.send([
    JSON.stringify({
      type: 'agentToolStart',
      id: typist,
      toolId: 'edit-1',
      status: 'Editing main.ts',
      toolName: WORKING_TOOL,
    }),
    JSON.stringify({
      type: 'agentToolStart',
      id: reader,
      toolId: 'read-1',
      status: 'Reading notes.md',
      toolName: READING_TOOL,
    }),
    JSON.stringify({
      type: 'agentToolStart',
      id: asker,
      toolId: 'edit-2',
      status: 'Editing main.ts',
      toolName: WORKING_TOOL,
    }),
    JSON.stringify({ type: 'agentToolPermission', id: asker }),
    JSON.stringify({ type: 'agentStatus', id: finisher, status: 'waiting' }),
    JSON.stringify({ type: 'agentStatus', id: waiter, status: 'waiting', awaitingInput: true }),
  ]);
  const expected: Record<number, { activity: Activity; icon: WorkState; zone?: string }> = {
    [thinker]: { activity: 'typing', icon: 'THINKING' },
    [typist]: { activity: 'typing', icon: 'TYPING' },
    [reader]: { activity: 'reading', icon: 'READING' },
    [waiter]: { activity: 'resting', icon: 'WAITING_FOR_INPUT', zone: 'breakRoom' },
    [asker]: { activity: 'permission', icon: 'BLOCKED', zone: 'ctoOffice' },
    [finisher]: { activity: 'resting', icon: 'DONE', zone: 'breakRoom' },
  };
  let state: LiveState3D;
  try {
    // The hook reads each icon from the roster when asked, but the clip only
    // once the character has walked to where its agent now belongs: wait for both.
    state = await waitForLive3D(
      run.page,
      (s) =>
        settled(ids.length)(s) &&
        Object.entries(expected).every(([id, want]) => {
          const character = s.characters.find((c) => c.id === Number(id));
          return (
            character?.icon?.state === want.icon &&
            character.clip === expectedClip(character, want.activity)
          );
        }),
      SETTLE_TIMEOUT_MS,
      'the six work states drawn and played where they belong',
    );
  } catch (error) {
    return [`activity: ${(error as Error).message}`];
  }
  const failures: string[] = [];
  for (const [id, want] of Object.entries(expected)) {
    const character = state.characters.find((c) => c.id === Number(id))!;
    failures.push(...settledFailures(character, want.activity));
    if (want.zone !== undefined && character.zone !== want.zone)
      failures.push(
        `agent ${id}: ${want.activity} in zone "${character.zone}", not "${want.zone}"`,
      );
  }
  failures.push(...placeFailures(state, run.scene));
  failures.push(...iconContrastFailures(state.iconPalette));
  failures.push(...overlayFailures('fitted view', state, run.frame));
  failures.push(...(await saveIcons(run, state, centre)));
  return failures.map((f) => `activity: ${f}`);
}

/**
 * The WORK_STATE_AGENTS characters whose heads lie closest together, among
 * those whose icons all stay whole in the frame wheeled in to the last of
 * ICON_ZOOMS around the middle of their heads' box once the view is dragged
 * to put that middle at the frame's.
 */
function sideBySide(
  characters: LiveCharacter3D[],
  frame: { width: number; height: number },
): { group: LiveCharacter3D[] } {
  const zoom = ICON_ZOOMS[ICON_ZOOMS.length - 1];
  let best: LiveCharacter3D[] | null = null;
  let bestSpread = Infinity;
  for (const middle of characters) {
    const distance = (c: LiveCharacter3D) =>
      Math.hypot(c.head[0] - middle.head[0], c.head[1] - middle.head[1]);
    const group = [...characters]
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, WORK_STATE_AGENTS);
    const spread = distance(group[group.length - 1]);
    const centre = centreOf(group);
    const fits = group.every(({ head }) => {
      const x = frame.width / 2 + (head[0] - centre[0]) * zoom;
      const y = frame.height / 2 + (head[1] - centre[1]) * zoom;
      return (
        x - ICON_REACH_PX >= 0 &&
        x + ICON_REACH_PX <= frame.width &&
        y - ICON_REACH_PX >= 0 &&
        y <= frame.height
      );
    });
    if (fits && spread < bestSpread) {
      best = group;
      bestSpread = spread;
    }
  }
  if (!best) throw new Error(`no ${WORK_STATE_AGENTS} agents whose icons all fit at zoom ${zoom}`);
  return { group: best };
}

/** The middle of the box the characters' heads lie in, in frame px. */
function centreOf(group: LiveCharacter3D[]): [number, number] {
  const [xs, ys] = [0, 1].map((axis) => group.map((c) => c.head[axis]));
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** How long a drag takes to land, and the events it is made of. */
const DRAG_STEPS = 12;
const DRAG_SETTLE_MS = 400;

/**
 * Drags the view by (`dx`, `dy`) frame px with the left button, as a user
 * scrolls it, and waits for the camera to have taken it.
 */
export async function dragView(run: LiveRun, dx: number, dy: number): Promise<void> {
  const [x, y] = [(run.frame.width / 2) * run.stretch, (run.frame.height / 2) * run.stretch];
  await run.page.mouse.move(x, y);
  await run.page.mouse.down();
  await run.page.mouse.move(x + dx * run.stretch, y + dy * run.stretch, { steps: DRAG_STEPS });
  await run.page.mouse.up();
  await sleep(DRAG_SETTLE_MS);
}

/**
 * Saves the six work states at each of ICON_ZOOMS, wheeled in around
 * `centre`, where the three at work still sit, the pointer then moved off
 * every character so no label covers them, and wheels back out around it,
 * back to the fitted view. Every icon keeps its fitted view's size.
 */
async function saveIcons(
  run: LiveRun,
  fitted: LiveState3D,
  centre: [number, number],
): Promise<string[]> {
  const failures: string[] = [];
  const sizes = new Map(fitted.characters.map((c) => [c.id, c.icon?.rect.slice(2).join(' × ')]));
  for (const zoom of ICON_ZOOMS) {
    if (zoom > ICON_ZOOMS[0]) {
      await run.page.mouse.move(centre[0] * run.stretch, centre[1] * run.stretch);
      await run.page.mouse.wheel(0, -100);
      await sleep(WHEEL_GESTURE_MS);
    }
    const zoomed = await waitForLive3D(
      run.page,
      (s) => s.zoom === zoom,
      CHANGE_TIMEOUT_MS,
      `zoom ${zoom}`,
    );
    const [x, y] = pointOffCharacters(zoomed, run.frame);
    await run.page.mouse.move(x * run.stretch, y * run.stretch);
    const state = await waitForLive3D(
      run.page,
      (s) => s.label === null,
      CHANGE_TIMEOUT_MS,
      `zoom ${zoom} without a label`,
    );
    await run.shoot(iconImage(zoom));
    for (const character of state.characters) {
      const size = character.icon?.rect.slice(2).join(' × ');
      if (size !== sizes.get(character.id))
        failures.push(
          `zoom ${zoom}: agent ${character.id}'s icon is ${size}, ${sizes.get(character.id)} at the fitted view`,
        );
    }
    failures.push(...overlayFailures(`zoom ${zoom}`, state, run.frame));
  }
  await run.page.mouse.move(centre[0] * run.stretch, centre[1] * run.stretch);
  for (let step = 1; step < ICON_ZOOMS.length; step++) {
    await run.page.mouse.wheel(0, 100);
    await sleep(WHEEL_GESTURE_MS);
  }
  await waitForLive3D(
    run.page,
    (s) => s.zoom === ICON_ZOOMS[0],
    CHANGE_TIMEOUT_MS,
    'back to the fitted view',
  );
  return failures;
}

/** The file the work icons are saved to at `zoom`, beside the office's image. */
export function iconImage(zoom: number): string {
  return `office3d-icons-zoom${zoom}.png`;
}

/** A corner of the frame no character's hit box (OfficeOverlays3D's, the current client's at zoom 1) covers, in frame px. */
function pointOffCharacters(
  state: LiveState3D,
  frame: { width: number; height: number },
): [number, number] {
  const halfWidth = CHARACTER_HIT_HALF_WIDTH * state.zoom;
  const corners: Array<[number, number]> = [
    [1, 1],
    [frame.width - 1, 1],
    [1, frame.height - 1],
    [frame.width - 1, frame.height - 1],
  ];
  const free = corners.find(([x, y]) =>
    state.characters.every(
      ({ feet, head }) => Math.abs(x - feet[0]) > halfWidth || y > feet[1] || y < head[1],
    ),
  );
  if (!free) throw new Error(`zoom ${state.zoom}: a character covers every corner of the frame`);
  return free;
}

/**
 * One agent joins and the machine needs one room more than it has open: the
 * room opens, empty, as the agent takes a free workstation of the rooms
 * before it. Then agents at work join until EXTRA_ROOM_AGENTS outnumber the
 * workstations of those rooms: they come in through the new room's entrance
 * and type at its workstations, the camera at zoom 1 throughout, the new room
 * one floor plan with the others.
 */
export async function growTheOffice(
  run: LiveRun,
  ids: number[],
): Promise<{ failures: string[]; ids: number[] }> {
  const before = await readLive3D(run.page);
  const rooms = machineRooms(before, LOCAL_MACHINE);
  const desks = rooms.reduce((sum, room) => sum + room.desks, 0);
  const atWork = before.characters.filter((c) => c.active && c.wait === 'NONE').length;
  const failures: string[] = [];
  if (rooms.length !== roomsNeeded(ids.length))
    failures.push(`${rooms.length} rooms open for ${ids.length} agents`);
  const first = FIRST_AGENT_ID + ids.length;
  run.proxy.send([JSON.stringify({ type: 'agentCreated', id: first, palette: ids.length })]);
  let all = [...ids, first];
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(all.length)(s) && machineRooms(s).length === roomsNeeded(all.length),
      SETTLE_TIMEOUT_MS,
      'the next room open',
    );
  } catch (error) {
    return { failures: [`grow: ${(error as Error).message}`], ids: all };
  }
  const opened = machineRooms(state, LOCAL_MACHINE).filter(
    (room) => !rooms.some((known) => known.id === room.id),
  );
  if (opened.length !== 1)
    failures.push(`${opened.length} rooms opened for the agent past ${ids.length}, not one`);
  if (state.characters.some((c) => opened.some((room) => room.id === c.room)))
    failures.push('an agent sits in the room that opened while workstations are free before it');
  failures.push(
    ...viewFailures('one room more', viewOf(state), run.frame, state.rooms, { fitted: false }),
    ...floorPlanFailures(state.rooms),
  );
  if (state.zoom !== 1) failures.push(`one room more, at zoom ${state.zoom}`);
  const joining = Array.from(
    { length: desks + EXTRA_ROOM_AGENTS - atWork - 1 },
    (_, index) => FIRST_AGENT_ID + all.length + index,
  );
  run.proxy.send(
    joining.map((id, index) =>
      JSON.stringify({ type: 'agentCreated', id, palette: all.length + index }),
    ),
  );
  all = [...all, ...joining];
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(all.length)(s) && machineRooms(s).length === roomsNeeded(all.length),
      SETTLE_TIMEOUT_MS,
      'every agent where it belongs in the rooms they need',
    );
  } catch (error) {
    return { failures: [...failures, `grow: ${(error as Error).message}`], ids: all };
  }
  state = await withScreensAgreeing(run, state);
  const known = new Set(rooms.map((room) => room.id));
  const inNewRooms = state.characters.filter((c) => !known.has(c.room) && c.zone === '');
  if (inNewRooms.length !== EXTRA_ROOM_AGENTS)
    failures.push(
      `${inNewRooms.length} agents in the new rooms, ${EXTRA_ROOM_AGENTS} at work past the first rooms' desks`,
    );
  for (const character of state.characters.filter((c) => [first, ...joining].includes(c.id))) {
    failures.push(...trailFailures(character, state, run.scene));
    failures.push(...settledFailures(character, 'typing'));
  }
  if (state.zoom !== 1)
    failures.push(`${machineRooms(state).length} rooms open, at zoom ${state.zoom}`);
  failures.push(
    ...viewFailures('the new rooms', viewOf(state), run.frame, state.rooms, { fitted: false }),
  );
  failures.push(...placeFailures(state, run.scene));
  failures.push(...screenFailures(state, run.scene));
  failures.push(...ctoFailures(state, run.scene));
  failures.push(...overlayFailures('the new rooms', state, run.frame));
  return { failures: failures.map((f) => `grow: ${f}`), ids: all };
}

/**
 * The agents in the rooms past the first four leave, and enough agents at
 * work in the others for the roster to fit four rooms again: they walk out,
 * and the rooms nobody is in close, the camera still at zoom 1.
 */
export async function shrinkTheOffice(
  run: LiveRun,
  ids: number[],
): Promise<{ failures: string[]; ids: number[] }> {
  const before = await readLive3D(run.page);
  const kept = roomsNeeded(AGENTS_ON_SCREEN);
  const late = new Set(
    machineRooms(before, LOCAL_MACHINE)
      .filter((room) => room.ordinal > kept)
      .map((room) => room.id),
  );
  const inLateRooms = before.characters.filter((c) => late.has(c.room)).map((c) => c.id);
  const typing = before.characters
    .filter((c) => !late.has(c.room) && c.clip === CLIPS.typing)
    .map((c) => c.id);
  const surplus = Math.max(ids.length - AGENTS_ON_SCREEN - inLateRooms.length, 0);
  const leaving = [...inLateRooms, ...typing.slice(0, surplus)];
  run.proxy.send(leaving.map((id) => JSON.stringify({ type: 'agentClosed', id })));
  const left = ids.filter((id) => !leaving.includes(id));
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(left.length)(s) && machineRooms(s).length === roomsNeeded(left.length),
      SETTLE_TIMEOUT_MS,
      'the rooms nobody is in closed',
    );
  } catch (error) {
    return { failures: [`shrink: ${(error as Error).message}`], ids: left };
  }
  state = await withScreensAgreeing(run, state);
  const failures: string[] = [];
  if (state.rooms.some((room) => late.has(room.id)))
    failures.push('a room an agent left is still open');
  if (state.zoom !== 1) failures.push(`${machineRooms(state).length} rooms at zoom ${state.zoom}`);
  failures.push(
    ...viewFailures('the rooms left', viewOf(state), run.frame, state.rooms, { fitted: false }),
  );
  failures.push(...placeFailures(state, run.scene));
  failures.push(...screenFailures(state, run.scene));
  return { failures: failures.map((f) => `shrink: ${f}`), ids: left };
}

/** Quota jars, a hovered label, and every overlay inside the frame wheeled in to its corner. */
export async function checkOverlays(run: LiveRun): Promise<string[]> {
  const now = Date.now();
  run.proxy.send([
    JSON.stringify({
      type: 'quotaUpdate',
      meters: [
        {
          id: 'claude:5h',
          providerId: 'claude',
          label: '5-hour window',
          usedFraction: 0.42,
          observedAt: now,
          stale: false,
        },
        {
          id: 'claude:7d',
          providerId: 'claude',
          label: 'Weekly',
          usedFraction: 0.91,
          observedAt: now,
          stale: false,
        },
      ],
    }),
  ]);
  const failures: string[] = [];
  let state = await waitForLive3D(
    run.page,
    (s) => s.jars.length === 2,
    CHANGE_TIMEOUT_MS,
    'two jars drawn',
  );
  const hovered = state.characters.find(
    (c) =>
      c.seat !== null &&
      c.feet[0] >= 0 &&
      c.feet[0] <= run.frame.width &&
      c.head[1] >= 0 &&
      c.feet[1] <= run.frame.height,
  );
  if (!hovered)
    return [`overlays: no seated character in the frame among ${state.characters.length}`];
  await run.page.mouse.move(
    hovered.feet[0] * run.stretch,
    ((hovered.feet[1] + hovered.head[1]) / 2) * run.stretch,
  );
  try {
    state = await waitForLive3D(
      run.page,
      (s) => s.label !== null,
      CHANGE_TIMEOUT_MS,
      'a label on hovering a character',
    );
  } catch (error) {
    failures.push((error as Error).message);
  }
  await run.screenshot();
  failures.push(...overlayFailures('fitted view', state, run.frame));
  failures.push(...detailFailures('fitted view', state));
  await run.page.mouse.move(1, 1);
  for (let step = 0; step < ZOOM_STEPS; step++) {
    await run.page.mouse.wheel(0, -100);
    await sleep(WHEEL_GESTURE_MS);
  }
  state = await waitForLive3D(
    run.page,
    (s) => s.zoom === 1 + ZOOM_STEPS,
    CHANGE_TIMEOUT_MS,
    `zoom ${1 + ZOOM_STEPS}`,
  );
  const offFrame = state.characters.filter(
    (c) =>
      c.feet[0] < 0 || c.feet[1] < 0 || c.feet[0] > run.frame.width || c.feet[1] > run.frame.height,
  ).length;
  if (offFrame === 0)
    failures.push(`zoom ${state.zoom}: no character off the frame, so nothing was clamped`);
  failures.push(...overlayFailures(`zoom ${state.zoom} at the corner`, state, run.frame));
  failures.push(...detailFailures(`zoom ${state.zoom}`, state));
  for (let step = 0; step < ZOOM_STEPS; step++) {
    await run.page.mouse.wheel(0, 100);
    await sleep(WHEEL_GESTURE_MS);
  }
  return failures.map((f) => `overlays: ${f}`);
}

/** Every agent leaves, and the office is empty, the CTO still at its desk. */
export async function emptyTheOffice(run: LiveRun, ids: number[]): Promise<string[]> {
  run.proxy.send(ids.map((id) => JSON.stringify({ type: 'agentClosed', id })));
  try {
    const state = await waitForLive3D(
      run.page,
      (s) => settled(0)(s) && machineRooms(s).length === 1,
      SETTLE_TIMEOUT_MS,
      'the office empty, one machine room open',
    );
    return ctoFailures(state, run.scene).map((f) => `empty: ${f}`);
  } catch (error) {
    return [`empty: ${(error as Error).message}`];
  }
}

/**
 * The page booted on a server whose snapshot held every agent before the
 * page opened: the handshake carried no asset message ahead of the agents,
 * the boot record counts every agent applied and a character spawned for
 * each, and once the office settles every one is drawn, the one at work
 * typing at a workstation and every other resting in the break room.
 */
export async function checkBoot(run: BootRun): Promise<string[]> {
  const failures: string[] = [];
  const delivered = run.proxy.frames.filter((f) => f.deliveredAt !== null).map((f) => f.message);
  const assets = delivered.filter((m) => ASSET_MESSAGES.includes(String(m.type)));
  if (assets.length > 0) {
    failures.push(`the handshake carried ${assets.map((m) => m.type).join(', ')}`);
  }
  const { appliedAgents, spawnedCharacters } = run.record;
  if (appliedAgents !== run.agents || spawnedCharacters !== run.agents) {
    failures.push(
      `${appliedAgents} agents applied and ${spawnedCharacters} characters spawned for a snapshot of ${run.agents}`,
    );
  }
  const working = workingAgentOf(delivered, run.workingFolder);
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) =>
        settled(run.agents)(s) &&
        s.characters.every((c) =>
          c.id === working ? c.pose === WORKSTATION_POSE : c.zone === 'breakRoom',
        ) &&
        placeFailures(s, run.scene).length === 0,
      SETTLE_TIMEOUT_MS,
      `${run.agents} agents drawn and settled where they belong`,
    );
  } catch (error) {
    return [...failures, (error as Error).message].map((f) => `boot: ${f}`);
  }
  failures.push(...placeFailures(state, run.scene));
  for (const character of state.characters) {
    failures.push(...settledFailures(character, character.id === working ? 'typing' : 'resting'));
  }
  if (state.characters.find((c) => c.id === working)?.pose !== WORKSTATION_POSE)
    failures.push(`agent ${working}, at work, is not at a workstation`);
  return failures.map((f) => `boot: ${f}`);
}

/** The id the snapshot among `messages` gives the agent working in `folder`. */
function workingAgentOf(messages: Message[], folder: string): number | undefined {
  const snapshot = messages.find((m) => m.type === 'existingAgents');
  const folders = (snapshot?.folderNames ?? {}) as Record<string, string>;
  const id = Object.keys(folders).find((key) => folders[key] === folder);
  return id === undefined ? undefined : Number(id);
}

/** Every workstation PC of every open room on exactly while an agent sits at it at work, the CTO's always. */
export function screenFailures(state: LiveState3D, scene: OfficeScene3D): string[] {
  const failures: string[] = [];
  const keyboards = workstationKeyboards(state, scene);
  const working = new Set(
    state.characters
      .filter((c) => !c.moving && (c.clip === CLIPS.typing || c.clip === CLIPS.reading))
      .map((c) => c.keyboard),
  );
  for (const [uid, screen] of Object.entries(state.screens)) {
    if (!keyboards.has(uid)) continue;
    if ((screen === PC_ON) !== working.has(uid))
      failures.push(
        `${uid} is ${screen} with ${working.has(uid) ? 'an' : 'no'} agent at work at it`,
      );
  }
  return failures;
}

/**
 * The PCs agents type at: the keyboards of the machine room the first frame
 * opened, named after every machine room open now, and any a character
 * types at. The CTO's own PC is never among them.
 */
function workstationKeyboards(state: LiveState3D, scene: OfficeScene3D): Set<string> {
  const template = scene.rooms.find((room) => room.model === 'machine_room');
  const keyboards = new Set(state.characters.map((c) => c.keyboard).filter((uid) => uid !== ''));
  if (!template) return keyboards;
  const prefix = `room-${template.id}/`;
  const names = template.seats
    .filter((seat) => seat.keyboard.startsWith(prefix))
    .map((seat) => seat.keyboard.slice(prefix.length));
  for (const room of machineRooms(state)) {
    for (const name of names) keyboards.add(`room-${room.id}/${name}`);
  }
  return keyboards;
}
