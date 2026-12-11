import type { Page } from '@playwright/test';
import path from 'path';

import { expect, test } from '../../../fixtures/standalone';
import type { HookServerConfig } from '../../../helpers/hooks';
import {
  idlePrompt,
  preToolUseBash,
  sendHookEvent,
  sessionStartStartup,
  stop,
} from '../../../helpers/hooks';
import {
  claudeScenario,
  spawnExternalClaudeScenario,
  waitForClaudeHookSetup,
} from '../../../helpers/mock-claude';
import { expectOverlayCount, expectOverlayVisible } from '../../../helpers/office';
import { getClaudeProjectDir } from '../../../helpers/team';

/** Longer than the 2 s a finished turn's bubble lasts, with room for a slow frame. */
const BUBBLE_GONE_TIMEOUT_MS = 5_000;
/** Twice the finished turn's bubble lifetime: a bubble still up after this was kept, not slow. */
const BUBBLE_KEPT_MS = 4_000;

interface BubbleState {
  bubbleType: 'permission' | 'waiting' | null;
  waitingAwaitingInput?: boolean;
}

function bubbleOfOnlyAgent(page: Page): Promise<BubbleState | undefined> {
  return page.evaluate(() => {
    const w = window as Window & {
      __terrariumTestHooks?: {
        getCharacters?: () => Array<BubbleState & { isGreeter?: boolean }>;
      };
    };
    return w.__terrariumTestHooks
      ?.getCharacters?.()
      .filter((ch) => !ch.isGreeter)
      .map((ch) => ({ bubbleType: ch.bubbleType, waitingAwaitingInput: ch.waitingAwaitingInput }))
      .at(0);
  });
}

async function startWorkingAgent(
  standalone: {
    tmpHome: string;
    workspaceDir: string;
    mockLogFile: string;
    hookServerConfig: HookServerConfig;
  },
  page: Page,
  sessionId: string,
): Promise<void> {
  const { tmpHome, workspaceDir, mockLogFile, hookServerConfig } = standalone;
  await waitForClaudeHookSetup(tmpHome);
  await spawnExternalClaudeScenario({
    tmpHome,
    workspaceDir,
    mockLogFile,
    scenario: claudeScenario(`${sessionId} smoke`).holdOpenFor(15_000).build(),
    sessionId,
  });
  const transcriptPath = path.join(
    getClaudeProjectDir(tmpHome, workspaceDir),
    `${sessionId}.jsonl`,
  );
  await sendHookEvent(
    hookServerConfig,
    sessionStartStartup(sessionId, workspaceDir, transcriptPath),
  );
  await sendHookEvent(hookServerConfig, preToolUseBash(sessionId, 'npm test'));
  await expectOverlayCount(page, 1);
  await expectOverlayVisible(page, 'Running: npm test');
}

test.describe('Hooks ON / speech bubbles', () => {
  test("a finished turn's checkmark bubble runs out on its own @area:lifecycle", async ({
    page,
    standalone,
  }) => {
    const { hookServerConfig, narrator } = standalone;
    const sessionId = 'turn-end-bubble-session';

    narrator.step('an agent runs a tool, then finishes its turn (Stop)');
    await startWorkingAgent(standalone, page, sessionId);
    await sendHookEvent(hookServerConfig, stop(sessionId));
    await expect
      .poll(() => bubbleOfOnlyAgent(page))
      .toEqual({ bubbleType: 'waiting', waitingAwaitingInput: false });
    narrator.check('the checkmark bubble is up');

    await expect
      .poll(() => bubbleOfOnlyAgent(page), { timeout: BUBBLE_GONE_TIMEOUT_MS })
      .toMatchObject({ bubbleType: null });
    narrator.check('the bubble ran out without any further event');
  });

  test('an agent waiting for input keeps its bubble while it holds a CTO queue spot @area:lifecycle', async ({
    page,
    standalone,
  }) => {
    const { hookServerConfig, narrator } = standalone;
    const sessionId = 'waiting-input-bubble-session';

    narrator.step('an agent runs a tool, then goes idle waiting on the user (idle_prompt)');
    await startWorkingAgent(standalone, page, sessionId);
    await sendHookEvent(hookServerConfig, idlePrompt(sessionId));
    await expectOverlayVisible(page, 'Waiting for input');
    await expect
      .poll(() => bubbleOfOnlyAgent(page))
      .toEqual({ bubbleType: 'waiting', waitingAwaitingInput: true });
    narrator.check('the waiting-for-input state is up');

    narrator.step(`waiting ${BUBBLE_KEPT_MS} ms, twice a finished turn's bubble lifetime`);
    await page.waitForTimeout(BUBBLE_KEPT_MS);
    expect(await bubbleOfOnlyAgent(page)).toEqual({
      bubbleType: 'waiting',
      waitingAwaitingInput: true,
    });
    await expectOverlayVisible(page, 'Waiting for input');
    narrator.check('the queued agent still waits for input: its badge and label did not run out');
  });
});
