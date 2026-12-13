/**
 * The 3D office's moving part of `npm run godot:check`: a live agent's
 * character wanders while its agent is done and walks back to its seat when
 * its agent works again. The agent is an omp session in the server's HOME,
 * the office clock is stopped and stepped by the check, and the wander is
 * seeded, so the run is the same every time.
 */
import type { Page } from '@playwright/test';

import { sendCommand } from './castCheck.js';
import { readLive, waitForLive } from './liveState.js';
import type { OmpSessions } from './ompSessions.js';
import { sendWorldCommand } from './worldCheck.js';

const WANDER_SEED = 7;
const CLOCK_STEP_SEC = 0.25;
const STEPS_PER_POLL = 4;
/** The current client's longest pause before a done character gets up, and some. */
const MAX_WANDER_WAIT_SEC = 30;
/** Long enough to walk across the default layout and sit. */
const MAX_RETURN_SEC = 20;
const CHANGE_TIMEOUT_MS = 5000;
const DONE_ANIMATION = 'rest';
const WORKING_ANIMATIONS: Record<string, true> = { typing: true, reading: true };

export interface WanderCheck {
  page: Page;
  sessions: OmpSessions;
  /** The folder of the one omp session the server's HOME holds. */
  folder: string;
}

interface CastCharacter {
  id: string;
  tile: [number, number];
  point: [number, number, number];
  animation: string;
}

export async function checkWander(check: WanderCheck): Promise<string[]> {
  const { page, sessions, folder } = check;
  await sendCommand(page, { op: 'advance', seconds: 0, steps: 1 });
  await sendWorldCommand(page, { op: 'wander', enabled: true, seed: WANDER_SEED });
  const seated = await waitForLive(
    page,
    (s) =>
      s.characters.length === 1 &&
      s.characters[0].seat !== null &&
      WORKING_ANIMATIONS[s.characters[0].animation],
    CHANGE_TIMEOUT_MS,
  ).catch(() => null);
  if (!seated)
    return [
      `wander: the agent never sat working, live state ${JSON.stringify(await readLive(page))}`,
    ];
  const id = String(seated.state.characters[0].id);
  const seat = seated.state.characters[0].tile;
  sessions.endTurn(folder);
  try {
    await waitForLive(
      page,
      (s) => s.characters[0]?.animation === DONE_ANIMATION,
      CHANGE_TIMEOUT_MS,
    );
  } catch {
    return ['wander: the agent ended its turn and its character never rested'];
  }
  const away = await stepUntil(
    page,
    id,
    MAX_WANDER_WAIT_SEC,
    (c) => c.animation === 'walk' && !sameTile(c.tile, seat),
  );
  if (!away)
    return [`wander: the done agent's character stayed on its seat for ${MAX_WANDER_WAIT_SEC} s`];
  console.log(
    `[godot:check] wander: the done agent's character left its seat after ${away.seconds} s`,
  );
  sessions.startTool(folder, 'read', { path: '/work/notes.md' });
  try {
    await waitForLive(
      page,
      (s) => s.characters[0]?.animation === 'walk' || s.characters[0]?.seat !== null,
      CHANGE_TIMEOUT_MS,
    );
  } catch {
    return ['wander: the agent started reading and its character never headed back'];
  }
  const back = await stepUntil(
    page,
    id,
    MAX_RETURN_SEC,
    (c) => sameTile(c.tile, seat) && c.point[2] > 0 && WORKING_ANIMATIONS[c.animation],
  );
  if (!back)
    return [
      `wander: the working agent's character was not back working on its seat within ${MAX_RETURN_SEC} s`,
    ];
  console.log(
    `[godot:check] wander: the working agent's character walked back and sat ${back.seconds} s later, playing ${back.character.animation}`,
  );
  return [];
}

/** Steps the office clock until `accept` takes character `id`, or `limitSec` passes. */
async function stepUntil(
  page: Page,
  id: string,
  limitSec: number,
  accept: (character: CastCharacter) => boolean,
): Promise<{ seconds: number; character: CastCharacter } | null> {
  for (let elapsed = 0; elapsed < limitSec; elapsed += CLOCK_STEP_SEC * STEPS_PER_POLL) {
    const state = await sendCommand(page, {
      op: 'advance',
      seconds: CLOCK_STEP_SEC,
      steps: STEPS_PER_POLL,
    });
    for (const [i, characters] of state.trace.entries()) {
      const character = (characters as unknown as CastCharacter[]).find((c) => c.id === id);
      if (character && accept(character))
        return { seconds: elapsed + (i + 1) * CLOCK_STEP_SEC, character };
    }
  }
  return null;
}

function sameTile(a: [number, number], b: [number, number]): boolean {
  return a[0] === b[0] && a[1] === b[1];
}
