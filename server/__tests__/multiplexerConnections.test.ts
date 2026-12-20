import * as fs from 'fs';
import type * as OsModule from 'os';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  AgentEvent,
  ModuleHost,
  MultiplexedAgent,
  MultiplexerEndpoint,
  MultiplexerModule,
  MultiplexerWatcher,
  SshEndpoint,
} from '../../core/src/provider.js';
import type { SshLogin } from '../src/sshLogin.js';
import { localDraft, sshDraft } from './connectionDrafts.js';
import { fakeRemoteAgent } from './fakeRemoteAgent.js';

let tmpHome: string;

vi.mock('os', async () => {
  const actual = await vi.importActual<typeof OsModule>('os');
  return { ...actual, homedir: () => tmpHome };
});

const { MultiplexerConnections } = await import('../src/multiplexerConnections.js');
const { machineIdOf } = await import('../src/floors.js');
const { parseConnectionDraft, parseStoredConnection } =
  await import('../src/connectionSettings.js');
const { readConnections } = await import('../src/configPersistence.js');

/** Stands in for a password nobody uses: tests must never hold a real one. */
const FAKE_PASSWORD = 'correct horse battery staple';

/** A multiplexer with one controllable link per endpoint id. */
function fakeMultiplexer(probeError?: (endpoint: MultiplexerEndpoint) => string | undefined): {
  module: MultiplexerModule;
  links: Map<string, MultiplexerWatcher>;
  connected: MultiplexerEndpoint[];
  probed: MultiplexerEndpoint[];
} {
  const links = new Map<string, MultiplexerWatcher>();
  const connected: MultiplexerEndpoint[] = [];
  const probed: MultiplexerEndpoint[] = [];
  return {
    module: {
      kind: 'multiplexer',
      id: 'herdr',
      displayName: 'Fake herdr',
      connect: (endpoint, watcher) => {
        connected.push(endpoint);
        links.set(endpoint.id, watcher);
        watcher.onState('connecting');
        return { stop: () => links.delete(endpoint.id) };
      },
      probe: (endpoint) => {
        probed.push(endpoint);
        return Promise.resolve(probeError?.(endpoint));
      },
    },
    links,
    connected,
    probed,
  };
}

function pane(paneId: string, name = 'alpha'): MultiplexedAgent {
  return { paneId, agentKind: 'codex', status: 'working', cwd: '/w', name, task: '' };
}

interface SetUpOptions {
  probeError?: (endpoint: MultiplexerEndpoint) => string | undefined;
  loginError?: (login: SshLogin) => string | undefined;
  remoteReadError?: (endpoint: SshEndpoint) => string | undefined;
}

function setUp({ probeError, loginError, remoteReadError }: SetUpOptions = {}) {
  const mux = fakeMultiplexer(probeError);
  const hermes = fakeRemoteAgent(remoteReadError);
  const logins: SshLogin[] = [];
  const emitted: { sessionId: string; event: AgentEvent }[] = [];
  const host: ModuleHost = {
    emit: (sessionId, event) => emitted.push({ sessionId, event }),
    reportQuota: () => {},
    log: () => {},
  };
  const connections = new MultiplexerConnections({
    multiplexers: [mux.module],
    remoteAgents: [hermes.module],
    hostFor: () => host,
    agentModules: new Map(),
    checkLogin: (login) => {
      logins.push(login);
      return Promise.resolve(loginError?.(login));
    },
  });
  let changes = 0;
  connections.onChange(() => changes++);
  connections.start();
  return { mux, hermes, logins, emitted, connections, changes: () => changes };
}

function terrariumFile(name: string): string {
  return path.join(tmpHome, '.terrarium', name);
}

beforeEach(() => {
  tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-conn-'));
});

afterEach(() => {
  fs.rmSync(tmpHome, { recursive: true, force: true });
});

