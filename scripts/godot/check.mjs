#!/usr/bin/env -S npx tsx
/**
 * `npm run godot:check`: loads the built Godot export through the real server
 * in Chromium and fails unless the 3D office it serves by default stays
 * inside its budget (no console error or warning, every response
 * compressed, the payload and first frame under their limits) and keeps the
 * 2D grid: its floor, at every view, must land on the 32 × 16 diamonds
 * worldCheck lays out, pixel for pixel, and every furniture model must fill
 * its manifest item's footprint up to its heightZ. Its characters must sit on
 * every seat, play every animation and walk in all eight directions as
 * modelCastCheck works them out, follow live agents through /ws as liveCheck
 * requires, show their overlays and the quota jars as overlayCheck requires,
 * and wander and walk back to their seats as wanderCheck requires.
 * The 2D office, kept at `?scene=2d` as the rollback, must still draw the
 * same office as the current client: every frame it shows, at the fitted
 * view, at each zoom step and panned to the office edges, must equal the
 * current client's office rasterised by loadReferenceOffice, every office
 * pixel a whole block of screen pixels, its characters, live agents and
 * overlays as castCheck, liveCheck and overlayCheck require, frames included.
 * Needs `npm run build` and `npm run godot:export` first.
 */
import fs from 'node:fs';
import path from 'node:path';

import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

import { checkAnimations, checkSeats, checkWalk, withDistinctSeatHeights } from './castCheck.js';
import { everyFurnitureLayout } from './everyFurnitureLayout.mjs';
import {
  BROWSER_VIEWPORT,
  checkWheelBurst,
  CHROMIUM_ARGS,
  CLEAR_COLOR,
  CLI,
  defaultLayoutFile,
  DIST_ROOT,
  drag,
  draggedView,
  edgeView,
  EXPORT_DIR,
  FAR_DRAG_PX,
  fittedView,
  GODOT_FRAME,
  GODOT_ZOOM_MAX,
  GODOT_ZOOM_MIN,
  lateConsoleFailures,
  MANIFEST,
  ODD_DRAG_PX,
  openOffice,
  readView,
  REPO_ROOT,
  ROUTE_2D,
  sameView,
  settledView,
  STRETCH,
  withServer,
  zoomedView,
} from './harness.mjs';
import { checkLiveState, planLiveOffice, prepareLiveHome } from './liveCheck.js';
import { checkOffice3d } from './office3dCheck.mjs';
import { loadReferenceOffice } from './officeReference.js';
import { OmpSessions } from './ompSessions.js';
import { TransportProxy } from './transportProxy.js';

/** Where a frame that differs from the current client's is saved, one directory per view. */
const FRAMES_DIR = path.join(REPO_ROOT, 'test-results', 'godot-check');
/** Each translucent blend rounds once in WebGL and once in the reference, and two can stack. Opaque pixels match exactly. */
const CHANNEL_TOLERANCE = 2;

/**
 * Compares the canvas with the reference office holding `characters` at
 * `view`. Every Godot frame pixel must be one uniform STRETCH × STRETCH block
 * on screen (no filtering, no half-pixel offset) and equal the reference,
 * within CHANNEL_TOLERANCE only where the reference's top layer is translucent.
 */
