#!/usr/bin/env -S npx tsx
/**
 * `npm run godot:office3d`: the 3D scenes' proof, checks, screenshots and
 * budget, from the built web export, in Chromium, as godot:check runs the
 * 2D one.
 *
 * Proof: the export's grid proof scene renders a 3 × 3 checker through the 3D
 * office's camera at every zoom it offers, at the 30° elevation it uses and
 * at 26.565° for contrast in a 16:9 page, and at 30° in a 16:10 and a 4:3
 * page, each twice the frame aspect `expand` gives its shape. Every page must
 * draw that frame, every Godot frame pixel must be a uniform 2 × 2 block on
 * screen, and at 30° every pixel's tile must be the one the office's 32 × 16
 * projection puts there.
 *
 * Office: the real server launches the export into the 3D office
 * (TERRARIUM_GODOT_SCENE=office3d), on the LAN godot:check states its budget
 * for. Its first frame and every byte it fetched are measured against the
 * pixel client's numbers. It opens the CTO's office at the centre, the break
 * room east of it, the server's own machine's room south of it and a landing
 * on each of its other sides, one floor plan of modules the same size, and
 * each room's module, rebuilt from the placements it published,
 * must hold every item as the manifest's variant of its frame turned to its
 * orientation, have every one of the current client's seats posed by what
 * stands before it (a workstation only where a drawn-up chair faces a
 * desk-height top with a keyboard on it), its zones the current client's
 * rooms, and be what its kind is: a machine room five workstations with a PC
 * and a kitchen corner, the CTO's office nothing an agent at work may take.
 * It must hold one model per manifest item and frame the office at zoom 1
 * centred on the CTO's office, the frame within the office where the office is larger.
 * The CTO must type at its desk before any agent comes in. Then its /ws runs
 * through the check's proxy and the live agents are taken through
 * `office3dLive.ts`. On a page of its own, whose view was never moved,
 * rosters of one, eight, twenty-four and forty agents run through
 * `office3dRosters.ts`, each saved as docs/architecture/img/office3d-roster-<n>.png,
 * and three machines with their rooms, plaques and colours through
 * `office3dMachines.ts`. It must be drawn at the canvas's own pixels with
 * antialiased edges, as direction B's reference render is, not at its frame
 * scaled up. The office full of agents, one hovered, is saved
 * as docs/architecture/img/office3d.png, six agents in the six work states as
 * office3d-icons-zoom1.png, -zoom2.png and -zoom3.png, the floor plan of
 * three machines as office3d-plan.png, the view dragged to the machine with a
 * second room as office3d-plan-overflow.png and to two machine plaques and
 * the break room as office3d-machines.png. Before
 * any agent comes in, the office must hold nothing that decides what covers
 * what other than the depth buffer, its glass aside, and its empty frame must
 * be the same, byte for byte, as each frame-time browser's.
 *
 * Fill: on a tokened page of its own, loaded at 2560 × 1600 (16:10) with
 * twenty agents seated, then resized to 1600 × 1200 (4:3), 1920 × 1080 (16:9)
 * and 1440 × 900 (16:10, a frame pixel 2.25 page px), the page must draw the
 * frame aspect `expand` gives each shape, the camera fit the office in it
 * again, no edge of the canvas be a black bar, and the Connections button
 * stand as far from the page's bottom-left corner as in the first. The
 * first three are saved as office3d-2560x1600.png, office3d-1600x1200.png
 * and office3d-1920x1080.png.
 *
 * Frame time: in a browser of its own that draws as fast as it can, the
 * office's frames are timed empty and with twenty agents seated at the
 * fitted view, which may add at most a third to the empty office's median
 * frame, and once more with the LOD off, every character drawn with its
 * near body, which is what the LOD saves.
 *
 * Scale check and catalogue: the scale check's measured heights must fall in
 * the office's ergonomic ranges, and the catalogue must draw every item of
 * the manifest inside the frame. Both are saved beside the office.
 *
 * Occlusion: the occlusion check scene, loaded twice, draws a worker beside,
 * on and around the furniture through the office's camera, and
 * `office3dOcclusion.ts` holds each case to what the depth buffer must show,
 * the second load to the first, byte for byte, and the view moved by whole
 * pixels to the image moved by them. Saved as office3d-occlusion.png.
 *
 * Boot: a server of its own finds the production roster's shape in its omp
 * sessions (twenty-four agents, every one done but the last) before the page
 * opens, and the page must draw every agent of its first snapshot
 * (`office3dLive.ts`).
 *
 * Any console error or warning fails the run. Needs `npm run build` and
 * `npm run godot:export` first.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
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
  libraryFailures,
  moduleFailures,
  moduleLayout,
  type OfficeScene3D,
  openingFailures,
  placementFailures,
  type ScaleCheck3D,
  scaleFailures,
  seatFailures,
  seatHeightFailures,
  viewFailures,
  zoneFailures,
} from './office3dExpectations.js';
import {
  AGENTS_ON_SCREEN,
  type BootRecord,
  changeActivities,
  checkBoot,
  checkOverlays,
  emptyTheOffice,
  floorsMessage,
  growTheOffice,
  ICON_ZOOMS,
  iconImage,
  type LiveRun,
  measureFrames,
  readLive3D,
  seatAgents,
  SETTLE_TIMEOUT_MS,
  shrinkTheOffice,
  viewOf,
  waitForLive3D,
} from './office3dLive.js';
import {
  ctoFailures,
  LOUNGE_POSE,
  machineRooms,
  seatPoseFailures,
  WORKSTATION_POSE,
} from './office3dLiveExpectations.js';
import {
  MACHINES_IMAGE,
  PLAN_IMAGE,
  PLAN_OVERFLOW_IMAGE,
  showMachines,
} from './office3dMachines.js';
import {
  bypassFailures,
  checkOcclusion,
  type OcclusionCase,
  type OcclusionView,
} from './office3dOcclusion.js';
import { proveRosters, ROSTER_SIZES, rosterImage } from './office3dRosters.js';
import { loadReferenceOffice } from './officeReference.js';
import { OmpSessions } from './ompSessions.js';
import {
  assertWholeStretch,
  barFailures,
  describeScreen,
  publishedFrameFailures,
  resizePage,
  type Screen,
  screenOf,
} from './stretch.js';
import { type Message, SERVER_TIMEOUT_MS, TransportProxy } from './transportProxy.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST_ROOT = path.join(REPO_ROOT, 'dist');
const CLI = path.join(DIST_ROOT, 'cli.js');
const MANIFEST = path.join(DIST_ROOT, 'assets', 'office-manifest.json');
const IMAGE_DIR = path.join(REPO_ROOT, 'docs', 'architecture', 'img');
const PROOF_IMAGE = path.join(IMAGE_DIR, 'office3d-grid-proof.png');
const OFFICE_IMAGE = path.join(IMAGE_DIR, 'office3d.png');
const SCALE_IMAGE = path.join(IMAGE_DIR, 'office3d-scale.png');
const CATALOGUE_IMAGE = path.join(IMAGE_DIR, 'office3d-catalogue.png');
const OCCLUSION_IMAGE = path.join(IMAGE_DIR, 'office3d-occlusion.png');
const ROUTE = '/godot/';
const PROOF_HOOK = '__terrariumGridProof';
const OFFICE_HOOK = '__terrariumOffice3d';
const SCENE_HOOK = '__terrariumOffice3dScene';
const SCALE_HOOK = '__terrariumScaleCheck3d';
const CATALOGUE_HOOK = '__terrariumCatalogue3d';
const OCCLUSION_HOOK = '__terrariumOcclusionCheck3d';
const OCCLUSION_CASES_HOOK = '__terrariumOcclusionCases3d';
/** The occlusion scene draws each of its hundred and more cases three times. */
const OCCLUSION_TIMEOUT_MS = 180_000;
const READY_MARK = 'terrarium:office3d-ready';
/** The end of the boot: the first snapshot of the agents drawn, and the counts it is marked with. */
const ROSTER_MARK = 'terrarium:office3d-roster';
const BOOT_HOOK = '__terrariumOffice3dBoot';
/** The production roster's shape the boot check's server holds: this many agents, every one done but the last. */
const BOOT_AGENTS = 24;
const BOOT_FOLDER_PREFIX = 'boot-';
/** How long a handshake's replay may still be on its way after its layoutLoaded, on the loopback. */
const HANDSHAKE_REPLAY_MS = 300;
const SERVER_POLL_MS = 250;
/** The server's snapshot of its agents, sent to a page that joins: agents the check sent before it would be replaced. */
const SNAPSHOT_MESSAGE = 'existingAgents';
/** The elevation the camera uses, and the diamond's edge slope it is often mistaken for. */
const ELEVATIONS_DEG = [30, 26.565];
/** Every zoom `OfficeCamera3D` offers: the proof fails on one it leaves out. */
const ZOOMS = [1, 2, 3, 4];
/** The page every run but the fill draws in: twice its 640 × 360 frame, so every frame pixel is a 2 × 2 block. */
const WIDE_SCREEN = screenOf({ width: 1280, height: 720 });
/** 16:10 and 4:3 pages the proof also runs in at 30°, twice the frames aspect `expand` heightens to their shapes. */
const OTHER_PROOF_SCREENS = [
  screenOf({ width: 1280, height: 800 }),
  screenOf({ width: 1280, height: 960 }),
];
/**
 * The pages the office must fill, the first loaded and each next one resized
 * to, with the image each is saved as: 16:10, 4:3 and 16:9 at the sizes the
 * screenshots show, and a 16:10 page no whole multiple of its frame.
 */
