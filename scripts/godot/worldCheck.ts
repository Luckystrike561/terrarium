/**
 * The 3D office's part of `npm run godot:check` that holds its geometry to
 * the office manifest and the 2D grid. Through the 3D office's world check
 * hook it shows the floor alone, each tile flat in its own colour, and
 * requires every canvas pixel to belong to the tile the 2D grid puts there:
 * at zoom 1 the tile whose 32 × 16 diamond, stamped where the current client
 * stamps it, covers the pixel, deeper in the tile of the same diamond grid
 * scaled by the zoom. And it reads where every furniture model stands, so
 * each must fill its item's footprint, turned to its orientation, up to the
 * item's heightZ, on the floor, on what it stands on or out from its wall.
 */
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';

import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import { projectToDiamond, tileSpriteOrigin } from '../../webview-ui/src/office/iso.js';
import type { OfficeLayout, SpriteData } from '../../webview-ui/src/office/types.js';
import { TILE_SIZE, TileType } from '../../webview-ui/src/office/types.js';
import { blurredScreenPixels } from './screenBlocks.js';

const COMMAND_HOOK = '__terrariumGodotWorld';
const STATE_HOOK = '__terrariumGodotWorldState';
const COMMAND_TIMEOUT_MS = 15_000;
/** The world check hook's grid colours: red 140 + 5 * col, green 140 + 5 * row, blue 200. */
const GRID_CHANNEL_BASE = 140;
const GRID_CHANNEL_STEP = 5;
const GRID_BLUE = 200;
/** Columns or rows the grid colours tell apart before a channel tops out at 255. */
const GRID_MAX_TILES = Math.floor((255 - GRID_CHANNEL_BASE) / GRID_CHANNEL_STEP) + 1;
/** Godot keeps vertex colours as 8-bit linear light: one step of it is about one sRGB step at these channels. */
const GRID_CHANNEL_TOLERANCE = 2;
/** Iso px a vertical world unit spans on screen: 8 √6. */
const ISO_PX_PER_UNIT_UP = 8 * Math.sqrt(6);
/** The sprite generator's desk height, which a surface item's heightZ includes. */
const DESK_SURFACE_ISO_PX = 12;
/** How far a wall item may reach into the room off its wall face, as the models build allows. */
const MAX_WALL_REACH = 0.4;
/** A thousandth of a tile for the footprint, half an iso px for the height. */
const FOOTPRINT_TOLERANCE = 1e-3;
const HEIGHT_TOLERANCE = 0.5 / ISO_PX_PER_UNIT_UP;
const ORIENTATION_YAW: Record<string, number> = {
  front: 0,
  right: Math.PI / 2,
  back: Math.PI,
  left: -Math.PI / 2,
};

export interface View {
  zoom: number;
  offsetX: number;
  offsetY: number;
}

interface PlacedModel {
  uid: string;
  type: string;
  itemId: string;
  col: number;
  row: number;
  base: number;
  yaw: number;
  low: [number, number, number];
  high: [number, number, number];
}

interface WorldState {
  handled: number;
  furniture?: PlacedModel[];
}

/** The page globals the check reaches, typed here because scripts compile without the DOM library. */
type PageGlobals = Record<string, unknown>;

/** Sends one command and waits for the answer the 3D office publishes once the frame showing it is drawn. */
export async function sendWorldCommand(page: Page, command: object): Promise<WorldState> {
  const handled = await page.evaluate(
    (hook) =>
      ((globalThis as unknown as PageGlobals)[hook] as WorldState | undefined)?.handled ?? 0,
    STATE_HOOK,
  );
  await page.evaluate(
    ([hook, json]) => ((globalThis as unknown as PageGlobals)[hook] as (c: string) => void)(json),
    [COMMAND_HOOK, JSON.stringify(command)] as const,
  );
  const state = await page.waitForFunction(
    ([hook, before]) => {
      const current = (globalThis as unknown as PageGlobals)[hook] as WorldState | undefined;
      return current && current.handled > before ? current : null;
    },
    [STATE_HOOK, handled] as const,
    { timeout: COMMAND_TIMEOUT_MS },
  );
  return (await state.jsonValue()) as WorldState;
}

/**
 * Compares the canvas, showing the grid at `view`, with the tile each pixel
 * belongs to. Every Godot frame pixel must be a uniform `stretch` ×
 * `stretch` block of the canvas and hold its tile's colour, or the clear
 * colour off the floor. With `requireFloor`, the view must show floor.
 */
