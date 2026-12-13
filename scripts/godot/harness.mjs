/**
 * What every part of `npm run godot:check` runs on: the real server started
 * with a throwaway HOME, a Chromium page opening the Godot export on the
 * budget's LAN, the page's console, transfers and budget, and the camera
 * views the current client's projection gives a layout, which the 2D and
 * the 3D office both take.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

import {
  boundsRect,
  centeredPan,
  clampPan,
  contentBounds,
  fitZoom,
  gridRect,
  mapOffset,
} from '../../webview-ui/src/office/projection.js';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
export const DIST_ROOT = path.join(REPO_ROOT, 'dist');
export const CLI = path.join(DIST_ROOT, 'cli.js');
export const EXPORT_DIR = path.join(DIST_ROOT, 'godot');
export const MANIFEST = path.join(DIST_ROOT, 'assets', 'office-manifest.json');
/** The 3D office, which the export opens by default, and the 2D one, kept as the rollback. */
export const ROUTE_3D = '/godot/';
export const ROUTE_2D = '/godot/?scene=2d';
const FIRST_FRAME_MARK = 'terrarium:first-frame';
/** The Godot office's VIEW_HOOK: the zoom and the pixel the office's iso origin sits on. */
const VIEW_HOOK = '__terrariumGodot';
const MAX_PAYLOAD_BYTES = 25 * 1000 * 1000;
const MAX_FIRST_FRAME_MS = 4000;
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
export const CHROMIUM_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
/** The Godot project's fixed frame and its clear colour. */
export const GODOT_FRAME = { width: 640, height: 360 };
export const CLEAR_COLOR = [20, 22, 28, 255];
/** The Godot camera's ZOOM_MIN and ZOOM_MAX. */
export const GODOT_ZOOM_MIN = 1;
export const GODOT_ZOOM_MAX = 4;
/** The Godot camera's WHEEL_GESTURE_GAP_MS. */
const GODOT_WHEEL_GESTURE_GAP_MS = 150;
/** A trackpad swipe: many small wheel events in quick succession. */
const WHEEL_BURST_EVENTS = 10;
const WHEEL_BURST_DELTA_PX = 10;
/** Twice the Godot frame, so integer scaling fills it with no letterbox. */
export const STRETCH = 2;
export const BROWSER_VIEWPORT = {
  width: GODOT_FRAME.width * STRETCH,
  height: GODOT_FRAME.height * STRETCH,
};
/** A drag past any office edge, in browser px, and one of an odd number of half Godot pixels. */
export const FAR_DRAG_PX = 4000;
export const ODD_DRAG_PX = 7;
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
 * is `layout` (none when null), its HOME set up by `prepareHome` first, `url`
 * opening the export at `route`.
 */
export async function withServer(layout, route, scenario, prepareHome = () => {}) {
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
    return await scenario(`http://127.0.0.1:${port}${route}`, home);
  } finally {
    server?.kill();
    fs.rmSync(home, { recursive: true, force: true });
  }
}

/**
 * Opens the office, on the budget's LAN when `throttled`, serving `manifest`
 * for the built office manifest when given, with `prepare` run on the page
 * before it loads.
 */
export async function openOffice(browser, url, { throttled, manifest = null, prepare = null }) {
  const page = await browser.newPage({ viewport: BROWSER_VIEWPORT });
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
    consoleProblems: [...consoleProblems],
    liveConsoleProblems: consoleProblems,
    responses,
    firstFrameMs,
  };
}

/** What the page logged after openOffice judged its console, the check's own readback warnings aside. */
export function lateConsoleFailures(office) {
  return office.liveConsoleProblems
    .slice(office.consoleProblems.length)
    .filter((problem) => !problem.includes(READ_PIXELS_WARNING))
    .map((problem) => `console ${problem}`);
}