const FILL_SCREENS: Array<{ screen: Screen; image: string | null }> = [
  { screen: screenOf({ width: 2560, height: 1600 }), image: 'office3d-2560x1600.png' },
  { screen: screenOf({ width: 1600, height: 1200 }), image: 'office3d-1600x1200.png' },
  { screen: screenOf({ width: 1920, height: 1080 }), image: 'office3d-1920x1080.png' },
  { screen: screenOf({ width: 1440, height: 900 }), image: null },
];
/** The check's servers' token, so the fill page is tokened and shows the Connections button. */
const CHECK_TOKEN = randomUUID();
const CONNECTIONS_BUTTON = 'Connections';
/** Hides the Connections button from a capture, to see what it covers. */
const HIDE_BUTTONS_STYLE = 'button { visibility: hidden !important; }';
/** OfficeLight3D's BACKDROP, which shows wherever no room is drawn. */
const BACKDROP_RGB = [0xee, 0xf6, 0xc5];
/**
 * A page whose launch arguments the check rewrites is fulfilled by
 * Playwright, and Chromium's local network access checks then refuse its
 * /ws to the server on 127.0.0.1.
 */
const CHROMIUM_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-features=LocalNetworkAccessChecks',
];
/** The proof scene's clear colour and checker colours. */
const PROOF_COLORS: ProofColors = {
  background: [20, 22, 28],
  light: [0xf2, 0xf2, 0xf2],
  dark: [0x30, 0x50, 0xc8],
};
const SERVER_START_TIMEOUT_MS = 15_000;
const HOOK_TIMEOUT_MS = 30_000;
/** Draws every character with its near body at every zoom: the 3D office without its LOD. */
const NO_LOD_ARGUMENT = '--no-lod';
/** Chromium drawing as fast as it can, so a frame's interval is what it cost rather than a multiple of the display's. */
const UNCAPPED_ARGS = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];
/** The frame budget: how much twenty seated agents may add to the empty office's median frame. */
const MAX_AGENTS_FRAME_SHARE = 1 / 3;
/** The machines the frame time is measured over: a room each, five of the twenty agents on each. */
const FRAME_TIME_MACHINES = [
  { id: 'local', name: 'terrarium' },
  { id: 'machine-a', name: 'omarchy' },
  { id: 'machine-b', name: 'work' },
  { id: 'machine-c', name: 'lab' },
];
/** The driver warning a canvas capture can trigger: this script's own readback, not the page. */
const READ_PIXELS_WARNING = 'GPU stall due to ReadPixels';
/** Frame px around the CTO's head and feet its typing arms and head may reach into. */
const CTO_REACH_PX = 12;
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
  /** The page and frame the proof ran in. */
  screen: string;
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
  frameWidth: number;
  frameHeight: number;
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
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      TERRARIUM_GODOT_SCENE: 'office3d',
      TERRARIUM_TOKEN: CHECK_TOKEN,
    },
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

