/**
 * The 3D office's floors in the live run of `npm run godot:office3d`. The
 * server lists a second floor, a machine reached through a connection, and
 * two agents join on it: the office stacks a second diorama over the first,
 * each named by a plaque with the name the server reports, the two agents
 * come in at its own door and type at its workstations while the first
 * floor's agents stay where they are, and the camera frames the whole stack
 * under zoom 1. The stack is saved as office3d-floors.png. Then the two
 * leave, the server lists the first floor alone, and the office is one
 * unnamed room fitted at zoom 1 again.
 */
import { framingFailures } from './office3dExpectations.js';
import {
  FRAME_MARGIN_PX,
  type LiveRun,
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

const LOCAL_MACHINE_ID = 'local';
/** The second floor's machine and the names the server gives both floors. */
const OTHER_MACHINE_ID = 'another-machine';
const FIRST_FLOOR_NAME = 'terrarium';
const SECOND_FLOOR_NAME = 'omarchy';
/** Agents on the second floor. */
const SECOND_FLOOR_AGENTS = 2;
export const FLOORS_IMAGE = 'office3d-floors.png';

const floorsLoaded = (floors: Array<{ id: string; name: string }>) =>
  JSON.stringify({ type: 'floorsLoaded', floors });

/** Two floors, the second's agents typing on it, then the first floor alone again. */
export async function stackFloors(run: LiveRun, ids: number[]): Promise<string[]> {
  const joining = Array.from(
    { length: SECOND_FLOOR_AGENTS },
    (_, index) => Math.max(...ids) + 1 + index,
  );
  run.proxy.send([
    floorsLoaded([
      { id: LOCAL_MACHINE_ID, name: FIRST_FLOOR_NAME },
      { id: OTHER_MACHINE_ID, name: SECOND_FLOOR_NAME },
    ]),
    ...joining.map((id, index) =>
      JSON.stringify({ type: 'agentCreated', id, palette: index, machineId: OTHER_MACHINE_ID }),
    ),
  ]);
  const all = [...ids, ...joining];
  let state: LiveState3D;
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(all.length)(s) && s.floors.length === 2,
      SETTLE_TIMEOUT_MS,
      'a second floor and its agents at their desks',
    );
  } catch (error) {
    return [`floors: ${(error as Error).message}`];
  }
  const failures = stackFailures(state, ids, joining);
  // Seat ids repeat on every floor, which is the same layout: each floor's places are held to the rules apart.
  for (const floor of state.floors) {
    const characters = state.characters.filter((c) => c.floor === floor.id);
    failures.push(...placeFailures({ ...state, characters }, run.scene, run.zones));
  }
  failures.push(...ctoFailures(state, run.scene));
  failures.push(...framingFailures('two floors', state.frameBounds, run.frame, FRAME_MARGIN_PX));
  failures.push(...overlayFailures('two floors', state, run.frame));
  await run.shoot(FLOORS_IMAGE);
  run.proxy.send([
    ...joining.map((id) => JSON.stringify({ type: 'agentClosed', id })),
    floorsLoaded([{ id: LOCAL_MACHINE_ID, name: FIRST_FLOOR_NAME }]),
  ]);
  try {
    state = await waitForLive3D(
      run.page,
      (s) => settled(ids.length)(s) && s.floors.length === 1,
      SETTLE_TIMEOUT_MS,
      'the first floor alone again',
    );
  } catch (error) {
    return [...failures, (error as Error).message].map((f) => `floors: ${f}`);
  }
  if (state.zoom !== 1) failures.push(`the first floor alone fitted at zoom ${state.zoom}`);
  if (state.floors[0].plaque !== '')
    failures.push(`the first floor alone shows the plaque ${state.floors[0].plaque}`);
  failures.push(...placeFailures(await readLive3D(run.page), run.scene, run.zones));
  return failures.map((f) => `floors: ${f}`);
}

/** Each floor named, bottom to top, the second standing over the first, each drawing its own agents only. */
function stackFailures(state: LiveState3D, firstFloor: number[], secondFloor: number[]): string[] {
  const failures: string[] = [];
  const plaques = state.floors.map((floor) => floor.plaque);
  if (plaques.join() !== [FIRST_FLOOR_NAME, SECOND_FLOOR_NAME].join())
    failures.push(`the plaques read ${plaques.join(', ')}, bottom to top`);
  const [first, second] = state.floors;
  if (first.id !== LOCAL_MACHINE_ID || second.id !== OTHER_MACHINE_ID)
    failures.push(`the floors stand ${first.id}, ${second.id}, bottom to top`);
  if (first.elevation !== 0 || second.elevation <= 0)
    failures.push(`the floors stand ${first.elevation} and ${second.elevation} m high`);
  if (state.zoom >= 1) failures.push(`two floors fitted at zoom ${state.zoom}`);
  for (const character of state.characters) {
    const expected = secondFloor.includes(character.id) ? OTHER_MACHINE_ID : LOCAL_MACHINE_ID;
    if (character.floor !== expected)
      failures.push(`agent ${character.id} is drawn on ${character.floor}, not ${expected}`);
  }
  for (const character of state.characters.filter((c) => secondFloor.includes(c.id)))
    failures.push(...settledFailures(character, 'typing'));
  const drawn = (floor: { agents: number[] }) => [...floor.agents].sort((a, b) => a - b).join();
  if (drawn(first) !== [...firstFloor].sort((a, b) => a - b).join())
    failures.push(`the first floor draws ${drawn(first)}`);
  if (drawn(second) !== [...secondFloor].sort((a, b) => a - b).join())
    failures.push(`the second floor draws ${drawn(second)}`);
  return failures;
}