describe('MultiplexerConnections', () => {
  it("listens to this machine's default herdr session when none were ever configured", () => {
    const { mux, connections } = setUp();

    expect(connections.list()).toEqual([
      expect.objectContaining({
        id: 'local',
        kind: 'local',
        provider: 'herdr',
        isDefault: true,
        hasPassword: false,
        enabled: true,
        state: 'connecting',
      }),
    ]);
    expect([...mux.links.keys()]).toEqual(['local']);
  });

  it("reports each link's state and error text, and tells listeners only when it changes", () => {
    const { mux, connections, changes } = setUp();
    const link = mux.links.get('local');

    link?.onState('error', 'no herdr socket');
    link?.onState('error', 'no herdr socket');

    expect(connections.list()[0]).toMatchObject({ state: 'error', message: 'no herdr socket' });
    expect(changes()).toBe(1);
  });

  it('saves and starts a connection only once its probe answered', async () => {
    const { mux, connections } = setUp();

    const error = await connections.add(sshDraft('Build box', 'buildbox'));

    expect(error).toBeUndefined();
    const added = connections.list()[1];
    expect(mux.probed).toEqual([
      { id: added.id, kind: 'ssh', target: 'buildbox', password: undefined, session: undefined },
    ]);
    expect(mux.links.has(added.id)).toBe(true);
    expect(readConnections().map((c) => c.id)).toEqual(['local', added.id]);
  });

  it('saves nothing when the probe fails, and returns its error text', async () => {
    const { mux, connections } = setUp({
      probeError: () => 'ssh: Could not resolve hostname nowhere',
    });

    const error = await connections.add(sshDraft('Nowhere', 'nowhere'));

    expect(error).toBe('ssh: Could not resolve hostname nowhere');
    expect(connections.list()).toHaveLength(1);
    expect(mux.links.size).toBe(1);
    expect(fs.existsSync(terrariumFile('config.json'))).toBe(false);
  });

  it('refuses a second connection to the same server without probing it', async () => {
    const { mux, connections } = setUp();

    const error = await connections.add(localDraft('Again'));

    expect(error).toBe('Already connected to that server as "This machine"');
    expect(mux.probed).toEqual([]);
  });

  it('saves only one of two adds of the same server that raced through the probe', async () => {
    const { mux, connections } = setUp();

    await Promise.all([
      connections.add(sshDraft('First', 'buildbox')),
      connections.add(sshDraft('Second', 'buildbox')),
    ]);

    expect(connections.list()).toHaveLength(2);
    expect(mux.links.size).toBe(2);
    expect(readConnections().map((c) => c.label)).toEqual(['This machine', 'First']);
  });

  it('turning a connection off ends its characters and its link, turning it on starts it again', () => {
    const { mux, connections, emitted } = setUp();
    mux.links.get('local')?.onState('connected');
    mux.links.get('local')?.onSnapshot([pane('w1:p1')]);

    expect(connections.update('local', false)).toBeUndefined();

    expect(mux.links.has('local')).toBe(false);
    expect(emitted.at(-1)).toEqual({
      sessionId: 'herdr-local-w1:p1',
      event: { kind: 'sessionEnd', reason: 'exit' },
    });
    expect(connections.list()[0]).toMatchObject({ enabled: false, state: 'disabled' });

    connections.update('local', true);
    expect(mux.links.has('local')).toBe(true);
  });

  it('renames the characters of a running connection without probing or restarting it', async () => {
    const { mux, connections, emitted } = setUp();
    await connections.add(sshDraft('Build box', 'buildbox'));
    const id = connections.list()[1].id;
    const link = mux.links.get(id);
    link?.onState('connected');
    link?.onSnapshot([pane('w1:p1')]);

    expect(await connections.edit(id, sshDraft('CI', 'buildbox'))).toBeUndefined();
    link?.onSnapshot([pane('w1:p1')]);

    const names = emitted.flatMap((e) => (e.event.kind === 'sessionInfo' ? [e.event.name] : []));
    expect(names).toEqual(['alpha @Build box', 'alpha @CI']);
    expect(mux.probed).toHaveLength(1);
    expect(mux.connected.filter((endpoint) => endpoint.id === id)).toHaveLength(1);
  });

  it('checks an edit to a new destination first, keeps the old one when it fails, and restarts on the new one', async () => {
    const { mux, connections } = setUp({
      probeError: (endpoint) =>
        endpoint.target === 'nowhere' ? 'ssh: Could not resolve hostname nowhere' : undefined,
    });
    await connections.add(sshDraft('Build box', 'buildbox'));
    const id = connections.list()[1].id;

    expect(await connections.edit(id, sshDraft('Build box', 'nowhere'))).toBe(
      'ssh: Could not resolve hostname nowhere',
    );
    expect(readConnections()[1]).toMatchObject({ target: 'buildbox' });

    expect(await connections.edit(id, sshDraft('Build box', 'ssh://ci@buildbox:2222'))).toBe(
      undefined,
    );
    expect(readConnections()[1]).toMatchObject({ target: 'ssh://ci@buildbox:2222' });
    expect(mux.connected.filter((endpoint) => endpoint.id === id).map((e) => e.target)).toEqual([
      'buildbox',
      'ssh://ci@buildbox:2222',
    ]);
  });

  it('rejects an unknown id, a malformed on/off, and an edit onto another connection', async () => {
    const { connections } = setUp();
    await connections.add(sshDraft('Build box', 'buildbox'));
    const id = connections.list()[1].id;

    expect(connections.update('nope', false)).toBe('No connection nope');
    expect(connections.update('local', 'yes')).toBe('Say whether to turn the connection on or off');
    expect(connections.remove('nope')).toBe('No connection nope');
    expect(await connections.edit('nope', localDraft('x'))).toBe('No connection nope');
    expect(await connections.edit(id, localDraft('Mirror'))).toBe(
      'Already connected to that server as "This machine"',
    );
    expect(connections.list()[0]).toMatchObject({ label: 'This machine', enabled: true });
  });

  it('removing a connection stops it and forgets it for good', () => {
    const { mux, connections } = setUp();

    expect(connections.remove('local')).toBeUndefined();

    expect(mux.links.size).toBe(0);
    expect(connections.list()).toEqual([]);
    expect(readConnections()).toEqual([]);
  });

  it('stop ends every running link, the path a server shutdown takes', () => {
    const { mux, connections } = setUp();

    connections.stop();

    expect(mux.links.size).toBe(0);
  });

  it('reads connections back after a restart, starting only the enabled ones', async () => {
    const first = setUp();
    await first.connections.add(localDraft('Night', { session: 'night' }));
    first.connections.update('local', false);
    first.connections.stop();

    const second = setUp();

    expect(second.connections.list()).toEqual([
      expect.objectContaining({ id: 'local', enabled: false, state: 'disabled' }),
      expect.objectContaining({ label: 'Night', session: 'night', enabled: true }),
    ]);
    expect([...second.mux.links.keys()]).toEqual([second.connections.list()[1].id]);
  });

  it('keeps one default: choosing another clears the old one, and it survives a restart', async () => {
    const first = setUp();
    await first.connections.add(sshDraft('Build box', 'buildbox', { isDefault: true }));
    const id = first.connections.list()[1].id;

    expect(first.connections.list().map((c) => [c.label, c.isDefault])).toEqual([
      ['This machine', false],
      ['Build box', true],
    ]);
    await first.connections.edit('local', localDraft('This machine', { isDefault: true }));
    first.connections.stop();

    const second = setUp();
    expect(second.connections.list().find((c) => c.isDefault)?.id).toBe('local');
    expect(second.connections.list().find((c) => c.id === id)?.isDefault).toBe(false);
  });
});

