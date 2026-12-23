/**
 * What `npm run godot:office3d` holds the 3D scenes to, worked out from the
 * same sources the 2D clients read: every module's furniture against the
 * office manifest, its seats and rooms against the current client's own
 * `layoutToSeats` and `computeOfficeTiles` run on the module's layout rebuilt
 * from the placements it published, the office's framing against the frame,
 * the scale check's measurements against the office's ergonomic scale, and
 * the catalogue against every item of the manifest.
 */
import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import { computeOfficeTiles, findCtoSeatId } from '../../webview-ui/src/office/engine/ctoOffice.js';
import {
  layoutToSeats,
  layoutToTileMap,
} from '../../webview-ui/src/office/layout/layoutSerializer.js';
import type { OfficeLayout, Seat } from '../../webview-ui/src/office/types.js';
import { Direction, TileType } from '../../webview-ui/src/office/types.js';
import { SeatRules } from './liveExpectations.js';
import type { DepthBypasses } from './office3dOcclusion.js';

/** A placed item as a room's marker carries it (`OfficeRoom3D.placements`). */
export interface Placement3D {
  uid: string;
  frame: string;
  item: string;
  orientation: string;
  state: string;
  col: number;
  row: number;
}

/** A placed item with the turn its model got in the scene, in degrees about the up axis. */
export type PlacedModel3D = Placement3D & { yawDeg: number };

export interface Seat3D {
  id: string;
  col: number;
  row: number;
  facing: string;
  /** `desk` or `lounge`: a keyboard before it, or nothing to type on. */
  pose: string;
  /** The uid of the PC its sitter types on, "" for a laptop or for nothing. */
  keyboard: string;
  area: string;
  /** In the CTO's office: never given to an agent. */
  reserved: boolean;
  /** The tile it is sat down on from, null when the doorways reach none. */
  approach: [number, number] | null;
  /** Height of the sitter's root: the floor under the seat, or a rug's top. */
  rootHeight: number;
  yawDeg: number;
  /** Whether a laptop was placed for the sitter. */
  laptop: boolean;
}

export interface FrameBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type RoomModel3D = 'cto_office' | 'break_room' | 'machine_room' | 'landing';

/** One of a room's two doorways, its tiles in the office's grid. */
export interface Doorway3D {
  /** The back wall it is cut in. */
  side: 'west' | 'north';
  wall: [number, number];
  /** The floor tile before it in its room. */
  front: [number, number];
  /** The floor tile behind it, in the room beside. */
  behind: [number, number];
  /** Whether it stands open onto a room beside, or closed into its wall. */
  open: boolean;
}

/** Where a room is entered from the CTO's office's side: a doorway's wall tile and the room's floor tile before it. */
export interface Entrance3D {
  wall: [number, number];
  inside: [number, number];
}

/** One open room as `office3d.gd`'s SCENE_HOOK publishes it: placements and zones in the module's own tiles, the rest in the office's. */
export interface SceneRoom3D {
  id: number;
  model: RoomModel3D;
  /** The machine it belongs to, "" for the hub's rooms. */
  machine: string;
  /** The office tile of the module's tile (0, 0). */
  origin: [number, number];
  size: [number, number];
  placements: PlacedModel3D[];
  seats: Seat3D[];
  doorways: Doorway3D[];
  entrance: Entrance3D;
  /** Where agents stand, nearest a doorway first: the CTO's office's and the break room's spots among them. */
  standing: Array<[number, number]>;
  /** One string per row, a character per tile: `C` the CTO's office, `B` the break room, `-` neither. */
  zones: string[];
  /** The CTO's own seat, "" in any room but the CTO's office. */
  ctoSeat: string;
}

