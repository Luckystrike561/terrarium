/**
 * The office the Godot client must draw, rasterised in Node: the same asset
 * cache the server sends, the webview's own layout migration, colouring,
 * wall tracer, carpet autotiling and tile and furniture placement, then the
 * Godot client's occlusion: every wall, furniture and character pixel takes
 * the depth of its occlusion volume (officeVolumes.ts) and the nearest one
 * shows. The compositing WebGL does is reimplemented: the ground first, the
 * opaque pixels through a depth buffer, then the translucent pixels sprite
 * by sprite back to front, blended source-over where they pass the depth
 * test, all at whole-pixel offsets with nearest-neighbour scaling.
 */
import fs from 'node:fs';
import path from 'node:path';

import { PNG } from 'pngjs';

import type {
  FurnitureItem,
  FurnitureVariant,
  OfficeManifest,
} from '../../core/src/assets/officeManifest.js';
import { OFFICE_MANIFEST_FILE } from '../../core/src/assets/officeManifest.js';
import { buildAssetCache } from '../../server/src/assetReload.js';
import {
  FLOOR_SLAB_LEFT_COLOR,
  FLOOR_SLAB_PX,
  FLOOR_SLAB_RIGHT_COLOR,
} from '../../webview-ui/src/constants.js';
import { floorSlabFaces } from '../../webview-ui/src/office/floorSlab.js';
import type { SlabFace } from '../../webview-ui/src/office/floorSlab.js';
import {
  getColorizedFloorSprite,
  setFloorSprites,
  WALL_COLOR,
} from '../../webview-ui/src/office/floorTiles.js';
import {
  carpetPieceOrigin,
  projectToDiamond,
  tileSpriteOrigin,
} from '../../webview-ui/src/office/iso.js';
import { getWallSprite, isBackWall } from '../../webview-ui/src/office/isoWalls.js';
import { buildDynamicCatalog } from '../../webview-ui/src/office/layout/furnitureCatalog.js';
import {
  layoutToFurnitureInstances,
  layoutToTileMap,
  migrateLayoutColors,
} from '../../webview-ui/src/office/layout/layoutSerializer.js';
import {
  carpetJunctionSprites,
  hasCarpetSprites,
  setCarpetSprites,
} from '../../webview-ui/src/office/sprites/carpetTiles.js';
import type { OfficeLayout, SpriteData } from '../../webview-ui/src/office/types.js';
import { TileType } from '../../webview-ui/src/office/types.js';
import { wallColorToHex } from '../../webview-ui/src/office/wallTiles.js';
import type { Facing, OcclusionVolume, Vec3 } from './officeVolumes.js';
import {
  furnitureVolume,
  seatedVolume,
  standingVolume,
  surfaceAt,
  towardsViewer,
  wallVolume,
} from './officeVolumes.js';

type Rgba = [number, number, number, number];

type GroundItem =
  | { kind: 'sprite'; x: number; y: number; sprite: SpriteData }
  | { kind: 'slab'; face: SlabFace; rgba: Rgba };

/** A sprite standing on the floor, drawn through the depth buffer. */
export interface StandingSprite {
  label: string;
  x: number;
  y: number;
  sprite: SpriteData;
  volume: OcclusionVolume;
  /** World px of the point the sprite stands on, which Godot sorts translucent sprites by. */
  anchor: Vec3;
}

/** A character to place, in office_characters.gd's format. */
export interface CharacterSpec {
  sheet: string;
  frame: string;
  facing?: Facing;
  /** World px under the feet. x + y must be even, so the frame sits on whole iso pixels. */
  feet?: { x: number; y: number };
  /** A tile of a sittable item. */
  seat?: { col: number; row: number };
}

export interface Raster {
  width: number;
  height: number;
  /** RGBA, row-major. */
  data: Uint8Array;
  /** Per pixel, 1 where the topmost layer drawn there is translucent. */
  blended: Uint8Array;
  /** The standing sprites drawn, walls and furniture then characters in spec order. */
  sprites: StandingSprite[];
  /** Per pixel, the index into `sprites` of the opaque pixel shown there, or -1 for the ground and background. */
  owner: Int32Array;
  /** Per pixel, the box of the owner's volume its ray hit nearest, or -1 for a pixel that missed them all. */
  ownerBox: Int8Array;
}

