import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { OfficeView, WheelBurst } from '../../scripts/godot/wheelBurst.js';
import { checkWheelBurst, warningLine } from '../../scripts/godot/wheelBurst.js';

const SCREEN = '1280 × 960 page (640 × 480 frame)';
const FITTED: OfficeView = {
  zoom: 1,
  offsetX: 272,
  offsetY: 108,
  frameWidth: 640,
  frameHeight: 480,
};
const VALID = { wheelGapMs: 100, frameMs: 49 };
const SLOW = { wheelGapMs: 100, frameMs: 50 };

function zoomedIn(view: OfficeView): OfficeView {
  return { ...view, zoom: view.zoom + 1, offsetX: view.offsetX * 2, offsetY: view.offsetY - 30 };
}

function zoomedBy(steps: number): OfficeView {
  let view = FITTED;
  for (let step = 0; step < steps; step++) view = zoomedIn(view);
  return view;
}

const ONE_STEP = zoomedBy(1);
const WRONG_STEP = { ...ONE_STEP, offsetX: ONE_STEP.offsetX + 1 };

function burst(times: { wheelGapMs: number; frameMs: number }, after: OfficeView): WheelBurst {
  return { ...times, before: FITTED, after };
}

/** Plays `outcomes` one per burst: an Error is a view that never zoomed. */
async function judge(outcomes: Array<WheelBurst | Error>, wheelOutTo = async () => {}) {
  const remaining = [...outcomes];
  const verdict = await checkWheelBurst(SCREEN, {
    sendBurst: async () => {
      const outcome = remaining.shift();
      if (!outcome) throw new Error('sent more bursts than planned');
      if (outcome instanceof Error) throw outcome;
      return outcome;
    },
    zoomedIn,
    wheelOutTo,
  });
  return { ...verdict, sent: outcomes.length - remaining.length };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('checkWheelBurst', () => {
  it('warns with the times of each try when all three are too slow and zoom extra steps', async () => {
    const { failures, warnings, sent } = await judge([
      burst({ wheelGapMs: 179, frameMs: 83 }, zoomedBy(2)),
      burst({ wheelGapMs: 181, frameMs: 82 }, zoomedBy(3)),
      burst({ wheelGapMs: 190, frameMs: 81 }, zoomedBy(3)),
    ]);
    expect(failures).toEqual([]);
    expect(sent).toBe(3);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(SCREEN);
    expect(warnings[0]).toContain('try 1: longest pause 179 ms, longest frame 83 ms');
    expect(warnings[0]).toContain('try 2: longest pause 181 ms, longest frame 82 ms');
    expect(warnings[0]).toContain('try 3: longest pause 190 ms, longest frame 81 ms');
  });

  it.each([
    ['a valid burst', [burst(VALID, ONE_STEP)]],
    ['a slow burst', [burst(SLOW, ONE_STEP)]],
    ['the last try', [burst(SLOW, zoomedBy(2)), burst(SLOW, zoomedBy(3)), burst(VALID, ONE_STEP)]],
  ])('passes on one correct step from %s', async (_, outcomes) => {
    expect(await judge(outcomes)).toEqual({ failures: [], warnings: [], sent: outcomes.length });
  });

  it.each([
    ['a valid burst zooms extra steps', [burst(VALID, zoomedBy(2))]],
    ['a valid burst zooms one step to the wrong position', [burst(VALID, WRONG_STEP)]],
    ['a slow burst zooms one step to the wrong position', [burst(SLOW, WRONG_STEP)]],
    ['a slow burst zooms out', [burst(SLOW, { ...FITTED, zoom: 0 })]],
    [
      'a slow burst zooms extra steps to the wrong position',
      [burst(SLOW, { ...zoomedBy(3), offsetY: 0 })],
    ],
    ['the view never zooms', [new Error('never zoomed')]],
    [
      'the last try zooms one step to the wrong position',
      [burst(SLOW, zoomedBy(2)), burst(SLOW, zoomedBy(2)), burst(SLOW, WRONG_STEP)],
    ],
    [
      'the last try is valid and zooms extra steps',
      [burst(SLOW, zoomedBy(2)), burst(SLOW, zoomedBy(2)), burst(VALID, zoomedBy(2))],
    ],
  ])('fails without another try when %s', async (_, outcomes) => {
    const { failures, warnings, sent } = await judge([...outcomes, burst(VALID, ONE_STEP)]);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(SCREEN);
    expect(warnings).toEqual([]);
    expect(sent).toBe(outcomes.length);
  });

  it('returns a failure when the view does not wheel back out between two tries', async () => {
    const { failures, warnings, sent } = await judge(
      [burst(SLOW, zoomedBy(2)), burst(VALID, ONE_STEP)],
      async () => {
        throw new Error('wheeling back out: view stayed');
      },
    );
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain(SCREEN);
    expect(failures[0]).toContain('wheeling back out: view stayed');
    expect(warnings).toEqual([]);
    expect(sent).toBe(1);
  });
});

describe('warningLine', () => {
  it('escapes the message of a GitHub Actions warning command', () => {
    expect(warningLine('100% slow\r\nagain', true)).toMatch(
      /^::warning [^\r\n]*::100%25 slow%0D%0Aagain$/,
    );
  });

  it('is no workflow command outside GitHub Actions', () => {
    expect(warningLine('slow', false)).toBe('[godot:check] WARN slow');
  });
});
