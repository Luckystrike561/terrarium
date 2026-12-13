/**
 * The 3D office's characters part of `npm run godot:check`. It drives the
 * cast through the same check hook as the 2D office's, with the frame clock
 * stopped, works out from the office manifest and the current client's seats
 * and walking speed where each character must be, which way it must face
 * and which clip, how far in, it must show, and holds the 3D office to that:
 * a sitter on every seat, every animation looping at the manifest's rate,
 * and a walk that steps in all eight directions.
 */
import type { Page } from '@playwright/test';

import type { OfficeManifest } from '../../core/src/assets/officeManifest.js';
import { TILE_SIZE, WALK_SPEED_PX_PER_SEC } from '../../webview-ui/src/constants.js';
import {
  layoutToSeats,
  layoutToTileMap,
} from '../../webview-ui/src/office/layout/layoutSerializer.js';
import { getWalkableTiles } from '../../webview-ui/src/office/layout/tileMap.js';
import type { OfficeLayout } from '../../webview-ui/src/office/types.js';
import { Direction } from '../../webview-ui/src/office/types.js';
import { sendCommand } from './castCheck.js';

/** Binary fractions, so elapsed time adds up exactly in GDScript and here. */
const ANIMATION_STEP_SEC = 1 / 32;
const WALK_STEP_SEC = 1 / 16;
const ANIMATION_LOOPS = 2;
/** Iso px a vertical world unit spans on screen: 8 √6. */
const ISO_PX_PER_UNIT_UP = 8 * Math.sqrt(6);
/** Positions, yaws and clip times are floats worked out two ways. */
const TOLERANCE = 1e-3;
const WALK_ANIMATION = 'walk';
const ARRIVAL_ANIMATION = 'idle';
/** The 3D office's facings: the manifest's four and the diagonals between them. */
const COMPASS_STEPS: Record<string, Tile> = {
  down: [0, 1],
  down_right: [1, 1],
  right: [1, 0],
  up_right: [1, -1],
  up: [0, -1],
  up_left: [-1, -1],
  left: [-1, 0],
  down_left: [-1, 1],
};
const DIRECTION_FACINGS: Record<Direction, string> = {
  [Direction.DOWN]: 'down',
  [Direction.UP]: 'up',
  [Direction.RIGHT]: 'right',
  [Direction.LEFT]: 'left',
};
/** A loop around a 3 × 4 patch that steps once along each of the eight directions. */
const EVERY_DIRECTION: Tile[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

type Tile = [col: number, row: number];

/** A character as the 3D office's cast reports it. */
interface ModelState {
  id: string;
  tile: Tile;
  point: [x: number, y: number, z: number];
  facing: string;
  animation: string;
  position: [x: number, y: number, z: number];
  yaw: number;
  clip: string;
  clipTime: number;
}

export interface ModelCastCheck {
  page: Page;
  manifest: OfficeManifest;
  layout: OfficeLayout;
}

/** What one character must show, followed through the commands the check sends. */
interface Expected {
  id: string;
  tile: Tile;
  point: [number, number, number];
  facing: string;
  animation: string;
  elapsedSec: number;
  walk: { route: Tile[]; travelledPx: number } | null;
}

/** A sitter on every seat of the layout, each facing the way the current client seats it. */
export async function checkModelSeats(check: ModelCastCheck, label: string): Promise<string[]> {
  const seated = check.manifest.characters.animations.filter((a) => a.seated);
  const seatHeights = seatHeightsByTile(check.manifest, check.layout);
  const seats = [...layoutToSeats(check.layout.furniture).values()];
  const sheets = check.manifest.characters.sheets;
  const cast = new ExpectedModels(check.manifest);
  const specs = seats.map((seat, i) => {
    const tile: Tile = [seat.seatCol, seat.seatRow];
    const spec = {
      id: `sitter${i}`,
      sheet: sheets[i % sheets.length].id,
      animation: seated[i % seated.length].name,
      seat: tile,
    };
    cast.add(
      spec.id,
      tile,
      seatHeights.get(key(tile)) ?? 0,
      DIRECTION_FACINGS[seat.facingDir],
      spec.animation,
    );
    return spec;
  });
  const state = await modelCommand(check.page, { op: 'cast', characters: specs });
  console.log(`[godot:check] 3D ${label}: ${specs.length} sitters`);
  return cast.mismatches(state.characters, `3D ${label}: ${specs.length} sitters`);
}

/** Every animation but the walk on a sitter or a stander, each looping at the manifest's rate, two loops stepped through. */
export async function checkModelAnimations(check: ModelCastCheck): Promise<string[]> {
  const seat = layoutToSeats(check.layout.furniture).values().next().value;
  const stand = openPatch(check.layout, [[0, 0]]);
  if (!seat || !stand) return ['3D animations: the layout has no seat or no walkable tile'];
  const animations = check.manifest.characters.animations.filter((a) => a.name !== WALK_ANIMATION);
  const firstSeated = animations.find((a) => a.seated);
  const firstStanding = animations.find((a) => !a.seated);
  if (!firstSeated || !firstStanding) {
    return ['3D animations: the manifest has no seated or no standing animation'];
  }
  const seatTile: Tile = [seat.seatCol, seat.seatRow];
  const sheet = check.manifest.characters.sheets[0].id;
  const cast = new ExpectedModels(check.manifest);
  cast.add(
    'sitter',
    seatTile,
    seatHeightsByTile(check.manifest, check.layout).get(key(seatTile)) ?? 0,
    DIRECTION_FACINGS[seat.facingDir],
    firstSeated.name,
  );
  cast.add('stander', stand, 0, 'up_left', firstStanding.name);
  const failures = cast.mismatches(
    (
      await modelCommand(check.page, {
        op: 'cast',
        characters: [
          { id: 'sitter', sheet, animation: firstSeated.name, seat: seatTile },
          { id: 'stander', sheet, animation: firstStanding.name, tile: stand, facing: 'up_left' },
        ],
      })
    ).characters,
    '3D animations: cast',
  );
  for (const animation of animations) {
    const id = animation.seated ? 'sitter' : 'stander';
    cast.play(id, animation.name);
    const label = `3D animation ${animation.name}`;
    failures.push(
      ...cast.mismatches(
        (await modelCommand(check.page, { op: 'play', id, animation: animation.name })).characters,
        `${label}, switched`,
      ),
    );
    const steps = Math.ceil(
      (ANIMATION_LOOPS * animation.frames.length * animation.frameDurationSec) / ANIMATION_STEP_SEC,
    );
    const stepped = await modelCommand(check.page, {
      op: 'advance',
      seconds: ANIMATION_STEP_SEC,
      steps,
    });
    failures.push(...cast.traceMismatches(stepped.trace, ANIMATION_STEP_SEC, label));
    console.log(`[godot:check] ${label}: ${steps} clock steps`);
  }
  return failures;
}

/** A loop that steps along all eight directions, each step at the current client's walking speed, diagonals √2 tiles long. */
export async function checkModelWalk(check: ModelCastCheck): Promise<string[]> {
  const start = openPatch(check.layout, loopTiles());
  if (!start) return ['3D walk: no open 4 × 4 patch for a loop in every direction'];
  const route = loopTiles()
    .slice(1)
    .map(([dc, dr]): Tile => [start[0] + dc, start[1] + dr]);
  const cast = new ExpectedModels(check.manifest);
  cast.add('walker', start, 0, 'down', ARRIVAL_ANIMATION);
  const sheet = check.manifest.characters.sheets[0].id;
  const failures = cast.mismatches(
    (
      await modelCommand(check.page, {
        op: 'cast',
        characters: [
          { id: 'walker', sheet, animation: ARRIVAL_ANIMATION, tile: start, facing: 'down' },
        ],
      })
    ).characters,
    '3D walk: cast',
  );
  cast.walk('walker', route);
  failures.push(
    ...cast.mismatches(
      (await modelCommand(check.page, { op: 'walk', id: 'walker', route })).characters,
      '3D walk: start',
    ),
  );
  const lengthPx = EVERY_DIRECTION.reduce(
    (sum, [dc, dr]) => sum + Math.hypot(dc, dr) * TILE_SIZE,
    0,
  );
  const steps = Math.ceil(lengthPx / WALK_SPEED_PX_PER_SEC / WALK_STEP_SEC) + 2;
  const stepped = await modelCommand(check.page, { op: 'advance', seconds: WALK_STEP_SEC, steps });
  failures.push(...cast.traceMismatches(stepped.trace, WALK_STEP_SEC, '3D walk'));
  const facings = new Set(
    stepped.trace.flatMap((characters) =>
      characters.filter((c) => c.clip === WALK_ANIMATION).map((c) => c.facing),
    ),
  );
  const unused = Object.keys(COMPASS_STEPS).filter((facing) => !facings.has(facing));
  if (unused.length > 0) failures.push(`3D walk: never faced ${unused.join(', ')} while walking`);
  console.log(
    `[godot:check] 3D walk: ${route.length} steps from ${key(start)} and back, facing ${[...facings].join(', ')}`,
  );
  return failures;
}

async function modelCommand(
  page: Page,
  command: object,
): Promise<{ characters: ModelState[]; trace: ModelState[][] }> {
  return (await sendCommand(page, command)) as unknown as {
    characters: ModelState[];
    trace: ModelState[][];
  };
}

/** The loop's tiles relative to its start, the start first and last. */
function loopTiles(): Tile[] {
  const tiles: Tile[] = [[0, 0]];
  for (const [dc, dr] of EVERY_DIRECTION) {
    const [c, r] = tiles[tiles.length - 1];
    tiles.push([c + dc, r + dr]);
  }
  return tiles;
}

/** The first walkable tile from which every offset in `offsets` is walkable too, or null. */
function openPatch(layout: OfficeLayout, offsets: Tile[]): Tile | null {
  const walkable = new Set(
    getWalkableTiles(layoutToTileMap(layout), new Set()).map((t) => key([t.col, t.row])),
  );
  const blocked = new Set<string>();
  for (const item of layout.furniture) blocked.add(key([item.col, item.row]));
  for (let row = 0; row < layout.rows; row++) {
    for (let col = 0; col < layout.cols; col++) {
      if (
        offsets.every(
          ([dc, dr]) =>
            walkable.has(key([col + dc, row + dr])) && !blocked.has(key([col + dc, row + dr])),
        )
      ) {
        return [col, row];
      }
    }
  }
  return null;
}

/** Seat tile → the seat height of the item it belongs to. */
function seatHeightsByTile(manifest: OfficeManifest, layout: OfficeLayout): Map<string, number> {
  const heights = new Map<string, number>();
  for (const item of layout.furniture) {
    for (const entry of manifest.furniture) {
      const variant = entry.variants.find((v) => v.frames.some((f) => f.id === item.type));
      if (!variant || entry.seatZ === null) continue;
      for (let row = item.row; row < item.row + variant.footprint.depth; row++) {
        for (let col = item.col; col < item.col + variant.footprint.width; col++) {
          if (!heights.has(key([col, row]))) heights.set(key([col, row]), entry.seatZ);
        }
      }
    }
  }
  return heights;
}

function key([col, row]: Tile): string {
  return `${col},${row}`;
}

function tileCentre([col, row]: Tile): [number, number, number] {
  return [(col + 0.5) * TILE_SIZE, (row + 0.5) * TILE_SIZE, 0];
}

function facingOf([dc, dr]: Tile): string {
  const facing = Object.keys(COMPASS_STEPS).find(
    (f) => COMPASS_STEPS[f][0] === dc && COMPASS_STEPS[f][1] === dr,
  );
  if (!facing) throw new Error(`step ${dc},${dr} is not to a neighbouring tile`);
  return facing;
}

/** The cast as the check expects it, stepped with the same clock, worked out from the manifest and the current client's constants. */
class ExpectedModels {
  private readonly characters: Expected[] = [];

  constructor(private readonly manifest: OfficeManifest) {}

  add(id: string, tile: Tile, z: number, facing: string, animation: string): void {
    const [x, y] = tileCentre(tile);
    this.characters.push({
      id,
      tile,
      point: [x, y, z],
      facing,
      animation,
      elapsedSec: 0,
      walk: null,
    });
  }

  play(id: string, animation: string): void {
    const ch = this.get(id);
    if (ch.animation === animation) return;
    ch.animation = animation;
    ch.elapsedSec = 0;
  }

  walk(id: string, route: Tile[]): void {
    const ch = this.get(id);
    ch.walk = { route: [...route], travelledPx: 0 };
    ch.point = tileCentre(ch.tile);
    ch.facing = facingOf([route[0][0] - ch.tile[0], route[0][1] - ch.tile[1]]);
    this.play(id, WALK_ANIMATION);
  }

  step(seconds: number): void {
    for (const ch of this.characters) {
      ch.elapsedSec += seconds;
      if (ch.walk) this.walkOn(ch, ch.walk, seconds);
    }
  }

  /** The 3D office's walk: tile centre to tile centre at the current client's speed, what a step overruns carried into the next. */
  private walkOn(ch: Expected, walk: NonNullable<Expected['walk']>, seconds: number): void {
    walk.travelledPx += WALK_SPEED_PX_PER_SEC * seconds;
    const length = () =>
      Math.hypot(walk.route[0][0] - ch.tile[0], walk.route[0][1] - ch.tile[1]) * TILE_SIZE;
    while (walk.route.length > 0 && walk.travelledPx >= length()) {
      walk.travelledPx -= length();
      ch.tile = walk.route.shift()!;
      if (walk.route.length > 0)
        ch.facing = facingOf([walk.route[0][0] - ch.tile[0], walk.route[0][1] - ch.tile[1]]);
    }
    if (walk.route.length === 0) {
      ch.walk = null;
      ch.point = tileCentre(ch.tile);
      this.play(ch.id, ARRIVAL_ANIMATION);
      return;
    }
    const from = tileCentre(ch.tile);
    const to = tileCentre(walk.route[0]);
    const progress = walk.travelledPx / length();
    ch.point = [from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress, 0];
  }

  mismatches(reported: ModelState[], label: string): string[] {
    const failures: string[] = [];
    if (reported.length !== this.characters.length) {
      failures.push(
        `${label}: Godot shows ${reported.length} characters, expected ${this.characters.length}`,
      );
    }
    for (const ch of this.characters) {
      const actual = reported.find((r) => r.id === ch.id);
      if (!actual) {
        failures.push(`${label}: ${ch.id} is missing`);
        continue;
      }
      const loop = this.loopSec(ch.animation);
      const step = COMPASS_STEPS[ch.facing];
      const expected = {
        tile: ch.tile,
        facing: ch.facing,
        animation: ch.animation,
        clip: ch.animation,
        position: [
          ch.point[0] / TILE_SIZE,
          ch.point[2] / ISO_PX_PER_UNIT_UP,
          ch.point[1] / TILE_SIZE,
        ],
        yaw: Math.atan2(step[0], step[1]),
        clipTime: ch.elapsedSec % loop,
      };
      for (const [name, value] of Object.entries(expected)) {
        const got = actual[name as keyof ModelState];
        if (!matches(got, value, name === 'clipTime' ? loop : null)) {
          failures.push(
            `${label}: ${ch.id} ${name} ${JSON.stringify(got)}, expected ${JSON.stringify(value)}`,
          );
        }
      }
    }
    return failures;
  }

  traceMismatches(trace: ModelState[][], seconds: number, label: string): string[] {
    const failures: string[] = [];
    trace.forEach((reported, i) => {
      this.step(seconds);
      failures.push(...this.mismatches(reported, `${label}, clock step ${i + 1}`));
    });
    return failures;
  }

  private loopSec(name: string): number {
    const animation = this.manifest.characters.animations.find((a) => a.name === name);
    if (!animation) throw new Error(`the office manifest has no animation ${name}`);
    return animation.frames.length * animation.frameDurationSec;
  }

  private get(id: string): Expected {
    const ch = this.characters.find((c) => c.id === id);
    if (!ch) throw new Error(`no expected character ${id}`);
    return ch;
  }
}

/** Whether a reported value equals the expected one, numbers within TOLERANCE, a clip time also across its loop's wrap. */
function matches(actual: unknown, expected: unknown, loop: number | null): boolean {
  if (typeof expected === 'number' && typeof actual === 'number') {
    const gap = Math.abs(actual - expected);
    return gap <= TOLERANCE || (loop !== null && Math.abs(gap - loop) <= TOLERANCE);
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    return (
      expected.length === actual.length &&
      expected.every((value, i) => matches(actual[i], value, null))
    );
  }
  return JSON.stringify(actual) === JSON.stringify(expected);
}
