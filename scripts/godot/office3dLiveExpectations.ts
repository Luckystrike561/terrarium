/**
 * What `npm run godot:office3d` holds the 3D office's live agents to, worked
 * out from the office manifest and the rooms the live hook reports on their
 * own rather than from what Blender wrote into the modules: where a
 * character may walk (the floor its room reports free), how it walks (a step
 * to one of the eight neighbouring tiles, a diagonal one only past two
 * walkable tiles), which seats have a keyboard before them, where each agent
 * belongs (at a workstation of a room of its own machine at work, in the
 * CTO's office with a permission request, in the break room otherwise, the
 * CTO alone at its desk, and on a lobby spot of its machine's rooms only
 * where the zone it belongs in is full), what a character plays for what its
 * agent does, that no overlay leaves the frame, and that every work icon
 * stands out from the mint wall and the walnut floor.
 */
import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import type { OfficeLayout } from '../../webview-ui/src/office/types.js';
import type {
  Doorway3D,
  Entrance3D,
  FrameBounds,
  OfficeScene3D,
  SceneRoom3D,
  Seat3D,
} from './office3dExpectations.js';

/** A seat with a keyboard before it, the 3D room's marker says. */
export const WORKSTATION_POSE = 'desk';
export const LOUNGE_POSE = 'lounge';
/** The character's clips, by what its agent does, as OfficeLive3D maps them. */
export const CLIPS = {
  typing: 'type',
  reading: 'read',
  resting: 'sit',
  raisingHandSeated: 'sit_raise_hand',
  raisingHand: 'raise_hand',
  standing: 'idle',
} as const;
/** The state a workstation's PC shows while its agent sits at it at work, and the CTO's always. */
export const PC_ON = 'on';
const KEYBOARD_CLIPS: readonly string[] = [CLIPS.typing, CLIPS.reading];
const DESKS_CATEGORY = 'desks';
const PC_ITEM = 'PC';
/** The manifest's desk height: a top a drawn-up chair's sitter types at. */
const DESK_HEIGHT_Z = 12;
const FACING_STEPS: Record<string, [number, number]> = {
  down: [0, 1],
  right: [1, 0],
  up: [0, -1],
  left: [-1, 0],
};
const OPPOSITE_FACINGS: Record<string, string> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};
const ORIENTATION_FACINGS: Record<string, string> = {
  front: 'down',
  right: 'right',
  back: 'up',
  left: 'left',
};
/** How far a seated character's root may stand from its seat's, in metres. */
const SEATED_TOLERANCE_M = 0.001;
/** The work icons' states, as `WorkIcon3D.State` names them. */
export const WORK_STATES = [
  'THINKING',
  'TYPING',
  'READING',
  'WAITING_FOR_INPUT',
  'BLOCKED',
  'DONE',
] as const;
export type WorkState = (typeof WORK_STATES)[number];
/**
 * What a work icon is drawn over most: direction B's mint wall and its
 * shade, and the walnut floor's boards and seams, in its palette's colours.
 */
const ICON_BACKDROPS: Record<string, Rgb> = {
  'mint wall': [0x8f, 0xcf, 0x98],
  'wall shade': [0x75, 0xb7, 0x80],
  'walnut floor': [0x7a, 0x4f, 0x2e],
  'light board': [0x82, 0x55, 0x35],
  'dark board': [0x73, 0x49, 0x2a],
  'floor seam': [0x66, 0x42, 0x26],
};
/** WCAG 2.2's least contrast for a graphical object (1.4.11) and for text (1.4.3). */
const EDGE_CONTRAST = 3;
const GLYPH_CONTRAST = 4.5;

