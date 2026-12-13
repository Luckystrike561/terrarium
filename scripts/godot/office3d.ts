#!/usr/bin/env -S npx tsx
/**
 * `npm run godot:office3d`: the 3D scenes' proof, checks and screenshots,
 * from the built web export, in Chromium, as godot:check runs the 2D one.
 *
 * Proof: the export's grid proof scene renders a 3 × 3 checker through the 3D
 * office's camera at zoom 1 and 3, at the 30° elevation it uses and at
 * 26.565° for contrast. Every Godot frame pixel must be a uniform 2 × 2 block
 * on screen, and at 30° every pixel's tile must be the one the office's 32 × 16
 * projection puts there. Writes the panels to docs/architecture/img/.
 *
 * Showroom: every furniture item of the office manifest must be drawn, and
 * nothing else. Scale: the desk, chair, monitor and worker the scale check
 * measures must come out at the sizes the office is built to.
 *
 * Office: the real server launches the export into the 3D office
 * (TERRARIUM_GODOT_SCENE=office3d) on the LAN godot:check states its budget
 * for. Every item of the default layout must be drawn at its cell and
 * rotation and a worker seated on every seat the current client finds, the
 * first frame must come within the budget, and the whole office is saved as
 * docs/architecture/img/office3d-m2.png. The walking worker must then walk and
 * idle in all eight facings without its facing ever turning faster than it
 * turns. Any console error or warning fails the run.
 *
 * Needs `npm run build` and `npm run godot:export` first.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { type Browser, chromium, type Page, type Response } from '@playwright/test';
import { PNG } from 'pngjs';

import {
  type Frame,
  mismatchedPixels,
  panelGrid,
  type ProofColors,
  proofPanel,
  type ProofView,
} from './gridProof.js';
import {
  loadExpectations,
  type OfficeExpectations,
  officeFailures,
  type OfficeSceneReport,
  scaleFailures,
  showroomFailures,
} from './office3dScene.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST_ROOT = path.join(REPO_ROOT, 'dist');
const CLI = path.join(DIST_ROOT, 'cli.js');
const IMAGE_DIR = path.join(REPO_ROOT, 'docs', 'architecture', 'img');
const PROOF_IMAGE = path.join(IMAGE_DIR, 'office3d-grid-proof.png');
const OFFICE_IMAGE = path.join(IMAGE_DIR, 'office3d-m2.png');
const SHOWROOM_IMAGE = path.join(IMAGE_DIR, 'office3d-m2-furniture.png');
const SCALE_IMAGE = path.join(IMAGE_DIR, 'office3d-m2-scale.png');
const ROUTE = '/godot/';
const PROOF_HOOK = '__terrariumGridProof';
const OFFICE_HOOK = '__terrariumOffice3d';
const SCENE_HOOK = '__terrariumOffice3dScene';
const SHOWROOM_HOOK = '__terrariumFurniture3d';
const SCALE_HOOK = '__terrariumScale3d';
const READY_MARK = 'terrarium:office3d-ready';
/** The elevation the camera uses, and the diamond's edge slope it is often mistaken for. */
const ELEVATIONS_DEG = [30, 26.565];
const ZOOMS = [1, 3];
/** The Godot project's fixed frame, shown at twice its size so integer scaling fills the canvas. */
const GODOT_FRAME = { width: 640, height: 360 };
const STRETCH = 2;
const BROWSER_VIEWPORT = {
  width: GODOT_FRAME.width * STRETCH,
  height: GODOT_FRAME.height * STRETCH,
};
const CHROMIUM_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
/** The proof scene's clear colour and checker colours. */
const PROOF_COLORS: ProofColors = {
  background: [20, 22, 28],
  light: [0xf2, 0xf2, 0xf2],
  dark: [0x30, 0x50, 0xc8],
};
const SERVER_START_TIMEOUT_MS = 15_000;
const HOOK_TIMEOUT_MS = 30_000;
/** How long the worker walks before the screenshot, so it is mid-route. */
const SCREENSHOT_DELAY_MS = 2600;
/** Eight one-tile legs and eight one-second pauses, with room to spare. */
const OCTAGON_TIMEOUT_MS = 60_000;
const FACINGS = 8;
/** The worker's TURN_DEG_PER_SEC, and rounding on top: a faster turn between two frames is a facing that popped. */
const MAX_TURN_DEG_PER_SEC = 540 + 1;
/** The driver warning a canvas capture can trigger: this script's own readback, not the page. */
const READ_PIXELS_WARNING = 'GPU stall due to ReadPixels';
/** godot:check's LAN and budget, and what the 2D scene measures against them. */
const LAN_BYTES_PER_SECOND = (100 * 1000 * 1000) / 8;
const LAN_LATENCY_MS = 2;
const MAX_PAYLOAD_BYTES = 25 * 1000 * 1000;
const MAX_FIRST_FRAME_MS = 4000;
const PIXEL_SCENE_PAYLOAD_BYTES = 7.35 * 1000 * 1000;

