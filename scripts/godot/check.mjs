#!/usr/bin/env -S npx tsx
/**
 * `npm run godot:check`: loads the built Godot export through the real server
 * in Chromium and fails unless it stays inside its budget (no console error
 * or warning, every response compressed, the payload and first frame under
 * their limits) and draws the same office as the current client: every frame
 * it shows, at the fitted view, at each zoom step and panned to the office
 * edges, must equal the current client's office rasterised by
 * loadReferenceOffice, every office pixel a whole block of screen pixels, in
 * the frame aspect `expand` gives a 16:9, a 16:10 and a 4:3 page, with no
 * black bar, and fitted again in the new frame once the page is resized.
 * Its characters must sit on every seat, play every animation and walk as
 * castCheck works them out from the office manifest, frames included,
 * follow live agents through /ws as liveCheck requires and show their
 * overlays and the quota jars as overlayCheck requires.
 * Needs `npm run build` and `npm run godot:export` first.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

import {
  boundsRect,
  centeredPan,
  clampPan,
  contentBounds,
  fitZoom,
  gridRect,
  mapOffset,
} from '../../webview-ui/src/office/projection.js';
import { checkAnimations, checkSeats, checkWalk, withDistinctSeatHeights } from './castCheck.js';
import { everyFurnitureLayout } from './everyFurnitureLayout.mjs';
import { checkLiveState, planLiveOffice, prepareLiveHome } from './liveCheck.js';
import { loadReferenceOffice } from './officeReference.js';
import { OmpSessions } from './ompSessions.js';
import {
  assertWholeStretch,
  barFailures,
  describeScreen,
  publishedFrameFailures,
  resizePage,
  screenOf,
} from './stretch.js';
import { TransportProxy } from './transportProxy.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const DIST_ROOT = path.join(REPO_ROOT, 'dist');
const CLI = path.join(DIST_ROOT, 'cli.js');
const EXPORT_DIR = path.join(DIST_ROOT, 'godot');
const MANIFEST = path.join(DIST_ROOT, 'assets', 'office-manifest.json');
/** Where a frame that differs from the current client's is saved, one directory per view. */
const FRAMES_DIR = path.join(REPO_ROOT, 'test-results', 'godot-check');
const ROUTE = '/godot/';
const FIRST_FRAME_MARK = 'terrarium:first-frame';
/** The Godot office's VIEW_HOOK: the zoom, the pixel the office's iso origin sits on and the frame. */
const VIEW_HOOK = '__terrariumGodot';
const MAX_PAYLOAD_BYTES = 25 * 1000 * 1000;
const MAX_FIRST_FRAME_MS = 4000;
/**
 * Cold loads of the office on the budget's LAN, each in a browser of its own.
 * The first-frame budget holds their median: on a shared CI runner one load
 * can take twice as long as the next on the same bytes, so a single sample
 * cannot tell a slow runner from a slow export.
 */
const FIRST_FRAME_SAMPLES = 3;
const LOAD_TIMEOUT_MS = 30_000;
const VIEW_TIMEOUT_MS = 5000;
/** How long the page runs after its first frame before its console is judged. */
const SETTLE_MS = 2000;
/** The driver warning a canvas capture can trigger: the check's own readback, not the page. */
const READ_PIXELS_WARNING = 'GPU stall due to ReadPixels';
const SERVER_START_TIMEOUT_MS = 15_000;
/**
 * WebGL through SwiftShader, on every machine. A CI runner has no GPU and
 * falls back to it anyway, and headless Chromium on a GPU reads each WebGL
 * frame back, which the driver logs as "GPU stall due to ReadPixels". The
 * flags ask for SwiftShader explicitly, so Chromium does not warn about an
 * automatic software fallback.
 */
const CHROMIUM_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
/** The Godot project's clear colour. */
const CLEAR_COLOR = [20, 22, 28, 255];
/** The Godot camera's ZOOM_MIN and ZOOM_MAX. */
const GODOT_ZOOM_MIN = 1;
const GODOT_ZOOM_MAX = 4;
/** The Godot camera's WHEEL_GESTURE_GAP_MS. */
const GODOT_WHEEL_GESTURE_GAP_MS = 150;
/** A trackpad swipe: many small wheel events in quick succession. */
const WHEEL_BURST_EVENTS = 10;
const WHEEL_BURST_DELTA_PX = 10;
/** How many times a burst that may have reached Godot as two gestures is sent. */
const WHEEL_BURST_ATTEMPTS = 3;
/** The page global the burst's wheel and frame times are recorded in. */
const WHEEL_BURST_PROBE = '__terrariumWheelBurst';
/** The page every check draws the office in: twice its 640 × 360 frame, so every frame pixel is a 2 × 2 block. */
const WIDE_SCREEN = screenOf({ width: 1280, height: 720 });
/**
 * 16:10 and 4:3 pages, twice the frames aspect `expand` heightens to their
 * shapes, where the fit, every zoom step and the pan clamp are held to the
 * current client too.
 */
