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
  connectionsMenu,
  fillConnection,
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

/** The office with herdr, and with `godotOffice3d` the 3D office's page beside it: a staged build whose Godot export
 *  is the stand-in, launched into the 3D scene. The page opens the Pixi client either way. */
async function launchWithConnections(
  page: Page,
  { godotOffice3d = false }: { godotOffice3d?: boolean } = {},
): Promise<ConnectionsFixture> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-conn-'));
  const home = path.join(root, 'home');
  const remoteHome = path.join(root, 'remote');
  const binDir = path.join(root, 'bin');
  installFakeSsh(binDir, {
    buildbox: remoteHome,
    'luc@buildbox': remoteHome,
    'ssh://luc@buildbox:2222': remoteHome,
  });
  const localHerdr = await serveHerdr(home, 'local-desk');
  const standalone = await launchStandalone(page, {
    homeDir: home,
    workspaceDir: path.join(root, 'workspace'),
    provider: 'herdr',
    ...(godotOffice3d && {
      distDir: stageDist(root, { withGodotExport: true }),
      godotScene: 'office3d',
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

      await addConnection(menu, { kind: 'ssh', label: 'Build box', host: 'buildbox' });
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

      await addConnection(menu, { kind: 'ssh', label: 'Nowhere', host: 'nowhere' });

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

  test("connections: the 3D office's page carries the same menu, reached and closed by keyboard, its edits saved by the server across a reload, no secret in the page @area:standalone", async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const fixture = await launchWithConnections(page, { godotOffice3d: true });
    const remoteHerdr = await serveHerdr(fixture.remoteHome, 'build-farm');
    try {
      const token = new URL(page.url()).searchParams.get('token')!;
      await page.goto(`${fixture.standalone.hostUrl}/godot/?token=${token}`);
      await expect(page).toHaveTitle('Godot export stand-in');
      const toggle = page.getByRole('button', { name: 'Connections', exact: true });
      await expect(toggle).toBeVisible();

      // The engine's canvas holds the focus once it starts and prevents the default of every key, Tab included.
      await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        canvas.addEventListener('keydown', (event) => event.preventDefault());
        document.body.prepend(canvas);
        canvas.focus();
      });
      await page.keyboard.press('Tab');
      await expect(toggle).toBeFocused();
      await page.keyboard.press('Enter');
      const menu = connectionsMenu(page);
      await expect(menu).toBeFocused();
      await expect(connectionRow(menu, 'This machine')).toBeVisible();

      await addConnection(menu, { kind: 'ssh', label: 'Build box', host: 'buildbox', port: '0' });
      await expect(menu.getByTestId('connection-form-error')).toHaveText(
        'SSH ports run from 1 to 65535.',
      );
      await addConnection(menu, {
        kind: 'ssh',
        label: 'Build box',
        host: '-oProxyCommand=sh',
        port: '',
      });
      await expect(menu.getByTestId('connection-form-error')).toHaveText(
        'SSH targets cannot start with "-"',
      );
      await addConnection(menu, {
        kind: 'ssh',
        label: 'Build box',
        host: 'buildbox',
        user: 'luc',
        port: '2222',
      });
      const row = connectionRow(menu, 'Build box');
      await expect(row).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      await expect(row).toContainText('ssh://luc@buildbox:2222');
      await expect(menu.getByTestId('connection-add').getByLabel('Connection label')).toHaveValue(
        '',
      );

      const id = (await row.getAttribute('data-connection-id'))!;
      await row.getByRole('button', { name: 'Edit' }).click();
      const edited = menu.locator(`[data-connection-id="${id}"]`);
      await expect(edited.getByLabel('SSH host')).toHaveValue('buildbox');
      await expect(edited.getByLabel('SSH user')).toHaveValue('luc');
      await expect(edited.getByLabel('SSH port')).toHaveValue('2222');
      await fillConnection(edited, { kind: 'ssh', label: 'CI box', port: '' });
      await edited.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(connectionRow(menu, 'CI box')).toContainText('luc@buildbox');
      await expect(connectionRow(menu, 'CI box')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });

      expect(await page.content()).not.toContain(token);

      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(toggle).toBeFocused();

      await page.reload();
      const reopened = await openConnections(page);
      await expect(connectionRow(reopened, 'CI box')).toContainText('luc@buildbox');
      const saved = () =>
        (
          JSON.parse(
            fs.readFileSync(path.join(fixture.home, '.terrarium', 'config.json'), 'utf8'),
          ) as { connections: { id: string; label: string; target?: string }[] }
        ).connections;
      expect(saved()).toContainEqual(
        expect.objectContaining({ id, label: 'CI box', target: 'luc@buildbox' }),
      );

      await connectionRow(reopened, 'CI box').getByRole('button', { name: 'Remove' }).click();
      await expect(connectionRow(reopened, 'CI box')).toHaveCount(0);
      expect(saved().map((connection) => connection.label)).toEqual(['This machine']);
    } finally {
      await cleanup(fixture, remoteHerdr);
    }
  });

  test("connections: the 3D office's menu stays in the window and usable at every browser zoom @area:standalone", async ({
    page,
  }) => {
    const fixture = await launchWithConnections(page, { godotOffice3d: true });
    try {
      const token = new URL(page.url()).searchParams.get('token')!;
      await page.goto(`${fixture.standalone.hostUrl}/godot/?token=${token}`);
      // A browser zoomed to 100 % through 500 % lays the page out in a window this many CSS pixels wide and tall.
      for (const zoom of [1, 2, 3, 4, 5]) {
        const viewport = { width: Math.floor(1280 / zoom), height: Math.floor(800 / zoom) };
        await page.setViewportSize(viewport);
        const menu = await openConnections(page);

        const box = (await menu.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        const add = menu.getByTestId('connection-add').getByRole('button', { name: 'Add' });
        await add.scrollIntoViewIfNeeded();
        await expect(add).toBeInViewport();

        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
      }
    } finally {
      await cleanup(fixture);
    }
  });
});
