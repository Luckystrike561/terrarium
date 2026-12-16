/**
 * The 3D office with one, eight, twenty-four and forty agents, for
 * `npm run godot:office3d`: each roster joins an empty office, every agent
 * doing in turn what MIXED_ACTIVITIES says, and once every character has
 * reached where it belongs the office is held to the placement rules (the
 * CTO alone at its desk, an agent with a permission request the only one in
 * the CTO's office, the rest of the idle ones in the break room, only agents
 * at work at a workstation), opens exactly the rooms the roster needs, frames
 * them whole, and is saved as docs/architecture/img/office3d-roster-<n>.png.
 * Then every agent leaves before the next roster joins.
 */
import { framingFailures } from './office3dExpectations.js';
import {
  FRAME_MARGIN_PX,
  type LiveRun,
  mainRoomDesks,
  readLive3D,
  SETTLE_TIMEOUT_MS,
  settled,
  waitForLive3D,
} from './office3dLive.js';
import {
  ctoFailures,
  type LiveState3D,
  overlayFailures,
  placeFailures,
  settledFailures,
} from './office3dLiveExpectations.js';

export const ROSTER_SIZES = [1, 8, 24, 40];
const FIRST_ROSTER_ID = 7001;
const READING_TOOL = 'Read';
const WORKING_TOOL = 'Edit';
/** What the agents of a roster do, in turn: mostly at work, as a working day's office is. */
const MIXED_ACTIVITIES = ['work', 'work', 'read', 'done', 'work', 'permission', 'input'] as const;
type Activity = (typeof MIXED_ACTIVITIES)[number];

export function rosterImage(size: number): string {
  return `office3d-roster-${size}.png`;
}

/** Every roster of ROSTER_SIZES in turn, held to the rules and saved. */
export async function proveRosters(run: LiveRun): Promise<{ summary: object; failures: string[] }> {
  const failures: string[] = [];
  const summary: Record<string, object> = {};
  for (const size of ROSTER_SIZES) {
    const proof = await proveRoster(run, size);
    failures.push(...proof.failures.map((f) => `roster of ${size}: ${f}`));
    summary[size] = proof.summary;
  }
  return { summary, failures };
}

async function proveRoster(
  run: LiveRun,
  size: number,
): Promise<{ summary: object; failures: string[] }> {
  const ids = Array.from({ length: size }, (_, index) => FIRST_ROSTER_ID + index);
  run.proxy.send(
    ids.flatMap((id, index) => [
      JSON.stringify({ type: 'agentCreated', id, palette: index, folderName: `team-${index}` }),
      ...doing(id, MIXED_ACTIVITIES[index % MIXED_ACTIVITIES.length]),
    ]),
  );
  const expectedRooms = size > mainRoomDesks(run.scene) ? 2 : 1;
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) =>
        settled(size)(s) &&
        s.rooms.length === expectedRooms &&
        placeFailures(s, run.scene, run.zones).length === 0,
      SETTLE_TIMEOUT_MS,
      `${size} agents where they belong`,
    );
  } catch (error) {
    const last = await readLive3D(run.page);
    return {
      summary: {},
      failures: [(error as Error).message, ...placeFailures(last, run.scene, run.zones)],
    };
  }
  await run.page.mouse.move(1, 1);
  await run.shoot(rosterImage(size));
  const failures = [
    ...placeFailures(state, run.scene, run.zones),
    ...ctoFailures(state, run.scene),
    ...framingFailures('the open rooms', state.frameBounds, run.frame, FRAME_MARGIN_PX),
    ...overlayFailures('the fitted view', state, run.frame),
  ];
  for (const [index, id] of ids.entries()) {
    const character = state.characters.find((c) => c.id === id)!;
    failures.push(
      ...settledFailures(
        character,
        clipActivity(MIXED_ACTIVITIES[index % MIXED_ACTIVITIES.length]),
      ),
    );
  }
  run.proxy.send(ids.map((id) => JSON.stringify({ type: 'agentClosed', id })));
  try {
    await waitForLive3D(
      run.page,
      (s) => settled(0)(s) && s.rooms.length === 1,
      SETTLE_TIMEOUT_MS,
      'the office empty again',
    );
  } catch (error) {
    failures.push((error as Error).message);
  }
  return { summary: summaryOf(state), failures };
}

function doing(id: number, activity: Activity): string[] {
  const editing = {
    type: 'agentToolStart',
    id,
    toolId: `edit-${id}`,
    status: 'Editing',
    toolName: WORKING_TOOL,
  };
  switch (activity) {
    case 'read':
      return [
        JSON.stringify({
          ...editing,
          toolId: `read-${id}`,
          status: 'Reading',
          toolName: READING_TOOL,
        }),
      ];
    case 'done':
      return [JSON.stringify({ type: 'agentStatus', id, status: 'waiting' })];
    case 'input':
      return [JSON.stringify({ type: 'agentStatus', id, status: 'waiting', awaitingInput: true })];
    case 'permission':
      return [JSON.stringify(editing), JSON.stringify({ type: 'agentToolPermission', id })];
    case 'work':
      return [JSON.stringify(editing)];
  }
}

function clipActivity(activity: Activity): 'typing' | 'reading' | 'permission' | 'resting' {
  switch (activity) {
    case 'work':
      return 'typing';
    case 'read':
      return 'reading';
    case 'permission':
      return 'permission';
    case 'done':
    case 'input':
      return 'resting';
  }
}

/** Where the roster's agents ended up: rooms open, zoom, and agents by room and zone. */
function summaryOf(state: LiveState3D): object {
  const count = (keep: (c: LiveState3D['characters'][number]) => boolean) =>
    state.characters.filter(keep).length;
  return {
    rooms: state.rooms.length,
    zoom: Math.round(state.zoom * 1000) / 1000,
    atWorkstations: count((c) => c.pose === 'desk' && c.zone !== 'ctoOffice'),
    inExtraRooms: count((c) => c.room > 0),
    inCtoOffice: count((c) => c.zone === 'ctoOffice'),
    idleInBreakRoom: count((c) => c.zone === 'breakRoom' && c.pose !== 'desk'),
    elsewhere: count((c) => c.room === 0 && c.zone === '' && c.pose !== 'desk'),
  };
}