/** The agents a server holds, as a handshake reports them: their ids, and those it replays as done. */
interface ServerRoster {
  agents: number[];
  done: number[];
}

async function readServerRoster(serverUrl: string): Promise<ServerRoster> {
  const url = new URL('/ws', serverUrl);
  url.protocol = 'ws:';
  const ws = new WebSocket(url);
  const messages: Message[] = [];
  ws.addEventListener('message', (event) => messages.push(JSON.parse(String(event.data))));
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(new Error(`could not open ${url}`)), { once: true });
  });
  ws.send(JSON.stringify({ type: 'webviewReady', includeAssets: false }));
  const deadline = Date.now() + SERVER_TIMEOUT_MS;
  while (!messages.some((m) => m.type === 'layoutLoaded') && Date.now() < deadline) {
    await delay(SERVER_POLL_MS);
  }
  await delay(HANDSHAKE_REPLAY_MS);
  ws.close();
  const snapshot = messages.find((m) => m.type === 'existingAgents');
  return {
    agents: (snapshot?.agents as number[] | undefined) ?? [],
    done: messages
      .filter((m) => m.type === 'agentStatus' && m.status === 'waiting')
      .map((m) => Number(m.id)),
  };
}

async function waitForServerRoster(
  serverUrl: string,
  accept: (roster: ServerRoster) => boolean,
): Promise<void> {
  const deadline = Date.now() + SERVER_TIMEOUT_MS;
  for (;;) {
    const roster = await readServerRoster(serverUrl);
    if (accept(roster)) return;
    if (Date.now() > deadline) {
      throw new Error(
        `the boot server holds ${roster.agents.length} agents, ${roster.done.length} of them done, within ${SERVER_TIMEOUT_MS} ms`,
      );
    }
    await delay(SERVER_POLL_MS);
  }
}

interface OpenOptions {
  /** On godot:check's LAN. */
  throttled?: boolean;
  /** Runs on the page before it navigates, as routing its /ws must. */
  prepare?: (page: Page) => Promise<void>;
  /** The page's size, WIDE_SCREEN's unless given. */
  screen?: Screen;
}

/**
 * Opens the export, its launch arguments replaced by `launchArguments` when
 * given.
 */
async function openExport(
  browser: Browser,
  url: string,
  launchArguments: string[] | null,
  { throttled = false, prepare, screen = WIDE_SCREEN }: OpenOptions = {},
): Promise<OpenedExport> {
  const page = await browser.newPage({ viewport: screen.viewport });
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
  await prepare?.(page);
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

/** Waits until the page drew two more frames. */
async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    const globals = globalThis as unknown as PageGlobals;
    return new Promise((resolve) =>
      globals.requestAnimationFrame(() => globals.requestAnimationFrame(resolve)),
    );
  });
}

/**
 * The canvas of a page of `screen`'s size as captured and as Godot frame
 * pixels, and how many frame pixels were not one uniform block on screen.
 */
