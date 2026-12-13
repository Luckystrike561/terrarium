/**
 * The 3D office's part of `npm run godot:check`, the office the export opens
 * by default. The budget is measured on it: no console error or warning,
 * every response compressed, payload and first frame under their limits.
 * Its picture is held to what the 3D office keeps of the 2D one rather than
 * to the current client's pixels: the floor lands on the 2D grid at every
 * view (a 3 × 3 floor on the 32 × 16 diamonds at zoom 1, and the whole office
 * at its fitted view, at each zoom step and dragged to its edges), and every
 * furniture model fills its manifest item, in every variant of every item.
 * Its characters sit, play and walk as modelCastCheck works them out, its
 * live agents and overlays pass liveCheck and overlayCheck on their state
 * and their overlay pixels, and a done agent wanders and walks back to its
 * seat as wanderCheck requires.
 */
import fs from 'node:fs';

import { withDistinctSeatHeights } from './castCheck.js';
import { everyFurnitureLayout } from './everyFurnitureLayout.mjs';
import {
  BROWSER_VIEWPORT,
  budgetFailures,
  defaultLayoutFile,
  DIST_ROOT,
  drag,
  edgeView,
  FAR_DRAG_PX,
  fittedView,
  GODOT_FRAME,
  GODOT_ZOOM_MAX,
  GODOT_ZOOM_MIN,
  lateConsoleFailures,
  MANIFEST,
  openOffice,
  readView,
  ROUTE_3D,
  sameView,
  settledView,
  STRETCH,
  transfersOf,
  withServer,
  zoomedView,
} from './harness.mjs';
import { checkLiveState, planLiveOffice, prepareLiveHome } from './liveCheck.js';
import { checkModelAnimations, checkModelSeats, checkModelWalk } from './modelCastCheck.js';
import { loadReferenceOffice } from './officeReference.js';
import { OmpSessions } from './ompSessions.js';
import { TransportProxy } from './transportProxy.js';
import { checkWander } from './wanderCheck.js';
import { checkFurniture, checkGrid, sendWorldCommand } from './worldCheck.js';

const FRAME = { ...GODOT_FRAME, stretch: STRETCH };
/** A floor of 3 × 3 tiles and nothing else. */
const GRID_PROOF_SIZE = 3;
const GRID_PROOF_FLOOR = 1;
const WANDER_FOLDER = 'wanderer';
/** The 3D office has no reference canvas: its geometry is held by the grid and furniture checks instead. */
const NO_REFERENCE_CANVAS = async () => [];

export async function checkOffice3d(browser) {
  return [
    ...(await checkDefaultOffice(browser)),
    ...(await checkGridProof(browser)),
    ...(await checkEveryFurniture(browser)),
    ...(await checkLive(browser)),
    ...(await checkWandering(browser)),
  ];
}

/** The budget, the furniture and the grid at every view of the default layout, then its characters on a second page. */
async function checkDefaultOffice(browser) {
  // The seat and walk plans read the furniture catalog the reference loads.
  await loadReferenceOffice(DIST_ROOT, null);
  return withServer(null, ROUTE_3D, async (url) => {
    const office = await openOffice(browser, url, { throttled: true });
    const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    const layout = JSON.parse(fs.readFileSync(defaultLayoutFile(), 'utf8'));
    const failures = [
      ...budgetFailures({ ...office, transfers: await transfersOf(office.responses) }),
      ...(await checkFurniture(office.page, manifest, layout, '3D default layout')),
      ...(await checkGridViews(office.page, layout, '3D default layout')),
      ...lateConsoleFailures(office),
    ];
    await office.page.close();
    const castPage = await openOffice(browser, url, { throttled: false });
    const check = { page: castPage.page, manifest, layout };
    failures.push(...castPage.consoleProblems.map((problem) => `console ${problem}`));
    failures.push(...(await checkModelSeats(check, 'default layout')));
    failures.push(...(await checkModelAnimations(check)));
    failures.push(...(await checkModelWalk(check)));
    failures.push(...lateConsoleFailures(castPage));
    await castPage.page.close();
    return failures;
  });
}

/**
 * The floor alone at the fitted view, at each wheel step in to the deepest
 * zoom, dragged to each edge there and back out to zoom 1: every view the
 * camera's rules give, each on the 2D grid.
 */
async function checkGridViews(page, layout, label) {
  await sendWorldCommand(page, { op: 'grid' });
  const failures = [];
  const fitted = fittedView(layout);
  try {
    const view = await settledView(
      page,
      (v) => sameView(v, fitted),
      `${label} fit, expected ${JSON.stringify(fitted)}`,
    );
    failures.push(...(await checkGrid(page, layout, view, FRAME, `${label} grid, fitted`, true)));
  } catch (error) {
    failures.push(error.message);
  }
  const anchor = { x: BROWSER_VIEWPORT.width / 4, y: BROWSER_VIEWPORT.height / 4 };
  for (const direction of [-1, 1]) {
    for (let view = await readView(page); ;) {
      const target = view.zoom - direction;
      if (target < GODOT_ZOOM_MIN || target > GODOT_ZOOM_MAX) break;
      const expected = zoomedView(layout, view, anchor, target);
      await page.mouse.move(anchor.x, anchor.y);
      await page.mouse.wheel(0, direction * 100);
      try {
        view = await settledView(
          page,
          (v) => sameView(v, expected),
          `${label} wheel to zoom ${target}, expected ${JSON.stringify(expected)}`,
        );
      } catch (error) {
        failures.push(error.message);
        break;
      }
      failures.push(
        ...(await checkGrid(page, layout, view, FRAME, `${label} grid, zoom ${target}`)),
      );
      if (target === GODOT_ZOOM_MAX)
        failures.push(...(await checkGridEdges(page, layout, target, label)));
      await page.waitForTimeout(200);
      view = await readView(page);
    }
  }
  await sendWorldCommand(page, { op: 'office' });
  return failures;
}

