import fs from 'node:fs';
import path from 'node:path';

import type { FrameLocator, Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

import type { ConnectionProvider } from '../../core/src/messages';
import { splitSshDestination } from '../../core/src/sshDestination';
import type { FakeHerdrAgent, FakeHerdrServer } from './herdr';
import { startFakeHerdrServer } from './herdr';

/**
 * Connections reach herdr servers other than this machine's default session. The far ends are faked at their
 * process boundaries, per e2e/README.md "Mocking model & rules": herdr is a Unix-socket JSON-RPC server, and the
 * OpenSSH client is a stand-in `ssh` on PATH that forwards a local socket to a "remote" home on this machine.
 */

const FAKE_SSH = path.join(__dirname, '../fixtures/fake-ssh.cjs');
export const CONNECTION_TIMEOUT_MS = 20_000;

export function paneAgent(
  workspace: string,
  overrides: Partial<FakeHerdrAgent> = {},
): FakeHerdrAgent {
  return {
    pane_id: 'w1:p1',
    workspace_id: `ws-${workspace}`,
    agent: 'codex',
    agent_status: 'working',
    cwd: `/work/${workspace}`,
    foreground_cwd: `/work/${workspace}`,
    terminal_title_stripped: `Working in ${workspace}`,
    ...overrides,
  };
}

/** A herdr under `home` running one agent per workspace, each in its own pane. */
export async function serveHerdr(
  home: string,
  workspaces: string | string[],
  overrides: Partial<FakeHerdrAgent> = {},
  session?: string,
): Promise<FakeHerdrServer> {
  const names = Array.isArray(workspaces) ? workspaces : [workspaces];
  const herdr = await startFakeHerdrServer(home, session);
  herdr.setWorkspaces(names.map((name) => ({ workspace_id: `ws-${name}`, label: name })));
  herdr.setAgents(
    names.map((name, i) => paneAgent(name, { pane_id: `w${i + 1}:p1`, ...overrides })),
  );
  return herdr;
}

/** Install the stand-in `ssh` where the server's PATH finds it, knowing each SSH target by the home it reaches. */
export function installFakeSsh(
  binDir: string,
  homeByTarget: Record<string, string>,
  passwordByTarget: Record<string, string> = {},
): void {
  fs.mkdirSync(binDir, { recursive: true });
  fs.copyFileSync(FAKE_SSH, path.join(binDir, 'ssh'));
  fs.chmodSync(path.join(binDir, 'ssh'), 0o755);
  const hosts = Object.fromEntries(
    Object.entries(homeByTarget).map(([target, home]) => [
      target,
      { home, password: passwordByTarget[target] },
    ]),
  );
  fs.writeFileSync(path.join(binDir, 'fake-ssh-hosts.json'), JSON.stringify(hosts));
}

/** The Connections dialog, in the page or in the frame the Godot client opens it in. */
export function connectionsDialog(scope: Page | FrameLocator): Locator {
  return scope.getByRole('dialog', { name: 'Connections' });
}

export async function openConnections(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Connections' }).click();
  const menu = connectionsDialog(page);
  await expect(menu).toBeVisible();
  return menu;
}

export function connectionRow(menu: Locator, label: string): Locator {
  return menu.getByTestId('connection-row').filter({ hasText: label });
}

/** Close the Connections menu with its own close button. */
export async function closeConnections(menu: Locator): Promise<void> {
  await menu.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(menu).toBeHidden();
}

export interface ConnectionInput {
  kind: 'ssh' | 'local';
  label: string;
  provider?: ConnectionProvider;
  /** An SSH destination, typed into the form as host, user and port. */
  target?: string;
  password?: string;
  session?: string;
  isDefault?: boolean;
}

/** Fill the open add or edit form the way a user does. */
export async function fillConnectionForm(
  form: Locator,
  connection: ConnectionInput,
): Promise<void> {
  await form.getByLabel('Label', { exact: true }).fill(connection.label);
  await form.getByLabel('Runs').selectOption(connection.provider ?? 'herdr');
  if ((connection.provider ?? 'herdr') === 'herdr') {
    await form.getByLabel('Where').selectOption(connection.kind);
  }
  if (connection.target) {
    const { host, user, port } = splitSshDestination(connection.target);
    await form.getByLabel('Host').fill(host);
    await form.getByLabel('User').fill(user);
    await form.getByLabel('Port').fill(port);
  }
  if (connection.password !== undefined) {
    await form.getByLabel('Login').selectOption('password');
    await form.getByLabel('Password', { exact: true }).fill(connection.password);
  }
  if (connection.session) await form.getByLabel('herdr session').fill(connection.session);
  if (connection.isDefault !== undefined) {
    await form.getByLabel('Default connection').setChecked(connection.isDefault);
  }
}

export async function addConnection(menu: Locator, connection: ConnectionInput): Promise<void> {
  await menu.getByRole('button', { name: 'Add connection' }).click();
  const form = menu.getByRole('form', { name: 'Add a connection' });
  await fillConnectionForm(form, connection);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
}