async function captureFrame(
  page: Page,
  screen: Screen,
): Promise<{ png: Buffer; frame: Frame; blurredPixels: number }> {
  assertWholeStretch(screen);
  const { frame: size, stretch, viewport } = screen;
  await nextFrames(page);
  const png = await page.locator('canvas').screenshot();
  const shot = PNG.sync.read(png);
  if (shot.width !== viewport.width || shot.height !== viewport.height) {
    throw new Error(
      `the canvas is ${shot.width} × ${shot.height}, not ${viewport.width} × ${viewport.height}`,
    );
  }
  const frame: Frame = { ...size, data: new Uint8Array(size.width * size.height * 4) };
  let blurredPixels = 0;
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      const corner = (y * stretch * shot.width + x * stretch) * 4;
      let uniform = true;
      for (let dy = 0; dy < stretch; dy++) {
        for (let dx = 0; dx < stretch; dx++) {
          const i = ((y * stretch + dy) * shot.width + x * stretch + dx) * 4;
          if ([0, 1, 2].some((k) => shot.data[i + k] !== shot.data[corner + k])) uniform = false;
        }
      }
      if (!uniform) blurredPixels++;
      frame.data.set(shot.data.subarray(corner, corner + 4), (y * size.width + x) * 4);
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
 * block everywhere mean it was drawn at its frame and scaled up.
 */
function windowDensityFailures(label: string, frame: Frame, blurredPixels: number): string[] {
  const failures = flatFrameFailures(label, frame);
  if (blurredPixels === 0)
    failures.push(
      `${label}: drawn at the ${frame.width} × ${frame.height} frame and scaled up, not at the canvas's pixels`,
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
  const unproved = new Set<number>();
  const runs = [
    ...ELEVATIONS_DEG.map((elevationDeg) => ({ screen: WIDE_SCREEN, elevationDeg })),
    ...OTHER_PROOF_SCREENS.map((screen) => ({ screen, elevationDeg: ELEVATIONS_DEG[0] })),
  ];
  for (const { screen, elevationDeg } of runs) {
    const row: PNG[] = [];
    for (const zoom of ZOOMS) {
      const name = `proof ${elevationDeg}° ${zoom}× in a ${describeScreen(screen)}`;
      const launch = [
        '--',
        '--scene=grid_proof3d',
        `--zoom=${zoom}`,
        `--elevation=${elevationDeg}`,
      ];
      const { page, consoleProblems } = await openExport(browser, url, launch, { screen });
      const view = await waitForHook<ProofView>(page, PROOF_HOOK);
      for (let offered = view.zoomMin; offered <= view.zoomMax; offered++) {
        if (!ZOOMS.includes(offered)) unproved.add(offered);
      }
      if (view.zoom !== zoom) failures.push(`${name}: the camera drew zoom ${view.zoom}`);
      failures.push(...publishedFrameFailures(name, screen, view));
      const { frame, blurredPixels } = await captureFrame(page, screen);
      const mismatched = mismatchedPixels(frame, view, PROOF_COLORS);
      row.push(proofPanel(frame, view, mismatched));
      results.push({
        elevationDeg,
        zoom,
        pixels: frame.width * frame.height,
        mismatchedPixels: mismatched.size,
        blurredPixels,
        screen: describeScreen(screen),
      });
      failures.push(...consoleProblems.map((problem) => `${name}: console ${problem}`));
      if (blurredPixels > 0)
        failures.push(`${name}: ${blurredPixels} frame pixels not a uniform block`);
      if (elevationDeg === ELEVATIONS_DEG[0] && mismatched.size > 0) {
        failures.push(`${name}: ${mismatched.size} pixels off the 32 × 16 grid`);
      }
      await page.close();
    }
    rows.push(row);
  }
  fs.writeFileSync(PROOF_IMAGE, PNG.sync.write(panelGrid(rows)));
  failures.push(
    ...[...unproved].map((zoom) => `proof: the camera offers zoom ${zoom}, which is not proved`),
  );
  return { results, failures };
}

/** What every room of the first frame must be, each held to the rules on its own module. */
function roomFailures(scene: OfficeScene3D, manifest: OfficeManifest): string[] {
  return [
    ...openingFailures(scene),
    ...seatHeightFailures(scene),
    ...scene.rooms.flatMap((room) => {
      const layout = moduleLayout(room);
      return [
        ...placementFailures(room, manifest),
        ...seatFailures(room, layout, scene),
        ...seatPoseFailures(scene, room, layout, manifest),
        ...moduleFailures(room, layout),
        ...zoneFailures(room, layout),
      ].map((failure) => `room ${room.id} (${room.model}): ${failure}`);
    }),
  ];
}

/** The agents' seats of the first frame's rooms by pose, and the rest of what the rooms hold, for the summary. */
function roomSummary(scene: OfficeScene3D): object {
  const seats = scene.rooms.flatMap((room) => room.seats);
  const agentSeats = seats.filter((seat) => !seat.reserved && seat.approach !== null);
  return {
    rooms: scene.rooms.map((room) => ({
      id: room.id,
      model: room.model,
      machine: room.machine,
      origin: room.origin,
      size: room.size,
      placements: room.placements.length,
      seats: room.seats.length,
      doorways: room.doorways
        .filter((doorway) => doorway.open)
        .map((doorway) => doorway.side)
        .join(' '),
      entrance: room.entrance,
      standingSpots: room.standing.length,
    })),
    placements: scene.rooms.reduce((sum, room) => sum + room.placements.length, 0),
    distinctItems: new Set(scene.rooms.flatMap((r) => r.placements.map((p) => p.item))).size,
    seats: seats.length,
    agentSeats: Object.fromEntries(
      [WORKSTATION_POSE, LOUNGE_POSE].map((pose) => [
        pose,
        agentSeats.filter((seat) => seat.pose === pose).length,
      ]),
    ),
    reservedSeats: seats.filter((seat) => seat.reserved).map((seat) => seat.id),
    laptops: seats.filter((seat) => seat.laptop).length,
  };
}

/** The live run's handles on a page of `screen`'s size whose scene hook is up: screenshots are saved when `saving`. */
function liveRun(
  page: Page,
  proxy: TransportProxy,
  scene: OfficeScene3D,
  manifest: OfficeManifest,
  shotFailures: string[] | null,
  screen: Screen,
): LiveRun {
  const save = async (file: string) => {
    if (shotFailures === null) return;
    const { frame, blurredPixels, png } = await captureFrame(page, screen);
    fs.writeFileSync(file, png);
    shotFailures.push(...windowDensityFailures(path.basename(file), frame, blurredPixels));
  };
  return {
    page,
    proxy,
    scene,
    manifest,
    frame: screen.frame,
    stretch: screen.stretch,
    screenshot: () => save(OFFICE_IMAGE),
    shoot: (fileName) => save(path.join(IMAGE_DIR, fileName)),
  };
}

/**
 * Rosters and machines on a page of their own: the camera still holds the
 * view it fitted, since nothing wheeled or dragged it, so the hub is
 * centred at every step until the machines' view is dragged.
 */
async function runRostersAndMachines(
  browser: Browser,
  url: string,
  manifest: OfficeManifest,
): Promise<{ summary: object; failures: string[] }> {
  const proxy = new TransportProxy();
  const { page, consoleProblems } = await openExport(browser, url, null, {
    prepare: (opened) => proxy.attach(opened),
  });
  const scene = await waitForHook<OfficeScene3D>(page, SCENE_HOOK);
  await proxy.waitForFrame((message) => message.type === SNAPSHOT_MESSAGE, 0);
  await loadReferenceOffice(DIST_ROOT, null);
  const shotFailures: string[] = [];
  const run = liveRun(page, proxy, scene, manifest, shotFailures, WIDE_SCREEN);
  const rosters = await proveRosters(run);
  const machines = await showMachines(run);
  await page.close();
  return {
    summary: { rosters: rosters.summary },
    failures: [
      ...consoleProblems.map((problem) => `office3d: console ${problem}`),
      ...shotFailures,
      ...rosters.failures,
      ...machines,
    ],
  };
}

async function runOffice(
  browser: Browser,
  url: string,
  manifest: OfficeManifest,
): Promise<{ summary: object; failures: string[]; emptyOffice: EmptyOffice }> {
  const proxy = new TransportProxy();
  const { page, consoleProblems, payloadBytes } = await openExport(browser, url, null, {
    throttled: true,
    prepare: (opened) => proxy.attach(opened),
  });
  const readyMs = await page
    .waitForFunction((mark) => performance.getEntriesByName(mark)[0]?.startTime, READY_MARK, {
      timeout: HOOK_TIMEOUT_MS,
    })
    .then((handle) => handle.jsonValue());
  const payload = await payloadBytes();
  const scene = await waitForHook<OfficeScene3D>(page, SCENE_HOOK);
  const fitted = await waitForHook<OfficeView>(page, OFFICE_HOOK);
  await proxy.waitForFrame((message) => message.type === SNAPSHOT_MESSAGE, 0);
  // Builds the current client's furniture catalog, which its seat and room rules read.
  await loadReferenceOffice(DIST_ROOT, null);
  const emptyOffice = await captureEmptyOffice(page);
  const shotFailures: string[] = [];
  const run = liveRun(page, proxy, scene, manifest, shotFailures, WIDE_SCREEN);
  const live = ctoFailures(await readLive3D(page), scene).map((f) => `before any agent: ${f}`);
  const seated = await seatAgents(run);
  live.push(...seated.failures, ...(await changeActivities(run, seated.ids)));
  const grown = await growTheOffice(run, seated.ids);
  const shrunk = await shrinkTheOffice(run, grown.ids);
  live.push(...grown.failures, ...shrunk.failures);
  live.push(...(await checkOverlays(run)));
  live.push(...(await emptyTheOffice(run, shrunk.ids)));
  await page.close();
  const modular = await runRostersAndMachines(browser, url, manifest);
  const failures = [
    ...consoleProblems.map((problem) => `office3d: console ${problem}`),
    ...shotFailures,
    ...roomFailures(scene, manifest).map((f) => `office3d: ${f}`),
    ...libraryFailures(scene.libraryItems, manifest).map((f) => `office3d: ${f}`),
    ...viewFailures(
      'office3d',
      {
        zoom: fitted.zoom,
        origin: [fitted.originX, fitted.originY],
        bounds: scene.frameBounds,
      },
      WIDE_SCREEN.frame,
      scene.rooms,
      { fitted: true },
    ),
    ...publishedFrameFailures('office3d', WIDE_SCREEN, fitted),
    ...bypassFailures('office3d', scene.depthBypasses, true),
    ...live.map((f) => `office3d: ${f}`),
    ...modular.failures,
  ];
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
      ...roomSummary(scene),
      triangles: scene.triangles,
      characterTriangles: { near: scene.characterTriangles, far: scene.farCharacterTriangles },
      [`trianglesWithAgents${AGENTS_ON_SCREEN}`]: seated.triangles,
      modelLoadMs: scene.modelLoadMs,
      depthBypasses: scene.depthBypasses,
      ...modular.summary,
    },
    failures,
    emptyOffice,
  };
}