const OTHER_SCREENS = [
  screenOf({ width: 1280, height: 800 }),
  screenOf({ width: 1280, height: 960 }),
];
/** A 16:10 page no whole multiple of its frame, a frame pixel 2.25 page px: filled, never compared pixel by pixel. */
const UNEVEN_SCREEN = screenOf({ width: 1440, height: 900 });
/** Each translucent blend rounds once in WebGL and once in the reference, and two can stack. Opaque pixels match exactly. */
const CHANNEL_TOLERANCE = 2;
/** A drag past any office edge, in browser px, and one of an odd number of half Godot pixels. */
const FAR_DRAG_PX = 4000;
const ODD_DRAG_PX = 7;
/** The LAN the first-frame budget is stated for: 100 Mbit/s Ethernet, 2 ms round trip. */
const LAN_BYTES_PER_SECOND = (100 * 1000 * 1000) / 8;
const LAN_LATENCY_MS = 2;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startServer(port, home) {
  const child = spawn(process.execPath, [CLI, '--port', String(port), '--provider', 'omp'], {
    env: { ...process.env, HOME: home, USERPROFILE: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const deadline = Date.now() + SERVER_START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early:\n${output}`);
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return child;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  child.kill();
  throw new Error(
    `server did not answer /api/health within ${SERVER_START_TIMEOUT_MS} ms:\n${output}`,
  );
}

/**
 * Runs `scenario(url, home)` against a server whose ~/.terrarium/layout.json
 * is `layout` (none when null), its HOME set up by `prepareHome` first.
 */
async function withServer(layout, scenario, prepareHome = () => {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-godot-check-'));
  let server;
  try {
    if (layout) {
      fs.mkdirSync(path.join(home, '.terrarium'));
      fs.writeFileSync(path.join(home, '.terrarium', 'layout.json'), JSON.stringify(layout));
    }
    prepareHome(home);
    const port = await freePort();
    server = await startServer(port, home);
    return await scenario(`http://127.0.0.1:${port}${ROUTE}`, home);
  } finally {
    server?.kill();
    fs.rmSync(home, { recursive: true, force: true });
  }
}

/**
 * Opens the office in a page of `screen`'s size, on the budget's LAN when
 * `throttled`, serving `manifest` for the built office manifest when given,
 * with `prepare` run on the page before it loads.
 */
async function openOffice(
  browser,
  url,
  { throttled, manifest = null, prepare = null, screen = WIDE_SCREEN },
) {
  const page = await browser.newPage({ viewport: screen.viewport });
  if (manifest) {
    await page.route(`**/assets/${path.basename(MANIFEST)}`, (route) =>
      route.fulfill({ json: manifest }),
    );
  }
  if (throttled) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: LAN_LATENCY_MS,
      downloadThroughput: LAN_BYTES_PER_SECOND,
      uploadThroughput: LAN_BYTES_PER_SECOND,
    });
  }
  const consoleProblems = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      consoleProblems.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => consoleProblems.push(`pageerror: ${error.message}`));
  const responses = [];
  page.on('response', (response) => responses.push(response));
  if (prepare) await prepare(page);

  await page.goto(url);
  const firstFrameMs = await page
    .waitForFunction((mark) => performance.getEntriesByName(mark)[0]?.startTime, FIRST_FRAME_MARK, {
      timeout: LOAD_TIMEOUT_MS,
    })
    .then((handle) => handle.jsonValue())
    .catch((error) => {
      if (error.name !== 'TimeoutError') throw error;
      return Number.POSITIVE_INFINITY;
    });
  await page.waitForTimeout(SETTLE_MS);
  // Capturing a WebGL canvas reads its pixels back, which Chromium can report
  // as a READ_PIXELS_WARNING. That comes from this check, not the page, so the
  // console is judged once before the first capture, and what it logs later is
  // judged by lateConsoleFailures without that warning.
  return {
    page,
    screen,
    consoleProblems: [...consoleProblems],
    liveConsoleProblems: consoleProblems,
    responses,
    firstFrameMs,
  };
}

/** What the page logged after openOffice judged its console, the check's own readback warnings aside. */
function lateConsoleFailures(office) {
  return office.liveConsoleProblems
    .slice(office.consoleProblems.length)
    .filter((problem) => !problem.includes(READ_PIXELS_WARNING))
    .map((problem) => `console ${problem}`);
}