export interface ReferenceOffice {
  /** Layout furniture types the catalog does not know, which neither client draws. */
  unknownFurniture: string[];
  /** The office at `zoom`, its iso origin at (offsetX, offsetY), on `background`, with `characters` placed. */
  render(
    view: {
      zoom: number;
      offsetX: number;
      offsetY: number;
      width: number;
      height: number;
      background: Rgba;
    },
    characters?: CharacterSpec[],
  ): Raster;
}

/** Chair orientation → the facing of its sitter, as office_characters.gd seats them. */
const CHAIR_FACINGS: Record<string, Facing> = {
  front: 'down',
  back: 'up',
  left: 'left',
  right: 'right',
};
/** Adjacent tiles an orientation-less seat looks for a desk on, in order. */
const DESK_DIRECTIONS: Array<{ facing: Facing; dc: number; dr: number }> = [
  { facing: 'up', dc: 0, dr: -1 },
  { facing: 'down', dc: 0, dr: 1 },
  { facing: 'left', dc: -1, dr: 0 },
  { facing: 'right', dc: 1, dr: 0 },
];
/** Pixels under this alpha are transparent, as the server's PNG decoder reads them. */
const PNG_ALPHA_THRESHOLD = 2;

function parseHex(hex: string): Rgba {
  const channel = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return [channel(1), channel(3), channel(5), hex.length > 7 ? channel(7) : 255];
}

/** The office the server would send with this layout (its bundled default when null). */
export async function loadReferenceOffice(
  distRoot: string,
  rawLayout: OfficeLayout | null,
): Promise<ReferenceOffice> {
  const cache = await buildAssetCache(distRoot);
  if (!cache.furniture || !cache.floorTiles || !cache.carpetTiles) {
    throw new Error(`no furniture, floor or carpet assets under ${distRoot}`);
  }
  buildDynamicCatalog({
    catalog: cache.furniture.catalog,
    sprites: Object.fromEntries(cache.furniture.sprites),
  });
  setFloorSprites(cache.floorTiles);
  setCarpetSprites(cache.carpetTiles);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(distRoot, 'assets', OFFICE_MANIFEST_FILE), 'utf8'),
  ) as OfficeManifest;
  const layout = migrateLayoutColors(rawLayout ?? (cache.defaultLayout as unknown as OfficeLayout));
  const known = new Set(cache.furniture.catalog.map((entry) => entry.id));
  const ground = groundItems(layout);
  const office = officeSprites(layout, manifest);
  const sheets = new Map<string, PNG>();
  const sheet = (file: string) => {
    let png = sheets.get(file);
    if (!png)
      sheets.set(file, (png = PNG.sync.read(fs.readFileSync(path.join(distRoot, 'assets', file)))));
    return png;
  };
  return {
    unknownFurniture: layout.furniture.map((f) => f.type).filter((type) => !known.has(type)),
    render: (view, characters = []) =>
      composite(
        ground,
        [...office, ...characters.map((spec) => characterSprite(spec, manifest, layout, sheet))],
        view,
      ),
  };
}

function groundItems(layout: OfficeLayout): GroundItem[] {
  const tileMap = layoutToTileMap(layout);
  const items: GroundItem[] = floorSlabFaces(tileMap, FLOOR_SLAB_PX).map((face) => ({
    kind: 'slab',
    face,
    rgba: parseHex(face.side === 'left' ? FLOOR_SLAB_LEFT_COLOR : FLOOR_SLAB_RIGHT_COLOR),
  }));
  for (let r = 0; r < layout.rows; r++) {
    for (let c = 0; c < layout.cols; c++) {
      const tile = tileMap[r][c];
      if (tile === TileType.VOID || tile === TileType.WALL) continue;
      const color = layout.tileColors?.[r * layout.cols + c] ?? { h: 0, s: 0, b: 0, c: 0 };
      const sprite = projectToDiamond(getColorizedFloorSprite(tile, color));
      items.push({ kind: 'sprite', ...tileSpriteOrigin(c, r), sprite });
    }
  }
  if (hasCarpetSprites() && layout.carpetTiles?.length) {
    for (const { jx, jy, sprite } of carpetJunctionSprites(
      layout.carpetTiles,
      layout.cols,
      layout.rows,
    )) {
      items.push({
        kind: 'sprite',
        ...carpetPieceOrigin(jx, jy),
        sprite: projectToDiamond(sprite),
      });
    }
  }
  return items;
}

