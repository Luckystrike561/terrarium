import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { applyMockHomeEnv } from './mock-claude';

const REPO_ROOT = path.join(__dirname, '../..');
const BUILT_DIST = path.join(REPO_ROOT, 'dist');
const CLI_EXIT_TIMEOUT_MS = 30_000;

/**
 * Stands in for `dist/godot/index.html`: e2e never builds the real export, so
 * this proves which build a route serves and what it launches the engine
 * with, not that the Godot client draws. It ends its body as the export's
 * page does, where the server adds the Connections launcher.
 */
export const GODOT_EXPORT_STAND_IN =
  '<!doctype html><title>Godot export stand-in</title><body><script>const GODOT_CONFIG = {"args":[]};</script></body>';

const CONNECTIONS_LAUNCHER =
  /<script type="module" data-connections-page="\/pixi\/connections\.html">[^]*?<\/script><\/body>$/;

/** A served Godot page without the Connections launcher the server adds at the end of its body. Throws when the
 *  launcher is missing. */
export function withoutConnectionsLauncher(page: string): string {
  if (!CONNECTIONS_LAUNCHER.test(page)) throw new Error(`No Connections launcher in:\n${page}`);
  return page.replace(CONNECTIONS_LAUNCHER, '</body>');
}

/**
 * Copy the repo's build into `<root>/dist`, the layout `dist/cli.js` resolves
 * its clients from, with or without a Godot export beside the Pixi client.
 * The bundle keeps Fastify external, so `<root>/node_modules` links to the
 * repo's, as an installed package resolves its dependencies.
 */
export function stageDist(root: string, { withGodotExport }: { withGodotExport: boolean }): string {
  const distDir = path.join(root, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  fs.copyFileSync(path.join(BUILT_DIST, 'cli.js'), path.join(distDir, 'cli.js'));
  for (const dir of ['assets', 'hooks', 'webview']) {
    fs.cpSync(path.join(BUILT_DIST, dir), path.join(distDir, dir), { recursive: true });
  }
  if (withGodotExport) writeGodotExportStandIn(path.join(distDir, 'godot'));
  return distDir;
}

/** The index with the Brotli and gzip siblings `npm run godot:export` writes. */
function writeGodotExportStandIn(godotDir: string): void {
  fs.mkdirSync(godotDir);
  const index = Buffer.from(GODOT_EXPORT_STAND_IN);
  fs.writeFileSync(path.join(godotDir, 'index.html'), index);
  fs.writeFileSync(path.join(godotDir, 'index.html.br'), zlib.brotliCompressSync(index));
  fs.writeFileSync(path.join(godotDir, 'index.html.gz'), zlib.gzipSync(index));
}

export interface CliExit {
  code: number | null;
  output: string;
}

/**
 * Run a staged CLI that is expected to stop on its own, with an isolated HOME.
 * Rejects when it is still running after CLI_EXIT_TIMEOUT_MS, which means the
 * server started.
 */
export function runCliUntilExit(args: {
  distDir: string;
  homeDir: string;
  rootClient?: string;
  godotScene?: string;
}): Promise<CliExit> {
  const child = spawn(
    process.execPath,
    [path.join(args.distDir, 'cli.js'), '--host', '127.0.0.1'],
    {
      cwd: args.homeDir,
      env: {
        ...applyMockHomeEnv(process.env, args.homeDir),
        TERRARIUM_CLIENT: args.rootClient,
        TERRARIUM_GODOT_SCENE: args.godotScene,
      },
      stdio: 'pipe',
    },
  );
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk.toString()));
  child.stderr.on('data', (chunk) => (output += chunk.toString()));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`The CLI was still running after ${CLI_EXIT_TIMEOUT_MS} ms:\n${output}`));
    }, CLI_EXIT_TIMEOUT_MS);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}
