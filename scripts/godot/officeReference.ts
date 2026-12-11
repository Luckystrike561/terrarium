/**
 * The current client's office, rasterised in Node as the reference the Godot
 * client must match: the same asset cache the server sends, the webview's own
 * layout migration, colouring, wall tracer, carpet autotiling, tile and
 * furniture placement, character frames, iso draw order and speech bubbles
 * and status badges. The floor, wall, furniture, character and overlay loops
 * follow the scene's own, and the final
 * compositing (the part WebGL does in the browser) is reimplemented:
 * nearest-neighbour scaling and source-over blending at whole-pixel offsets.
 */
import type { CharacterAnimationName } from '../../core/src/assets/constants.js';
import type { Facing } from '../../core/src/assets/officeManifest.js';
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
import { actorSortBox, isoDrawOrder } from '../../webview-ui/src/office/engine/isoSort.js';
import type { SortBox } from '../../webview-ui/src/office/engine/isoSort.js';
import {
  speechBubbleOrigin,
  statusBadgeOrigin,
} from '../../webview-ui/src/office/engine/speechBubbles.js';
import type { SpeechBubble } from '../../webview-ui/src/office/engine/speechBubbles.js';
import {
  carpetPieceOrigin,
  projectToDiamond,
  tileSpriteOrigin,
} from '../../webview-ui/src/office/iso.js';
import { getWallSprite, wallSortBox } from '../../webview-ui/src/office/isoWalls.js';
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
import {
  getCharacterSprites,
  getCtoSprites,
  setCharacterTemplates,
} from '../../webview-ui/src/office/sprites/spriteData.js';
import type { CharacterSprites } from '../../webview-ui/src/office/sprites/spriteData.js';
import type { OfficeLayout, SpriteData } from '../../webview-ui/src/office/types.js';
import {
  CharacterState,
  Direction,
  TILE_SIZE,
  TileType,
} from '../../webview-ui/src/office/types.js';
import { wallColorToHex } from '../../webview-ui/src/office/wallTiles.js';

const FACING_DIRECTIONS: Record<Facing, Direction> = {
  down: Direction.DOWN,
  up: Direction.UP,
  right: Direction.RIGHT,
  left: Direction.LEFT,
};

/** What a sprite is in the office: the floor under everything, a wall or furniture, a character, or an overlay over all. */
type Layer = 'floor' | 'furniture' | 'character' | 'overlay';

type Drawable =
  | { kind: 'sprite'; x: number; y: number; sprite: SpriteData; layer: Layer; alpha?: number }
  | { kind: 'slab'; face: SlabFace; rgba: Rgba };

type Rgba = [number, number, number, number];

export interface Raster {
  width: number;
  height: number;
  /** RGBA, row-major. */
  data: Uint8Array;
  /** Per pixel, 1 where the topmost layer drawn there is translucent. */
  blended: Uint8Array;
  /** Overlay pixels drawn over a wall or furniture pixel, which an overlay never hides behind. */
  overlayOverFurniture: number;
}

/** A character's speech bubble and status badge, as the current client picks and places them. */
export interface ReferenceOverlay {
  seated: boolean;
  badge: SpriteData | null;
  bubble: SpeechBubble | null;
}

/** A character frame of the current client's, drawn at a top-left the check works out from the manifest. */
export interface ReferenceCharacter {
  /** An agent sheet's palette, or the CTO's sheet. */
  palette: number | 'cto';
  /** Degrees an agent sheet's hue is turned by, as the current client turns repeated palettes. */
  hueShift?: number;
  facing: Facing;
  animation: CharacterAnimationName;
  /** Index of the frame in the animation's play order. */
  step: number;
  /** World px the character stands or sits at, which its sort box surrounds. */
  point: { x: number; y: number };
  /** Iso px of the frame's top-left. */
  position: { x: number; y: number };
  /** Its bubble and badge, drawn over the whole office. */
  overlay?: ReferenceOverlay;
}

export interface ReferenceOffice {
  /** The layout as the current client migrates it. */
  layout: OfficeLayout;
  /** Layout furniture types the catalog does not know, which neither client draws. */
  unknownFurniture: string[];
  /** The office with `characters`, at `zoom`, its iso origin at (offsetX, offsetY), on `background`. */
  render(
    view: {
      zoom: number;
      offsetX: number;
      offsetY: number;
      width: number;
      height: number;
      background: Rgba;
    },
    characters?: readonly ReferenceCharacter[],
  ): Raster;
}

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
  if (!cache.furniture || !cache.floorTiles || !cache.carpetTiles || !cache.characters) {
    throw new Error(`no furniture, floor, carpet or character assets under ${distRoot}`);
  }
  buildDynamicCatalog({
    catalog: cache.furniture.catalog,
    sprites: Object.fromEntries(cache.furniture.sprites),
  });
  setFloorSprites(cache.floorTiles);
  setCarpetSprites(cache.carpetTiles);
  setCharacterTemplates(cache.characters.characters, cache.characters.cto);
  const layout = migrateLayoutColors(rawLayout ?? (cache.defaultLayout as unknown as OfficeLayout));
  const known = new Set(cache.furniture.catalog.map((entry) => entry.id));
  return {
    layout,
    unknownFurniture: layout.furniture.map((f) => f.type).filter((type) => !known.has(type)),
    render: (view, characters = []) => composite(drawables(layout, characters), view),
  };
}

