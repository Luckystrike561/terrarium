/**
 * What the 3D scenes must hold, worked out from the same office manifest and
 * layout the current client draws: every furniture item of the manifest in
 * the showroom, every item of the default layout at its cell and rotation,
 * a sitter on every seat the current client's seat rule finds, and the
 * reference sizes the office is built to.
 */
import fs from 'node:fs';
import path from 'node:path';

import { layoutToSeats } from '../../webview-ui/src/office/layout/layoutSerializer.js';
import { Direction } from '../../webview-ui/src/office/types.js';
import { loadReferenceOffice } from './officeReference.js';

/** Blender's units.scaled_height: a manifest height on the 3D office's real-world scale, in metres. */
const HEIGHT_AT_FLOOR_M = 0.17;
const HEIGHT_M_PER_PX = 0.047;
const ORIENTATION_YAW_DEG: Record<string, number> = { front: 0, right: 90, back: 180, left: -90 };
const FACING_YAW_DEG: Record<Direction, number> = {
  [Direction.DOWN]: 0,
  [Direction.UP]: 180,
  [Direction.RIGHT]: 90,
  [Direction.LEFT]: -90,
};
/** Blender's office.seat_marker_name: Godot refuses `:` in a node name. */
const SEAT_PREFIX = 'Seat_';
const SIT_CLIP = 'sit';
/** Positions are read back from 32-bit floats. */
const POSITION_TOLERANCE = 1e-3;
const YAW_TOLERANCE_DEG = 0.1;

/** The sizes the issue holds the scale to, in metres: [min, max]. */
export const REFERENCE_SIZES_M: Record<string, [number, number]> = {
  workerHeight: [1.6, 1.8],
  deskWidth: [1.2, 1.6],
  deskHeight: [0.7, 0.8],
  seatHeight: [0.43, 0.47],
  monitorTop: [1.3, 1.5],
};

interface ManifestVariant {
  orientation: string | null;
  footprint: { width: number; depth: number };
  frames: { id: string }[];
}

interface ManifestItem {
  id: string;
  seatZ: number | null;
  variants: ManifestVariant[];
}

export interface PlacedSpot {
  x: number;
  z: number;
  yawDeg: number;
}

export interface SeatSpot extends PlacedSpot {
  y: number;
}

export interface OfficeExpectations {
  manifestItems: string[];
  furniture: Map<string, PlacedSpot>;
  seats: Map<string, SeatSpot>;
}

export interface FurnitureReport {
  x: number;
  z: number;
  yawDeg: number;
  triangles: number;
}

export interface SitterReport {
  seat: string;
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  clip: string;
}

export interface OfficeSceneReport {
  furniture: Record<string, FurnitureReport>;
  sitters: SitterReport[];
  modelLoadMs: Record<string, number>;
  frameTriangles: number;
  frameDrawCalls: number;
  frameObjects: number;
}

export function scaledHeight(manifestPx: number): number {
  return HEIGHT_AT_FLOOR_M + HEIGHT_M_PER_PX * manifestPx;
}

export async function loadExpectations(distRoot: string): Promise<OfficeExpectations> {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(distRoot, 'assets', 'office-manifest.json'), 'utf8'),
  ) as { furniture: ManifestItem[] };
  const variants = new Map<string, { item: ManifestItem; variant: ManifestVariant }>();
  for (const item of manifest.furniture) {
    for (const variant of item.variants) {
      for (const frame of variant.frames) variants.set(frame.id, { item, variant });
    }
  }
  const { layout } = await loadReferenceOffice(distRoot, null);
  const furniture = new Map<string, PlacedSpot>();
  const seatHeights = new Map<string, number>();
  for (const placed of layout.furniture) {
    const found = variants.get(placed.type);
    if (!found) throw new Error(`the layout places ${placed.type}, which the manifest lacks`);
    const { width, depth } = found.variant.footprint;
    furniture.set(placed.uid, {
      x: placed.col + width / 2,
      z: placed.row + depth / 2,
      yawDeg: ORIENTATION_YAW_DEG[found.variant.orientation ?? 'front'],
    });
    if (found.item.seatZ !== null) seatHeights.set(placed.uid, scaledHeight(found.item.seatZ));
  }
  const seats = new Map<string, SeatSpot>();
  for (const seat of layoutToSeats(layout.furniture).values()) {
    const height = seatHeights.get(seat.uid.split(':')[0]);
    if (height === undefined) throw new Error(`seat ${seat.uid} is on an item with no seat height`);
    seats.set(SEAT_PREFIX + seat.uid.replaceAll(':', '_'), {
      x: seat.seatCol + 0.5,
      y: height,
      z: seat.seatRow + 0.5,
      yawDeg: FACING_YAW_DEG[seat.facingDir],
    });
  }
  return { manifestItems: manifest.furniture.map((item) => item.id), furniture, seats };
}

