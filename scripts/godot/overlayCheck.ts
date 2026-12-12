/**
 * The overlays part of the live check. One agent is taken through every
 * state the current client draws an overlay for, by frames sent to the page
 * as the server would send them: working with a team, a task and a context
 * gauge, a permission request, a tool done, a finished turn whose bubble
 * fades and goes, and waiting for input. In each, with the frame clock
 * stopped, its status badge and speech bubble must be the ones the current
 * client's own functions pick and match its sprites pixel for pixel over the
 * office, and hovering the character must show the activity label the
 * current client writes: the right lines on a paper tag anchored over the
 * character, every glyph pixel exactly the line's colour and one uniform
 * block of screen pixels. The label and the bubbles must stay attached at
 * zoom 2 and 3 and after a pan, and the label crisp with the frame shown at
 * 1×, 2× and 3×. Seated again at a back-row desk, at the fitted view and
 * panned against the frame's top corners at zoom 3, the tag must slide
 * inside the frame. Then quota meters must stand as jars on the coffee
 * machine with the beans and flags the current client gives them, their
 * beans drawn, and hovering a jar must read out the current client's
 * numbers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';

import type { QuotaMeter } from '../../core/src/messages.js';
import {
  CHARACTER_HIT_HEIGHT,
  CONTEXT_GAUGE_BG,
  CONTEXT_GAUGE_HEIGHT_PX,
  CONTEXT_GAUGE_WIDTH_PX,
  TEAM_ROLE_COLOR,
  QUOTA_BEAN_COLOR,
  QUOTA_BEAN_LOW_COLOR,
  QUOTA_JAR_EMPTY_BORDER_COLOR,
  QUOTA_JARS_RISE_PX,
  QUOTA_LOW_BEANS,
  TEAM_LEAD_COLOR,
  TOOL_OVERLAY_VERTICAL_OFFSET,
} from '../../webview-ui/src/constants.js';
import {
  type ActivityDot,
  getActivityDot,
  getActivityText,
  getFuelColor,
} from '../../webview-ui/src/office/agentLabel.js';
import {
  beansLeft,
  freshnessText,
  resetText,
  usageText,
} from '../../webview-ui/src/office/coffeeBeans.js';
import { worldToIso } from '../../webview-ui/src/office/iso.js';
import type { Seat, ToolActivity } from '../../webview-ui/src/office/types.js';
import { TILE_SIZE } from '../../webview-ui/src/office/types.js';
import { sendCommand } from './castCheck.js';
import type { LiveCheck } from './liveCheck.js';
import {
  type ExpectedAgents,
  type FrameRect,
  type LiveLabel,
  type LiveState,
  SeatRules,
} from './liveExpectations.js';
import { compareLive, type CompareFrame, readLive, waitForLive } from './liveState.js';
import type { Message } from './transportProxy.js';

export interface View {
  zoom: number;
  offsetX: number;
  offsetY: number;
}

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const WEBVIEW_CSS = path.join(REPO_ROOT, 'webview-ui', 'src', 'index.css');
const CHANGE_TIMEOUT_MS = 2000;
/** The Godot camera's WHEEL_GESTURE_GAP_MS, so each wheel event is a gesture of its own. */
const WHEEL_GAP_MS = 200;
/** One notch of a mouse wheel, in the browser's wheel delta. */
const WHEEL_NOTCH_PX = 100;
const VIEW_TIMEOUT_MS = 5000;
const RESIZE_TIMEOUT_MS = 5000;
/** A drag of an odd number of half Godot pixels, in browser px. */
const ODD_DRAG_PX = 7;
/** Frame scales the label must be crisp at, besides the check's own STRETCH. */
const OTHER_STRETCHES = [1, 3];
/** Zoom steps in from the fitted view, each checked. */
const ZOOM_STEPS = 2;
/** The Godot label's gauge: the current client's, halved into frame px. */
const GAUGE_WIDTH_PX = CONTEXT_GAUGE_WIDTH_PX / 2;
const GAUGE_HEIGHT_PX = CONTEXT_GAUGE_HEIGHT_PX / 2;
/** The Godot label's GAUGE_GAP_PX between the tag and its gauge. */
const GAUGE_GAP_PX = 1;
/** Frame px off the frame's edges the label's anchor is panned to. */
const EDGE_INSET_PX = 4;
/** The Godot jar: its glass border, under a lid this tall, and a bean's pixels less its seam. */
const JAR_LID_PX = 2;
const JAR_BORDER_PX = 1;
const BEAN_PIXELS = 5 * 3 - 3;
/** The Godot readout's gap over its jar. */
const READOUT_GAP_PX = 2;
/** The Godot label's lines: one per LINE_HEIGHT_PX. */
const LINE_HEIGHT_PX = 11;
const LEAD_TEXT = 'LEAD';
const TYPING = 'typing';
const RESTING = 'rest';
const HOLDING_FORM_SEATED = 'holdFormSeated';
const RAISING_HAND_SEATED = 'raiseHandSeated';
const TOOL_NAME = 'bash';
const FIRST_TOOL = { toolId: 'overlay-1', status: 'Running npm test' };
const SECOND_TOOL = { toolId: 'overlay-2', status: 'Running npm run build' };
const TASK = 'Port the overlays';
const TEAMMATE_NAME = 'scout';
const CONTEXT = { contextTokens: 150_000, maxContextTokens: 200_000 };
/** Clock steps: binary fractions that add up exactly in GDScript and in Node alike. */
const CLOCK_STEP_SEC = 0.25;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;
/** A quarter minute off every whole minute, so a readout's minutes cannot tick over while the check reads it. */
const QUARTER_MINUTE_MS = MS_PER_MINUTE / 4;

