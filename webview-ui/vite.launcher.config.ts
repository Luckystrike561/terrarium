import * as path from 'path';
import { defineConfig } from 'vite';

import { GODOT_CONNECTIONS_LAUNCHER_FILE } from '../core/src/constants.ts';

/**
 * The Godot client's Connections launcher, built after the office into the same directory. A library build of its own
 * so it comes out as one self-contained module: the server inlines it into the Godot export's page, where an import of
 * a chunk shared with the office would resolve against the wrong directory.
 */
export default defineConfig({
  build: {
    outDir: '../dist/webview',
    emptyOutDir: false,
    copyPublicDir: false,
    minify: true,
    lib: {
      entry: path.resolve(__dirname, 'src/godotConnectionsLauncher.ts'),
      formats: ['es'],
      fileName: () => GODOT_CONNECTIONS_LAUNCHER_FILE,
    },
  },
});