async function transfersOf(responses) {
  const transfers = [];
  for (const response of responses) {
    const sizes = await response.request().sizes();
    const headers = await response.allHeaders();
    transfers.push({
      file: new URL(response.url()).pathname,
      status: response.status(),
      bytes: sizes.responseBodySize,
      type: headers['content-type'] ?? '',
      encoding: headers['content-encoding'] ?? '',
    });
  }
  return transfers;
}

function budgetFailures({ consoleProblems, transfers }) {
  const failures = consoleProblems.map((problem) => `console ${problem}`);
  const payload = transfers.reduce((sum, t) => sum + t.bytes, 0);
  if (payload >= MAX_PAYLOAD_BYTES)
    failures.push(`payload ${payload} bytes, budget ${MAX_PAYLOAD_BYTES}`);
  for (const t of transfers) {
    if (t.status !== 200) failures.push(`${t.file}: HTTP ${t.status}`);
    if (/\.(html|js|wasm|pck)$|\/$/.test(t.file) && !t.encoding)
      failures.push(`${t.file}: sent uncompressed`);
  }
  const wasm = transfers.find((t) => t.file.endsWith('.wasm'));
  if (!wasm) failures.push('index.wasm was never fetched');
  else if (!wasm.type.startsWith('application/wasm'))
    failures.push(`index.wasm: Content-Type ${wasm.type}`);
  return failures;
}

function logTransfers(transfers) {
  for (const t of transfers) {
    console.log(
      `[godot:check] ${t.file.padEnd(42)} ${String(t.bytes).padStart(9)} B  ${t.encoding || '-'}  ${t.type}`,
    );
  }
  const payload = transfers.reduce((sum, t) => sum + t.bytes, 0);
  console.log(
    `[godot:check] payload ${(payload / 1e6).toFixed(2)} MB of ${MAX_PAYLOAD_BYTES / 1e6} MB`,
  );
}

function firstFrameFailures(samples) {
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  const each = samples.map((ms) => Math.round(ms)).join(', ');
  console.log(
    `[godot:check] first frame ${Math.round(median)} ms of ${MAX_FIRST_FRAME_MS} ms, the median of ${each} ms`,
  );
  const failures = [];
  if (samples.some((ms) => !Number.isFinite(ms)))
    failures.push(`a load drew no first frame within ${LOAD_TIMEOUT_MS} ms`);
  if (median >= MAX_FIRST_FRAME_MS)
    failures.push(
      `first frame median ${Math.round(median)} ms of ${each} ms, budget ${MAX_FIRST_FRAME_MS} ms`,
    );
  return failures;
}

/** The camera geometry the current client derives for a layout, in Godot frame pixels. */
function viewGeometry(layout) {
  return { grid: gridRect(layout), view: boundsRect(contentBounds(layout)) };
}

function readView(page) {
  return page.evaluate((hook) => window[hook] ?? null, VIEW_HOOK);
}

/** Waits until the published view satisfies `accept`, then two more frames so the canvas shows it. */
async function settledView(page, accept, description) {
  const deadline = Date.now() + VIEW_TIMEOUT_MS;
  let view = await readView(page);
  while (!(view && accept(view))) {
    if (Date.now() > deadline) {
      throw new Error(`${description}: view stayed ${JSON.stringify(view)}`);
    }
    await page.waitForTimeout(50);
    view = await readView(page);
  }
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  return view;
}

/** The view at `zoom` with the map's origin on `offset`, in `frame`, as the page publishes it. */
function viewIn(frame, zoom, { offsetX, offsetY }) {
  return { zoom, offsetX, offsetY, frameWidth: frame.width, frameHeight: frame.height };
}

const sameView = (a, b) =>
  a.zoom === b.zoom &&
  a.offsetX === b.offsetX &&
  a.offsetY === b.offsetY &&
  a.frameWidth === b.frameWidth &&
  a.frameHeight === b.frameHeight;

async function drag(page, screen, dx, dy) {
  const start = { x: screen.viewport.width / 2, y: screen.viewport.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 4 });
  await page.mouse.up({ button: 'middle' });
}

/**
 * Compares the canvas with the reference office holding `characters` at
 * `view`. The page must have drawn the frame its shape gives, with no black
 * bar, and every Godot frame pixel must be one uniform block of page pixels
 * (no filtering, no half-pixel offset) and equal the reference, within
 * CHANNEL_TOLERANCE only where the reference's top layer is translucent.
 */
