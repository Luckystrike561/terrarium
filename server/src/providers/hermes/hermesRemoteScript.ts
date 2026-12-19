/**
 * The program `ssh` hands to Node on a machine whose Hermes is read over SSH. It opens Hermes' database where the
 * local module finds it (`$HERMES_HOME/state.db`, else `~/.hermes/state.db`) and prints one JSON line per poll:
 *
 *   { rows }               the message rows added since the previous poll (absent on the first)
 *   { now, sessions, ... } every listing interval, also the recently active sessions, each a `listSessions` row
 *                          merged with its `session` row and its last active message (`last`), and the remote clock
 *   { error, detail }      why it cannot read: its last line before it exits
 *
 * It never writes: the connection is read-only and query-only, and each poll is one read transaction, so it sees one
 * consistent snapshot and holds it only while it reads. A closed output ends it, which is how stopping `ssh` stops
 * it. It runs as plain JavaScript on whatever Node the remote has, so it is a string and not compiled code.
 */

import type { SessionStoreTiming } from '../sessionStore/sessionStoreTracker.js';
import {
  HERMES_HOME_DIR_UNIX,
  HERMES_HOME_DIR_WINDOWS,
  HERMES_HOME_ENV_VAR,
  HERMES_REMOTE_MAX_ROWS,
  HERMES_STATE_DB_FILENAME,
} from './constants.js';
import { HERMES_QUERIES } from './hermesTranscript.js';

const IMPORTS = `import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';`;

const PROGRAM = String.raw`
const print = (message) => process.stdout.write(JSON.stringify(message) + '\n');
process.stdout.on('error', () => process.exit(0));

const fail = (error, detail) => {
  print({ error, detail });
  process.exitCode = 1;
};

const home =
  process.env[config.homeEnv] ||
  (process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA || homedir(), config.homeDirWindows)
    : join(homedir(), config.homeDir));
const file = join(home, config.databaseFile);

// A static import would fail to load on a Node without node:sqlite instead of saying so.
const sqlite = await import('node:sqlite').catch(() => undefined);
if (!sqlite) fail('noSqlite', process.version);
else if (!existsSync(file)) fail('noDatabase', file);
else watch(sqlite);

function watch(sqlite) {
  let db;
  let queries;
  try {
    db = new sqlite.DatabaseSync(file, { readOnly: true });
    db.exec('PRAGMA query_only = ON');
    queries = Object.fromEntries(
      Object.entries(config.queries).map(([name, sql]) => [name, db.prepare(sql)]),
    );
  } catch (error) {
    fail('unreadable', error.message);
    return;
  }

  const isRecent = (row, now) =>
    row.hidden !== 1 &&
    Math.max(row.ended_at ?? 0, row.last_activity_at ?? 0, row.started_at ?? 0, row.last_msg_ts ?? 0) * 1000 >=
      now - config.activeWindowMs;

  const recentSessions = (now) =>
    queries.listSessions
      .all()
      .filter((row) => isRecent(row, now))
      .map((row) => ({
        ...row,
        ...queries.session.get(row.id),
        last: queries.lastMessage.get(row.id) ?? null,
      }));

  let lastId;
  let listedAt = -Infinity;
  const read = () => {
    const now = Date.now();
    const message = {};
    db.exec('BEGIN');
    try {
      if (lastId === undefined) {
        lastId = queries.lastMessageId.get().id;
      } else {
        message.rows = queries.messagesAfter.all(lastId, config.maxRows);
        if (message.rows.length > 0) lastId = message.rows[message.rows.length - 1].id;
      }
      if (now - listedAt >= config.listMs) {
        listedAt = now;
        message.now = now;
        message.sessions = recentSessions(now);
      }
    } finally {
      db.exec('COMMIT');
    }
    print(message);
  };

  let timer;
  const poll = () => {
    try {
      read();
      return true;
    } catch (error) {
      clearInterval(timer);
      try {
        db.close();
      } catch {}
      fail('unreadable', error.message);
      return false;
    }
  };
  if (!poll()) return;
  if (config.once) db.close();
  else timer = setInterval(poll, config.pollMs);
}
`;

/** The program, set to poll and list at the local module's pace, with the queries it shares with the local reader.
 *  `once` makes it print one poll and exit: the check a connection passes before it is saved. */
export function hermesRemoteScript(timing: SessionStoreTiming, once: boolean): string {
  const config = {
    pollMs: timing.pollMs,
    listMs: timing.discoveryMs,
    activeWindowMs: timing.activeWindowMs,
    once,
    homeEnv: HERMES_HOME_ENV_VAR,
    homeDir: HERMES_HOME_DIR_UNIX,
    homeDirWindows: HERMES_HOME_DIR_WINDOWS,
    databaseFile: HERMES_STATE_DB_FILENAME,
    maxRows: HERMES_REMOTE_MAX_ROWS,
    queries: {
      listSessions: HERMES_QUERIES.listSessions,
      session: HERMES_QUERIES.session,
      lastMessage: HERMES_QUERIES.lastMessage,
      lastMessageId: 'SELECT COALESCE(MAX(id), 0) AS id FROM messages',
      messagesAfter:
        'SELECT id, session_id, role, tool_call_id, tool_calls, finish_reason FROM messages WHERE id > ? AND active = 1 ORDER BY id LIMIT ?',
    },
  };
  return `${IMPORTS}\nconst config = ${JSON.stringify(config)};\n${PROGRAM}`;
}
