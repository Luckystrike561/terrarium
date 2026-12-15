/**
 * The occlusion check's pixel work (`occlusion_check3d.gd`): from each case's
 * two flat renders, the worker drawn alone and the worker drawn with the
 * furniture, which of the worker's pixels the furniture covers and with which
 * part, and whether that is what the case must show. Nothing here knows a
 * draw order: the depth buffer decided every pixel, and the flat colours only
 * say which part of an item won it.
 */
import { PNG } from 'pngjs';

import { panelGrid } from './gridProof.js';

type Rgb = readonly [number, number, number];

/** The flat colours `occlusion_check3d.gd` draws in. */
export interface OcclusionColors {
  background: Rgb;
  worker: Rgb;
  seatNear: Rgb;
  seatFar: Rgb;
  backNear: Rgb;
  backFar: Rgb;
}

/** `SceneStats3D.depth_bypasses`: what could decide what covers what other than the depth buffer. */
export interface DepthBypasses {
  ordered: string[];
  blended: string[];
}

/** `occlusion_check3d.gd`'s VIEW_HOOK. */
export interface OcclusionView {
  zoom: number;
  shiftPx: [number, number];
  cases: number;
  colors: OcclusionColors;
  depthBypasses: DepthBypasses;
}

/** One case of `occlusion_check3d.gd`'s CASES_HOOK, its renders as base64 PNGs. */
export interface OcclusionCase {
  kind: 'standing' | 'seated' | 'walk' | 'shifted' | 'fading';
  item: string;
  orientation: string;
  place: string;
  /** Standing: diagonally behind the seat rather than in front of it. */
  isFarther?: boolean;
  /** Seated: on an item whose model rises above its seat. */
  hasBack?: boolean;
  /** Seated: facing the camera's side. */
  facesCamera?: boolean;
  step?: number;
  /** Fading: how much of the worker is drawn. */
  opacity?: number;
  rootPx: [number, number];
  shaded: string;
  alone: string;
  flat: string;
}

/** The worker's frame pixels in one case, as the flat renders classify them. */
export interface Coverage {
  /** Drawn alone. */
  silhouette: number;
  /** Covered by an item's seat or anything of it no higher than the seat. */
  bySeat: number;
  /** Covered by what rises above an item's seat: its back and arms. */
  byBack: number;
  /** Covered by a part of an item farther from the camera than the worker's root. */
  fromBehind: number;
  /** In neither flat render's colours, or the worker's alone and the background's with the furniture. */
  stray: number;
  /** 1 where the worker is drawn alone. */
  silhouetteMask: Uint8Array;
  /** 1 where the worker is drawn alone and covered with the furniture. */
  hiddenMask: Uint8Array;
}

interface CaseCoverage {
  entry: OcclusionCase;
  coverage: Coverage;
}

/** What the check found in one page load and the cases of a second one. */
export interface OcclusionReport {
  summary: object;
  failures: string[];
  panels: PNG;
}

const RENDERS = ['shaded', 'alone', 'flat'] as const;
const PARTS = ['background', 'worker', 'seatNear', 'seatFar', 'backNear', 'backFar'] as const;
type Part = (typeof PARTS)[number];
const SEAT_PARTS: ReadonlySet<Part> = new Set(['seatNear', 'seatFar']);
const BACK_PARTS: ReadonlySet<Part> = new Set(['backNear', 'backFar']);
const FAR_PARTS: ReadonlySet<Part> = new Set(['seatFar', 'backFar']);
/** The office's glass partitions: the room's only surfaces drawn blended, by design. */
const GLASS_PARTS = ['partition_glass', 'partition_highlights'];
/**
 * A sort-based renderer moves the worker in front of the desk, or behind it,
 * all at once: every pixel of it the desk covers flips in one step. Under the
 * depth buffer a tenth of a tile's step flips at most the pixels along the
 * desk's edges, so no step may flip more than this share of the most the
 * desk ever hides.
 */
const MAX_FLIP_SHARE = 0.25;
/**
 * The view moved by whole pixels must move the image by them too. Moving the
 * camera rounds its position in the last bit of a float, which can hand a
 * pixel whose centre lies that close to a triangle's edge to the triangle
 * beside it: allowed for one pixel in this many compared. A view between
 * pixels would move every edge, thousands of pixels.
 */
const PIXELS_PER_ROUNDED_EDGE = 100_000;