interface ProofResult {
  elevationDeg: number;
  zoom: number;
  pixels: number;
  mismatchedPixels: number;
  blurredPixels: number;
}

/** The page globals the script reaches, typed here because scripts compile without the DOM library. */
interface PageGlobals {
  [hook: string]: unknown;
  requestAnimationFrame(callback: (time: number) => void): number;
}

interface OpenedPage {
  page: Page;
  consoleProblems: string[];
  responses: Response[];
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });
}

async function startServer(port: number, home: string): Promise<ChildProcess> {
  const child = spawn(process.execPath, [CLI, '--port', String(port), '--provider', 'omp'], {
    env: { ...process.env, HOME: home, USERPROFILE: home, TERRARIUM_GODOT_SCENE: 'office3d' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout?.on('data', (chunk) => (output += chunk));
  child.stderr?.on('data', (chunk) => (output += chunk));
  const deadline = Date.now() + SERVER_START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early:\n${output}`);
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return child;
    } catch {
      // not listening yet
    }
    await delay(200);
  }
  child.kill();
  throw new Error(
    `server did not answer /api/health within ${SERVER_START_TIMEOUT_MS} ms:\n${output}`,
  );
}

/**
 * Opens the export, its launch arguments replaced by `launchArguments` when
 * given, on godot:check's LAN when `throttled`.
 */
async function openExport(
  browser: Browser,
  url: string,
  {
    launchArguments = null,
    throttled = false,
  }: { launchArguments?: string[] | null; throttled?: boolean },
): Promise<OpenedPage> {
  const page = await browser.newPage({ viewport: BROWSER_VIEWPORT });
  const consoleProblems: string[] = [];
  page.on('console', (message) => {
    if (
      ['error', 'warning'].includes(message.type()) &&
      !message.text().includes(READ_PIXELS_WARNING)
    ) {
      consoleProblems.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => consoleProblems.push(`pageerror: ${error.message}`));
  const responses: Response[] = [];
  page.on('response', (response) => responses.push(response));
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
  if (launchArguments) {
    await page.route(url, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /"args":\[[^\]]*\]/,
        `"args":${JSON.stringify(launchArguments)}`,
      );
      await route.fulfill({ response, body });
    });
  }
  await page.goto(url);
  return { page, consoleProblems, responses };
}

function waitForHook<T>(page: Page, hook: string): Promise<T> {
  return page
    .waitForFunction((name) => (globalThis as unknown as PageGlobals)[name], hook, {
      timeout: HOOK_TIMEOUT_MS,
    })
    .then((handle) => handle.jsonValue() as Promise<T>);
}

/**
 * The canvas as captured and as Godot frame pixels, and how many frame pixels
 * were not one uniform block on screen.
 */
async function captureFrame(
  page: Page,
): Promise<{ png: Buffer; frame: Frame; blurredPixels: number }> {
  await page.evaluate(() => {
    const globals = globalThis as unknown as PageGlobals;
    return new Promise((resolve) =>
      globals.requestAnimationFrame(() => globals.requestAnimationFrame(resolve)),
    );
  });
  const png = await page.locator('canvas').screenshot();
  const shot = PNG.sync.read(png);
  if (shot.width !== BROWSER_VIEWPORT.width || shot.height !== BROWSER_VIEWPORT.height) {
    throw new Error(
      `the canvas is ${shot.width} × ${shot.height}, not ${BROWSER_VIEWPORT.width} × ${BROWSER_VIEWPORT.height}`,
    );
  }
  const frame: Frame = {
    ...GODOT_FRAME,
    data: new Uint8Array(GODOT_FRAME.width * GODOT_FRAME.height * 4),
  };
  let blurredPixels = 0;
  for (let y = 0; y < GODOT_FRAME.height; y++) {
    for (let x = 0; x < GODOT_FRAME.width; x++) {
      const corner = (y * STRETCH * shot.width + x * STRETCH) * 4;
      let uniform = true;
      for (let dy = 0; dy < STRETCH; dy++) {
        for (let dx = 0; dx < STRETCH; dx++) {
          const i = ((y * STRETCH + dy) * shot.width + x * STRETCH + dx) * 4;
          if ([0, 1, 2].some((k) => shot.data[i + k] !== shot.data[corner + k])) uniform = false;
        }
      }
      if (!uniform) blurredPixels++;
      frame.data.set(shot.data.subarray(corner, corner + 4), (y * GODOT_FRAME.width + x) * 4);
    }
  }
  return { png, frame, blurredPixels };
}

/** The console problems and unscaled frame pixels of a page, as failures named after its scene. */
function pageFailures(scene: string, consoleProblems: string[], blurredPixels: number): string[] {
  const failures = consoleProblems.map((problem) => `${scene}: console ${problem}`);
  if (blurredPixels > 0)
    failures.push(`${scene}: ${blurredPixels} frame pixels not a uniform block`);
  return failures;
}

async function runProof(
  browser: Browser,
  url: string,
): Promise<{ results: ProofResult[]; failures: string[] }> {
  const results: ProofResult[] = [];
  const failures: string[] = [];
  const rows: PNG[][] = [];
  for (const elevationDeg of ELEVATIONS_DEG) {
    const row: PNG[] = [];
    for (const zoom of ZOOMS) {
      const launchArguments = [
        '--',
        '--scene=grid_proof3d',
        `--zoom=${zoom}`,
        `--elevation=${elevationDeg}`,
      ];
      const { page, consoleProblems } = await openExport(browser, url, { launchArguments });
      const view = await waitForHook<ProofView>(page, PROOF_HOOK);
      const { frame, blurredPixels } = await captureFrame(page);
      const mismatched = mismatchedPixels(frame, view, PROOF_COLORS);
      row.push(proofPanel(frame, view, mismatched));
      results.push({
        elevationDeg,
        zoom,
        pixels: frame.width * frame.height,
        mismatchedPixels: mismatched.size,
        blurredPixels,
      });
      failures.push(
        ...pageFailures(`proof ${elevationDeg}° ${zoom}×`, consoleProblems, blurredPixels),
      );
      if (elevationDeg === ELEVATIONS_DEG[0] && mismatched.size > 0) {
        failures.push(
          `proof ${elevationDeg}° ${zoom}×: ${mismatched.size} pixels off the 32 × 16 grid`,
        );
      }
      await page.close();
    }
    rows.push(row);
  }
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  fs.writeFileSync(PROOF_IMAGE, PNG.sync.write(panelGrid(rows)));
  return { results, failures };
}

/** Opens a scene the server does not launch, waits for its hook and saves its frame to `image`. */
async function shootScene<T>(
  browser: Browser,
  url: string,
  scene: string,
  hook: string,
  image: string,
): Promise<{ report: T; failures: string[] }> {
  const { page, consoleProblems } = await openExport(browser, url, {
    launchArguments: ['--', `--scene=${scene}`],
  });
  const report = await waitForHook<T>(page, hook);
  const { png, blurredPixels } = await captureFrame(page);
  fs.writeFileSync(image, png);
  await page.close();
  return { report, failures: pageFailures(scene, consoleProblems, blurredPixels) };
}

async function runShowroom(
  browser: Browser,
  url: string,
  expected: OfficeExpectations,
): Promise<{ summary: object; failures: string[] }> {
  const { report, failures } = await shootScene<{ items: string[] }>(
    browser,
    url,
    'furniture3d',
    SHOWROOM_HOOK,
    SHOWROOM_IMAGE,
  );
  failures.push(...showroomFailures(report.items, expected));
  return {
    summary: { items: report.items.length, manifestItems: expected.manifestItems.length },
    failures,
  };
}

async function runScaleCheck(
  browser: Browser,
  url: string,
): Promise<{ summary: object; failures: string[] }> {
  const { report, failures } = await shootScene<{ sizes: Record<string, number> }>(
    browser,
    url,
    'scale_check3d',
    SCALE_HOOK,
    SCALE_IMAGE,
  );
  failures.push(...scaleFailures(report.sizes));
  const sizes = Object.fromEntries(
    Object.entries(report.sizes).map(([name, size]) => [name, Number(size.toFixed(3))]),
  );
  return { summary: sizes, failures };
}

interface OfficeView {
  zoom: number;
  originX: number;
  originY: number;
  workerX: number;
  workerY: number;
  facingsWalked: number;
  facingsIdled: number;
  maxTurnDegPerSec: number;
}

async function payloadBytes(responses: Response[]): Promise<number> {
  let total = 0;
  for (const response of responses) total += (await response.request().sizes()).responseBodySize;
  return total;
}

async function runOffice(
  browser: Browser,
  url: string,
  expected: OfficeExpectations,
): Promise<{ summary: object; failures: string[] }> {
  const { page, consoleProblems, responses } = await openExport(browser, url, { throttled: true });
  const readyMs = await page
    .waitForFunction((mark) => performance.getEntriesByName(mark)[0]?.startTime, READY_MARK, {
      timeout: HOOK_TIMEOUT_MS,
    })
    .then((handle) => handle.jsonValue());
  const scene = await waitForHook<OfficeSceneReport>(page, SCENE_HOOK);
  const payload = await payloadBytes(responses);
  await page.waitForTimeout(SCREENSHOT_DELAY_MS);
  const fitted = await waitForHook<OfficeView>(page, OFFICE_HOOK);
  const { frame, blurredPixels, png } = await captureFrame(page);
  fs.writeFileSync(OFFICE_IMAGE, png);
  await page.mouse.move(fitted.workerX * STRETCH, fitted.workerY * STRETCH);
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(SCREENSHOT_DELAY_MS);
  const zoomed = await waitForHook<OfficeView>(page, OFFICE_HOOK);
  const octagon = await page
    .waitForFunction(
      ({ hook, facings }) => {
        const view = (globalThis as unknown as PageGlobals)[hook] as OfficeView | undefined;
        return view && view.facingsWalked >= facings && view.facingsIdled >= facings ? view : null;
      },
      { hook: OFFICE_HOOK, facings: FACINGS },
      { timeout: OCTAGON_TIMEOUT_MS },
    )
    .then((handle) => handle.jsonValue() as Promise<OfficeView>);
  await page.close();
  const failures = pageFailures('office3d', consoleProblems, blurredPixels);
  failures.push(...officeFailures(scene, expected));
  if (zoomed.zoom !== Math.floor(fitted.zoom) + 1)
    failures.push(`office3d: the wheel zoomed ${fitted.zoom} to ${zoomed.zoom}`);
  if (frame.data.every((value, i) => i % 4 === 3 || value === frame.data[i % 4])) {
    failures.push('office3d: the frame is one flat colour');
  }
  if (octagon.maxTurnDegPerSec > MAX_TURN_DEG_PER_SEC) {
    failures.push(
      `office3d: the worker turned at ${Math.round(octagon.maxTurnDegPerSec)}°/s, a pop past the ${MAX_TURN_DEG_PER_SEC}°/s it turns at`,
    );
  }
  if (readyMs >= MAX_FIRST_FRAME_MS)
    failures.push(
      `office3d: first frame at ${Math.round(readyMs)} ms, budget ${MAX_FIRST_FRAME_MS} ms`,
    );
  if (payload >= MAX_PAYLOAD_BYTES)
    failures.push(`office3d: payload ${payload} bytes, budget ${MAX_PAYLOAD_BYTES}`);
  return {
    summary: {
      firstFrameMs: Math.round(readyMs),
      firstFrameBudgetMs: MAX_FIRST_FRAME_MS,
      payloadBytes: payload,
      pixelScenePayloadBytes: PIXEL_SCENE_PAYLOAD_BYTES,
      frameTriangles: scene.frameTriangles,
      frameDrawCalls: scene.frameDrawCalls,
      frameObjects: scene.frameObjects,
      furnitureDrawn: Object.keys(scene.furniture).length,
      furnitureTriangles: Object.values(scene.furniture).reduce(
        (sum, item) => sum + item.triangles,
        0,
      ),
      sitters: scene.sitters.length,
      modelLoadMs: scene.modelLoadMs,
      fittedZoom: fitted.zoom,
      wheelZoom: zoomed.zoom,
      facingsWalked: octagon.facingsWalked,
      facingsIdled: octagon.facingsIdled,
      maxTurnDegPerSec: Math.round(octagon.maxTurnDegPerSec),
    },
    failures,
  };
}

async function main(): Promise<void> {
  for (const required of [CLI, path.join(DIST_ROOT, 'godot', 'index.html')]) {
    if (!fs.existsSync(required))
      throw new Error(
        `${path.relative(REPO_ROOT, required)} is missing: run npm run build and npm run godot:export`,
      );
  }
  const expected = await loadExpectations(DIST_ROOT);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-godot-office3d-'));
  let server: ChildProcess | undefined;
  let browser: Browser | undefined;
  try {
    const port = await freePort();
    server = await startServer(port, home);
    browser = await chromium.launch({ args: CHROMIUM_ARGS });
    const url = `http://127.0.0.1:${port}${ROUTE}`;
    const proof = await runProof(browser, url);
    const showroom = await runShowroom(browser, url, expected);
    const scale = await runScaleCheck(browser, url);
    const office = await runOffice(browser, url, expected);
    console.log(
      JSON.stringify(
        {
          proof: proof.results,
          furniture3d: showroom.summary,
          scale_check3d: scale.summary,
          office3d: office.summary,
        },
        null,
        2,
      ),
    );
    console.log(
      `[godot:office3d] wrote ${[PROOF_IMAGE, SHOWROOM_IMAGE, SCALE_IMAGE, OFFICE_IMAGE].map((image) => path.relative(REPO_ROOT, image)).join(', ')}`,
    );
    const failures = [
      ...proof.failures,
      ...showroom.failures,
      ...scale.failures,
      ...office.failures,
    ];
    for (const failure of failures) console.error(`[godot:office3d] FAIL ${failure}`);
    if (failures.length > 0) process.exitCode = 1;
  } finally {
    await browser?.close();
    server?.kill();
    fs.rmSync(home, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(`[godot:office3d] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