/** Catalog id → the manifest item and variant it is a frame of. */
type FrameEntries = Map<string, { item: FurnitureItem; variant: FurnitureVariant }>;

function frameEntries(manifest: OfficeManifest): FrameEntries {
  const entries: FrameEntries = new Map();
  for (const item of manifest.furniture) {
    for (const variant of item.variants) {
      for (const frame of variant.frames) entries.set(frame.id, { item, variant });
    }
  }
  return entries;
}

function officeSprites(layout: OfficeLayout, manifest: OfficeManifest): StandingSprite[] {
  const tileMap = layoutToTileMap(layout);
  const isWall = (c: number, r: number) => tileMap[r]?.[c] === TileType.WALL;
  const sprites: StandingSprite[] = [];
  for (let r = 0; r < layout.rows; r++) {
    for (let c = 0; c < layout.cols; c++) {
      if (!isWall(c, r)) continue;
      const color = layout.tileColors?.[r * layout.cols + c];
      const { sprite, height } = getWallSprite(
        tileMap,
        c,
        r,
        color ? wallColorToHex(color) : WALL_COLOR,
      );
      const volume = wallVolume(
        c,
        r,
        isBackWall(tileMap, c, r),
        isWall(c - 1, r) || isWall(c + 1, r),
        isWall(c, r - 1) || isWall(c, r + 1),
      );
      sprites.push({
        label: `wall (${c}, ${r})`,
        ...tileSpriteOrigin(c, r, height),
        sprite,
        volume,
        anchor: [c * 16, r * 16, 0],
      });
    }
  }
  const entries = frameEntries(manifest);
  for (const placed of layout.furniture) {
    const [instance] = layoutToFurnitureInstances([placed]);
    const entry = entries.get(placed.type);
    if (!instance || !entry) continue;
    if (instance.mirrored) {
      throw new Error(`mirrored furniture ${instance.uid} is not ported to the Godot client`);
    }
    sprites.push({
      label: `${placed.type} (${placed.col}, ${placed.row})`,
      x: instance.x,
      y: instance.y,
      sprite: instance.sprite,
      volume: furnitureVolume(entry.item, entry.variant, placed.col, placed.row),
      anchor: [placed.col * 16, placed.row * 16, 0],
    });
  }
  return sprites;
}

/** A frame of a character sheet as SpriteData, flipped when `mirrored`. */
function characterFrame(
  png: PNG,
  column: number,
  row: number,
  mirrored: boolean,
  size: { width: number; height: number },
): SpriteData {
  return Array.from({ length: size.height }, (_, y) =>
    Array.from({ length: size.width }, (_, x) => {
      const sx = column * size.width + (mirrored ? size.width - 1 - x : x);
      const i = ((row * size.height + y) * png.width + sx) * 4;
      const alpha = png.data[i + 3];
      if (alpha < PNG_ALPHA_THRESHOLD) return '';
      const channels = alpha === 255 ? [0, 1, 2] : [0, 1, 2, 3];
      return `#${channels.map((k) => png.data[i + k].toString(16).padStart(2, '0')).join('')}`;
    }),
  );
}

