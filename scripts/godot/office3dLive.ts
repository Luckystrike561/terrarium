/**
 * The 3D office's live agents end to end, for `npm run godot:office3d`. The
 * page's /ws runs through the check's proxy, which sends agents and what
 * they do as the server would, and LiveCheckHook3D tells what the office
 * draws for them. Before any agent comes in, the CTO types at its desk in
 * the CTO's office, its PC on, and it never becomes one of the characters.
 * Then:
 *
 * - twenty agents join and come in at the door, walk the free floor without
 *   cutting a corner of furniture to the tile their seat is approached from,
 *   and sit down at a workstation each, typing, each workstation's PC on;
 * - six of them, seated side by side, think, type and read at their
 *   workstations, wait for input and are done and walk to the break room,
 *   and are blocked on a permission and walk to the CTO's office: each plays
 *   what that is and shows that state's work icon, every icon stands out
 *   from the mint wall and the walnut floor, and they are saved at zooms 1,
 *   2 and 3 around where the six sat, each icon the same size in the frame
 *   at every zoom;
 * - agents at work join until they outnumber the main room's workstations
 *   by three: the office opens an extra room and fits the camera to both,
 *   under zoom 1, and the three come in at the extra room's own door and
 *   type at its workstations;
 * - those three and enough others leave for the roster to fit the main
 *   room's workstations again: the three walk out at the extra room's door,
 *   which closes once they are gone, and the camera fits the main room at
 *   zoom 1 again;
 * - the server lists a second floor and two agents join on it: a second
 *   diorama stands over the first, each named by its plaque, the two type
 *   at the second floor's workstations, the camera frames the stack, and
 *   once they leave and the second floor goes the first is fitted at zoom 1
 *   again (office3dFloors.ts);
 * - quota meters stand as jars on the coffee machine, a hovered character
 *   shows its label, and wheeled in to the frame's corner, where most
 *   characters are off the frame, no icon, label or jar leaves it;
 *   every character is drawn with its far body at the fitted view and with
 *   its near one wheeled in;
 * - every agent leaves and the office is empty again.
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
import type { OfficeLayout } from '../../webview-ui/src/office/types.js';
import { framingFailures, type OfficeScene3D } from './office3dExpectations.js';
import {
  type Activity,
  CLIPS,
  ctoFailures,
  detailFailures,
  expectedClip,
  iconContrastFailures,
  type LiveCharacter3D,
  type LiveState3D,
  overlayFailures,
  PC_ON,
  placeFailures,
  settledFailures,
  trailFailures,
  walkableTiles,
  type WorkState,
  WORKSTATION_POSE,
  type Zones,
} from './office3dLiveExpectations.js';
import type { Message, TransportProxy } from './transportProxy.js';

const REQUEST_HOOK = '__terrariumOffice3dLive';
const STATE_HOOK = '__terrariumOffice3dLiveState';
/** How many agents the frame time is measured with on screen. */
export const AGENTS_ON_SCREEN = 20;
const FIRST_AGENT_ID = 9001;
/** Agents at work past the main room's workstations, who take the extra room's. */
const EXTRA_ROOM_AGENTS = 3;
const READING_TOOL = 'Read';
const WORKING_TOOL = 'Edit';
/** Walking in from the door to the farthest seat at 1.5 m a second, sitting, with room to spare. */
export const SETTLE_TIMEOUT_MS = 90_000;
const CHANGE_TIMEOUT_MS = 5_000;
const POLL_MS = 100;
/** How long the frame time is sampled for. */
export const FRAME_SAMPLE_MS = 5_000;
/** Wheel gestures are events more than the camera's 150 ms apart. */
const WHEEL_GESTURE_MS = 250;
const ZOOM_STEPS = 3;
/** Frame px the open rooms keep clear of the frame's edges at the fitted view. */
export const FRAME_MARGIN_PX = 4;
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
  layout: OfficeLayout;
  manifest: OfficeManifest;
  /** The main room's CTO's office and break room, as the current client bounds them. */
  zones: Zones;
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

/** The workstations of the main room an agent at work may be given. */
export function mainRoomDesks(scene: OfficeScene3D): number {
  return scene.seats.filter(
    (seat) => seat.pose === WORKSTATION_POSE && !seat.reserved && seat.approach !== null,
  ).length;
}