describe('connection passwords', () => {
  it('logs in with the password, stores it owner-only apart from config.json, and never lists it', async () => {
    const { mux, connections } = setUp();

    const error = await connections.add(
      sshDraft('Build box', 'buildbox', { auth: 'password' }, FAKE_PASSWORD),
    );

    expect(error).toBeUndefined();
    const added = connections.list()[1];
    expect(added).toMatchObject({ auth: 'password', hasPassword: true });
    expect(JSON.stringify(connections.list())).not.toContain(FAKE_PASSWORD);
    expect(mux.probed[0]).toMatchObject({ password: FAKE_PASSWORD });
    expect(mux.connected.at(-1)).toMatchObject({ id: added.id, password: FAKE_PASSWORD });
    expect(fs.readFileSync(terrariumFile('config.json'), 'utf8')).not.toContain(FAKE_PASSWORD);
    expect(JSON.parse(fs.readFileSync(terrariumFile('connection-secrets.json'), 'utf8'))).toEqual({
      [added.id]: FAKE_PASSWORD,
    });
    if (process.platform !== 'win32') {
      expect(fs.statSync(terrariumFile('connection-secrets.json')).mode & 0o777).toBe(0o600);
    }
  });

  it('round-trips through a restart: the connection logs in with its stored password again', async () => {
    const first = setUp();
    await first.connections.add(
      sshDraft('Build box', 'buildbox', { auth: 'password' }, FAKE_PASSWORD),
    );
    const id = first.connections.list()[1].id;
    first.connections.stop();

    const second = setUp();

    expect(second.connections.list()[1]).toMatchObject({ id, auth: 'password', hasPassword: true });
    expect(second.mux.connected.find((endpoint) => endpoint.id === id)).toMatchObject({
      password: FAKE_PASSWORD,
    });
  });

  it('keeps the stored password through an edit that brings none, and forgets it when the login changes to the agent', async () => {
    const { mux, connections } = setUp();
    await connections.add(sshDraft('Build box', 'buildbox', { auth: 'password' }, FAKE_PASSWORD));
    const id = connections.list()[1].id;

    expect(await connections.edit(id, sshDraft('Renamed', 'buildbox', { auth: 'password' }))).toBe(
      undefined,
    );
    expect(connections.list()[1]).toMatchObject({ label: 'Renamed', hasPassword: true });
    expect(mux.probed).toHaveLength(1);

    expect(await connections.edit(id, sshDraft('Renamed', 'buildbox'))).toBeUndefined();
    expect(mux.probed.at(-1)).toMatchObject({ password: undefined });
    expect(connections.list()[1]).toMatchObject({ auth: 'agent', hasPassword: false });
    expect(fs.readFileSync(terrariumFile('connection-secrets.json'), 'utf8')).not.toContain(
      FAKE_PASSWORD,
    );
  });

  it('asks for a password a password login does not have', async () => {
    const { mux, connections } = setUp();

    expect(await connections.add(sshDraft('Build box', 'buildbox', { auth: 'password' }))).toBe(
      'Enter the SSH password',
    );
    expect(await connections.edit('local', sshDraft('x', 'buildbox', { auth: 'password' }))).toBe(
      'Enter the SSH password',
    );
    expect(mux.probed).toEqual([]);
  });

  it('removing a connection forgets its password', async () => {
    const { connections } = setUp();
    await connections.add(sshDraft('Build box', 'buildbox', { auth: 'password' }, FAKE_PASSWORD));

    connections.remove(connections.list()[1].id);

    expect(fs.readFileSync(terrariumFile('connection-secrets.json'), 'utf8')).not.toContain(
      FAKE_PASSWORD,
    );
  });
});

