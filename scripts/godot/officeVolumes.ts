/**
 * The Godot client's occlusion volumes (godot/scripts/occlusion_volume.gd),
 * reimplemented for the reference office: every sprite stands in boxes in
 * world px (x along +col, y along +row, z up), and each of its pixels takes
 * the depth of the front-most box surface along its view ray. On the ray of
 * iso pixel (X, Y), depth s = x + y gives x = (s + X) / 2, y = (s - X) / 2
 * and z = s / 2 - Y, and a larger s is nearer the viewer.
 */
import {
  TILE_SIZE,
  WALL_GLASS_HEIGHT_PX,
  WALL_HEIGHT_PX,
} from '../../core/src/assets/constants.js';
import type { FurnitureItem, FurnitureVariant } from '../../core/src/assets/officeManifest.js';

export type Vec3 = readonly [number, number, number];

export interface Box {
  low: Vec3;
  high: Vec3;
}

export interface OcclusionVolume {
  boxes: Box[];
  /** The box whose front faces a pixel missing every box takes. */
  fallback: number;
}

export type Facing = 'down' | 'up' | 'left' | 'right';

/** occlusion_volume.gd's constants. */
export const WALL_ITEM_DEPTH_PX = 1;
export const BACKREST_DEPTH_PX = 4;
export const TIE_PER_HEIGHT_PX = 1 / 128;
export const TIE_PER_CENTRE_PX = 1 / 32768;
/** The current client's glass pane half-thickness (isoWalls.ts). */
const PANE_HALF_THICKNESS_PX = 1;

const box = (low: Vec3, high: Vec3): Box => ({ low, high });

export function furnitureVolume(
  item: FurnitureItem,
  variant: FurnitureVariant,
  col: number,
  row: number,
): OcclusionVolume {
  const x0 = col * TILE_SIZE;
  const y0 = row * TILE_SIZE;
  const x1 = (col + variant.footprint.width) * TILE_SIZE;
  const y1 = (row + variant.footprint.depth) * TILE_SIZE;
  const top = item.heightZ;
  if (item.placement === 'wall') {
    const slab =
      variant.orientation === 'right'
        ? box([x1, y0, 0], [x1 + WALL_ITEM_DEPTH_PX, y1, top])
        : box([x0, y1, 0], [x1, y1 + WALL_ITEM_DEPTH_PX, top]);
    return { boxes: [slab], fallback: 0 };
  }
  if (item.occlusionSplitZ === null)
    return { boxes: [box([x0, y0, 0], [x1, y1, top])], fallback: 0 };
  const split = item.occlusionSplitZ;
  const seat = box([x0, y0, 0], [x1, y1, split]);
  const backrest = {
    back: box([x0, y1 - BACKREST_DEPTH_PX, split], [x1, y1, top]),
    left: box([x1 - BACKREST_DEPTH_PX, y0, split], [x1, y1, top]),
    right: box([x0, y0, split], [x0 + BACKREST_DEPTH_PX, y1, top]),
    front: box([x0, y0, split], [x1, y0 + BACKREST_DEPTH_PX, top]),
  }[variant.orientation ?? 'front'];
  return { boxes: [seat, backrest], fallback: 1 };
}

/** A wall tile's volume: the whole tile for a back wall, its panes for glass. */
export function wallVolume(
  col: number,
  row: number,
  backWall: boolean,
  alongCols: boolean,
  alongRows: boolean,
): OcclusionVolume {
  const x0 = col * TILE_SIZE;
  const y0 = row * TILE_SIZE;
  if (backWall) {
    return {
      boxes: [box([x0, y0, 0], [x0 + TILE_SIZE, y0 + TILE_SIZE, WALL_HEIGHT_PX])],
      fallback: 0,
    };
  }
  const low = TILE_SIZE / 2 - PANE_HALF_THICKNESS_PX;
  const high = TILE_SIZE / 2 + PANE_HALF_THICKNESS_PX;
  const boxes: Box[] = [];
  if (alongCols || !alongRows) {
    boxes.push(box([x0, y0 + low, 0], [x0 + TILE_SIZE, y0 + high, WALL_GLASS_HEIGHT_PX]));
  }
  if (alongRows) {
    boxes.push(box([x0 + low, y0, 0], [x0 + high, y0 + TILE_SIZE, WALL_GLASS_HEIGHT_PX]));
  }
  return { boxes, fallback: 0 };
}

export function standingVolume(
  feet: { x: number; y: number },
  halfWidth: number,
  height: number,
): OcclusionVolume {
  return {
    boxes: [
      box(
        [feet.x - halfWidth, feet.y - halfWidth, 0],
        [feet.x + halfWidth, feet.y + halfWidth, height],
      ),
    ],
    fallback: 0,
  };
}

/** The seat tile, moved forward by a backrest's depth (occlusion_volume.gd's seated()). */
export function seatedVolume(
  seat: { col: number; row: number },
  facing: Facing,
  height: number,
): OcclusionVolume {
  const forward = {
    down: [0, BACKREST_DEPTH_PX],
    up: [0, -BACKREST_DEPTH_PX],
    right: [BACKREST_DEPTH_PX, 0],
    left: [-BACKREST_DEPTH_PX, 0],
  }[facing];
  const x0 = seat.col * TILE_SIZE + forward[0];
  const y0 = seat.row * TILE_SIZE + forward[1];
  return { boxes: [box([x0, y0, 0], [x0 + TILE_SIZE, y0 + TILE_SIZE, height])], fallback: 0 };
}

/** Depth added to every surface of `volume` so that equal depths never tie. */
function tieBreak(volume: OcclusionVolume): number {
  const top = Math.max(0, ...volume.boxes.map((b) => b.high[2]));
  const [footprint] = volume.boxes;
  const centre = footprint.low[0] + footprint.high[0] + footprint.low[1] + footprint.high[1];
  return top * TIE_PER_HEIGHT_PX + centre * TIE_PER_CENTRE_PX;
}

export interface SurfaceHit {
  /** Depth of the surface, tie break included. */
  s: number;
  /** The box the ray hit nearest the viewer, or -1 when it missed them all. */
  box: number;
}

/** The surface `volume` shows on the ray of iso pixel (x, y). */
export function surfaceAt(volume: OcclusionVolume, x: number, y: number): SurfaceHit {
  let nearest = Number.NEGATIVE_INFINITY;
  let hitBox = -1;
  volume.boxes.forEach(({ low, high }, index) => {
    const enter = Math.max(2 * low[0] - x, 2 * low[1] + x, 2 * (low[2] + y));
    const leave = Math.min(2 * high[0] - x, 2 * high[1] + x, 2 * (high[2] + y));
    if (enter <= leave && leave > nearest) {
      nearest = leave;
      hitBox = index;
    }
  });
  if (hitBox < 0) {
    const { high } = volume.boxes[volume.fallback];
    nearest = Math.min(2 * high[0] - x, 2 * high[1] + x);
  }
  return { s: nearest + tieBreak(volume), box: hitBox };
}

/** Distance towards the viewer, along the camera's back axis, of world px (x, y, z): Godot's transparent sort key. */
export function towardsViewer([x, y, z]: Vec3): number {
  return 0.6123724356957945 * (x + y) + 0.5 * 0.816496580927726 * z;
}