/** `office3d.gd`'s SCENE_HOOK. */
export interface OfficeScene3D {
  /** The rooms open at the first frame, the hub's first. */
  rooms: SceneRoom3D[];
  libraryItems: string[];
  /** Item id to the height of its seat surface, in metres, as the library's models carry it. */
  librarySeatHeights: Record<string, number>;
  /** Item id to how far its seat stands drawn up toward what it faces, in metres. */
  librarySeatPulls: Record<string, number>;
  modelLoadMs: Record<string, number>;
  /** Every triangle the empty office draws. */
  triangles: number;
  /** Triangles of one character: every worker draws the same mesh. */
  characterTriangles: number;
  farCharacterTriangles: number;
  frameBounds: FrameBounds;
  /** What could decide what covers what other than the depth buffer, at the first frame. */
  depthBypasses: DepthBypasses;
}

/** `scale_check3d.gd`'s VIEW_HOOK. */
export interface ScaleCheck3D {
  zoom: number;
  measured: Record<ScaleMeasure, number>;
}

/** `catalogue3d.gd`'s VIEW_HOOK. */
export interface Catalogue3D {
  zoom: number;
  libraryItems: string[];
  items: Array<Placement3D & { triangles: number; frameBounds: FrameBounds }>;
  triangles: number;
}

export type ScaleMeasure = 'characterM' | 'deskWidthM' | 'deskHeightM' | 'seatM' | 'monitorTopM';

/** The office's ergonomic scale, in metres: a worker about 1.7 m tall, a
 * two-seat desk filling its two tiles but 2 cm at each end and about 0.75 m
 * high, a chair seat at 0.45 m where its sitter sits and a monitor's top
 * about 1.4 m off the floor. */
export const SCALE_RANGES: Record<ScaleMeasure, [min: number, max: number]> = {
  characterM: [1.6, 1.8],
  deskWidthM: [1.9, 2.0],
  deskHeightM: [0.7, 0.8],
  seatM: [0.42, 0.48],
  monitorTopM: [1.3, 1.5],
};
/** A sitter's root is on the floor or on a rug at most this high. */
const MAX_ROOT_HEIGHT_M = 0.02;
/** Rounding the meshes' float positions carry past their millimetre. */
const MEASURE_TOLERANCE_M = 0.001;
/** The markers' rounding of a turn. */
const YAW_TOLERANCE_DEG = 0.5;

const FACING_NAMES: Record<Direction, string> = {
  [Direction.DOWN]: 'down',
  [Direction.LEFT]: 'left',
  [Direction.RIGHT]: 'right',
  [Direction.UP]: 'up',
};
/** The grid step a facing looks along, as (col, row). */
const FACING_STEPS: Record<string, [number, number]> = {
  down: [0, 1],
  right: [1, 0],
  up: [0, -1],
  left: [-1, 0],
};
/** The facing each manifest orientation turns an item to. An item without
 * orientations keeps its model's front, which faces down. */
const ORIENTATION_FACINGS: Record<string, string> = {
  '': 'down',
  front: 'down',
  right: 'right',
  back: 'up',
  left: 'left',
};

/** The module of `room` as the current client would hold it: its two back
 * walls and floor, as Blender's `grid_layout` lays a module out, and the
 * furniture the room published. */
export function moduleLayout(room: SceneRoom3D): OfficeLayout {
  const [cols, rows] = room.size;
  const tiles: OfficeLayout['tiles'] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++)
      tiles.push(row === 0 || col === 0 ? TileType.WALL : TileType.FLOOR_5);
  }
  return {
    version: 1,
    cols,
    rows,
    tiles,
    furniture: room.placements.map((placement) => ({
      uid: placement.uid,
      type: placement.frame,
      col: placement.col,
      row: placement.row,
    })),
  };
}

/** Every item of a room as the manifest's variant of its frame, turned to its
 * orientation, named after the room, standing inside the module and, on the
 * floor, on no tile another floor item stands on. */
