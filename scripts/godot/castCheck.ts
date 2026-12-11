/**
 * The characters part of `npm run godot:check`. It drives the Godot client's
 * cast through its check hook with the frame clock stopped, works out from
 * the office manifest where each character must be and which frame it must
 * show at every step, and holds the client to that: its reported state
 * exactly, and its canvas pixel for pixel against the current client's
 * frames drawn at the same places.
 */
import type { Page } from '@playwright/test';

import type { CharacterAnimationName } from '../../core/src/assets/constants.js';
import type {
  CharacterAnimation,
  Facing,
  OfficeManifest,
} from '../../core/src/assets/officeManifest.js';
import { TILE_SIZE, WALK_SPEED_PX_PER_SEC } from '../../webview-ui/src/constants.js';
import { worldToIso } from '../../webview-ui/src/office/iso.js';
import {
  getBlockedTiles,
  layoutToSeats,
  layoutToTileMap,
} from '../../webview-ui/src/office/layout/layoutSerializer.js';
import {
  findPath,
  getWalkableTiles,
  isWalkable,
} from '../../webview-ui/src/office/layout/tileMap.js';
import type { OfficeLayout } from '../../webview-ui/src/office/types.js';
import { Direction } from '../../webview-ui/src/office/types.js';
import type { ReferenceCharacter } from './officeReference.js';

/** The Godot cast's check hook: the command function and the state it publishes. */
const COMMAND_HOOK = '__terrariumGodotCast';
const STATE_HOOK = '__terrariumGodotCastState';
const COMMAND_TIMEOUT_MS = 15_000;
/**
 * Clock steps are whole binary fractions of a second, so elapsed time, walk
 * progress and positions add up exactly, in GDScript and here.
 */
const ANIMATION_STEP_SEC = 1 / 32;
const WALK_STEP_SEC = 1 / 16;
/** Clock steps between two frames compared during a walk. */
const WALK_STEPS_PER_FRAME = 4;
/** Loops of each animation the clock is stepped through. */
const ANIMATION_LOOPS = 2;
/** The walk's turning point, at least this many tiles away along both axes. */
const WALK_MIN_SPAN_TILES = 3;
const WALK_ANIMATION = 'walk';
const ARRIVAL_ANIMATION = 'idle';
const FACING_STEPS: Record<Facing, Tile> = {
  down: [0, 1],
  up: [0, -1],
  right: [1, 0],
  left: [-1, 0],
};
const DIRECTION_FACINGS: Record<Direction, Facing> = {
  [Direction.DOWN]: 'down',
  [Direction.UP]: 'up',
  [Direction.RIGHT]: 'right',
  [Direction.LEFT]: 'left',
};

type Tile = [col: number, row: number];

/** A character as the Godot cast reports it. */
export interface CharacterState {
  id: string;
  tile: Tile;
  point: [x: number, y: number, z: number];
  facing: string;
  animation: string;
  step: number;
  /** The sheet region drawn: x, y, width, height. */
  region: [number, number, number, number];
  flipped: boolean;
  /** Iso px of the frame's top-left. */
  position: [x: number, y: number];
}

export interface CastState {
  handled: number;
  characters: CharacterState[];
  trace: CharacterState[][];
}

/** The page globals the check reaches, typed here because scripts compile without the DOM library. */
interface PageGlobals {
  [hook: string]: unknown;
  requestAnimationFrame(callback: (time: number) => void): number;
}

type CharacterSpec = { id: string; sheet: string; animation: string } & (
  { seat: Tile } | { tile: Tile; facing: Facing }
);

export interface CastCheck {
  page: Page;
  manifest: OfficeManifest;
  layout: OfficeLayout;
  /** Compares the canvas with the reference office holding `characters`. */
  compare(label: string, characters: readonly ReferenceCharacter[]): Promise<string[]>;
}

/** What one character must look like, followed through the commands the check sends. */
interface ExpectedCharacter {
  id: string;
  sheet: string;
  tile: Tile;
  point: { x: number; y: number; z: number };
  facing: Facing;
  animation: string;
  /** Clock steps since the animation started, each `stepSec` long. */
  animationSteps: number;
  walk: { from: Tile; route: Tile[]; steps: number } | null;
}

/**
 * The manifest with every sittable item at its own seat height, so a client
 * that seats everyone at one height cannot pass.
 */
