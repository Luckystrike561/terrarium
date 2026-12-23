/**
 * The 3D office's machines in the live run of `npm run godot:office3d`. The
 * server lists three machines (its own, `terrarium`, then `omarchy` and
 * `work`, reached through connections) and agents join on each, some of
 * them done: every machine has the rooms its agents need, a room for every
 * five of them and one at least, named by its plaque (`omarchy`, then
 * `omarchy 2`) in the machine's colour, the agents at work sit only at
 * workstations of their own machine's rooms, and the idle ones wait in the
 * break room every machine shares. Every room is one floor plan with the
 * CTO's office, which then has a room beyond each of its four doors: the
 * view the camera fitted, at zoom 1, is saved as office3d-plan.png. The view
 * is then dragged, as a user would, until both of omarchy's rooms are in the
 * frame, its second joined to its first by a doorway, saved as
 * office3d-plan-overflow.png, and until two machine plaques and the break
 * room with its idle agents are, saved as office3d-machines.png. Then the
 * agents leave, the server lists its own machine alone again, and the rooms
 * of the others close.
 */
import {
  type Doorway3D,
  floorPlanFailures,
  type FrameBounds,
  framePoint,
  viewFailures,
} from './office3dExpectations.js';
import {
  dragView,
  floorsMessage,
  type LiveRun,
  LOCAL_MACHINE,
  readLive3D,
  roomsNeeded,
  SETTLE_TIMEOUT_MS,
  settled,
  viewOf,
  waitForLive3D,
} from './office3dLive.js';
import {
  ctoFailures,
  type LiveRoom3D,
  type LiveState3D,
  machineRooms,
  overlayFailures,
  placeFailures,
  type Rgb,
  settledFailures,
  WORKSTATION_POSE,
} from './office3dLiveExpectations.js';

export const PLAN_IMAGE = 'office3d-plan.png';
export const PLAN_OVERFLOW_IMAGE = 'office3d-plan-overflow.png';
export const MACHINES_IMAGE = 'office3d-machines.png';
/** The machine whose agents need a second room. */
const OVERFLOWING_MACHINE = 'machine-omarchy';

interface MachineSpec {
  id: string;
  name: string;
  colour: Rgb;
  agents: number;
  /** How many of the agents are done, waiting in the break room. */
  idle: number;
}

/** The machines the server lists, in its order, with the colours the machines the operator knows by name keep. */
const MACHINES: MachineSpec[] = [
  { id: LOCAL_MACHINE, name: 'terrarium', colour: [0x4d, 0xc5, 0xb3], agents: 2, idle: 0 },
  { id: 'machine-omarchy', name: 'omarchy', colour: [0xc9, 0x8e, 0x5d], agents: 6, idle: 2 },
  { id: 'machine-work', name: 'work', colour: [0x62, 0x5b, 0xa8], agents: 2, idle: 1 },
];
const FIRST_MACHINE_AGENT_ID = 8001;
/** Where a room's plaque stands: its back wall's top, centred along it, and how high its board's middle is. */
const PLAQUE_COLUMN = 5;
const PLAQUE_ROW = 0.5;
const PLAQUE_HEIGHT_M = 2.4;
/** The break room's middle tile. */
const BREAK_ROOM_MIDDLE: [number, number] = [5, 4];
/** Frame px to spare around what a panned view must show. */
const PAN_MARGIN_PX = 12;
/** A doorway's opening, floor to lintel. */
const DOORWAY_HEIGHT_M = 1.85;
const PAN_ATTEMPTS = 4;
/** Half the plaque's board, in tiles along the back wall. */
const PLAQUE_HALF_WIDTH_TILES = 2;
const PLAQUE_NAME = (name: string, ordinal: number) =>
  ordinal === 1 ? name : `${name} ${ordinal}`;

