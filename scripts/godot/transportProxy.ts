/**
 * The page's transport to /ws, run through `godot:check`: every frame
 * forwarded both ways, each server message noted with when it reached the
 * page, frames of the check's own sent to the page, and the page cut off
 * while the server side stays open to see what it misses.
 */
import { setTimeout as sleep } from 'node:timers/promises';

import type { Page, WebSocketRoute } from '@playwright/test';

/** omp finds a new or deleted session within 3 s and reads a live one every second. */
export const SERVER_TIMEOUT_MS = 15_000;
export const POLL_MS = 20;
const DROP_CLOSE_CODE = 1001;
const REFUSE_CLOSE_CODE = 1013;

export type Message = Record<string, unknown>;

/** A server message the proxy saw. */
export interface ServerFrame {
  message: Message;
  /** When it reached the page, or null when the page was cut off. */
  deliveredAt: number | null;
}

export class TransportProxy {
  /** Every server message seen, each time the transport opened, in order. */
  readonly frames: ServerFrame[] = [];
  /** How many times the page's transport opened through to the server. */
  opens = 0;
  private page: WebSocketRoute | null = null;
  private upstream: WebSocketRoute | null = null;
  private isRefusing = false;

  attach(page: Page): Promise<void> {
    return page.routeWebSocket(/\/ws$/, (ws) => this.accept(ws));
  }

  /** Sends `frames` to the page as if the server had. */
  send(frames: Array<string | Buffer>): void {
    if (!this.page) throw new Error('the page is cut off');
    for (const frame of frames) this.page.send(frame);
  }

  /** Cuts the page off and refuses to reopen its transport, while the server side stays open to see what it misses. */
  drop(): void {
    this.isRefusing = true;
    const page = this.page;
    this.page = null;
    page?.close({ code: DROP_CLOSE_CODE, reason: 'dropped by godot:check' });
  }

  /** Lets the page's next transport through. */
  restore(): void {
    this.isRefusing = false;
  }

  /** The first server message from index `since` on that `accept` takes, waiting for it. */
  async waitForFrame(accept: (message: Message) => boolean, since: number): Promise<ServerFrame> {
    const deadline = Date.now() + SERVER_TIMEOUT_MS;
    for (;;) {
      const frame = this.frames.slice(since).find((f) => accept(f.message));
      if (frame) return frame;
      if (Date.now() > deadline) {
        throw new Error(`no such server message within ${SERVER_TIMEOUT_MS} ms`);
      }
      await sleep(POLL_MS);
    }
  }

  private accept(ws: WebSocketRoute): void {
    if (this.isRefusing) {
      ws.close({ code: REFUSE_CLOSE_CODE, reason: 'refused by godot:check' });
      return;
    }
    this.upstream?.close();
    this.opens++;
    const upstream = ws.connectToServer();
    this.page = ws;
    this.upstream = upstream;
    ws.onMessage((frame) => upstream.send(frame));
    // A close the page starts is passed on and finished here. The page side
    // the check drops itself keeps its server side open, to see what it misses.
    ws.onClose((code, reason) => {
      if (this.page !== ws) return;
      this.page = null;
      upstream.close();
      ws.close({ code, reason });
    });
    upstream.onClose((code, reason) => {
      if (this.page !== ws) return;
      this.page = null;
      ws.close({ code, reason });
    });
    upstream.onMessage((frame) => {
      const isDelivered = this.page === ws;
      if (isDelivered) ws.send(frame);
      this.frames.push({
        message: parseMessage(frame),
        deliveredAt: isDelivered ? Date.now() : null,
      });
    });
  }
}

function parseMessage(frame: string | Buffer): Message {
  try {
    const message: unknown = JSON.parse(frame.toString());
    return message && typeof message === 'object' ? (message as Message) : {};
  } catch {
    return {};
  }
}