export function withDistinctSeatHeights(manifest: OfficeManifest): OfficeManifest {
  let seatZ = 0;
  return {
    ...manifest,
    furniture: manifest.furniture.map((item) =>
      item.seatZ === null ? item : { ...item, seatZ: ++seatZ },
    ),
  };
}

/**
 * A sitter on every seat of the layout, each sheet and seated animation in
 * turn. The seats are the tiles of every item the manifest gives a seat
 * height, which must be the current client's seats too.
 */
export async function checkSeats(check: CastCheck, label: string): Promise<string[]> {
  const { manifest, layout } = check;
  const seatHeights = seatHeightsByTile(manifest, layout);
  const seated = manifest.characters.animations.filter((a) => a.seated);
  const sheets = manifest.characters.sheets;
  const seats = [...layoutToSeats(layout.furniture).values()];
  const currentClientSeats = new Set(seats.map((seat) => tileKey([seat.seatCol, seat.seatRow])));
  const disagreeing = [
    ...[...seatHeights.keys()].filter((tile) => !currentClientSeats.has(tile)),
    ...[...currentClientSeats].filter((tile) => !seatHeights.has(tile)),
  ];
  if (disagreeing.length > 0) {
    return [
      `${label}: the manifest's sittable items and the current client's seats disagree on ${disagreeing.join(' ')}`,
    ];
  }
  const specs: CharacterSpec[] = seats.map((seat, i) => ({
    id: `sitter${i}`,
    sheet: sheets[i % sheets.length].id,
    animation: seated[i % seated.length].name,
    seat: [seat.seatCol, seat.seatRow],
  }));
  const cast = new ExpectedCast(manifest, ANIMATION_STEP_SEC);
  for (const [i, seat] of seats.entries()) {
    const seatZ = seatHeights.get(tileKey([seat.seatCol, seat.seatRow])) ?? 0;
    cast.sit(specs[i], DIRECTION_FACINGS[seat.facingDir], seatZ);
  }
  const state = await sendCommand(check.page, { op: 'cast', characters: specs });
  const failures = cast.mismatches(state.characters, `${label}: ${specs.length} sitters`);
  console.log(
    `[godot:check] ${label}: ${specs.length} sitters on ${new Set(seatHeights.values()).size} seat heights`,
  );
  return [...failures, ...(await check.compare(`${label} sitters`, cast.reference()))];
}

/**
 * Every animation but the walk, one after another on a sitter or on a
 * stander facing a mirrored row: the switch shows the new animation's first
 * frame at once, and stepping the clock shows each frame for the manifest's
 * duration.
 */
export async function checkAnimations(check: CastCheck): Promise<string[]> {
  const { manifest, layout } = check;
  const seat = layoutToSeats(layout.furniture).values().next().value;
  if (!seat) return ['animations: the layout has no seat'];
  const seatHeights = seatHeightsByTile(manifest, layout);
  const animations = manifest.characters.animations.filter((a) => a.name !== WALK_ANIMATION);
  const firstSeated = animations.find((a) => a.seated);
  const firstStanding = animations.find((a) => !a.seated);
  if (!firstSeated || !firstStanding) return ['animations: none seated or none standing'];
  const { facings } = manifest.characters;
  const mirrored = facings.find((f) => f.mirrored) ?? facings[0];
  const sitter: CharacterSpec = {
    id: 'sitter',
    sheet: manifest.characters.sheets[0].id,
    animation: firstSeated.name,
    seat: [seat.seatCol, seat.seatRow],
  };
  const stander: CharacterSpec = {
    id: 'stander',
    sheet: ctoSheet(manifest),
    animation: firstStanding.name,
    tile: firstWalkableTile(layout),
    facing: mirrored.facing,
  };
  const cast = new ExpectedCast(manifest, ANIMATION_STEP_SEC);
  cast.sit(sitter, DIRECTION_FACINGS[seat.facingDir], seatHeights.get(tileKey(sitter.seat)) ?? 0);
  cast.stand(stander);
  const failures = cast.mismatches(
    (await sendCommand(check.page, { op: 'cast', characters: [sitter, stander] })).characters,
    'animations: cast',
  );
  for (const animation of animations) {
    const id = animation.seated ? sitter.id : stander.id;
    const label = `animation ${animation.name}`;
    cast.play(id, animation.name);
    const switched = await sendCommand(check.page, { op: 'play', id, animation: animation.name });
    failures.push(...cast.mismatches(switched.characters, `${label}, first frame`));
    failures.push(...(await check.compare(`${label} first frame`, cast.reference())));
    const loopSec = animation.frames.length * animation.frameDurationSec;
    const steps = Math.ceil((ANIMATION_LOOPS * loopSec) / ANIMATION_STEP_SEC);
    const stepped = await sendCommand(check.page, {
      op: 'advance',
      seconds: ANIMATION_STEP_SEC,
      steps,
    });
    failures.push(...cast.traceMismatches(stepped.trace, label));
    failures.push(...(await check.compare(`${label} after ${steps} steps`, cast.reference())));
    console.log(
      `[godot:check] ${label}: ${animation.frames.length} frames of ${animation.frameDurationSec} s, ${steps} clock steps`,
    );
  }
  failures.push(...(await checkGettingUp(check, cast, sitter.id, [seat.seatCol, seat.seatRow])));
  return failures;
}