/** Twenty agents in at the door and seated, typing, and the triangles the office then draws. */
export async function seatAgents(
  run: LiveRun,
): Promise<{ failures: string[]; ids: number[]; triangles: number }> {
  const ids = Array.from({ length: AGENTS_ON_SCREEN }, (_, index) => FIRST_AGENT_ID + index);
  run.proxy.send([
    JSON.stringify({ type: 'providerCapabilities', providers: [{ readingTools: [READING_TOOL] }] }),
    ...ids.map((id, index) =>
      JSON.stringify({
        type: 'agentCreated',
        id,
        palette: index,
        folderName: `project-${index}`,
        machineId: 'local',
      }),
    ),
  ]);
  const state = await waitForLive3D(
    run.page,
    settled(ids.length),
    SETTLE_TIMEOUT_MS,
    `${ids.length} agents seated`,
  );
  const walkable = walkableTiles(run.layout, run.manifest);
  const failures: string[] = [];
  for (const character of state.characters) {
    failures.push(...trailFailures(character, state, run.scene, walkable));
    failures.push(...settledFailures(character, 'typing'));
  }
  failures.push(...placeFailures(state, run.scene, run.zones));
  failures.push(...screenFailures(state, run.scene));
  failures.push(...ctoFailures(state, run.scene));
  return { failures: failures.map((f) => `seat: ${f}`), ids, triangles: state.triangles };
}

/**
 * Six agents seated side by side: one thinks, one types and one reads at
 * their workstations, one waits for input and one is done and both walk to
 * the break room, and one is blocked on a permission and walks to the CTO's
 * office.
 */
export async function changeActivities(run: LiveRun, ids: number[]): Promise<string[]> {
  const { group, centre } = sideBySide((await readLive3D(run.page)).characters, run.frame);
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
  failures.push(...placeFailures(state, run.scene, run.zones));
  failures.push(...iconContrastFailures(state.iconPalette));
  failures.push(...overlayFailures('fitted view', state, run.frame));
  failures.push(...(await saveIcons(run, state, centre)));
  return failures.map((f) => `activity: ${f}`);
}

/**
 * The WORK_STATE_AGENTS characters whose heads lie closest together, among
 * those whose icons all stay whole in the frame wheeled in to the last of
 * ICON_ZOOMS around the group's centre, and that centre.
 */
function sideBySide(
  characters: LiveCharacter3D[],
  frame: { width: number; height: number },
): { group: LiveCharacter3D[]; centre: [number, number] } {
  const zoom = ICON_ZOOMS[ICON_ZOOMS.length - 1];
  let best: { group: LiveCharacter3D[]; centre: [number, number] } | null = null;
  let bestSpread = Infinity;
  for (const middle of characters) {
    const distance = (c: LiveCharacter3D) =>
      Math.hypot(c.head[0] - middle.head[0], c.head[1] - middle.head[1]);
    const group = [...characters]
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, WORK_STATE_AGENTS);
    const spread = distance(group[group.length - 1]);
    const centre = [0, 1].map(
      (axis) => group.reduce((sum, c) => sum + c.head[axis], 0) / group.length,
    ) as [number, number];
    const fits = group.every(({ head }) => {
      const x = centre[0] + (head[0] - centre[0]) * zoom;
      const y = centre[1] + (head[1] - centre[1]) * zoom;
      return (
        x - ICON_REACH_PX >= 0 &&
        x + ICON_REACH_PX <= frame.width &&
        y - ICON_REACH_PX >= 0 &&
        y <= frame.height
      );
    });
    if (fits && spread < bestSpread) {
      best = { group, centre };
      bestSpread = spread;
    }
  }
  if (!best) throw new Error(`no ${WORK_STATE_AGENTS} agents whose icons all fit at zoom ${zoom}`);
  return best;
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
 * Agents at work join until they outnumber the main room's workstations by
 * EXTRA_ROOM_AGENTS: an extra room opens, the camera fits both rooms under
 * zoom 1, and the agents past the main room's workstations come in at the
 * extra room's door and type at its workstations.
 */
