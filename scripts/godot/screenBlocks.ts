/**
 * The canvas shows every Godot frame pixel as a `stretch` × `stretch`
 * block of screen pixels. A block that is not one colour is blurred.
 */
import type { PNG } from 'pngjs';

/** Screen pixels of frame pixel (x, y)'s block whose colour differs from the block's top-left one. */
export function blurredScreenPixels(shot: PNG, x: number, y: number, stretch: number): number {
  const corner = (y * stretch * shot.width + x * stretch) * 4;
  let blurred = 0;
  for (let dy = 0; dy < stretch; dy++) {
    for (let dx = 0; dx < stretch; dx++) {
      const i = ((y * stretch + dy) * shot.width + x * stretch + dx) * 4;
      if ([0, 1, 2].some((k) => shot.data[i + k] !== shot.data[corner + k])) blurred++;
    }
  }
  return blurred;
}
