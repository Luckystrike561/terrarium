import { MAX_DELTA_TIME_SEC } from '../../constants.js';

/** @internal */
export interface GameLoopCallbacks {
  /** `dt` is capped for a stable simulation, `elapsedSec` is the real time since the last frame. */
  update: (dt: number, elapsedSec: number) => void;
  render: () => void;
}

export function startGameLoop(callbacks: GameLoopCallbacks): () => void {
  let lastTime = 0;
  let rafId = 0;
  let stopped = false;

  const frame = (time: number) => {
    if (stopped) return;
    const elapsedSec = lastTime === 0 ? 0 : (time - lastTime) / 1000;
    lastTime = time;

    callbacks.update(Math.min(elapsedSec, MAX_DELTA_TIME_SEC), elapsedSec);
    callbacks.render();

    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);

  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
  };
}
