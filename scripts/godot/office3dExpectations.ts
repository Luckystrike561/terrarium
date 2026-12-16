/**
 * What `npm run godot:office3d` holds the 3D scenes to, worked out from the
 * same sources the 2D clients read: the office's furniture against the
 * bundled default layout and the office manifest, its seats against the
 * current client's own `layoutToSeats` and CTO's office, its framing against
 * the frame, the scale check's measurements against the office's ergonomic
 * scale, and the catalogue against every item of the manifest.
 */
import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import { layoutToSeats } from '../../webview-ui/src/office/layout/layoutSerializer.js';
import type { OfficeLayout } from '../../webview-ui/src/office/types.js';
import { Direction } from '../../webview-ui/src/office/types.js';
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
  /** The tile it is sat down on from, null when the door reaches none. */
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

/** `office3d.gd`'s SCENE_HOOK. */
export interface OfficeScene3D {
  placements: PlacedModel3D[];
  seats: Seat3D[];
  /** The wall tile the entrance door stands on and the floor tile before it. */
  door: { wall: [number, number]; entry: [number, number] };
  /** Where agents stand, nearest the door first: the CTO's office's and the break room's spots among them. */
  standing: Array<[number, number]>;
  /** One string per row, a character per tile: `C` the CTO's office, `B` the break room, `-` neither. */
  zones: string[];
  /** The CTO's own seat. */
  ctoSeat: string;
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

/** Every item of the layout at its cell, as the manifest's variant of its frame
 * and turned to its orientation, and nothing else. */
export function placementFailures(
  placements: readonly PlacedModel3D[],
  layout: OfficeLayout,
  manifest: OfficeManifest,
): string[] {
  const failures: string[] = [];
  if (placements.length !== layout.furniture.length) {
    failures.push(
      `the office places ${placements.length} items, the layout ${layout.furniture.length}`,
    );
  }
  const byUid = new Map(placements.map((placement) => [placement.uid, placement]));
  for (const placed of layout.furniture) {
    const actual = byUid.get(placed.uid);
    const found = variantOf(manifest, placed.type);
    if (!actual || !found) {
      failures.push(`${placed.uid} (${placed.type}) is not in the office`);
      continue;
    }
    const expected = {
      frame: placed.type,
      item: found.item,
      orientation: found.orientation ?? '',
      state: found.state ?? '',
      col: placed.col,
      row: placed.row,
    };
    for (const [key, value] of Object.entries(expected)) {
      const got = actual[key as keyof typeof expected];
      if (got !== value) failures.push(`${placed.uid}: ${key} ${got}, the layout says ${value}`);
    }
    const yawDeg = facingYawDeg(ORIENTATION_FACINGS[expected.orientation]);
    if (yawGapDeg(actual.yawDeg, yawDeg) > YAW_TOLERANCE_DEG) {
      failures.push(
        `${placed.uid}: turned ${actual.yawDeg.toFixed(1)}°, ${expected.orientation || 'front'} is ${yawDeg}°`,
      );
    }
  }
  return failures;
}

/** The current client's seats exactly, each on an item the library gives a
 * seat height, turned to its facing, its sitter's root on the floor or a
 * rug, reserved exactly when the current client keeps it for the CTO, and
 * approached from a tile the door reaches unless reserved. */
export function seatFailures(scene: OfficeScene3D, layout: OfficeLayout): string[] {
  const failures: string[] = [];
  const key = (id: string, col: number, row: number, facing: string) =>
    `${id}@${col},${row}:${facing}`;
  const expected = new Set(
    [...layoutToSeats(layout.furniture).values()].map((seat) =>
      key(seat.uid, seat.seatCol, seat.seatRow, FACING_NAMES[seat.facingDir]),
    ),
  );
  const actual = new Set(scene.seats.map((seat) => key(seat.id, seat.col, seat.row, seat.facing)));
  const missing = [...expected].filter((seat) => !actual.has(seat));
  const extra = [...actual].filter((seat) => !expected.has(seat));
  if (missing.length > 0) failures.push(`seats the office lacks: ${missing.join(' ')}`);
  if (extra.length > 0) failures.push(`seats the current client lacks: ${extra.join(' ')}`);
  const [min, max] = SCALE_RANGES.seatM;
  for (const [item, seatHeight] of Object.entries(scene.librarySeatHeights)) {
    if (seatHeight < min || seatHeight > max) {
      failures.push(`${item}'s seat at ${seatHeight} m, outside ${min} to ${max} m`);
    }
  }
  const agentSeats = new Set(new SeatRules(layout).agentSeats().map((seat) => seat.uid));
  const itemOf = new Map(scene.placements.map((placement) => [placement.uid, placement.item]));
  for (const seat of scene.seats) {
    const item = itemOf.get(seat.id.split(':')[0]) ?? '';
    const seatHeight = scene.librarySeatHeights[item];
    if (seatHeight === undefined) {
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
      failures.push(`seat ${seat.id}: the door reaches no tile beside it`);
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
): { item: string; orientation: string | null; state: string | null } | null {
  for (const item of manifest.furniture) {
    for (const variant of item.variants) {
      if (variant.frames.some((frame) => frame.id === frameId)) {
        return { item: item.id, orientation: variant.orientation, state: variant.state };
      }
    }
  }
  return null;
}
