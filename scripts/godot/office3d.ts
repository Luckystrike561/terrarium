#!/usr/bin/env -S npx tsx
/**
 * `npm run godot:office3d`: the 3D scene's projection proof and screenshot,
 * from the built web export, in Chromium, as godot:check runs the 2D one.
 *
 * Proof: the export's grid proof scene renders a 3 × 3 checker through the 3D
 * office's camera at zoom 1 and 3, at the 30° elevation it uses and at
 * 26.565° for contrast. Every Godot frame pixel must be a uniform 2 × 2 block
 * on screen, and at 30° every pixel's tile must be the one the office's 32 × 16
 * projection puts there. Writes the panels to docs/architecture/img/.
 *
 * Screenshot: the real server launches the export into the 3D office
 * (TERRARIUM_GODOT_SCENE=office3d), zoomed one step between the desk and the
 * walking worker, saved as docs/architecture/img/office3d-m1.png. The worker
 * must then walk and idle in all eight facings without its facing ever
 * turning faster than it turns, and any console error or warning fails the run.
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

import { type Browser, chromium, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

import {
  type Frame,
  mismatchedPixels,
  panelGrid,
  type ProofColors,
  proofPanel,
  type ProofView,
} from './gridProof.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLI = path.join(REPO_ROOT, 'dist', 'cli.js');
const IMAGE_DIR = path.join(REPO_ROOT, 'docs', 'architecture', 'img');
const PROOF_IMAGE = path.join(IMAGE_DIR, 'office3d-grid-proof.png');
const SCREENSHOT = path.join(IMAGE_DIR, 'office3d-m1.png');
const ROUTE = '/godot/';
const PROOF_HOOK = '__terrariumGridProof';
const OFFICE_HOOK = '__terrariumOffice3d';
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
/** Eight legs of two tiles and eight one-second pauses, with room to spare. */
const OCTAGON_TIMEOUT_MS = 60_000;
const FACINGS = 8;
/** The worker's TURN_DEG_PER_SEC, and rounding on top: a faster turn between two frames is a facing that popped. */
const MAX_TURN_DEG_PER_SEC = 540 + 1;
/** The driver warning a canvas capture can trigger: this script's own readback, not the page. */
const READ_PIXELS_WARNING = 'GPU stall due to ReadPixels';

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

/** Opens the export, its launch arguments replaced by `launchArguments` when given. */
async function openExport(
  browser: Browser,
  url: string,
  launchArguments: string[] | null,
): Promise<{ page: Page; consoleProblems: string[] }> {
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
  return { page, consoleProblems };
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
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  fs.writeFileSync(PROOF_IMAGE, PNG.sync.write(panelGrid(rows)));
  return { results, failures };
}

interface OfficeView {
  zoom: number;
  originX: number;
  originY: number;
  workerX: number;
  workerY: number;
  deskX: number;
  deskY: number;
  modelLoadMs: Record<string, number>;
  facingsWalked: number;
  facingsIdled: number;
  maxTurnDegPerSec: number;
}

async function takeScreenshot(
  browser: Browser,
  url: string,
): Promise<{ summary: object; failures: string[] }> {
  const { page, consoleProblems } = await openExport(browser, url, null);
  const readyMs = await page
    .waitForFunction((mark) => performance.getEntriesByName(mark)[0]?.startTime, READY_MARK, {
      timeout: HOOK_TIMEOUT_MS,
    })
    .then((handle) => handle.jsonValue());
  const fitted = await waitForHook<OfficeView>(page, OFFICE_HOOK);
  const anchor = {
    x: ((fitted.workerX + fitted.deskX) / 2) * STRETCH,
    y: ((fitted.workerY + fitted.deskY) / 2) * STRETCH,
  };
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(SCREENSHOT_DELAY_MS);
  const { frame, blurredPixels, png } = await captureFrame(page);
  fs.writeFileSync(SCREENSHOT, png);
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
  const failures = consoleProblems.map((problem) => `office3d: console ${problem}`);
  if (blurredPixels > 0)
    failures.push(`office3d: ${blurredPixels} frame pixels not a uniform block`);
  if (zoomed.zoom !== fitted.zoom + 1)
    failures.push(`office3d: the wheel zoomed ${fitted.zoom} to ${zoomed.zoom}`);
  if (frame.data.every((value, i) => i % 4 === 3 || value === frame.data[i % 4])) {
    failures.push('office3d: the frame is one flat colour');
  }
  if (octagon.maxTurnDegPerSec > MAX_TURN_DEG_PER_SEC) {
    failures.push(
      `office3d: the worker turned at ${Math.round(octagon.maxTurnDegPerSec)}°/s, a pop past the ${MAX_TURN_DEG_PER_SEC}°/s it turns at`,
    );
  }
  return {
    summary: {
      readyMs: Math.round(readyMs),
      fittedZoom: fitted.zoom,
      screenshotZoom: zoomed.zoom,
      modelLoadMs: fitted.modelLoadMs,
      facingsWalked: octagon.facingsWalked,
      facingsIdled: octagon.facingsIdled,
      maxTurnDegPerSec: Math.round(octagon.maxTurnDegPerSec),
    },
    failures,
  };
}

async function main(): Promise<void> {
  for (const required of [CLI, path.join(REPO_ROOT, 'dist', 'godot', 'index.html')]) {
    if (!fs.existsSync(required))
      throw new Error(
        `${path.relative(REPO_ROOT, required)} is missing: run npm run build and npm run godot:export`,
      );
  }
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-godot-office3d-'));
  let server: ChildProcess | undefined;
  let browser: Browser | undefined;
  try {
    const port = await freePort();
    server = await startServer(port, home);
    browser = await chromium.launch({ args: CHROMIUM_ARGS });
    const url = `http://127.0.0.1:${port}${ROUTE}`;
    const proof = await runProof(browser, url);
    const screenshot = await takeScreenshot(browser, url);
    console.log(JSON.stringify({ proof: proof.results, office3d: screenshot.summary }, null, 2));
    console.log(
      `[godot:office3d] wrote ${path.relative(REPO_ROOT, PROOF_IMAGE)} and ${path.relative(REPO_ROOT, SCREENSHOT)}`,
    );
    const failures = [...proof.failures, ...screenshot.failures];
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