/**
 * The frame time over the empty office, over the office with a room open for
 * each of FRAME_TIME_MACHINES, and with AGENTS_ON_SCREEN agents seated in
 * those same rooms (a room's five desks each), at the fitted zoom, in a
 * browser of its own that draws as fast as it can: with the LOD, held to the
 * frame budget over the empty rooms, so that the agents' own share is what
 * is measured and not the rooms they would open, or with `launchArguments`
 * turning it off, reported only. The empty office's frame is captured first.
 */
async function runFrameTime(
  url: string,
  manifest: OfficeManifest,
  label: string,
  launchArguments: string[] | null,
): Promise<{ summary: object; failures: string[]; emptyOffice: EmptyOffice }> {
  const browser = await chromium.launch({ args: [...CHROMIUM_ARGS, ...UNCAPPED_ARGS] });
  try {
    const proxy = new TransportProxy();
    const { page, consoleProblems } = await openExport(browser, url, launchArguments, {
      prepare: (opened) => proxy.attach(opened),
    });
    const scene = await waitForHook<OfficeScene3D>(page, SCENE_HOOK);
    await proxy.waitForFrame((message) => message.type === SNAPSHOT_MESSAGE, 0);
    const run = liveRun(page, proxy, scene, manifest, null, WIDE_SCREEN);
    const emptyOffice = await captureEmptyOffice(page);
    const empty = await measureFrames(page);
    run.proxy.send([floorsMessage(FRAME_TIME_MACHINES)]);
    await waitForLive3D(
      page,
      (state) => machineRooms(state).length === FRAME_TIME_MACHINES.length,
      SETTLE_TIMEOUT_MS,
      'a room open for every machine',
    );
    const emptyRooms = await measureFrames(page);
    const seated = await seatAgents(
      run,
      FRAME_TIME_MACHINES.map((machine) => machine.id),
    );
    const withAgents = await measureFrames(page);
    const failures = [...consoleProblems, ...seated.failures];
    const budgetMs = emptyRooms.medianMs * (1 + MAX_AGENTS_FRAME_SHARE);
    if (launchArguments === null && withAgents.medianMs > budgetMs) {
      failures.push(
        `${AGENTS_ON_SCREEN} agents take the median frame to ${withAgents.medianMs} ms, over ${budgetMs.toFixed(1)} ms, a third over the same rooms' empty ${emptyRooms.medianMs} ms`,
      );
    }
    return {
      summary: {
        empty,
        emptyWithTheAgentsRooms: emptyRooms,
        [`agents${AGENTS_ON_SCREEN}`]: withAgents,
        triangles: seated.triangles,
      },
      failures: failures.map((failure) => `${label}: ${failure}`),
      emptyOffice,
    };
  } finally {
    await browser.close();
  }
}