function seatFacing(
  layout: OfficeLayout,
  entries: FrameEntries,
  col: number,
  row: number,
  orientation: string | null,
): Facing {
  if (orientation) return CHAIR_FACINGS[orientation];
  for (const { facing, dc, dr } of DESK_DIRECTIONS) {
    const desk = layout.furniture.some((placed) => {
      const entry = entries.get(placed.type);
      if (entry?.item.category !== 'desks') return false;
      const { width, depth } = entry.variant.footprint;
      const c = col + dc;
      const r = row + dr;
      return c >= placed.col && r >= placed.row && c < placed.col + width && r < placed.row + depth;
    });
    if (desk) return facing;
  }
  return 'down';
}

function characterSprite(
  spec: CharacterSpec,
  manifest: OfficeManifest,
  layout: OfficeLayout,
  sheet: (file: string) => PNG,
): StandingSprite {
  const characters = manifest.characters;
  const file = characters.sheets.find((s) => s.id === spec.sheet)?.file;
  const column = characters.frameNames.indexOf(spec.frame);
  if (!file || column < 0)
    throw new Error(`no character sheet ${spec.sheet} with a frame ${spec.frame}`);
  const halfWidth = characters.frameSize.width / 4;
  const frameFor = (facing: Facing) => {
    const { row, mirrored } = characters.facings.find((f) => f.facing === facing)!;
    return characterFrame(sheet(file), column, row, mirrored, characters.frameSize);
  };
  if (spec.feet) {
    const { x, y } = spec.feet;
    return {
      label: `${spec.sheet} standing at (${x}, ${y})`,
      x: x - y - characters.anchor.x,
      y: (x + y) / 2 - characters.anchor.y,
      sprite: frameFor(spec.facing ?? 'down'),
      volume: standingVolume(spec.feet, halfWidth, characters.anchor.y),
      anchor: [x, y, 0],
    };
  }
  const seat = spec.seat;
  if (!seat)
    throw new Error(`character placement ${JSON.stringify(spec)} has neither feet nor seat`);
  const entries = frameEntries(manifest);
  const chair = layout.furniture.find((placed) => {
    const entry = entries.get(placed.type);
    if (!entry || entry.item.seatZ === null) return false;
    const { width, depth } = entry.variant.footprint;
    return (
      seat.col >= placed.col &&
      seat.row >= placed.row &&
      seat.col < placed.col + width &&
      seat.row < placed.row + depth
    );
  });
  if (!chair) throw new Error(`no sittable item covers tile (${seat.col}, ${seat.row})`);
  const { item, variant } = entries.get(chair.type)!;
  const seatZ = item.seatZ!;
  const facing = seatFacing(layout, entries, seat.col, seat.row, variant.orientation);
  const point = { x: (seat.col + 0.5) * 16, y: (seat.row + 0.5) * 16 };
  return {
    label: `${spec.sheet} seated on ${chair.type} (${seat.col}, ${seat.row})`,
    x: point.x - point.y - characters.seatedAnchor.x,
    y: (point.x + point.y) / 2 - seatZ - characters.seatedAnchor.y,
    sprite: frameFor(facing),
    volume: seatedVolume(seat, facing, seatZ + characters.seatedAnchor.y),
    anchor: [point.x, point.y, seatZ],
  };
}

