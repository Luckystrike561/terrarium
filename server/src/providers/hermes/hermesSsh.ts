/**
 * Hermes on another machine, read over OpenSSH without mounting anything. One `ssh` per connection runs Node there
 * (HERMES_REMOTE_COMMAND) on the reader from hermesRemoteScript.ts, written to its standard input, and every line the
 * reader prints feeds a HermesRemoteStore that the local module's SessionStoreTracker reads. When `ssh` exits or falls
 * silent, the link says why, its sessions end, and it is set up again after a delay that doubles per failure in a row.
 *
 * Authentication is the shared SSH login's (sshLogin.ts): OpenSSH's own, or the connection's stored password through
 * askpass. The remote command line is the fixed HERMES_REMOTE_COMMAND, nothing more.
 */

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import * as readline from 'node:readline';

import type { ModuleHandle, RemoteSessionWatcher } from '../../../../core/src/provider.js';
import {
  describeSpawnError,
  type SshInvocation,
  sshInvocation,
  type SshLogin,
} from '../../sshLogin.js';
import {
  type SessionStoreTiming,
  SessionStoreTracker,
} from '../sessionStore/sessionStoreTracker.js';
import type { SqliteRow } from '../sessionStore/sqliteSessionStore.js';
import {
  HERMES_REMOTE_COMMAND,
  NODE_SQLITE_MIN_VERSION,
  SHELL_COMMAND_NOT_FOUND_STATUS,
} from './constants.js';
import { hermesRemoteScript } from './hermesRemoteScript.js';
import { HermesRemoteStore, type HermesSnapshot } from './hermesRemoteStore.js';

export interface HermesSshOptions extends SshLogin {
  /** The local module's timing: the remote reader polls and lists at its pace, and the tracker reads at it. */
  readonly timing: SessionStoreTiming;
  /** Delay before the first retry after a failure, doubled per failure in a row up to `maxRetryMs`. */
  readonly firstRetryMs: number;
  readonly maxRetryMs: number;
  /** A link whose reader printed nothing for this long is dropped and set up again. */
  readonly silenceMs: number;
}

/** The reader's last line when it cannot read Hermes' database. */
interface HermesReadError {
  readonly error: string;
  readonly detail?: string;
}

/** One line of the reader's output, or undefined for anything else on the channel, such as a login script's echo.
 *  The reader's rows come straight from SQLite, so only the line's own shape is checked. */
export function parseHermesLine(line: string): HermesSnapshot | HermesReadError | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const { error, detail, now, sessions, rows } = parsed as Record<string, unknown>;
  if (typeof error === 'string') {
    return { error, detail: typeof detail === 'string' ? detail : undefined };
  }
  if (!Array.isArray(sessions) && !Array.isArray(rows)) return undefined;
  return {
    now: typeof now === 'number' ? now : undefined,
    sessions: Array.isArray(sessions) ? (sessions as SqliteRow[]) : undefined,
    rows: Array.isArray(rows) ? (rows as SqliteRow[]) : undefined,
  };
}

function describeReadError({ error, detail }: HermesReadError, target: string): string {
  switch (error) {
    case 'noSqlite':
      return `node ${detail ?? ''} on ${target} has no node:sqlite: Hermes is read with Node ${NODE_SQLITE_MIN_VERSION} or later`;
    case 'noDatabase':
      return `no Hermes database at ${detail ?? 'its default path'} on ${target}`;
    default:
      return `cannot read the Hermes database on ${target}: ${detail ?? error}`;
  }
}

/** One `ssh` running the reader, its output read line by line until it ends or is closed. */
class HermesReaderRun {
  private readonly child: ChildProcessWithoutNullStreams;
  private lastStderrLine: string | undefined;
  private readError: string | undefined;
  private isClosed = false;