export function placementFailures(room: SceneRoom3D, manifest: OfficeManifest): string[] {
  const failures: string[] = [];
  const prefix = `room-${room.id}/`;
  const uids = new Set<string>();
  const floorTiles = new Map<string, string>();
  for (const placed of room.placements) {
    if (!placed.uid.startsWith(prefix)) failures.push(`${placed.uid} is not named after ${prefix}`);
    if (uids.has(placed.uid)) failures.push(`${placed.uid} is placed twice`);
    uids.add(placed.uid);
    const found = variantOf(manifest, placed.frame);
    if (!found) {
      failures.push(`${placed.uid} (${placed.frame}) is not in the manifest`);
      continue;
    }
    const expected = {
      item: found.item,
      orientation: found.orientation ?? '',
      state: found.state ?? '',
    };
    for (const [key, value] of Object.entries(expected)) {
      const got = placed[key as keyof typeof expected];
      if (got !== value) failures.push(`${placed.uid}: ${key} ${got}, the manifest says ${value}`);
    }
    const yawDeg = facingYawDeg(ORIENTATION_FACINGS[expected.orientation]);
    if (yawGapDeg(placed.yawDeg, yawDeg) > YAW_TOLERANCE_DEG) {
      failures.push(
        `${placed.uid}: turned ${placed.yawDeg.toFixed(1)}°, ${expected.orientation || 'front'} is ${yawDeg}°`,
      );
    }
    if (
      placed.col < 0 ||
      placed.row < 0 ||
      placed.col + found.width > room.size[0] ||
      placed.row + found.depth > room.size[1]
    ) {
      failures.push(
        `${placed.uid} at ${placed.col},${placed.row} leaves the ${room.size.join(' × ')} module`,
      );
    }
    if (found.kind !== 'floor') continue;
    for (let row = 0; row < found.depth; row++) {
      for (let col = 0; col < found.width; col++) {
        const tile = `${placed.col + col},${placed.row + row}`;
        const other = floorTiles.get(tile);
        if (other) failures.push(`${placed.uid} and ${other} both stand on ${tile}`);
        floorTiles.set(tile, placed.uid);
      }
    }
  }
  return failures;
}

/** The current client's seats of the module exactly (in the office's tiles,
 * named after the room), each turned to its facing, its sitter's root on the
 * floor or a rug, reserved exactly when the current client keeps it for the
 * CTO, and approached from a tile the doorways reach unless reserved. */
export function seatFailures(
  room: SceneRoom3D,
  layout: OfficeLayout,
  scene: OfficeScene3D,
): string[] {
  const failures: string[] = [];
  const [originCol, originRow] = room.origin;
  const key = (id: string, col: number, row: number, facing: string) =>
    `${id}@${col},${row}:${facing}`;
  const expected = new Set(
    [...layoutToSeats(layout.furniture).values()].map((seat) =>
      key(
        seat.uid,
        seat.seatCol + originCol,
        seat.seatRow + originRow,
        FACING_NAMES[seat.facingDir],
      ),
    ),
  );
  const actual = new Set(room.seats.map((seat) => key(seat.id, seat.col, seat.row, seat.facing)));
  const missing = [...expected].filter((seat) => !actual.has(seat));
  const extra = [...actual].filter((seat) => !expected.has(seat));
  if (missing.length > 0) failures.push(`seats the room lacks: ${missing.join(' ')}`);
  if (extra.length > 0) failures.push(`seats the current client lacks: ${extra.join(' ')}`);
  const agentSeats = new Set(new SeatRules(layout).agentSeats().map((seat) => seat.uid));
  const itemOf = new Map(room.placements.map((placement) => [placement.uid, placement.item]));
  for (const seat of room.seats) {
    const item = itemOf.get(seat.id.split(':')[0]) ?? '';
    if (scene.librarySeatHeights[item] === undefined) {
      failures.push(`seat ${seat.id}: ${item || 'no item'} has no seat height in the library`);
    }
    if (yawGapDeg(seat.yawDeg, facingYawDeg(seat.facing)) > YAW_TOLERANCE_DEG) {
      failures.push(`seat ${seat.id}: turned ${seat.yawDeg.toFixed(1)}°, facing ${seat.facing}`);
    }
    if (seat.rootHeight < -MEASURE_TOLERANCE_M || seat.rootHeight > MAX_ROOT_HEIGHT_M) {
      failures.push(`seat ${seat.id}: root ${seat.rootHeight.toFixed(3)} m above the floor`);
    }
    if (seat.reserved === agentSeats.has(seat.id)) {
      failures.push(
        `seat ${seat.id}: ${seat.reserved ? 'reserved, but the current client gives it to agents' : 'given to agents, but the current client keeps it for the CTO'}`,
      );
    }
    if (!seat.reserved && seat.approach === null)
      failures.push(`seat ${seat.id}: the doorways reach no tile beside it`);
  }
  return failures;
}