/**
 * A sitter walks off its seat onto a neighbouring tile: the walk's first frame
 * stands on the floor in the frame the walk starts, and the step plays out
 * to idle at the walking speed.
 */
async function checkGettingUp(
  check: CastCheck,
  cast: ExpectedCast,
  id: string,
  seat: Tile,
): Promise<string[]> {
  const exit = walkableNeighbour(check.layout, seat);
  if (!exit) return [`getting up: no walkable tile next to seat ${tileKey(seat)}`];
  cast.walk(id, [exit]);
  const started = await sendCommand(check.page, { op: 'walk', id, route: [exit] });
  const failures = cast.mismatches(started.characters, 'getting up, first frame');
  failures.push(...(await check.compare('getting up first frame', cast.reference())));
  const steps = Math.ceil(TILE_SIZE / WALK_SPEED_PX_PER_SEC / ANIMATION_STEP_SEC);
  const stepped = await sendCommand(check.page, {
    op: 'advance',
    seconds: ANIMATION_STEP_SEC,
    steps,
  });
  failures.push(...cast.traceMismatches(stepped.trace, 'getting up'));
  failures.push(...(await check.compare('getting up arrived', cast.reference())));
  console.log(`[godot:check] getting up: from seat ${tileKey(seat)} to ${tileKey(exit)}`);
  return failures;
}

/**
 * A round trip between two tiles apart along both axes, so it steps in every
 * direction: the walker faces each step's way, crosses the route's tiles in
 * order at the current client's speed, and plays the walk cycle at the
 * manifest's rate, then idles where it ends.
 */
export async function checkWalk(check: CastCheck): Promise<string[]> {
  const { manifest, layout } = check;
  const plan = walkPlan(layout);
  if (plan.route.length === 0) return ['walk: no round trip found in the layout'];
  const walker: CharacterSpec = {
    id: 'walker',
    sheet: manifest.characters.sheets[0].id,
    animation: ARRIVAL_ANIMATION,
    tile: plan.from,
    facing: manifest.characters.facings[0].facing,
  };
  const cast = new ExpectedCast(manifest, WALK_STEP_SEC);
  cast.stand(walker);
  const failures = cast.mismatches(
    (await sendCommand(check.page, { op: 'cast', characters: [walker] })).characters,
    'walk: cast',
  );
  cast.walk(walker.id, plan.route);
  const started = await sendCommand(check.page, { op: 'walk', id: walker.id, route: plan.route });
  failures.push(...cast.mismatches(started.characters, 'walk: start'));

  const tileSec = TILE_SIZE / WALK_SPEED_PX_PER_SEC;
  const totalSteps =
    Math.ceil((plan.route.length * tileSec) / WALK_STEP_SEC) + WALK_STEPS_PER_FRAME;
  const tiles: string[] = [tileKey(plan.from)];
  const facings = new Set<string>();
  for (let done = 0; done < totalSteps; done += WALK_STEPS_PER_FRAME) {
    const stepped = await sendCommand(check.page, {
      op: 'advance',
      seconds: WALK_STEP_SEC,
      steps: WALK_STEPS_PER_FRAME,
    });
    const at = done + WALK_STEPS_PER_FRAME;
    failures.push(...cast.traceMismatches(stepped.trace, `walk step ${at}`));
    failures.push(...(await check.compare(`walk step ${at}`, cast.reference())));
    for (const characters of stepped.trace) {
      const state = characters.find((c) => c.id === walker.id);
      if (!state) continue;
      if (tileKey(state.tile) !== tiles[tiles.length - 1]) tiles.push(tileKey(state.tile));
      if (state.animation === WALK_ANIMATION) facings.add(state.facing);
    }
  }
  const expectedTiles = [plan.from, ...plan.route].map(tileKey);
  if (tiles.join(' ') !== expectedTiles.join(' ')) {
    failures.push(`walk: crossed ${tiles.join(' ')}, expected ${expectedTiles.join(' ')}`);
  }
  const declared = manifest.characters.facings.map((f) => f.facing);
  const unused = declared.filter((facing) => !facings.has(facing));
  if (unused.length > 0) failures.push(`walk: never faced ${unused.join(', ')} while walking`);
  console.log(
    `[godot:check] walk: ${plan.route.length} tiles from ${tileKey(plan.from)} and back, one every ${tileSec.toFixed(3)} s, facing ${[...facings].join(', ')}`,
  );
  return failures;
}