async function compareFrame(page, screen, reference, view, label, characters = []) {
  assertWholeStretch(screen);
  const { frame, stretch } = screen;
  const shot = PNG.sync.read(await page.locator('canvas').screenshot());
  const failures = [
    ...publishedFrameFailures(label, screen, view),
    ...barFailures(label, screen, shot),
  ];
  if (shot.width !== screen.viewport.width || shot.height !== screen.viewport.height) {
    return failures;
  }
  const expected = reference.render({ ...view, ...frame, background: CLEAR_COLOR }, characters);
  let blurred = 0;
  let mismatched = 0;
  const actual = new PNG(frame);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const corner = (y * stretch * shot.width + x * stretch) * 4;
      for (let dy = 0; dy < stretch; dy++) {
        for (let dx = 0; dx < stretch; dx++) {
          const i = ((y * stretch + dy) * shot.width + x * stretch + dx) * 4;
          if ([0, 1, 2].some((k) => shot.data[i + k] !== shot.data[corner + k])) blurred++;
        }
      }
      const j = (y * frame.width + x) * 4;
      for (let k = 0; k < 4; k++) actual.data[j + k] = k === 3 ? 255 : shot.data[corner + k];
      const tolerance = expected.blended[j / 4] ? CHANNEL_TOLERANCE : 0;
      if (
        [0, 1, 2].some((k) => Math.abs(shot.data[corner + k] - expected.data[j + k]) > tolerance)
      ) {
        mismatched++;
      }
    }
  }
  console.log(
    `[godot:check] ${label}: zoom ${view.zoom}, origin (${view.offsetX}, ${view.offsetY}), ${frame.width} × ${frame.height} frame, ${mismatched} pixels off the current client, ${blurred} blurred`,
  );
  if (mismatched === 0 && blurred === 0) return failures;
  const dir = path.join(FRAMES_DIR, label.replaceAll(/[^\w-]+/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const want = new PNG(frame);
  want.data.set(expected.data);
  fs.writeFileSync(path.join(dir, 'godot.png'), PNG.sync.write(actual));
  fs.writeFileSync(path.join(dir, 'current-client.png'), PNG.sync.write(want));
  return [
    ...failures,
    `${label}: ${mismatched} pixels differ from the current client and ${blurred} screen pixels are blurred (frames in ${dir})`,
  ];
}

/**
 * The view one wheel notch from `view` to `zoom` gives with the cursor on
 * `anchor` (browser px): the office point under the cursor stays put, then
 * the current client's clampPan and mapOffset place the map.
 */
function zoomedView(layout, screen, view, anchor, zoom) {
  const { frame, stretch } = screen;
  const { grid, view: rect } = viewGeometry(layout);
  const cursor = { x: anchor.x / stretch, y: anchor.y / stretch };
  const point = {
    x: (cursor.x - view.offsetX) / view.zoom,
    y: (cursor.y - view.offsetY) / view.zoom,
  };
  const base = mapOffset(frame.width, frame.height, grid, zoom, 0, 0);
  const pan = clampPan(
    { x: cursor.x - point.x * zoom - base.offsetX, y: cursor.y - point.y * zoom - base.offsetY },
    grid,
    rect,
    zoom,
    frame.width,
    frame.height,
  );
  return viewIn(frame, zoom, mapOffset(frame.width, frame.height, grid, zoom, pan.x, pan.y));
}

/** The view the current client's clampPan gives a drag far past the office edge in `direction`. */
function edgeView(layout, frame, zoom, direction) {
  const { grid, view } = viewGeometry(layout);
  const far = {
    x: direction.x * Number.MAX_SAFE_INTEGER,
    y: direction.y * Number.MAX_SAFE_INTEGER,
  };
  const pan = clampPan(far, grid, view, zoom, frame.width, frame.height);
  return viewIn(frame, zoom, mapOffset(frame.width, frame.height, grid, zoom, pan.x, pan.y));
}

/**
 * The view the current client's clampPan gives `view` dragged by (dx, dy)
 * browser px. `view`'s pan must be whole, as it is at an office edge.
 */
function draggedView(layout, screen, view, dx, dy) {
  const { frame, stretch } = screen;
  const { grid, view: rect } = viewGeometry(layout);
  const base = mapOffset(frame.width, frame.height, grid, view.zoom, 0, 0);
  const pan = clampPan(
    {
      x: view.offsetX - base.offsetX + dx / stretch,
      y: view.offsetY - base.offsetY + dy / stretch,
    },
    grid,
    rect,
    view.zoom,
    frame.width,
    frame.height,
  );
  return viewIn(
    frame,
    view.zoom,
    mapOffset(frame.width, frame.height, grid, view.zoom, pan.x, pan.y),
  );
}

/** Drags the office as far as it goes in each diagonal and compares every edge view, with `characters` in the office. */
async function checkEdges(page, screen, reference, layout, zoom, label, characters = []) {
  const failures = [];
  for (const direction of [
    { x: 1, y: 1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 },
    { x: 1, y: -1 },
  ]) {
    const expected = edgeView(layout, screen.frame, zoom, direction);
    const name = `${label} dragged to (${direction.x}, ${direction.y})`;
    await drag(page, screen, direction.x * FAR_DRAG_PX, direction.y * FAR_DRAG_PX);
    try {
      const view = await settledView(
        page,
        (v) => sameView(v, expected),
        `${name}, expected ${JSON.stringify(expected)}`,
      );
      failures.push(...(await compareFrame(page, screen, reference, view, name, characters)));
    } catch (error) {
      failures.push(error.message);
    }
  }
  return failures;
}

/** The fitted view the current client would centre in `frame`: the largest whole zoom that fits, from GODOT_ZOOM_MIN to GODOT_ZOOM_MAX. */
function fittedView(layout, frame) {
  const { grid, view } = viewGeometry(layout);
  const zoom = Math.min(GODOT_ZOOM_MAX, Math.floor(fitZoom(view, frame.width, frame.height)));
  const pan = centeredPan(grid, view, zoom, frame.width, frame.height);
  return viewIn(frame, zoom, mapOffset(frame.width, frame.height, grid, zoom, pan.x, pan.y));
}

async function checkFit(page, screen, reference, layout, label) {
  const expected = fittedView(layout, screen.frame);
  try {
    const view = await settledView(
      page,
      (v) => sameView(v, expected),
      `${label} fit, expected ${JSON.stringify(expected)}`,
    );
    return compareFrame(page, screen, reference, view, `${label} fitted`);
  } catch (error) {
    return [error.message];
  }
}

/**
 * Wheels in one notch at a time to the deepest zoom and back out, comparing
 * every step. The cursor sits off the frame centre, where zooming around it
 * and zooming around the centre give different views. Every label starts
 * with `prefix`.
 */
async function checkZoomSteps(page, screen, reference, layout, prefix = '') {
  const failures = [];
  const anchor = { x: screen.viewport.width / 4, y: screen.viewport.height / 4 };
  let view = await readView(page);
  if (view === null) return [`${prefix}wheel: Godot never published its view`];
  for (const direction of [-1, 1]) {
    for (;;) {
      const before = view;
      await page.mouse.move(anchor.x, anchor.y);
      await page.mouse.wheel(0, direction * 100);
      try {
        view = await settledView(page, (v) => v.zoom !== before.zoom, 'wheel');
      } catch (error) {
        if (!error.message.startsWith('wheel:')) throw error;
        view = before;
        break;
      }
      const label = `${prefix}wheel ${direction < 0 ? 'in' : 'out'} to zoom ${view.zoom}`;
      const zoomed = zoomedView(layout, screen, before, anchor, before.zoom - direction);
      if (!sameView(view, zoomed)) {
        failures.push(
          `${label}: one notch from ${JSON.stringify(before)} gave ${JSON.stringify(view)}, expected ${JSON.stringify(zoomed)}`,
        );
      }
      failures.push(...(await compareFrame(page, screen, reference, view, label)));
      if (direction < 0 && view.zoom > before.zoom) {
        failures.push(
          ...(await checkEdges(
            page,
            screen,
            reference,
            layout,
            view.zoom,
            `${prefix}zoom ${view.zoom}`,
          )),
        );
        const cornered = await readView(page);
        const expected = draggedView(layout, screen, cornered, ODD_DRAG_PX, ODD_DRAG_PX);
        const name = `${prefix}zoom ${view.zoom} after a ${ODD_DRAG_PX} px drag`;
        await drag(page, screen, ODD_DRAG_PX, ODD_DRAG_PX);
        try {
          const dragged = await settledView(
            page,
            (v) => sameView(v, expected),
            `${name}, expected ${JSON.stringify(expected)}`,
          );
          failures.push(...(await compareFrame(page, screen, reference, dragged, name)));
          view = dragged;
        } catch (error) {
          failures.push(error.message);
          view = await readView(page);
        }
      }
    }
    const limit = direction < 0 ? GODOT_ZOOM_MAX : GODOT_ZOOM_MIN;
    if (view.zoom !== limit) {
      failures.push(
        `${prefix}wheeling ${direction < 0 ? 'in' : 'out'} stopped at zoom ${view.zoom}, not ${limit}`,
      );
    }
  }
  failures.push(...(await checkWheelBurst(page, screen, layout, anchor, prefix)));
  return failures;
}

/**
 * Sends a trackpad swipe's burst of small wheel events, which must zoom one
 * step, not one per event. A burst that may have reached Godot with a whole
 * gesture gap between two events (a pause of the browser, of the check or a
 * long frame) is no burst: the view is wheeled back out and the burst sent
 * again.
 */
async function checkWheelBurst(page, screen, layout, anchor, prefix) {
  for (let attempt = 1; ; attempt++) {
    await page.waitForTimeout(GODOT_WHEEL_GESTURE_GAP_MS);
    const before = await readView(page);
    await page.mouse.move(anchor.x, anchor.y);
    const burst = await sendWheelBurst(page);
    const expected = zoomedView(layout, screen, before, anchor, before.zoom + 1);
    try {
      await settledView(page, (v) => v.zoom !== before.zoom, `${prefix}wheel burst`);
    } catch (error) {
      return [error.message];
    }
    await page.waitForTimeout(GODOT_WHEEL_GESTURE_GAP_MS * 2);
    const view = await readView(page);
    if (sameView(view, expected)) return [];
    const godotGapMs = burst.wheelGapMs + burst.frameMs;
    if (godotGapMs < GODOT_WHEEL_GESTURE_GAP_MS || attempt === WHEEL_BURST_ATTEMPTS) {
      return [
        `${prefix}wheel burst: ${WHEEL_BURST_EVENTS} events at most ${burst.wheelGapMs} ms apart, frames at most ${burst.frameMs} ms, from ${JSON.stringify(before)} gave ${JSON.stringify(view)}, expected one step to ${JSON.stringify(expected)}`,
      ];
    }
    console.log(
      `[godot:check] ${prefix}wheel burst held up: ${burst.wheelGapMs} ms between two events and frames of up to ${burst.frameMs} ms, sent again`,
    );
    await wheelOutTo(page, before.zoom);
  }
}

/**
 * Sends WHEEL_BURST_EVENTS small wheel events one after another: the widest
 * gap between two as the page got them, and the longest frame meanwhile.
 * Godot stamps an event on the frame that handles it, up to a frame after the
 * page got it, so it may see two events that much further apart.
 */
async function sendWheelBurst(page) {
  await page.evaluate((key) => {
    const probe = { wheels: [], frames: [], recording: true };
    const onWheel = (event) => probe.wheels.push(event.timeStamp);
    const onFrame = (time) => {
      probe.frames.push(time);
      if (probe.recording) requestAnimationFrame(onFrame);
    };
    probe.stop = () => {
      probe.recording = false;
      removeEventListener('wheel', onWheel, true);
    };
    addEventListener('wheel', onWheel, true);
    requestAnimationFrame(onFrame);
    globalThis[key] = probe;
  }, WHEEL_BURST_PROBE);
  for (let i = 0; i < WHEEL_BURST_EVENTS; i++) {
    await page.mouse.wheel(0, -WHEEL_BURST_DELTA_PX);
  }
  return page.evaluate(
    (key) =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          const probe = globalThis[key];
          probe.stop();
          delete globalThis[key];
          const widest = (times) =>
            times.slice(1).reduce((most, time, i) => Math.max(most, time - times[i]), 0);
          resolve({
            wheelGapMs: Math.round(widest(probe.wheels)),
            frameMs: Math.round(widest(probe.frames)),
          });
        });
      }),
    WHEEL_BURST_PROBE,
  );
}