export async function transfersOf(responses) {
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

export function budgetFailures({ consoleProblems, firstFrameMs, transfers }) {
  const failures = consoleProblems.map((problem) => `console ${problem}`);
  if (firstFrameMs >= MAX_FIRST_FRAME_MS) {
    failures.push(`first frame at ${Math.round(firstFrameMs)} ms, budget ${MAX_FIRST_FRAME_MS} ms`);
  }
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

  for (const t of transfers) {
    console.log(
      `[godot:check] ${t.file.padEnd(42)} ${String(t.bytes).padStart(9)} B  ${t.encoding || '-'}  ${t.type}`,
    );
  }
  console.log(
    `[godot:check] payload ${(payload / 1e6).toFixed(2)} MB of ${MAX_PAYLOAD_BYTES / 1e6} MB`,
  );
  console.log(
    `[godot:check] first frame ${Math.round(firstFrameMs)} ms of ${MAX_FIRST_FRAME_MS} ms`,
  );
  return failures;
}

/** The camera geometry the current client derives for a layout, in Godot frame pixels. */
function viewGeometry(layout) {
  return { grid: gridRect(layout), view: boundsRect(contentBounds(layout)) };
}

export function readView(page) {
  return page.evaluate((hook) => window[hook] ?? null, VIEW_HOOK);
}

/** Waits until the published view satisfies `accept`, then two more frames so the canvas shows it. */
export async function settledView(page, accept, description) {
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

export const sameView = (a, b) =>
  a.zoom === b.zoom && a.offsetX === b.offsetX && a.offsetY === b.offsetY;

export async function drag(page, dx, dy) {
  const start = { x: BROWSER_VIEWPORT.width / 2, y: BROWSER_VIEWPORT.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 4 });
  await page.mouse.up({ button: 'middle' });
}

/**
 * The view one wheel notch from `view` to `zoom` gives with the cursor on
 * `anchor` (browser px): the office point under the cursor stays put, then
 * the current client's clampPan and mapOffset place the map.
 */
export function zoomedView(layout, view, anchor, zoom) {
  const { grid, view: rect } = viewGeometry(layout);
  const cursor = { x: anchor.x / STRETCH, y: anchor.y / STRETCH };
  const point = {
    x: (cursor.x - view.offsetX) / view.zoom,
    y: (cursor.y - view.offsetY) / view.zoom,
  };
  const base = mapOffset(GODOT_FRAME.width, GODOT_FRAME.height, grid, zoom, 0, 0);
  const pan = clampPan(
    { x: cursor.x - point.x * zoom - base.offsetX, y: cursor.y - point.y * zoom - base.offsetY },
    grid,
    rect,
    zoom,
    GODOT_FRAME.width,
    GODOT_FRAME.height,
  );
  const { offsetX, offsetY } = mapOffset(
    GODOT_FRAME.width,
    GODOT_FRAME.height,
    grid,
    zoom,
    pan.x,
    pan.y,
  );
  return { zoom, offsetX, offsetY };
}

/** The view the current client's clampPan gives a drag far past the office edge in `direction`. */
export function edgeView(layout, zoom, direction) {
  const { grid, view } = viewGeometry(layout);
  const far = {
    x: direction.x * Number.MAX_SAFE_INTEGER,
    y: direction.y * Number.MAX_SAFE_INTEGER,
  };
  const pan = clampPan(far, grid, view, zoom, GODOT_FRAME.width, GODOT_FRAME.height);
  const { offsetX, offsetY } = mapOffset(
    GODOT_FRAME.width,
    GODOT_FRAME.height,
    grid,
    zoom,
    pan.x,
    pan.y,
  );
  return { zoom, offsetX, offsetY };
}

/**
 * The view the current client's clampPan gives `view` dragged by (dx, dy)
 * browser px. `view`'s pan must be whole, as it is at an office edge.
 */
export function draggedView(layout, view, dx, dy) {
  const { grid, view: rect } = viewGeometry(layout);
  const base = mapOffset(GODOT_FRAME.width, GODOT_FRAME.height, grid, view.zoom, 0, 0);
  const pan = clampPan(
    {
      x: view.offsetX - base.offsetX + dx / STRETCH,
      y: view.offsetY - base.offsetY + dy / STRETCH,
    },
    grid,
    rect,
    view.zoom,
    GODOT_FRAME.width,
    GODOT_FRAME.height,
  );
  const { offsetX, offsetY } = mapOffset(
    GODOT_FRAME.width,
    GODOT_FRAME.height,
    grid,
    view.zoom,
    pan.x,
    pan.y,
  );
  return { zoom: view.zoom, offsetX, offsetY };
}

/** The fitted view the current client would centre: the largest whole zoom that fits, from GODOT_ZOOM_MIN to GODOT_ZOOM_MAX. */
export function fittedView(layout) {
  const { grid, view } = viewGeometry(layout);
  const zoom = Math.min(
    GODOT_ZOOM_MAX,
    Math.floor(fitZoom(view, GODOT_FRAME.width, GODOT_FRAME.height)),
  );
  const pan = centeredPan(grid, view, zoom, GODOT_FRAME.width, GODOT_FRAME.height);
  const { offsetX, offsetY } = mapOffset(
    GODOT_FRAME.width,
    GODOT_FRAME.height,
    grid,
    zoom,
    pan.x,
    pan.y,
  );
  return { zoom, offsetX, offsetY };
}

/**
 * Sends a trackpad swipe's burst of small wheel events, which must zoom one
 * step, not one per event.
 */
export async function checkWheelBurst(page, layout, anchor) {
  await page.waitForTimeout(GODOT_WHEEL_GESTURE_GAP_MS);
  const before = await readView(page);
  await page.mouse.move(anchor.x, anchor.y);
  for (let i = 0; i < WHEEL_BURST_EVENTS; i++) await page.mouse.wheel(0, -WHEEL_BURST_DELTA_PX);
  const expected = zoomedView(layout, before, anchor, before.zoom + 1);
  try {
    await settledView(page, (v) => v.zoom !== before.zoom, 'wheel burst');
  } catch (error) {
    return [error.message];
  }
  await page.waitForTimeout(GODOT_WHEEL_GESTURE_GAP_MS * 2);
  const view = await readView(page);
  if (!sameView(view, expected)) {
    return [
      `wheel burst: ${WHEEL_BURST_EVENTS} events from ${JSON.stringify(before)} gave ${JSON.stringify(view)}, expected one step to ${JSON.stringify(expected)}`,
    ];
  }
  return [];
}

export function defaultLayoutFile() {
  const assets = path.join(DIST_ROOT, 'assets');
  const newest = fs
    .readdirSync(assets)
    .map((file) => /^default-layout-(\d+)\.json$/.exec(file))
    .filter(Boolean)
    .sort((a, b) => Number(b[1]) - Number(a[1]))[0];
  return path.join(assets, newest[0]);
}