async function runScaleCheck(
  browser: Browser,
  url: string,
): Promise<{ summary: object; failures: string[] }> {
  const { page, consoleProblems } = await openExport(browser, url, ['--', '--scene=scale_check3d']);
  const view = await waitForHook<ScaleCheck3D>(page, SCALE_HOOK);
  const { frame, blurredPixels, png } = await captureFrame(page, WIDE_SCREEN);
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
  const { frame, blurredPixels, png } = await captureFrame(page, WIDE_SCREEN);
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
      ...catalogueFailures(catalogue, manifest, WIDE_SCREEN.frame),
    ],
  };
}

async function loadOcclusionCheck(
  browser: Browser,
  url: string,
): Promise<{ view: OcclusionView; cases: OcclusionCase[]; consoleProblems: string[] }> {
  const { page, consoleProblems } = await openExport(browser, url, [
    '--',
    '--scene=occlusion_check3d',
  ]);
  const view = await waitForHook<OcclusionView>(page, OCCLUSION_HOOK, OCCLUSION_TIMEOUT_MS);
  const cases = ((await page.evaluate(
    (hook) => (globalThis as unknown as PageGlobals)[hook],
    OCCLUSION_CASES_HOOK,
  )) ?? []) as OcclusionCase[];
  await page.close();
  return { view, cases, consoleProblems };
}

/** The occlusion check scene, loaded twice: the second load must draw every case as the first did. */
async function runOcclusion(
  browser: Browser,
  url: string,
): Promise<{ summary: object; failures: string[] }> {
  const first = await loadOcclusionCheck(browser, url);
  const second = await loadOcclusionCheck(browser, url);
  const report = checkOcclusion(first.view, first.cases, second.cases);
  fs.writeFileSync(OCCLUSION_IMAGE, PNG.sync.write(report.panels));
  return {
    summary: report.summary,
    failures: [
      ...[...first.consoleProblems, ...second.consoleProblems].map(
        (problem) => `console ${problem}`,
      ),
      ...report.failures,
    ].map((failure) => `occlusion: ${failure}`),
  };
}

/** The empty office's frame on one page load, and the canvas box the CTO, typing at its desk, moves in. */
interface EmptyOffice {
  png: Buffer;
  ctoBox: CanvasBox | null;
}

interface CanvasBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

