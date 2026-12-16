#!/usr/bin/env node
/**
 * `npm run godot:export`: builds the Godot client's single-threaded web export
 * into dist/godot/ with the pinned Godot release, copies the 3D scenes'
 * models beside it (dist/godot/models/: the export's preset keeps them out of
 * index.pck, which the 2D office downloads whole before its first frame, and
 * a 3D scene fetches them itself), then writes .br and .gz siblings for the
 * server to serve and records the SHA-256 of every file it wrote in
 * godot/web-export.sha256, so a diff there means this run did not reproduce
 * the committed artifact.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import {
  CACHE_DIR,
  ensureEditor,
  hash,
  PROJECT_DIR,
  REPO_ROOT,
  withFreshProject,
} from './editor.mjs';
import { GODOT } from './pin.mjs';
import { httpSource, listEntries, readEntry } from './zip.mjs';

const EXPORT_DIR = path.join(REPO_ROOT, 'dist', 'godot');
const CHECKSUM_FILE = path.join(PROJECT_DIR, 'web-export.sha256');
const MODELS_DIR = path.join(PROJECT_DIR, 'models');
const EXPORT_MODELS_DIR = path.join(EXPORT_DIR, 'models');
const MODEL_EXTENSION = '.glb';
const TEMPLATES_DIR = path.join(
  CACHE_DIR,
  'editor_data',
  'export_templates',
  GODOT.templatesDirName,
);
const EXPORT_PRESET = 'Web';
const PRECOMPRESSED_EXTENSIONS = new Set(['.html', '.js', '.wasm', '.pck', MODEL_EXTENSION]);
/** Their bytes depend on the zlib and Brotli Node was built with, which the checksums must not pin. */
const COMPRESSED_SIBLING_EXTENSIONS = new Set(['.br', '.gz']);

function log(message) {
  console.log(`[godot:export] ${message}`);
}

async function ensureTemplates() {
  const missing = Object.entries(GODOT.templates.members).filter(
    ([member]) => !fs.existsSync(path.join(TEMPLATES_DIR, path.basename(member))),
  );
  if (missing.length === 0) return;
  log(`reading ${missing.map(([member]) => member).join(', ')} from ${GODOT.templates.url}`);
  const source = await httpSource(GODOT.templates.url);
  const entries = await listEntries(source);
  fs.mkdirSync(TEMPLATES_DIR, { recursive: true });
  for (const [member, sha256] of missing) {
    const entry = entries.find((e) => e.name === member);
    if (!entry) throw new Error(`${GODOT.templates.url}: no ${member} inside`);
    const content = await readEntry(source, entry);
    const actual = hash('sha256', content);
    if (actual !== sha256) throw new Error(`${member}: SHA-256 ${actual}, expected ${sha256}`);
    fs.writeFileSync(path.join(TEMPLATES_DIR, path.basename(member)), content);
  }
  fs.writeFileSync(path.join(TEMPLATES_DIR, 'version.txt'), GODOT.templatesDirName);
}

function exportProject() {
  withFreshProject(log, (run) => {
    fs.rmSync(EXPORT_DIR, { recursive: true, force: true });
    fs.mkdirSync(EXPORT_DIR, { recursive: true });
    log('exporting');
    run('--export-release', EXPORT_PRESET, path.join(EXPORT_DIR, 'index.html'));
    for (const file of ['index.html', 'index.wasm', 'index.pck', 'index.js']) {
      if (!fs.existsSync(path.join(EXPORT_DIR, file)))
        throw new Error(`export produced no ${file}`);
    }
  });
}

function copyModels() {
  fs.mkdirSync(EXPORT_MODELS_DIR, { recursive: true });
  for (const file of fs
    .readdirSync(MODELS_DIR)
    .filter((name) => path.extname(name) === MODEL_EXTENSION)) {
    fs.copyFileSync(path.join(MODELS_DIR, file), path.join(EXPORT_MODELS_DIR, file));
  }
}

/** Every file under the export, as a path relative to it, sorted. */
function exportedFiles() {
  return fs
    .readdirSync(EXPORT_DIR, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(EXPORT_DIR, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
    )
    .sort();
}

function precompress() {
  for (const file of exportedFiles()) {
    if (!PRECOMPRESSED_EXTENSIONS.has(path.extname(file))) continue;
    const filePath = path.join(EXPORT_DIR, file);
    const content = fs.readFileSync(filePath);
    fs.writeFileSync(
      `${filePath}.br`,
      zlib.brotliCompressSync(content, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: content.length,
        },
      }),
    );
    fs.writeFileSync(
      `${filePath}.gz`,
      zlib.gzipSync(content, { level: zlib.constants.Z_BEST_COMPRESSION }),
    );
  }
}

function writeChecksums() {
  const files = exportedFiles();
  const lines = files
    .filter((file) => !COMPRESSED_SIBLING_EXTENSIONS.has(path.extname(file)))
    .map((file) => `${hash('sha256', fs.readFileSync(path.join(EXPORT_DIR, file)))}  ${file}`);
  fs.writeFileSync(CHECKSUM_FILE, `${lines.join('\n')}\n`);
  for (const file of files) {
    log(`${file.padEnd(36)} ${fs.statSync(path.join(EXPORT_DIR, file)).size} bytes`);
  }
}

try {
  await ensureEditor(log);
  await ensureTemplates();
  exportProject();
  copyModels();
  precompress();
  writeChecksums();
  log(
    `wrote ${path.relative(REPO_ROOT, EXPORT_DIR)} and ${path.relative(REPO_ROOT, CHECKSUM_FILE)}`,
  );
} catch (error) {
  console.error(`[godot:export] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