/** Every seat height the library gives inside the ergonomic range. */
export function seatHeightFailures(scene: OfficeScene3D): string[] {
  const [min, max] = SCALE_RANGES.seatM;
  return Object.entries(scene.librarySeatHeights)
    .filter(([, seatHeight]) => seatHeight < min || seatHeight > max)
    .map(([item, seatHeight]) => `${item}'s seat at ${seatHeight} m, outside ${min} to ${max} m`);
}

const MACHINE_ROOM_DESKS = 5;
const MACHINE_ROOM_ITEMS = ['FRIDGE', 'KITCHEN_COUNTER', 'SMALL_TABLE'];
const CTO_CHAIR_ITEM = 'EXEC_CHAIR';
const COFFEE_MACHINE_ITEM = 'COFFEE_MACHINE';
const PC_ITEM = 'PC';
const WORKSTATION = 'desk';
/** The zone character each module's floor is. */
const MODULE_ZONES: Record<RoomModel3D, string> = {
  cto_office: 'C',
  break_room: 'B',
  machine_room: '-',
  landing: '-',
};

/** What each kind of module must be: a machine room five workstations with a
 * PC each and a kitchen corner, the CTO's office nothing an agent at work may
 * take, the break room a coffee machine, a landing no seat at all, and who
 * holds the CTO's seat. */
export function moduleFailures(room: SceneRoom3D, layout: OfficeLayout): string[] {
  const failures: string[] = [];
  const items = room.placements.map((placement) => placement.item);
  const itemOf = new Map(room.placements.map((placement) => [placement.uid, placement.item]));
  const types = new Map(layout.furniture.map((f) => [f.uid, f.type]));
  const ctoSeat = findCtoSeatId(layoutToSeats(layout.furniture), types) ?? '';
  if (room.ctoSeat !== ctoSeat)
    failures.push(`the CTO's seat is "${room.ctoSeat}", the current client's "${ctoSeat}"`);
  const [hasChair, hasMachine] = [CTO_CHAIR_ITEM, COFFEE_MACHINE_ITEM].map((item) =>
    items.some((placed) => placed === item),
  );
  if (hasChair !== (room.model === 'cto_office'))
    failures.push(`a ${room.model} ${hasChair ? 'has' : 'lacks'} the CTO's chair`);
  if (hasMachine !== (room.model === 'break_room'))
    failures.push(`a ${room.model} ${hasMachine ? 'has' : 'lacks'} a coffee machine`);
  if ((room.machine === '') !== (room.model !== 'machine_room'))
    failures.push(`a ${room.model} belongs to machine "${room.machine}"`);
  if (room.model === 'cto_office') {
    const open = room.seats.filter((seat) => !seat.reserved);
    if (room.seats.length === 0 || open.length > 0)
      failures.push(`the CTO's office has ${open.length} seats an agent at work may take`);
  }
  if (room.model === 'machine_room') {
    const workstations = room.seats.filter(
      (seat) =>
        seat.pose === WORKSTATION &&
        !seat.reserved &&
        seat.approach !== null &&
        itemOf.get(seat.keyboard) === PC_ITEM,
    );
    if (workstations.length !== MACHINE_ROOM_DESKS)
      failures.push(`${workstations.length} workstations with a PC, not ${MACHINE_ROOM_DESKS}`);
    for (const item of MACHINE_ROOM_ITEMS)
      if (!items.includes(item)) failures.push(`the kitchen corner has no ${item}`);
  }
  if (room.model === 'landing' && room.seats.length > 0)
    failures.push(`a landing has ${room.seats.length} seats`);
  failures.push(...doorwayFailures(room));
  return failures;
}