/** The cases the docs show in their first row, as kind, item, orientation and place. */
const PANEL_CASES: [OcclusionCase['kind'], string, string, string][] = [
  ['standing', 'CUSHIONED_CHAIR', 'front', 'behind seat 0'],
  ['standing', 'CUSHIONED_CHAIR', 'front', 'in front of seat 0'],
  ['seated', 'CUSHIONED_CHAIR', 'back', 'seat 0'],
  ['seated', 'CUSHIONED_CHAIR', 'front', 'seat 0'],
  ['seated', 'SOFA', 'back', 'seat 0'],
  ['fading', 'CUSHIONED_CHAIR', 'front', 'in front of seat 0'],
];
/** The desk walk's steps the docs show in their second row. */
const PANEL_WALK_STEPS = [0, 8, 16, 24, 40, 50, 60];
const PANEL_CROP_PX = { width: 120, height: 170 } as const;
/** How far below the worker's root the crop's bottom edge sits, in frame px: room for the chair it stands behind. */
const PANEL_ROOT_MARGIN_PX = 50;
const PANEL_SCALE = 2;
const PANEL_BACKDROP_RGBA = [41, 41, 48, 255] as const;
const PANEL_COLORS: Record<'furniture' | 'worker' | 'byBack' | 'bySeat', readonly number[]> = {
  furniture: [118, 118, 130, 255],
  worker: [242, 242, 242, 255],
  byBack: [255, 0, 255, 255],
  bySeat: [255, 150, 30, 255],
};

function decodeRender(base64: string): PNG {
  return PNG.sync.read(Buffer.from(base64, 'base64'));
}

function partAt(png: PNG, pixel: number, colors: OcclusionColors): Part | null {
  const i = pixel * 4;
  return (
    PARTS.find((part) => {
      const [r, g, b] = colors[part];
      return png.data[i] === r && png.data[i + 1] === g && png.data[i + 2] === b;
    }) ?? null
  );
}

function sameRgb(a: PNG, i: number, b: PNG, j: number): boolean {
  return (
    a.data[i] === b.data[j] && a.data[i + 1] === b.data[j + 1] && a.data[i + 2] === b.data[j + 2]
  );
}

/** Pixels whose colour differs between two renders of the same size. */
export function differingPixels(a: PNG, b: PNG): number {
  let differing = 0;
  for (let i = 0; i < a.data.length; i += 4) if (!sameRgb(a, i, b, i)) differing++;
  return differing;
}

function coverageOf(entry: OcclusionCase, colors: OcclusionColors): Coverage {
  const alone = decodeRender(entry.alone);
  const flat = decodeRender(entry.flat);
  const pixels = alone.width * alone.height;
  const coverage: Coverage = {
    silhouette: 0,
    bySeat: 0,
    byBack: 0,
    fromBehind: 0,
    stray: 0,
    silhouetteMask: new Uint8Array(pixels),
    hiddenMask: new Uint8Array(pixels),
  };
  for (let pixel = 0; pixel < pixels; pixel++) {
    const drawnAlone = partAt(alone, pixel, colors);
    const drawnWith = partAt(flat, pixel, colors);
    if (drawnAlone !== 'background' && drawnAlone !== 'worker') coverage.stray++;
    if (drawnWith === null) coverage.stray++;
    if (drawnAlone !== 'worker' || drawnWith === null) continue;
    coverage.silhouette++;
    coverage.silhouetteMask[pixel] = 1;
    if (drawnWith === 'worker') continue;
    if (drawnWith === 'background') {
      coverage.stray++;
      continue;
    }
    coverage.hiddenMask[pixel] = 1;
    if (SEAT_PARTS.has(drawnWith)) coverage.bySeat++;
    if (BACK_PARTS.has(drawnWith)) coverage.byBack++;
    if (FAR_PARTS.has(drawnWith)) coverage.fromBehind++;
  }
  return coverage;
}

function hiddenPixels(coverage: Coverage): number {
  return coverage.bySeat + coverage.byBack;
}

function caseLabel(entry: OcclusionCase): string {
  return [entry.kind, entry.item, entry.orientation || 'unturned', entry.place].join(' ');
}

/**
 * What every case must show: only the flat colours, and a worker. Standing,
 * nothing of the item farther from the camera than the worker hides it, and
 * diagonally behind a seat, the item's back hides part of it, diagonally in
 * front, none of it is hidden. Seated facing the camera, nothing of the item
 * behind the sitter's root hides it. Facing away on an item with a back,
 * the back hides part of it.
 */