async function captureEmptyOffice(page: Page): Promise<EmptyOffice> {
  const { png } = await captureFrame(page, WIDE_SCREEN);
  const { cto } = await readLive3D(page);
  if (!cto) return { png, ctoBox: null };
  const [left, right] = [Math.min(cto.head[0], cto.feet[0]), Math.max(cto.head[0], cto.feet[0])];
  return {
    png,
    ctoBox: {
      left: Math.floor((left - CTO_REACH_PX) * WIDE_SCREEN.stretch),
      top: Math.floor((cto.head[1] - CTO_REACH_PX) * WIDE_SCREEN.stretch),
      right: Math.ceil((right + CTO_REACH_PX) * WIDE_SCREEN.stretch),
      bottom: Math.ceil((cto.feet[1] + CTO_REACH_PX) * WIDE_SCREEN.stretch),
    },
  };
}

/** The empty office the same, byte for byte, on every page load that drew it, but where the CTO types. */
function repeatedOfficeFailures(first: EmptyOffice, others: EmptyOffice[]): string[] {
  const a = PNG.sync.read(first.png);
  return others.flatMap((other, index) => {
    const boxes = [first.ctoBox, other.ctoBox].filter((box) => box !== null);
    const differing = differingOutside(a, PNG.sync.read(other.png), boxes);
    return differing > 0
      ? [`office3d: ${differing} pixels of the empty office differ on load ${index + 2}`]
      : [];
  });
}

function differingOutside(a: PNG, b: PNG, boxes: CanvasBox[]): number {
  let differing = 0;
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      if (boxes.some((box) => x >= box.left && x < box.right && y >= box.top && y < box.bottom))
        continue;
      const i = (y * a.width + x) * 4;
      if (
        a.data[i] !== b.data[i] ||
        a.data[i + 1] !== b.data[i + 1] ||
        a.data[i + 2] !== b.data[i + 2]
      )
        differing++;
    }
  }
  return differing;
}

/**
 * The office filling pages of every shape: loaded at the first of
 * FILL_SCREENS with twenty agents seated, then resized to each next one. At
 * each the page must draw the frame aspect `expand` gives it, the camera fit
 * the office in it again, no canvas edge be a black bar and the Connections
 * button stand as far from the page's bottom-left corner as in the first.
 * How many office pixels the button covers is reported.
 */
async function runFill(
  browser: Browser,
  url: string,
  manifest: OfficeManifest,
): Promise<{ summary: object[]; failures: string[] }> {
  const proxy = new TransportProxy();
  const first = FILL_SCREENS[0].screen;
  const { page, consoleProblems } = await openExport(browser, `${url}?token=${CHECK_TOKEN}`, null, {
    screen: first,
    prepare: (opened) => proxy.attach(opened),
  });
  const scene = await waitForHook<OfficeScene3D>(page, SCENE_HOOK);
  await proxy.waitForFrame((message) => message.type === SNAPSHOT_MESSAGE, 0);
  // Builds the current client's furniture catalog, which its seat and room rules read.
  await loadReferenceOffice(DIST_ROOT, null);
  const seated = await seatAgents(liveRun(page, proxy, scene, manifest, null, first));
  const failures = [...consoleProblems.map((problem) => `console ${problem}`), ...seated.failures];
  const summary: object[] = [];
  let inset: [number, number] | null = null;
  for (const { screen, image } of FILL_SCREENS) {
    const label = describeScreen(screen);
    if (screen !== first) await resizePage(page, screen);
    const view = await viewInFrame(page, screen);
    if (!view) {
      const published = await page.evaluate(
        (hook) => (globalThis as unknown as PageGlobals)[hook] as OfficeView,
        OFFICE_HOOK,
      );
      failures.push(...publishedFrameFailures(label, screen, published));
      continue;
    }
    const state = await readLive3D(page);
    failures.push(
      ...viewFailures(label, viewOf(state), screen.frame, state.rooms, { fitted: true }),
    );
    const png = await page.locator('canvas').screenshot();
    failures.push(...barFailures(label, screen, PNG.sync.read(png)));
    if (image) fs.writeFileSync(path.join(IMAGE_DIR, image), png);
    const button = await page.getByRole('button', { name: CONNECTIONS_BUTTON }).boundingBox();
    let coveredOfficePx: number | null = null;
    if (!button) {
      failures.push(`${label}: the tokened page shows no Connections button`);
    } else {
      const offset: [number, number] = [
        button.x,
        screen.viewport.height - button.y - button.height,
      ];
      inset ??= offset;
      if (offset[0] !== inset[0] || offset[1] !== inset[1])
        failures.push(
          `${label}: the Connections button stands (${offset}) px from the page's bottom-left corner, not (${inset})`,
        );
      const bare = await page.locator('canvas').screenshot({ style: HIDE_BUTTONS_STYLE });
      coveredOfficePx = officePixelsIn(PNG.sync.read(bare), button);
    }
    summary.push({
      page: label,
      stretch: screen.stretch,
      zoom: state.zoom,
      origin: state.origin,
      frameBounds: state.frameBounds,
      connectionsButton: button,
      coveredOfficePx,
      image,
    });
  }
  await page.close();
  return { summary, failures: failures.map((failure) => `fill: ${failure}`) };
}

/** The office's view once the page published the frame `screen` gives it and drew two more frames, or null. */
async function viewInFrame(page: Page, screen: Screen): Promise<OfficeView | null> {
  try {
    const view = await page
      .waitForFunction(
        ({ hook, width, height }) => {
          const published = (globalThis as unknown as PageGlobals)[hook] as OfficeView | undefined;
          return published?.frameWidth === width && published.frameHeight === height
            ? published
            : null;
        },
        { hook: OFFICE_HOOK, ...screen.frame },
        { timeout: HOOK_TIMEOUT_MS },
      )
      .then((handle) => handle.jsonValue() as Promise<OfficeView>);
    await nextFrames(page);
    return view;
  } catch {
    return null;
  }
}