/** A doorway in the middle of each of the module's two back walls, its
 * front the floor tile before it and its behind the tile past the wall in
 * the module beside. */
function doorwayFailures(room: SceneRoom3D): string[] {
  const middle = [Math.floor(room.size[0] / 2), Math.floor(room.size[1] / 2)];
  const expected: Record<string, Array<[number, number]>> = {
    west: [
      [0, middle[1]],
      [1, middle[1]],
      [-1, middle[1]],
    ],
    north: [
      [middle[0], 0],
      [middle[0], 1],
      [middle[0], -1],
    ],
  };
  const failures: string[] = [];
  if (room.doorways.length !== 2) failures.push(`${room.doorways.length} doorways, not 2`);
  for (const doorway of room.doorways) {
    const tiles = expected[doorway.side];
    const actual = [doorway.wall, doorway.front, doorway.behind].map(([col, row]) => [
      col - room.origin[0],
      row - room.origin[1],
    ]);
    if (actual.join(';') !== tiles?.join(';'))
      failures.push(
        `the ${doorway.side} doorway's wall, front and behind are ${actual.join(' ')} in the module`,
      );
  }
  return failures;
}

/** The module's zones against the current client's rooms: the room round the
 * first EXEC_CHAIR is the CTO's office, the room round the first
 * COFFEE_MACHINE the break room, each reached from there without stepping
 * through a doorway, and a module holds one room and its kind's zone only. */
export function zoneFailures(room: SceneRoom3D, layout: OfficeLayout): string[] {
  const failures: string[] = [];
  const tileMap = layoutToTileMap(layout);
  const floor = new Set<string>();
  for (let row = 0; row < layout.rows; row++)
    for (let col = 0; col < layout.cols; col++)
      if (tileMap[row][col] !== TileType.WALL) floor.add(`${col},${row}`);
  const seats = layoutToSeats(layout.furniture);
  const types = new Map(layout.furniture.map((f) => [f.uid, f.type]));
  const ctoSeatId = findCtoSeatId(seats, types);
  const ctoSeat = ctoSeatId ? seats.get(ctoSeatId) : undefined;
  const machine = layout.furniture.find((f) => f.type.startsWith(COFFEE_MACHINE_ITEM));
  const reached = {
    C: ctoSeat ? computeOfficeTiles(tileMap, ctoSeat) : new Set<string>(),
    B: machine
      ? computeOfficeTiles(tileMap, { seatCol: machine.col, seatRow: machine.row } as Seat)
      : new Set<string>(),
  };
  const kind = MODULE_ZONES[room.model];
  for (const zone of ['C', 'B'] as const) {
    const expected = kind === zone ? floor : new Set<string>();
    const same =
      reached[zone].size === expected.size &&
      [...expected].every((tile) => reached[zone].has(tile));
    if (!same)
      failures.push(
        `the current client's rule makes ${reached[zone].size} tiles zone ${zone}, a ${room.model} has ${expected.size}`,
      );
  }
  if (room.zones.length !== layout.rows)
    failures.push(`${room.zones.length} zone rows for ${layout.rows} tile rows`);
  room.zones.forEach((cells, row) => {
    if (cells.length !== layout.cols)
      failures.push(`zone row ${row} is ${cells.length} tiles wide`);
    for (let col = 0; col < cells.length; col++) {
      const expected = floor.has(`${col},${row}`) ? kind : '-';
      if (cells[col] !== expected)
        failures.push(`tile ${col},${row} is in zone ${cells[col]}, not ${expected}`);
    }
  });
  return failures;
}