/** One character as `LiveCheckHook3D` publishes it. */
export interface LiveCharacter3D {
  id: number;
  /** The machine its agent runs on: `local` for the server's own. */
  machine: string;
  /** The id of the open room its place is in. */
  room: number;
  /** The machine whose room that is, "" for the hub's. */
  roomMachine: string;
  /** The zone its place is in: `ctoOffice`, `breakRoom`, or "" for neither. */
  zone: string;
  seat: string | null;
  pose: string | null;
  /** The PC its seat types on, "" for none. */
  keyboard: string;
  seatRoot: [number, number, number] | null;
  spot: [number, number] | null;
  /** The tile it walks to: its seat's approach or its spot. */
  destination: [number, number];
  tile: [number, number];
  posture: string;
  /** Which body it is drawn with: `FAR` below zoom 2, `NEAR` from it on. */
  detail: 'NEAR' | 'FAR';
  moving: boolean;
  clip: string;
  root: [number, number, number];
  yawDeg: number;
  trail: Array<[number, number]>;
  feet: [number, number];
  head: [number, number];
  active: boolean | null;
  /** What its agent waits on the human for: `NONE`, `PERMISSION_REQUEST` or `WAITING_FOR_INPUT`. */
  wait: string | null;
  /** Its work icon, null until it is drawn. */
  icon: { state: WorkState; rect: Rect } | null;
}

/** [x, y, width, height] in frame px. */
export type Rect = [number, number, number, number];

/** An open room as `LiveCheckHook3D` publishes it, its tiles in the office's grid. */
export interface LiveRoom3D {
  id: number;
  model: string;
  /** The machine it belongs to, "" for the hub's rooms. */
  machine: string;
  /** Which of its machine's rooms it is, from 1. */
  ordinal: number;
  cell: [number, number];
  origin: [number, number];
  size: [number, number];
  /** The text its plaque shows, "" for a room with none. */
  plaque: string;
  colour: Rgb;
  doorways: Doorway3D[];
  entrance: Entrance3D;
  /** One string of `0` and `1` per row of the room, from its origin. */
  walkable: string[];
  /** One string per row of the room, from its origin: `C`, `B` or `-`. */
  zones: string[];
  /** The workstations an agent at work may be given in it. */
  desks: number;
}

/** A machine with a room open, as `LiveCheckHook3D` publishes it. */
export interface LiveMachine3D {
  id: string;
  /** The name its plaques show. */
  name: string;
  colour: Rgb;
  /** The ids of its rooms, its first first. */
  rooms: number[];
}

/** `LiveCheckHook3D`'s state. */
export interface LiveState3D {
  frames: number;
  zoom: number;
  /** Frame px the world origin's pixel is at. */
  origin: [number, number];
  snapshots: number;
  /** How many agents the roster holds: the office draws a character for each. */
  roster: number;
  characters: LiveCharacter3D[];
  machines: LiveMachine3D[];
  /** The CTO, at its desk: no agent of the roster. */
  cto: {
    tile: [number, number];
    posture: string;
    clip: string;
    /** Which body it is drawn with, as every character's. */
    detail: 'NEAR' | 'FAR';
    root: [number, number, number];
    feet: [number, number];
    head: [number, number];
  } | null;
  leaving: number;
  /** Every open room, the hub's first. */
  rooms: LiveRoom3D[];
  /** Where every open room lands in the frame at the current view. */
  frameBounds: FrameBounds;
  /** Triangles the rooms and their characters draw. */
  triangles: number;
  /** Every open room's stateful items (the PCs), by uid. */
  screens: Record<string, string>;
  hovered: number | null;
  label: {
    id: number;
    anchor: [number, number];
    card: Rect;
    gauge: Rect | null;
    lines: string[];
  } | null;
  jars: Array<{ id: string; beans: number; rect: Rect }>;
  /** The work icons' ink (their ring and glyphs) and the fill of each state. */
  iconPalette: { ink: Rgb; fills: Record<WorkState, Rgb> };
}

/** A colour's 8-bit sRGB channels. */
export type Rgb = [number, number, number];

/** From this zoom on characters are drawn with the near body, as OfficeLive3D switches them. */
export const NEAR_ZOOM = 2;

