import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { applyAllureLabels } from '../../helpers/allure-labels';
import { stageDist } from '../../helpers/client-switch';
import {
  addConnection,
  CONNECTION_TIMEOUT_MS,
  connectionRow,
  connectionsDialog,
  fillConnectionForm,
  installFakeSsh,
  openConnections,
  serveHerdr,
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
  localHerdr: FakeHerdrServer;
  standalone: StandaloneSession;
}

interface ConnectionsFixtureOptions {
  /** SSH targets that let in only a password login, and their passwords. */
  passwordByTarget?: Record<string, string>;
  /** Serve a staged Godot export stand-in at `/`, the Pixi client staying on `/pixi/`. */
  withGodotExport?: boolean;
}

async function launchWithConnections(
  page: Page,
  { passwordByTarget = {}, withGodotExport = false }: ConnectionsFixtureOptions = {},
): Promise<ConnectionsFixture> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-conn-'));
  const home = path.join(root, 'home');
  const remoteHome = path.join(root, 'remote');
  const binDir = path.join(root, 'bin');
  const hosts = Object.fromEntries(
    ['buildbox', ...Object.keys(passwordByTarget)].map((target) => [target, remoteHome]),
  );
  installFakeSsh(binDir, hosts, passwordByTarget);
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
  return { root, home, remoteHome, binDir, localHerdr, standalone };
}

async function cleanup(fixture: ConnectionsFixture, ...servers: FakeHerdrServer[]): Promise<void> {
  await fixture.standalone.cleanup();
  for (const server of [fixture.localHerdr, ...servers]) await server.stop();
  fs.rmSync(fixture.root, { recursive: true, force: true });
}

test.beforeEach(async ({}, testInfo: TestInfo) => {
  await applyAllureLabels(testInfo);
});

test.describe('Standalone / herdr connections', () => {
  test('connections: an SSH host joins the office, follows its herdr up and down, and survives a restart @area:standalone', async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page);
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

/** Stands in for an SSH password: tests never hold a real one. */
const VAULT_PASSWORD = 'fake vault password';
const VAULT_TARGET = 'ssh://ops@vault:2222';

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

      const form = menu.getByRole('form', { name: 'Add a connection' });
      await form.getByLabel('Password', { exact: true }).fill(VAULT_PASSWORD);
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
      await expect(edit.getByLabel('Password', { exact: true })).toHaveValue('');
      await expect(edit.getByLabel('Password', { exact: true })).toHaveAttribute(
        'placeholder',
        'Set. Leave empty to keep it',
      );
      await expect(edit.getByLabel('Port')).toHaveValue('2222');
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

  test('connections: the form names what is wrong before anything is saved @area:standalone', async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page);
    try {
      const menu = await openConnections(page);
      await menu.getByRole('button', { name: 'Add connection' }).click();
      const form = menu.getByRole('form', { name: 'Add a connection' });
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
      await form.getByLabel('Host').fill('buildbox');
      await form.getByLabel('Port').fill('70000');
      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(form.getByTestId('connection-form-error')).toHaveText(
        'Ports are whole numbers from 1 to 65535',
      );
      await form.getByLabel('Port').fill('');
      await form.getByLabel('Login').selectOption('password');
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
