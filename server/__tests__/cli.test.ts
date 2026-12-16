import { spawn } from 'child_process';
import * as fs from 'fs';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

import { CliArgsError, parseArgs, parseGodotScene, parseRootClient } from '../src/cli.js';
import { CLAUDE_HOOK_EVENTS } from '../src/providers/claude/constants.js';

const CLI_BUNDLE = path.join(__dirname, '../../dist/cli.js');
const CLI_START_TIMEOUT_MS = 10_000;

async function getFreePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Failed to allocate a test port'));
        return;
      }
      server.close((error) => {
        if (error) reject(error);
        else resolve(address.port);
      });
    });
  });
}

async function waitForCondition(check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + CLI_START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Timed out waiting for bundled CLI startup');
}

async function stopChild(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolve) => child.once('close', () => resolve())),
    new Promise<void>((resolve) => setTimeout(resolve, 2_000)),
  ]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

/** Run the real bundled CLI as a subprocess, returns exit code + output. */
function runCli(
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn('node', [CLI_BUNDLE, ...args], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 5000,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

describe('parseArgs', () => {
  // 1. No --port -> ephemeral default (unset), never a hardcoded port
  it('defaults port to undefined (ephemeral) when --port is omitted', () => {
    const args = parseArgs([]);
    expect(args.port).toBeUndefined();
    expect(args.host).toBe('127.0.0.1');
  });

  // 2. Valid --port is accepted
  it('accepts a valid --port', () => {
    expect(parseArgs(['--port', '3100']).port).toBe(3100);
    expect(parseArgs(['-p', '8080']).port).toBe(8080);
  });

  // 3. Boundary values are accepted
  it('accepts the boundary ports 1 and 65535', () => {
    expect(parseArgs(['--port', '1']).port).toBe(1);
    expect(parseArgs(['--port', '65535']).port).toBe(65535);
  });

  // 4. Non-numeric --port is rejected (would otherwise become NaN)
  it('rejects a non-numeric --port instead of producing NaN', () => {
    expect(() => parseArgs(['--port', 'not-a-number'])).toThrow(CliArgsError);
  });

  // 5. Zero is rejected (0 means "ephemeral" internally; not a valid explicit choice)
  it('rejects --port 0', () => {
    expect(() => parseArgs(['--port', '0'])).toThrow(CliArgsError);
  });

  // 6. Out-of-range (too high) is rejected
  it('rejects --port 70000 (out of TCP range)', () => {
    expect(() => parseArgs(['--port', '70000'])).toThrow(CliArgsError);
  });

  // 7. Negative is rejected
  it('rejects a negative --port', () => {
    expect(() => parseArgs(['--port', '-1'])).toThrow(CliArgsError);
  });

  // 8. Non-integer (decimal) is rejected
  it('rejects a decimal --port', () => {
    expect(() => parseArgs(['--port', '3100.5'])).toThrow(CliArgsError);
  });

  // 9. A port option without its required operand is rejected, not ignored
  it.each(['--port', '-p'])('rejects %s when its value is missing', (option) => {
    expect(() => parseArgs([option])).toThrow(CliArgsError);
    expect(() => parseArgs([option])).toThrow(/Missing value/);
  });

  // 10. --host is parsed independently of --port
  it('parses --host', () => {
    expect(parseArgs(['--host', '0.0.0.0']).host).toBe('0.0.0.0');
  });

  // 13. --provider accepts a single registered id
  it('parses a single --provider id', () => {
    expect(parseArgs(['--provider', 'omp']).moduleIds).toEqual(['omp']);
  });

  // 14. --provider trims whitespace and dedupes a comma-separated list
  it('parses a comma-separated --provider list, trimming and deduping', () => {
    expect(parseArgs(['--provider', ' omp, herdr ,omp']).moduleIds).toEqual(['omp', 'herdr']);
  });

  // 15. An unknown id names itself in the error, so the operator knows which one was wrong
  it('rejects an unknown --provider id, naming it', () => {
    expect(() => parseArgs(['--provider', 'not-a-real-module'])).toThrow(CliArgsError);
    expect(() => parseArgs(['--provider', 'omp,not-a-real-module'])).toThrow(/not-a-real-module/);
  });

  // 16. All-empty (blank/comma-only) --provider is rejected rather than silently selecting nothing
  it('rejects a --provider value with no ids', () => {
    expect(() => parseArgs(['--provider', ' , , '])).toThrow(CliArgsError);
  });

  // 17. --provider without its required operand is rejected
  it('rejects --provider when its value is missing', () => {
    expect(() => parseArgs(['--provider'])).toThrow(/Missing value/);
  });

  it('parses --uninstall-hooks, off unless given', () => {
    expect(parseArgs([]).uninstallHooks).toBe(false);
    expect(parseArgs(['--uninstall-hooks']).uninstallHooks).toBe(true);
  });
});

describe('parseRootClient', () => {
  it('serves the Pixi client at the root route when the variable is unset or empty', () => {
    expect(parseRootClient(undefined)).toBe('pixi');
    expect(parseRootClient('')).toBe('pixi');
  });

  it('accepts either client by name', () => {
    expect(parseRootClient('godot')).toBe('godot');
    expect(parseRootClient('pixi')).toBe('pixi');
  });

  it('rejects any other value, naming it', () => {
    expect(() => parseRootClient('Godot')).toThrow(CliArgsError);
    expect(() => parseRootClient('classic')).toThrow(/"classic"/);
  });
});

describe('parseGodotScene', () => {
  it('launches the 2D office when the variable is unset or empty', () => {
    expect(parseGodotScene(undefined)).toBe('office');
    expect(parseGodotScene('')).toBe('office');
  });

  it('accepts either scene by name', () => {
    expect(parseGodotScene('office3d')).toBe('office3d');
    expect(parseGodotScene('office')).toBe('office');
  });

  it('rejects any other value, naming it, the proof scene included', () => {
    expect(() => parseGodotScene('3d')).toThrow(CliArgsError);
    expect(() => parseGodotScene('grid_proof3d')).toThrow(/"grid_proof3d"/);
  });
});

// The TTY consent prompt is gone: first-run consent is asked in the app, as
// one step of the Intro (the server's hooksConsentRequest → the webview's
// IntroBubble, whose consent step renders it verbatim). Its two pinned
// semantics moved with it: "junk must never be read as approval" now lives in
// consentFlow.test.ts (an unrecognized hooksConsentResponse choice
// writes nothing), and the disclosure-content pins live in consentCopy.test.ts
// plus the handshake test asserting the request carries that copy verbatim.

/**
 * These spawn the real bundled dist/cli.js (built by esbuild), not the TS
 * source -- unlike the parseArgs tests above (which only prove importing the
 * module for its exports is side-effect-free), these prove the
 * `require.main === module` guard added to cli.ts still lets `main()` run
 * when the file IS executed directly, i.e. production behavior is intact.
 * Requires `npm run compile` (or `node esbuild.js`) to have produced
 * dist/cli.js first; reported as a loud skip if it hasn't.
 */
describe('dist/cli.js entry-point guard', () => {
  /** These tests spawn the BUNDLED CLI, so they need `npm run compile` to have
   *  run. Reported as a loud skip rather than an early `return`, which Vitest
   *  shows as PASSED with no message — a false green over a test that never
   *  exercised anything. */
  const itBuilt = it.skipIf(!fs.existsSync(CLI_BUNDLE));

  // 11. Direct execution still runs main() (--help exits 0 with usage)
  itBuilt('runs main() when executed directly: --help prints usage and exits 0', async () => {
    const { code, stdout } = await runCli(['--help']);
    expect(code).toBe(0);
    expect(stdout).toContain('Usage: terrarium');
    expect(stdout).toContain('--uninstall-hooks');
  });

  // 12. Direct execution still runs main()'s port validation (rejects before listen())
  itBuilt(
    'runs main() when executed directly: invalid --port exits 1 without starting a server',
    async () => {
      const { code, stderr } = await runCli(['--port', 'not-a-number']);
      expect(code).toBe(1);
      expect(stderr).toContain('Invalid --port');
    },
  );

  /** Spawn the real bundled CLI against an isolated HOME, wait for /api/health,
   *  and hand back its output for assertions. Callers seed `tmpHome` first.
   *  `host` is the literal `--host` operand, so a caller can exercise a wildcard
   *  bind; readiness is always probed over loopback, which every bind serves. */
  async function runCliServer(
    tmpHome: string,
    body: (ctx: { output: () => string; port: number }) => Promise<void>,
    host = '127.0.0.1',
    extraArgs: string[] = [],
    extraEnv: NodeJS.ProcessEnv = {},
  ): Promise<void> {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-workspace-'));
    const port = await getFreePort();
    const child = spawn(
      process.execPath,
      [CLI_BUNDLE, '--port', port.toString(), '--host', host, ...extraArgs],
      {
        cwd: workspaceDir,
        env: { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome, ...extraEnv },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    try {
      await waitForCondition(async () => {
        if (child.exitCode !== null) {
          throw new Error(`Bundled CLI exited before startup:\n${output}`);
        }
        try {
          return (await fetch(`http://127.0.0.1:${port.toString()}/api/health`)).ok;
        } catch {
          return false;
        }
      });
      await body({ output: () => output, port });
    } finally {
      await stopChild(child);
      fs.rmSync(tmpHome, { recursive: true, force: true });
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  }

  /** The one line a standalone operator ever sees. Kept as a real regex over
   *  the real stdout, because a helper that reassembled the URL from parts
   *  would be testing the helper. The trailing `\s` makes it wait for a
   *  complete line: stdout arrives in chunks, and a half-delivered URL still
   *  parses as a URL (`http://127.0.0.1:501`). */
  const URL_LINE = /Terrarium server running at (\S+)\s/;

  function printedUrl(output: string): URL {
    const match = URL_LINE.exec(output);
    if (!match?.[1]) throw new Error(`No server URL in CLI output:\n${output}`);
    return new URL(match[1]);
  }

  /** The token the server actually minted, read from its own discovery file —
   *  an independent witness, so a printed token that drifts from it fails. */
  function mintedToken(tmpHome: string): string {
    const raw = fs.readFileSync(path.join(tmpHome, '.terrarium', 'server.json'), 'utf-8');
    return (JSON.parse(raw) as { token: string }).token;
  }

  // The printed URL is the ONLY channel by which a real browser obtains the
  // token, and the token is the whole privilege gate (httpServer.ts
  // standaloneTokenValid). A bare URL, or one carrying the wrong token, ships a
  // silently read-only session: the office renders, and the hooks toggle is
  // refused with no way for the operator to find out why. Nothing else in this
  // repo reads the CLI's stdout, so nothing else can catch that.
  itBuilt('prints a URL carrying the token the server actually minted', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-url-'));
    await runCliServer(tmpHome, async ({ output, port }) => {
      await waitForCondition(() => URL_LINE.test(output()));
      const url = printedUrl(output());

      expect(url.searchParams.get('token')).toBe(mintedToken(tmpHome));
      expect(url.port).toBe(port.toString());
      // And it is browsable as printed — the SPA, not a 404 or a dead host.
      const response = await fetch(url);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('<div id="root">');
    });
  });

  // A pod restart must not cost the operator the URL they bookmarked, and the
  // token reaches the log only in the one URL line.
  itBuilt('prints and serves the TERRARIUM_TOKEN token, logging it only once', async () => {
    const pinnedToken = 'pinned-token_0123456789.abcdefghijklmnop~';
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-pinned-'));
    await runCliServer(
      tmpHome,
      async ({ output }) => {
        await waitForCondition(() => URL_LINE.test(output()));

        expect(printedUrl(output()).searchParams.get('token')).toBe(pinnedToken);
        expect(mintedToken(tmpHome)).toBe(pinnedToken);
        expect(output().split(pinnedToken)).toHaveLength(2);
      },
      '127.0.0.1',
      [],
      { TERRARIUM_TOKEN: pinnedToken },
    );
  });

  itBuilt('prints a different random token on each start without TERRARIUM_TOKEN', async () => {
    const tokens: Array<string | null> = [];
    for (const run of ['first', 'second']) {
      const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), `pxl-cli-random-${run}-`));
      await runCliServer(
        tmpHome,
        async ({ output }) => {
          await waitForCondition(() => URL_LINE.test(output()));
          tokens.push(printedUrl(output()).searchParams.get('token'));
        },
        '127.0.0.1',
        [],
        { TERRARIUM_TOKEN: undefined },
      );
    }

    expect(tokens[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(tokens[1]).toMatch(/^[0-9a-f-]{36}$/);
    expect(tokens[1]).not.toBe(tokens[0]);
  });

  itBuilt('refuses to start on an invalid TERRARIUM_TOKEN, naming the variable', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-badtoken-'));
    const invalidToken = 'too-short';
    try {
      const { code, stdout, stderr } = await runCli([], {
        ...process.env,
        HOME: tmpHome,
        USERPROFILE: tmpHome,
        TERRARIUM_TOKEN: invalidToken,
      });

      expect(code).toBe(1);
      expect(stderr).toContain('TERRARIUM_TOKEN is set but is not a usable token');
      expect(stdout + stderr).not.toContain(invalidToken);
      expect(stdout).not.toContain('Terrarium server running at');
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  // `--host 0.0.0.0` is a BIND target, not an address to browse to: printing
  // `http://0.0.0.0:PORT` hands the operator a URL that is dead on Windows and
  // merely accidental elsewhere (macOS happens to route it to loopback, so
  // "does it load" alone would not catch this — hence the explicit check that
  // the DISPLAYED host is a loopback address). `::` and `''` take the same
  // branch and are left untested here: binding them needs IPv6 on the runner,
  // which is not a property of ours to depend on.
  itBuilt('prints a reachable loopback host when bound to the 0.0.0.0 wildcard', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-wildcard-'));
    await runCliServer(
      tmpHome,
      async ({ output }) => {
        await waitForCondition(() => URL_LINE.test(output()));
        const url = printedUrl(output());

        expect(url.hostname).not.toBe('0.0.0.0');
        expect(['127.0.0.1', 'localhost', '[::1]', '::1']).toContain(url.hostname);
        // The wildcard bind must not cost the operator the token either.
        expect(url.searchParams.get('token')).toBe(mintedToken(tmpHome));
        expect((await fetch(url)).status).toBe(200);
      },
      '0.0.0.0',
    );
  });

  // Without consent the CLI must start normally and touch nothing — the ask
  // happens in the browser UI, never at startup. This is the inverse of the
  // seeded test below: it pins that the gate actually gates, rather than the
  // install happening to work.
  itBuilt('starts without touching settings.json when consent has not been given', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-noconsent-'));
    await runCliServer(tmpHome, async ({ output }) => {
      // Give the startup consent/install path time to have run (it is awaited
      // before the "server running" line, which health readiness follows).
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(fs.existsSync(path.join(tmpHome, '.claude', 'settings.json'))).toBe(false);
      expect(output()).toContain('needs one-time approval');
    });
  });

  // An existing user whose hooks a pre-consent version installed gets ZERO
  // friction: no prompt, just the migration. The startup install is the 14 -> 12
  // migration and it only ever REDUCES scope (UserPromptSubmit and TaskCreated,
  // the two events that forwarded prompt text, go away), so asking would buy
  // this user nothing they do not already have. What it must NOT do is take the
  // opportunity to touch anything else: unrelated settings keys and a
  // third-party hook sharing one of our entries both survive intact.
  itBuilt('migrates a pre-consent install to 12 events with no prompt', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-legacy-'));
    const settingsPath = path.join(tmpHome, '.claude', 'settings.json');
    fs.mkdirSync(path.join(tmpHome, '.claude'), { recursive: true });
    // A legacy install: our command on every event we install today, plus the
    // two we no longer do.
    const ourCommand = `node "${path.join(tmpHome, '.terrarium', 'hooks', 'claude-hook.js')}"`;
    const thirdPartyCommand = 'node /elsewhere/other-tool.js';
    const legacyEvents = [...CLAUDE_HOOK_EVENTS, 'UserPromptSubmit', 'TaskCreated'];
    const hooks = Object.fromEntries(
      legacyEvents.map((event) => [
        event,
        [{ matcher: '', hooks: [{ type: 'command', command: ourCommand, timeout: 5 }] }],
      ]),
    ) as Record<string, Array<{ matcher: string; hooks: Array<{ command: string }> }>>;
    // A third-party hook sharing the entry of an event we are dropping: the
    // sweep must take ours out of it and leave theirs.
    hooks['UserPromptSubmit'][0].hooks.unshift({ command: thirdPartyCommand });
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({ permissions: { allow: ['Bash(ls:*)'] }, hooks }, null, 2),
    );

    await runCliServer(tmpHome, async ({ output }) => {
      await waitForCondition(() => output().includes('[Terrarium] Hooks installed'));
      const after = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')) as {
        permissions?: unknown;
        hooks: Record<string, Array<{ hooks: Array<{ command: string }> }>>;
      };
      const ourEvents = Object.entries(after.hooks)
        .filter(([, entries]) => entries.some((e) => e.hooks.some((h) => h.command === ourCommand)))
        .map(([event]) => event)
        .sort();
      expect(ourEvents).toEqual([...CLAUDE_HOOK_EVENTS].sort());
      expect(ourEvents).not.toContain('UserPromptSubmit');
      expect(ourEvents).not.toContain('TaskCreated');
      // Untouched neighbours: an unrelated top-level key, and the third-party
      // hook that shared the entry we swept.
      expect(after.permissions).toEqual({ allow: ['Bash(ls:*)'] });
      expect(after.hooks['UserPromptSubmit'][0].hooks).toEqual([{ command: thirdPartyCommand }]);
      // TaskCreated held only ours -> emptied and the key removed entirely.
      expect(after.hooks['TaskCreated']).toBeUndefined();

      const configPath = path.join(tmpHome, '.terrarium', 'config.json');
      const consent = (
        JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
          hooksConsent?: Record<string, Record<string, string>>;
        }
      ).hooksConsent?.claude?.hooks;
      expect(consent).toBe('granted');

      // ZERO friction for the entries subject specifically: migration is silent for it.
      // The status line subject is unrelated to this migration (it was never on disk)
      // and gets its own ask -- expected here, not a regression.
      expect(output()).not.toContain('hooks not installed');
      expect(output()).not.toContain('[Y/n/never]');
      expect(output()).not.toContain('asked again next time');
      expect(output()).toContain('statusLine not installed');
    });
  });

  // Per-subject grandfathering: a subject already on disk with no recorded answer is granted
  // silently, independently of a SIBLING subject in the same module that has no answer and is
  // NOT on disk. The status line here was written by an earlier unreleased build (no consent
  // ever recorded for it); the 12 hook entries were never installed at all. Startup must grant
  // and keep the status line with zero prompt, while still asking (in its own, unrelated log
  // line) for the entries -- the two subjects' gates must not leak into each other.
  itBuilt(
    'grandfathers an on-disk status line with no recorded consent, independent of the hooks subject',
    async () => {
      const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-statusline-grandfather-'));
      const settingsPath = path.join(tmpHome, '.claude', 'settings.json');
      fs.mkdirSync(path.join(tmpHome, '.claude'), { recursive: true });
      const ourCommand = `node "${path.join(tmpHome, '.terrarium', 'hooks', 'claude-hook.js')}"`;
      fs.writeFileSync(
        settingsPath,
        JSON.stringify({
          model: 'opus',
          statusLine: { type: 'command', command: `${ourCommand} --status-line` },
        }),
      );

      await runCliServer(tmpHome, async ({ output }) => {
        await waitForCondition(() =>
          output().includes("[Terrarium] Claude Code's statusLine installed"),
        );

        // No entries were ever on disk and no consent was ever recorded for them, so the
        // entries subject is correctly still asking -- its own, unrelated gate.
        expect(output()).toContain('hooks not installed');
        // The status line gate fired no question at all: grandfathered silently.
        expect(output()).not.toContain('statusLine not installed');
        expect(output()).not.toContain('[Y/n/never]');

        const after = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')) as {
          model?: string;
          statusLine?: unknown;
          hooks?: unknown;
        };
        expect(after.model).toBe('opus');
        expect(after.statusLine).toEqual({
          type: 'command',
          command: `${ourCommand} --status-line`,
        });
        expect(after.hooks).toBeUndefined();

        const configPath = path.join(tmpHome, '.terrarium', 'config.json');
        const consent = (
          JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
            hooksConsent?: Record<string, Record<string, string>>;
          }
        ).hooksConsent?.claude;
        expect(consent?.statusLine).toBe('granted');
        expect(consent?.hooks).toBeUndefined();
      });
    },
  );

  // W5: the hook script is copied BEFORE the settings entries, and a failed
  // copy aborts the install. An entry pointing at a script that does not exist
  // makes Claude Code spawn a dead `node` for every event — worse than nothing.
  // A regular file where the hooks DIRECTORY belongs makes the copy fail
  // (ENOTDIR) without touching the repo's real dist/.
  itBuilt('writes no hook entries when the hook script cannot be copied', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-nocopy-'));
    fs.mkdirSync(path.join(tmpHome, '.terrarium'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpHome, '.terrarium', 'config.json'),
      JSON.stringify({ hooksConsent: { claude: 'granted' } }),
    );
    // hooks/ is a FILE, so copying into hooks/claude-hook.js fails.
    fs.writeFileSync(path.join(tmpHome, '.terrarium', 'hooks'), 'not a directory');

    await runCliServer(tmpHome, async ({ output }) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(fs.existsSync(path.join(tmpHome, '.claude', 'settings.json'))).toBe(false);
      expect(output()).toContain('Hooks NOT installed');
      expect(output()).not.toContain('[Terrarium] Hooks installed');
    });
  });

  itBuilt('installs the bundled hook script from the package root on startup', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-home-'));
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-workspace-'));
    // The spawned CLI has no TTY, and without prior consent the first-run gate
    // (rightly) skips hook installation there — seed consent so this test can
    // exercise the actual install path.
    fs.mkdirSync(path.join(tmpHome, '.terrarium'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpHome, '.terrarium', 'config.json'),
      JSON.stringify({ hooksConsent: { claude: 'granted' } }),
    );
    const port = await getFreePort();
    const child = spawn(
      process.execPath,
      [CLI_BUNDLE, '--port', port.toString(), '--host', '127.0.0.1'],
      {
        cwd: workspaceDir,
        env: { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));

    try {
      await waitForCondition(async () => {
        if (child.exitCode !== null) {
          throw new Error(`Bundled CLI exited before startup:\n${output}`);
        }
        try {
          return (await fetch(`http://127.0.0.1:${port.toString()}/api/health`)).ok;
        } catch {
          return false;
        }
      });

      const installedHook = path.join(tmpHome, '.terrarium', 'hooks', 'claude-hook.js');
      await waitForCondition(() => fs.existsSync(installedHook));
      expect(fs.readFileSync(installedHook, 'utf-8')).toContain('#!/usr/bin/env node');
      if (process.platform !== 'win32') {
        expect(fs.statSync(installedHook).mode & 0o100).toBeTruthy();
      }

      const settingsPath = path.join(tmpHome, '.claude', 'settings.json');
      const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')) as Record<
        string,
        unknown
      >;
      expect(JSON.stringify(settings)).toContain(installedHook);
    } finally {
      await stopChild(child);
      fs.rmSync(tmpHome, { recursive: true, force: true });
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  });

  // Unknown --provider never reaches main()'s try block: parseArgs throws before any
  // asset loading or server start, so this is a plain exit-1, no tmpHome required.
  itBuilt('exits 1 naming the unknown id when --provider names no registered module', async () => {
    const { code, stderr } = await runCli(['--provider', 'not-a-real-module']);
    expect(code).toBe(1);
    expect(stderr).toContain('not-a-real-module');
  });

  // --provider omp,herdr: neither module writes hooks, so this exercises module selection
  // without the consent gate. The chosen set must both be ANNOUNCED (the startup log line)
  // and PERSISTED (config.json), and a second run with no --provider must reuse it.
  itBuilt('persists --provider and runs the chosen modules, reused on the next start', async () => {
    const firstHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-provider-'));
    let persistedConfig = '';
    await runCliServer(
      firstHome,
      async ({ output }) => {
        await waitForCondition(() => output().includes('[Terrarium] Provider modules:'));
        expect(output()).toContain('[Terrarium] Provider modules: omp, herdr');
        const configPath = path.join(firstHome, '.terrarium', 'config.json');
        persistedConfig = fs.readFileSync(configPath, 'utf-8');
        const parsedConfig = JSON.parse(persistedConfig) as { modules?: string[] };
        expect(parsedConfig.modules).toEqual(['omp', 'herdr']);
      },
      '127.0.0.1',
      ['--provider', 'omp,herdr'],
    );

    // runCliServer deletes its tmpHome on the way out (each test normally owns one run), so
    // a second start that reuses the persisted choice needs that choice carried over by hand
    // into a fresh home -- the point under test is config.json, not the directory identity.
    const secondHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-provider-reuse-'));
    fs.mkdirSync(path.join(secondHome, '.terrarium'), { recursive: true });
    fs.writeFileSync(path.join(secondHome, '.terrarium', 'config.json'), persistedConfig);
    await runCliServer(secondHome, async ({ output }) => {
      await waitForCondition(() => output().includes('[Terrarium] Provider modules:'));
      expect(output()).toContain('[Terrarium] Provider modules: omp, herdr');
    });
  });

  /** Run `--uninstall-hooks` against an isolated HOME. It must exit on its own: no server is started. */
  function runUninstallHooks(
    tmpHome: string,
  ): Promise<{ code: number | null; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
      const child = spawn(process.execPath, [CLI_BUNDLE, '--uninstall-hooks'], {
        env: { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome },
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: CLI_START_TIMEOUT_MS,
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
      child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });
  }

  function readHooksEnabled(tmpHome: string): unknown {
    const configPath = path.join(tmpHome, '.terrarium', 'config.json');
    if (!fs.existsSync(configPath)) return undefined;
    const config: unknown = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    if (config === null || typeof config !== 'object' || !('hooksEnabled' in config)) {
      return undefined;
    }
    return config.hooksEnabled;
  }

  itBuilt(
    '--uninstall-hooks removes our entries, keeps third-party ones and persists hooks-off',
    async () => {
      const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-uninstall-'));
      try {
        const settingsPath = path.join(tmpHome, '.claude', 'settings.json');
        fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
        const ourCommand = `node "${path.join(tmpHome, '.terrarium', 'hooks', 'claude-hook.js')}"`;
        const thirdParty = { type: 'command', command: 'node /elsewhere/other-tool.js' };
        const hooks = Object.fromEntries(
          CLAUDE_HOOK_EVENTS.map((event) => [
            event,
            [{ matcher: '', hooks: [{ type: 'command', command: ourCommand, timeout: 5 }] }],
          ]),
        ) as Record<string, Array<{ matcher: string; hooks: Array<Record<string, unknown>> }>>;
        hooks[CLAUDE_HOOK_EVENTS[0]][0].hooks.push(thirdParty);
        fs.writeFileSync(settingsPath, JSON.stringify({ hooks }, null, 2));

        const { code, stdout } = await runUninstallHooks(tmpHome);

        expect(code).toBe(0);
        expect(stdout).toContain('Claude Code hooks removed.');
        expect(stdout).not.toContain('server running');
        const after = fs.readFileSync(settingsPath, 'utf-8');
        expect(after).not.toContain('claude-hook.js');
        expect(after).toContain(thirdParty.command);
        expect(readHooksEnabled(tmpHome)).toEqual({ claude: { hooks: false, statusLine: false } });
      } finally {
        fs.rmSync(tmpHome, { recursive: true, force: true });
      }
    },
  );

  itBuilt(
    '--uninstall-hooks exits 1 and persists nothing when settings.json cannot be cleaned',
    async () => {
      const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-cli-uninstall-fail-'));
      try {
        const settingsPath = path.join(tmpHome, '.claude', 'settings.json');
        fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
        const unparseable = '{ "hooks": { not json';
        fs.writeFileSync(settingsPath, unparseable);

        const { code, stderr } = await runUninstallHooks(tmpHome);

        expect(code).toBe(1);
        expect(stderr).toContain("Could not remove Claude Code's hooks");
        expect(fs.readFileSync(settingsPath, 'utf-8')).toBe(unparseable);
        expect(readHooksEnabled(tmpHome)).toBeUndefined();
      } finally {
        fs.rmSync(tmpHome, { recursive: true, force: true });
      }
    },
  );
});