/** Every character drawn with the body the zoom needs. */
export function detailFailures(label: string, state: LiveState3D): string[] {
  const expected = state.zoom >= NEAR_ZOOM ? 'NEAR' : 'FAR';
  const wrong = [...state.characters, ...(state.cto ? [state.cto] : [])].filter(
    (character) => character.detail !== expected,
  );
  return wrong.length > 0
    ? [`${label}: ${wrong.length} characters drawn ${wrong[0].detail} at zoom ${state.zoom}`]
    : [];
}

/** What an agent does, as far as the clip it plays tells. */
export type Activity = 'typing' | 'reading' | 'permission' | 'resting';

/** Grid tiles as "col,row" keys. */
export type TileSet = Set<string>;

export const tileKey = (col: number, row: number): string => `${col},${row}`;

/** The tiles of `room` a character may walk on, in the office's grid. */
export function walkableIn(room: LiveRoom3D): TileSet {
  const walkable: TileSet = new Set();
  room.walkable.forEach((cells, row) => {
    for (let col = 0; col < cells.length; col++) {
      if (cells[col] === '1') walkable.add(tileKey(room.origin[0] + col, room.origin[1] + row));
    }
  });
  return walkable;
}

/** Every tile a character may walk on: the rooms' free floor and the wall tile of every open doorway, the only way from one room into the next. */
function walkableOffice(state: LiveState3D): TileSet {
  const walkable: TileSet = new Set();
  for (const room of state.rooms) {
    for (const tile of walkableIn(room)) walkable.add(tile);
    for (const doorway of room.doorways)
      if (doorway.open) walkable.add(tileKey(doorway.wall[0], doorway.wall[1]));
  }
  return walkable;
}

/** The open machine rooms, of `machine` when given. */
export function machineRooms(state: LiveState3D, machine?: string): LiveRoom3D[] {
  return state.rooms.filter(
    (room) => room.model === 'machine_room' && (machine === undefined || room.machine === machine),
  );
}

/** Every step of `trail` to a neighbouring walkable tile of the office, a
 * diagonal one past two walkable tiles, so from room to room only through an
 * open doorway, from the tile inside the entrance of the room its place is in
 * to the tile its seat is approached from or to its standing spot. */
export function trailFailures(
  character: LiveCharacter3D,
  state: LiveState3D,
  scene: OfficeScene3D,
): string[] {
  const label = `agent ${character.id}`;
  const failures: string[] = [];
  const trail = character.trail;
  if (trail.length === 0) return [`${label}: walked no tile`];
  const room = state.rooms.find((candidate) => candidate.id === character.room);
  if (!room) return [`${label}: its room ${character.room} is not open`];
  const walkable = walkableOffice(state);
  const [insideCol, insideRow] = room.entrance.inside;
  if (trail[0][0] !== insideCol || trail[0][1] !== insideRow) {
    failures.push(
      `${label}: came in at ${trail[0]}, not inside its room's entrance ${room.entrance.inside}`,
    );
  }
  for (const [index, [col, row]] of trail.entries()) {
    if (!walkable.has(tileKey(col, row)))
      failures.push(`${label}: walked onto ${col},${row}, which is not free floor`);
    if (index === 0) continue;
    const [fromCol, fromRow] = trail[index - 1];
    const dcol = col - fromCol;
    const drow = row - fromRow;
    if (Math.max(Math.abs(dcol), Math.abs(drow)) !== 1) {
      failures.push(`${label}: stepped from ${fromCol},${fromRow} to ${col},${row}`);
    } else if (
      dcol !== 0 &&
      drow !== 0 &&
      !(
        walkable.has(tileKey(fromCol + dcol, fromRow)) &&
        walkable.has(tileKey(fromCol, fromRow + drow))
      )
    ) {
      failures.push(`${label}: cut the corner from ${fromCol},${fromRow} to ${col},${row}`);
    }
  }
  const destination = destinationOf(character, scene);
  const [lastCol, lastRow] = trail[trail.length - 1];
  if (lastCol !== destination[0] || lastRow !== destination[1]) {
    failures.push(`${label}: walked to ${lastCol},${lastRow}, not to ${destination}`);
  }
  return failures;
}

