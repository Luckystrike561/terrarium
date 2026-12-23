/**
 * The 3D office with one, eight, twenty-four and forty agents, for
 * `npm run godot:office3d`: each roster joins an empty office, every agent
 * doing in turn what MIXED_ACTIVITIES says, and once every character has
 * reached where it belongs the office is held to the placement rules (the
 * CTO alone at its desk, an agent with a permission request the only one in
 * the CTO's office, the rest of the idle ones in the break room, only agents
 * at work at a workstation of their own machine's rooms), opens exactly the
 * machine rooms the roster needs (a room for every five agents, one at
 * least), every room one floor plan with the CTO's office, holds the camera
 * at zoom 1 on the CTO's office, every overlay in the frame,
 * and is saved as docs/architecture/img/office3d-roster-<n>.png. Then every
 * agent leaves before the next roster joins.
 */
import { floorPlanFailures, viewFailures } from './office3dExpectations.js';
import {
  type LiveRun,
  readLive3D,
  roomsNeeded,
  SETTLE_TIMEOUT_MS,
  settled,
  viewOf,
  waitForLive3D,
} from './office3dLive.js';
import {
  ctoFailures,
  type LiveState3D,
  machineRooms,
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
  run.proxy.send([
    JSON.stringify({ type: 'providerCapabilities', providers: [{ readingTools: [READING_TOOL] }] }),
  ]);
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
  const expectedRooms = roomsNeeded(size);
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) =>
        settled(size)(s) &&
        machineRooms(s).length === expectedRooms &&
        placeFailures(s, run.scene).length === 0,
      SETTLE_TIMEOUT_MS,
      `${size} agents where they belong`,
    );
  } catch (error) {
    const last = await readLive3D(run.page);
    return {
      summary: {},
      failures: [(error as Error).message, ...placeFailures(last, run.scene)],
    };
  }
  await run.page.mouse.move(1, 1);
  await run.shoot(rosterImage(size));
  const failures = [
    ...(state.zoom === 1 ? [] : [`the office at zoom ${state.zoom}`]),
    ...placeFailures(state, run.scene),
    ...ctoFailures(state, run.scene),
    ...viewFailures('the open rooms', viewOf(state), run.frame, state.rooms, { fitted: true }),
    ...floorPlanFailures(state.rooms),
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
      (s) => settled(0)(s) && machineRooms(s).length === 1,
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

/** Where the roster's agents ended up: machine rooms open, zoom, and agents by place. */
function summaryOf(state: LiveState3D): object {
  const count = (keep: (c: LiveState3D['characters'][number]) => boolean) =>
    state.characters.filter(keep).length;
  return {
    roomsOpen: machineRooms(state).length,
    zoom: Math.round(state.zoom * 1000) / 1000,
    atWorkstations: count((c) => c.pose === 'desk' && c.zone !== 'ctoOffice'),
    inCtoOffice: count((c) => c.zone === 'ctoOffice'),
    idleInBreakRoom: count((c) => c.zone === 'breakRoom' && c.pose !== 'desk'),
    inLobby: count((c) => c.zone === '' && c.spot !== null),
  };
}