/** Wheels out one notch at a time, each a gesture of its own, until the view is at `zoom`. */
async function wheelOutTo(page, zoom) {
  let view = await readView(page);
  while (view.zoom > zoom) {
    const before = view;
    await page.waitForTimeout(GODOT_WHEEL_GESTURE_GAP_MS);
    await page.mouse.wheel(0, 100);
    view = await settledView(page, (v) => v.zoom !== before.zoom, 'wheeling back out');
  }
}

/** One cold load on the budget's LAN in a browser of its own: its first frame and its budget failures. */
async function coldLoad(url) {
  const browser = await chromium.launch({ args: CHROMIUM_ARGS });
  try {
    const load = await openOffice(browser, url, { throttled: true });
    const transfers = await transfersOf(load.responses);
    return { firstFrameMs: load.firstFrameMs, failures: budgetFailures({ ...load, transfers }) };
  } finally {
    await browser.close();
  }
}

async function checkDefaultLayout(browser) {
  return withServer(null, async (url) => {
    const samples = [];
    for (let sample = 1; sample < FIRST_FRAME_SAMPLES; sample += 1)
      samples.push(await coldLoad(url));
    const office = await openOffice(browser, url, { throttled: true });
    const transfers = await transfersOf(office.responses);
    samples.push({
      firstFrameMs: office.firstFrameMs,
      failures: budgetFailures({ ...office, transfers }),
    });
    logTransfers(transfers);
    const reference = await loadReferenceOffice(DIST_ROOT, null);
    const layout = JSON.parse(fs.readFileSync(defaultLayoutFile(), 'utf8'));
    const failures = [
      ...new Set(samples.flatMap((sample) => sample.failures)),
      ...firstFrameFailures(samples.map((sample) => sample.firstFrameMs)),
      ...(await checkFit(office.page, WIDE_SCREEN, reference, layout, 'default layout')),
      ...(await checkZoomSteps(office.page, WIDE_SCREEN, reference, layout)),
      ...lateConsoleFailures(office),
    ];
    await office.page.close();
    return [...failures, ...(await checkDefaultCast(browser, url, reference, layout))];
  });
}