/** Sends one command and waits for the state Godot publishes once the frame showing it is on screen. */
export async function sendCommand(page: Page, command: object): Promise<CastState> {
  const handled = await page.evaluate(
    (hook) => ((globalThis as unknown as PageGlobals)[hook] as CastState | undefined)?.handled ?? 0,
    STATE_HOOK,
  );
  await page.evaluate(
    ([hook, json]) =>
      ((globalThis as unknown as PageGlobals)[hook] as (json: string) => void)(json),
    [COMMAND_HOOK, JSON.stringify(command)] as const,
  );
  const state = await page
    .waitForFunction(
      ([hook, before]) => {
        const published = (globalThis as unknown as PageGlobals)[hook] as CastState | undefined;
        return published && published.handled > before ? published : null;
      },
      [STATE_HOOK, handled] as const,
      { timeout: COMMAND_TIMEOUT_MS },
    )
    .then((handle) => handle.jsonValue() as Promise<CastState>);
  await page.evaluate(() => {
    const globals = globalThis as unknown as PageGlobals;
    return new Promise((resolve) =>
      globals.requestAnimationFrame(() => globals.requestAnimationFrame(resolve)),
    );
  });
  return state;
}

/** Tile → the seat height of the sittable item covering it, from the manifest. */
function seatHeightsByTile(manifest: OfficeManifest, layout: OfficeLayout): Map<string, number> {
  const variants = new Map<string, { seatZ: number; width: number; depth: number }>();
  for (const item of manifest.furniture) {
    if (item.seatZ === null) continue;
    for (const variant of item.variants) {
      for (const frame of variant.frames) {
        variants.set(frame.id, { seatZ: item.seatZ, ...variant.footprint });
      }
    }
  }
  const heights = new Map<string, number>();
  for (const placed of layout.furniture) {
    const variant = variants.get(placed.type);
    if (!variant) continue;
    for (let row = 0; row < variant.depth; row++) {
      for (let col = 0; col < variant.width; col++) {
        const key = tileKey([placed.col + col, placed.row + row]);
        if (!heights.has(key)) heights.set(key, variant.seatZ);
      }
    }
  }
  return heights;
}

/**
 * The walk: from the first walkable tile, out to the nearest walkable tile at
 * least WALK_MIN_SPAN_TILES away along both axes and back, along the current
 * client's paths.
 */
function walkPlan(layout: OfficeLayout): { from: Tile; route: Tile[] } {
  const tileMap = layoutToTileMap(layout);
  const blocked = getBlockedTiles(layout.furniture);
  const from = firstWalkableTile(layout);
  let route: Tile[] = [];
  for (const target of getWalkableTiles(tileMap, blocked)) {
    if (
      Math.abs(target.col - from[0]) < WALK_MIN_SPAN_TILES ||
      Math.abs(target.row - from[1]) < WALK_MIN_SPAN_TILES
    ) {
      continue;
    }
    const out = findPath(from[0], from[1], target.col, target.row, tileMap, blocked);
    const back = findPath(target.col, target.row, from[0], from[1], tileMap, blocked);
    if (out.length === 0 || back.length === 0) continue;
    const trip = [...out, ...back].map((t): Tile => [t.col, t.row]);
    if (route.length === 0 || trip.length < route.length) route = trip;
  }
  return { from, route };
}