/** What the agent's label must say, besides what its bubble model decides. */
interface LabelFacts {
  tools: ToolActivity[];
  folder: string;
  task: string;
  isLead: boolean;
  /** Its name as a teammate, or ''. */
  agentName: string;
  contextRatio: number;
}

interface Shot {
  stretch: number;
  png: PNG;
}

interface OverlayRun {
  check: LiveCheck;
  expected: ExpectedAgents;
  agentSheets: string[];
  colors: Palette;
  id: number;
  facts: LabelFacts;
}

interface Palette {
  paper: string;
  ink: string;
  permission: string;
  active: string;
}

export async function checkOverlays(
  check: LiveCheck,
  expected: ExpectedAgents,
  agentSheets: string[],
): Promise<string[]> {
  const [id] = expected.ids();
  if (expected.ids().length !== 1) {
    return [`overlays: ${expected.ids().length} agents are left, the check takes one through`];
  }
  const snapshot = [...check.proxy.frames]
    .reverse()
    .find(
      (f) => f.message.type === 'existingAgents' && (f.message.agents as number[]).includes(id),
    );
  const created = check.proxy.frames.find(
    (f) => f.message.type === 'agentCreated' && f.message.id === id,
  );
  const folder =
    (snapshot?.message.folderNames as Record<string, string> | undefined)?.[String(id)] ??
    (created?.message.folderName as string | undefined) ??
    '';
  const run: OverlayRun = {
    check,
    expected,
    agentSheets,
    colors: readPalette(),
    id,
    facts: {
      tools: [],
      folder,
      task: '',
      isLead: false,
      agentName: '',
      contextRatio: 0,
    },
  };
  const failures = await checkStates(run);
  failures.push(...(await checkJars(run)));
  failures.push(...(await checkStretches(run)));
  failures.push(...(await checkZoomAndPan(run)));
  failures.push(...(await checkBackRowDesk(run)));
  await check.page.mouse.move(1, 1);
  return failures;
}

/** The agent through every state the current client draws an overlay for. */
async function checkStates(run: OverlayRun): Promise<string[]> {
  const { expected, id, facts } = run;
  const failures = await expectState(
    run,
    'working, a lead with a task and a context gauge',
    [
      { type: 'agentTeamInfo', id, teamName: 'overlays', isTeamLead: true },
      { type: 'agentContextUsage', id, ...CONTEXT },
      { type: 'agentInfo', id, task: TASK },
      { type: 'agentToolStart', id, ...FIRST_TOOL, toolName: TOOL_NAME },
    ],
    () => {
      facts.isLead = true;
      facts.task = TASK;
      facts.contextRatio = CONTEXT.contextTokens / CONTEXT.maxContextTokens;
      facts.tools = [{ ...FIRST_TOOL, done: false }];
      expected.startTool(id, TYPING);
    },
  );
  failures.push(
    ...(await expectState(
      run,
      'a permission request',
      [{ type: 'agentToolPermission', id }],
      () => {
        facts.tools = facts.tools.map((t) => (t.done ? t : { ...t, permissionWait: true }));
        expected.requestPermission(id, HOLDING_FORM_SEATED);
      },
    )),
  );
  failures.push(
    ...(await expectState(
      run,
      'permission granted, its tool done',
      [
        { type: 'agentToolPermissionClear', id },
        { type: 'agentToolDone', id, toolId: FIRST_TOOL.toolId },
      ],
      () => {
        facts.tools = [{ ...FIRST_TOOL, done: true, permissionWait: false }];
        expected.clearPermission(id, TYPING);
      },
    )),
  );
  failures.push(
    ...(await expectState(
      run,
      'a finished turn',
      [
        { type: 'agentToolsClear', id },
        { type: 'agentStatus', id, status: 'waiting' },
      ],
      () => {
        facts.tools = [];
        expected.clearTools(id, TYPING);
        expected.endTurn(id, RESTING);
      },
    )),
  );
  failures.push(...(await expectClock(run, 'its bubble half faded', 7)));
  failures.push(...(await expectClock(run, 'its bubble gone', 2)));
  failures.push(
    ...(await expectState(
      run,
      'waiting for input',
      [{ type: 'agentStatus', id, status: 'waiting', awaitingInput: true }],
      () => expected.waitForInput(id, RAISING_HAND_SEATED),
    )),
  );
  failures.push(...(await expectClock(run, 'still waiting for input', 16)));
  return failures;
}

/**
 * Sends `frames` as the server would, applies `act` to what the office must
 * show, and expects it drawn: the badge and bubble pixel for pixel, then the
 * label on hovering the character.
 */
async function expectState(
  run: OverlayRun,
  label: string,
  frames: object[],
  act: () => void,
): Promise<string[]> {
  run.check.proxy.send(frames.map((frame) => JSON.stringify(frame)));
  act();
  return expectDrawn(run, label);
}

/** Moves the frame clock on by `steps` CLOCK_STEP_SEC, then expects what the office must show after it. */
async function expectClock(run: OverlayRun, label: string, steps: number): Promise<string[]> {
  await sendCommand(run.check.page, { op: 'advance', seconds: CLOCK_STEP_SEC, steps });
  for (let i = 0; i < steps; i++) run.expected.advance(CLOCK_STEP_SEC);
  return expectDrawn(run, label);
}

