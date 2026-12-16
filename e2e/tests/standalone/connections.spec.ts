import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { applyAllureLabels } from '../../helpers/allure-labels';
import { stageDist } from '../../helpers/client-switch';
import {
  addConnection,
  addForm,
  CONNECTION_TIMEOUT_MS,
  connectionRow,
  connectionsDialog,
  fakeSshArgvLog,
  type FakeSshHost,
  fillConnectionForm,
  installFakeSsh,
  openAddForm,
  openConnections,
  serveHerdr,
  writeFakeSshHosts,
} from '../../helpers/connections';
import type { FakeHerdrServer } from '../../helpers/herdr';
import { expectOverlayCount, expectOverlayVisible } from '../../helpers/office';
import type { StandaloneSession } from '../../helpers/standalone';
import { launchStandalone } from '../../helpers/standalone';

interface ConnectionsFixture {
  root: string;
  home: string;
  remoteHome: string;
  binDir: string;
  /** The hosts the stand-in `ssh` knows, by SSH target. */
  hosts: Record<string, FakeSshHost>;
  localHerdr: FakeHerdrServer;
  standalone: StandaloneSession;
}

interface ConnectionsFixtureOptions {
  /** SSH targets that let in only a password login, and their passwords. */
  passwordByTarget?: Record<string, string>;
  /** SSH targets that present a host key, checked against the known_hosts files `ssh` reads, and their keys. */
  hostKeyByTarget?: Record<string, string>;
  /** Serve a staged Godot export stand-in at `/`, the Pixi client staying on `/pixi/`. */
  withGodotExport?: boolean;
}

async function launchWithConnections(
  page: Page,
  {
    passwordByTarget = {},
    hostKeyByTarget = {},
    withGodotExport = false,
  }: ConnectionsFixtureOptions = {},
): Promise<ConnectionsFixture> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-conn-'));
  const home = path.join(root, 'home');
  const remoteHome = path.join(root, 'remote');
  const binDir = path.join(root, 'bin');
  const hosts = Object.fromEntries(
    ['buildbox', ...Object.keys(passwordByTarget), ...Object.keys(hostKeyByTarget)].map(
      (target) => [
        target,
        {
          home: remoteHome,
          password: passwordByTarget[target],
          hostKey: hostKeyByTarget[target],
        },
      ],
    ),
  );
  installFakeSsh(binDir, hosts);
  const localHerdr = await serveHerdr(home, 'local-desk');
  const standalone = await launchStandalone(page, {
    homeDir: home,
    workspaceDir: path.join(root, 'workspace'),
    provider: 'herdr',
    ...(withGodotExport && {
      distDir: stageDist(root, { withGodotExport }),
      rootClient: 'godot',
      openPath: '/pixi/',
    }),
  });
  await standalone.drainMessages();
  return { root, home, remoteHome, binDir, hosts, localHerdr, standalone };
}

/** From now on the host at `target` presents another key, as after a reinstall, or as an impostor would. */
function replaceHostKey(fixture: ConnectionsFixture, target: string, hostKey: string): void {
  fixture.hosts[target] = { ...fixture.hosts[target], hostKey };
  writeFakeSshHosts(fixture.binDir, fixture.hosts);
}

/** The lines of the host key file in the data directory, none when nothing was ever remembered. */
function rememberedHostKeys(fixture: ConnectionsFixture): string[] {
  const knownHosts = path.join(fixture.home, '.terrarium', 'known_hosts');
  if (!fs.existsSync(knownHosts)) return [];
  return fs.readFileSync(knownHosts, 'utf8').split('\n').filter(Boolean);
}

async function cleanup(fixture: ConnectionsFixture, ...servers: FakeHerdrServer[]): Promise<void> {
  await fixture.standalone.cleanup();
  for (const server of [fixture.localHerdr, ...servers]) await server.stop();
  fs.rmSync(fixture.root, { recursive: true, force: true });
}

/** Stand in for host keys: tests never hold a real one. */
const BUILD_BOX_HOST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeBuildBoxHostKey';
const STRANGER_HOST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeStrangerHostKey';
const IMPOSTOR_HOST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeImpostorHostKey';

test.beforeEach(async ({}, testInfo: TestInfo) => {
  await applyAllureLabels(testInfo);
});