export async function checkGrid(
  page: Page,
  layout: OfficeLayout,
  view: View,
  frame: { width: number; height: number; stretch: number },
  label: string,
  requireFloor = false,
): Promise<string[]> {
  if (layout.cols > GRID_MAX_TILES || layout.rows > GRID_MAX_TILES) {
    return [
      `${label}: the grid colours tell ${GRID_MAX_TILES} columns and rows apart, the layout is ${layout.cols} × ${layout.rows}`,
    ];
  }
  const shot = PNG.sync.read(await page.locator('canvas').screenshot());
  const expected =
    view.zoom === 1 ? stampedDiamonds(layout, view, frame) : scaledGrid(layout, view, frame);
  let mismatched = 0;
  let blurred = 0;
  let floorPixels = 0;
  const examples: string[] = [];
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const corner = (y * frame.stretch * shot.width + x * frame.stretch) * 4;
      blurred += blurredScreenPixels(shot, x, y, frame.stretch);
      const tile = expected[y * frame.width + x];
      const actual = tileOfColor(shot.data[corner], shot.data[corner + 1], shot.data[corner + 2]);
      if (tile !== null) floorPixels++;
      if (tile !== actual) {
        mismatched++;
        if (examples.length < 3)
          examples.push(`(${x}, ${y}) shows ${actual ?? 'no tile'}, expected ${tile ?? 'no tile'}`);
      }
    }
  }
  console.log(
    `[godot:check] ${label}: zoom ${view.zoom}, origin (${view.offsetX}, ${view.offsetY}), ${floorPixels} floor pixels, ${mismatched} off the grid, ${blurred} blurred`,
  );
  const failures: string[] = [];
  if (requireFloor && floorPixels === 0) failures.push(`${label}: the view shows no floor`);
  if (mismatched > 0)
    failures.push(`${label}: ${mismatched} pixels off the 2D grid, ${examples.join(', ')}`);
  if (blurred > 0) failures.push(`${label}: ${blurred} screen pixels are blurred`);
  return failures;
}

/**
 * Every placed item's model against its manifest item: the variant's
 * model, turned to its orientation, inside its footprint (a wall item out
 * from its wall face instead), standing on the floor or on the top of the
 * floor item under a surface item, its top at heightZ.
 */
export async function checkFurniture(
  page: Page,
  manifest: OfficeManifest,
  layout: OfficeLayout,
  label: string,
): Promise<string[]> {
  const placed = (await sendWorldCommand(page, { op: 'furniture' })).furniture ?? [];
  const variants = variantsById(manifest);
  const failures: string[] = [];
  for (const item of layout.furniture.filter((item) => !variants.has(item.type))) {
    failures.push(`${label}: ${item.uid} is ${item.type}, which the manifest lacks`);
  }
  const expectedCount = layout.furniture.length;
  if (placed.length !== expectedCount) {
    failures.push(`${label}: ${placed.length} models placed for ${expectedCount} items`);
  }
  const support = supportHeights(layout, variants);
  for (const model of placed) {
    const entry = variants.get(model.type);
    if (!entry) {
      failures.push(`${label}: ${model.uid} is ${model.type}, which the manifest lacks`);
      continue;
    }
    failures.push(
      ...modelMisfits(model, entry, support).map(
        (m) => `${label}: ${model.uid} ${model.type} ${m}`,
      ),
    );
  }
  console.log(
    `[godot:check] ${label}: ${placed.length} furniture models of ${new Set(placed.map((m) => m.itemId)).size} items`,
  );
  return failures;
}

/** The grid colour of tile (col, row), or null when a pixel holds none. */
function tileOfColor(red: number, green: number, blue: number): string | null {
  if (Math.abs(blue - GRID_BLUE) > GRID_CHANNEL_TOLERANCE) return null;
  const col = Math.round((red - GRID_CHANNEL_BASE) / GRID_CHANNEL_STEP);
  const row = Math.round((green - GRID_CHANNEL_BASE) / GRID_CHANNEL_STEP);
  const close =
    Math.abs(red - (GRID_CHANNEL_BASE + col * GRID_CHANNEL_STEP)) <= GRID_CHANNEL_TOLERANCE &&
    Math.abs(green - (GRID_CHANNEL_BASE + row * GRID_CHANNEL_STEP)) <= GRID_CHANNEL_TOLERANCE;
  return close ? `${col},${row}` : null;
}

function isFloor(layout: OfficeLayout, col: number, row: number): boolean {
  if (col < 0 || row < 0 || col >= layout.cols || row >= layout.rows) return false;
  const tile = layout.tiles[row * layout.cols + col];
  return tile !== TileType.WALL && tile !== TileType.VOID;
}

/** The tile each frame pixel shows at zoom 1: the current client's 32 × 16 floor diamond of every floor tile, stamped at its origin. */
function stampedDiamonds(
  layout: OfficeLayout,
  view: View,
  frame: { width: number; height: number },
): Array<string | null> {
  const square: SpriteData = Array.from({ length: TILE_SIZE }, () =>
    new Array<string>(TILE_SIZE).fill('#ffffff'),
  );
  const diamond = projectToDiamond(square);
  const raster = new Array<string | null>(frame.width * frame.height).fill(null);
  for (let row = 0; row < layout.rows; row++) {
    for (let col = 0; col < layout.cols; col++) {
      if (!isFloor(layout, col, row)) continue;
      const origin = tileSpriteOrigin(col, row);
      diamond.forEach((pixels, dy) =>
        pixels.forEach((pixel, dx) => {
          const x = view.offsetX + origin.x + dx;
          const y = view.offsetY + origin.y + dy;
          if (pixel !== '' && x >= 0 && y >= 0 && x < frame.width && y < frame.height) {
            raster[y * frame.width + x] = `${col},${row}`;
          }
        }),
      );
    }
  }
  return raster;
}

