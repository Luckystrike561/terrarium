/**
 * What the live office in `godot:check` must show: the current client's seat
 * rule for an agent that joins, taken from its own functions, and the agents
 * followed through the scenario with the look, seat and animation each
 * character must have, and the status badge and speech bubble the current
 * client's own functions give it.
 */
import {
  clearPermissionBubble,
  showPermissionBubble,
  showWaitingBubble,
} from '../../webview-ui/src/office/engine/agentStatus.js';
import { computeOfficeTiles, findCtoSeatId } from '../../webview-ui/src/office/engine/ctoOffice.js';
import { computeRestSeats, seatZone } from '../../webview-ui/src/office/engine/seatAssignment.js';
import {
  speechBubbleOf,
  statusBadgeSprite,
  tickSpeechBubble,
} from '../../webview-ui/src/office/engine/speechBubbles.js';
import {
  getBlockedTiles,
  layoutToSeats,
  layoutToTileMap,
} from '../../webview-ui/src/office/layout/layoutSerializer.js';
import { getWalkableTiles } from '../../webview-ui/src/office/layout/tileMap.js';
import {
  BUBBLE_PERMISSION_SPRITE,
  BUBBLE_WAITING_SPRITE,
  STATUS_DONE_SPRITE,
  STATUS_IDLE_SPRITE,
  STATUS_PERMISSION_SPRITE,
  STATUS_WAITING_INPUT_SPRITE,
  STATUS_WORKING_SPRITE,
} from '../../webview-ui/src/office/sprites/spriteData.js';
import type {
  Character,
  CtoQueueReason,
  OfficeLayout,
  Seat,
  SpriteData,
} from '../../webview-ui/src/office/types.js';
import type { ReferenceOverlay } from './officeReference.js';
import type { Message } from './transportProxy.js';

/** The current client's hue shifts for a palette handed out again: from HUE_SHIFT_MIN_DEG, HUE_SHIFT_RANGE_DEG of them. */
export const HUE_SHIFT_MIN_DEG = 45;
export const HUE_SHIFT_RANGE_DEG = 271;

export type Tile = [col: number, row: number];
/** x, y, width, height in Godot frame px. */
export type FrameRect = [x: number, y: number, width: number, height: number];

/** The current client's bubble and badge sprites, by the name of the file each is drawn from. */
export const OVERLAY_SPRITE_NAMES = new Map<SpriteData, string>([
  [BUBBLE_PERMISSION_SPRITE, 'bubble-permission'],
  [BUBBLE_WAITING_SPRITE, 'bubble-waiting'],
  [STATUS_PERMISSION_SPRITE, 'status-permission'],
  [STATUS_WORKING_SPRITE, 'status-working'],
  [STATUS_WAITING_INPUT_SPRITE, 'status-waiting-input'],
  [STATUS_DONE_SPRITE, 'status-done'],
  [STATUS_IDLE_SPRITE, 'status-idle'],
]);

/** A character drawn for an agent, as the Godot client reports it. */
export interface LiveCharacter {
  id: number;
  sheet: string;
  hueShift: number;
  seat: string | null;
  tile: Tile;
  animation: string;
  /** Its status badge's sprite, null until the overlays' art is fetched. */
  badge: string | null;
  bubble: { sprite: string; alpha: number } | null;
}

export interface LiveLabel {
  id: number;
  /** Where the tag's bottom edge is centred. */
  anchor: [x: number, y: number];
  card: FrameRect;
  text: FrameRect;
  dot: FrameRect | null;
  gauge: FrameRect | null;
  lines: Array<{ text: string; color: string; bold: boolean }>;
}

export interface LiveJar {
  id: string;
  beans: number;
  empty: boolean;
  unavailable: boolean;
  stale: boolean;
  rect: FrameRect;
}

export interface LiveState {
  snapshots: number;
  characters: LiveCharacter[];
  hovered: number | null;
  label: LiveLabel | null;
  jars: LiveJar[];
  readout: { id: string; rect: FrameRect; lines: string[] } | null;
}

/** The parts of a character the current client's bubble and badge functions read. */
type BubbleModel = Pick<
  Character,
  'id' | 'isActive' | 'bubbleType' | 'bubbleTimer' | 'waitingAwaitingInput' | 'ctoQueueSlot'
>;

/** The current client's seat rule for an agent that joins, from its own functions. */
export class SeatRules {
  readonly seats: Map<string, Seat>;
  private readonly lounge: Set<string>;
  private readonly ctoOffice: Set<string>;
  /** Floor tiles no furniture blocks, as `col,row`. */
  private readonly walkable: Set<string>;

