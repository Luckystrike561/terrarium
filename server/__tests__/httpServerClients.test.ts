import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as zlib from 'zlib';

import { AgentStateStore } from '../src/agentStateStore.js';
import type { GodotScene } from '../src/godotLaunchPage.js';
import type { HttpServerHandle, OfficeClient } from '../src/httpServer.js';
import { createHttpServer } from '../src/httpServer.js';

const PIXI_INDEX = '<!doctype html><title>pixi client</title>';
const PIXI_BUNDLE = 'console.log("pixi client");';
const OFFICE_MANIFEST = '{"schemaVersion":1}';
const GODOT_INDEX = '<!doctype html><title>godot client</title>';
const GODOT_LAUNCH_INDEX =
  '<!doctype html><script>const GODOT_CONFIG = {"args":[],"executable":"index"};</script>';
const GODOT_3D_INDEX =
  '<!doctype html><script>const GODOT_CONFIG = {"args":["--","--scene=office3d"],"executable":"index"};</script>';
const WASM = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

let tmpDir: string;
let pixiDir: string;
let godotDir: string;
let handle: HttpServerHandle | undefined;

function writeWithCompressed(dir: string, file: string, content: Buffer | string): void {
  const body = Buffer.from(content);
  fs.writeFileSync(path.join(dir, file), body);
  fs.writeFileSync(path.join(dir, `${file}.br`), zlib.brotliCompressSync(body));
  fs.writeFileSync(path.join(dir, `${file}.gz`), zlib.gzipSync(body));
}

async function start(
  options: { exportDir?: string; rootClient?: OfficeClient; godotScene?: GodotScene } = {},
): Promise<HttpServerHandle> {
  handle = await createHttpServer({
    token: 'test-token',
    store: new AgentStateStore(),
    pixiDir,
    godotDir: options.exportDir ?? godotDir,
    rootClient: options.rootClient,
    godotScene: options.godotScene,
  });
  return handle;
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'terrarium-client-routes-'));
  pixiDir = path.join(tmpDir, 'webview');
  godotDir = path.join(tmpDir, 'godot');
  fs.mkdirSync(path.join(pixiDir, 'assets'), { recursive: true });
  fs.mkdirSync(godotDir);
  fs.writeFileSync(path.join(pixiDir, 'index.html'), PIXI_INDEX);
  fs.writeFileSync(path.join(pixiDir, 'assets', 'index.js'), PIXI_BUNDLE);
  fs.writeFileSync(path.join(pixiDir, 'assets', 'office-manifest.json'), OFFICE_MANIFEST);
  writeWithCompressed(godotDir, 'index.html', GODOT_INDEX);
  writeWithCompressed(godotDir, 'index.wasm', WASM);
});