/** Three machines with their agents, the floor plan they make saved as it was fitted and panned to the overflowing machine's rooms, the view then panned to two plaques and the break room, then the local machine alone again. */
export async function showMachines(run: LiveRun): Promise<string[]> {
  const ids = new Map<string, number[]>();
  let next = FIRST_MACHINE_AGENT_ID;
  const messages = [floorsMessage(MACHINES.map(({ id, name }) => ({ id, name })))];
  for (const machine of MACHINES) {
    const own = Array.from({ length: machine.agents }, () => next++);
    ids.set(machine.id, own);
    own.forEach((id, index) => {
      messages.push(
        JSON.stringify({
          type: 'agentCreated',
          id,
          palette: id,
          folderName: `${machine.name}-${index}`,
          machineId: machine.id,
        }),
      );
      if (index < machine.idle)
        messages.push(JSON.stringify({ type: 'agentStatus', id, status: 'waiting' }));
    });
  }
  run.proxy.send(messages);
  const everyone = [...ids.values()].flat();
  const wantedRooms = MACHINES.reduce((sum, machine) => sum + roomsNeeded(machine.agents), 0);
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(everyone.length)(s) && machineRooms(s).length === wantedRooms,
      SETTLE_TIMEOUT_MS,
      `${MACHINES.length} machines with ${everyone.length} agents in ${wantedRooms} rooms`,
    );
  } catch (error) {
    return [`machines: ${(error as Error).message}`];
  }
  const failures = machineFailures(state, ids);
  failures.push(
    ...placeFailures(state, run.scene),
    ...ctoFailures(state, run.scene),
    ...floorPlanFailures(state.rooms),
    ...viewFailures('the floor plan', viewOf(state), run.frame, state.rooms, { fitted: true }),
  );
  if (state.zoom !== 1) failures.push(`the floor plan, at zoom ${state.zoom}`);
  const overflowing = machineRooms(state, OVERFLOWING_MACHINE);
  if (overflowing.length > 1 && joiningDoorways(overflowing).length === 0)
    failures.push("no doorway joins the overflowing machine's rooms");
  await run.page.mouse.move(1, 1);
  await run.shoot(PLAN_IMAGE);
  const overflow = await panTo(run, state, overflowPoints, "the overflowing machine's rooms");
  failures.push(...overflow.failures);
  await run.page.mouse.move(1, 1);
  await run.shoot(PLAN_OVERFLOW_IMAGE);
  const panned = await panTo(run, overflow.state, pointsToShow, 'the plaques and the break room');
  failures.push(...panned.failures);
  await run.page.mouse.move(1, 1);
  await run.shoot(MACHINES_IMAGE);
  failures.push(...overlayFailures('machines', panned.state, run.frame));
  run.proxy.send([
    ...everyone.map((id) => JSON.stringify({ type: 'agentClosed', id })),
    floorsMessage([{ id: LOCAL_MACHINE, name: MACHINES[0].name }]),
  ]);
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(0)(s) && machineRooms(s).length === 1 && s.machines.length === 1,
      SETTLE_TIMEOUT_MS,
      'the rooms of the other machines closed',
    );
  } catch (error) {
    return [...failures, (error as Error).message].map((f) => `machines: ${f}`);
  }
  failures.push(
    ...viewFailures('the local machine alone', viewOf(state), run.frame, state.rooms, {
      fitted: false,
    }),
  );
  if (state.zoom !== 1) failures.push(`the local machine alone, at zoom ${state.zoom}`);
  const plaque = machineRooms(state)[0].plaque;
  if (plaque !== MACHINES[0].name) failures.push(`the room left shows the plaque "${plaque}"`);
  failures.push(...placeFailures(await readLive3D(run.page), run.scene));
  return failures.map((f) => `machines: ${f}`);
}

/** Each machine's rooms, plaques and colours, and where its agents are: at work at its own rooms' workstations, idle in the break room. */
function machineFailures(state: LiveState3D, ids: Map<string, number[]>): string[] {
  const failures: string[] = [];
  const listed = state.machines.map((machine) => machine.id).join();
  if (listed !== MACHINES.map((machine) => machine.id).join())
    failures.push(`the machines open are ${listed}, in the server's order`);
  for (const room of state.rooms.filter((candidate) => candidate.model !== 'machine_room'))
    if (room.plaque !== '') failures.push(`the ${room.model} shows the plaque "${room.plaque}"`);
  for (const spec of MACHINES) {
    const machine = state.machines.find((candidate) => candidate.id === spec.id);
    const rooms = machineRooms(state, spec.id).sort((a, b) => a.ordinal - b.ordinal);
    const label = `machine ${spec.name}`;
    if (!machine) {
      failures.push(`${label}: not open`);
      continue;
    }
    if (rooms.length !== roomsNeeded(spec.agents))
      failures.push(`${label}: ${rooms.length} rooms for ${spec.agents} agents`);
    if (machine.name !== spec.name) failures.push(`${label}: named ${machine.name}`);
    if (machine.colour.join() !== spec.colour.join())
      failures.push(`${label}: colour ${machine.colour}, expected ${spec.colour}`);
    if (machine.rooms.join() !== rooms.map((room) => room.id).join())
      failures.push(
        `${label}: rooms ${machine.rooms}, the open ones are ${rooms.map((r) => r.id)}`,
      );
    rooms.forEach((room, index) => {
      const plaque = PLAQUE_NAME(spec.name, index + 1);
      if (room.plaque !== plaque)
        failures.push(`${label}: room ${index + 1} shows "${room.plaque}", not "${plaque}"`);
      if (room.colour.join() !== spec.colour.join())
        failures.push(`${label}: room ${index + 1} is painted ${room.colour}, not ${spec.colour}`);
    });
    const own = state.characters.filter((c) => ids.get(spec.id)!.includes(c.id));
    const idle = own.filter((c) => c.zone === 'breakRoom');
    if (idle.length !== spec.idle)
      failures.push(`${label}: ${idle.length} agents in the break room, ${spec.idle} done`);
    for (const character of own.filter((c) => !idle.includes(c))) {
      if (character.pose !== WORKSTATION_POSE || !machine.rooms.includes(character.room))
        failures.push(
          `${label}: agent ${character.id} at work away from a workstation of its rooms`,
        );
      failures.push(...settledFailures(character, 'typing'));
    }
    for (const character of idle) failures.push(...settledFailures(character, 'resting'));
  }
  return failures;
}

