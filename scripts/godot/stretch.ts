/**
 * The Godot project's stretch, as the checks hold a page to it: mode
 * `viewport`, aspect `expand`, scale mode `fractional`, base size 640 × 360.
 * Aspect `expand` widens or heightens the base frame to the window's shape,
 * and the frame is scaled by any factor, so it fills the window on every
 * side. A page twice its frame on both axes shows every frame pixel as one
 * 2 × 2 block, so the pixel proofs hold at any shape.
 */
import type { Page } from '@playwright/test';
import type { PNG } from 'pngjs';

export interface Size {
  width: number;
  height: number;
}

/** A browser page, the frame Godot draws in it, and how many page px a frame px spans. */
export interface Screen {
  viewport: Size;
  frame: Size;
  stretch: number;
}

/** The project's `window/size/viewport_width` and `viewport_height`. */
export const BASE_FRAME: Size = { width: 640, height: 360 };

/** Godot's `Math::is_equal_approx` tolerance. */
const CMP_EPSILON = 0.00001;
const RESIZE_TIMEOUT_MS = 5000;

/** The colour Godot paints the window outside its frame. */
const BAR_RGB = [0, 0, 0] as const;

/**
 * The frame aspect `expand` gives a window of `viewport`'s size, computed as
 * Godot's `Window::_update_viewport_size` computes it, in 32-bit floats.
 */
export function expandedFrame(viewport: Size): Size {
  const f = Math.fround;
  const base = f(f(BASE_FRAME.width) / f(BASE_FRAME.height));
  const window = f(f(viewport.width) / f(viewport.height));
  if (Math.abs(base - window) < Math.max(CMP_EPSILON * Math.abs(base), CMP_EPSILON)) {
    return { ...BASE_FRAME };
  }
  if (base < window) {
    return { width: Math.floor(f(BASE_FRAME.height * window)), height: BASE_FRAME.height };
  }
  return { width: BASE_FRAME.width, height: Math.floor(f(BASE_FRAME.width / window)) };
}

export function screenOf(viewport: Size): Screen {
  const frame = expandedFrame(viewport);
  return { viewport, frame, stretch: viewport.width / frame.width };
}

/** The page and its frame, as failures and logs name them. */
export function describeScreen(screen: Screen): string {
  return `${screen.viewport.width} × ${screen.viewport.height} page (${screen.frame.width} × ${screen.frame.height} frame)`;
}

/**
 * Throws unless every frame pixel of `screen` spans one whole square block
 * of page px, which the pixel-by-pixel comparisons need.
 */
export function assertWholeStretch(screen: Screen): void {
  const { viewport, frame, stretch } = screen;
  if (
    !Number.isInteger(stretch) ||
    frame.width * stretch !== viewport.width ||
    frame.height * stretch !== viewport.height
  ) {
    throw new Error(`${describeScreen(screen)}: a frame pixel is not a whole block of page px`);
  }
}

/** Why the frame the page published is not the one its shape gives, if it is not. */
export function publishedFrameFailures(
  label: string,
  screen: Screen,
  published: { frameWidth?: number; frameHeight?: number },
): string[] {
  const { width, height } = screen.frame;
  if (published.frameWidth === width && published.frameHeight === height) return [];
  return [
    `${label}: the ${screen.viewport.width} × ${screen.viewport.height} page drew a ${published.frameWidth} × ${published.frameHeight} frame, not ${width} × ${height}`,
  ];
}

/**
 * Why the canvas `shot` of a page shows a black bar along an edge, as
 * aspect `keep` letterboxes a window of another shape, if it does.
 */
export function barFailures(label: string, screen: Screen, shot: PNG): string[] {
  if (shot.width !== screen.viewport.width || shot.height !== screen.viewport.height) {
    return [
      `${label}: the canvas is ${shot.width} × ${shot.height}, not the ${screen.viewport.width} × ${screen.viewport.height} page`,
    ];
  }
  const isBar = (x: number, y: number) => {
    const i = (y * shot.width + x) * 4;
    return BAR_RGB.every((value, k) => shot.data[i + k] === value);
  };
  const edges: Array<[string, Array<[number, number]>]> = [
    ['top', Array.from({ length: shot.width }, (_, x) => [x, 0])],
    ['bottom', Array.from({ length: shot.width }, (_, x) => [x, shot.height - 1])],
    ['left', Array.from({ length: shot.height }, (_, y) => [0, y])],
    ['right', Array.from({ length: shot.height }, (_, y) => [shot.width - 1, y])],
  ];
  return edges
    .filter(([, pixels]) => pixels.every(([x, y]) => isBar(x, y)))
    .map(([edge]) => `${label}: a black bar along the canvas's ${edge} edge`);
}

/** Resizes the page to `screen`'s and waits for the canvas to fill it. */
export async function resizePage(page: Page, screen: Screen): Promise<void> {
  const { width, height } = screen.viewport;
  await page.setViewportSize({ width, height });
  const deadline = Date.now() + RESIZE_TIMEOUT_MS;
  for (;;) {
    const box = await page.locator('canvas').boundingBox();
    if (box && box.width === width && box.height === height) return;
    if (Date.now() > deadline)
      throw new Error(`the canvas never filled a ${width} × ${height} page`);
    await page.waitForTimeout(50);
  }
}
