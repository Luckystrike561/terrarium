import assert from 'node:assert/strict';

import { test } from 'vitest';

import { MAX_DELTA_TIME_SEC, WAITING_BUBBLE_DURATION_SEC } from '../src/constants.js';
import { OfficeState } from '../src/office/engine/officeState.js';
import type { OfficeLayout } from '../src/office/types.js';
import { TileType } from '../src/office/types.js';

const AGENT_ID = 1;
const SLOW_FRAME_SEC = 0.4;

function floorLayout(cols = 9, rows = 7): OfficeLayout {
  return {
    version: 1,
    cols,
    rows,
    tiles: new Array<TileType>(cols * rows).fill(TileType.FLOOR_1),
    furniture: [],
  };
}

test("a finished turn's bubble lasts as long on slow frames as on fast ones", () => {
  const office = new OfficeState(floorLayout());
  office.addAgent(AGENT_ID, undefined, undefined, undefined, true);
  office.showWaitingBubble(AGENT_ID);

  let shownSec = 0;
  while (office.characters.get(AGENT_ID)?.bubbleType === 'waiting') {
    office.update(MAX_DELTA_TIME_SEC, SLOW_FRAME_SEC);
    shownSec += SLOW_FRAME_SEC;
  }

  assert.ok(shownSec >= WAITING_BUBBLE_DURATION_SEC, `ran out after ${shownSec} s`);
  assert.ok(shownSec <= WAITING_BUBBLE_DURATION_SEC + SLOW_FRAME_SEC, `lasted ${shownSec} s`);
});
