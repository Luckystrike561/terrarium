/**
 * The projection proof's pixel work: which tile of a 3 × 3 checker each Godot
 * frame pixel's centre falls in under the office's own projection (a tile is
 * a 32 × 16 diamond times the zoom, screenY = (x + y) / 2), which one the
 * render shows, and the picture of both. No pixel centre lies on a diamond
 * edge (the edges cross pixel columns at quarter-pixel heights), so a render
 * on the grid agrees with the projection on every pixel.
 */
import { PNG } from 'pngjs';

/** Where the checker sits, as the Godot proof scene publishes it. */
export interface ProofView {
  zoom: number;
  /** The zooms the office's camera offers, from the least to the most. */
  zoomMin: number;
  zoomMax: number;
  elevationDeg: number;
  originX: number;
  originY: number;
  tiles: number;
  /** The frame the window's shape gave the scene. */
  frameWidth: number;
  frameHeight: number;
}

/** A Godot frame, one RGBA pixel per frame pixel, rows top to bottom. */
export interface Frame {
  width: number;
  height: number;
  data: Uint8Array;
}

type Rgb = readonly [number, number, number];

const TILE_WIDTH_PX = 32;
const TILE_HEIGHT_PX = 16;
const BACKGROUND = -1;
const LIGHT = 0;
const DARK = 1;
const GRID_RGBA = [255, 26, 64, 255] as const;
const MISMATCH_RGBA = [255, 0, 255, 255] as const;
const PANEL_BACKDROP_RGBA = [41, 41, 48, 255] as const;
/** Margin around the checker in a panel, in 1× px. */
const PANEL_MARGIN_PX = 8;
/** Output px per 1× px in a panel, so panels at every zoom come out the same size. */
const PANEL_SCALE = 6;
const PANEL_GAP_PX = 16;

/** The colours the proof scene draws its background and its two tiles in. */
export interface ProofColors {
  background: Rgb;
  light: Rgb;
  dark: Rgb;
}

/** Every frame pixel whose rendered class differs from its expected one. */
export function mismatchedPixels(frame: Frame, view: ProofView, colors: ProofColors): Set<number> {
  const candidates: [number, Rgb][] = [
    [BACKGROUND, colors.background],
    [LIGHT, colors.light],
    [DARK, colors.dark],
  ];
  const mismatched = new Set<number>();
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const pixel = y * frame.width + x;
      if (renderedClass(frame, pixel, candidates) !== expectedClass(view, x, y)) {
        mismatched.add(pixel);
      }
    }
  }
  return mismatched;
}

/** Tile class a frame pixel's centre falls in: BACKGROUND, LIGHT or DARK. */
function expectedClass(view: ProofView, x: number, y: number): number {
  const isoX = (x + 0.5 - view.originX) / view.zoom;
  const isoY = (y + 0.5 - view.originY) / view.zoom;
  const col = (isoY + isoX / 2) / TILE_HEIGHT_PX;
  const row = (isoY - isoX / 2) / TILE_HEIGHT_PX;
  if (col < 0 || row < 0 || col >= view.tiles || row >= view.tiles) return BACKGROUND;
  return (Math.floor(col) + Math.floor(row)) % 2 === 0 ? LIGHT : DARK;
}

/** Tile class a rendered pixel shows: the class of the nearest colour drawn. */
function renderedClass(frame: Frame, pixel: number, candidates: [number, Rgb][]): number {
  const i = pixel * 4;
  let best = BACKGROUND;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [tileClass, color] of candidates) {
    const distance = color.reduce((sum, channel, k) => sum + (channel - frame.data[i + k]) ** 2, 0);
    if (distance < bestDistance) {
      best = tileClass;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The checker cut out of the frame and enlarged, mismatched pixels in
 * magenta, the 32 × 16 grid drawn over it in red.
 */
export function proofPanel(frame: Frame, view: ProofView, mismatched: Set<number>): PNG {
  const margin = PANEL_MARGIN_PX * view.zoom;
  const left = view.originX - (view.tiles * TILE_WIDTH_PX * view.zoom) / 2 - margin;
  const top = view.originY - margin;
  const width = view.tiles * TILE_WIDTH_PX * view.zoom + 2 * margin;
  const height = view.tiles * TILE_HEIGHT_PX * view.zoom + 2 * margin;
  const scale = PANEL_SCALE / view.zoom;
  const panel = new PNG({ width: width * scale, height: height * scale });
  for (let y = 0; y < panel.height; y++) {
    for (let x = 0; x < panel.width; x++) {
      const fx = left + Math.floor(x / scale);
      const fy = top + Math.floor(y / scale);
      const inFrame = fx >= 0 && fy >= 0 && fx < frame.width && fy < frame.height;
      const source = (fy * frame.width + fx) * 4;
      const rgba = !inFrame
        ? PANEL_BACKDROP_RGBA
        : mismatched.has(fy * frame.width + fx)
          ? MISMATCH_RGBA
          : frame.data.subarray(source, source + 4);
      panel.data.set(rgba, (y * panel.width + x) * 4);
    }
  }
  const corner = (col: number, row: number): [number, number] => [
    (view.originX + ((col - row) * TILE_WIDTH_PX * view.zoom) / 2 - left) * scale,
    (view.originY + ((col + row) * TILE_HEIGHT_PX * view.zoom) / 2 - top) * scale,
  ];
  for (let k = 0; k <= view.tiles; k++) {
    drawLine(panel, corner(k, 0), corner(k, view.tiles));
    drawLine(panel, corner(0, k), corner(view.tiles, k));
  }
  return panel;
}

/** Panels in rows, PANEL_GAP_PX apart, on a transparent sheet. */
export function panelGrid(rows: PNG[][]): PNG {
  const cellWidth = Math.max(...rows.flat().map((panel) => panel.width));
  const cellHeight = Math.max(...rows.flat().map((panel) => panel.height));
  const columns = Math.max(...rows.map((row) => row.length));
  const sheet = new PNG({
    width: columns * cellWidth + (columns - 1) * PANEL_GAP_PX,
    height: rows.length * cellHeight + (rows.length - 1) * PANEL_GAP_PX,
  });
  rows.forEach((row, r) =>
    row.forEach((panel, c) =>
      PNG.bitblt(
        panel,
        sheet,
        0,
        0,
        panel.width,
        panel.height,
        c * (cellWidth + PANEL_GAP_PX),
        r * (cellHeight + PANEL_GAP_PX),
      ),
    ),
  );
  return sheet;
}

function drawLine(png: PNG, [x0, y0]: [number, number], [x1, y1]: [number, number]): void {
  const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) * 2;
  for (let s = 0; s <= steps; s++) {
    const x = Math.min(png.width - 1, Math.max(0, Math.floor(x0 + ((x1 - x0) * s) / steps)));
    const y = Math.min(png.height - 1, Math.max(0, Math.floor(y0 + ((y1 - y0) * s) / steps)));
    png.data.set(GRID_RGBA, (y * png.width + x) * 4);
  }
}