/** Where a character walks to: its spot, its seat's approach as the first
 * frame's room gives it, or what a room opened since reports. */
function destinationOf(character: LiveCharacter3D, scene: OfficeScene3D): [number, number] {
  if (character.spot) return character.spot;
  const seats = scene.rooms.flatMap((room) => room.seats);
  return seats.find((seat) => seat.id === character.seat)?.approach ?? character.destination;
}

/** What a zone's places are: the seats an agent may be given in the module
 * of `model` and the standing spots inside its zone. */
function zoneCapacity(scene: OfficeScene3D, model: string, zone: string): number {
  const room = scene.rooms.find((candidate) => candidate.model === model);
  if (!room) return 0;
  const seats = room.seats.filter((seat) => seat.approach !== null && seat.id !== room.ctoSeat);
  const spots = room.standing.filter(
    ([col, row]) => room.zones[row - room.origin[1]]?.[col - room.origin[0]] === zone,
  );
  return seats.length + spots.length;
}

/** Where every settled agent belongs: at work at a workstation of a room of
 * its own machine, with a permission request in the CTO's office, done or
 * waiting for input in the break room off any workstation, no one on the
 * CTO's seat, no seat or spot held twice, and no one in another machine's
 * room. An agent whose zone is full stands on a lobby spot of its own
 * machine's rooms instead. */
export function placeFailures(state: LiveState3D, scene: OfficeScene3D): string[] {
  const failures: string[] = [];
  const held = new Map<string, number>();
  const ctoSeat = scene.rooms.find((room) => room.model === 'cto_office')?.ctoSeat;
  const inZone = (zone: string) => state.characters.filter((c) => c.zone === zone).length;
  for (const character of state.characters) {
    const where = character.seat ?? `${character.spot}`;
    const label = `agent ${character.id} at ${where}`;
    const holder = held.get(where);
    if (holder !== undefined) failures.push(`${label}, which agent ${holder} holds too`);
    held.set(where, character.id);
    if (character.seat === ctoSeat) failures.push(`${label}, the CTO's own seat`);
    if (character.roomMachine !== '' && character.roomMachine !== character.machine)
      failures.push(
        `${label}, in a room of machine ${character.roomMachine}, not ${character.machine}`,
      );
    if (character.moving) continue;
    const atDesk = character.pose === WORKSTATION_POSE && character.zone !== 'ctoOffice';
    const inLobby =
      character.zone === '' &&
      character.spot !== null &&
      character.roomMachine === character.machine;
    if (character.wait === 'PERMISSION_REQUEST') {
      if (
        character.zone !== 'ctoOffice' &&
        !(inLobby && inZone('ctoOffice') >= zoneCapacity(scene, 'cto_office', 'C'))
      )
        failures.push(`${label}: asks for a permission outside the CTO's office`);
    } else if (character.active && character.wait === 'NONE') {
      if (!atDesk || character.roomMachine !== character.machine)
        failures.push(`${label}: at work away from a workstation of its own machine`);
    } else if (
      atDesk ||
      !(
        character.zone === 'breakRoom' ||
        (inLobby && inZone('breakRoom') >= zoneCapacity(scene, 'break_room', 'B'))
      )
    ) {
      failures.push(`${label}: idle outside the break room or at a workstation`);
    }
  }
  return failures;
}

/** The CTO at its desk, typing, and never one of the roster's characters. */
export function ctoFailures(state: LiveState3D, scene: OfficeScene3D): string[] {
  const ctoSeat = scene.rooms.find((room) => room.model === 'cto_office')?.ctoSeat;
  const seat = scene.rooms
    .flatMap((room) => room.seats)
    .find((candidate) => candidate.id === ctoSeat);
  if (!state.cto || !seat) return ['no CTO at its desk'];
  const failures: string[] = [];
  if (state.cto.posture !== 'SEATED' || state.cto.clip !== CLIPS.typing)
    failures.push(
      `the CTO is ${state.cto.posture} playing ${state.cto.clip}, not typing at its desk`,
    );
  const gap = Math.hypot(state.cto.root[0] - seat.col - 0.5, state.cto.root[2] - seat.row - 0.5);
  if (gap > 1) failures.push(`the CTO stands ${gap.toFixed(2)} m off its seat ${seat.id}`);
  if (seat.keyboard && state.screens[seat.keyboard] !== PC_ON)
    failures.push(`the CTO's PC ${seat.keyboard} is ${state.screens[seat.keyboard]}`);
  return failures;
}

