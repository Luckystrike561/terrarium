/**
 * What `npm run godot:office3d` holds the 3D office's live agents to,
 * worked out from the bundled default layout and the office manifest on
 * their own rather than from what Blender wrote into the room: where a
 * character may walk (floor no floor item stands on), how it walks (a step
 * to one of the eight neighbouring tiles, a diagonal one only past two
 * walkable tiles), which seats have a keyboard before them, what a character
 * plays for what its agent does, that no overlay leaves the frame, and that
 * every work icon stands out from the mint wall and the walnut floor.
 */
import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import type { OfficeLayout } from '../../webview-ui/src/office/types.js';
import type { OfficeScene3D, Seat3D } from './office3dExpectations.js';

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
  seat: string | null;
  pose: string | null;
  seatRoot: [number, number, number] | null;
  spot: [number, number] | null;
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

/** `LiveCheckHook3D`'s state. */
export interface LiveState3D {
  frames: number;
  zoom: number;
  snapshots: number;
  /** How many agents the roster holds, of every floor: the office draws a character for each. */
  roster: number;
  characters: LiveCharacter3D[];
  leaving: number;
  /** Triangles the room and its characters draw. */
  triangles: number;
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
  const wrong = state.characters.filter((character) => character.detail !== expected);
  return wrong.length > 0
    ? [`${label}: ${wrong.length} characters drawn ${wrong[0].detail} at zoom ${state.zoom}`]
    : [];
}

/** What an agent does, as far as the clip it plays tells. */
export type Activity = 'typing' | 'reading' | 'permission' | 'resting';

/** Grid tiles as "col,row" keys. */
export type TileSet = Set<string>;

export const tileKey = (col: number, row: number): string => `${col},${row}`;

/** The floor tiles of `layout` no floor item stands on. */
export function walkableTiles(layout: OfficeLayout, manifest: OfficeManifest): TileSet {
  const covered: TileSet = new Set();
  for (const placed of layout.furniture) {
    const found = itemOf(manifest, placed.type);
    if (!found || found.item.placement !== 'floor') continue;
    for (let row = 0; row < found.depth; row++) {
      for (let col = 0; col < found.width; col++)
        covered.add(tileKey(placed.col + col, placed.row + row));
    }
  }
  const walkable: TileSet = new Set();
  for (let row = 0; row < layout.rows; row++) {
    for (let col = 0; col < layout.cols; col++) {
      const tile = layout.tiles[row * layout.cols + col];
      const isFloor = tile !== manifest.tiles.voidTile && tile !== manifest.tiles.wall.tile;
      if (isFloor && !covered.has(tileKey(col, row))) walkable.add(tileKey(col, row));
    }
  }
  return walkable;
}

/** Every step of `trail` to a neighbouring walkable tile, a diagonal one past
 * two walkable tiles, from the door's entry to the tile its seat is
 * approached from or to its standing spot. */
export function trailFailures(
  character: LiveCharacter3D,
  scene: OfficeScene3D,
  walkable: TileSet,
): string[] {
  const label = `agent ${character.id}`;
  const failures: string[] = [];
  const trail = character.trail;
  if (trail.length === 0) return [`${label}: walked no tile`];
  const [entryCol, entryRow] = scene.door.entry;
  if (trail[0][0] !== entryCol || trail[0][1] !== entryRow) {
    failures.push(`${label}: came in at ${trail[0]}, not at the door's ${scene.door.entry}`);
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
  if (destination && (lastCol !== destination[0] || lastRow !== destination[1])) {
    failures.push(`${label}: walked to ${lastCol},${lastRow}, not to ${destination}`);
  }
  return failures;
}

function destinationOf(character: LiveCharacter3D, scene: OfficeScene3D): [number, number] | null {
  if (character.spot) return character.spot;
  return scene.seats.find((seat) => seat.id === character.seat)?.approach ?? null;
}

/** Desks belong to whoever is working them: once the office settles, no
 * agent at work sits on a lounge seat or stands while an agent that is done
 * or waits for input holds a workstation. */
export function deskFailures(state: LiveState3D): string[] {
  const settled = state.characters.filter((character) => !character.moving);
  const idleAtDesks = settled.filter(
    (character) => character.pose === WORKSTATION_POSE && character.active === false,
  );
  const workingElsewhere = settled.filter(
    (character) =>
      character.pose !== WORKSTATION_POSE && character.active === true && character.wait === 'NONE',
  );
  if (idleAtDesks.length === 0 || workingElsewhere.length === 0) return [];
  return [
    `agents ${workingElsewhere.map((c) => c.id).join(', ')} work away from a keyboard while agents ${idleAtDesks.map((c) => c.id).join(', ')}, not active, hold workstations`,
  ];
}

/** Every seat posed by what stands before it: a workstation only where a
 * drawn-up chair faces a desk-height top, with a PC facing it or a laptop
 * on it, every other seat a lounge seat with nothing to type on. */
export function seatPoseFailures(
  scene: OfficeScene3D,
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
  const itemOfSeat = new Map(scene.placements.map((placement) => [placement.uid, placement.item]));
  for (const seat of scene.seats) {
    const [dcol, drow] = FACING_STEPS[seat.facing];
    const faced = itemAt.get(tileKey(seat.col + dcol, seat.row + drow)) ?? [];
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
