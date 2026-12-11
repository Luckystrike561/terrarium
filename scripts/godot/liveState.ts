/**
 * The live office as the Godot client publishes it, and the canvas compared
 * with the reference office holding the characters it reports and the
 * overlays the current client would draw over them.
 */
import { setTimeout as sleep } from 'node:timers/promises';

import type { Page } from '@playwright/test';

import type { CharacterAnimationName } from '../../core/src/assets/constants.js';
import type { Facing } from '../../core/src/assets/officeManifest.js';
import { sendCommand } from './castCheck.js';
import type { ExpectedAgents, LiveState } from './liveExpectations.js';
import type { ReferenceCharacter } from './officeReference.js';
import { POLL_MS } from './transportProxy.js';

/** The Godot client's LiveCheckHook. */
const STATE_HOOK = '__terrariumGodotLive';

/** The page globals the check reaches, typed here because scripts compile without the DOM library. */
type PageGlobals = Record<string, unknown>;

/** Compares the canvas with the reference office holding `characters`. */
export type CompareFrame = (
  label: string,
  characters: readonly ReferenceCharacter[],
) => Promise<string[]>;

/**
 * Stops the frame clock (the cast check hook's first command does), then
 * compares the canvas through `compare` with the reference office holding
 * the characters the cast reports, drawn from the sheets and hues the live
 * state reports, each with the badge and bubble `expected` gives its agent.
 * Returns the characters compared too.
 */
export async function compareLive(
  page: Page,
  compare: CompareFrame,
  expected: ExpectedAgents,
  agentSheets: string[],
  label: string,
): Promise<{ failures: string[]; characters: ReferenceCharacter[] }> {
  const cast = await sendCommand(page, { op: 'advance', seconds: 0, steps: 1 });
  const live = await readLive(page);
  const liveIds = (live?.characters ?? []).map((c) => String(c.id)).sort();
  const castIds = cast.characters.map((c) => c.id).sort();
  if (JSON.stringify(liveIds) !== JSON.stringify(castIds)) {
    return {
      failures: [
        `${label}: the cast holds ${castIds.join(', ')}, the live state ${liveIds.join(', ')}`,
      ],
      characters: [],
    };
  }
  const characters = cast.characters.map((ch): ReferenceCharacter => {
    const drawn = live!.characters.find((c) => String(c.id) === ch.id)!;
    return {
      palette: agentSheets.indexOf(drawn.sheet),
      hueShift: drawn.hueShift,
      facing: ch.facing as Facing,
      animation: ch.animation as CharacterAnimationName,
      step: ch.step,
      point: { x: ch.point[0], y: ch.point[1] },
      position: { x: ch.position[0], y: ch.position[1] },
      overlay: expected.overlayOf(drawn.id, drawn.seat !== null),
    };
  });
  return { failures: await compare(label, characters), characters };
}

export async function readLive(page: Page): Promise<LiveState | null> {
  return page.evaluate(
    (hook) => ((globalThis as unknown as PageGlobals)[hook] as LiveState | undefined) ?? null,
    STATE_HOOK,
  );
}

export async function waitForLive(
  page: Page,
  accept: (state: LiveState) => boolean,
  timeoutMs: number,
): Promise<{ state: LiveState; at: number }> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const state = await readLive(page);
    if (state && accept(state)) return { state, at: Date.now() };
    if (Date.now() > deadline) throw new Error(`the live state stayed ${JSON.stringify(state)}`);
    await sleep(POLL_MS);
  }
}
