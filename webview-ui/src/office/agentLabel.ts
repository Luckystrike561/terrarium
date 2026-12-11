/**
 * What an agent's activity label says: the activity line, the status dot
 * beside it and the context gauge's colour. The overlay draws them, and the
 * Godot client's check holds that client's label to them.
 */

import {
  CONTEXT_CRITICAL_THRESHOLD,
  CONTEXT_DANGER_THRESHOLD,
  CONTEXT_GAUGE_COLOR_CRITICAL,
  CONTEXT_GAUGE_COLOR_DANGER,
  CONTEXT_GAUGE_COLOR_OK,
  CONTEXT_GAUGE_COLOR_WARN,
  CONTEXT_WARN_THRESHOLD,
} from '../constants.js';
import type { ToolActivity } from './types.js';

// Both turn-end states show the green checkmark bubble. A finished turn (Stop)
// shows ONLY the checkmark (the label falls through to its normal idle text);
// going idle waiting on the user (Notification(idle_prompt)) additionally
// surfaces this label. Driven by Character.waitingAwaitingInput.
export const WAITING_INPUT_ACTIVITY_TEXT = 'Waiting for input';
export const NEEDS_APPROVAL_ACTIVITY_TEXT = 'Needs approval';
export const IDLE_ACTIVITY_TEXT = 'Idle';

export type BubbleType = 'permission' | 'waiting' | null;
/** The dot beside the activity line: permission-coloured while the agent waits on the human, active-coloured while a tool runs. */
export type ActivityDot = 'permission' | 'active' | null;

/** Derive a short human-readable activity string from tools/status */
export function getActivityText(
  tools: readonly ToolActivity[] | undefined,
  isActive: boolean,
  bubbleType: BubbleType,
  waitingAwaitingInput: boolean,
): string {
  if (bubbleType === 'permission') return NEEDS_APPROVAL_ACTIVITY_TEXT;
  // Only the idle case ("Waiting for input") gets a dedicated label. A finished
  // turn (Stop, waitingAwaitingInput=false) falls through so the checkmark alone
  // signals "done", same as the original behavior.
  if (bubbleType === 'waiting' && waitingAwaitingInput) return WAITING_INPUT_ACTIVITY_TEXT;

  if (tools && tools.length > 0) {
    // Find the latest non-done tool
    const activeTool = [...tools].reverse().find((t) => !t.done);
    if (activeTool) {
      if (activeTool.permissionWait) return NEEDS_APPROVAL_ACTIVITY_TEXT;
      return activeTool.status;
    }
    // All tools done but agent still active (mid-turn) — keep showing last tool status
    if (isActive) {
      const lastTool = tools[tools.length - 1];
      if (lastTool) return lastTool.status;
    }
  }

  return IDLE_ACTIVITY_TEXT;
}

export function getActivityDot(
  tools: readonly ToolActivity[] | undefined,
  isActive: boolean,
  bubbleType: BubbleType,
  subHasPermission: boolean,
): ActivityDot {
  const hasPermission = subHasPermission || tools?.some((t) => t.permissionWait && !t.done);
  if (hasPermission || bubbleType === 'waiting') return 'permission';
  if (isActive && tools?.some((t) => !t.done)) return 'active';
  return null;
}

export function getFuelColor(ratio: number): string {
  if (ratio >= CONTEXT_CRITICAL_THRESHOLD) return CONTEXT_GAUGE_COLOR_CRITICAL;
  if (ratio >= CONTEXT_DANGER_THRESHOLD) return CONTEXT_GAUGE_COLOR_DANGER;
  if (ratio >= CONTEXT_WARN_THRESHOLD) return CONTEXT_GAUGE_COLOR_WARN;
  return CONTEXT_GAUGE_COLOR_OK;
}