async function expectDrawn(run: OverlayRun, label: string): Promise<string[]> {
  const name = `overlays: ${label}`;
  const { page } = run.check;
  await page.mouse.move(1, 1);
  try {
    await waitForLive(
      page,
      (s) => s.hovered === null && run.expected.mismatches(s, name).length === 0,
      CHANGE_TIMEOUT_MS,
    );
  } catch {
    const state = await readLive(page);
    return [
      `${name}: not drawn within ${CHANGE_TIMEOUT_MS} ms`,
      ...(state ? run.expected.mismatches(state, name) : []),
    ];
  }
  const { failures } = await compareLive(
    page,
    run.check.compare,
    run.expected,
    run.agentSheets,
    name,
  );
  failures.push(...(await expectLabel(run, name, run.check.viewport.stretch)));
  return failures;
}

/**
 * Hovers the agent's character and expects the current client's label over
 * it, crisp at `stretch` screen px per frame px.
 */
async function expectLabel(run: OverlayRun, name: string, stretch: number): Promise<string[]> {
  const { page } = run.check;
  const view = await run.check.readView();
  const cast = await sendCommand(page, { op: 'advance', seconds: 0, steps: 1 });
  const character = cast.characters.find((c) => c.id === String(run.id));
  if (!view || !character) return [`${name}: no view or no character ${run.id} to hover`];
  const point = { x: character.point[0], y: character.point[1] };
  const floor = worldToIso(point.x, point.y);
  await page.mouse.move(
    (view.offsetX + floor.x * view.zoom + 0.5) * stretch,
    (view.offsetY + (floor.y - CHARACTER_HIT_HEIGHT / 2) * view.zoom + 0.5) * stretch,
  );
  const want = expectedLines(run);
  let state: LiveState;
  try {
    ({ state } = await waitForLive(
      page,
      (s) => s.hovered === run.id && s.label !== null && sameLines(s.label.lines, want.lines),
      CHANGE_TIMEOUT_MS,
    ));
  } catch {
    const last = await readLive(page);
    return [
      `${name}: hovering ${run.id} shows ${JSON.stringify(last?.label?.lines ?? null)} for ${last?.hovered}, expected ${JSON.stringify(want.lines)}`,
    ];
  }
  const label = state.label!;
  const anchorIso = worldToIso(point.x, point.y, TOOL_OVERLAY_VERTICAL_OFFSET);
  const anchor = framePoint(view, anchorIso);
  const failures = labelGeometryFailures(name, label, anchor, frameSize(run.check));
  if ((label.dot === null) !== (want.dot === null)) {
    failures.push(
      `${name}: the label's dot is ${label.dot ? 'drawn' : 'missing'}, expected ${want.dot}`,
    );
  }
  if ((label.gauge === null) !== run.facts.contextRatio <= 0) {
    failures.push(`${name}: the context gauge is ${label.gauge ? 'drawn' : 'missing'}`);
  }
  const shot = await screenshot(page, stretch);
  failures.push(...labelPixelFailures(name, shot, label, want.dot, run));
  console.log(
    `[godot:check] ${name}: label ${JSON.stringify(label.lines.map((l) => l.text))} at (${label.card[0]}, ${label.card[1]}), ${stretch}× frame`,
  );
  return failures;
}

/** The lines and dot the current client writes for the agent now. */
function expectedLines(run: OverlayRun): {
  lines: LiveLabel['lines'];
  dot: ActivityDot;
} {
  const ch = run.expected.characterOf(run.id);
  const { facts, colors } = run;
  const awaiting = ch.waitingAwaitingInput ?? false;
  const lines: LiveLabel['lines'] = [];
  if (facts.isLead) lines.push({ text: LEAD_TEXT, color: hex(TEAM_LEAD_COLOR), bold: true });
  else if (facts.agentName)
    lines.push({ text: facts.agentName, color: hex(TEAM_ROLE_COLOR), bold: false });
  lines.push({
    text: getActivityText(facts.tools, ch.isActive, ch.bubbleType, awaiting),
    color: colors.ink,
    bold: false,
  });
  for (const detail of [facts.folder, facts.task]) {
    if (detail) lines.push({ text: detail, color: colors.ink, bold: false });
  }
  return { lines, dot: getActivityDot(facts.tools, ch.isActive, ch.bubbleType, false) };
}

function sameLines(drawn: LiveLabel['lines'], want: LiveLabel['lines']): boolean {
  return (
    drawn.length === want.length &&
    drawn.every(
      (line, i) =>
        line.text === want[i].text && line.color === want[i].color && line.bold === want[i].bold,
    )
  );
}

/**
 * The tag's bottom edge centred on the anchor, slid along each axis only as
 * far as keeps it and its gauge inside the frame, the gauge centred under it.
 */
function labelGeometryFailures(
  name: string,
  label: LiveLabel,
  anchor: { x: number; y: number },
  frame: { width: number; height: number },
): string[] {
  const failures: string[] = [];
  if (label.anchor[0] !== anchor.x || label.anchor[1] !== anchor.y) {
    failures.push(`${name}: the label hangs at ${label.anchor}, expected ${anchor.x},${anchor.y}`);
  }
  const [x, y, width, height] = label.card;
  const gaugeExtent = label.gauge ? GAUGE_GAP_PX + GAUGE_HEIGHT_PX : 0;
  const want = {
    x: slid(anchor.x - Math.floor(width / 2), width, frame.width),
    y: slid(anchor.y - height, height + gaugeExtent, frame.height),
  };
  if (x !== want.x || y !== want.y) {
    failures.push(
      `${name}: the label's tag is at ${label.card}, expected at ${want.x},${want.y} over ${anchor.x},${anchor.y}`,
    );
  }
  if (label.gauge) {
    const [gx, gy, gw] = label.gauge;
    const centre = x + Math.floor(width / 2);
    if (
      gw !== GAUGE_WIDTH_PX ||
      gy !== y + height + GAUGE_GAP_PX ||
      gx !== centre - GAUGE_WIDTH_PX / 2
    ) {
      failures.push(`${name}: the gauge is at ${label.gauge}, not centred under the tag`);
    }
  }
  return failures;
}