function caseFailures({ entry, coverage }: CaseCoverage): string[] {
  const label = caseLabel(entry);
  const failures: string[] = [];
  if (coverage.stray > 0)
    failures.push(`${label}: ${coverage.stray} pixels blended or lost in the flat renders`);
  if (coverage.silhouette === 0) failures.push(`${label}: the worker is not drawn`);
  const hidden = hiddenPixels(coverage);
  if (entry.kind === 'standing') {
    if (coverage.fromBehind > 0)
      failures.push(`${label}: ${coverage.fromBehind} pixels hidden by the item behind the worker`);
    if (entry.isFarther && coverage.byBack === 0)
      failures.push(`${label}: behind the item, the worker is not hidden by its back`);
    if (!entry.isFarther && hidden > 0)
      failures.push(`${label}: in front of the item, ${hidden} pixels of the worker are hidden`);
  }
  if (entry.kind === 'seated' && entry.facesCamera && coverage.fromBehind > 0)
    failures.push(
      `${label}: seated facing the camera, ${coverage.fromBehind} pixels of the sitter are hidden by the item behind it`,
    );
  if (entry.kind === 'seated' && !entry.facesCamera && entry.hasBack && coverage.byBack === 0)
    failures.push(`${label}: seated facing away, the sitter is not hidden by the back`);
  return failures;
}

/**
 * The fading worker against the same worker drawn whole on the same spot:
 * part of it kept, none of it blended (its flat renders hold only the flat
 * colours, which `caseFailures` checks). Each fragment is kept with chance
 * `opacity`, and a pixel shows the worker when any fragment drawn there is
 * kept, so a little more of its pixels stay: the share kept must lie nearer
 * `opacity` than halfway to none or to all.
 */
function fadingFailures(fading: CaseCoverage, whole: CaseCoverage): string[] {
  const opacity = fading.entry.opacity ?? 1;
  const kept = fading.coverage.silhouette / whole.coverage.silhouette;
  if (Math.abs(kept - opacity) <= Math.min(opacity, 1 - opacity) / 2) return [];
  return [
    `${caseLabel(fading.entry)}: ${(kept * 100).toFixed(1)} % of the worker kept at opacity ${opacity}`,
  ];
}

/** Pixels the worker covers in both steps whose hidden state changes between them. */
function flippedPixels(before: Coverage, after: Coverage): number {
  let flipped = 0;
  for (let pixel = 0; pixel < before.silhouetteMask.length; pixel++) {
    if (
      before.silhouetteMask[pixel] &&
      after.silhouetteMask[pixel] &&
      before.hiddenMask[pixel] !== after.hiddenMask[pixel]
    )
      flipped++;
  }
  return flipped;
}

/** The desk walk: hidden behind the desk at the start, whole in front of it at the end, never flipped at once. */
function walkFailures(steps: CaseCoverage[], flips: number[]): string[] {
  const failures: string[] = [];
  const hidden = steps.map(({ coverage }) => hiddenPixels(coverage));
  if (hidden[0] === 0)
    failures.push('walk: behind the desk at the start, nothing of the worker is hidden');
  if (hidden[hidden.length - 1] > 0)
    failures.push(
      `walk: in front of the desk at the end, ${hidden[hidden.length - 1]} pixels are hidden`,
    );
  const limit = Math.max(...hidden) * MAX_FLIP_SHARE;
  flips.forEach((flipped, index) => {
    if (flipped > limit)
      failures.push(
        `walk: ${flipped} pixels flip between steps ${index} and ${index + 1}, over ${limit.toFixed(1)}`,
      );
  });
  return failures;
}

/**
 * Pixels of every render of `shifted` that differ from `original`'s moved by
 * `shift`, and how many were compared: those both renders hold.
 */
function shiftMismatches(
  original: OcclusionCase,
  shifted: OcclusionCase,
  [dx, dy]: [number, number],
): { mismatched: number; compared: number } {
  let mismatched = 0;
  let compared = 0;
  for (const render of RENDERS) {
    const before = decodeRender(original[render]);
    const after = decodeRender(shifted[render]);
    for (let y = Math.max(0, -dy); y < Math.min(before.height, after.height - dy); y++) {
      for (let x = Math.max(0, -dx); x < Math.min(before.width, after.width - dx); x++) {
        compared++;
        if (
          !sameRgb(before, (y * before.width + x) * 4, after, ((y + dy) * after.width + x + dx) * 4)
        )
          mismatched++;
      }
    }
  }
  return { mismatched, compared };
}