  constructor(private readonly layout: OfficeLayout) {
    this.seats = layoutToSeats(layout.furniture);
    this.lounge = computeRestSeats(this.seats, layout.furniture);
    const tileMap = layoutToTileMap(layout);
    const types = new Map(layout.furniture.map((f) => [f.uid, f.type]));
    const ctoSeatId = findCtoSeatId(this.seats, types);
    const ctoSeat = ctoSeatId ? this.seats.get(ctoSeatId) : undefined;
    this.ctoOffice = ctoSeat ? computeOfficeTiles(tileMap, ctoSeat) : new Set();
    this.walkable = new Set(
      getWalkableTiles(tileMap, getBlockedTiles(layout.furniture)).map((t) => `${t.col},${t.row}`),
    );
  }

  /** Desks an agent may be given, in seat order. */
  desks(): Seat[] {
    return this.agentSeats().filter((s) => !this.lounge.has(s.uid));
  }

  /** Every seat outside the CTO's office, in seat order. */
  agentSeats(): Seat[] {
    return [...this.seats.values()].filter((s) => !this.ctoOffice.has(`${s.seatCol},${s.seatRow}`));
  }

  /** The seats the current client may give an agent joining with `saved` and `areas` while `taken` are held. */
  allowed(saved: string | undefined, areas: string[], taken: Set<string>): Set<string> {
    const free = this.agentSeats().filter((s) => !taken.has(s.uid));
    const freeDesks = free.filter((s) => !this.lounge.has(s.uid));
    const freeLounge = free.filter((s) => this.lounge.has(s.uid));
    if (saved && free.some((s) => s.uid === saved)) {
      if (!this.lounge.has(saved) || freeDesks.length === 0) return new Set([saved]);
    }
    const pool = freeDesks.length > 0 ? freeDesks : freeLounge;
    const inAreas = pool.filter((s) => areas.includes(this.areaOf(s) ?? ''));
    const outsideAreas = pool.filter((s) => this.areaOf(s) === null);
    const picks = inAreas.length > 0 ? inAreas : outsideAreas.length > 0 ? outsideAreas : pool;
    return new Set(picks.map((s) => s.uid));
  }

  /**
   * The seats the current client may give each of `count` agents of no area
   * joining one after the other while `taken` are held: the free seats of the
   * class it has reached, desks before lounge seats and outside areas before in one,
   * then null for an agent no seat is left for.
   */
  allowedInTurn(taken: Set<string>, count: number): Array<Set<string> | null> {
    const free = this.agentSeats().filter((s) => !taken.has(s.uid));
    const classes = [false, true].flatMap((isLounge) =>
      [true, false].map((isOutsideAreas) =>
        free.filter(
          (s) =>
            this.lounge.has(s.uid) === isLounge && (this.areaOf(s) === null) === isOutsideAreas,
        ),
      ),
    );
    const turns = classes.flatMap((seats) => seats.map(() => new Set(seats.map((s) => s.uid))));
    return Array.from({ length: count }, (_, i) => turns[i] ?? null);
  }

  /** Whether an agent no seat is left for may stand on `tile`: a walkable floor tile outside the CTO's office. */
  isStandingTile([col, row]: Tile): boolean {
    return this.walkable.has(`${col},${row}`) && !this.ctoOffice.has(`${col},${row}`);
  }

  tileOf(seatId: string): Tile | null {
    const seat = this.seats.get(seatId);
    return seat ? [seat.seatCol, seat.seatRow] : null;
  }

  private areaOf(seat: Seat): string | null {
    return seatZone(seat.uid, this.seats, this.layout.areaTiles, this.layout.cols);
  }
}

/** What one agent's character must show. */
interface ExpectedAgent {
  /** The palette, or null for an agent the server sent none for. */
  palette: number | null;
  /** The sheets it may be drawn from: its palette's, or the current client's pick until it took one. */
  sheets: Set<string>;
  /** Its hue shift, or null for any hue shift the current client gives a repeated palette. */
  hueShift: number | null;
  /**
   * The seats it may sit on: the current client's choice when it joined,
   * then the one it took. Null for an agent that joined with every seat taken.
   */
  seats: Set<string> | null;
  animation: string;
}

/** The agents the office must draw, followed through the scenario. */
export class ExpectedAgents {
  private readonly agents = new Map<number, ExpectedAgent>();
  /**
   * Each agent as the current client's bubble and badge functions see it,
   * the CTO queue reduced to whether the agent is in it: this client has no
   * queue to run out of spots.
   */
  private readonly bubbles = new Map<number, Character>();

  constructor(
    private readonly agentSheets: string[],
    private readonly rules: SeatRules,
  ) {}

