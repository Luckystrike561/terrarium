/**
 * The pinned Godot editor every Godot command runs: downloaded once into
 * .cache/godot/<version>/, checked against the release's SHA-512, and run
 * headless on a fresh copy of the project without `.godot/`, imported first,
 * so a stale local import cache can never make a run differ from one on a
 * clean checkout.
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GODOT } from './pin.mjs';
import { bufferSource, listEntries, readEntry } from './zip.mjs';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
export const PROJECT_DIR = path.join(REPO_ROOT, 'godot');
export const CACHE_DIR = path.join(REPO_ROOT, '.cache', 'godot', GODOT.version);
export const EDITOR_PATH = path.join(CACHE_DIR, 'godot');
/** A `_sc_` file beside the editor binary makes Godot self-contained: it keeps
 *  its settings and templates in `editor_data/` there, never under $HOME. */
const SELF_CONTAINED_MARKER = path.join(CACHE_DIR, '_sc_');
const IMPORT_CACHE_DIR = '.godot';

export function hash(algorithm, content) {
  return crypto.createHash(algorithm).update(content).digest('hex');
}

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function editorForThisMachine() {
  const key = `${process.platform}-${process.arch}`;
  const editor = GODOT.editors[key];
  if (!editor) {
    const supported = Object.keys(GODOT.editors).join(', ');
    throw new Error(`no pinned Godot editor for ${key} (supported: ${supported})`);
  }
  return editor;
}

/** Downloads the pinned editor unless it is cached, logging through `log`. */
export async function ensureEditor(log) {
  if (fs.existsSync(EDITOR_PATH)) return;
  const editor = editorForThisMachine();
  log(`downloading ${editor.url}`);
  const archive = await download(editor.url);
  const actual = hash('sha512', archive);
  if (actual !== editor.sha512) {
    throw new Error(`${editor.url}: SHA-512 ${actual}, expected ${editor.sha512}`);
  }
  const source = bufferSource(archive);
  const entry = (await listEntries(source)).find((e) => e.name === editor.binary);
  if (!entry) throw new Error(`${editor.url}: no ${editor.binary} inside`);
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(SELF_CONTAINED_MARKER, '');
  fs.writeFileSync(EDITOR_PATH, await readEntry(source, entry), { mode: 0o755 });
}

/**
 * Copies the project without its import cache, imports it, and calls `use`
 * with a function running the editor headless on the copy, its output
 * inherited, and the copy's directory, removing the copy after.
 */
export function withFreshProject(log, use) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-godot-'));
  try {
    fs.cpSync(PROJECT_DIR, workDir, {
      recursive: true,
      filter: (src) => path.basename(src) !== IMPORT_CACHE_DIR,
    });
    const run = (...args) =>
      execFileSync(EDITOR_PATH, ['--headless', '--path', workDir, ...args], { stdio: 'inherit' });
    log('importing');
    run('--import');
    return use(run, workDir);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
