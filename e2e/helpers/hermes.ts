import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Hermes faked at its process boundary, its session store: `~/.hermes/state.db` under a home, written the way Hermes
 * writes it (a `sessions` row, then its `messages` rows, in WAL mode). Only the columns Terrarium reads.
 */
export class FakeHermes {
  private readonly db: DatabaseSync;

  constructor(home: string) {
    const file = path.join(home, '.hermes', 'state.db');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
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
  }

  /** A session in `cwd` whose user just sent a prompt. */
  startSession(id: string, cwd: string): void {
    const now = Date.now() / 1000;
    this.db
      .prepare(
        'INSERT INTO sessions (id, source, started_at, cwd, last_activity_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(id, 'cli', now, cwd, now);
    this.append(id, 'user', null);
  }

  /** The assistant calls one tool. */
  callTool(id: string, toolCallId: string, toolName: string, args: Record<string, unknown>): void {
    this.append(
      id,
      'assistant',
      JSON.stringify([
        { id: toolCallId, function: { name: toolName, arguments: JSON.stringify(args) } },
      ]),
    );
  }

  endSession(id: string, reason: string): void {
    this.db
      .prepare('UPDATE sessions SET ended_at = ?, end_reason = ? WHERE id = ?')
      .run(Date.now() / 1000, reason, id);
  }

  close(): void {
    this.db.close();
  }

  private append(id: string, role: string, toolCalls: string | null): void {
    const now = Date.now() / 1000;
    this.db
      .prepare('INSERT INTO messages (session_id, role, tool_calls, timestamp) VALUES (?, ?, ?, ?)')
      .run(id, role, toolCalls, now);
    this.db.prepare('UPDATE sessions SET last_activity_at = ? WHERE id = ?').run(now, id);
  }
}