  join(id: number, look: Message, seats: Set<string> | null, animation: string): void {
    const palette = look.palette as number;
    this.agents.set(id, {
      palette,
      sheets: new Set([this.agentSheets[palette % this.agentSheets.length]]),
      hueShift: (look.hueShift as number | undefined) ?? 0,
      seats,
      animation,
    });
    this.resetActivity(id);
  }

  /**
   * An agent the server sent no palette for, drawn as the current client
   * picks one: a palette the fewest characters have, hue-shifted only once
   * every palette is taken.
   */
  joinWithoutPalette(id: number, seats: Set<string>, animation: string): void {
    const counts = this.agentSheets.map(() => 0);
    for (const agent of this.agents.values()) {
      if (agent.palette !== null) counts[agent.palette % counts.length]++;
    }
    const fewest = Math.min(...counts);
    this.agents.set(id, {
      palette: null,
      sheets: new Set(this.agentSheets.filter((_, palette) => counts[palette] === fewest)),
      hueShift: fewest === 0 ? 0 : null,
      seats,
      animation,
    });
    this.resetActivity(id);
  }

  leave(id: number): void {
    this.agents.delete(id);
    this.bubbles.delete(id);
  }

  /** Back to how the current client creates a character: active, no bubble, as a resync leaves it before the replay. */
  resetActivity(id: number): void {
    const model: BubbleModel = {
      id,
      isActive: true,
      bubbleType: null,
      bubbleTimer: 0,
      waitingAwaitingInput: false,
      ctoQueueSlot: null,
    };
    this.bubbles.set(id, model as Character);
  }

  /** A tool starts with no permission pending: the agent is active again and its permission bubble goes. */
  startTool(id: number, animation: string): void {
    this.bubbles.get(id)!.isActive = true;
    this.leaveQueue(id, 'input');
    this.clearPermission(id, animation);
  }

  /** The agent's tools clear, and its permission bubble with them. */
  clearTools(id: number, animation: string): void {
    this.clearPermission(id, animation);
  }

  /** The turn ends with nothing pending. */
  endTurn(id: number, animation: string): void {
    this.stopTurn(id, animation, false);
  }

  /** The turn ends on a question to the user. */
  waitForInput(id: number, animation: string): void {
    this.stopTurn(id, animation, true);
  }

  requestPermission(id: number, animation: string): void {
    showPermissionBubble(id, this.bubbles, (agent, reason) => this.joinQueue(agent, reason));
    this.play(id, animation);
  }

  clearPermission(id: number, animation: string): void {
    clearPermissionBubble(id, this.bubbles, (agent, reason) => this.leaveQueue(agent, reason));
    this.play(id, animation);
  }

  /** Moves the office clock on, which runs finished turns' bubbles down. */
  advance(seconds: number): void {
    for (const model of this.bubbles.values()) tickSpeechBubble(model, seconds);
  }

  /** Agent `id` as the current client's bubble and badge functions see it. */
  characterOf(id: number): Readonly<BubbleModel> {
    return this.bubbles.get(id)!;
  }

  /** The badge and bubble agent `id`'s character must show, `seated` or not. */
  overlayOf(id: number, seated: boolean): ReferenceOverlay {
    const model = this.bubbles.get(id)!;
    return { seated, badge: statusBadgeSprite(model), bubble: speechBubbleOf(model) };
  }

  private stopTurn(id: number, animation: string, awaitingInput: boolean): void {
    this.bubbles.get(id)!.isActive = false;
    showWaitingBubble(
      id,
      awaitingInput,
      this.bubbles,
      (agent, reason) => this.joinQueue(agent, reason),
      (agent, reason) => this.leaveQueue(agent, reason),
    );
    this.play(id, animation);
  }

  /** The current client's CTO queue for one agent: a permission request is never replaced by waiting for input. */
  private joinQueue(id: number, reason: CtoQueueReason): void {
    const model = this.bubbles.get(id)!;
    if (model.ctoQueueSlot?.reason === 'permission') return;
    model.ctoQueueSlot = {
      col: 0,
      row: 0,
      facing: 0,
      seated: false,
      reason,
    } as Character['ctoQueueSlot'];
  }

  private leaveQueue(id: number, reason?: CtoQueueReason): void {
    const model = this.bubbles.get(id)!;
    if (!model.ctoQueueSlot || (reason && model.ctoQueueSlot.reason !== reason)) return;
    model.ctoQueueSlot = null;
  }

  play(id: number, animation: string): void {
    this.agents.get(id)!.animation = animation;
  }

