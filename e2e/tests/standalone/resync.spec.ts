import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { applyAllureLabels } from '../../helpers/allure-labels';
import {
  expectAgentOverlayGone,
  expectOverlayCount,
  expectOverlayVisibleForAgent,
  readFloors,
  selectCharacter,
  type TestHooksWindow,
} from '../../helpers/office';
import type { RecordedServerMessage, StandaloneSession } from '../../helpers/standalone';
import { launchStandalone } from '../../helpers/standalone';

/**
 * A transport that opens mid-session (a reload, or the Godot client reopening
 * its /ws after a drop or a stall) sends webviewReady and must get the office
 * as the server holds it now: only the agents still alive, each once, with
 * what each is doing. The agents are omp sessions, written exactly as a
 * running omp writes them.
 */

const SERVER_MESSAGE_TIMEOUT_MS = 15_000;
const STABILITY_MS = 1_500;

function jsonl(...records: object[]): string {
  return records.map((record) => `${JSON.stringify(record)}\n`).join('');
}

class OmpSessions {
  constructor(private readonly home: string) {}

  start(folder: string): void {
    fs.mkdirSync(path.dirname(this.file(folder)), { recursive: true });
    fs.writeFileSync(
      this.file(folder),
      jsonl(
        { type: 'session', cwd: `/work/${folder}` },
        { type: 'message', message: { role: 'user' } },
      ),
    );
  }

  read(folder: string, file: string): void {
    fs.appendFileSync(
      this.file(folder),
      jsonl({
        type: 'custom',
        customType: 'tool_execution_start',
        data: {
          toolCallId: `read-${folder}`,
          toolName: 'read',
          args: { path: `/work/${folder}/${file}` },
        },
      }),
    );
  }

  endTurn(folder: string): void {
    fs.appendFileSync(
      this.file(folder),
      jsonl({ type: 'message', message: { role: 'assistant', stopReason: 'stop' } }),
    );
  }

  /** Deletes the transcript, which orphans the session's agent. */
  remove(folder: string): void {
    fs.rmSync(this.file(folder));
  }

  private file(folder: string): string {
    return path.join(this.home, '.omp', 'agent', 'sessions', `-work-${folder}`, 'session.jsonl');
  }
}

/** Every server message the page has received so far, kept across drains. */
function messageLog(standalone: StandaloneSession): () => Promise<RecordedServerMessage[]> {
  const seen: RecordedServerMessage[] = [];
  return async () => {
    seen.push(...(await standalone.drainMessages()));
    return seen;
  };
}

async function waitForAgentCreated(
  log: () => Promise<RecordedServerMessage[]>,
  folder: string,
): Promise<number> {
  let id: number | undefined;
  await expect
    .poll(
      async () => {
        const created = (await log()).find(
          (message) => message.type === 'agentCreated' && message['folderName'] === folder,
        );
        id = typeof created?.['id'] === 'number' ? created['id'] : undefined;
        return id;
      },
      { timeout: SERVER_MESSAGE_TIMEOUT_MS },
    )
    .toBeDefined();
  return id!;
}
async function readFloorAgentIds(page: Page): Promise<number[]> {
  return (await readFloors(page)).flatMap((floor) => floor.agentIds).sort((a, b) => a - b);
}

async function readBubble(page: Page, agentId: number): Promise<string | null | undefined> {
  return page.evaluate(
    (id) =>
      (window as TestHooksWindow).__terrariumTestHooks
        ?.getCharacters?.()
        .find((character) => character.id === id)?.bubbleType,
    agentId,
  );
}

/** Opens the bare server URL in a new page, as a spectator holding no token, the Godot client's position. */
async function openSpectator(page: Page, hostUrl: string): Promise<Page> {
  const spectator = await page.context().newPage();
  await spectator.setViewportSize({ width: 1280, height: 800 });
  await spectator.addInitScript(() => {
    (window as unknown as { __TERRARIUM_E2E?: boolean }).__TERRARIUM_E2E = true;
  });
  await spectator.goto(hostUrl);
  await expect(spectator.locator('canvas')).toBeVisible({ timeout: 30_000 });
  return spectator;
}

test.beforeEach(async ({}, testInfo: TestInfo) => {
  await applyAllureLabels(testInfo);
});

test.describe('Transport resync', () => {
  test('a transport opened mid-session gets only the live agents, each once, with what each does now @area:resync', async ({
    page,
  }) => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-resync-e2e-home-'));
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-resync-e2e-workspace-'));
    const sessions = new OmpSessions(tmpHome);

    const standalone = await launchStandalone(page, {
      homeDir: tmpHome,
      workspaceDir,
      provider: 'omp',
    });
    let spectator: Page | null = null;
    try {
      const log = messageLog(standalone);
      await log();

      sessions.start('alpha');
      sessions.start('beta');
      sessions.start('gamma');
      const alpha = await waitForAgentCreated(log, 'alpha');
      const beta = await waitForAgentCreated(log, 'beta');
      const gamma = await waitForAgentCreated(log, 'gamma');
      await expectOverlayCount(page, 3);

      sessions.remove('beta');
      sessions.read('alpha', 'PLAN.md');
      sessions.endTurn('gamma');
      await expect
        .poll(
          async () => {
            const messages = await log();
            return {
              betaClosed: messages.some(
                (message) => message.type === 'agentClosed' && message['id'] === beta,
              ),
              alphaReading: messages.some(
                (message) => message.type === 'agentToolStart' && message['id'] === alpha,
              ),
              gammaDone: messages.some(
                (message) =>
                  message.type === 'agentStatus' &&
                  message['id'] === gamma &&
                  message['status'] === 'waiting',
              ),
            };
          },
          { timeout: SERVER_MESSAGE_TIMEOUT_MS },
        )
        .toEqual({ betaClosed: true, alphaReading: true, gammaDone: true });
      await expectAgentOverlayGone(page, beta);

      sessions.start('delta');
      const delta = await waitForAgentCreated(log, 'delta');
      const live = [alpha, gamma, delta].sort((a, b) => a - b);
      await expect.poll(() => readFloorAgentIds(page)).toEqual(live);

      spectator = await openSpectator(page, standalone.hostUrl);

      await expect.poll(() => readFloorAgentIds(spectator!)).toEqual(live);
      await expectOverlayCount(spectator, live.length);
      await selectCharacter(spectator, alpha);
      await expectOverlayVisibleForAgent(spectator, alpha, 'Reading PLAN.md');
      await expect.poll(() => readBubble(spectator!, gamma)).toBe('waiting');
      expect(await readBubble(spectator, delta)).toBeNull();

      // Stability: nothing the handshake replays may add a ghost or a second character later.
      await spectator.waitForTimeout(STABILITY_MS);
      expect(await readFloorAgentIds(spectator)).toEqual(live);
      expect(await readFloorAgentIds(page)).toEqual(live);
    } finally {
      await spectator?.close();
      await standalone.cleanup();
      fs.rmSync(tmpHome, { recursive: true, force: true });
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  });
});