/** Every seat of `room` posed by what stands before it: a workstation only
 * where a drawn-up chair faces a desk-height top, with a PC facing it or a
 * laptop on it, every other seat a lounge seat with nothing to type on. */
export function seatPoseFailures(
  scene: OfficeScene3D,
  room: SceneRoom3D,
  layout: OfficeLayout,
  manifest: OfficeManifest,
): string[] {
  const failures: string[] = [];
  const itemAt = new Map<
    string,
    Array<{ uid: string; item: string; category: string; heightZ: number; facing: string }>
  >();
  for (const placed of layout.furniture) {
    const found = itemOf(manifest, placed.type);
    if (!found) continue;
    for (let row = 0; row < found.depth; row++) {
      for (let col = 0; col < found.width; col++) {
        const key = tileKey(placed.col + col, placed.row + row);
        itemAt.set(key, [
          ...(itemAt.get(key) ?? []),
          {
            uid: placed.uid,
            item: found.item.id,
            category: found.item.category,
            heightZ: found.item.heightZ,
            facing: ORIENTATION_FACINGS[found.orientation ?? 'front'],
          },
        ]);
      }
    }
  }
  const itemOfSeat = new Map(room.placements.map((placement) => [placement.uid, placement.item]));
  for (const seat of room.seats) {
    const [dcol, drow] = FACING_STEPS[seat.facing];
    const faced =
      itemAt.get(tileKey(seat.col - room.origin[0] + dcol, seat.row - room.origin[1] + drow)) ?? [];
    const isDrawnUp =
      (scene.librarySeatPulls[itemOfSeat.get(seat.id.split(':')[0]) ?? ''] ?? 0) > 0;
    const facesDesk = faced.some(
      (item) => item.category === DESKS_CATEGORY && item.heightZ === DESK_HEIGHT_Z,
    );
    const expected = isDrawnUp && facesDesk ? WORKSTATION_POSE : LOUNGE_POSE;
    if (seat.pose !== expected)
      failures.push(
        `seat ${seat.id}: posed ${seat.pose}, what stands before it makes it ${expected}`,
      );
    failures.push(...keyboardFailures(seat, faced));
  }
  return failures;
}

function keyboardFailures(
  seat: Seat3D,
  faced: Array<{ uid: string; item: string; facing: string }>,
): string[] {
  const facingPc = faced.find(
    (item) => item.item === PC_ITEM && item.facing === OPPOSITE_FACINGS[seat.facing],
  );
  if (seat.pose === LOUNGE_POSE) {
    return seat.keyboard || seat.laptop ? [`seat ${seat.id}: a lounge seat with a keyboard`] : [];
  }
  if (seat.keyboard) {
    return seat.keyboard === facingPc?.uid
      ? []
      : [`seat ${seat.id}: types on ${seat.keyboard}, not on the PC facing it`];
  }
  if (facingPc) return [`seat ${seat.id}: types on a laptop beside the PC facing it`];
  return seat.laptop ? [] : [`seat ${seat.id}: a workstation with no keyboard`];
}

/** The clip an agent doing `activity` plays where `character` is, as OfficeLive3D maps it. */
export function expectedClip(character: LiveCharacter3D, activity: Activity): string {
  if (character.seat === null)
    return activity === 'permission' ? CLIPS.raisingHand : CLIPS.standing;
  if (activity === 'permission') return CLIPS.raisingHandSeated;
  if (character.pose !== WORKSTATION_POSE || activity === 'resting') return CLIPS.resting;
  return activity === 'reading' ? CLIPS.reading : CLIPS.typing;
}