  ids(): number[] {
    return [...this.agents.keys()];
  }

  /** The seats of the agents already settled. */
  takenSeats(): Set<string> {
    return new Set(
      [...this.agents.values()].flatMap((a) => (a.seats?.size === 1 ? [...a.seats] : [])),
    );
  }

  /** Pins each agent to the seat and the look it took. */
  settle(state: LiveState): void {
    for (const ch of state.characters) {
      const agent = this.agents.get(ch.id);
      if (!agent) continue;
      if (agent.seats && ch.seat) agent.seats = new Set([ch.seat]);
      if (agent.palette === null && agent.sheets.has(ch.sheet)) {
        agent.palette = this.agentSheets.indexOf(ch.sheet);
        agent.sheets = new Set([ch.sheet]);
        agent.hueShift = ch.hueShift;
      }
    }
  }

  mismatches(state: LiveState, label: string): string[] {
    const failures: string[] = [];
    const drawn = state.characters.map((c) => c.id);
    const twice = drawn.filter((id, i) => drawn.indexOf(id) !== i);
    if (twice.length > 0) failures.push(`${label}: ${twice.join(', ')} drawn twice`);
    const seats = state.characters.flatMap((c) => (c.seat ? [c.seat] : []));
    const shared = seats.filter((seat, i) => seats.indexOf(seat) !== i);
    if (shared.length > 0) failures.push(`${label}: seats ${shared.join(', ')} taken twice`);
    for (const id of drawn) {
      if (!this.agents.has(id))
        failures.push(`${label}: ${id} drawn, the server has no such agent here`);
    }
    for (const [id, agent] of this.agents) {
      const ch = state.characters.find((c) => c.id === id);
      if (!ch) {
        failures.push(`${label}: ${id} is not drawn`);
        continue;
      }
      const hueShiftMatches =
        agent.hueShift === null
          ? ch.hueShift >= HUE_SHIFT_MIN_DEG &&
            ch.hueShift < HUE_SHIFT_MIN_DEG + HUE_SHIFT_RANGE_DEG
          : ch.hueShift === agent.hueShift;
      if (!agent.sheets.has(ch.sheet) || !hueShiftMatches) {
        failures.push(
          `${label}: ${id} drawn from ${ch.sheet} at hue ${ch.hueShift}, expected one of ${[...agent.sheets].join(', ')} at ${agent.hueShift ?? 'a repeat hue shift'}`,
        );
      }
      if (ch.animation !== agent.animation) {
        failures.push(`${label}: ${id} plays ${ch.animation}, expected ${agent.animation}`);
      }
      failures.push(...this.overlayMismatches(id, ch, label));
      failures.push(...this.placementMismatches(id, agent, ch, label));
    }
    return failures;
  }

  private overlayMismatches(id: number, ch: LiveCharacter, label: string): string[] {
    const { badge, bubble } = this.overlayOf(id, ch.seat !== null);
    const failures: string[] = [];
    const badgeName = badge ? OVERLAY_SPRITE_NAMES.get(badge) : null;
    if (ch.badge !== badgeName) {
      failures.push(`${label}: ${id} shows badge ${ch.badge}, expected ${badgeName}`);
    }
    const bubbleName = bubble ? OVERLAY_SPRITE_NAMES.get(bubble.sprite) : null;
    const drawnBubble = ch.bubble?.sprite ?? null;
    if (
      drawnBubble !== bubbleName ||
      Math.abs((ch.bubble?.alpha ?? 0) - (bubble?.alpha ?? 0)) > 1e-6
    ) {
      failures.push(
        `${label}: ${id} shows bubble ${JSON.stringify(ch.bubble)}, expected ${bubbleName} at ${bubble?.alpha}`,
      );
    }
    return failures;
  }

  private placementMismatches(
    id: number,
    agent: ExpectedAgent,
    ch: LiveCharacter,
    label: string,
  ): string[] {
    if (!agent.seats) {
      if (ch.seat !== null || !this.rules.isStandingTile(ch.tile)) {
        return [
          `${label}: ${id} on seat ${ch.seat} at ${ch.tile}, expected standing on a walkable tile`,
        ];
      }
      return [];
    }
    if (!ch.seat || !agent.seats.has(ch.seat)) {
      return [`${label}: ${id} on seat ${ch.seat}, expected one of ${[...agent.seats].join(', ')}`];
    }
    const tile = this.rules.tileOf(ch.seat);
    if (JSON.stringify(ch.tile) !== JSON.stringify(tile)) {
      return [`${label}: ${id} on tile ${ch.tile}, its seat ${ch.seat} is on ${tile}`];
    }
    return [];
  }
}