/** `start` moved just enough for `length` px from it to fit in `frameLength`, the start winning when it cannot. */
function slid(start: number, length: number, frameLength: number): number {
  return Math.max(Math.min(start, frameLength - length), 0);
}

function frameSize(check: LiveCheck): { width: number; height: number } {
  return {
    width: check.viewport.width / check.viewport.stretch,
    height: check.viewport.height / check.viewport.stretch,
  };
}

/**
 * The tag's border all ink, every text pixel paper or exactly its line's
 * colour and every line drawn, the dot and gauge in their colours, and no
 * frame pixel of the tag smeared over its block of screen pixels.
 */
function labelPixelFailures(
  name: string,
  shot: Shot,
  label: LiveLabel,
  dot: ActivityDot,
  run: OverlayRun,
): string[] {
  const { colors } = run;
  const frame = { width: shot.png.width / shot.stretch, height: shot.png.height / shot.stretch };
  const outside = [label.card, label.gauge ?? label.card].some(
    ([x, y, width, height]) =>
      x < 0 || y < 0 || x + width > frame.width || y + height > frame.height,
  );
  if (outside)
    return [`${name}: the label at ${label.card} leaves the frame, so it cannot be read`];
  const failures: string[] = [];
  const blurred = blurredIn(shot, label.card) + (label.gauge ? blurredIn(shot, label.gauge) : 0);
  if (blurred > 0) failures.push(`${name}: ${blurred} label pixels blurred at ${shot.stretch}×`);
  const off = borderPixels(label.card).filter(([x, y]) => pixel(shot, x, y) !== colors.ink);
  if (off.length > 0) failures.push(`${name}: ${off.length} border pixels of the tag are not ink`);
  const [tx, ty, tw] = label.text;
  label.lines.forEach((line, i) => {
    let inked = 0;
    let stray = 0;
    for (let y = ty + i * LINE_HEIGHT_PX; y < ty + (i + 1) * LINE_HEIGHT_PX; y++) {
      for (let x = tx; x < tx + tw; x++) {
        const color = pixel(shot, x, y);
        if (color === line.color) inked++;
        else if (color !== colors.paper) stray++;
      }
    }
    if (inked === 0) failures.push(`${name}: line "${line.text}" has no pixel of its colour`);
    if (stray > 0) {
      failures.push(
        `${name}: line "${line.text}" has ${stray} pixels neither paper nor ${line.color}`,
      );
    }
  });
  if (label.dot && dot === 'permission') {
    const wrong = rectPixels(label.dot).filter(([x, y]) => pixel(shot, x, y) !== colors.permission);
    if (wrong.length > 0)
      failures.push(`${name}: ${wrong.length} dot pixels are not the permission colour`);
  } else if (label.dot && dot === 'active') {
    const paper = rectPixels(label.dot).filter(([x, y]) => pixel(shot, x, y) === colors.paper);
    if (paper.length > 0) failures.push(`${name}: the active dot is not drawn`);
  }
  if (label.gauge) failures.push(...gaugeFailures(name, shot, label.gauge, run.facts.contextRatio));
  return failures;
}

/** The current client's fill, halved into frame px, in its fuel colour, the rest the gauge's background. */
function gaugeFailures(name: string, shot: Shot, gauge: FrameRect, ratio: number): string[] {
  const fill = Math.round(Math.min(ratio, 1) * GAUGE_WIDTH_PX);
  const fuel = hex(getFuelColor(ratio));
  const background = hex(CONTEXT_GAUGE_BG);
  const wrong = rectPixels(gauge).filter(
    ([x, y]) => pixel(shot, x, y) !== (x - gauge[0] < fill ? fuel : background),
  );
  return wrong.length === 0
    ? []
    : [
        `${name}: ${wrong.length} gauge pixels differ from ${fill} of ${GAUGE_WIDTH_PX} filled in ${fuel}`,
      ];
}

/**
 * Quota meters as the server sends them, one of each kind: fresh, used up,
 * stale and measured in dollars, and unavailable. They must stand as jars on
 * the coffee machine, and hovering each read out its numbers.
 */
