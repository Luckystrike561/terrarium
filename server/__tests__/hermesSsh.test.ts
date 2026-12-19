import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentEvent, LinkState, RemoteSessionWatcher } from '../../core/src/provider.js';
import { HermesRemoteStore } from '../src/providers/hermes/hermesRemoteStore.js';
import {
  HermesSshLink,
  type HermesSshOptions,
  parseHermesLine,
  probeHermesOverSsh,
} from '../src/providers/hermes/hermesSsh.js';
import {
  appendMessage,
  endSession,
  hermesDbPath,
  hermesSession,
  openHermesDb,
  toolStart,
  turnEnded,
  userPrompt,
} from './fakeHermes.js';

const FAKE_SSH = path.join(__dirname, '../../e2e/fixtures/fake-ssh.cjs');
const WAIT_TIMEOUT_MS = 10_000;
const WAIT_POLL_MS = 20;
const ACTIVE_WINDOW_MS = 30 * 60 * 1000;
const FIRST_RETRY_MS = 100;
const MAX_RETRY_MS = 200;
const SILENCE_MS = 5000;

/** Polls a condition on the real clock: these tests drive a real `ssh` stand-in and a real Node reader behind it,
 *  whose I/O fake timers cannot advance. setImmediate keeps it polling while setTimeout is faked. */
async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((resolve) => setImmediate(resolve));
    if (!vi.isFakeTimers()) await new Promise((resolve) => setTimeout(resolve, WAIT_POLL_MS));
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function watch(): {
  watcher: RemoteSessionWatcher;
  states: { state: LinkState; message?: string }[];
  events: { sessionId: string; event: AgentEvent }[];
} {
  const states: { state: LinkState; message?: string }[] = [];
  const events: { sessionId: string; event: AgentEvent }[] = [];
  return {
    watcher: {
      emit: (sessionId, event) => events.push({ sessionId, event }),
      onState: (state, message) => states.push({ state, message }),
      log: () => {},
    },
    states,
    events,
  };
}

describe('parseHermesLine', () => {
  it("reads the reader's polls and its error, and skips anything else on the channel", () => {
    expect(parseHermesLine('{"now":5,"sessions":[{"id":"a"}]}')).toEqual({
      now: 5,
      sessions: [{ id: 'a' }],
      rows: undefined,
    });
    expect(parseHermesLine('{"rows":[]}')).toEqual({
      now: undefined,
      sessions: undefined,
      rows: [],
    });
    expect(parseHermesLine('{"error":"noDatabase","detail":"/h/state.db"}')).toEqual({
      error: 'noDatabase',
      detail: '/h/state.db',
    });
    for (const line of ['Welcome to Ubuntu 24.04', '42', 'null', '{"motd":true}', '{"rows":7}']) {
      expect(parseHermesLine(line)).toBeUndefined();
    }
  });
});

describe('HermesRemoteStore', () => {
  /** Seconds on the remote clock, as Hermes writes its timestamps. */
  const REMOTE_NOW_MS = 1_700_000_000_000;
  const LOCAL_NOW_MS = REMOTE_NOW_MS + 60_000;
  const remoteSeconds = (ms: number) => ms / 1000;

  function listing(overrides: Record<string, unknown> = {}) {
    return {
      now: REMOTE_NOW_MS,
      sessions: [
        {
          id: 'live',
          hidden: 0,
          started_at: remoteSeconds(REMOTE_NOW_MS - 5000),
          last_activity_at: remoteSeconds(REMOTE_NOW_MS - 1000),
          ended_at: null,
          end_reason: null,
          size: 3,
          last_msg_ts: remoteSeconds(REMOTE_NOW_MS - 1000),
          cwd: '/srv/app',
          last: { role: 'user', tool_calls: null, finish_reason: null },
          ...overrides,
        },
      ],
    };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(LOCAL_NOW_MS);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists a session on this machine's clock, opens it at its end, and reads only what follows", () => {
    const store = new HermesRemoteStore();
    store.apply(listing());

    expect(store.listSessions()).toEqual([{ key: 'live', mtimeMs: LOCAL_NOW_MS - 1000, size: 3 }]);
    const cursor = store.open('live')!;
    expect(cursor).toMatchObject({ cwd: '/srv/app', state: 'working', size: 3 });

    store.apply({
      rows: [
        { id: 2, session_id: 'live', role: 'user' },
        {
          id: 4,
          session_id: 'live',
          role: 'assistant',
          tool_calls: JSON.stringify([
            { id: 't1', function: { name: 'read_file', arguments: '{"path":"/srv/app/PLAN.md"}' } },
          ]),
        },
        { id: 5, session_id: 'live', role: 'tool', tool_call_id: 't1' },
        { id: 6, session_id: 'other', role: 'user' },
      ],
    });

    expect(cursor.read()).toEqual([
      {
        kind: 'toolStart',
        toolId: 't1',
        toolName: 'read_file',
        input: { path: '/srv/app/PLAN.md' },
      },
      { kind: 'toolEnd', toolId: 't1' },
    ]);
    expect(cursor.size).toBe(5);
    expect(cursor.read()).toEqual([]);
  });

  it('ends a session once a listing says Hermes closed it, and opens a closed one as exited', () => {
    const store = new HermesRemoteStore();
    store.apply(listing());
    const cursor = store.open('live')!;

    store.apply(listing({ ended_at: remoteSeconds(REMOTE_NOW_MS), end_reason: 'user_exit' }));

    expect(cursor.read()).toEqual([{ kind: 'sessionEnd', reason: 'user_exit' }]);
    expect(store.open('live')?.state).toBe('exited');
  });

  it('opens nothing for a session the last listing left out, and keeps no rows for it', () => {
    const store = new HermesRemoteStore();
    store.apply(listing());
    const cursor = store.open('live')!;

    store.apply({ now: REMOTE_NOW_MS, sessions: [] });
    store.apply({ rows: [{ id: 9, session_id: 'live', role: 'user' }] });

    expect(store.open('live')).toBeNull();
    expect(store.listSessions()).toEqual([]);
    expect(cursor.read()).toEqual([]);
  });
});