function drawables(layout: OfficeLayout, characters: readonly ReferenceCharacter[]): Drawable[] {
  const tileMap = layoutToTileMap(layout);
  const items: Drawable[] = floorSlabFaces(tileMap, FLOOR_SLAB_PX).map((face) => ({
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
      items.push({ kind: 'sprite', ...tileSpriteOrigin(c, r), sprite, layer: 'floor' });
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
        layer: 'floor',
      });
    }
  }

  const entities: Array<{ box: SortBox; item: Drawable }> = [];
  for (let r = 0; r < layout.rows; r++) {
    for (let c = 0; c < layout.cols; c++) {
      if (tileMap[r][c] !== TileType.WALL) continue;
      const color = layout.tileColors?.[r * layout.cols + c];
      const { sprite, height } = getWallSprite(
        tileMap,
        c,
        r,
        color ? wallColorToHex(color) : WALL_COLOR,
      );
      entities.push({
        box: wallSortBox(c, r),
        item: { kind: 'sprite', ...tileSpriteOrigin(c, r, height), sprite, layer: 'furniture' },
      });
    }
  }
  for (const f of layoutToFurnitureInstances(layout.furniture)) {
    if (f.mirrored)
      throw new Error(`mirrored furniture ${f.uid} is not ported to the Godot client`);
    entities.push({
      box: f.sort,
      item: { kind: 'sprite', x: f.x, y: f.y, sprite: f.sprite, layer: 'furniture' },
    });
  }
  for (const ch of characters) {
    const sprites: CharacterSprites =
      ch.palette === 'cto' ? getCtoSprites() : getCharacterSprites(ch.palette, ch.hueShift);
    const sprite = sprites[ch.animation][FACING_DIRECTIONS[ch.facing]][ch.step];
    if (!sprite) throw new Error(`no step ${ch.step} in the current client's ${ch.animation}`);
    entities.push({
      box: actorSortBox(ch.point.x / TILE_SIZE, ch.point.y / TILE_SIZE),
      item: { kind: 'sprite', ...ch.position, sprite, layer: 'character' },
    });
  }
  for (const i of isoDrawOrder(entities.map((e) => e.box))) items.push(entities[i].item);
  items.push(...overlayDrawables(characters));
  return items;
}

/** Every bubble, then every badge, over the office, as the scene's bubble and badge layers stack. */
function overlayDrawables(characters: readonly ReferenceCharacter[]): Drawable[] {
  const bubbles: Drawable[] = [];
  const badges: Drawable[] = [];
  for (const ch of characters) {
    if (!ch.overlay) continue;
    const placed = {
      x: ch.point.x,
      y: ch.point.y,
      state: ch.overlay.seated ? CharacterState.TYPE : CharacterState.IDLE,
    };
    const { bubble, badge } = ch.overlay;
    if (bubble) {
      const origin = speechBubbleOrigin(placed, bubble.sprite[0].length, bubble.sprite.length);
      bubbles.push({
        kind: 'sprite',
        ...origin,
        sprite: bubble.sprite,
        layer: 'overlay',
        alpha: bubble.alpha,
      });
    }
    if (badge) {
      const origin = statusBadgeOrigin(placed, badge[0].length, badge.length);
      badges.push({ kind: 'sprite', ...origin, sprite: badge, layer: 'overlay' });
    }
  }
  return [...bubbles, ...badges];
}

function composite(items: Drawable[], view: Parameters<ReferenceOffice['render']>[0]): Raster {
  const { zoom, offsetX, offsetY, width, height, background } = view;
  const data = new Uint8Array(width * height * 4);
  const blended = new Uint8Array(width * height);
  /** Per pixel, the layer drawn there last. */
  const layers: Array<Layer | 'slab'> = new Array(width * height).fill('floor');
  let overlayOverFurniture = 0;
  for (let i = 0; i < width * height; i++) data.set(background, i * 4);
  const blend = (px: number, py: number, rgba: Rgba, layer: Layer | 'slab') => {
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const pixel = py * width + px;
    const i = pixel * 4;
    const alpha = rgba[3] / 255;
    blended[pixel] = alpha < 1 ? 1 : 0;
    if (layer === 'overlay' && layers[pixel] === 'furniture') overlayOverFurniture++;
    layers[pixel] = layer;
    for (let k = 0; k < 3; k++)
      data[i + k] = Math.round(rgba[k] * alpha + data[i + k] * (1 - alpha));
  };
  for (const item of items) {
    if (item.kind === 'slab') {
      fillQuad(item.face.corners, item.rgba, zoom, offsetX, offsetY, (px, py, rgba) =>
        blend(px, py, rgba, 'slab'),
      );
      continue;
    }
    const alpha = item.alpha ?? 1;
    item.sprite.forEach((row, sy) =>
      row.forEach((hex, sx) => {
        if (hex === '') return;
        const rgba = parseHex(hex);
        rgba[3] *= alpha;
        const left = offsetX + (item.x + sx) * zoom;
        const top = offsetY + (item.y + sy) * zoom;
        for (let dy = 0; dy < zoom; dy++)
          for (let dx = 0; dx < zoom; dx++) blend(left + dx, top + dy, rgba, item.layer);
      }),
    );
  }
  return { width, height, data, blended, overlayOverFurniture };
}

/** Fills the screen pixels whose centre lies inside a convex quad, as a GPU rasterises it. */
function fillQuad(
  corners: SlabFace['corners'],
  rgba: Rgba,
  zoom: number,
  offsetX: number,
  offsetY: number,
  blend: (px: number, py: number, rgba: Rgba) => void,
): void {
  const screen = corners.map((p) => ({ x: offsetX + p.x * zoom, y: offsetY + p.y * zoom }));
  const xs = screen.map((p) => p.x);
  const ys = screen.map((p) => p.y);
  for (let py = Math.floor(Math.min(...ys)); py < Math.ceil(Math.max(...ys)); py++) {
    for (let px = Math.floor(Math.min(...xs)); px < Math.ceil(Math.max(...xs)); px++) {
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
      if (inside) blend(px, py, rgba);
    }
  }
}