/** A settled character on its seat or spot, playing what its agent does, never typing or reading off a workstation. */
export function settledFailures(character: LiveCharacter3D, activity: Activity): string[] {
  const label = `agent ${character.id}`;
  const failures: string[] = [];
  if (character.moving) return [`${label}: still on its way`];
  const clip = expectedClip(character, activity);
  if (character.clip !== clip)
    failures.push(
      `${label}: plays ${character.clip}, ${activity} at ${character.seat ?? 'its spot'} plays ${clip}`,
    );
  if (KEYBOARD_CLIPS.includes(character.clip) && character.pose !== WORKSTATION_POSE) {
    failures.push(
      `${label}: ${character.clip} on ${character.seat ?? 'its feet'}, which has no keyboard`,
    );
  }
  if (character.seatRoot) {
    const gap = Math.hypot(
      ...character.root.map((value, axis) => value - character.seatRoot![axis]),
    );
    if (gap > SEATED_TOLERANCE_M)
      failures.push(`${label}: root ${gap.toFixed(4)} m off its seat's`);
  } else if (
    character.spot &&
    (character.tile[0] !== character.spot[0] || character.tile[1] !== character.spot[1])
  ) {
    failures.push(`${label}: stands on ${character.tile}, not on its spot ${character.spot}`);
  }
  return failures;
}

/** Every work icon, label and jar whole inside the frame. */
export function overlayFailures(
  label: string,
  state: LiveState3D,
  frame: { width: number; height: number },
): string[] {
  const rects: Array<[string, Rect]> = [];
  for (const character of state.characters) {
    if (character.icon) rects.push([`agent ${character.id}'s icon`, character.icon.rect]);
  }
  if (state.label) rects.push(['the label', state.label.card]);
  if (state.label?.gauge) rects.push(['the gauge', state.label.gauge]);
  for (const jar of state.jars) rects.push([`jar ${jar.id}`, jar.rect]);
  return rects
    .filter(
      ([, [x, y, width, height]]) =>
        x < 0 || y < 0 || x + width > frame.width || y + height > frame.height,
    )
    .map(
      ([what, rect]) =>
        `${label}: ${what} at ${rect.join(', ')} leaves the ${frame.width} × ${frame.height} frame`,
    );
}

/**
 * Every state's icon parted from each backdrop by its ring or its fill, and
 * its glyph readable on its fill.
 */
export function iconContrastFailures(palette: LiveState3D['iconPalette']): string[] {
  const failures: string[] = [];
  for (const state of WORK_STATES) {
    const fill = palette.fills[state];
    if (!fill) {
      failures.push(`${state}: no fill`);
      continue;
    }
    const glyph = contrastRatio(palette.ink, fill);
    if (glyph < GLYPH_CONTRAST)
      failures.push(`${state}: glyph ${glyph.toFixed(2)}:1 on its ${fill.join(', ')} fill`);
    for (const [backdrop, color] of Object.entries(ICON_BACKDROPS)) {
      const edge = Math.max(contrastRatio(palette.ink, color), contrastRatio(fill, color));
      if (edge < EDGE_CONTRAST)
        failures.push(`${state}: ${edge.toFixed(2)}:1 against the ${backdrop} ${color.join(', ')}`);
    }
  }
  return failures;
}

/** WCAG 2.2's contrast ratio of two colours. */
function contrastRatio(a: Rgb, b: Rgb): number {
  const [darker, lighter] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => x - y);
  return (lighter + 0.05) / (darker + 0.05);
}

function relativeLuminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function itemOf(
  manifest: OfficeManifest,
  frameId: string,
): {
  item: OfficeManifest['furniture'][number];
  orientation: string | null;
  width: number;
  depth: number;
} | null {
  for (const item of manifest.furniture) {
    for (const variant of item.variants) {
      if (variant.frames.some((frame) => frame.id === frameId)) {
        return {
          item,
          orientation: variant.orientation,
          width: variant.footprint.width,
          depth: variant.footprint.depth,
        };
      }
    }
  }
  return null;
}
