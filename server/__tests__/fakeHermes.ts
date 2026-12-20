import { DatabaseSync } from 'node:sqlite';

import * as fs from 'fs';
import * as path from 'path';

/** A `messages` row as a test writes it: role, tool_call_id, tool_calls (written as JSON), finish_reason. */
export type HermesMessage = Record<string, unknown>;

/** Where Hermes keeps its database under a home directory when HERMES_HOME is unset. */
export function hermesDbPath(home: string): string {
  return path.join(home, '.hermes', 'state.db');
}

/** A subset of hermes_state_common.py's SCHEMA_SQL: only the columns the module reads. In WAL mode, as Hermes keeps
 *  it, so a reader polling it never blocks the test's writes. */
export function openHermesDb(file: string): DatabaseSync {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE sessions (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      started_at REAL NOT NULL,
      ended_at REAL,
      end_reason TEXT,
      cwd TEXT,
      last_activity_at REAL,
      hidden INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      tool_call_id TEXT,
      tool_calls TEXT,
      finish_reason TEXT,
      timestamp REAL NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
  `);
  return db;
}

export function appendMessage(db: DatabaseSync, sessionId: string, row: HermesMessage): void {
  const now = Date.now() / 1000;
  db.prepare(
    `INSERT INTO messages (session_id, role, tool_call_id, tool_calls, finish_reason, timestamp, active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
  ).run(
    sessionId,
    row['role'] as string,
    (row['tool_call_id'] as string | undefined) ?? null,
    row['tool_calls'] ? JSON.stringify(row['tool_calls']) : null,
    (row['finish_reason'] as string | undefined) ?? null,
    now,
  );
  db.prepare('UPDATE sessions SET last_activity_at = ? WHERE id = ?').run(now, sessionId);
}

/** Create a hermes session row, laid out as hermes writes it: a `sessions` row, then its `messages` rows. */
export function hermesSession(
  db: DatabaseSync,
  id: string,
  cwd: string,
  rows: HermesMessage[],
): void {
  const now = Date.now() / 1000;
  db.prepare(
    'INSERT INTO sessions (id, source, started_at, cwd, last_activity_at, hidden) VALUES (?, ?, ?, ?, ?, 0)',
  ).run(id, 'cli', now, cwd, now);
  for (const row of rows) appendMessage(db, id, row);
}

export function endSession(db: DatabaseSync, id: string, reason: string): void {
  db.prepare('UPDATE sessions SET ended_at = ?, end_reason = ? WHERE id = ?').run(
    Date.now() / 1000,
    reason,
    id,
  );
}

export const userPrompt: HermesMessage = { role: 'user' };
export const turnEnded: HermesMessage = { role: 'assistant', finish_reason: 'stop' };

export function toolStart(
  toolCallId: string,
  toolName: string,
  args: Record<string, unknown>,
): HermesMessage {
  return {
    role: 'assistant',
    tool_calls: [{ id: toolCallId, function: { name: toolName, arguments: JSON.stringify(args) } }],
  };
}