/**
 * The default layout in pages of other shapes, each frame against the
 * current client's in the frame aspect `expand` gives the page: at 16:10 and
 * 4:3 the fit, every zoom step, the edges and the wheel burst, then a 16:9
 * page resized.
 */
async function checkOtherScreens(browser) {
  return withServer(null, async (url) => {
    const reference = await loadReferenceOffice(DIST_ROOT, null);
    const layout = JSON.parse(fs.readFileSync(defaultLayoutFile(), 'utf8'));
    const failures = [];
    for (const screen of OTHER_SCREENS) {
      const prefix = `${describeScreen(screen)}: `;
      const office = await openOffice(browser, url, { throttled: false, screen });
      failures.push(...office.consoleProblems.map((problem) => `${prefix}console ${problem}`));
      failures.push(
        ...(await checkFit(office.page, screen, reference, layout, `${prefix}default layout`)),
      );
      failures.push(...(await checkZoomSteps(office.page, screen, reference, layout, prefix)));
      failures.push(...lateConsoleFailures(office));
      await office.page.close();
    }
    return [...failures, ...(await checkResized(browser, url, reference, layout))];
  });
}

/**
 * A 16:9 page resized to 16:10 must fit the office again in the frame its
 * new shape gives, drawn as the current client draws it there, and resized
 * on to a page no whole multiple of its frame, fit it again and fill the
 * page with no black bar.
 */
