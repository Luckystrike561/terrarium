import { advanceInSteps } from './simulationSteps.js';

/** @internal */
export interface GameLoopCallbacks {
  update: (dt: number) => void;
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

    advanceInSteps(elapsedSec, callbacks.update);
    callbacks.render();

    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);

  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
  };
}