async function checkJars(run: OverlayRun): Promise<string[]> {
  const { page, proxy } = run.check;
  const now = Date.now();
  const meters: QuotaMeter[] = [
    {
      id: 'claude:five-hour',
      providerId: 'claude',
      label: '5-hour window',
      usedFraction: 0.7,
      resetsAt: now + 2 * MS_PER_HOUR + 10 * MS_PER_MINUTE + QUARTER_MINUTE_MS,
      observedAt: now - 5 * MS_PER_MINUTE - QUARTER_MINUTE_MS,
      stale: false,
    },
    {
      id: 'claude:weekly',
      providerId: 'claude',
      label: 'Weekly',
      usedFraction: 1.05,
      resetsAt: now + 2 * MS_PER_DAY + 3 * MS_PER_HOUR + QUARTER_MINUTE_MS,
      observedAt: now - MS_PER_MINUTE - QUARTER_MINUTE_MS,
      stale: false,
    },
    {
      id: 'gateway:credit',
      providerId: 'claude',
      label: 'Monthly credit',
      usedFraction: 0.854,
      usedAmount: 42.7,
      limitAmount: 50,
      unit: 'usd',
      observedAt: now - 3 * MS_PER_HOUR - QUARTER_MINUTE_MS,
      stale: true,
    },
    {
      id: 'claude:opus',
      providerId: 'claude',
      label: 'Opus',
      observedAt: now - QUARTER_MINUTE_MS,
      stale: false,
    },
  ];
  proxy.send([JSON.stringify({ type: 'quotaUpdate', meters })]);
  let state: LiveState;
  try {
    ({ state } = await waitForLive(
      page,
      (s) => s.jars.length === meters.length,
      CHANGE_TIMEOUT_MS,
    ));
  } catch {
    return [`jars: ${meters.length} meters not drawn within ${CHANGE_TIMEOUT_MS} ms`];
  }
  const view = (await run.check.readView())!;
  const failures = jarFailures(run, state, meters, view);
  failures.push(...(await jarPixelFailures(run, state, meters)));
  for (const [i, meter] of meters.entries()) {
    failures.push(...(await expectReadout(run, state.jars[i].rect, meter)));
  }
  await page.mouse.move(1, 1);
  proxy.send([JSON.stringify({ type: 'quotaUpdate', meters: [] })]);
  try {
    await waitForLive(page, (s) => s.jars.length === 0 && s.readout === null, CHANGE_TIMEOUT_MS);
  } catch {
    failures.push(`jars: still drawn ${CHANGE_TIMEOUT_MS} ms after no meter is left`);
  }
  console.log(
    `[godot:check] jars: ${meters.length} meters on the coffee machine, each read out, none once no meter is left`,
  );
  return failures;
}

/** Each jar's beans and flags as the current client gives them, the row standing centred on the coffee machine. */
function jarFailures(
  run: OverlayRun,
  state: LiveState,
  meters: QuotaMeter[],
  view: View,
): string[] {
  const failures: string[] = [];
  meters.forEach((meter, i) => {
    const jar = state.jars[i];
    const want = {
      id: meter.id,
      beans: meter.usedFraction === undefined ? 0 : beansLeft(meter.usedFraction),
      empty: meter.usedFraction !== undefined && meter.usedFraction >= 1,
      unavailable: meter.usedFraction === undefined,
      stale: meter.stale,
    };
    const got = {
      id: jar.id,
      beans: jar.beans,
      empty: jar.empty,
      unavailable: jar.unavailable,
      stale: jar.stale,
    };
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      failures.push(
        `jars: ${meter.id} shows ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`,
      );
    }
  });
  const machine = run.check.plan.layout.furniture.find((f) => f.type.startsWith('COFFEE_MACHINE'));
  if (!machine) return [...failures, 'jars: the live layout has no coffee machine'];
  const anchor = framePoint(
    view,
    worldToIso(
      (machine.col + 0.5) * TILE_SIZE,
      (machine.row + 0.5) * TILE_SIZE,
      QUOTA_JARS_RISE_PX,
    ),
  );
  const first = state.jars[0].rect;
  const last = state.jars[state.jars.length - 1].rect;
  const rowWidth = last[0] + last[2] - first[0];
  const isStanding = state.jars.every((j) => j.rect[1] + j.rect[3] === anchor.y);
  if (!isStanding || first[0] !== anchor.x - Math.floor(rowWidth / 2)) {
    failures.push(
      `jars: the row ${JSON.stringify(state.jars.map((j) => j.rect))} does not stand centred on ${anchor.x},${anchor.y}`,
    );
  }
  return failures;
}

/** Every jar crisp, its beans drawn, and a solid jar's glass sides in its border colour, over whatever is behind it. */
async function jarPixelFailures(
  run: OverlayRun,
  state: LiveState,
  meters: QuotaMeter[],
): Promise<string[]> {
  const shot = await screenshot(run.check.page, run.check.viewport.stretch);
  const failures: string[] = [];
  meters.forEach((meter, i) => {
    const jar = state.jars[i];
    const blurred = blurredIn(shot, jar.rect);
    if (blurred > 0) failures.push(`jars: ${blurred} pixels of ${meter.id} blurred`);
    if (jar.stale) return;
    const beanColor = hex(jar.beans <= QUOTA_LOW_BEANS ? QUOTA_BEAN_LOW_COLOR : QUOTA_BEAN_COLOR);
    const beanPixels = rectPixels(jar.rect).filter(
      ([x, y]) => pixel(shot, x, y) === beanColor,
    ).length;
    if (beanPixels !== jar.beans * BEAN_PIXELS) {
      failures.push(
        `jars: ${meter.id} shows ${beanPixels} bean pixels, expected ${jar.beans} beans`,
      );
    }
    if (jar.unavailable) return;
    const border = jar.empty ? hex(QUOTA_JAR_EMPTY_BORDER_COLOR) : run.colors.ink;
    const [x, y, width, height] = jar.rect;
    for (let row = y + JAR_LID_PX; row < y + height; row++) {
      for (const column of [x, x + width - JAR_BORDER_PX]) {
        if (pixel(shot, column, row) !== border) {
          failures.push(
            `jars: ${meter.id}'s glass side at ${column},${row} is not its border colour`,
          );
          return;
        }
      }
    }
  });
  return failures;
}