  constructor(
    ssh: SshInvocation,
    private readonly target: string,
    program: string,
    private readonly onSnapshot: (snapshot: HermesSnapshot) => void,
    private readonly onEnd: (message: string) => void,
  ) {
    const child = spawn(ssh.command, [...ssh.options, '--', target, HERMES_REMOTE_COMMAND], {
      env: ssh.env,
    });
    this.child = child;
    // ssh may exit before it reads the program: its exit status and stderr then say why.
    child.stdin.on('error', () => {});
    child.stdin.end(program);
    readline.createInterface({ input: child.stdout }).on('line', (line) => this.onLine(line));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => this.recordStderr(chunk));
    child.on('error', (err: NodeJS.ErrnoException) => this.finish(describeSpawnError(err.code)));
    child.on('close', (code) => this.finish(this.readError ?? this.exitMessage(code)));
  }

  /** Kill `ssh` and stop reading. onEnd is not called. */
  close(): void {
    this.isClosed = true;
    this.child.kill();
    // The remote reader holds the other end until its next write fails.
    this.child.stdout.destroy();
    this.child.stderr.destroy();
  }

  private onLine(line: string): void {
    if (this.isClosed) return;
    const parsed = parseHermesLine(line);
    if (!parsed) return;
    if ('error' in parsed) this.readError = describeReadError(parsed, this.target);
    else this.onSnapshot(parsed);
  }

  private exitMessage(code: number | null): string {
    if (code === SHELL_COMMAND_NOT_FOUND_STATUS) return `node not found on ${this.target}`;
    return this.lastStderrLine ?? `ssh to ${this.target} exited with code ${code}`;
  }

  private recordStderr(chunk: string): void {
    const lines = chunk
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    this.lastStderrLine = lines.at(-1) ?? this.lastStderrLine;
  }

  private finish(message: string): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.onEnd(message);
  }
}

/** Read the remote sessions once through a fresh `ssh`. Resolves with why they could not be read, or undefined. */
export async function probeHermesOverSsh(options: HermesSshOptions): Promise<string | undefined> {
  const ssh = await sshInvocation(options);
  return await new Promise((resolve) => {
    let run: HermesReaderRun | undefined;
    let hasRead = false;
    const deadline = setTimeout(() => {
      run?.close();
      resolve(`ssh to ${options.target} did not answer within ${options.silenceMs} ms`);
    }, options.silenceMs);
    run = new HermesReaderRun(
      ssh,
      options.target,
      hermesRemoteScript(options.timing, true),
      () => {
        hasRead = true;
      },
      (message) => {
        clearTimeout(deadline);
        resolve(hasRead ? undefined : message);
      },
    );
  });
}

/**
 * A Hermes on another machine, watched until stop(). The first poll the reader prints makes the link `connected`
 * and starts a tracker over a fresh mirror. A failure stops both, reads as `error` (`reconnecting` once the link
 * worked) with its reason, and the link is set up again after the current delay.
 */
export class HermesSshLink implements ModuleHandle {
  private readonly program: string;
  private run: HermesReaderRun | null = null;
  private store: HermesRemoteStore | null = null;
  private tracker: SessionStoreTracker | null = null;
  private retryTimer: NodeJS.Timeout | undefined;
  private silenceTimer: NodeJS.Timeout | undefined;
  private retryMs: number;
  private hasConnected = false;
  private isStopped = false;

  constructor(
    private readonly options: HermesSshOptions,
    private readonly watcher: RemoteSessionWatcher,
  ) {
    this.program = hermesRemoteScript(options.timing, false);
    this.retryMs = options.firstRetryMs;
  }

  start(): void {
    this.watcher.onState('connecting');
    void this.setUp();
  }

  stop(): void {
    this.isStopped = true;
    clearTimeout(this.retryTimer);
    this.tearDown();
  }

  private async setUp(): Promise<void> {
    const ssh = await sshInvocation(this.options);
    if (this.isStopped) return;
    this.run = new HermesReaderRun(
      ssh,
      this.options.target,
      this.program,
      (snapshot) => this.onSnapshot(snapshot),
      (message) => this.fail(message),
    );
    this.expectAnswer();
  }

  private onSnapshot(snapshot: HermesSnapshot): void {
    this.expectAnswer();
    if (this.store) {
      this.store.apply(snapshot);
      return;
    }
    const store = new HermesRemoteStore();
    store.apply(snapshot);
    this.store = store;
    this.hasConnected = true;
    this.retryMs = this.options.firstRetryMs;
    this.watcher.onState('connected');
    this.tracker = new SessionStoreTracker(this.watcher, store, this.options.timing);
  }

  /** Fail unless the reader prints again within the silence limit: only a hung link stays quiet that long. */
  private expectAnswer(): void {
    clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(
      () =>
        this.fail(`Hermes on ${this.options.target} sent nothing for ${this.options.silenceMs} ms`),
      this.options.silenceMs,
    );
  }

  private fail(message: string): void {
    this.tearDown();
    if (this.isStopped) return;
    this.watcher.onState(this.hasConnected ? 'reconnecting' : 'error', message);
    this.retryTimer = setTimeout(() => void this.setUp(), this.retryMs);
    this.retryMs = Math.min(this.retryMs * 2, this.options.maxRetryMs);
  }

  private tearDown(): void {
    clearTimeout(this.silenceTimer);
    this.tracker?.stop();
    this.tracker = null;
    this.store = null;
    this.run?.close();
    this.run = null;
  }
}
