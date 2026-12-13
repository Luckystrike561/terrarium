#!/usr/bin/env -S npx tsx
/**
 * `npm run models:build`: builds the 3D office's models from their Blender
 * sources into godot/models/. Writes each agent sheet's look (the colours of
 * the worker the sprite generator draws on it), runs Blender on
 * office_models.py, which models, bakes and exports every furniture item of
 * the office manifest and the rigged worker as .glb into a copy of the Godot
 * project, imports that copy with the pinned editor, and keeps the scene
 * save_scenes.gd saves from each import. Needs Blender 4.5 on PATH or in
 * $BLENDER.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { CTO_CHARACTER_FILE } from '../../core/src/assets/constants.js';
import { CTO, WORKERS } from '../iso-art/characters/workers.js';
import { EDITOR_PATH, ensureEditor } from '../godot/editor.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const PROJECT_DIR = path.join(REPO_ROOT, 'godot');
const MODELS_DIR = path.join(PROJECT_DIR, 'models');
const LOOKS_FILE = path.join(MODELS_DIR, 'characters', 'looks.json');
const MANIFEST = path.join(REPO_ROOT, 'webview-ui', 'public', 'assets', 'office-manifest.json');
const OFFICE_MODELS = path.join(import.meta.dirname, 'office_models.py');
const SAVE_SCENES = path.join(import.meta.dirname, 'save_scenes.gd');
const MODEL_EXTENSION = '.glb';
const SCENE_EXTENSION = '.scn';
const BLENDER = process.env.BLENDER || 'blender';
const BLENDER_SERIES = /^Blender 4\.5\./m;
/** The worker palette letters each part of the 3D worker takes its colour from. */
const LOOK_PARTS = { skin: 's', hair: 'h', top: 'C', bottom: 'p', shoes: 'f' };

function log(message) {
  console.log(`[models:build] ${message}`);
}

function lookOf(worker) {
  return Object.fromEntries(
    Object.entries(LOOK_PARTS).map(([part, letter]) => [part, worker.colors[letter]]),
  );
}

/** Sheet id → look, keyed as the sprite generator names the sheets it draws from WORKERS and CTO. */
function writeLooks() {
  const looks = Object.fromEntries([
    ...WORKERS.map((worker, i) => [`char_${i}`, lookOf(worker)]),
    [path.basename(CTO_CHARACTER_FILE, '.png'), lookOf(CTO)],
  ]);
  fs.mkdirSync(path.dirname(LOOKS_FILE), { recursive: true });
  fs.writeFileSync(LOOKS_FILE, `${JSON.stringify(looks, null, 2)}\n`);
}

function runBlender(modelsDir) {
  const version = execFileSync(BLENDER, ['--version'], { encoding: 'utf8' });
  if (!BLENDER_SERIES.test(version)) {
    throw new Error(
      `${BLENDER} is ${version.split('\n')[0]}, the models are built with Blender 4.5`,
    );
  }
  execFileSync(
    BLENDER,
    [
      '--background',
      '--factory-startup',
      '--python-exit-code',
      '1',
      '--python',
      OFFICE_MODELS,
      '--',
      '--manifest',
      MANIFEST,
      '--out',
      modelsDir,
    ],
    { stdio: 'inherit' },
  );
}

/** Every file under `dir` ending in `extension`, as paths relative to it. */
function filesEndingIn(dir, extension) {
  return fs
    .readdirSync(dir, { recursive: true })
    .filter((file) => file.endsWith(extension))
    .sort();
}

/**
 * Builds the models into a copy of the project, imports it and saves each
 * import as a scene, then replaces the committed scenes with those.
 */
async function buildModels() {
  await ensureEditor(log);
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-models-'));
  try {
    fs.cpSync(PROJECT_DIR, workDir, {
      recursive: true,
      filter: (src) => path.basename(src) !== '.godot',
    });
    const workModels = path.join(workDir, path.relative(PROJECT_DIR, MODELS_DIR));
    runBlender(workModels);
    const saveScenes = path.join(workDir, path.basename(SAVE_SCENES));
    fs.copyFileSync(SAVE_SCENES, saveScenes);
    execFileSync(EDITOR_PATH, ['--headless', '--path', workDir, '--import'], { stdio: 'inherit' });
    execFileSync(
      EDITOR_PATH,
      ['--headless', '--path', workDir, '--script', `res://${path.basename(SAVE_SCENES)}`],
      { stdio: 'inherit' },
    );
    const built = filesEndingIn(workModels, MODEL_EXTENSION).map(
      (file) => file.slice(0, -MODEL_EXTENSION.length) + SCENE_EXTENSION,
    );
    for (const stale of filesEndingIn(MODELS_DIR, SCENE_EXTENSION).filter(
      (file) => !built.includes(file),
    )) {
      fs.rmSync(path.join(MODELS_DIR, stale));
      log(`removed ${stale}`);
    }
    for (const file of built) {
      fs.copyFileSync(path.join(workModels, file), path.join(MODELS_DIR, file));
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

try {
  writeLooks();
  await buildModels();
  log(`wrote ${path.relative(REPO_ROOT, MODELS_DIR)}`);
} catch (error) {
  console.error(`[models:build] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
