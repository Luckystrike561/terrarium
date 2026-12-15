import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import * as fs from 'fs';
import * as path from 'path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

import { buildAssetIndex, buildFurnitureCatalog } from '../core/src/assets/build.ts';
import {
  decodeAllCarpets,
  decodeAllCharacters,
  decodeAllFloors,
  decodeAllFurniture,
  decodeAllWalls,
} from '../core/src/assets/loader.ts';
import { CONNECTIONS_HUD_SOURCE, WEBVIEW_MANIFEST_PATH } from '../core/src/constants.ts';

// ── Decoded asset cache (invalidated on file change) ─────────────────────────

interface DecodedCache {
  characters: ReturnType<typeof decodeAllCharacters> | null;
  floors: ReturnType<typeof decodeAllFloors> | null;
  walls: ReturnType<typeof decodeAllWalls> | null;
  carpets: ReturnType<typeof decodeAllCarpets> | null;
  furniture: ReturnType<typeof decodeAllFurniture> | null;
}

// ── Overlay sprites for the Godot client ─────────────────────────────────────

/** The speech bubble and status badge sprites the office bundles, which the Godot client reads from the build. */
const OVERLAY_SPRITES_FILE = 'overlay-sprites.json';
const SPRITES_DIR = path.resolve(__dirname, 'src/office/sprites');
const OVERLAY_SPRITE_FILE_PATTERN = /^(bubble|status)-.+\.json$/;

/** Sprite name → its { palette, pixels } JSON, for every bubble and badge sprite. */
function readOverlaySprites(): Record<string, unknown> {
  const sprites: Record<string, unknown> = {};
  for (const file of fs.readdirSync(SPRITES_DIR).sort()) {
    if (!OVERLAY_SPRITE_FILE_PATTERN.test(file)) continue;
    const { palette, pixels } = JSON.parse(fs.readFileSync(path.join(SPRITES_DIR, file), 'utf8'));
    sprites[path.basename(file, '.json')] = { palette, pixels };
  }
  return sprites;
}

// ── Vite plugin ───────────────────────────────────────────────────────────────

function browserMockAssetsPlugin(): Plugin {
  const assetsDir = path.resolve(__dirname, 'public/assets');
  // Default for production builds; configResolved below rewrites this to
  // track the actual build.outDir, so vite build calls that override outDir
  // (e.g. the build-subpath integration test) still receive the JSON sidecars.
  let distAssetsDir = path.resolve(__dirname, '../dist/webview/assets');

  const cache: DecodedCache = {
    characters: null,
    floors: null,
    walls: null,
    carpets: null,
    furniture: null,
  };

  function clearCache(): void {
    cache.characters = null;
    cache.floors = null;
    cache.walls = null;
    cache.carpets = null;
    cache.furniture = null;
  }

  return {
    name: 'browser-mock-assets',
    configResolved(config) {
      distAssetsDir = path.resolve(config.root, config.build.outDir, 'assets');
    },
    configureServer(server) {
      // Strip trailing slash: '/' → '', '/sub/' → '/sub'
      const base = server.config.base.replace(/\/$/, '');

      // Catalog & index (existing)
      server.middlewares.use(`${base}/assets/furniture-catalog.json`, (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(buildFurnitureCatalog(assetsDir)));
      });
      server.middlewares.use(`${base}/assets/asset-index.json`, (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(buildAssetIndex(assetsDir)));
      });

      // Pre-decoded sprites (new — eliminates browser-side PNG decoding)
      server.middlewares.use(`${base}/assets/decoded/characters.json`, (_req, res) => {
        cache.characters ??= decodeAllCharacters(assetsDir);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(cache.characters));
      });
      server.middlewares.use(`${base}/assets/decoded/floors.json`, (_req, res) => {
        cache.floors ??= decodeAllFloors(assetsDir);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(cache.floors));
      });
      server.middlewares.use(`${base}/assets/decoded/walls.json`, (_req, res) => {
        cache.walls ??= decodeAllWalls(assetsDir);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(cache.walls));
      });
      server.middlewares.use(`${base}/assets/decoded/carpets.json`, (_req, res) => {
        cache.carpets ??= decodeAllCarpets(assetsDir);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(cache.carpets));
      });
      server.middlewares.use(`${base}/assets/decoded/furniture.json`, (_req, res) => {
        cache.furniture ??= decodeAllFurniture(assetsDir, buildFurnitureCatalog(assetsDir));
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(cache.furniture));
      });

      // Hot-reload on asset file changes (PNGs, manifests, layouts)
      server.watcher.add(assetsDir);
      server.watcher.on('change', (file) => {
        if (file.startsWith(assetsDir)) {
          console.log(`[browser-mock-assets] Asset changed: ${path.relative(assetsDir, file)}`);
          clearCache();
          server.ws.send({ type: 'full-reload' });
        }
      });
    },
    // Build output includes lightweight metadata consumed by browser runtime.
    closeBundle() {
      fs.mkdirSync(distAssetsDir, { recursive: true });

      const catalog = buildFurnitureCatalog(assetsDir);
      fs.writeFileSync(path.join(distAssetsDir, 'furniture-catalog.json'), JSON.stringify(catalog));
      fs.writeFileSync(
        path.join(distAssetsDir, 'asset-index.json'),
        JSON.stringify(buildAssetIndex(assetsDir)),
      );
      fs.writeFileSync(
        path.join(distAssetsDir, OVERLAY_SPRITES_FILE),
        JSON.stringify(readOverlaySprites()),
      );
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), react(), browserMockAssetsPlugin()],
  build: {
    outDir: '../dist/webview',
    emptyOutDir: true,
    manifest: WEBVIEW_MANIFEST_PATH,
    rolldownOptions: {
      input: [
        path.resolve(__dirname, 'index.html'),
        path.resolve(__dirname, CONNECTIONS_HUD_SOURCE),
      ],
    },
  },
  base: './',
});