describe('checking a draft without saving it', () => {
  it('reaches a new connection with the password it brings, and saves nothing', async () => {
    const { mux, logins, connections } = setUp();

    expect(
      await connections.checkDraft(
        sshDraft('Vault', 'ops@vault', { auth: 'password' }, FAKE_PASSWORD),
      ),
    ).toBeUndefined();
    expect(
      await connections.checkDraft(
        sshDraft('Shell', 'ops@vault', { provider: 'genericSsh', auth: 'password' }, FAKE_PASSWORD),
      ),
    ).toBeUndefined();

    expect(mux.probed).toMatchObject([{ target: 'ops@vault', password: FAKE_PASSWORD }]);
    expect(logins).toEqual([{ target: 'ops@vault', password: FAKE_PASSWORD }]);
    expect(connections.list()).toHaveLength(1);
    expect(fs.existsSync(terrariumFile('config.json'))).toBe(false);
    expect(fs.existsSync(terrariumFile('connection-secrets.json'))).toBe(false);
  });

  it('logs in with the stored password of the connection it edits, and never stores the one it was given', async () => {
    const { mux, connections } = setUp();
    await connections.add(sshDraft('Vault', 'vault', { auth: 'password' }, FAKE_PASSWORD));
    const id = connections.list()[1].id;

    expect(
      await connections.checkDraft(sshDraft('Vault', 'vault', { auth: 'password' }), id),
    ).toBeUndefined();
    expect(mux.probed.at(-1)).toMatchObject({ password: FAKE_PASSWORD });

    expect(
      await connections.checkDraft(
        sshDraft('Vault', 'vault', { auth: 'password' }, 'another fake password'),
        id,
      ),
    ).toBeUndefined();
    expect(mux.probed.at(-1)).toMatchObject({ password: 'another fake password' });
    expect(JSON.parse(fs.readFileSync(terrariumFile('connection-secrets.json'), 'utf8'))).toEqual({
      [id]: FAKE_PASSWORD,
    });

    expect(await connections.checkDraft(sshDraft('Vault', 'vault'), id)).toBeUndefined();
    expect(mux.probed.at(-1)).toMatchObject({ password: undefined });
    expect(connections.list()[1]).toMatchObject({ auth: 'password', hasPassword: true });
  });

  it('returns the error that would keep the connection from being saved', async () => {
    const { connections } = setUp({ probeError: () => 'Host key verification failed.' });

    expect(await connections.checkDraft(sshDraft('Vault', 'vault'))).toBe(
      'Host key verification failed.',
    );
    expect(await connections.checkDraft(sshDraft('Vault', 'vault', { auth: 'password' }))).toBe(
      'Enter the SSH password',
    );
    expect(await connections.checkDraft(sshDraft('Vault', 'vault'), 'gone')).toBe(
      'No connection gone',
    );
  });
});