async function checkResized(browser, url, reference, layout) {
  const office = await openOffice(browser, url, { throttled: false });
  const failures = office.consoleProblems.map((problem) => `resized: console ${problem}`);
  for (const screen of [OTHER_SCREENS[0], UNEVEN_SCREEN]) {
    const label = `resized to a ${describeScreen(screen)}`;
    await resizePage(office.page, screen);
    const expected = fittedView(layout, screen.frame);
    try {
      const view = await settledView(
        office.page,
        (v) => sameView(v, expected),
        `${label}, expected ${JSON.stringify(expected)}`,
      );
      if (Number.isInteger(screen.stretch)) {
        failures.push(...(await compareFrame(office.page, screen, reference, view, label)));
      } else {
        const shot = PNG.sync.read(await office.page.locator('canvas').screenshot());
        failures.push(...barFailures(label, screen, shot));
      }
    } catch (error) {
      failures.push(error.message);
    }
  }
  failures.push(...lateConsoleFailures(office));
  await office.page.close();
  return failures;
}

/** Compares the canvas with `reference` holding the characters given, once the view is the fitted one. */
function compareAtFittedView(page, screen, reference, layout) {
  const fitted = fittedView(layout, screen.frame);
  return async (label, characters) => {
    const view = await readView(page);
    if (!view || !sameView(view, fitted)) {
      return [`${label}: the view is ${JSON.stringify(view)}, not ${JSON.stringify(fitted)}`];
    }
    return compareFrame(page, screen, reference, view, label, characters);
  };
}

/** Characters in the default layout, on a second page left at the fitted view, where the whole office shows. */
async function checkDefaultCast(browser, url, reference, layout) {
  const office = await openOffice(browser, url, { throttled: false });
  const check = {
    page: office.page,
    manifest: JSON.parse(fs.readFileSync(MANIFEST, 'utf8')),
    layout: reference.layout,
    compare: compareAtFittedView(office.page, WIDE_SCREEN, reference, layout),
  };
  const failures = office.consoleProblems.map((problem) => `console ${problem}`);
  failures.push(...(await checkSeats(check, 'default layout')));
  failures.push(...(await checkAnimations(check)));
  failures.push(...(await checkWalk(check)));
  failures.push(...lateConsoleFailures(office));
  await office.page.close();
  return failures;
}

