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

const { checkSshLogin, sshInvocation } = await import('../src/sshLogin.js');
const { probeOverSsh } = await import('../src/providers/herdr/herdrSsh.js');

const FAKE_SSH = path.join(__dirname, '../../e2e/fixtures/fake-ssh.cjs');
/** Stands in for a password nobody uses: tests must never hold a real one. */
const FAKE_PASSWORD = "it's 100% $(not) a `real` one";

describe('sshInvocation', () => {
  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-askpass-'));
  });

  afterEach(() => {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('leaves an agent login to OpenSSH, in batch mode, with the environment untouched', () => {
    const ssh = sshInvocation({ target: 'buildbox' });

    expect(ssh.options).toContain('BatchMode=yes');
    expect(ssh.env).toBe(process.env);
    expect(fs.existsSync(path.join(tmpHome, '.terrarium', 'ssh-askpass'))).toBe(false);
  });

  it('hands a password over through askpass and the environment, never through an argument', () => {
    const ssh = sshInvocation({ target: 'buildbox', password: FAKE_PASSWORD });

    expect(JSON.stringify(ssh.options)).not.toContain(FAKE_PASSWORD);
    expect(ssh.options.indexOf('BatchMode=no')).toBeLessThan(ssh.options.indexOf('BatchMode=yes'));
    expect(ssh.env).toMatchObject({
      SSH_ASKPASS: path.join(tmpHome, '.terrarium', 'ssh-askpass'),
      SSH_ASKPASS_REQUIRE: 'force',
      TERRARIUM_SSH_PASSWORD: FAKE_PASSWORD,
    });
    expect(fs.readFileSync(ssh.env.SSH_ASKPASS ?? '', 'utf8')).not.toContain(FAKE_PASSWORD);
    if (process.platform !== 'win32') {
      expect(fs.statSync(ssh.env.SSH_ASKPASS ?? '').mode & 0o777).toBe(0o700);
    }
  });
});

describe.skipIf(process.platform === 'win32')('SSH logins (fake OpenSSH client)', () => {
  let binDir: string;
  let remoteHome: string;
  let herdr: net.Server | undefined;
  const sshCommand = () => path.join(binDir, 'ssh');

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-ssh-login-'));
    binDir = path.join(tmpHome, 'bin');
    remoteHome = path.join(tmpHome, 'remote');
    fs.mkdirSync(binDir, { recursive: true });
    fs.copyFileSync(FAKE_SSH, sshCommand());
    fs.chmodSync(sshCommand(), 0o755);
    fs.writeFileSync(
      path.join(binDir, 'fake-ssh-hosts.json'),
      JSON.stringify({
        buildbox: { home: remoteHome },
        vault: { home: remoteHome, password: FAKE_PASSWORD },
      }),
    );
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => (herdr ? herdr.close(() => resolve()) : resolve()));
    herdr = undefined;
    fs.rmSync(tmpHome, { recursive: true, force: true });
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