/** Hovers the jar at `rect` and expects the current client's readout of `meter`, crisp, centred over the jar. */
async function expectReadout(
  run: OverlayRun,
  rect: FrameRect,
  meter: QuotaMeter,
): Promise<string[]> {
  const { page } = run.check;
  const stretch = run.check.viewport.stretch;
  await page.mouse.move((rect[0] + rect[2] / 2) * stretch, (rect[1] + rect[3] / 2) * stretch);
  const name = `jars: ${meter.id} read out`;
  let state: LiveState;
  try {
    ({ state } = await waitForLive(page, (s) => s.readout?.id === meter.id, CHANGE_TIMEOUT_MS));
  } catch {
    return [`${name}: no readout ${CHANGE_TIMEOUT_MS} ms after hovering`];
  }
  const readout = state.readout!;
  const now = Date.now();
  const want = [meter.label, usageText(meter), resetText(meter, now), freshnessText(meter, now)];
  const failures: string[] = [];
  if (JSON.stringify(readout.lines) !== JSON.stringify(want)) {
    failures.push(`${name}: ${JSON.stringify(readout.lines)}, expected ${JSON.stringify(want)}`);
  }
  const [x, y, width, height] = readout.rect;
  if (
    y + height !== rect[1] - READOUT_GAP_PX ||
    Math.abs(x + width / 2 - (rect[0] + rect[2] / 2)) > 1
  ) {
    failures.push(`${name}: the readout at ${readout.rect} is not centred over its jar at ${rect}`);
  }
  const shot = await screenshot(page, stretch);
  const blurred = blurredIn(shot, readout.rect);
  if (blurred > 0) failures.push(`${name}: ${blurred} readout pixels blurred`);
  const inner: FrameRect = [x + 1, y + 1, width - 2, height - 2];
  const stray = rectPixels(inner).filter(([px, py]) => {
    const color = pixel(shot, px, py);
    return color !== run.colors.paper && color !== run.colors.ink;
  });
  if (stray.length > 0)
    failures.push(`${name}: ${stray.length} readout pixels neither paper nor ink`);
  return failures;
}

/** The label crisp with the frame shown at every other whole scale. */
async function checkStretches(run: OverlayRun): Promise<string[]> {
  const { page, viewport } = run.check;
  const failures: string[] = [];
  for (const stretch of OTHER_STRETCHES) {
    await resize(page, viewport, stretch);
    failures.push(...(await expectLabel(run, `overlays: label at ${stretch}×`, stretch)));
  }
  await resize(page, viewport, viewport.stretch);
  await page.mouse.move(1, 1);
  return failures;
}

/**
 * The agent named as a teammate, working again and asking a permission, so
 * it shows a bubble as well as its badge, then each zoom step in and a pan:
 * the bubble and badge must stay where the current client draws them, and
 * the label on the character.
 */
async function checkZoomAndPan(run: OverlayRun): Promise<string[]> {
  const { expected, id, facts, check } = run;
  const failures = await expectState(
    run,
    'a teammate working again, then a permission request',
    [
      { type: 'agentTeamInfo', id, teamName: 'overlays', agentName: TEAMMATE_NAME },
      { type: 'agentToolStart', id, ...SECOND_TOOL, toolName: TOOL_NAME },
      { type: 'agentToolPermission', id },
    ],
    () => {
      facts.isLead = false;
      facts.agentName = TEAMMATE_NAME;
      facts.tools = [{ ...SECOND_TOOL, done: false, permissionWait: true }];
      expected.startTool(id, TYPING);
      expected.requestPermission(id, HOLDING_FORM_SEATED);
    },
  );
  const { page } = check;
  for (let step = 0; step < ZOOM_STEPS; step++) {
    const before = (await check.readView())!;
    const cast = await sendCommand(page, { op: 'advance', seconds: 0, steps: 1 });
    const character = cast.characters.find((c) => c.id === String(id))!;
    // Wheeled in on the label's anchor, which zooming keeps in place, so the label stays in the frame.
    const anchor = worldToIso(character.point[0], character.point[1], TOOL_OVERLAY_VERTICAL_OFFSET);
    await page.waitForTimeout(WHEEL_GAP_MS);
    await page.mouse.move(
      (before.offsetX + anchor.x * before.zoom) * check.viewport.stretch,
      (before.offsetY + anchor.y * before.zoom) * check.viewport.stretch,
    );
    await page.mouse.wheel(0, -100);
    const view = await waitForView(check, (v) => v.zoom === before.zoom + 1);
    if (!view) {
      failures.push(`overlays: wheeling in from zoom ${before.zoom} changed nothing`);
      break;
    }
    failures.push(...(await expectAtView(run, `overlays: zoom ${view.zoom}`)));
  }
  const before = (await check.readView())!;
  await page.mouse.move(check.viewport.width / 2, check.viewport.height / 2);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(
    check.viewport.width / 2 + ODD_DRAG_PX,
    check.viewport.height / 2 + ODD_DRAG_PX,
    { steps: 4 },
  );
  await page.mouse.up({ button: 'middle' });
  const panned = await waitForView(
    check,
    (v) => v.offsetX !== before.offsetX || v.offsetY !== before.offsetY,
  );
  if (!panned) return [...failures, 'overlays: a drag did not pan the office'];
  failures.push(...(await expectAtView(run, `overlays: zoom ${panned.zoom}, panned`)));
  return failures;
}

/**
 * The agent seated at a back-row desk by a snapshot that drops it and one
 * that brings it back on that saved desk, as a resync after a restart would,
 * then named as a teammate with a task, a context gauge and a permission
 * request up, so its tag is as tall as the lead's. At the fitted view its
 * label's anchor lies so near the frame's top that the tag must slide
 * down to stay whole in it, and panned at zoom 3 so the anchor lies against
 * the frame's top-left and then top-right corner the tag must slide along
 * both axes. At each the badge and bubble must stay where the current client
 * draws them and the label read as everywhere else.
 */