describe('connections no module watches', () => {
  it('logs in over SSH instead of probing herdr, starts no link, and reads as unwatched', async () => {
    const { mux, logins, connections } = setUp();

    const error = await connections.add(
      sshDraft(
        'Studio',
        'luc@studio',
        { provider: 'claudeDesktop', auth: 'password' },
        FAKE_PASSWORD,
      ),
    );

    expect(error).toBeUndefined();
    expect(logins).toEqual([{ target: 'luc@studio', password: FAKE_PASSWORD }]);
    expect(mux.probed).toEqual([]);
    expect(mux.links.size).toBe(1);
    expect(connections.list()[1]).toMatchObject({
      provider: 'claudeDesktop',
      state: 'unwatched',
      hasPassword: true,
    });
  });

  it('saves nothing when the login fails, and returns the SSH error', async () => {
    const { connections } = setUp({
      loginError: () => 'luc@studio: Permission denied (publickey,password).',
    });

    expect(
      await connections.add(sshDraft('Studio', 'luc@studio', { provider: 'genericSsh' })),
    ).toBe('luc@studio: Permission denied (publickey,password).');
    expect(connections.list()).toHaveLength(1);
  });

  it('lets one host run several applications', async () => {
    const { connections } = setUp();

    await connections.add(sshDraft('Studio herdr', 'studio'));
    await connections.add(sshDraft('Studio Hermes', 'studio', { provider: 'hermesDesktop' }));
    await connections.add(sshDraft('Studio shell', 'studio', { provider: 'genericSsh' }));

    expect(connections.list().map((c) => c.label)).toEqual([
      'This machine',
      'Studio herdr',
      'Studio Hermes',
      'Studio shell',
    ]);
  });
});

