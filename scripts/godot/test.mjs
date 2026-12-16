#!/usr/bin/env node
/**
 * `npm run godot:test`: runs the Godot client's test suites (godot/tests/)
 * headless with the pinned editor on a fresh copy of the project, at a fixed
 * 60 frames a second, so the time a test lets pass is the same on every
 * machine. Fails when a test fails, when the runner does not finish, or when
 * Godot reports any error, a script error that stops a test half way
 * included.
 */
import { spawnSync } from 'node:child_process';

import { EDITOR_PATH, ensureEditor, withFreshProject } from './editor.mjs';

const TEST_RUNNER = 'res://tests/run_tests.gd';
const FIXED_FPS = '60';
const TIMEOUT_MS = 10 * 60 * 1000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
/** Godot's prefixes for an engine or a script error. */
const GODOT_ERROR = /^(SCRIPT )?ERROR:/m;

function log(message) {
  console.log(`[godot:test] ${message}`);
}

/** The reason the suites failed, or null when every test passed. */
function runSuites(workDir) {
  const result = spawnSync(
    EDITOR_PATH,
    ['--headless', '--fixed-fps', FIXED_FPS, '--path', workDir, '--script', TEST_RUNNER],
    { encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES },
  );
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  if (result.error) return `the runner did not finish: ${result.error.message}`;
  if (result.status !== 0) return `the runner exited with ${result.status}`;
  if (GODOT_ERROR.test(`${result.stdout}\n${result.stderr}`)) return 'Godot reported an error';
  return null;
}

try {
  await ensureEditor(log);
  const failure = withFreshProject(log, (_run, workDir) => runSuites(workDir));
  if (failure) {
    console.error(`[godot:test] ${failure}`);
    process.exit(1);
  }
} catch (error) {
  console.error(`[godot:test] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
