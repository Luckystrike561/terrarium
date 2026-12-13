/**
 * The pinned Godot editor, downloaded once into `.cache/godot/<version>/`
 * and checked against the release's SHA-512, run self-contained so it never
 * touches `~/.local/share/godot`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { GODOT } from './pin.mjs';
import { bufferSource, listEntries, readEntry } from './zip.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
export const CACHE_DIR = path.join(REPO_ROOT, '.cache', 'godot', GODOT.version);
export const EDITOR_PATH = path.join(CACHE_DIR, 'godot');
/** A `_sc_` file beside the editor binary makes Godot self-contained: it keeps
 *  its settings and templates in `editor_data/` there, never under $HOME. */
const SELF_CONTAINED_MARKER = path.join(CACHE_DIR, '_sc_');

export function hash(algorithm, content) {
  return crypto.createHash(algorithm).update(content).digest('hex');
}

export async function download(url) {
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

/** Downloads the pinned editor unless it is cached. `log` reports the download. */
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

/** Every `.import` file under `dir`, as paths relative to it. */
export function importFiles(dir) {
  return fs
    .readdirSync(dir, { recursive: true })
    .filter((file) => file.endsWith('.import') && !file.split(path.sep).includes('.godot'))
    .sort();
}
