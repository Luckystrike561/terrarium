import { MAX_DELTA_TIME_SEC, MAX_FRAME_CATCH_UP_SEC } from '../../constants.js';

/** Advances the simulation by the time a frame took, in steps short enough for it. */
export function advanceInSteps(elapsedSec: number, update: (dt: number) => void): void {
  let remainingSec = Math.min(elapsedSec, MAX_FRAME_CATCH_UP_SEC);
  do {
    const dt = Math.min(remainingSec, MAX_DELTA_TIME_SEC);
    update(dt);
    remainingSec -= dt;
  } while (remainingSec > 0);
}
