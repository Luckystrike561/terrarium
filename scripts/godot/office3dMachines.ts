/**
 * The 3D office's machines in the live run of `npm run godot:office3d`. The
 * server lists three machines (its own, `terrarium`, then `omarchy` and
 * `work`, reached through connections) and agents join on each, some of
 * them done: every machine has the rooms its agents need, a room for every
 * five of them and one at least, named by its plaque (`omarchy`, then
 * `omarchy 2`) in the machine's colour, the agents at work sit only at
 * workstations of their own machine's rooms, and the idle ones wait in the
 * break room every machine shares. The view is then dragged, as a user would,
 * until two machine plaques and the break room with its idle agents are in
 * the frame at zoom 1, and saved as office3d-machines.png. Then the agents
 * leave, the server lists its own machine alone again, and the rooms of the
 * others close.
 */
import { type FrameBounds, framePoint, viewFailures } from './office3dExpectations.js';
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

export const MACHINES_IMAGE = 'office3d-machines.png';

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
/** Frame px to spare around the plaques, the break room and its agents once panned. */
const PAN_MARGIN_PX = 12;
const PAN_ATTEMPTS = 4;
/** Half the plaque's board, in tiles along the back wall. */
const PLAQUE_HALF_WIDTH_TILES = 2;
const PLAQUE_NAME = (name: string, ordinal: number) =>
  ordinal === 1 ? name : `${name} ${ordinal}`;

/** Three machines with their agents, the view panned to two plaques and the break room, then the local machine alone again. */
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
  failures.push(...placeFailures(state, run.scene), ...ctoFailures(state, run.scene));
  const panned = await panToPlaques(run, state);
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
 * Drags the view, left button held, until the break room's middle and its
 * idle agents and two machine plaques, the nearest to the break room, lie in
 * the frame, and says where they lie in the end.
 */
async function panToPlaques(
  run: LiveRun,
  first: LiveState3D,
): Promise<{ state: LiveState3D; failures: string[] }> {
  let state = first;
  let residual: Point = [0, 0];
  for (let attempt = 0; attempt <= PAN_ATTEMPTS; attempt++) {
    const points = pointsToShow(state);
    const box = boundsOf(points);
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
        failures: viewFailures('machines panned', viewOf(state), run.frame, state.rooms, {
          fitted: false,
        }).concat(state.zoom === 1 ? [] : [`panned at zoom ${state.zoom}`]),
      };
    if (attempt === PAN_ATTEMPTS) break;
    await dragView(run, residual[0], residual[1]);
    state = await readLive3D(run.page);
  }
  return {
    state,
    failures: [`the plaques and the break room never fit the frame, ${residual} px from centred`],
  };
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
