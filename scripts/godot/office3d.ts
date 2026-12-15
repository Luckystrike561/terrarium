#!/usr/bin/env -S npx tsx
/**
 * `npm run godot:office3d`: the 3D scenes' proof, checks, screenshots and
 * budget, from the built web export, in Chromium, as godot:check runs the
 * 2D one.
 *
 * Proof: the export's grid proof scene renders a 3 × 3 checker through the 3D
 * office's camera at zoom 1 and 3, at the 30° elevation it uses and at
 * 26.565° for contrast. Every Godot frame pixel must be a uniform 2 × 2 block
 * on screen, and at 30° every pixel's tile must be the one the office's 32 × 16
 * projection puts there.
 *
 * Office: the real server launches the export into the 3D office
 * (TERRARIUM_GODOT_SCENE=office3d), on the LAN godot:check states its budget
 * for. Its first frame and every byte it fetched are measured against the
 * pixel client's numbers, it must place every item of the bundled default
 * layout at its cell, orientation and state, seat a worker on every one of
 * the current client's seats typing in the clip of its pose (at a PC or a
 * laptop on the table, or a laptop on the lap) with its root on the floor,
 * hold one model per manifest item and frame the whole room with a margin,
 * and its walker must walk and idle in all eight facings without its facing
 * ever turning faster than it turns. It must be drawn at the canvas's own
 * pixels with antialiased edges, as direction B's reference render is, not at
 * the 640 × 360 frame scaled up. The fitted view is saved as
 * docs/architecture/img/office3d.png.
 *
 * Scale check and catalogue: the scale check's measured heights must fall in
 * the office's ergonomic ranges, and the catalogue must draw every item of
 * the manifest inside the frame. Both are saved beside the office.
 *
 * Any console error or warning fails the run. Needs `npm run build` and
 * `npm run godot:export` first.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { type Browser, chromium, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import {
  type Frame,
  mismatchedPixels,
  panelGrid,
  type ProofColors,
  proofPanel,
  type ProofView,
} from './gridProof.js';
import {
  type Catalogue3D,
  catalogueFailures,
  framingFailures,
  libraryFailures,
  type OfficeScene3D,
  placementFailures,
  POSE_CLIPS,
  type ScaleCheck3D,
  scaleFailures,
  seatFailures,
  sitterFailures,
} from './office3dExpectations.js';
import { loadReferenceOffice } from './officeReference.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST_ROOT = path.join(REPO_ROOT, 'dist');
const CLI = path.join(DIST_ROOT, 'cli.js');
const MANIFEST = path.join(DIST_ROOT, 'assets', 'office-manifest.json');
const IMAGE_DIR = path.join(REPO_ROOT, 'docs', 'architecture', 'img');
const PROOF_IMAGE = path.join(IMAGE_DIR, 'office3d-grid-proof.png');
const OFFICE_IMAGE = path.join(IMAGE_DIR, 'office3d.png');
const SCALE_IMAGE = path.join(IMAGE_DIR, 'office3d-scale.png');
const CATALOGUE_IMAGE = path.join(IMAGE_DIR, 'office3d-catalogue.png');
const ROUTE = '/godot/';
const PROOF_HOOK = '__terrariumGridProof';
const OFFICE_HOOK = '__terrariumOffice3d';
const SCENE_HOOK = '__terrariumOffice3dScene';
const SCALE_HOOK = '__terrariumScaleCheck3d';
const CATALOGUE_HOOK = '__terrariumCatalogue3d';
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
/** How long the office runs before its screenshot, so the walker is under way. */
const SCREENSHOT_DELAY_MS = 2600;
/** Eight legs and eight one-second pauses, with room to spare. */
const OCTAGON_TIMEOUT_MS = 60_000;
const FACINGS = 8;
/** The walker's TURN_DEG_PER_SEC, and rounding on top: a faster turn between two frames is a facing that popped. */
const MAX_TURN_DEG_PER_SEC = 540 + 1;
/** The least the room may leave between itself and each edge of the frame. */
const FRAME_MARGIN_PX = 4;
/** The driver warning a canvas capture can trigger: this script's own readback, not the page. */
const READ_PIXELS_WARNING = 'GPU stall due to ReadPixels';
/** godot:check's LAN and limits, so the 3D office is measured as the 2D one is. */
const LAN_BYTES_PER_SECOND = (100 * 1000 * 1000) / 8;
const LAN_LATENCY_MS = 2;
const MAX_PAYLOAD_BYTES = 25 * 1000 * 1000;
const MAX_FIRST_FRAME_MS = 4000;
/** What the pixel client's office fetched on that LAN, which the 3D office is reported against. */
const PIXEL_CLIENT_PAYLOAD_BYTES = 8.52 * 1000 * 1000;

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