/** The first frame opens the CTO's office at the centre, the break room east
 * of it, the server's own machine's room south of it and a landing on each
 * of its other two sides, every module the same size and one floor plan. */
export function openingFailures(scene: OfficeScene3D): string[] {
  const failures: string[] = [];
  const expected: Array<[RoomModel3D, string, [number, number]]> = [
    ['cto_office', '', [0, 0]],
    ['break_room', '', [CELL_PITCH[0], 0]],
    ['machine_room', LOCAL_MACHINE, [0, CELL_PITCH[1]]],
    ['landing', '', [0, -CELL_PITCH[1]]],
    ['landing', '', [-CELL_PITCH[0], 0]],
  ];
  if (scene.rooms.length !== expected.length)
    failures.push(`${scene.rooms.length} rooms open at the first frame, not ${expected.length}`);
  expected.forEach(([model, machine, origin], index) => {
    const room = scene.rooms[index];
    if (!room) return;
    if (room.model !== model || room.machine !== machine)
      failures.push(
        `room ${index} is a ${room.model} of "${room.machine}", not a ${model} of "${machine}"`,
      );
    if (room.origin.join() !== origin.join())
      failures.push(`room ${index} starts at ${room.origin}, not ${origin}`);
    if (room.size.join() !== CELL_PITCH.join())
      failures.push(`room ${index} is ${room.size.join(' × ')}, not ${CELL_PITCH.join(' × ')}`);
  });
  return [...failures, ...floorPlanFailures(scene.rooms)];
}

/** A room as far as the floor plan goes: where its cell starts, its size and its doorways. */
interface PlanRoom {
  id: number;
  model: string;
  origin: [number, number];
  size: [number, number];
  doorways: Doorway3D[];
}

/**
 * One floor plan: rooms side by side on the grid's cells, never two on one,
 * each doorway open exactly where a room stands beyond it so none opens onto
 * the void, an open door in each of the CTO's office's four walls, and every
 * room reached from the CTO's office through open doorways.
 */
export function floorPlanFailures(rooms: readonly PlanRoom[]): string[] {
  const failures: string[] = [];
  const byCell = new Map(
    rooms.map((room) => [
      `${room.origin[0] / room.size[0]},${room.origin[1] / room.size[1]}`,
      room,
    ]),
  );
  if (byCell.size !== rooms.length) failures.push('two rooms share a cell');
  const beside = (room: PlanRoom, [dc, dr]: [number, number]) =>
    byCell.get(`${room.origin[0] / room.size[0] + dc},${room.origin[1] / room.size[1] + dr}`);
  const isOpen = (room: PlanRoom | undefined, side: Doorway3D['side']) =>
    room?.doorways.some((doorway) => doorway.side === side && doorway.open) ?? false;
  for (const room of rooms) {
    if (room.origin[0] % room.size[0] !== 0 || room.origin[1] % room.size[1] !== 0)
      failures.push(`room ${room.id} starts at ${room.origin}, off the grid's cells`);
    for (const doorway of room.doorways)
      if (doorway.open !== (beside(room, BEYOND[doorway.side]) !== undefined))
        failures.push(
          `room ${room.id}'s ${doorway.side} doorway ${doorway.open ? 'opens onto the void' : 'stays closed with a room beyond it'}`,
        );
  }
  const cto = rooms.find((room) => room.model === 'cto_office');
  if (!cto) return [...failures, 'no CTO office'];
  const doors: Record<string, boolean> = {
    west: isOpen(cto, 'west'),
    north: isOpen(cto, 'north'),
    east: isOpen(beside(cto, [1, 0]), 'west'),
    south: isOpen(beside(cto, [0, 1]), 'north'),
  };
  for (const [wall, open] of Object.entries(doors))
    if (!open) failures.push(`the CTO's office has no open door in its ${wall} wall`);
  const reached = new Set([cto.id]);
  const queue = [cto];
  for (let room = queue.shift(); room; room = queue.shift()) {
    const next = [
      isOpen(room, 'west') ? beside(room, BEYOND.west) : undefined,
      isOpen(room, 'north') ? beside(room, BEYOND.north) : undefined,
      isOpen(beside(room, [1, 0]), 'west') ? beside(room, [1, 0]) : undefined,
      isOpen(beside(room, [0, 1]), 'north') ? beside(room, [0, 1]) : undefined,
    ];
    for (const through of next)
      if (through && !reached.has(through.id)) {
        reached.add(through.id);
        queue.push(through);
      }
  }
  for (const room of rooms)
    if (!reached.has(room.id))
      failures.push(`room ${room.id}, a ${room.model}, is not reached through doorways`);
  return failures;
}