describe('connections an agent module reads over SSH', () => {
  const studioDraft = (label = 'Studio') =>
    sshDraft(label, 'luc@studio', { provider: 'hermesDesktop', auth: 'password' }, FAKE_PASSWORD);

  it('reads the connection through the module instead of only logging in, and shows its link state', async () => {
    const { mux, hermes, logins, connections } = setUp();

    expect(await connections.add(studioDraft())).toBeUndefined();

    const added = connections.list()[1];
    expect(hermes.probed).toEqual([
      { id: added.id, target: 'luc@studio', password: FAKE_PASSWORD },
    ]);
    expect(logins).toEqual([]);
    expect(mux.probed).toEqual([]);
    expect(added).toMatchObject({ provider: 'hermesDesktop', state: 'connecting' });

    hermes.links
      .get(added.id)
      ?.onState('error', 'no Hermes database at /srv/state.db on luc@studio');
    expect(connections.list()[1]).toMatchObject({
      state: 'error',
      message: 'no Hermes database at /srv/state.db on luc@studio',
    });
    hermes.links.get(added.id)?.onState('connected');
    expect(connections.list()[1]).toMatchObject({ state: 'connected', message: undefined });
  });

  it('saves nothing the module cannot read, and returns why', async () => {
    const { hermes, connections } = setUp({
      remoteReadError: () => 'node not found on luc@studio',
    });

    expect(await connections.add(studioDraft())).toBe('node not found on luc@studio');
    expect(connections.list()).toHaveLength(1);
    expect(hermes.links.size).toBe(0);
  });

  it("announces each session on its machine's floor, named after the connection, and ends them all when the link drops", async () => {
    const { hermes, emitted, connections } = setUp();
    await connections.add(studioDraft());
    const { id } = connections.list()[1];
    const link = hermes.links.get(id)!;

    link.emit('early', { kind: 'working' });
    link.onState('connected');
    link.emit('s1', { kind: 'sessionStart', source: 'startup', sessionRef: 's1', cwd: '/srv/app' });
    link.emit('s1', { kind: 'working' });
    link.onState('reconnecting', 'Connection reset by peer');
    link.emit('s1', { kind: 'turnEnd' });

    const sessionId = `hermes-${id}-s1`;
    expect(emitted).toEqual([
      {
        sessionId,
        event: {
          kind: 'sessionStart',
          source: 'startup',
          sessionRef: 's1',
          cwd: '/srv/app',
          folderName: 'app @Studio',
          machineId: machineIdOf({ kind: 'ssh', target: 'luc@studio' }),
        },
      },
      { sessionId, event: { kind: 'working' } },
      { sessionId, event: { kind: 'sessionEnd', reason: 'exit' } },
    ]);
    expect(connections.list()[1]).toMatchObject({
      state: 'reconnecting',
      message: 'Connection reset by peer',
    });
  });

  it('renames its characters on a new label without reading it again, and ends them when turned off', async () => {
    const { hermes, emitted, connections } = setUp();
    await connections.add(studioDraft());
    const { id } = connections.list()[1];
    const link = hermes.links.get(id)!;
    link.onState('connected');
    link.emit('s1', { kind: 'sessionStart', source: 'startup', sessionRef: 's1', cwd: '/srv/app' });

    expect(await connections.edit(id, studioDraft('Mac Studio'))).toBeUndefined();
    connections.update(id, false);

    expect(emitted.slice(1).map((e) => e.event)).toEqual([
      { kind: 'sessionInfo', name: 'app @Mac Studio' },
      { kind: 'sessionEnd', reason: 'exit' },
    ]);
    expect(hermes.probed).toHaveLength(1);
    expect(hermes.links.size).toBe(0);
  });
});

