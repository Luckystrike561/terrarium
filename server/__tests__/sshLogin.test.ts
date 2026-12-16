import * as fs from 'fs';
import type * as net from 'net';
import type * as OsModule from 'os';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defaultState, startFakeHerdr } from './fakeHerdr.js';

let tmpHome: string;

vi.mock('os', async () => {
  const actual = await vi.importActual<typeof OsModule>('os');
  return { ...actual, homedir: () => tmpHome };
});

const { checkSshLogin, describeSshFailure, sshInvocation } = await import('../src/sshLogin.js');
const { probeOverSsh } = await import('../src/providers/herdr/herdrSsh.js');

const FAKE_SSH = path.join(__dirname, '../../e2e/fixtures/fake-ssh.cjs');
/** Stands in for a password nobody uses: tests must never hold a real one. */
const FAKE_PASSWORD = "it's 100% $(not) a `real` one";
/** Stand in for host keys: tests never hold a real one. */
const FIRST_HOST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeFirstHostKey';
const REPLACED_HOST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeReplacedHostKey';

describe('describeSshFailure', () => {
  it("names ssh's own last line, or its exit code, never the command line it ran", () => {
    const commandLine = 'Command failed: ssh -T -o BatchMode=yes -- buildbox true';
    const failed = (stderr: string) => Object.assign(new Error(commandLine), { code: 255, stderr });

    expect(
      describeSshFailure(
        failed(
          'Warning: Permanently added buildbox\nops@buildbox: Permission denied (password).\n',
        ),
        'buildbox',
      ),
    ).toBe('ops@buildbox: Permission denied (password).');
    expect(describeSshFailure(failed(''), 'buildbox')).toBe('ssh to buildbox exited with code 255');
    expect(
      describeSshFailure(Object.assign(new Error(commandLine), { code: 'EACCES' }), 'buildbox'),
    ).toBe('ssh failed to start (EACCES)');
  });
});