/** The cell a doorway in each back wall leads into. */
const BEYOND: Record<Doorway3D['side'], [number, number]> = { west: [-1, 0], north: [0, -1] };
/** Tiles from one cell of the grid to the next: the module's size, as rooms share their walls. */
const CELL_PITCH: [number, number] = [10, 8];
const LOCAL_MACHINE = 'local';
const FRAME_CENTRE_TOLERANCE_PX = 1;

/** The middle of the CTO's office, in office tiles: where the camera looks first. */
export function hubMiddle(
  rooms: ReadonlyArray<{ model: string; origin: [number, number]; size: [number, number] }>,
): [number, number] {
  const cto = rooms.find((room) => room.model === 'cto_office')!;
  return [cto.origin[0] + cto.size[0] / 2, cto.origin[1] + cto.size[1] / 2];
}

/** Where office tile (`col`, `row`), `heightM` metres up, lands in the frame: the 32 × 16 projection, a metre spanning cos(30)·32/√2 px at zoom 1. */
export function framePoint(
  view: { zoom: number; origin: [number, number] },
  col: number,
  row: number,
  heightM = 0,
): [number, number] {
  return [
    view.origin[0] + (col - row) * 16 * view.zoom,
    view.origin[1] +
      (col + row) * 8 * view.zoom -
      heightM * ((Math.cos(Math.PI / 6) * 32) / Math.SQRT2) * view.zoom,
  ];
}

/** The view of an office the camera never takes under zoom 1: on an axis the
 * office fills past the frame, the frame lies within it, and where the view
 * is still the one the camera fitted, the hub's middle is the frame's, unless
 * the office's edge stops it there. On an axis the office fits, it is
 * centred. */
export function viewFailures(
  label: string,
  view: { zoom: number; origin: [number, number]; bounds: FrameBounds },
  frame: { width: number; height: number },
  rooms: Parameters<typeof hubMiddle>[0],
  { fitted }: { fitted: boolean },
): string[] {
  const failures: string[] = [];
  if (view.zoom < 1) failures.push(`${label}: zoom ${view.zoom}, under 1`);
  const [hubX, hubY] = framePoint(view, ...hubMiddle(rooms));
  const axes = [
    { name: 'x', size: frame.width, lo: view.bounds.left, hi: view.bounds.right, hub: hubX },
    { name: 'y', size: frame.height, lo: view.bounds.top, hi: view.bounds.bottom, hub: hubY },
  ];
  for (const { name, size, lo, hi, hub } of axes) {
    const tolerance = FRAME_CENTRE_TOLERANCE_PX;
    if (hi - lo <= size) {
      if (
        Math.abs((lo + hi) / 2 - size / 2) > tolerance ||
        lo < -tolerance ||
        hi > size + tolerance
      )
        failures.push(
          `${label}: the office fits the frame on ${name} (${lo.toFixed(1)} to ${hi.toFixed(1)}) but is not centred in it`,
        );
      continue;
    }
    if (lo > tolerance || hi < size - tolerance)
      failures.push(
        `${label}: the frame leaves the office on ${name}: it spans ${lo.toFixed(1)} to ${hi.toFixed(1)} of ${size}`,
      );
    const stopped = lo >= -tolerance || hi <= size + tolerance;
    if (fitted && !stopped && Math.abs(hub - size / 2) > tolerance)
      failures.push(
        `${label}: the hub's middle is at ${hub.toFixed(1)} on ${name}, not the frame's ${size / 2}`,
      );
  }
  return failures;
}