afterEach(async () => {
  await handle?.app.close();
  handle = undefined;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Godot web export route', () => {
  it('serves the precompressed wasm the client accepts, as application/wasm', async () => {
    const { app } = await start();

    const brotli = await app.inject({
      url: '/godot/index.wasm',
      headers: { 'accept-encoding': 'br, gzip' },
    });
    expect(brotli.statusCode).toBe(200);
    expect(brotli.headers['content-type']).toBe('application/wasm');
    expect(brotli.headers['content-encoding']).toBe('br');
    expect(zlib.brotliDecompressSync(brotli.rawPayload)).toEqual(WASM);

    const gzip = await app.inject({
      url: '/godot/index.wasm',
      headers: { 'accept-encoding': 'gzip' },
    });
    expect(gzip.headers['content-encoding']).toBe('gzip');
    expect(zlib.gunzipSync(gzip.rawPayload)).toEqual(WASM);

    const identity = await app.inject({
      url: '/godot/index.wasm',
      headers: { 'accept-encoding': 'identity' },
    });
    expect(identity.headers['content-encoding']).toBeUndefined();
    expect(identity.rawPayload).toEqual(WASM);
  });

  it('serves the export index at the directory URL and redirects the bare prefix to it', async () => {
    const { app } = await start();

    const index = await app.inject({ url: '/godot/', headers: { 'accept-encoding': 'identity' } });
    expect(index.statusCode).toBe(200);
    expect(index.body).toBe(GODOT_INDEX);

    const bare = await app.inject({ url: '/godot?debug=1' });
    expect(bare.statusCode).toBe(301);
    expect(bare.headers.location).toBe('/godot/?debug=1');
  });

  it('answers a missing export file with 404 instead of the Pixi client', async () => {
    const { app } = await start();

    const missing = await app.inject({ url: '/godot/missing.js' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).not.toContain(PIXI_INDEX);
  });

  it('falls back to the Pixi client under the prefix when no export was built', async () => {
    const { app } = await start({ exportDir: path.join(tmpDir, 'never-exported') });

    const response = await app.inject({ url: '/godot/' });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(PIXI_INDEX);
  });
});

describe('Pixi client route', () => {
  it('serves the Pixi client and its bundles under its own prefix', async () => {
    const { app } = await start();

    const index = await app.inject({ url: '/pixi/' });
    expect(index.statusCode).toBe(200);
    expect(index.body).toBe(PIXI_INDEX);
    expect((await app.inject({ url: '/pixi/assets/index.js' })).body).toBe(PIXI_BUNDLE);
  });

  it('redirects the bare prefix to the directory URL, keeping the token', async () => {
    const { app } = await start();

    const bare = await app.inject({ url: '/pixi?token=test-token' });
    expect(bare.statusCode).toBe(301);
    expect(bare.headers.location).toBe('/pixi/?token=test-token');
  });

  it('answers a missing file with 404 instead of index.html', async () => {
    const { app } = await start();

    const missing = await app.inject({ url: '/pixi/assets/missing.js' });
    expect(missing.statusCode).toBe(404);
    expect(missing.body).not.toContain(PIXI_INDEX);
  });
});

describe('Root route', () => {
  it('serves the Pixi client with its history fallback by default', async () => {
    const { app } = await start();

    expect((await app.inject({ url: '/' })).body).toBe(PIXI_INDEX);
    expect((await app.inject({ url: '/some/client/route' })).body).toBe(PIXI_INDEX);
    expect((await app.inject({ url: '/assets/index.js' })).body).toBe(PIXI_BUNDLE);
  });

  describe('set to the Godot client', () => {
    it('serves the export at /, precompressed', async () => {
      const { app } = await start({ rootClient: 'godot' });

      const index = await app.inject({ url: '/', headers: { 'accept-encoding': 'identity' } });
      expect(index.statusCode).toBe(200);
      expect(index.body).toBe(GODOT_INDEX);

      const wasm = await app.inject({ url: '/index.wasm', headers: { 'accept-encoding': 'br' } });
      expect(wasm.headers['content-type']).toBe('application/wasm');
      expect(wasm.headers['content-encoding']).toBe('br');
      expect(zlib.brotliDecompressSync(wasm.rawPayload)).toEqual(WASM);
    });

    it('still serves the office manifest at /assets/, where the export reads it', async () => {
      const { app } = await start({ rootClient: 'godot' });

      const manifest = await app.inject({ url: '/assets/office-manifest.json' });
      expect(manifest.statusCode).toBe(200);
      expect(manifest.body).toBe(OFFICE_MANIFEST);
    });

    it('keeps both clients on their own routes', async () => {
      const { app } = await start({ rootClient: 'godot' });

      expect((await app.inject({ url: '/pixi/' })).body).toBe(PIXI_INDEX);
      expect((await app.inject({ url: '/pixi/assets/index.js' })).body).toBe(PIXI_BUNDLE);
      const godot = await app.inject({
        url: '/godot/',
        headers: { 'accept-encoding': 'identity' },
      });
      expect(godot.body).toBe(GODOT_INDEX);
    });

    it('answers an unknown path with 404 instead of either index.html', async () => {
      const { app } = await start({ rootClient: 'godot' });

      const missing = await app.inject({ url: '/some/client/route' });
      expect(missing.statusCode).toBe(404);
      expect(missing.body).not.toContain(PIXI_INDEX);
      expect(missing.body).not.toContain(GODOT_INDEX);
    });

    it('leaves the API routes in place', async () => {
      const { app } = await start({ rootClient: 'godot' });

      const health = await app.inject({ url: '/api/health' });
      expect(health.statusCode).toBe(200);
      expect(health.json()).toMatchObject({ status: 'ok' });
    });

    it('refuses to start when the export was never built', async () => {
      await expect(
        start({ rootClient: 'godot', exportDir: path.join(tmpDir, 'never-exported') }),
      ).rejects.toThrow(/Godot client.*never-exported/);
    });
  });
});

describe('Godot launch scene', () => {
  beforeEach(() => {
    writeWithCompressed(godotDir, 'index.html', GODOT_LAUNCH_INDEX);
  });

  it('serves the page as exported for the default scene', async () => {
    const { app } = await start({ godotScene: 'office' });

    const page = await app.inject({ url: '/godot/', headers: { 'accept-encoding': 'br' } });
    expect(page.headers['content-encoding']).toBe('br');
    expect(zlib.brotliDecompressSync(page.rawPayload).toString()).toBe(GODOT_LAUNCH_INDEX);
  });

  it('launches the engine into the scene asked for, compressed as the request accepts', async () => {
    const { app } = await start({ godotScene: 'office3d' });

    const brotli = await app.inject({ url: '/godot/', headers: { 'accept-encoding': 'gzip, br' } });
    expect(brotli.statusCode).toBe(200);
    expect(brotli.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(brotli.headers['content-encoding']).toBe('br');
    expect(brotli.headers['vary']).toBe('accept-encoding');
    expect(zlib.brotliDecompressSync(brotli.rawPayload).toString()).toBe(GODOT_3D_INDEX);

    const gzip = await app.inject({
      url: '/godot/index.html',
      headers: { 'accept-encoding': 'br;q=0, gzip' },
    });
    expect(gzip.headers['content-encoding']).toBe('gzip');
    expect(zlib.gunzipSync(gzip.rawPayload).toString()).toBe(GODOT_3D_INDEX);

    const plain = await app.inject({ url: '/godot/', headers: { 'accept-encoding': 'identity' } });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body).toBe(GODOT_3D_INDEX);
  });

  it('leaves the rest of the export as built', async () => {
    const { app } = await start({ godotScene: 'office3d' });

    const wasm = await app.inject({
      url: '/godot/index.wasm',
      headers: { 'accept-encoding': 'br' },
    });
    expect(wasm.headers['content-type']).toBe('application/wasm');
    expect(zlib.brotliDecompressSync(wasm.rawPayload)).toEqual(WASM);
  });

  it('launches the root route into the scene too when the Godot client is the root one', async () => {
    const { app } = await start({ godotScene: 'office3d', rootClient: 'godot' });

    for (const url of ['/', '/index.html']) {
      const page = await app.inject({ url, headers: { 'accept-encoding': 'identity' } });
      expect(page.body).toBe(GODOT_3D_INDEX);
    }
    expect((await app.inject({ url: '/pixi/' })).body).toBe(PIXI_INDEX);
  });

  it('serves a re-exported page without a restart', async () => {
    const { app } = await start({ godotScene: 'office3d' });
    fs.writeFileSync(
      path.join(godotDir, 'index.html'),
      GODOT_LAUNCH_INDEX.replace('index', 'next'),
    );

    const page = await app.inject({ url: '/godot/', headers: { 'accept-encoding': 'identity' } });
    expect(page.body).toBe(GODOT_3D_INDEX.replace('index', 'next'));
  });

  it('refuses to start when the page sets no launch arguments to fill', async () => {
    writeWithCompressed(godotDir, 'index.html', GODOT_INDEX);

    await expect(start({ godotScene: 'office3d' })).rejects.toThrow(
      /index\.html sets no "args":\[\] to launch the office3d scene/,
    );
  });

  describe('connections HUD', () => {
    const HUD_MANIFEST = {
      'src/connectionsHud.tsx': {
        file: 'assets/connectionsHud-a1.js',
        isEntry: true,
        imports: ['_ConnectionsHud-b2.js'],
      },
      '_ConnectionsHud-b2.js': {
        file: 'assets/ConnectionsHud-b2.js',
        css: ['assets/ConnectionsHud-c3.css'],
        imports: ['_shared-d4.js'],
      },
      '_shared-d4.js': { file: 'assets/shared-d4.js', css: ['assets/shared-e5.css'] },
    };
    const HUD_TAGS =
      '<link rel="stylesheet" href="/pixi/assets/ConnectionsHud-c3.css">' +
      '<link rel="stylesheet" href="/pixi/assets/shared-e5.css">' +
      '<script type="module" src="/pixi/assets/connectionsHud-a1.js"></script>';

    beforeEach(() => {
      fs.mkdirSync(path.join(pixiDir, '.vite'));
      fs.writeFileSync(path.join(pixiDir, '.vite', 'manifest.json'), JSON.stringify(HUD_MANIFEST));
    });

    it('loads the HUD from the Pixi build into the page asked for with the server token, and never names the token', async () => {
      const { app } = await start({ godotScene: 'office3d', rootClient: 'godot' });

      for (const url of ['/godot/?token=test-token', '/?token=test-token']) {
        const page = await app.inject({ url, headers: { 'accept-encoding': 'identity' } });
        expect(page.body).toBe(GODOT_3D_INDEX + HUD_TAGS);
      }
    });

    it('leaves the HUD out of a page asked for without the token or with a wrong one', async () => {
      const { app } = await start({ godotScene: 'office3d' });

      for (const url of ['/godot/', '/godot/?token=wrong-token']) {
        const page = await app.inject({ url, headers: { 'accept-encoding': 'identity' } });
        expect(page.body).toBe(GODOT_3D_INDEX);
      }
    });

    it('loads it before the closing body tag of a page that has one', async () => {
      writeWithCompressed(godotDir, 'index.html', `<body>${GODOT_LAUNCH_INDEX}</body>`);
      const { app } = await start({ godotScene: 'office3d' });

      const page = await app.inject({
        url: '/godot/?token=test-token',
        headers: { 'accept-encoding': 'identity' },
      });
      expect(page.body).toBe(`<body>${GODOT_3D_INDEX}${HUD_TAGS}</body>`);
    });

    it('serves the page without the HUD when the Pixi build has no manifest naming it', async () => {
      fs.writeFileSync(path.join(pixiDir, '.vite', 'manifest.json'), '{}');
      const { app } = await start({ godotScene: 'office3d' });

      const page = await app.inject({
        url: '/godot/?token=test-token',
        headers: { 'accept-encoding': 'identity' },
      });
      expect(page.statusCode).toBe(200);
      expect(page.body).toBe(GODOT_3D_INDEX);
    });
  });
});
