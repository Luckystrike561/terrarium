import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures/standalone';
import {
  GODOT_EXPORT_STAND_IN,
  runCliUntilExit,
  stageDist,
  withoutConnectionsLauncher,
} from '../../helpers/client-switch';
import { sendHookEvent, sessionStartStartup } from '../../helpers/hooks';
import { advanceIntroToConsentStep } from '../../helpers/intro';
import { expectOverlayVisible } from '../../helpers/office';
import { launchStandalone, type StandaloneSession } from '../../helpers/standalone';

interface StagedRoot {
  root: string;
  homeDir: string;
  workspaceDir: string;
  distDir: string;
}

function stageRoot({ withGodotExport }: { withGodotExport: boolean }): StagedRoot {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-client-switch-'));
  return {
    root,
    homeDir: path.join(root, 'home'),
    workspaceDir: path.join(root, 'workspace'),
    distDir: stageDist(root, { withGodotExport }),
  };
}

async function showToolActivity(
  standalone: StandaloneSession,
  sessionId: string,
  fileName: string,
): Promise<void> {
  await sendHookEvent(
    standalone.hookServerConfig,
    sessionStartStartup(sessionId, standalone.workspaceDir),
  );
  await sendHookEvent(standalone.hookServerConfig, {
    session_id: sessionId,
    hook_event_name: 'PreToolUse',
    tool_name: 'Read',
    tool_input: { file_path: path.join(standalone.workspaceDir, fileName) },
  });
}

async function fetchText(page: Page, url: string): Promise<string> {
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  return response.text();
}