describe('connection settings validation', () => {
  const draft = (fields: Record<string, unknown>) =>
    parseConnectionDraft({ label: 'x', provider: 'herdr', ...fields });

  it('accepts an SSH target in every destination form OpenSSH takes', () => {
    for (const target of [
      'buildbox',
      'luc@buildbox',
      'ssh://luc@buildbox:2222',
      '192.168.1.20',
      'fe80::1',
      'ssh://[::1]:22',
      'luc@buildbox@bastion.example.com',
    ]) {
      expect(draft({ kind: 'ssh', target })).toEqual({
        fields: {
          label: 'x',
          kind: 'ssh',
          provider: 'herdr',
          target,
          session: undefined,
          auth: 'agent',
          isDefault: false,
        },
      });
    }
  });

  it('refuses targets ssh would read as an option, split, or expand into ssh_config, and session names that leave their directory', () => {
    expect(draft({ kind: 'ssh', target: '-oProxyCommand=sh' })).toEqual({
      error: 'SSH targets cannot start with "-"',
    });
    expect(draft({ kind: 'ssh', target: 'a b' })).toEqual({
      error: 'SSH targets cannot contain spaces or control characters',
    });
    expect(draft({ kind: 'ssh', target: '' })).toMatchObject({
      error: expect.stringContaining('Enter an SSH target'),
    });
    for (const target of ['h$(id)', '$(id)@host', 'a`id`', 'host;id', 'buildbox:2222', '[::1]']) {
      expect(draft({ kind: 'ssh', target })).toEqual({
        error: `"${target}" is not an SSH target: use host, user@host, ssh://user@host:port or an SSH config alias`,
      });
    }
    expect(draft({ kind: 'local', session: '../evil' })).toMatchObject({
      error: expect.stringContaining('herdr session names use'),
    });
    expect(draft({ kind: 'tcp' })).toEqual({ error: 'Pick SSH or a local herdr session' });
  });

  it('refuses an unknown provider or login, and fields the provider or login does not take', () => {
    expect(draft({ kind: 'ssh', target: 'h', provider: 'vnc' })).toEqual({
      error: 'Pick what runs there: herdr, Hermes desktop, Claude desktop or generic SSH',
    });
    expect(draft({ kind: 'local', provider: 'claudeDesktop' })).toEqual({
      error: 'Only herdr runs as a local session: reach the other applications over SSH',
    });
    expect(draft({ kind: 'ssh', target: 'h', provider: 'genericSsh', session: 'night' })).toEqual({
      error: 'Only herdr connections take a session name',
    });
    expect(draft({ kind: 'ssh', target: 'h', auth: 'kerberos' })).toEqual({
      error: 'Pick how it logs in: the SSH agent and keys, or a password',
    });
    expect(draft({ kind: 'ssh', target: 'h', password: FAKE_PASSWORD })).toEqual({
      error: 'Only a password login takes a password',
    });
  });

  it('takes a password only as one line of bounded text', () => {
    expect(draft({ kind: 'ssh', target: 'h', auth: 'password', password: 'two\nlines' })).toEqual({
      error: 'Passwords cannot contain line breaks or control characters',
    });
    expect(
      draft({ kind: 'ssh', target: 'h', auth: 'password', password: 'x'.repeat(1025) }),
    ).toEqual({ error: 'Passwords are at most 1024 characters' });
    expect(draft({ kind: 'ssh', target: 'h', auth: 'password', password: 42 })).toEqual({
      error: 'Passwords are text',
    });
    expect(
      draft({ kind: 'ssh', target: 'h', auth: 'password', password: FAKE_PASSWORD }),
    ).toMatchObject({ password: FAKE_PASSWORD });
  });

  it('drops a persisted entry whose id could leave the socket directory', () => {
    expect(
      parseStoredConnection({ id: '../x', label: 'x', kind: 'local', enabled: true }),
    ).toBeUndefined();
    expect(parseStoredConnection({ id: 'ok', label: 'x', kind: 'local', enabled: 'yes' })).toBe(
      undefined,
    );
  });

  it('reads an entry from before providers, logins and defaults as a herdr connection through OpenSSH', () => {
    expect(
      parseStoredConnection({ id: 'ok', label: 'x', kind: 'ssh', target: 'pi', enabled: true }),
    ).toEqual({
      id: 'ok',
      label: 'x',
      kind: 'ssh',
      provider: 'herdr',
      target: 'pi',
      session: undefined,
      auth: 'agent',
      isDefault: false,
      enabled: true,
    });
  });
});