type Point = [number, number];

/**
 * Drags the view, left button held, until what `pointsOf` names lies in the
 * frame, at least once, and says where it lies in the end.
 */
async function panTo(
  run: LiveRun,
  first: LiveState3D,
  pointsOf: (state: LiveState3D) => Point[],
  what: string,
): Promise<{ state: LiveState3D; failures: string[] }> {
  let state = first;
  let residual: Point = [0, 0];
  for (let attempt = 0; attempt <= PAN_ATTEMPTS; attempt++) {
    const box = boundsOf(pointsOf(state));
    const centre: Point = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
    residual = [run.frame.width / 2 - centre[0], run.frame.height / 2 - centre[1]];
    const inFrame =
      box.left >= PAN_MARGIN_PX &&
      box.top >= PAN_MARGIN_PX &&
      box.right <= run.frame.width - PAN_MARGIN_PX &&
      box.bottom <= run.frame.height - PAN_MARGIN_PX;
    if (attempt > 0 && inFrame)
      return {
        state,
        failures: viewFailures(`panned to ${what}`, viewOf(state), run.frame, state.rooms, {
          fitted: false,
        }).concat(state.zoom === 1 ? [] : [`panned to ${what} at zoom ${state.zoom}`]),
      };
    if (attempt === PAN_ATTEMPTS) break;
    await dragView(run, residual[0], residual[1]);
    state = await readLive3D(run.page);
  }
  return {
    state,
    failures: [`${what} never fit the frame, ${residual} px from centred`],
  };
}

/**
 * The middle of every room of the overflowing machine and the doorways
 * joining them, sill to lintel, in frame px. Not their corners nor their
 * plaques: the scroll stops at the office's edge, and these rooms stand on
 * it.
 */
function overflowPoints(state: LiveState3D): Point[] {
  const view = { zoom: state.zoom, origin: state.origin };
  const rooms = machineRooms(state, OVERFLOWING_MACHINE);
  return [
    ...rooms.map(({ origin, size }) =>
      framePoint(view, origin[0] + size[0] / 2, origin[1] + size[1] / 2),
    ),
    ...joiningDoorways(rooms).flatMap(({ wall: [col, row] }) =>
      [0, DOORWAY_HEIGHT_M].map((height) => framePoint(view, col + 0.5, row + 0.5, height)),
    ),
  ];
}

/** The open doorways from one of `rooms` into another of them. */
function joiningDoorways(rooms: LiveRoom3D[]): Doorway3D[] {
  const holds = ([col, row]: [number, number]) =>
    rooms.some(
      ({ origin, size }) =>
        col >= origin[0] &&
        col < origin[0] + size[0] &&
        row >= origin[1] &&
        row < origin[1] + size[1],
    );
  return rooms.flatMap((room) =>
    room.doorways.filter((doorway) => doorway.open && holds(doorway.behind)),
  );
}

/** The break room's middle, the feet and heads of its idle agents and the two nearest plaques of different machines (or rooms), in frame px. */
function pointsToShow(state: LiveState3D): Point[] {
  const view = { zoom: state.zoom, origin: state.origin };
  const room = state.rooms.find((candidate) => candidate.model === 'break_room')!;
  const middle = framePoint(
    view,
    room.origin[0] + BREAK_ROOM_MIDDLE[0],
    room.origin[1] + BREAK_ROOM_MIDDLE[1],
  );
  const plaques = machineRooms(state).map(
    (machineRoom) => [machineRoom, plaqueOf(view, machineRoom)] as [LiveRoom3D, Point[]],
  );
  const distance = (points: Point[]) =>
    Math.hypot(points[0][0] - middle[0], (points[0][1] - middle[1]) * 2);
  plaques.sort((a, b) => distance(a[1]) - distance(b[1]));
  const [nearest] = plaques;
  const other =
    plaques.find(([candidate]) => candidate.machine !== nearest[0].machine) ?? plaques[1];
  const idle = state.characters.filter((c) => c.zone === 'breakRoom');
  return [middle, ...nearest[1], ...other[1], ...idle.flatMap((c) => [c.feet, c.head] as Point[])];
}

/** The two ends of the plaque's board. */
function plaqueOf(view: { zoom: number; origin: [number, number] }, room: LiveRoom3D): Point[] {
  return [-PLAQUE_HALF_WIDTH_TILES, PLAQUE_HALF_WIDTH_TILES].map((reach) =>
    framePoint(
      view,
      room.origin[0] + PLAQUE_COLUMN + reach,
      room.origin[1] + PLAQUE_ROW,
      PLAQUE_HEIGHT_M,
    ),
  );
}

function boundsOf(points: Point[]): FrameBounds {
  return {
    left: Math.min(...points.map((p) => p[0])),
    top: Math.min(...points.map((p) => p[1])),
    right: Math.max(...points.map((p) => p[0])),
    bottom: Math.max(...points.map((p) => p[1])),
  };
}