/** The first tile, row by row, the current client lets a character walk on. */
function firstWalkableTile(layout: OfficeLayout): Tile {
  const [first] = getWalkableTiles(layoutToTileMap(layout), getBlockedTiles(layout.furniture));
  if (!first) throw new Error('the layout has no walkable tile');
  return [first.col, first.row];
}

/** The first tile next to `tile`, looking along each facing in turn, the current client lets a character walk on. */
function walkableNeighbour(layout: OfficeLayout, [col, row]: Tile): Tile | null {
  const tileMap = layoutToTileMap(layout);
  const blocked = getBlockedTiles(layout.furniture);
  for (const [dc, dr] of Object.values(FACING_STEPS)) {
    if (isWalkable(col + dc, row + dr, tileMap, blocked)) return [col + dc, row + dr];
  }
  return null;
}

function ctoSheet(manifest: OfficeManifest): string {
  const cto = manifest.characters.sheets.find((s) => s.role === 'cto');
  if (!cto) throw new Error('the office manifest has no CTO sheet');
  return cto.id;
}

function tileKey([col, row]: Tile): string {
  return `${col},${row}`;
}

/**
 * The cast as the check expects to see it, stepped with the same clock. Each
 * expectation is worked out from the manifest and the current client's
 * constants, not from what Godot reports.
 */
class ExpectedCast {
  private readonly characters: ExpectedCharacter[] = [];

  constructor(
    private readonly manifest: OfficeManifest,
    private readonly stepSec: number,
  ) {}

  sit(spec: CharacterSpec, facing: Facing, seatZ: number): void {
    if (!('seat' in spec)) throw new Error(`${spec.id} has no seat`);
    this.characters.push({
      id: spec.id,
      sheet: spec.sheet,
      tile: spec.seat,
      point: { ...tileCentre(spec.seat), z: seatZ },
      facing,
      animation: spec.animation,
      animationSteps: 0,
      walk: null,
    });
  }

  stand(spec: CharacterSpec): void {
    if (!('tile' in spec)) throw new Error(`${spec.id} has no tile`);
    this.characters.push({
      id: spec.id,
      sheet: spec.sheet,
      tile: spec.tile,
      point: { ...tileCentre(spec.tile), z: 0 },
      facing: spec.facing,
      animation: spec.animation,
      animationSteps: 0,
      walk: null,
    });
  }

  play(id: string, animation: string): void {
    const ch = this.get(id);
    if (ch.animation === animation) return;
    ch.animation = animation;
    ch.animationSteps = 0;
  }

  walk(id: string, route: Tile[]): void {
    const ch = this.get(id);
    ch.walk = { from: ch.tile, route, steps: 0 };
    ch.point = { ...tileCentre(ch.tile), z: 0 };
    ch.facing = facingOfStep(ch.tile, route[0]);
    this.play(id, WALK_ANIMATION);
  }

  /** One clock step of `stepSec`. */
  step(): void {
    for (const ch of this.characters) {
      ch.animationSteps++;
      if (ch.walk) this.walkOn(ch, ch.walk);
    }
  }

  /** The current client's speed, from tile centre to tile centre: route[i] is reached (i + 1) tile lengths in. */
  private walkOn(ch: ExpectedCharacter, walk: NonNullable<ExpectedCharacter['walk']>): void {
    walk.steps++;
    const tilesWalked = (WALK_SPEED_PX_PER_SEC / TILE_SIZE) * this.stepSec * walk.steps;
    const reached = Math.min(Math.floor(tilesWalked), walk.route.length);
    ch.tile = reached === 0 ? walk.from : walk.route[reached - 1];
    if (reached === walk.route.length) {
      ch.walk = null;
      ch.point = { ...tileCentre(ch.tile), z: 0 };
      this.play(ch.id, ARRIVAL_ANIMATION);
      return;
    }
    const next = walk.route[reached];
    const from = tileCentre(ch.tile);
    const to = tileCentre(next);
    const progress = tilesWalked - reached;
    ch.facing = facingOfStep(ch.tile, next);
    ch.point = {
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
      z: 0,
    };
  }