interface OfficeView {
  zoom: number;
  originX: number;
  originY: number;
  walkerX: number;
  walkerY: number;
  facingsWalked: number;
  facingsIdled: number;
  maxTurnDegPerSec: number;
}

interface OpenedExport {
  page: Page;
  consoleProblems: string[];
  payloadBytes: () => Promise<number>;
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
  launchArguments: string[] | null,
  throttled = false,
): Promise<OpenedExport> {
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
  const responses: Array<{ request(): { sizes(): Promise<{ responseBodySize: number }> } }> = [];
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
  const payloadBytes = async () => {
    let total = 0;
    for (const response of responses) total += (await response.request().sizes()).responseBodySize;
    return total;
  };
  return { page, consoleProblems, payloadBytes };
}

function waitForHook<T>(page: Page, hook: string, timeout = HOOK_TIMEOUT_MS): Promise<T> {
  return page
    .waitForFunction((name) => (globalThis as unknown as PageGlobals)[name], hook, { timeout })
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

/** What every capture must be: one uniform block per frame pixel, and not one flat colour. */
function frameFailures(label: string, frame: Frame, blurredPixels: number): string[] {
  const failures = flatFrameFailures(label, frame);
  if (blurredPixels > 0)
    failures.push(`${label}: ${blurredPixels} frame pixels not a uniform block`);
  return failures;
}

/**
 * What the office's capture must be: drawn at the canvas's own pixels, as
 * direction B's reference render is, so frame pixels that are one uniform
 * block everywhere mean it was drawn at 640 × 360 and scaled up.
 */
function windowDensityFailures(label: string, frame: Frame, blurredPixels: number): string[] {
  const failures = flatFrameFailures(label, frame);
  if (blurredPixels === 0)
    failures.push(
      `${label}: drawn at the 640 × 360 frame and scaled up, not at the canvas's pixels`,
    );
  return failures;
}

function flatFrameFailures(label: string, frame: Frame): string[] {
  if (frame.data.every((value, i) => i % 4 === 3 || value === frame.data[i % 4]))
    return [`${label}: the frame is one flat colour`];
  return [];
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
      const launch = [
        '--',
        '--scene=grid_proof3d',
        `--zoom=${zoom}`,
        `--elevation=${elevationDeg}`,
      ];
      const { page, consoleProblems } = await openExport(browser, url, launch);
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
        ...consoleProblems.map((problem) => `proof ${elevationDeg}° ${zoom}×: console ${problem}`),
      );
      if (blurredPixels > 0)
        failures.push(
          `proof ${elevationDeg}° ${zoom}×: ${blurredPixels} frame pixels not a uniform block`,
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
  fs.writeFileSync(PROOF_IMAGE, PNG.sync.write(panelGrid(rows)));
  return { results, failures };
}

async function runOffice(
  browser: Browser,
  url: string,
  manifest: OfficeManifest,
): Promise<{ summary: object; failures: string[] }> {
  const { page, consoleProblems, payloadBytes } = await openExport(browser, url, null, true);
  const readyMs = await page
    .waitForFunction((mark) => performance.getEntriesByName(mark)[0]?.startTime, READY_MARK, {
      timeout: HOOK_TIMEOUT_MS,
    })
    .then((handle) => handle.jsonValue());
  const payload = await payloadBytes();
  const scene = await waitForHook<OfficeScene3D>(page, SCENE_HOOK);
  const fitted = await waitForHook<OfficeView>(page, OFFICE_HOOK);
  await page.waitForTimeout(SCREENSHOT_DELAY_MS);
  const { frame, blurredPixels, png } = await captureFrame(page);
  fs.writeFileSync(OFFICE_IMAGE, png);
  await page.mouse.move((fitted.walkerX * STRETCH) | 0, (fitted.walkerY * STRETCH) | 0);
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(500);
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
  const { layout } = await loadReferenceOffice(DIST_ROOT, null);
  const failures = [
    ...consoleProblems.map((problem) => `office3d: console ${problem}`),
    ...windowDensityFailures('office3d', frame, blurredPixels),
    ...placementFailures(scene.placements, layout, manifest).map((f) => `office3d: ${f}`),
    ...seatFailures(scene, layout).map((f) => `office3d: ${f}`),
    ...sitterFailures(scene).map((f) => `office3d: ${f}`),
    ...libraryFailures(scene.libraryItems, manifest).map((f) => `office3d: ${f}`),
    ...framingFailures('office3d', scene.frameBounds, GODOT_FRAME, FRAME_MARGIN_PX),
  ];
  if (zoomed.zoom !== fitted.zoom + 1)
    failures.push(`office3d: the wheel zoomed ${fitted.zoom} to ${zoomed.zoom}`);
  if (octagon.maxTurnDegPerSec > MAX_TURN_DEG_PER_SEC) {
    failures.push(
      `office3d: the walker turned at ${Math.round(octagon.maxTurnDegPerSec)}°/s, a pop past the ${MAX_TURN_DEG_PER_SEC}°/s it turns at`,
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
      payloadBytes: payload,
      payloadVsPixelClient: `${(payload / 1e6).toFixed(2)} MB of the pixel client's ${PIXEL_CLIENT_PAYLOAD_BYTES / 1e6} MB`,
      fittedZoom: fitted.zoom,
      frameBounds: scene.frameBounds,
      placements: scene.placements.length,
      distinctItems: new Set(scene.placements.map((placement) => placement.item)).size,
      seats: scene.seats.length,
      seated: scene.seats.filter((seat) => seat.seated).length,
      poses: Object.fromEntries(
        Object.keys(POSE_CLIPS).map((pose) => [
          pose,
          scene.seats.filter((seat) => seat.pose === pose).length,
        ]),
      ),
      laptops: scene.seats.filter((seat) => seat.laptop).length,
      triangles: scene.triangles,
      characterTriangles: scene.characterTriangles,
      modelLoadMs: scene.modelLoadMs,
      facingsWalked: octagon.facingsWalked,
      facingsIdled: octagon.facingsIdled,
      maxTurnDegPerSec: Math.round(octagon.maxTurnDegPerSec),
    },
    failures,
  };
}

async function runScaleCheck(
  browser: Browser,
  url: string,
): Promise<{ summary: object; failures: string[] }> {
  const { page, consoleProblems } = await openExport(browser, url, ['--', '--scene=scale_check3d']);
  const view = await waitForHook<ScaleCheck3D>(page, SCALE_HOOK);
  const { frame, blurredPixels, png } = await captureFrame(page);
  fs.writeFileSync(SCALE_IMAGE, png);
  await page.close();
  return {
    summary: { zoom: view.zoom, measured: view.measured },
    failures: [
      ...consoleProblems.map((problem) => `scale: console ${problem}`),
      ...frameFailures('scale', frame, blurredPixels),
      ...scaleFailures(view.measured),
    ],
  };
}

async function runCatalogue(
  browser: Browser,
  url: string,
  manifest: OfficeManifest,
): Promise<{ summary: object; failures: string[] }> {
  const { page, consoleProblems } = await openExport(browser, url, ['--', '--scene=catalogue3d']);
  const catalogue = await waitForHook<Catalogue3D>(page, CATALOGUE_HOOK);
  const { frame, blurredPixels, png } = await captureFrame(page);
  fs.writeFileSync(CATALOGUE_IMAGE, png);
  await page.close();
  return {
    summary: {
      zoom: catalogue.zoom,
      items: catalogue.items.length,
      distinctItems: new Set(catalogue.items.map((item) => item.item)).size,
      manifestItems: manifest.furniture.length,
      triangles: catalogue.triangles,
      trianglesByItem: Object.fromEntries(
        catalogue.items.map((item) => [item.item, item.triangles]),
      ),
    },
    failures: [
      ...consoleProblems.map((problem) => `catalogue: console ${problem}`),
      ...frameFailures('catalogue', frame, blurredPixels),
      ...catalogueFailures(catalogue, manifest, GODOT_FRAME),
    ],
  };
}

async function main(): Promise<void> {
  for (const required of [CLI, MANIFEST, path.join(DIST_ROOT, 'godot', 'index.html')]) {
    if (!fs.existsSync(required))
      throw new Error(
        `${path.relative(REPO_ROOT, required)} is missing: run npm run build and npm run godot:export`,
      );
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) as OfficeManifest;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-godot-office3d-'));
  let server: ChildProcess | undefined;
  let browser: Browser | undefined;
  try {
    const port = await freePort();
    server = await startServer(port, home);
    browser = await chromium.launch({ args: CHROMIUM_ARGS });
    const url = `http://127.0.0.1:${port}${ROUTE}`;
    fs.mkdirSync(IMAGE_DIR, { recursive: true });
    const proof = await runProof(browser, url);
    const office = await runOffice(browser, url, manifest);
    const scale = await runScaleCheck(browser, url);
    const catalogue = await runCatalogue(browser, url, manifest);
    console.log(
      JSON.stringify(
        {
          proof: proof.results,
          office3d: office.summary,
          scale: scale.summary,
          catalogue: catalogue.summary,
        },
        null,
        2,
      ),
    );
    const written = [PROOF_IMAGE, OFFICE_IMAGE, SCALE_IMAGE, CATALOGUE_IMAGE].map((image) =>
      path.relative(REPO_ROOT, image),
    );
    console.log(`[godot:office3d] wrote ${written.join(', ')}`);
    const failures = [
      ...proof.failures,
      ...office.failures,
      ...scale.failures,
      ...catalogue.failures,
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