test.describe('Standalone / herdr connections', () => {
  test('connections: an SSH host joins the office, follows its herdr up and down, and survives a restart with its host key remembered @area:standalone', async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page, {
      hostKeyByTarget: { buildbox: BUILD_BOX_HOST_KEY },
    });
    let remoteHerdr = await serveHerdr(fixture.remoteHome, 'build-farm', {
      agent_status: 'blocked',
    });
    try {
      const menu = await openConnections(page);
      await expect(connectionRow(menu, 'This machine')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      await expectOverlayVisible(page, 'local-desk');

      await addConnection(menu, { kind: 'ssh', label: 'Build box', target: 'buildbox' });
      await expect(connectionRow(menu, 'Build box')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      expect(rememberedHostKeys(fixture)).toEqual([`buildbox ${BUILD_BOX_HOST_KEY}`]);

      // Both servers report pane w1:p1: two characters, the remote one named for its machine.
      await expectOverlayVisible(page, 'build-farm @Build box');
      await expectOverlayCount(page, 2);
      const blocked = (await fixture.standalone.drainMessages()).some(
        (message) => message.type === 'agentToolPermission',
      );
      expect(blocked).toBe(true);

      await remoteHerdr.stop();
      await expect(connectionRow(menu, 'Build box')).toHaveAttribute(
        'data-state',
        /error|reconnecting/,
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await expect(
        connectionRow(menu, 'Build box').getByTestId('connection-message'),
      ).toContainText('buildbox');
      await expectOverlayCount(page, 1);

      remoteHerdr = await serveHerdr(fixture.remoteHome, 'build-farm');
      await expect(connectionRow(menu, 'Build box')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      await expectOverlayCount(page, 2);

      await fixture.standalone.stopHost();
      await fixture.standalone.startHost();
      await fixture.standalone.reopenPrintedUrl();
      const reopened = await openConnections(page);
      await expect(connectionRow(reopened, 'Build box')).toHaveAttribute(
        'data-state',
        'connected',
        {
          timeout: CONNECTION_TIMEOUT_MS,
        },
      );
      await expectOverlayVisible(page, 'build-farm @Build box');
      expect(rememberedHostKeys(fixture)).toEqual([`buildbox ${BUILD_BOX_HOST_KEY}`]);

      await connectionRow(reopened, 'Build box').getByRole('button', { name: 'Disable' }).click();
      await expect(connectionRow(reopened, 'Build box')).toHaveAttribute('data-state', 'disabled');
      await expectOverlayCount(page, 1);

      await connectionRow(reopened, 'Build box').getByRole('button', { name: 'Remove' }).click();
      await expect(connectionRow(reopened, 'Build box')).toHaveCount(0);
      const config = JSON.parse(
        fs.readFileSync(path.join(fixture.home, '.terrarium', 'config.json'), 'utf8'),
      ) as { connections?: { label: string }[] };
      expect(config.connections?.map((connection) => connection.label)).toEqual(['This machine']);
    } finally {
      await cleanup(fixture, remoteHerdr);
    }
  });

  test('connections: an unreachable SSH target is refused with the ssh error and nothing is saved @area:standalone', async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page);
    try {
      const menu = await openConnections(page);

      await addConnection(menu, { kind: 'ssh', label: 'Nowhere', target: 'nowhere' });

      await expect(menu.getByTestId('connection-form-error')).toHaveText(
        'ssh: Could not resolve hostname nowhere: Name or service not known',
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await expect(menu.getByTestId('connection-row')).toHaveCount(1);
      expect((await fetch(`${fixture.standalone.hostUrl}/api/health`)).ok).toBe(true);
    } finally {
      await cleanup(fixture);
    }
  });

  test("connections: a local connection to a named herdr session shows that session's agents @area:standalone", async ({
    page,
  }) => {
    const fixture = await launchWithConnections(page);
    const nightHerdr = await serveHerdr(fixture.home, 'night-shift', {}, 'night');
    try {
      const menu = await openConnections(page);

      await addConnection(menu, { kind: 'local', label: 'Night', session: 'night' });

      await expect(connectionRow(menu, 'Night')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      await expectOverlayVisible(page, 'night-shift @Night');
      await expectOverlayCount(page, 2);
    } finally {
      await cleanup(fixture, nightHerdr);
    }
  });
});

/** Stand in for SSH passwords: tests never hold a real one. */
const VAULT_PASSWORD = 'fake vault password';
const BUILD_BOX_PASSWORD = 'fake build box password';
const VAULT_TARGET = 'ssh://ops@vault:2222';
/** A host never logged in to from this machine: its key is in no known_hosts file yet. */
const STRANGER_TARGET = 'ops@stranger';

function terrariumFile(fixture: ConnectionsFixture, name: string): string {
  return path.join(fixture.home, '.terrarium', name);
}

test.describe('Standalone / Connections menu', () => {
  test('connections: a password login is checked, saved, edited and restored, and its password never reaches the page @area:standalone', async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page, {
      passwordByTarget: { [VAULT_TARGET]: VAULT_PASSWORD },
    });
    const vaultHerdr = await serveHerdr(fixture.remoteHome, 'vault-shift');
    try {
      const toolbarButton = page.getByRole('button', { name: 'Connections' });
      await toolbarButton.focus();
      await page.keyboard.press('Enter');
      const menu = connectionsDialog(page);
      await expect(menu).toBeFocused();

      await addConnection(menu, {
        kind: 'ssh',
        label: 'Vault',
        target: VAULT_TARGET,
        password: 'wrong password',
      });
      await expect(menu.getByTestId('connection-form-error')).toHaveText(
        `${VAULT_TARGET}: Permission denied (publickey,password).`,
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await expect(menu.getByTestId('connection-row')).toHaveCount(1);

      const form = addForm(menu);
      await form.getByLabel('SSH password').fill(VAULT_PASSWORD);
      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(connectionRow(menu, 'Vault')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      await expect(connectionRow(menu, 'Vault').getByTestId('connection-detail')).toHaveText(
        `herdr · ${VAULT_TARGET} · Password set`,
      );
      await expectOverlayVisible(page, 'vault-shift @Vault');
      expect(await page.content()).not.toContain(VAULT_PASSWORD);
      expect(fs.readFileSync(terrariumFile(fixture, 'config.json'), 'utf8')).not.toContain(
        VAULT_PASSWORD,
      );
      expect(fs.statSync(terrariumFile(fixture, 'connection-secrets.json')).mode & 0o777).toBe(
        0o600,
      );

      await connectionRow(menu, 'Vault').getByRole('button', { name: 'Edit' }).click();
      const edit = menu.getByRole('form', { name: 'Edit Vault' });
      await expect(edit.getByLabel('SSH password')).toHaveValue('');
      await expect(edit.getByLabel('SSH password')).toHaveAttribute(
        'placeholder',
        'Set. Leave empty to keep it',
      );
      await expect(edit.getByLabel('Port', { exact: true })).toHaveValue('2222');
      await fillConnectionForm(edit, {
        kind: 'ssh',
        label: 'Vault ops',
        target: VAULT_TARGET,
        isDefault: true,
      });
      await edit.getByRole('button', { name: 'Save' }).click();
      await expect(menu.getByTestId('connection-row').first()).toContainText('Vault ops');
      await expect(
        connectionRow(menu, 'Vault ops').getByTestId('connection-default'),
      ).toBeVisible();
      await expect(
        connectionRow(menu, 'This machine').getByTestId('connection-default'),
      ).toHaveCount(0);

      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(toolbarButton).toBeFocused();

      await fixture.standalone.stopHost();
      await fixture.standalone.startHost();
      await fixture.standalone.reopenPrintedUrl();
      const reopened = await openConnections(page);
      await expect(connectionRow(reopened, 'Vault ops')).toHaveAttribute(
        'data-state',
        'connected',
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await expect(
        connectionRow(reopened, 'Vault ops').getByTestId('connection-detail'),
      ).toHaveText(`herdr · ${VAULT_TARGET} · Password set`);
      await expect(
        connectionRow(reopened, 'Vault ops').getByTestId('connection-default'),
      ).toBeVisible();
      expect(await page.content()).not.toContain(VAULT_PASSWORD);
    } finally {
      await cleanup(fixture, vaultHerdr);
    }
  });

  test('connections: an SSH host with a user and a password is tested before it is added, then switched to the agent, its password never in argv, logs or the page @area:standalone', async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page, {
      passwordByTarget: { [VAULT_TARGET]: VAULT_PASSWORD },
    });
    const remoteHerdr = await serveHerdr(fixture.remoteHome, 'vault-shift');
    try {
      const menu = await openConnections(page);
      const form = await openAddForm(menu, 'ssh');
      await expect(form.getByLabel('Label', { exact: true })).toBeFocused();
      const tabTo = async (next: Locator) => {
        await page.keyboard.press('Tab');
        await expect(next).toBeFocused();
      };
      await tabTo(form.getByLabel('Host', { exact: true }));
      await tabTo(form.getByLabel('User', { exact: true }));
      await tabTo(form.getByLabel('Port', { exact: true }));
      await tabTo(form.getByRole('radio', { name: 'SSH agent or key' }));
      await page.keyboard.press('ArrowRight');
      await expect(form.getByRole('radio', { name: 'Password', exact: true })).toBeChecked();
      await tabTo(form.getByLabel('SSH password'));
      await tabTo(form.getByLabel('Runs'));
      await tabTo(form.getByLabel('herdr session'));
      await tabTo(form.getByLabel('Default connection'));
      await tabTo(form.getByRole('button', { name: 'Add', exact: true }));
      await tabTo(form.getByRole('button', { name: 'Test login' }));
      await tabTo(form.getByRole('button', { name: 'Cancel' }));

      await fillConnectionForm(form, {
        kind: 'ssh',
        label: 'Vault',
        target: VAULT_TARGET,
        password: 'wrong password',
      });
      await form.getByRole('button', { name: 'Test login' }).click();
      await expect(form.getByTestId('connection-form-error')).toHaveText(
        `${VAULT_TARGET}: Permission denied (publickey,password).`,
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await form.getByLabel('SSH password').fill(VAULT_PASSWORD);
      await form.getByRole('button', { name: 'Test login' }).click();
      await expect(form.getByTestId('connection-form-checked')).toHaveText(
        'Logged in to vault, and herdr answered.',
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await expect(menu.getByTestId('connection-row')).toHaveCount(1);
      expect(fs.readFileSync(terrariumFile(fixture, 'config.json'), 'utf8')).not.toContain('Vault');

      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(connectionRow(menu, 'Vault')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      await expect(connectionRow(menu, 'Vault').getByTestId('connection-detail')).toHaveText(
        `herdr · ${VAULT_TARGET} · Password set`,
      );
      expect(fakeSshArgvLog(fixture.binDir)).toContain('ops@vault');
      const recordedMessages = JSON.stringify(await fixture.standalone.drainMessages());
      for (const seen of [
        fakeSshArgvLog(fixture.binDir),
        fixture.standalone.getHostLogs(),
        recordedMessages,
        await page.content(),
      ]) {
        expect(seen).not.toContain(VAULT_PASSWORD);
      }

      await addConnection(menu, {
        kind: 'ssh',
        label: 'Build box',
        target: 'buildbox',
        password: BUILD_BOX_PASSWORD,
      });
      await expect(connectionRow(menu, 'Build box').getByTestId('connection-detail')).toHaveText(
        'herdr · buildbox · Password set',
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await connectionRow(menu, 'Build box').getByRole('button', { name: 'Edit' }).click();
      const edit = menu.getByRole('form', { name: 'Edit Build box' });
      await edit.getByRole('radio', { name: 'SSH agent or key' }).check();
      await expect(edit.getByLabel('SSH password')).toHaveCount(0);
      await edit.getByRole('button', { name: 'Save' }).click();
      await expect(connectionRow(menu, 'Build box').getByTestId('connection-detail')).toHaveText(
        'herdr · buildbox · SSH agent or key',
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      const secrets = fs.readFileSync(terrariumFile(fixture, 'connection-secrets.json'), 'utf8');
      expect(secrets).not.toContain(BUILD_BOX_PASSWORD);
      expect(secrets).toContain(VAULT_PASSWORD);
    } finally {
      await cleanup(fixture, remoteHerdr);
    }
  });

  test("connections: a new SSH host's key is remembered in the data directory on first connection, and a changed key is refused @area:standalone", async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page, {
      passwordByTarget: { [STRANGER_TARGET]: VAULT_PASSWORD },
      hostKeyByTarget: { [STRANGER_TARGET]: STRANGER_HOST_KEY },
    });
    const remoteHerdr = await serveHerdr(fixture.remoteHome, 'stranger-shift');
    try {
      const menu = await openConnections(page);
      await expect(menu).toContainText(
        'The host key is remembered on first connection, and a changed key is refused.',
      );
      const form = await openAddForm(menu, 'ssh');
      await fillConnectionForm(form, {
        kind: 'ssh',
        label: 'Stranger',
        target: STRANGER_TARGET,
        password: VAULT_PASSWORD,
      });

      await form.getByRole('button', { name: 'Test login' }).click();
      await expect(form.getByTestId('connection-form-checked')).toHaveText(
        'Logged in to stranger, and herdr answered.',
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      expect(rememberedHostKeys(fixture)).toEqual([`stranger ${STRANGER_HOST_KEY}`]);
      expect(fs.existsSync(path.join(fixture.home, '.ssh', 'known_hosts'))).toBe(false);

      replaceHostKey(fixture, STRANGER_TARGET, IMPOSTOR_HOST_KEY);
      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(form.getByTestId('connection-form-error')).toHaveText(
        'Host key verification failed.',
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await expect(menu.getByTestId('connection-row')).toHaveCount(1);
      expect(rememberedHostKeys(fixture)).toEqual([`stranger ${STRANGER_HOST_KEY}`]);

      replaceHostKey(fixture, STRANGER_TARGET, STRANGER_HOST_KEY);
      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(connectionRow(menu, 'Stranger')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      expect(rememberedHostKeys(fixture)).toEqual([`stranger ${STRANGER_HOST_KEY}`]);
    } finally {
      await cleanup(fixture, remoteHerdr);
    }
  });

  test('connections: the form names what is wrong before anything is saved @area:standalone', async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page);
    try {
      const menu = await openConnections(page);
      const form = await openAddForm(menu, 'ssh');
      const submitWith = async (connection: Parameters<typeof fillConnectionForm>[1]) => {
        await fillConnectionForm(form, connection);
        await form.getByRole('button', { name: 'Add', exact: true }).click();
        return form.getByTestId('connection-form-error');
      };

      await expect(await submitWith({ kind: 'ssh', label: '  ' })).toHaveText(
        'Give the connection a label',
      );
      await expect(await submitWith({ kind: 'ssh', label: 'Box' })).toHaveText(
        'Enter a host: a name, an address or an SSH config alias',
      );
      await form.getByLabel('Host', { exact: true }).fill('buildbox');
      await form.getByLabel('Port', { exact: true }).fill('70000');
      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(form.getByTestId('connection-form-error')).toHaveText(
        'Ports are whole numbers from 1 to 65535',
      );
      await form.getByLabel('Port', { exact: true }).fill('');
      await form.getByRole('radio', { name: 'Password', exact: true }).check();
      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(form.getByTestId('connection-form-error')).toHaveText('Enter the SSH password');
      await expect(
        await submitWith({
          kind: 'ssh',
          label: 'Box',
          target: 'nowhere',
          provider: 'genericSsh',
          password: 'x',
        }),
      ).toHaveText('ssh: Could not resolve hostname nowhere: Name or service not known', {
        timeout: CONNECTION_TIMEOUT_MS,
      });

      await expect(menu.getByTestId('connection-row')).toHaveCount(1);
      expect(fs.readFileSync(terrariumFile(fixture, 'config.json'), 'utf8')).not.toContain('Box');
    } finally {
      await cleanup(fixture);
    }
  });

  test('connections: the Godot client opens the same menu over its office by shortcut, and Escape hands focus back @area:standalone', async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page, { withGodotExport: true });
    try {
      const godotUrl = new URL(page.url());
      godotUrl.pathname = '/godot/';
      await page.goto(`${fixture.standalone.hostUrl}/godot/`);
      await expect(page.getByRole('button', { name: 'Connections' })).toHaveCount(0);

      await page.goto(godotUrl.href);
      const launcher = page.getByRole('button', { name: 'Connections' });
      await expect(launcher).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(launcher).toBeFocused();
      await page.keyboard.press('Alt+Shift+KeyC');
      const frame = page.frameLocator('iframe[title="Connections"]');
      const menu = connectionsDialog(frame);
      await expect(menu).toBeFocused();
      await expect(launcher).toHaveAttribute('aria-expanded', 'true');

      await addConnection(menu, {
        kind: 'ssh',
        label: 'Build shell',
        target: 'buildbox',
        provider: 'genericSsh',
      });
      await expect(connectionRow(menu, 'Build shell')).toHaveAttribute('data-state', 'unwatched', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      await expect(connectionRow(menu, 'Build shell').getByTestId('connection-detail')).toHaveText(
        'Generic SSH · buildbox · SSH agent or key',
      );

      await menu.press('Escape');
      await expect(page.locator('iframe[title="Connections"]')).toHaveCount(0);
      await expect(launcher).toBeFocused();
      await expect(launcher).toHaveAttribute('aria-expanded', 'false');

      await launcher.click();
      await expect(connectionRow(connectionsDialog(frame), 'Build shell')).toBeVisible();
      await connectionsDialog(frame).getByRole('button', { name: 'Close', exact: true }).click();
      await expect(page.locator('iframe[title="Connections"]')).toHaveCount(0);

      await page.keyboard.press('Alt+Shift+KeyC');
      await expect(connectionsDialog(frame)).toBeFocused();
      await connectionsDialog(frame).press('Alt+Shift+KeyC');
      await expect(page.locator('iframe[title="Connections"]')).toHaveCount(0);
    } finally {
      await cleanup(fixture);
    }
  });
});
