import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { applyAllureLabels } from '../../helpers/allure-labels';
import {
  addConnection,
  closeConnections,
  CONNECTION_TIMEOUT_MS,
  connectionRow,
  fillConnectionForm,
  installFakeSsh,
  openAddForm,
  openConnections,
} from '../../helpers/connections';
import { FakeHermes } from '../../helpers/hermes';
import {
  expectOverlayCount,
  expectOverlayVisible,
  expectOverlayVisibleForAgent,
  readFloors,
  selectCharacter,
} from '../../helpers/office';
import { launchStandalone } from '../../helpers/standalone';

/**
 * A Hermes on another machine, read over SSH: nothing of its is mounted here. SSH is faked at its process boundary
 * (the stand-in `ssh` runs the remote command on this machine, under the host's home), and Hermes at its own, the
 * SQLite database in that home. The Node that reads it is the real one.
 */

const FLOOR_TIMEOUT_MS = 20_000;

async function agentsOnFloor(page: Page, name: string): Promise<number[]> {
  return (await readFloors(page)).find((floor) => floor.name === name)?.agentIds ?? [];
}

test.beforeEach(async ({}, testInfo: TestInfo) => {
  await applyAllureLabels(testInfo);
});

test.describe('Standalone / Hermes over SSH', () => {
  test("hermes: a Hermes desktop connection reads Hermes on another machine over SSH, its sessions on that machine's floor @area:standalone", async ({
    page,
  }) => {
    test.skip(process.platform === 'win32', 'the stand-in ssh is a shebang script');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-hermes-ssh-'));
    const studioHome = path.join(root, 'studio');
    const vpsHome = path.join(root, 'vps');
    installFakeSsh(path.join(root, 'bin'), {
      studio: { home: studioHome },
      vps: { home: vpsHome },
    });
    const hermes = new FakeHermes(studioHome);
    hermes.startSession('live', '/srv/monopoly');
    const standalone = await launchStandalone(page, {
      homeDir: path.join(root, 'home'),
      workspaceDir: path.join(root, 'workspace'),
      provider: 'hermes',
    });
    try {
      await expectOverlayCount(page, 0);
      const menu = await openConnections(page);

      // A host without Hermes is refused with the reason, and nothing is saved.
      const form = await openAddForm(menu, 'ssh');
      await fillConnectionForm(form, {
        kind: 'ssh',
        label: 'VPS',
        target: 'vps',
        provider: 'hermesDesktop',
      });
      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(form.getByTestId('connection-form-error')).toHaveText(
        `no Hermes database at ${path.join(vpsHome, '.hermes', 'state.db')} on vps`,
        { timeout: CONNECTION_TIMEOUT_MS },
      );
      await form.getByRole('button', { name: 'Cancel', exact: true }).click();

      await addConnection(menu, {
        kind: 'ssh',
        label: 'Studio',
        target: 'studio',
        provider: 'hermesDesktop',
      });
      await expect(connectionRow(menu, 'Studio')).toHaveAttribute('data-state', 'connected', {
        timeout: CONNECTION_TIMEOUT_MS,
      });
      await expect(connectionRow(menu, 'Studio').getByTestId('connection-detail')).toHaveText(
        'Hermes desktop · studio · SSH agent or key',
      );
      await expect(connectionRow(menu, 'VPS')).toHaveCount(0);

      // Its live session works on the studio's own floor, named after the connection.
      await expect
        .poll(async () => (await readFloors(page)).map((floor) => floor.name).slice(1), {
          timeout: FLOOR_TIMEOUT_MS,
        })
        .toEqual(['Studio']);
      await expectOverlayCount(page, 1);
      await expectOverlayVisible(page, 'monopoly @Studio');
      const [agentId] = await agentsOnFloor(page, 'Studio');
      expect(agentId).toBeDefined();
      expect((await readFloors(page))[0].agentIds).toEqual([]);
      await closeConnections(menu);

      hermes.callTool('live', 'call-1', 'read_file', { path: '/srv/monopoly/PLAN.md' });
      await selectCharacter(page, agentId);
      await expectOverlayVisibleForAgent(page, agentId, 'Reading PLAN.md');

      // Hermes closes the session there, and its character leaves.
      hermes.endSession('live', 'user_exit');
      await expectOverlayCount(page, 0);
    } finally {
      hermes.close();
      await standalone.cleanup();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