function composite(
  ground: GroundItem[],
  sprites: StandingSprite[],
  view: Parameters<ReferenceOffice['render']>[0],
): Raster {
  const { zoom, offsetX, offsetY, width, height, background } = view;
  const data = new Uint8Array(width * height * 4);
  const blended = new Uint8Array(width * height);
  const owner = new Int32Array(width * height).fill(-1);
  const ownerBox = new Int8Array(width * height).fill(-1);
  const depth = new Float64Array(width * height).fill(Number.NEGATIVE_INFINITY);
  for (let i = 0; i < width * height; i++) data.set(background, i * 4);
  const blend = (pixel: number, rgba: Rgba) => {
    const i = pixel * 4;
    const alpha = rgba[3] / 255;
    blended[pixel] = alpha < 1 ? 1 : 0;
    for (let k = 0; k < 3; k++)
      data[i + k] = Math.round(rgba[k] * alpha + data[i + k] * (1 - alpha));
  };
  /** Calls `paint` for every screen pixel of the art pixel at iso (x, y). */
  const eachScreenPixel = (x: number, y: number, paint: (pixel: number) => void) => {
    for (let dy = 0; dy < zoom; dy++) {
      const py = offsetY + y * zoom + dy;
      if (py < 0 || py >= height) continue;
      for (let dx = 0; dx < zoom; dx++) {
        const px = offsetX + x * zoom + dx;
        if (px >= 0 && px < width) paint(py * width + px);
      }
    }
  };

  for (const item of ground) {
    if (item.kind === 'slab') {
      fillQuad(item.face.corners, zoom, offsetX, offsetY, width, height, (pixel) =>
        blend(pixel, item.rgba),
      );
      continue;
    }
    item.sprite.forEach((row, sy) =>
      row.forEach((hex, sx) => {
        if (hex !== '')
          eachScreenPixel(item.x + sx, item.y + sy, (pixel) => blend(pixel, parseHex(hex)));
      }),
    );
  }

  const translucent: number[] = [];
  sprites.forEach((sprite, index) => {
    let hasTranslucent = false;
    sprite.sprite.forEach((row, sy) =>
      row.forEach((hex, sx) => {
        if (hex === '') return;
        const rgba = parseHex(hex);
        if (rgba[3] < 255) {
          hasTranslucent = true;
          return;
        }
        const surface = surfaceAt(sprite.volume, sprite.x + sx + 0.5, sprite.y + sy + 0.5);
        eachScreenPixel(sprite.x + sx, sprite.y + sy, (pixel) => {
          if (surface.s <= depth[pixel]) return;
          depth[pixel] = surface.s;
          owner[pixel] = index;
          ownerBox[pixel] = surface.box;
          blend(pixel, rgba);
        });
      }),
    );
    if (hasTranslucent) translucent.push(index);
  });

  translucent.sort((a, b) => towardsViewer(sprites[a].anchor) - towardsViewer(sprites[b].anchor));
  for (const index of translucent) {
    const sprite = sprites[index];
    sprite.sprite.forEach((row, sy) =>
      row.forEach((hex, sx) => {
        if (hex === '') return;
        const rgba = parseHex(hex);
        if (rgba[3] === 255) return;
        const surface = surfaceAt(sprite.volume, sprite.x + sx + 0.5, sprite.y + sy + 0.5);
        eachScreenPixel(sprite.x + sx, sprite.y + sy, (pixel) => {
          if (surface.s > depth[pixel]) blend(pixel, rgba);
        });
      }),
    );
  }
  return { width, height, data, blended, sprites, owner, ownerBox };
}

/** Calls `paint` for the screen pixels whose centre lies inside a convex quad, as a GPU rasterises it. */
function fillQuad(
  corners: SlabFace['corners'],
  zoom: number,
  offsetX: number,
  offsetY: number,
  width: number,
  height: number,
  paint: (pixel: number) => void,
): void {
  const screen = corners.map((p) => ({ x: offsetX + p.x * zoom, y: offsetY + p.y * zoom }));
  const xs = screen.map((p) => p.x);
  const ys = screen.map((p) => p.y);
  for (
    let py = Math.max(0, Math.floor(Math.min(...ys)));
    py < Math.min(height, Math.ceil(Math.max(...ys)));
    py++
  ) {
    for (
      let px = Math.max(0, Math.floor(Math.min(...xs)));
      px < Math.min(width, Math.ceil(Math.max(...xs)));
      px++
    ) {
      const cx = px + 0.5;
      const cy = py + 0.5;
      let sign = 0;
      let inside = true;
      for (let k = 0; k < 4; k++) {
        const a = screen[k];
        const b = screen[(k + 1) % 4];
        const cross = (b.x - a.x) * (cy - a.y) - (b.y - a.y) * (cx - a.x);
        if (cross === 0) continue;
        if (sign === 0) sign = Math.sign(cross);
        else if (Math.sign(cross) !== sign) inside = false;
      }
      if (inside) paint(py * width + px);
    }
  }
}