export async function growTheOffice(
  run: LiveRun,
  ids: number[],
): Promise<{ failures: string[]; ids: number[] }> {
  const before = await readLive3D(run.page);
  const atWork = before.characters.filter((c) => c.active && c.wait === 'NONE').length;
  const joining = Array.from(
    { length: mainRoomDesks(run.scene) - atWork + EXTRA_ROOM_AGENTS },
    (_, index) => FIRST_AGENT_ID + ids.length + index,
  );
  run.proxy.send(
    joining.map((id, index) =>
      JSON.stringify({ type: 'agentCreated', id, palette: ids.length + index }),
    ),
  );
  const all = [...ids, ...joining];
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(all.length)(s) && s.rooms.length === 2,
      SETTLE_TIMEOUT_MS,
      'an extra room open and every agent where it belongs',
    );
  } catch (error) {
    return { failures: [`grow: ${(error as Error).message}`], ids: all };
  }
  const failures: string[] = [];
  const walkable = walkableTiles(run.layout, run.manifest);
  const inExtraRoom = state.characters.filter((c) => c.room === 1);
  if (inExtraRoom.length !== EXTRA_ROOM_AGENTS)
    failures.push(
      `${inExtraRoom.length} agents in the extra room, ${EXTRA_ROOM_AGENTS} at work past the main room's desks`,
    );
  for (const character of state.characters.filter((c) => joining.includes(c.id))) {
    failures.push(...trailFailures(character, state, run.scene, walkable));
    failures.push(...settledFailures(character, 'typing'));
  }
  if (state.zoom >= 1) failures.push(`two rooms open, fitted at zoom ${state.zoom}`);
  failures.push(...framingFailures('two rooms', state.frameBounds, run.frame, FRAME_MARGIN_PX));
  failures.push(...placeFailures(state, run.scene, run.zones));
  failures.push(...screenFailures(state, run.scene));
  failures.push(...ctoFailures(state, run.scene));
  failures.push(...overlayFailures('two rooms', state, run.frame));
  return { failures: failures.map((f) => `grow: ${f}`), ids: all };
}

/**
 * The extra room's agents leave, and enough agents at work in the main room
 * for the roster to fit its workstations: they walk out at the door of the
 * room they are in, the extra room closes once it is empty and the camera
 * fits the main room at zoom 1 again.
 */
export async function shrinkTheOffice(
  run: LiveRun,
  ids: number[],
): Promise<{ failures: string[]; ids: number[] }> {
  const before = await readLive3D(run.page);
  const inExtraRoom = before.characters.filter((c) => c.room === 1).map((c) => c.id);
  const typingInMain = before.characters
    .filter((c) => c.room === 0 && c.clip === CLIPS.typing)
    .map((c) => c.id);
  const surplus = Math.max(ids.length - mainRoomDesks(run.scene) - inExtraRoom.length, 0);
  const leaving = [...inExtraRoom, ...typingInMain.slice(0, surplus)];
  run.proxy.send(leaving.map((id) => JSON.stringify({ type: 'agentClosed', id })));
  const left = ids.filter((id) => !leaving.includes(id));
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(left.length)(s) && s.rooms.length === 1,
      SETTLE_TIMEOUT_MS,
      'the extra room closed once its agents left',
    );
  } catch (error) {
    return { failures: [`shrink: ${(error as Error).message}`], ids: left };
  }
  const failures: string[] = [];
  if (state.zoom !== 1) failures.push(`the main room alone fitted at zoom ${state.zoom}`);
  failures.push(...placeFailures(state, run.scene, run.zones));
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
  const hovered = state.characters.find((c) => c.feet[1] - c.head[1] > 0 && c.seat !== null);
  if (!hovered) return [`overlays: no seated character to hover among ${state.characters.length}`];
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
      (s) => settled(0)(s) && s.rooms.length === 1,
      SETTLE_TIMEOUT_MS,
      'the office empty',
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
        ),
      SETTLE_TIMEOUT_MS,
      `${run.agents} agents drawn and settled where they belong`,
    );
  } catch (error) {
    return [...failures, (error as Error).message].map((f) => `boot: ${f}`);
  }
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

/** Every PC of every open room on exactly while an agent sits at it at work, the CTO's always. */
export function screenFailures(state: LiveState3D, scene: OfficeScene3D): string[] {
  const failures: string[] = [];
  const ctoKeyboard = scene.seats.find((seat) => seat.id === scene.ctoSeat)?.keyboard ?? '';
  const keyboards = new Set([
    ...scene.seats.map((seat) => seat.keyboard),
    ...state.characters.map((c) => c.keyboard),
  ]);
  const working = new Set(
    state.characters
      .filter((c) => !c.moving && (c.clip === CLIPS.typing || c.clip === CLIPS.reading))
      .map((c) => c.keyboard),
  );
  for (const [uid, screen] of Object.entries(state.screens)) {
    if (uid === '' || uid === ctoKeyboard || !keyboards.has(uid)) continue;
    if ((screen === PC_ON) !== working.has(uid))
      failures.push(
        `${uid} is ${screen} with ${working.has(uid) ? 'an' : 'no'} agent at work at it`,
      );
  }
  return failures;
}
