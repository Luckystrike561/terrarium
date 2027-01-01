import { expect, test } from 'vitest';

import { MAX_DELTA_TIME_SEC, MAX_FRAME_CATCH_UP_SEC } from '../src/constants.js';
import { advanceInSteps } from '../src/office/engine/simulationSteps.js';

function stepsOfFrameLasting(elapsedSec: number): number[] {
  const steps: number[] = [];
  advanceInSteps(elapsedSec, (dt) => steps.push(dt));
  return steps;
}

function totalSec(steps: number[]): number {
  return steps.reduce((total, step) => total + step, 0);
}

test('a slow frame advances the office by the time it took, in short steps', () => {
  const steps = stepsOfFrameLasting(0.35);

  expect(totalSec(steps)).toBeCloseTo(0.35);
  expect(Math.max(...steps)).toBeLessThanOrEqual(MAX_DELTA_TIME_SEC);
});

test('a frame after a long pause does not fast-forward the office', () => {
  expect(totalSec(stepsOfFrameLasting(60))).toBeCloseTo(MAX_FRAME_CATCH_UP_SEC);
});