function sameYaw(a: number, b: number): boolean {
  const difference = ((((a - b) % 360) + 540) % 360) - 180;
  return Math.abs(difference) <= YAW_TOLERANCE_DEG;
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= POSITION_TOLERANCE;
}

/** Every manifest item in the showroom, and nothing else. */
export function showroomFailures(items: string[], expected: OfficeExpectations): string[] {
  const shown = new Set(items);
  const failures = expected.manifestItems
    .filter((id) => !shown.has(id))
    .map((id) => `furniture3d: ${id} is missing`);
  const known = new Set(expected.manifestItems);
  failures.push(
    ...items.filter((id) => !known.has(id)).map((id) => `furniture3d: ${id} is no manifest item`),
  );
  return failures;
}

/** Every layout item drawn at its cell and rotation, a sitter on every seat and nowhere else. */
export function officeFailures(report: OfficeSceneReport, expected: OfficeExpectations): string[] {
  const failures: string[] = [];
  for (const [uid, spot] of expected.furniture) {
    const drawn = report.furniture[uid];
    if (!drawn) failures.push(`office3d: furniture ${uid} is missing`);
    else if (drawn.triangles === 0) failures.push(`office3d: furniture ${uid} has no triangles`);
    else if (
      !near(drawn.x, spot.x) ||
      !near(drawn.z, spot.z) ||
      !sameYaw(drawn.yawDeg, spot.yawDeg)
    )
      failures.push(
        `office3d: furniture ${uid} at (${drawn.x}, ${drawn.z}) turned ${drawn.yawDeg}°, expected (${spot.x}, ${spot.z}) turned ${spot.yawDeg}°`,
      );
  }
  for (const uid of Object.keys(report.furniture)) {
    if (!expected.furniture.has(uid))
      failures.push(`office3d: furniture ${uid} is not in the layout`);
  }
  const sitters = new Map(report.sitters.map((sitter) => [sitter.seat, sitter]));
  for (const [name, seat] of expected.seats) {
    const sitter = sitters.get(name);
    if (!sitter) failures.push(`office3d: nobody sits on ${name}`);
    else if (
      !near(sitter.x, seat.x) ||
      !near(sitter.y, seat.y) ||
      !near(sitter.z, seat.z) ||
      !sameYaw(sitter.yawDeg, seat.yawDeg) ||
      sitter.clip !== SIT_CLIP
    )
      failures.push(
        `office3d: the sitter on ${name} is at (${sitter.x}, ${sitter.y}, ${sitter.z}) turned ${sitter.yawDeg}° playing ${sitter.clip}, expected (${seat.x}, ${seat.y}, ${seat.z}) turned ${seat.yawDeg}° sitting`,
      );
  }
  for (const name of sitters.keys()) {
    if (!expected.seats.has(name)) failures.push(`office3d: a sitter on ${name}, which is no seat`);
  }
  return failures;
}

/** Each measured reference size within the range the scale is held to. */
export function scaleFailures(sizes: Record<string, number>): string[] {
  return Object.entries(REFERENCE_SIZES_M).flatMap(([name, [min, max]]) => {
    const size = sizes[name];
    return typeof size === 'number' && size >= min && size <= max
      ? []
      : [`scale_check3d: ${name} is ${size} m, expected ${min} to ${max} m`];
  });
}