/** Pixels of `box` (page px) in `shot` that are not the backdrop: the office under it. */
function officePixelsIn(
  shot: PNG,
  box: { x: number; y: number; width: number; height: number },
): number {
  let count = 0;
  for (let y = Math.floor(box.y); y < Math.ceil(box.y + box.height); y++) {
    for (let x = Math.floor(box.x); x < Math.ceil(box.x + box.width); x++) {
      const i = (y * shot.width + x) * 4;
      if (BACKDROP_RGB.some((value, k) => shot.data[i + k] !== value)) count++;
    }
  }
  return count;
}

/**
 * The page booted on a server whose snapshot already holds every agent, as
 * the deployed office boots: the boot record, the handshake and the settled
 * office held to `checkBoot`.
 */
async function runBoot(browser: Browser): Promise<{ summary: object; failures: string[] }> {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-godot-office3d-boot-'));
  const sessions = new OmpSessions(home);
  const folders = Array.from({ length: BOOT_AGENTS }, (_, i) => `${BOOT_FOLDER_PREFIX}${i}`);
  const workingFolder = folders[folders.length - 1];
  for (const folder of folders) sessions.start(folder);
  let server: ChildProcess | undefined;
  try {
    const port = await freePort();
    server = await startServer(port, home);
    const serverUrl = `http://127.0.0.1:${port}`;
    await waitForServerRoster(serverUrl, (roster) => roster.agents.length === folders.length);
    for (const folder of folders) if (folder !== workingFolder) sessions.endTurn(folder);
    await waitForServerRoster(serverUrl, (roster) => roster.done.length === folders.length - 1);
    const proxy = new TransportProxy();
    const { page, consoleProblems } = await openExport(browser, `${serverUrl}${ROUTE}`, null, {
      prepare: (opened) => proxy.attach(opened),
    });
    const record = await waitForHook<BootRecord>(page, BOOT_HOOK);
    const rosterMarkMs = await page.evaluate(
      (mark) => performance.getEntriesByName(mark)[0]?.startTime ?? null,
      ROSTER_MARK,
    );
    const scene = await waitForHook<OfficeScene3D>(page, SCENE_HOOK);
    const failures = await checkBoot({
      page,
      proxy,
      scene,
      record,
      agents: folders.length,
      workingFolder,
    });
    await page.close();
    failures.push(...consoleProblems.map((problem) => `boot: console ${problem}`));
    if (rosterMarkMs === null) failures.push(`boot: the page was never marked ${ROSTER_MARK}`);
    return {
      summary: {
        agents: folders.length,
        ...record,
        rosterMarkMs: rosterMarkMs === null ? null : Math.round(rosterMarkMs),
      },
      failures,
    };
  } finally {
    server?.kill();
    fs.rmSync(home, { recursive: true, force: true });
  }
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
    const frameTime = await runFrameTime(url, manifest, 'frame time', null);
    const frameTimeWithoutLod = await runFrameTime(url, manifest, 'frame time without LOD', [
      '--',
      '--scene=office3d',
      NO_LOD_ARGUMENT,
    ]);
    const scale = await runScaleCheck(browser, url);
    const catalogue = await runCatalogue(browser, url, manifest);
    const occlusion = await runOcclusion(browser, url);
    const fill = await runFill(browser, url, manifest);
    const boot = await runBoot(browser);
    console.log(
      JSON.stringify(
        {
          proof: proof.results,
          office3d: office.summary,
          frameTimeMs: { lod: frameTime.summary, withoutLod: frameTimeWithoutLod.summary },
          scale: scale.summary,
          catalogue: catalogue.summary,
          occlusion: occlusion.summary,
          fill: fill.summary,
          boot: boot.summary,
        },
        null,
        2,
      ),
    );
    const written = [
      PROOF_IMAGE,
      OFFICE_IMAGE,
      ...ROSTER_SIZES.map((size) => path.join(IMAGE_DIR, rosterImage(size))),
      ...ICON_ZOOMS.map((zoom) => path.join(IMAGE_DIR, iconImage(zoom))),
      ...[PLAN_IMAGE, PLAN_OVERFLOW_IMAGE, MACHINES_IMAGE].map((image) =>
        path.join(IMAGE_DIR, image),
      ),
      SCALE_IMAGE,
      CATALOGUE_IMAGE,
      OCCLUSION_IMAGE,
      ...FILL_SCREENS.flatMap(({ image }) => (image ? [path.join(IMAGE_DIR, image)] : [])),
    ].map((image) => path.relative(REPO_ROOT, image));
    console.log(`[godot:office3d] wrote ${written.join(', ')}`);
    const failures = [
      ...proof.failures,
      ...office.failures,
      ...frameTime.failures,
      ...frameTimeWithoutLod.failures,
      ...scale.failures,
      ...catalogue.failures,
      ...occlusion.failures,
      ...fill.failures,
      ...repeatedOfficeFailures(office.emptyOffice, [
        frameTime.emptyOffice,
        frameTimeWithoutLod.emptyOffice,
      ]),
      ...boot.failures,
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