/**
 * Live agents in the default layout, at the fitted view, the page's /ws run
 * through the check's proxy. Two desks are in an area one agent's folder is
 * mapped to, and the first agent has a saved seat.
 */
async function checkLive(browser) {
  // The seat rules the plan is drawn from read the furniture catalog the reference loads.
  await loadReferenceOffice(DIST_ROOT, null);
  const plan = planLiveOffice(JSON.parse(fs.readFileSync(defaultLayoutFile(), 'utf8')));
  return withServer(
    plan.layout,
    async (url, home) => {
      const proxy = new TransportProxy();
      const office = await openOffice(browser, url, {
        throttled: false,
        prepare: (page) => proxy.attach(page),
      });
      const reference = await loadReferenceOffice(DIST_ROOT, plan.layout);
      const check = {
        page: office.page,
        proxy,
        sessions: new OmpSessions(home),
        manifest: JSON.parse(fs.readFileSync(MANIFEST, 'utf8')),
        plan,
        serverUrl: url,
        compare: compareAtFittedView(office.page, WIDE_SCREEN, reference, plan.layout),
        compareView: async (label, characters) => {
          const view = await readView(office.page);
          if (!view) return [`${label}: Godot never published its view`];
          return compareFrame(office.page, WIDE_SCREEN, reference, view, label, characters);
        },
        render: (view, characters) =>
          reference.render({ ...view, ...WIDE_SCREEN.frame, background: CLEAR_COLOR }, characters),
        readView: () => readView(office.page),
        viewport: { ...WIDE_SCREEN.viewport, stretch: WIDE_SCREEN.stretch },
      };
      const failures = office.consoleProblems.map((problem) => `console ${problem}`);
      failures.push(...(await checkLiveState(check)));
      failures.push(...lateConsoleFailures(office));
      await office.page.close();
      return failures;
    },
    (home) => prepareLiveHome(home, plan),
  );
}

/**
 * Every furniture frame, then a sitter on every seat. The page reads a
 * manifest giving each sittable item its own seat height, which the static
 * office does not use.
 */
async function checkEveryFurniture(browser) {
  const builtManifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const manifest = withDistinctSeatHeights(builtManifest);
  const layout = everyFurnitureLayout(builtManifest);
  return withServer(layout, async (url) => {
    const office = await openOffice(browser, url, { throttled: false, manifest });
    const reference = await loadReferenceOffice(DIST_ROOT, layout);
    const failures = office.consoleProblems.map((problem) => `console ${problem}`);
    if (reference.unknownFurniture.length > 0) {
      failures.push(`the current client's catalog lacks ${reference.unknownFurniture.join(', ')}`);
    }
    failures.push(
      ...(await checkFit(office.page, WIDE_SCREEN, reference, layout, 'every furniture')),
    );
    failures.push(
      ...(await checkEdges(office.page, WIDE_SCREEN, reference, layout, 1, 'every furniture')),
    );
    const check = {
      page: office.page,
      manifest,
      layout: reference.layout,
      compare: (label, characters) =>
        checkEdges(office.page, WIDE_SCREEN, reference, layout, 1, label, characters),
    };
    failures.push(...(await checkSeats(check, 'every furniture')));
    failures.push(...lateConsoleFailures(office));
    await office.page.close();
    return failures;
  });
}

function defaultLayoutFile() {
  const assets = path.join(DIST_ROOT, 'assets');
  const newest = fs
    .readdirSync(assets)
    .map((file) => /^default-layout-(\d+)\.json$/.exec(file))
    .filter(Boolean)
    .sort((a, b) => Number(b[1]) - Number(a[1]))[0];
  return path.join(assets, newest[0]);
}

if (!fs.existsSync(CLI) || !fs.existsSync(path.join(EXPORT_DIR, 'index.html'))) {
  console.error('[godot:check] run `npm run build` and `npm run godot:export` first');
  process.exit(1);
}

fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
const browser = await chromium.launch({ args: CHROMIUM_ARGS });
let failures;
try {
  failures = [
    ...(await checkDefaultLayout(browser)),
    ...(await checkEveryFurniture(browser)),
    ...(await checkLive(browser)),
    ...(await checkOtherScreens(browser)),
  ];
} finally {
  await browser.close();
}
if (failures.length > 0) {
  for (const failure of failures) console.error(`[godot:check] FAIL ${failure}`);
  process.exit(1);
}
console.log('[godot:check] OK');