/** The tile each frame pixel's centre lies in, on the 2D diamond grid scaled by the zoom. */
function scaledGrid(
  layout: OfficeLayout,
  view: View,
  frame: { width: number; height: number },
): Array<string | null> {
  const raster = new Array<string | null>(frame.width * frame.height).fill(null);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const isoX = (x + 0.5 - view.offsetX) / view.zoom;
      const isoY = (y + 0.5 - view.offsetY) / view.zoom;
      const col = Math.floor((isoX / TILE_SIZE + isoY / (TILE_SIZE / 2)) / 2);
      const row = Math.floor((isoY / (TILE_SIZE / 2) - isoX / TILE_SIZE) / 2);
      if (isFloor(layout, col, row)) raster[y * frame.width + x] = `${col},${row}`;
    }
  }
  return raster;
}

interface VariantEntry {
  placement: string;
  heightZ: number;
  orientation: string | null;
  footprint: { width: number; depth: number };
  itemId: string;
}

function variantsById(manifest: OfficeManifest): Map<string, VariantEntry> {
  const variants = new Map<string, VariantEntry>();
  for (const item of manifest.furniture) {
    for (const variant of item.variants) {
      for (const frame of variant.frames) {
        variants.set(frame.id, {
          placement: item.placement,
          heightZ: item.heightZ,
          orientation: variant.orientation,
          footprint: variant.footprint,
          itemId: item.id,
        });
      }
    }
  }
  return variants;
}

/** Tile → the top of the highest floor item on it, in units. */
function supportHeights(
  layout: OfficeLayout,
  variants: Map<string, VariantEntry>,
): Map<string, number> {
  const heights = new Map<string, number>();
  for (const item of layout.furniture) {
    const entry = variants.get(item.type);
    if (!entry || entry.placement !== 'floor') continue;
    for (let row = item.row; row < item.row + entry.footprint.depth; row++) {
      for (let col = item.col; col < item.col + entry.footprint.width; col++) {
        const key = `${col},${row}`;
        heights.set(key, Math.max(heights.get(key) ?? 0, entry.heightZ / ISO_PX_PER_UNIT_UP));
      }
    }
  }
  return heights;
}

function modelMisfits(
  model: PlacedModel,
  entry: VariantEntry,
  support: Map<string, number>,
): string[] {
  const misfits: string[] = [];
  if (model.itemId !== entry.itemId)
    misfits.push(`shows the model of ${model.itemId}, not ${entry.itemId}`);
  const yaw = ORIENTATION_YAW[entry.orientation ?? 'front'];
  if (Math.abs(model.yaw - yaw) > 1e-6) misfits.push(`turned ${model.yaw}, expected ${yaw}`);
  const base = entry.placement === 'surface' ? (support.get(`${model.col},${model.row}`) ?? 0) : 0;
  if (Math.abs(model.base - base) > 1e-6) misfits.push(`stands at ${model.base}, expected ${base}`);
  const ownHeight =
    (entry.heightZ - (entry.placement === 'surface' ? DESK_SURFACE_ISO_PX : 0)) /
    ISO_PX_PER_UNIT_UP;
  if (Math.abs(model.high[1] - (base + ownHeight)) > HEIGHT_TOLERANCE) {
    misfits.push(
      `top at ${model.high[1].toFixed(3)}, heightZ puts it at ${(base + ownHeight).toFixed(3)}`,
    );
  }
  if (model.low[1] < base - FOOTPRINT_TOLERANCE)
    misfits.push(`reaches ${model.low[1].toFixed(3)}, below its base`);
  const room = allowedBox(model, entry);
  for (const [axis, index] of [
    ['x', 0],
    ['z', 2],
  ] as const) {
    const [low, high] = room[axis];
    if (
      model.low[index] < low - FOOTPRINT_TOLERANCE ||
      model.high[index] > high + FOOTPRINT_TOLERANCE
    ) {
      misfits.push(
        `${axis} ${model.low[index].toFixed(3)}..${model.high[index].toFixed(3)} leaves ${low.toFixed(3)}..${high.toFixed(3)}`,
      );
    }
  }
  return misfits;
}

/** Where along x and z the model may reach: its footprint, or the room in front of its wall face. */
function allowedBox(model: PlacedModel, entry: VariantEntry): Record<'x' | 'z', [number, number]> {
  const { width, depth } = entry.footprint;
  const box: Record<'x' | 'z', [number, number]> = {
    x: [model.col, model.col + width],
    z: [model.row, model.row + depth],
  };
  if (entry.placement !== 'wall') return box;
  switch (entry.orientation ?? 'front') {
    case 'front':
      return { ...box, z: [model.row + depth, model.row + depth + MAX_WALL_REACH] };
    case 'back':
      return { ...box, z: [model.row - MAX_WALL_REACH, model.row] };
    case 'right':
      return { ...box, x: [model.col + width, model.col + width + MAX_WALL_REACH] };
    default:
      return { ...box, x: [model.col - MAX_WALL_REACH, model.col] };
  }
}
