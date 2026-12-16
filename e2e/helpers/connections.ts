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

/** A host the stand-in `ssh` reaches: the home it logs in to, the password it demands, if any, and the host key it
 *  presents, if checked. Without one it stands for a host the user's known_hosts already holds. */
export interface FakeSshHost {
  home: string;
  password?: string;
  hostKey?: string;
}

/** Install the stand-in `ssh` where the server's PATH finds it, knowing each host by its SSH target. */
export function installFakeSsh(binDir: string, hosts: Record<string, FakeSshHost>): void {
  fs.mkdirSync(binDir, { recursive: true });
  fs.copyFileSync(FAKE_SSH, path.join(binDir, 'ssh'));
  fs.chmodSync(path.join(binDir, 'ssh'), 0o755);
  writeFakeSshHosts(binDir, hosts);
}

/** Replace the hosts the installed stand-in `ssh` knows. Its next run reads them. */
export function writeFakeSshHosts(binDir: string, hosts: Record<string, FakeSshHost>): void {
  fs.writeFileSync(path.join(binDir, 'fake-ssh-hosts.json'), JSON.stringify(hosts));
}

/** Every argument list the stand-in `ssh` was run with, one JSON array per line. */
export function fakeSshArgvLog(binDir: string): string {
  const log = path.join(binDir, 'fake-ssh-argv.log');
  return fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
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

const KIND_LABELS = { ssh: 'SSH host', local: 'This machine' } as const;

/** The form adding a connection, open under the list. */
export function addForm(menu: Locator): Locator {
  return menu.getByRole('form', { name: /^Add / });
}

/** Fill the open add or edit form the way a user does. */
export async function fillConnectionForm(
  form: Locator,
  connection: ConnectionInput,
): Promise<void> {
  await form.getByRole('radio', { name: KIND_LABELS[connection.kind], exact: true }).check();
  await form.getByLabel('Label', { exact: true }).fill(connection.label);
  if (connection.target) {
    const { host, user, port } = splitSshDestination(connection.target);
    await form.getByLabel('Host', { exact: true }).fill(host);
    await form.getByLabel('User', { exact: true }).fill(user);
    await form.getByLabel('Port', { exact: true }).fill(port);
  }
  if (connection.password !== undefined) {
    await form.getByRole('radio', { name: 'Password', exact: true }).check();
    await form.getByLabel('SSH password').fill(connection.password);
  }
  if (connection.kind === 'ssh') {
    await form.getByLabel('Runs').selectOption(connection.provider ?? 'herdr');
  }
  if (connection.session) await form.getByLabel('herdr session').fill(connection.session);
  if (connection.isDefault !== undefined) {
    await form.getByLabel('Default connection').setChecked(connection.isDefault);
  }
}

/** Open the add form the way the user would for this kind of connection: an SSH host, or a local herdr session. */
export async function openAddForm(menu: Locator, kind: ConnectionInput['kind']): Promise<Locator> {
  await menu
    .getByRole('button', { name: kind === 'ssh' ? 'Add SSH host' : 'Add local session' })
    .click();
  const form = addForm(menu);
  await expect(form).toBeVisible();
  return form;
}

export async function addConnection(menu: Locator, connection: ConnectionInput): Promise<void> {
  const form = await openAddForm(menu, connection.kind);
  await fillConnectionForm(form, connection);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
}