describe.skipIf(process.platform === 'win32')('Hermes over SSH (fake OpenSSH client)', () => {
  let tmpDir: string;
  let binDir: string;
  let remoteHome: string;
  let link: HermesSshLink | undefined;

  function options(target: string): HermesSshOptions {
    return {
      target,
      sshCommand: path.join(binDir, 'ssh'),
      timing: { discoveryMs: 60, pollMs: 20, activeWindowMs: ACTIVE_WINDOW_MS },
      firstRetryMs: FIRST_RETRY_MS,
      maxRetryMs: MAX_RETRY_MS,
      silenceMs: SILENCE_MS,
    };
  }

  function sshPids(): number[] {
    const log = path.join(binDir, 'fake-ssh-pids.log');
    if (!fs.existsSync(log)) return [];
    return fs
      .readFileSync(log, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => Number(line.split(' ')[0]));
  }

  function startLink(target: string) {
    const watched = watch();
    link = new HermesSshLink(options(target), watched.watcher);
    link.start();
    return watched;
  }

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-hermes-ssh-'));
    binDir = path.join(tmpDir, 'bin');
    remoteHome = path.join(tmpDir, 'studio');
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'no-node'));
    fs.copyFileSync(FAKE_SSH, path.join(binDir, 'ssh'));
    fs.chmodSync(path.join(binDir, 'ssh'), 0o755);
    fs.writeFileSync(
      path.join(binDir, 'fake-ssh-hosts.json'),
      JSON.stringify({
        studio: { home: remoteHome },
        homeless: { home: path.join(tmpDir, 'homeless') },
        elsewhere: {
          home: path.join(tmpDir, 'homeless'),
          env: { HERMES_HOME: path.join(tmpDir, 'hermes-home') },
        },
        nonode: { home: remoteHome, env: { PATH: path.join(tmpDir, 'no-node') } },
        locked: { home: remoteHome, refuse: 'luc@locked: Permission denied (publickey).' },
        booting: { home: remoteHome, failRuns: 1 },
        rebooting: { home: remoteHome, failRuns: 3 },
      }),
    );
  });

  afterEach(async () => {
    link?.stop();
    link = undefined;
    vi.useRealTimers();
    await waitFor(() => sshPids().every((pid) => !isAlive(pid)));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('probeHermesOverSsh', () => {
    it('reads a remote Hermes once, with sessions or none, at the default path or HERMES_HOME, and leaves no ssh behind', async () => {
      hermesSession(openHermesDb(hermesDbPath(remoteHome)), 'live', '/srv/app', [userPrompt]);
      openHermesDb(path.join(tmpDir, 'hermes-home', 'state.db'));

      expect(await probeHermesOverSsh(options('studio'))).toBeUndefined();
      expect(await probeHermesOverSsh(options('elsewhere'))).toBeUndefined();
      await waitFor(() => sshPids().every((pid) => !isAlive(pid)));
    });

    it('names what is missing: the database, node, a readable database or the login', async () => {
      fs.mkdirSync(path.dirname(hermesDbPath(remoteHome)), { recursive: true });
      fs.writeFileSync(hermesDbPath(remoteHome), 'not a database at all');

      expect(await probeHermesOverSsh(options('homeless'))).toBe(
        `no Hermes database at ${hermesDbPath(path.join(tmpDir, 'homeless'))} on homeless`,
      );
      expect(await probeHermesOverSsh(options('nonode'))).toBe('node not found on nonode');
      expect(await probeHermesOverSsh(options('studio'))).toBe(
        'cannot read the Hermes database on studio: file is not a database',
      );
      expect(await probeHermesOverSsh(options('locked'))).toBe(
        'luc@locked: Permission denied (publickey).',
      );
      expect(await probeHermesOverSsh(options('nowhere'))).toBe(
        'ssh: Could not resolve hostname nowhere: Name or service not known',
      );
    });
  });

  describe('HermesSshLink', () => {
    it("reports a live session's activity and its clean exit, never its history or an exited session, and stop kills its ssh", async () => {
      const db = openHermesDb(hermesDbPath(remoteHome));
      hermesSession(db, 'old', '/srv/old', [toolStart('old', 'terminal', { command: 'ls' })]);
      endSession(db, 'old', 'user_exit');
      hermesSession(db, 'live', '/srv/app', [toolStart('t0', 'terminal', { command: 'ls' })]);
      const { states, events } = startLink('studio');

      await waitFor(() => events.length >= 2);
      expect(states).toEqual([{ state: 'connecting' }, { state: 'connected' }]);
      expect(events).toEqual([
        {
          sessionId: 'live',
          event: { kind: 'sessionStart', source: 'startup', sessionRef: 'live', cwd: '/srv/app' },
        },
        { sessionId: 'live', event: { kind: 'working' } },
      ]);

      appendMessage(db, 'live', toolStart('t1', 'read_file', { path: '/srv/app/PLAN.md' }));
      appendMessage(db, 'live', turnEnded);
      await waitFor(() => events.length >= 4);
      expect(events.slice(2).map((e) => e.event)).toEqual([
        {
          kind: 'toolStart',
          toolId: 't1',
          toolName: 'read_file',
          input: { path: '/srv/app/PLAN.md' },
        },
        { kind: 'turnEnd' },
      ]);

      endSession(db, 'live', 'user_exit');
      await waitFor(() => events.length >= 5);
      expect(events[4]).toEqual({
        sessionId: 'live',
        event: { kind: 'sessionEnd', reason: 'exit' },
      });
      expect(sshPids().some(isAlive)).toBe(true);

      link?.stop();
      await waitFor(() => sshPids().every((pid) => !isAlive(pid)));
    });

    it('connects to a Hermes with no session and reports none', async () => {
      openHermesDb(hermesDbPath(remoteHome));
      const { states, events } = startLink('studio');

      await waitFor(() => states.length >= 2);

      expect(states).toEqual([{ state: 'connecting' }, { state: 'connected' }]);
      expect(events).toEqual([]);
    });

    it('reads as an error with the reason while it cannot read, and keeps trying', async () => {
      const { states } = startLink('homeless');

      await waitFor(() => states.length >= 3);

      const reason = `no Hermes database at ${hermesDbPath(path.join(tmpDir, 'homeless'))} on homeless`;
      expect(states.slice(0, 3)).toEqual([
        { state: 'connecting' },
        { state: 'error', message: reason },
        { state: 'error', message: reason },
      ]);
    });

    it('tolerates an ssh that fails once, then works', async () => {
      hermesSession(openHermesDb(hermesDbPath(remoteHome)), 'live', '/srv/app', [userPrompt]);
      const { states, events } = startLink('booting');

      await waitFor(() => events.length >= 2);

      expect(states).toEqual([
        { state: 'connecting' },
        { state: 'error', message: 'kex_exchange_identification: read: Connection reset by peer' },
        { state: 'connected' },
      ]);
      expect(events.map((e) => e.event.kind)).toEqual(['sessionStart', 'working']);
    });

    it('waits twice as long after each failure in a row, up to the cap, and the first delay again once it worked', async () => {
      openHermesDb(hermesDbPath(remoteHome));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { states } = startLink('rebooting');
      /** The retry timer is the only fake timer while the link waits, so it is still pending one millisecond short of
       *  its delay and the next attempt starts on that millisecond. */
      const expectRetryAfter = async (delayMs: number, stateCount: number) => {
        vi.advanceTimersByTime(delayMs - 1);
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(1);
        await waitFor(() => states.length >= stateCount);
      };

      await waitFor(() => states.length >= 2);
      await expectRetryAfter(FIRST_RETRY_MS, 3);
      await expectRetryAfter(FIRST_RETRY_MS * 2, 4);
      await expectRetryAfter(MAX_RETRY_MS, 5);
      expect(states.map((s) => s.state)).toEqual([
        'connecting',
        'error',
        'error',
        'error',
        'connected',
      ]);

      vi.advanceTimersByTime(SILENCE_MS);
      expect(states[5]).toEqual({
        state: 'reconnecting',
        message: `Hermes on rebooting sent nothing for ${SILENCE_MS} ms`,
      });
      await expectRetryAfter(FIRST_RETRY_MS, 7);
      expect(states[6]).toEqual({ state: 'connected' });
    });
  });
});