async function checkBackRowDesk(run: OverlayRun): Promise<string[]> {
  const { check, id } = run;
  if (!(await wheelTo(check, null, 1))) return ['overlays: wheeling out never reached zoom 1'];
  const desk = backRowDesk(check);
  const failures = await seatAt(run, desk.uid);
  failures.push(
    ...(await expectState(
      run,
      'at a back-row desk, a teammate with a task and a context gauge asking a permission',
      [
        { type: 'agentTeamInfo', id, teamName: 'overlays', agentName: TEAMMATE_NAME },
        { type: 'agentContextUsage', id, ...CONTEXT },
        { type: 'agentInfo', id, task: TASK },
        { type: 'agentToolStart', id, ...SECOND_TOOL, toolName: TOOL_NAME },
        { type: 'agentToolPermission', id },
      ],
      () => {
        run.facts.agentName = TEAMMATE_NAME;
        run.facts.task = TASK;
        run.facts.contextRatio = CONTEXT.contextTokens / CONTEXT.maxContextTokens;
        run.facts.tools = [{ ...SECOND_TOOL, done: false, permissionWait: true }];
        run.expected.startTool(id, TYPING);
        run.expected.requestPermission(id, HOLDING_FORM_SEATED);
      },
    )),
  );
  failures.push(...(await slideFailures(run, 'overlays: at a back-row desk, fitted', false)));
  const cast = await sendCommand(check.page, { op: 'advance', seconds: 0, steps: 1 });
  const character = cast.characters.find((c) => c.id === String(id));
  if (!character) return [...failures, `overlays: no character ${id} at ${desk.uid}`];
  const iso = worldToIso(character.point[0], character.point[1], TOOL_OVERLAY_VERTICAL_OFFSET);
  if (!(await wheelTo(check, iso, ZOOM_STEPS + 1))) {
    return [...failures, `overlays: wheeling in never reached zoom ${ZOOM_STEPS + 1}`];
  }
  const frame = frameSize(check);
  const corners = [
    { name: 'top-left', x: EDGE_INSET_PX },
    { name: 'top-right', x: frame.width - EDGE_INSET_PX },
  ];
  for (const corner of corners) {
    const name = `overlays: at a back-row desk against the frame's ${corner.name}`;
    if (!(await panTo(check, iso, { x: corner.x, y: EDGE_INSET_PX }))) {
      failures.push(`${name}: a drag did not pan the office`);
      continue;
    }
    failures.push(...(await expectAtView(run, name)));
    failures.push(...(await slideFailures(run, name, true)));
  }
  return failures;
}

/** The first desk of the back row: the row nearest the office's top corner, so the top of the fitted view. */
function backRowDesk(check: LiveCheck): Seat {
  const desks = new SeatRules(check.plan.layout).desks();
  const backDepth = Math.min(...desks.map((d) => d.seatCol + d.seatRow));
  return desks.find((d) => d.seatCol + d.seatRow === backDepth)!;
}

/**
 * Sends the snapshot without the agent, waits for its character to go, then
 * the snapshot with it back on `seatId` saved, which brings it back as a new
 * character with none of its activity, team or task.
 */
async function seatAt(run: OverlayRun, seatId: string): Promise<string[]> {
  const { check, expected, id } = run;
  const snapshot = [...check.proxy.frames]
    .reverse()
    .find((f) => f.message.type === 'existingAgents')!.message;
  const meta = { ...(snapshot.agentMeta as Record<string, Message>)[String(id)], seatId };
  const name = `overlays: the agent gone to take ${seatId}`;
  check.proxy.send([JSON.stringify({ ...snapshot, agents: [] })]);
  expected.leave(id);
  try {
    await waitForLive(
      check.page,
      (s) => expected.mismatches(s, name).length === 0,
      CHANGE_TIMEOUT_MS,
    );
  } catch {
    return [`${name}: still drawn ${CHANGE_TIMEOUT_MS} ms after a snapshot without it`];
  }
  check.proxy.send([
    JSON.stringify({ ...snapshot, agents: [id], agentMeta: { [String(id)]: meta } }),
  ]);
  expected.join(id, meta, new Set([seatId]), TYPING);
  Object.assign(run.facts, { tools: [], task: '', isLead: false, agentName: '', contextRatio: 0 });
  return [];
}

/**
 * Failures unless the hovered label's tag slid off the spot centred over its
 * anchor: down, and sideways too when `isSideways`. Otherwise the step
 * never put the tag against the frame's edge it is named for.
 */
async function slideFailures(
  run: OverlayRun,
  name: string,
  isSideways: boolean,
): Promise<string[]> {
  const label = (await readLive(run.check.page))?.label;
  if (!label) return [`${name}: no label once hovered`];
  const [x, y, width, height] = label.card;
  const slidDown = y !== label.anchor[1] - height;
  const slidSideways = x !== label.anchor[0] - Math.floor(width / 2);
  if (slidDown && (slidSideways || !isSideways)) return [];
  return [
    `${name}: the tag at ${label.card} never had to slide, so it was not against the frame's edge`,
  ];
}

/**
 * Wheels the office to `zoom`, one step a gesture, on frame point of `iso`
 * or, for null, the page's centre. The view reached, or null when a step
 * changed nothing.
 */
async function wheelTo(
  check: LiveCheck,
  iso: { x: number; y: number } | null,
  zoom: number,
): Promise<View | null> {
  const { page, viewport } = check;
  let view = (await check.readView())!;
  const frameCentre = { x: frameSize(check).width / 2, y: frameSize(check).height / 2 };
  while (view.zoom !== zoom) {
    const at = iso ? framePoint(view, iso) : frameCentre;
    const step = Math.sign(zoom - view.zoom);
    await page.waitForTimeout(WHEEL_GAP_MS);
    await page.mouse.move(at.x * viewport.stretch, at.y * viewport.stretch);
    await page.mouse.wheel(0, -WHEEL_NOTCH_PX * step);
    const from = view.zoom;
    const next = await waitForView(check, (v) => v.zoom === from + step);
    if (!next) return null;
    view = next;
  }
  return view;
}