/** Every render of every case byte for byte the same on a second page load. */
function repeatFailures(first: OcclusionCase[], second: OcclusionCase[]): string[] {
  if (first.length !== second.length)
    return [`repeat: ${first.length} cases on the first load, ${second.length} on the second`];
  const failures: string[] = [];
  first.forEach((entry, index) => {
    for (const render of RENDERS) {
      if (entry[render] === second[index][render]) continue;
      const differing = differingPixels(
        decodeRender(entry[render]),
        decodeRender(second[index][render]),
      );
      failures.push(
        `repeat: ${caseLabel(entry)} ${render}: ${differing} pixels differ on the second load`,
      );
    }
  });
  return failures;
}

/** Nothing ordered other than by depth, and nothing blended but, where `allowGlass`, the glass partitions. */
export function bypassFailures(
  label: string,
  bypasses: DepthBypasses,
  allowGlass: boolean,
): string[] {
  const failures = bypasses.ordered.map(
    (entry) => `${label}: ${entry} is ordered other than by depth`,
  );
  for (const entry of bypasses.blended) {
    if (!allowGlass || !GLASS_PARTS.some((part) => entry.startsWith(`${part}/`)))
      failures.push(`${label}: ${entry} is drawn blended`);
  }
  return failures;
}

/** The occlusion check of one page load's view and cases, `repeated` being a second load's cases. */
export function checkOcclusion(
  view: OcclusionView,
  cases: OcclusionCase[],
  repeated: OcclusionCase[],
): OcclusionReport {
  const covered = cases.map((entry) => ({ entry, coverage: coverageOf(entry, view.colors) }));
  const find = (kind: OcclusionCase['kind'], item: string, orientation: string, place: string) =>
    covered.find(
      ({ entry }) =>
        entry.kind === kind &&
        entry.item === item &&
        entry.orientation === orientation &&
        entry.place === place,
    );
  const ofKind = (kind: OcclusionCase['kind']) =>
    covered.filter(({ entry }) => entry.kind === kind);
  const walk = ofKind('walk');
  const [shifted] = ofKind('shifted');
  const [fading] = ofKind('fading');
  const whole =
    fading && find('standing', fading.entry.item, fading.entry.orientation, fading.entry.place);
  const flips = walk
    .slice(1)
    .map((step, index) => flippedPixels(walk[index].coverage, step.coverage));
  const shift =
    walk.length > 0 && shifted ? shiftMismatches(walk[0].entry, shifted.entry, view.shiftPx) : null;
  const repeat = repeatFailures(cases, repeated);
  const standing = ofKind('standing');
  const seated = ofKind('seated');
  const behind = standing.filter(({ entry }) => entry.isFarther);
  const inFront = standing.filter(({ entry }) => !entry.isFarther);
  const facingAway = seated.filter(({ entry }) => !entry.facesCamera && entry.hasBack);
  const facingCamera = seated.filter(({ entry }) => entry.facesCamera);
  const groups: [string, CaseCoverage[]][] = [
    ['standing behind a seat', behind],
    ['standing in front of a seat', inFront],
    ['seated facing away on an item with a back', facingAway],
    ['seated facing the camera', facingCamera],
  ];
  const panelCases = PANEL_CASES.map((panel) => find(...panel));
  const panelSteps = PANEL_WALK_STEPS.map((step) => walk[step]);
  const failures = [
    ...(cases.length === view.cases ? [] : [`${view.cases} cases drawn, ${cases.length} read`]),
    ...groups.filter(([, group]) => group.length === 0).map(([name]) => `no worker ${name} drawn`),
    ...covered.flatMap(caseFailures),
    ...(walk.length > 0 ? walkFailures(walk, flips) : ['no desk walk drawn']),
    ...(shift === null ? ['no shifted view drawn'] : []),
    ...(shift && shift.mismatched > shift.compared / PIXELS_PER_ROUNDED_EDGE
      ? [`the view moved by whole pixels: ${shift.mismatched} of ${shift.compared} pixels differ`]
      : []),
    ...(fading && whole
      ? fadingFailures(fading, whole)
      : ['no fading worker drawn beside it whole']),
    ...repeat,
    ...bypassFailures('the check scene', view.depthBypasses, false),
    ...PANEL_CASES.filter((_, index) => panelCases[index] === undefined).map(
      (panel) => `no ${panel.join(' ')} case drawn for the docs`,
    ),
    ...PANEL_WALK_STEPS.filter((_, index) => panelSteps[index] === undefined).map(
      (step) => `no walk step ${step} drawn for the docs`,
    ),
  ];
  const summary = {
    cases: cases.length,
    standingBehind: { cases: behind.length, fewestHiddenByBack: fewest(behind, (c) => c.byBack) },
    standingInFront: { cases: inFront.length, mostHidden: most(inFront, hiddenPixels) },
    standingHiddenFromBehind: most(standing, (c) => c.fromBehind),
    seatedFacingAway: {
      cases: facingAway.length,
      fewestHiddenByBack: fewest(facingAway, (c) => c.byBack),
    },
    seatedFacingCamera: {
      cases: facingCamera.length,
      mostHiddenFromBehind: most(facingCamera, (c) => c.fromBehind),
    },
    walk: {
      steps: walk.length,
      hidden: walk.map(({ coverage }) => hiddenPixels(coverage)),
      mostFlippedInAStep: Math.max(...flips),
    },
    shiftedView: shift,
    fadingKeptShare:
      fading && whole ? fading.coverage.silhouette / whole.coverage.silhouette : null,
    strayPixels: covered.reduce((total, { coverage }) => total + coverage.stray, 0),
    repeatedIdentically: repeat.length === 0,
  };
  const rows = [panelCases, panelSteps].map((row) =>
    row.filter((entry): entry is CaseCoverage => entry !== undefined),
  );
  return { summary, failures, panels: occlusionPanels(rows, view.colors) };
}