async function compareFrame(page, reference, view, label, characters = []) {
  const shot = PNG.sync.read(await page.locator('canvas').screenshot());
  if (shot.width !== BROWSER_VIEWPORT.width || shot.height !== BROWSER_VIEWPORT.height) {
    return [
      `${label}: the canvas is ${shot.width} × ${shot.height}, not ${BROWSER_VIEWPORT.width} × ${BROWSER_VIEWPORT.height}`,
    ];
  }
  const expected = reference.render(
    { ...view, ...GODOT_FRAME, background: CLEAR_COLOR },
    characters,
  );
  let blurred = 0;
  let mismatched = 0;
  const actual = new PNG(GODOT_FRAME);
  for (let y = 0; y < GODOT_FRAME.height; y++) {
    for (let x = 0; x < GODOT_FRAME.width; x++) {
      const corner = (y * STRETCH * shot.width + x * STRETCH) * 4;
      for (let dy = 0; dy < STRETCH; dy++) {
        for (let dx = 0; dx < STRETCH; dx++) {
          const i = ((y * STRETCH + dy) * shot.width + x * STRETCH + dx) * 4;
          if ([0, 1, 2].some((k) => shot.data[i + k] !== shot.data[corner + k])) blurred++;
        }
      }
      const j = (y * GODOT_FRAME.width + x) * 4;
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
    `[godot:check] ${label}: zoom ${view.zoom}, origin (${view.offsetX}, ${view.offsetY}), ${mismatched} pixels off the current client, ${blurred} blurred`,
  );
  if (mismatched === 0 && blurred === 0) return [];
  const dir = path.join(FRAMES_DIR, label.replaceAll(/[^\w-]+/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const want = new PNG(GODOT_FRAME);
  want.data.set(expected.data);
  fs.writeFileSync(path.join(dir, 'godot.png'), PNG.sync.write(actual));
  fs.writeFileSync(path.join(dir, 'current-client.png'), PNG.sync.write(want));
  return [
    `${label}: ${mismatched} pixels differ from the current client and ${blurred} screen pixels are blurred (frames in ${dir})`,
  ];
}

/** Drags the office as far as it goes in each diagonal and compares every edge view, with `characters` in the office. */
async function checkEdges(page, reference, layout, zoom, label, characters = []) {
  const failures = [];
  for (const direction of [
    { x: 1, y: 1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 },
    { x: 1, y: -1 },
  ]) {
    const expected = edgeView(layout, zoom, direction);
    const name = `${label} dragged to (${direction.x}, ${direction.y})`;
    await drag(page, direction.x * FAR_DRAG_PX, direction.y * FAR_DRAG_PX);
    try {
      const view = await settledView(
        page,
        (v) => sameView(v, expected),
        `${name}, expected ${JSON.stringify(expected)}`,
      );
      failures.push(...(await compareFrame(page, reference, view, name, characters)));
    } catch (error) {
      failures.push(error.message);
    }
  }
  return failures;
}

async function checkFit(page, reference, layout, label) {
  const expected = fittedView(layout);
  try {
    const view = await settledView(
      page,
      (v) => sameView(v, expected),
      `${label} fit, expected ${JSON.stringify(expected)}`,
    );
    return compareFrame(page, reference, view, `${label} fitted`);
  } catch (error) {
    return [error.message];
  }
}

/**
 * Wheels in one notch at a time to the deepest zoom and back out, comparing
 * every step. The cursor sits off the frame centre, where zooming around it
 * and zooming around the centre give different views.
 */
async function checkZoomSteps(page, reference, layout) {
  const failures = [];
  const anchor = { x: BROWSER_VIEWPORT.width / 4, y: BROWSER_VIEWPORT.height / 4 };
  let view = await readView(page);
  if (view === null) return ['wheel: Godot never published its view'];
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
      const label = `wheel ${direction < 0 ? 'in' : 'out'} to zoom ${view.zoom}`;
      const zoomed = zoomedView(layout, before, anchor, before.zoom - direction);
      if (!sameView(view, zoomed)) {
        failures.push(
          `${label}: one notch from ${JSON.stringify(before)} gave ${JSON.stringify(view)}, expected ${JSON.stringify(zoomed)}`,
        );
      }
      failures.push(...(await compareFrame(page, reference, view, label)));
      if (direction < 0 && view.zoom > before.zoom) {
        failures.push(
          ...(await checkEdges(page, reference, layout, view.zoom, `zoom ${view.zoom}`)),
        );
        const cornered = await readView(page);
        const expected = draggedView(layout, cornered, ODD_DRAG_PX, ODD_DRAG_PX);
        const name = `zoom ${view.zoom} after a ${ODD_DRAG_PX} px drag`;
        await drag(page, ODD_DRAG_PX, ODD_DRAG_PX);
        try {
          const dragged = await settledView(
            page,
            (v) => sameView(v, expected),
            `${name}, expected ${JSON.stringify(expected)}`,
          );
          failures.push(...(await compareFrame(page, reference, dragged, name)));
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
        `wheeling ${direction < 0 ? 'in' : 'out'} stopped at zoom ${view.zoom}, not ${limit}`,
      );
    }
  }
  failures.push(...(await checkWheelBurst(page, layout, anchor)));
  return failures;
}

async function checkDefaultLayout(browser) {
  return withServer(null, ROUTE_2D, async (url) => {
    const office = await openOffice(browser, url, { throttled: false });
    const reference = await loadReferenceOffice(DIST_ROOT, null);
    const layout = JSON.parse(fs.readFileSync(defaultLayoutFile(), 'utf8'));
    const failures = [
      ...office.consoleProblems.map((problem) => `console ${problem}`),
      ...(await checkFit(office.page, reference, layout, 'default layout')),
      ...(await checkZoomSteps(office.page, reference, layout)),
      ...lateConsoleFailures(office),
    ];
    await office.page.close();
    return [...failures, ...(await checkDefaultCast(browser, url, reference, layout))];
  });
}

/** Compares the canvas with `reference` holding the characters given, once the view is the fitted one. */
function compareAtFittedView(page, reference, layout) {
  const fitted = fittedView(layout);
  return async (label, characters) => {
    const view = await readView(page);
    if (!view || !sameView(view, fitted)) {
      return [`${label}: the view is ${JSON.stringify(view)}, not ${JSON.stringify(fitted)}`];
    }
    return compareFrame(page, reference, view, label, characters);
  };
}

/** Characters in the default layout, on a second page left at the fitted view, where the whole office shows. */
async function checkDefaultCast(browser, url, reference, layout) {
  const office = await openOffice(browser, url, { throttled: false });
  const check = {
    page: office.page,
    manifest: JSON.parse(fs.readFileSync(MANIFEST, 'utf8')),
    layout: reference.layout,
    compare: compareAtFittedView(office.page, reference, layout),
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
    ROUTE_2D,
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
        compare: compareAtFittedView(office.page, reference, plan.layout),
        compareView: async (label, characters) => {
          const view = await readView(office.page);
          if (!view) return [`${label}: Godot never published its view`];
          return compareFrame(office.page, reference, view, label, characters);
        },
        render: (view, characters) =>
          reference.render({ ...view, ...GODOT_FRAME, background: CLEAR_COLOR }, characters),
        readView: () => readView(office.page),
        viewport: { ...BROWSER_VIEWPORT, stretch: STRETCH },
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
  return withServer(layout, ROUTE_2D, async (url) => {
    const office = await openOffice(browser, url, { throttled: false, manifest });
    const reference = await loadReferenceOffice(DIST_ROOT, layout);
    const failures = office.consoleProblems.map((problem) => `console ${problem}`);
    if (reference.unknownFurniture.length > 0) {
      failures.push(`the current client's catalog lacks ${reference.unknownFurniture.join(', ')}`);
    }
    failures.push(...(await checkFit(office.page, reference, layout, 'every furniture')));
    failures.push(...(await checkEdges(office.page, reference, layout, 1, 'every furniture')));
    const check = {
      page: office.page,
      manifest,
      layout: reference.layout,
      compare: (label, characters) =>
        checkEdges(office.page, reference, layout, 1, label, characters),
    };
    failures.push(...(await checkSeats(check, 'every furniture')));
    failures.push(...lateConsoleFailures(office));
    return failures;
  });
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
    ...(await checkOffice3d(browser)),
    ...(await checkDefaultLayout(browser)),
    ...(await checkEveryFurniture(browser)),
    ...(await checkLive(browser)),
  ];
} finally {
  await browser.close();
}
if (failures.length > 0) {
  for (const failure of failures) console.error(`[godot:check] FAIL ${failure}`);
  process.exit(1);
}
console.log('[godot:check] OK');
