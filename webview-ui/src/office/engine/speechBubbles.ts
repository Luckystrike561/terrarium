/**
 * What a character's speech bubble and status badge show and where they are
 * drawn, in unscaled iso px. The scene draws them, and the Godot client's
 * check holds that client's overlays to them.
 */

import {
  BUBBLE_FADE_DURATION_SEC,
  BUBBLE_SITTING_OFFSET_PX,
  BUBBLE_VERTICAL_OFFSET_PX,
  STATUS_BADGE_HORIZONTAL_OFFSET_PX,
  STATUS_BADGE_VERTICAL_OFFSET_PX,
} from '../../constants.js';
import { worldToIso } from '../iso.js';
import {
  BUBBLE_PERMISSION_SPRITE,
  BUBBLE_WAITING_SPRITE,
  STATUS_DONE_SPRITE,
  STATUS_IDLE_SPRITE,
  STATUS_PERMISSION_SPRITE,
  STATUS_WAITING_INPUT_SPRITE,
  STATUS_WORKING_SPRITE,
} from '../sprites/spriteData.js';
import type { Character, SpriteData } from '../types.js';
import { CharacterState } from '../types.js';

type BubbleState = Pick<Character, 'bubbleType' | 'bubbleTimer' | 'waitingAwaitingInput'>;
type BadgeState = BubbleState & Pick<Character, 'isActive'>;
type Placed = Pick<Character, 'x' | 'y' | 'state'>;

export interface SpeechBubble {
  sprite: SpriteData;
  alpha: number;
}

export function statusBadgeSprite(ch: BadgeState): SpriteData {
  if (ch.bubbleType === 'permission') return STATUS_PERMISSION_SPRITE;
  if (ch.isActive) return STATUS_WORKING_SPRITE;
  if (ch.bubbleType === 'waiting') {
    return ch.waitingAwaitingInput ? STATUS_WAITING_INPUT_SPRITE : STATUS_DONE_SPRITE;
  }
  return STATUS_IDLE_SPRITE;
}

/** The bubble over a character, or null. Waiting for input shows none, and a finished turn's fades out at its end. */
export function speechBubbleOf(ch: BubbleState): SpeechBubble | null {
  if (!ch.bubbleType || (ch.bubbleType === 'waiting' && ch.waitingAwaitingInput)) return null;
  if (ch.bubbleType === 'permission') return { sprite: BUBBLE_PERMISSION_SPRITE, alpha: 1 };
  const alpha =
    ch.bubbleTimer < BUBBLE_FADE_DURATION_SEC ? ch.bubbleTimer / BUBBLE_FADE_DURATION_SEC : 1;
  return { sprite: BUBBLE_WAITING_SPRITE, alpha };
}

/** Top-left of a bubble `width` × `height` px over the character. */
export function speechBubbleOrigin(ch: Placed, width: number, height: number) {
  const anchor = worldToIso(ch.x, ch.y);
  return {
    x: Math.round(anchor.x - width / 2),
    y: Math.round(anchor.y + sittingOffset(ch) - BUBBLE_VERTICAL_OFFSET_PX - height - 1),
  };
}

/** Top-left of a badge `width` × `height` px beside the character's head. */
export function statusBadgeOrigin(ch: Placed, width: number, height: number) {
  const anchor = worldToIso(ch.x, ch.y);
  return {
    x: Math.round(anchor.x + STATUS_BADGE_HORIZONTAL_OFFSET_PX - width / 2),
    y: Math.round(anchor.y + sittingOffset(ch) - STATUS_BADGE_VERTICAL_OFFSET_PX - height / 2),
  };
}

/** Runs a finished turn's bubble down in real time, however slow the frames. An agent queued at the CTO door for input keeps its bubble until the queue clears. */
export function tickSpeechBubble(
  ch: BubbleState & Pick<Character, 'ctoQueueSlot'>,
  elapsedSec: number,
): void {
  if (ch.bubbleType !== 'waiting' || (ch.ctoQueueSlot && ch.waitingAwaitingInput)) return;
  ch.bubbleTimer -= elapsedSec;
  if (ch.bubbleTimer <= 0) {
    ch.bubbleType = null;
    ch.bubbleTimer = 0;
  }
}

function sittingOffset(ch: Placed): number {
  return ch.state === CharacterState.TYPE ? BUBBLE_SITTING_OFFSET_PX : 0;
}