async function checkGridEdges(page, layout, zoom, label) {
  const failures = [];
  for (const direction of [
    { x: 1, y: 1 },
    { x: -1, y: 1 },
    { x: -1, y: -1 },
    { x: 1, y: -1 },
  ]) {
    const expected = edgeView(layout, zoom, direction);
    const name = `${label} grid, zoom ${zoom} dragged to (${direction.x}, ${direction.y})`;
    await drag(page, direction.x * FAR_DRAG_PX, direction.y * FAR_DRAG_PX);
    try {
      const view = await settledView(
        page,
        (v) => sameView(v, expected),
        `${name}, expected ${JSON.stringify(expected)}`,
      );
      failures.push(...(await checkGrid(page, layout, view, FRAME, name)));
    } catch (error) {
      failures.push(error.message);
    }
  }
  return failures;
}

/** A 3 × 3 floor, fitted at the deepest zoom, then wheeled out to zoom 1, where it must land on the 32 × 16 diamonds. */
async function checkGridProof(browser) {
  const tiles = GRID_PROOF_SIZE * GRID_PROOF_SIZE;
  const layout = {
    version: 1,
    cols: GRID_PROOF_SIZE,
    rows: GRID_PROOF_SIZE,
    layoutRevision: 1,
    tiles: new Array(tiles).fill(GRID_PROOF_FLOOR),
    tileColors: new Array(tiles).fill({ h: 0, s: 0, b: 0, c: 0 }),
    furniture: [],
  };
  return withServer(layout, ROUTE_3D, async (url) => {
    const office = await openOffice(browser, url, { throttled: false });
    const failures = office.consoleProblems.map((problem) => `console ${problem}`);
    failures.push(...(await checkGridViews(office.page, layout, '3D 3 × 3 floor')));
    failures.push(...lateConsoleFailures(office));
    await office.page.close();
    return failures;
  });
}

/**
 * Every furniture frame of the manifest placed, so every model in every
 * orientation and state must fill its item, then a sitter on every seat. The
 * page reads a manifest giving each sittable item its own seat height.
 */
async function checkEveryFurniture(browser) {
  const builtManifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const manifest = withDistinctSeatHeights(builtManifest);
  const layout = everyFurnitureLayout(builtManifest);
  await loadReferenceOffice(DIST_ROOT, layout);
  return withServer(layout, ROUTE_3D, async (url) => {
    const office = await openOffice(browser, url, { throttled: false, manifest });
    const failures = office.consoleProblems.map((problem) => `console ${problem}`);
    failures.push(
      ...(await checkFurniture(office.page, builtManifest, layout, '3D every furniture')),
    );
    failures.push(
      ...(await checkModelSeats({ page: office.page, manifest, layout }, 'every furniture')),
    );
    failures.push(...lateConsoleFailures(office));
    await office.page.close();
    return failures;
  });
}

/** The live check of the 2D office, on the 3D one, its wander off so characters stay where the rules put them. */
async function checkLive(browser) {
  // The seat rules the plan is drawn from read the furniture catalog the reference loads.
  await loadReferenceOffice(DIST_ROOT, null);
  const plan = planLiveOffice(JSON.parse(fs.readFileSync(defaultLayoutFile(), 'utf8')));
  return withServer(
    plan.layout,
    ROUTE_3D,
    async (url, home) => {
      const proxy = new TransportProxy();
      const office = await openOffice(browser, url, {
        throttled: false,
        prepare: (page) => proxy.attach(page),
      });
      await sendWorldCommand(office.page, { op: 'wander', enabled: false });
      const check = {
        page: office.page,
        proxy,
        sessions: new OmpSessions(home),
        manifest: JSON.parse(fs.readFileSync(MANIFEST, 'utf8')),
        plan,
        serverUrl: url,
        compare: NO_REFERENCE_CANVAS,
        compareView: NO_REFERENCE_CANVAS,
        render: null,
        readView: () => readView(office.page),
        viewport: { ...BROWSER_VIEWPORT, stretch: STRETCH },
      };
      const failures = office.consoleProblems.map((problem) => `console ${problem}`);
      failures.push(...(await checkLiveState(check)).map((failure) => `3D ${failure}`));
      failures.push(...lateConsoleFailures(office));
      await office.page.close();
      return failures;
    },
    (home) => prepareLiveHome(home, plan),
  );
}

/** One live agent, done and working again, its character wandering and walking back to its seat. */
async function checkWandering(browser) {
  return withServer(
    null,
    ROUTE_3D,
    async (url, home) => {
      const office = await openOffice(browser, url, { throttled: false });
      const failures = office.consoleProblems.map((problem) => `console ${problem}`);
      failures.push(
        ...(await checkWander({
          page: office.page,
          sessions: new OmpSessions(home),
          folder: WANDER_FOLDER,
        })),
      );
      failures.push(...lateConsoleFailures(office));
      await office.page.close();
      return failures;
    },
    (home) => new OmpSessions(home).start(WANDER_FOLDER),
  );
}
