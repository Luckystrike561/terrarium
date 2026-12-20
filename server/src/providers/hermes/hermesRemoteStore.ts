/**
 * Hermes' sessions on another machine, mirrored from what its remote reader prints (hermesRemoteScript.ts) and read
 * as a SessionStore: the same SessionStoreTracker reads it as reads the local database, so a remote session moves its
 * character exactly as a local one does. Only the recently active sessions are mirrored, and a session's message rows
 * are kept only until the cursor open on it reads them.
 */

import type { AgentEvent } from '../../../../core/src/provider.js';
import type {
  ListedSession,
  SessionCursor,
  SessionStore,
} from '../sessionStore/sessionStoreTracker.js';
import type { SqliteRow } from '../sessionStore/sqliteSessionStore.js';
import {
  eventsForMessageRow,
  listedSessionOf,
  sessionEndOf,
  stateFromLastMessage,
} from './hermesTranscript.js';

/** One poll the remote reader printed. */
export interface HermesSnapshot {
  /** The remote clock when it listed `sessions`. */
  readonly now?: number;
  /** The recently active sessions, each a `listSessions` row merged with its `session` row and its last active
   *  message (`last`). Present every listing interval. */
  readonly sessions?: readonly SqliteRow[];
  /** Message rows added since the previous poll, oldest first, each with a numeric `id` and its `session_id`. */
  readonly rows?: readonly SqliteRow[];
}

interface MirroredSession {
  readonly listed: ListedSession;
  /** What the listing said about it: `cwd`, `ended_at`, `end_reason`. */
  readonly row: SqliteRow;
  /** Its last active message, which decides the state a cursor opens in. */
  lastMessage: SqliteRow | undefined;
  /** Its highest message id seen, listed or read since. */
  size: number;
}

export class HermesRemoteStore implements SessionStore {
  private sessions = new Map<string, MirroredSession>();
  /** Message rows not read yet, for each session a cursor was opened on. */
  private readonly unread = new Map<string, SqliteRow[]>();

  apply(snapshot: HermesSnapshot): void {
    if (snapshot.sessions) this.list(snapshot.sessions, snapshot.now);
    for (const row of snapshot.rows ?? []) this.append(row);
  }

  listSessions(): ListedSession[] {
    return [...this.sessions.values()].map((session) => ({
      ...session.listed,
      size: session.size,
    }));
  }

  canonicalKey(sessionRef: string): string {
    return sessionRef;
  }

  open(key: string): SessionCursor | null {
    const session = this.sessions.get(key);
    if (!session) return null;
    const unread: SqliteRow[] = [];
    this.unread.set(key, unread);
    let watermark = session.size;
    return {
      cwd: typeof session.row['cwd'] === 'string' ? session.row['cwd'] : '',
      state: sessionEndOf(session.row) ? 'exited' : stateFromLastMessage(session.lastMessage),
      get size() {
        return watermark;
      },
      read: () => {
        const events: AgentEvent[] = [];
        for (const row of unread.splice(0)) {
          const id = row['id'] as number;
          if (id <= watermark) continue;
          watermark = id;
          events.push(...eventsForMessageRow(row));
        }
        const end = sessionEndOf(this.sessions.get(key)?.row);
        if (end) events.push(end);
        return events;
      },
    };
  }

  /** Replace the mirror with a newer listing. The remote clock may be off this one's, and the tracker compares a
   *  session's last change with this clock, so the listing's times move onto it. */
  private list(rows: readonly SqliteRow[], remoteNow: number | undefined): void {
    const skewMs = remoteNow === undefined ? 0 : Date.now() - remoteNow;
    const sessions = new Map<string, MirroredSession>();
    for (const row of rows) {
      const listed = listedSessionOf(row);
      if (!listed) continue;
      const last = row['last'];
      sessions.set(listed.key, {
        listed: { ...listed, mtimeMs: listed.mtimeMs + skewMs },
        row,
        lastMessage: last && typeof last === 'object' ? (last as SqliteRow) : undefined,
        size: listed.size,
      });
    }
    this.sessions = sessions;
    for (const key of this.unread.keys()) {
      if (!sessions.has(key)) this.unread.delete(key);
    }
  }

  private append(row: SqliteRow): void {
    const key = String(row['session_id']);
    const id = row['id'] as number;
    const session = this.sessions.get(key);
    if (session && id > session.size) {
      session.size = id;
      session.lastMessage = row;
    }
    this.unread.get(key)?.push(row);
  }
}