describe.skipIf(process.platform === 'win32')('SSH logins (fake OpenSSH client)', () => {
  const savedHome = process.env.HOME;
  let binDir: string;
  let remoteHome: string;
  let herdr: net.Server | undefined;
  const sshCommand = () => path.join(binDir, 'ssh');
  const knownHostsFile = () => path.join(tmpHome, '.terrarium', 'known_hosts');

  /** The lines the data directory's known_hosts holds, none when it was never written. */
  function rememberedHostKeys(): string[] {
    if (!fs.existsSync(knownHostsFile())) return [];
    return fs.readFileSync(knownHostsFile(), 'utf8').split('\n').filter(Boolean);
  }

  function writeHosts(hosts: Record<string, object>): void {
    fs.writeFileSync(
      path.join(binDir, 'fake-ssh-hosts.json'),
      JSON.stringify({
        buildbox: { home: remoteHome },
        vault: { home: remoteHome, password: FAKE_PASSWORD },
        ...hosts,
      }),
    );
  }

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-ssh-login-'));
    // The stand-in expands `~` in known_hosts paths from HOME, as OpenSSH does from the user's home directory.
    process.env.HOME = tmpHome;
    binDir = path.join(tmpHome, 'bin');
    remoteHome = path.join(tmpHome, 'remote');
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(path.join(tmpHome, '.terrarium'));
    fs.copyFileSync(FAKE_SSH, sshCommand());
    fs.chmodSync(sshCommand(), 0o755);
    writeHosts({});
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => (herdr ? herdr.close(() => resolve()) : resolve()));
    herdr = undefined;
    process.env.HOME = savedHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('leaves an agent login to OpenSSH, in batch mode, with the environment untouched', async () => {
    const ssh = await sshInvocation({ target: 'buildbox', sshCommand: sshCommand() });

    expect(ssh.options).toContain('BatchMode=yes');
    expect(ssh.env).toBe(process.env);
    expect(fs.existsSync(path.join(tmpHome, '.terrarium', 'ssh-askpass'))).toBe(false);
  });

  it('hands a password over through askpass and the environment, never through an argument', async () => {
    const ssh = await sshInvocation({
      target: 'buildbox',
      password: FAKE_PASSWORD,
      sshCommand: sshCommand(),
    });

    expect(JSON.stringify(ssh.options)).not.toContain(FAKE_PASSWORD);
    expect(ssh.options.indexOf('BatchMode=no')).toBeLessThan(ssh.options.indexOf('BatchMode=yes'));
    expect(ssh.env).toMatchObject({
      SSH_ASKPASS: path.join(tmpHome, '.terrarium', 'ssh-askpass'),
      SSH_ASKPASS_REQUIRE: 'force',
      TERRARIUM_SSH_PASSWORD: FAKE_PASSWORD,
    });
    expect(fs.readFileSync(ssh.env.SSH_ASKPASS ?? '', 'utf8')).not.toContain(FAKE_PASSWORD);
    expect(fs.statSync(ssh.env.SSH_ASKPASS ?? '').mode & 0o777).toBe(0o700);
  });

  it('logs in through the agent, and with the right password through askpass', async () => {
    expect(await checkSshLogin({ target: 'buildbox', sshCommand: sshCommand() })).toBeUndefined();
    expect(
      await checkSshLogin({ target: 'vault', password: FAKE_PASSWORD, sshCommand: sshCommand() }),
    ).toBeUndefined();
  });

  it("reports OpenSSH's refusal of a wrong or missing password", async () => {
    expect(
      await checkSshLogin({ target: 'vault', password: 'wrong', sshCommand: sshCommand() }),
    ).toBe('vault: Permission denied (publickey,password).');
    expect(await checkSshLogin({ target: 'vault', sshCommand: sshCommand() })).toBe(
      'vault: Permission denied (publickey,password).',
    );
  });

  it("takes a new host's key on first connection and remembers it in the data directory", async () => {
    writeHosts({
      newbox: { home: remoteHome, hostKey: FIRST_HOST_KEY },
      stranger: { home: remoteHome, password: FAKE_PASSWORD, hostKey: FIRST_HOST_KEY },
    });

    expect(await checkSshLogin({ target: 'newbox', sshCommand: sshCommand() })).toBeUndefined();
    expect(
      await checkSshLogin({
        target: 'stranger',
        password: FAKE_PASSWORD,
        sshCommand: sshCommand(),
      }),
    ).toBeUndefined();

    expect(rememberedHostKeys()).toEqual([
      `newbox ${FIRST_HOST_KEY}`,
      `stranger ${FIRST_HOST_KEY}`,
    ]);
    expect(fs.existsSync(path.join(tmpHome, '.ssh', 'known_hosts'))).toBe(false);
  });

  it('reconnects to a host it knows in batch mode, where ssh cannot ask, adding nothing', async () => {
    writeHosts({ newbox: { home: remoteHome, hostKey: FIRST_HOST_KEY } });
    await checkSshLogin({ target: 'newbox', sshCommand: sshCommand() });

    expect(await checkSshLogin({ target: 'newbox', sshCommand: sshCommand() })).toBeUndefined();
    expect(rememberedHostKeys()).toEqual([`newbox ${FIRST_HOST_KEY}`]);
  });

  it('refuses a changed host key, with a password or without, and keeps the key it remembered', async () => {
    writeHosts({
      newbox: { home: remoteHome, hostKey: FIRST_HOST_KEY },
      stranger: { home: remoteHome, password: FAKE_PASSWORD, hostKey: FIRST_HOST_KEY },
    });
    await checkSshLogin({ target: 'newbox', sshCommand: sshCommand() });
    await checkSshLogin({ target: 'stranger', password: FAKE_PASSWORD, sshCommand: sshCommand() });
    writeHosts({
      newbox: { home: remoteHome, hostKey: REPLACED_HOST_KEY },
      stranger: { home: remoteHome, password: FAKE_PASSWORD, hostKey: REPLACED_HOST_KEY },
    });

    expect(await checkSshLogin({ target: 'newbox', sshCommand: sshCommand() })).toBe(
      'Host key verification failed.',
    );
    expect(
      await checkSshLogin({
        target: 'stranger',
        password: FAKE_PASSWORD,
        sshCommand: sshCommand(),
      }),
    ).toBe('Host key verification failed.');
    expect(rememberedHostKeys()).toEqual([
      `newbox ${FIRST_HOST_KEY}`,
      `stranger ${FIRST_HOST_KEY}`,
    ]);
  });

  it('still knows the host after a restart, from the same data directory', async () => {
    writeHosts({ newbox: { home: remoteHome, hostKey: FIRST_HOST_KEY } });
    await checkSshLogin({ target: 'newbox', sshCommand: sshCommand() });

    // A fresh module instance stands in for a new server process: nothing but the data directory carries over.
    vi.resetModules();
    const restarted = await import('../src/sshLogin.js');

    expect(
      await restarted.checkSshLogin({ target: 'newbox', sshCommand: sshCommand() }),
    ).toBeUndefined();
    writeHosts({ newbox: { home: remoteHome, hostKey: REPLACED_HOST_KEY } });
    expect(await restarted.checkSshLogin({ target: 'newbox', sshCommand: sshCommand() })).toBe(
      'Host key verification failed.',
    );
    expect(rememberedHostKeys()).toEqual([`newbox ${FIRST_HOST_KEY}`]);
  });

  it("refuses a key that differs from the one in the user's own known_hosts", async () => {
    writeHosts({ newbox: { home: remoteHome, hostKey: REPLACED_HOST_KEY } });
    fs.mkdirSync(path.join(tmpHome, '.ssh'));
    fs.writeFileSync(path.join(tmpHome, '.ssh', 'known_hosts'), `newbox ${FIRST_HOST_KEY}\n`);

    expect(await checkSshLogin({ target: 'newbox', sshCommand: sshCommand() })).toBe(
      'Host key verification failed.',
    );
    expect(rememberedHostKeys()).toEqual([]);
  });

  it('leaves a host whose ssh_config sets its host key checking exactly as that says', async () => {
    writeHosts({
      'herdr-omarchy': {
        home: remoteHome,
        hostKey: FIRST_HOST_KEY,
        config: { StrictHostKeyChecking: 'no', UserKnownHostsFile: '/dev/null' },
      },
    });

    const ssh = await sshInvocation({ target: 'herdr-omarchy', sshCommand: sshCommand() });
    expect(ssh.options.join(' ')).not.toMatch(/StrictHostKeyChecking|UserKnownHostsFile/);
    expect(
      await checkSshLogin({ target: 'herdr-omarchy', sshCommand: sshCommand() }),
    ).toBeUndefined();
    expect(fs.existsSync(knownHostsFile())).toBe(false);
  });

  it('keeps the known_hosts file an ssh_config names, and never asks a password login about a key', async () => {
    const workKnownHosts = path.join(tmpHome, 'work_known_hosts');
    writeHosts({
      workbox: {
        home: remoteHome,
        password: FAKE_PASSWORD,
        hostKey: FIRST_HOST_KEY,
        config: { StrictHostKeyChecking: 'ask', UserKnownHostsFile: workKnownHosts },
      },
    });

    expect(
      await checkSshLogin({ target: 'workbox', password: FAKE_PASSWORD, sshCommand: sshCommand() }),
    ).toBeUndefined();
    expect(fs.readFileSync(workKnownHosts, 'utf8')).toBe(`workbox ${FIRST_HOST_KEY}\n`);
    expect(fs.existsSync(knownHostsFile())).toBe(false);
  });

  it('runs ssh with the password nowhere in its arguments', async () => {
    await checkSshLogin({ target: 'vault', password: FAKE_PASSWORD, sshCommand: sshCommand() });

    const argv = fs.readFileSync(path.join(binDir, 'fake-ssh-argv.log'), 'utf8');
    expect(argv).toContain('vault');
    expect(argv).not.toContain(FAKE_PASSWORD);
  });

  it('reaches a herdr behind a password login', async () => {
    ({ server: herdr } = await startFakeHerdr(
      path.join(remoteHome, '.config', 'herdr', 'herdr.sock'),
      defaultState(),
    ));
    const options = {
      target: 'vault',
      localSocketPath: path.join(tmpHome, 'local', 'vault.sock'),
      sshCommand: sshCommand(),
    };

    expect(await probeOverSsh({ ...options, password: FAKE_PASSWORD })).toBeUndefined();
    expect(await probeOverSsh(options)).toBe('vault: Permission denied (publickey,password).');
  });
});