function fewest(cases: CaseCoverage[], count: (coverage: Coverage) => number): number {
  return Math.min(...cases.map(({ coverage }) => count(coverage)));
}

function most(cases: CaseCoverage[], count: (coverage: Coverage) => number): number {
  return Math.max(...cases.map(({ coverage }) => count(coverage)));
}

/**
 * Cases side by side, each as the office draws it over the same view
 * classified: the worker where it shows, where the furniture's back or arms
 * hide it (magenta), where its seat or anything lower hides it (orange), the
 * furniture in grey.
 */
function occlusionPanels(rows: CaseCoverage[][], colors: OcclusionColors): PNG {
  return panelGrid(rows.map((row) => row.map((entry) => casePanel(entry, colors))));
}

function casePanel({ entry, coverage }: CaseCoverage, colors: OcclusionColors): PNG {
  const shaded = decodeRender(entry.shaded);
  const flat = decodeRender(entry.flat);
  const left = Math.round(entry.rootPx[0] - PANEL_CROP_PX.width / 2);
  const top = Math.round(entry.rootPx[1] + PANEL_ROOT_MARGIN_PX - PANEL_CROP_PX.height);
  const cropHeight = PANEL_CROP_PX.height * PANEL_SCALE;
  const panel = new PNG({ width: PANEL_CROP_PX.width * PANEL_SCALE, height: 2 * cropHeight });
  for (let y = 0; y < panel.height; y++) {
    for (let x = 0; x < panel.width; x++) {
      const fx = left + Math.floor(x / PANEL_SCALE);
      const fy = top + Math.floor((y % cropHeight) / PANEL_SCALE);
      const pixel = fy * shaded.width + fx;
      let rgba: ArrayLike<number> = PANEL_BACKDROP_RGBA;
      if (fx >= 0 && fy >= 0 && fx < shaded.width && fy < shaded.height) {
        rgba =
          y < cropHeight
            ? shaded.data.subarray(pixel * 4, pixel * 4 + 4)
            : classifiedColor(flat, pixel, coverage, colors);
      }
      panel.data.set(rgba, (y * panel.width + x) * 4);
    }
  }
  return panel;
}

function classifiedColor(
  flat: PNG,
  pixel: number,
  coverage: Coverage,
  colors: OcclusionColors,
): ArrayLike<number> {
  const part = partAt(flat, pixel, colors);
  if (coverage.hiddenMask[pixel])
    return part !== null && BACK_PARTS.has(part) ? PANEL_COLORS.byBack : PANEL_COLORS.bySeat;
  if (part === 'worker') return PANEL_COLORS.worker;
  if (part === 'background' || part === null) return PANEL_BACKDROP_RGBA;
  return PANEL_COLORS.furniture;
}