  /** The frame each character shows, per the manifest. */
  state(ch: ExpectedCharacter): CharacterState {
    const { frameSize, anchor, seatedAnchor } = this.manifest.characters;
    const animation = this.animation(ch.animation);
    const facing = this.manifest.characters.facings.find((f) => f.facing === ch.facing);
    if (!facing) throw new Error(`the office manifest has no facing ${ch.facing}`);
    const step =
      Math.floor((ch.animationSteps * this.stepSec) / animation.frameDurationSec) %
      animation.frames.length;
    const frameAnchor = animation.seated ? seatedAnchor : anchor;
    const anchorX = facing.mirrored ? frameSize.width - frameAnchor.x : frameAnchor.x;
    const iso = worldToIso(ch.point.x, ch.point.y, ch.point.z);
    return {
      id: ch.id,
      tile: ch.tile,
      point: [ch.point.x, ch.point.y, ch.point.z],
      facing: ch.facing,
      animation: ch.animation,
      step,
      region: [
        animation.frames[step] * frameSize.width,
        facing.row * frameSize.height,
        frameSize.width,
        frameSize.height,
      ],
      flipped: facing.mirrored,
      position: [Math.round(iso.x - anchorX), Math.round(iso.y - frameAnchor.y)],
    };
  }

  /** The characters for the reference office: the current client's frames where the manifest puts them. */
  reference(): ReferenceCharacter[] {
    const agentSheets = this.manifest.characters.sheets.filter((s) => s.role === 'agent');
    return this.characters.map((ch) => {
      const { step, position } = this.state(ch);
      const palette = agentSheets.findIndex((s) => s.id === ch.sheet);
      return {
        palette: palette === -1 ? 'cto' : palette,
        facing: ch.facing,
        animation: ch.animation as CharacterAnimationName,
        step,
        point: { x: ch.point.x, y: ch.point.y },
        position: { x: position[0], y: position[1] },
      };
    });
  }

  /** Every way `reported` differs from the expected cast. */
  mismatches(reported: CharacterState[], label: string): string[] {
    const failures: string[] = [];
    if (reported.length !== this.characters.length) {
      failures.push(
        `${label}: Godot shows ${reported.length} characters, expected ${this.characters.length}`,
      );
    }
    for (const ch of this.characters) {
      const expected = this.state(ch);
      const actual = reported.find((r) => r.id === ch.id);
      if (!actual) {
        failures.push(`${label}: ${ch.id} is missing`);
        continue;
      }
      for (const key of Object.keys(expected) as Array<keyof CharacterState>) {
        if (JSON.stringify(actual[key]) !== JSON.stringify(expected[key])) {
          failures.push(
            `${label}: ${ch.id} ${key} ${JSON.stringify(actual[key])}, expected ${JSON.stringify(expected[key])}`,
          );
        }
      }
    }
    return failures;
  }

  /** Steps the expected cast along `trace`, one clock step per entry, comparing each. */
  traceMismatches(trace: CharacterState[][], label: string): string[] {
    const failures: string[] = [];
    trace.forEach((reported, i) => {
      this.step();
      failures.push(...this.mismatches(reported, `${label}, clock step ${i + 1}`));
    });
    return failures;
  }

  private animation(name: string): CharacterAnimation {
    const animation = this.manifest.characters.animations.find((a) => a.name === name);
    if (!animation) throw new Error(`the office manifest has no animation ${name}`);
    return animation;
  }

  private get(id: string): ExpectedCharacter {
    const ch = this.characters.find((c) => c.id === id);
    if (!ch) throw new Error(`no expected character ${id}`);
    return ch;
  }
}

function tileCentre([col, row]: Tile): { x: number; y: number } {
  return { x: (col + 0.5) * TILE_SIZE, y: (row + 0.5) * TILE_SIZE };
}

function facingOfStep(from: Tile, to: Tile): Facing {
  const dc = to[0] - from[0];
  const dr = to[1] - from[1];
  const facing = (Object.keys(FACING_STEPS) as Facing[]).find(
    (f) => FACING_STEPS[f][0] === dc && FACING_STEPS[f][1] === dr,
  );
  if (!facing)
    throw new Error(`step from ${tileKey(from)} to ${tileKey(to)} is not to a neighbour`);
  return facing;
}