/**
 * Drags the office so that `iso` lands on frame px `target`, as far as the
 * camera's clamp allows, the drag centred on the page so it stays on it.
 */
async function panTo(
  check: LiveCheck,
  iso: { x: number; y: number },
  target: { x: number; y: number },
): Promise<View | null> {
  const before = (await check.readView())!;
  const from = framePoint(before, iso);
  const { page, viewport } = check;
  const dx = (target.x - from.x) * viewport.stretch;
  const dy = (target.y - from.y) * viewport.stretch;
  await page.mouse.move(viewport.width / 2 - dx / 2, viewport.height / 2 - dy / 2);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(viewport.width / 2 + dx / 2, viewport.height / 2 + dy / 2, { steps: 4 });
  await page.mouse.up({ button: 'middle' });
  return waitForView(check, (v) => v.offsetX !== before.offsetX || v.offsetY !== before.offsetY);
}

/** The badge and bubble at the view the page shows, then the label. */
async function expectAtView(run: OverlayRun, name: string): Promise<string[]> {
  await run.check.page.mouse.move(1, 1);
  await waitForLive(run.check.page, (s) => s.hovered === null, CHANGE_TIMEOUT_MS);
  const compare: CompareFrame = run.check.compareView;
  const { failures } = await compareLive(
    run.check.page,
    compare,
    run.expected,
    run.agentSheets,
    name,
  );
  failures.push(...(await expectLabel(run, name, run.check.viewport.stretch)));
  return failures;
}

async function waitForView(
  check: LiveCheck,
  accept: (view: View) => boolean,
): Promise<View | null> {
  const deadline = Date.now() + VIEW_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const view = await check.readView();
    if (view && accept(view)) return view;
    await sleep(50);
  }
  return null;
}

/** Shows the page at `stretch` screen px per frame px and waits for its canvas to fill it. */
async function resize(page: Page, viewport: LiveCheck['viewport'], stretch: number): Promise<void> {
  const width = (viewport.width / viewport.stretch) * stretch;
  const height = (viewport.height / viewport.stretch) * stretch;
  await page.setViewportSize({ width, height });
  const deadline = Date.now() + RESIZE_TIMEOUT_MS;
  for (;;) {
    const box = await page.locator('canvas').boundingBox();
    if (box && box.width === width && box.height === height) break;
    if (Date.now() > deadline)
      throw new Error(`the canvas never filled a ${width} × ${height} page`);
    await sleep(50);
  }
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const globals = globalThis as unknown as Record<string, (callback: () => void) => void>;
        globals.requestAnimationFrame(() => globals.requestAnimationFrame(() => resolve(null)));
      }),
  );
}

async function screenshot(page: Page, stretch: number): Promise<Shot> {
  return { stretch, png: PNG.sync.read(await page.locator('canvas').screenshot()) };
}

/** `rrggbb` of frame pixel (x, y): the top-left screen pixel of its block. */
function pixel(shot: Shot, x: number, y: number): string {
  const i = (y * shot.stretch * shot.png.width + x * shot.stretch) * 4;
  return [0, 1, 2].map((k) => shot.png.data[i + k].toString(16).padStart(2, '0')).join('');
}

/** Frame pixels of `rect` whose block of screen pixels is not one colour. */
function blurredIn(shot: Shot, rect: FrameRect): number {
  return rectPixels(rect).filter(([x, y]) => {
    const corner = pixel(shot, x, y);
    for (let dy = 0; dy < shot.stretch; dy++) {
      for (let dx = 0; dx < shot.stretch; dx++) {
        const i = ((y * shot.stretch + dy) * shot.png.width + x * shot.stretch + dx) * 4;
        const color = [0, 1, 2]
          .map((k) => shot.png.data[i + k].toString(16).padStart(2, '0'))
          .join('');
        if (color !== corner) return true;
      }
    }
    return false;
  }).length;
}

function rectPixels([x, y, width, height]: FrameRect): Array<[number, number]> {
  const pixels: Array<[number, number]> = [];
  for (let py = y; py < y + height; py++)
    for (let px = x; px < x + width; px++) pixels.push([px, py]);
  return pixels;
}

function borderPixels(rect: FrameRect): Array<[number, number]> {
  const [x, y, width, height] = rect;
  return rectPixels(rect).filter(
    ([px, py]) => px === x || py === y || px === x + width - 1 || py === y + height - 1,
  );
}

/** The frame pixel an iso point lands on at `view`. */
function framePoint(view: View, iso: { x: number; y: number }): { x: number; y: number } {
  return {
    x: Math.floor(view.offsetX + iso.x * view.zoom),
    y: Math.floor(view.offsetY + iso.y * view.zoom),
  };
}

/** `#rgb` or `#rrggbb` → `rrggbb`. */
function hex(color: string): string {
  const digits = color.replace('#', '').toLowerCase();
  return digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits.slice(0, 6);
}

/** The paper tag's and status dot's colours, from the current client's stylesheet. */
function readPalette(): Palette {
  const css = fs.readFileSync(WEBVIEW_CSS, 'utf8');
  const variable = (name: string): string => {
    const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,8})\\s*;`).exec(css);
    if (!match) throw new Error(`${WEBVIEW_CSS} has no colour --${name}`);
    return hex(match[1]);
  };
  return {
    paper: variable('color-paper'),
    ink: variable('color-ink'),
    permission: variable('color-status-permission'),
    active: variable('color-status-active'),
  };
}