/** The turn about the up axis that faces a model's front (+row) along a facing. */
function facingYawDeg(facing: string): number {
  const [dcol, drow] = FACING_STEPS[facing];
  return (Math.atan2(dcol, drow) * 180) / Math.PI;
}

/** The smaller angle between two turns, wrapping at 360°. */
function yawGapDeg(a: number, b: number): number {
  return Math.abs(((((a - b) % 360) + 540) % 360) - 180);
}

/** One model per item of the manifest in the furniture library, and no other. */
export function libraryFailures(
  libraryItems: readonly string[],
  manifest: OfficeManifest,
): string[] {
  const expected = manifest.furniture.map((item) => item.id);
  const missing = expected.filter((id) => !libraryItems.includes(id));
  const extra = libraryItems.filter((id) => !expected.includes(id));
  return [
    ...(missing.length > 0 ? [`furniture models missing: ${missing.join(' ')}`] : []),
    ...(extra.length > 0 ? [`furniture models no manifest item has: ${extra.join(' ')}`] : []),
  ];
}

/** The bounds lie inside the frame with at least `margin` px to spare on every side. */
export function framingFailures(
  label: string,
  bounds: FrameBounds,
  frame: { width: number; height: number },
  margin: number,
): string[] {
  const spare = {
    left: bounds.left,
    top: bounds.top,
    right: frame.width - bounds.right,
    bottom: frame.height - bounds.bottom,
  };
  return Object.entries(spare)
    .filter(([, px]) => px < margin)
    .map(
      ([side, px]) => `${label}: ${px.toFixed(1)} px to the frame's ${side} edge, under ${margin}`,
    );
}

export function scaleFailures(measured: ScaleCheck3D['measured']): string[] {
  return (Object.entries(SCALE_RANGES) as Array<[ScaleMeasure, [number, number]]>)
    .filter(
      ([measure, [min, max]]) =>
        !(
          measured[measure] >= min - MEASURE_TOLERANCE_M &&
          measured[measure] <= max + MEASURE_TOLERANCE_M
        ),
    )
    .map(
      ([measure, [min, max]]) =>
        `scale: ${measure} ${measured[measure]?.toFixed(3)} m, outside ${min} to ${max} m`,
    );
}

/** Every item of the manifest placed once, drawing triangles, inside the frame. */
export function catalogueFailures(
  catalogue: Catalogue3D,
  manifest: OfficeManifest,
  frame: { width: number; height: number },
): string[] {
  const failures = libraryFailures(catalogue.libraryItems, manifest);
  const placed = catalogue.items.map((item) => item.item);
  const missing = manifest.furniture.map((item) => item.id).filter((id) => !placed.includes(id));
  if (missing.length > 0) failures.push(`catalogue: items not placed: ${missing.join(' ')}`);
  for (const item of catalogue.items) {
    if (item.triangles === 0) failures.push(`catalogue: ${item.item} draws no triangle`);
    failures.push(...framingFailures(`catalogue: ${item.item}`, item.frameBounds, frame, 0));
  }
  return failures;
}

function variantOf(
  manifest: OfficeManifest,
  frameId: string,
): {
  item: string;
  orientation: string | null;
  state: string | null;
  kind: string;
  width: number;
  depth: number;
} | null {
  for (const item of manifest.furniture) {
    for (const variant of item.variants) {
      if (variant.frames.some((frame) => frame.id === frameId)) {
        return {
          item: item.id,
          orientation: variant.orientation,
          state: variant.state,
          kind: item.placement,
          width: variant.footprint.width,
          depth: variant.footprint.depth,
        };
      }
    }
  }
  return null;
}