test.describe('Client switch', () => {
  test('TERRARIUM_CLIENT=godot serves the export at / while the Pixi client keeps the live office on /pixi/ @area:client-switch', async ({
    page,
  }) => {
    const staged = stageRoot({ withGodotExport: true });
    const standalone = await launchStandalone(page, {
      homeDir: staged.homeDir,
      workspaceDir: staged.workspaceDir,
      distDir: staged.distDir,
      rootClient: 'godot',
      openPath: '/pixi/',
    });
    try {
      const root = await page.request.get(`${standalone.hostUrl}/`, {
        headers: { 'accept-encoding': 'br' },
      });
      expect(root.status()).toBe(200);
      expect(root.headers()['content-encoding']).toBe('br');
      expect(withoutConnectionsLauncher(await root.text())).toBe(GODOT_EXPORT_STAND_IN);
      expect(
        withoutConnectionsLauncher(await fetchText(page, `${standalone.hostUrl}/godot/`)),
      ).toBe(GODOT_EXPORT_STAND_IN);

      const manifest = JSON.parse(
        await fetchText(page, `${standalone.hostUrl}/assets/office-manifest.json`),
      ) as { schemaVersion: number };
      expect(manifest.schemaVersion).toBe(1);

      const unknown = await page.request.get(`${standalone.hostUrl}/some/client/route`);
      expect(unknown.status()).toBe(404);

      await showToolActivity(standalone, 'client-switch-godot-root', 'godot-root.ts');
      await expectOverlayVisible(page, 'Reading godot-root.ts');
    } finally {
      await standalone.cleanup();
      fs.rmSync(staged.root, { recursive: true, force: true });
    }
  });

  test('rolling back is a restart without TERRARIUM_CLIENT: the same dist serves the Pixi client at / and /pixi/ side by side @area:client-switch', async ({
    page,
  }) => {
    const staged = stageRoot({ withGodotExport: true });
    try {
      const godotRoot = await launchStandalone(page, {
        homeDir: staged.homeDir,
        workspaceDir: staged.workspaceDir,
        distDir: staged.distDir,
        rootClient: 'godot',
        openPath: '/pixi/',
      });
      expect(withoutConnectionsLauncher(await fetchText(page, `${godotRoot.hostUrl}/`))).toBe(
        GODOT_EXPORT_STAND_IN,
      );
      await godotRoot.cleanup();

      const pixiRoot = await launchStandalone(page, {
        homeDir: staged.homeDir,
        workspaceDir: staged.workspaceDir,
        distDir: staged.distDir,
      });
      const pixiPage = await page.context().newPage();
      await pixiPage.addInitScript(() => {
        (window as unknown as { __TERRARIUM_E2E?: boolean }).__TERRARIUM_E2E = true;
      });
      try {
        expect(new URL(page.url()).pathname).toBe('/');
        const pixiIndex = await fetchText(page, `${pixiRoot.hostUrl}/pixi/`);
        expect(await fetchText(page, `${pixiRoot.hostUrl}/`)).toBe(pixiIndex);
        expect(await fetchText(page, `${pixiRoot.hostUrl}/some/client/route`)).toBe(pixiIndex);
        const missing = await page.request.get(`${pixiRoot.hostUrl}/pixi/missing.js`);
        expect(missing.status()).toBe(404);

        const pixiUrl = new URL(page.url());
        pixiUrl.pathname = '/pixi/';
        await pixiPage.goto(pixiUrl.href);
        await expect(pixiPage.locator('canvas')).toBeVisible({ timeout: 30_000 });

        await showToolActivity(pixiRoot, 'client-switch-rollback', 'rollback.ts');
        await expectOverlayVisible(pixiPage, 'Reading rollback.ts');
        await expectOverlayVisible(page, 'Reading rollback.ts');
      } finally {
        await pixiPage.close();
        await pixiRoot.cleanup();
      }
    } finally {
      fs.rmSync(staged.root, { recursive: true, force: true });
    }
  });

  test('TERRARIUM_CLIENT=godot without an export refuses to start and names the build command @area:client-switch', async () => {
    const staged = stageRoot({ withGodotExport: false });
    try {
      fs.mkdirSync(staged.homeDir, { recursive: true });
      const exit = await runCliUntilExit({
        distDir: staged.distDir,
        homeDir: staged.homeDir,
        rootClient: 'godot',
      });

      expect(exit.code).toBe(1);
      expect(exit.output).toContain(path.join(staged.distDir, 'godot'));
      expect(exit.output).toContain('Build it with `npm run godot:export`.');
      expect(exit.output).not.toContain('Terrarium server running at');
    } finally {
      fs.rmSync(staged.root, { recursive: true, force: true });
    }
  });

  test('an unknown TERRARIUM_CLIENT value stops the CLI before it serves anything @area:client-switch', async () => {
    const staged = stageRoot({ withGodotExport: true });
    try {
      fs.mkdirSync(staged.homeDir, { recursive: true });
      const exit = await runCliUntilExit({
        distDir: staged.distDir,
        homeDir: staged.homeDir,
        rootClient: 'classic',
      });

      expect(exit.code).toBe(1);
      expect(exit.output).toContain(
        '[Terrarium] Invalid TERRARIUM_CLIENT "classic": must be one of pixi, godot.',
      );
      expect(exit.output).not.toContain('Terrarium server running at');
    } finally {
      fs.rmSync(staged.root, { recursive: true, force: true });
    }
  });

  test('TERRARIUM_GODOT_SCENE=office3d launches the export into the 3D scene on /godot/ and at /, the Pixi client untouched @area:client-switch', async ({
    page,
  }) => {
    const staged = stageRoot({ withGodotExport: true });
    const standalone = await launchStandalone(page, {
      homeDir: staged.homeDir,
      workspaceDir: staged.workspaceDir,
      distDir: staged.distDir,
      rootClient: 'godot',
      godotScene: 'office3d',
      openPath: '/pixi/',
    });
    try {
      const launched = GODOT_EXPORT_STAND_IN.replace(
        '"args":[]',
        '"args":["--","--scene=office3d"]',
      );
      const godot = await page.request.get(`${standalone.hostUrl}/godot/`, {
        headers: { 'accept-encoding': 'br' },
      });
      expect(godot.status()).toBe(200);
      expect(godot.headers()['content-encoding']).toBe('br');
      expect(withoutConnectionsLauncher(await godot.text())).toBe(launched);
      expect(withoutConnectionsLauncher(await fetchText(page, `${standalone.hostUrl}/`))).toBe(
        launched,
      );

      await showToolActivity(standalone, 'client-switch-godot-scene', 'godot-scene.ts');
      await expectOverlayVisible(page, 'Reading godot-scene.ts');
    } finally {
      await standalone.cleanup();
      fs.rmSync(staged.root, { recursive: true, force: true });
    }
  });

  test('an unknown TERRARIUM_GODOT_SCENE value stops the CLI before it serves anything @area:client-switch', async () => {
    const staged = stageRoot({ withGodotExport: true });
    try {
      fs.mkdirSync(staged.homeDir, { recursive: true });
      const exit = await runCliUntilExit({
        distDir: staged.distDir,
        homeDir: staged.homeDir,
        godotScene: 'grid_proof3d',
      });

      expect(exit.code).toBe(1);
      expect(exit.output).toContain(
        '[Terrarium] Invalid TERRARIUM_GODOT_SCENE "grid_proof3d": must be one of office, office3d.',
      );
      expect(exit.output).not.toContain('Terrarium server running at');
    } finally {
      fs.rmSync(staged.root, { recursive: true, force: true });
    }
  });

  test.describe('before consent', () => {
    test.use({ seedHooksConsent: false });

    test('the bare /pixi?token= redirects to /pixi/ and keeps the page privileged @area:client-switch', async ({
      page,
      standalone,
    }) => {
      const printed = new URL(page.url());
      const token = printed.searchParams.get('token');
      expect(token).toBeTruthy();

      const tokened = new URL('/pixi', standalone.hostUrl);
      tokened.searchParams.set('token', token!);
      await page.goto(tokened.href);
      expect(new URL(page.url()).pathname).toBe('/pixi/');
      expect(new URL(page.url()).searchParams.get('token')).toBe(token);
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible({ timeout: 30_000 });
      await advanceIntroToConsentStep(dialog);

      const spectator = await page.context().newPage();
      try {
        await spectator.goto(new URL('/pixi', standalone.hostUrl).href);
        expect(new URL(spectator.url()).pathname).toBe('/pixi/');
        await expect(spectator.locator('canvas')).toBeVisible({ timeout: 30_000 });
        // The dialog, were it coming, rides the webviewReady handshake that just completed.
        await spectator.waitForTimeout(2_000);
        await expect(spectator.getByRole('dialog')).toHaveCount(0);
      } finally {
        await spectator.close();
      }
    });
  });
});
