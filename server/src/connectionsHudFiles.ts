import * as fs from 'fs';
import * as path from 'path';

import { CONNECTIONS_HUD_SOURCE, WEBVIEW_MANIFEST_PATH } from '../../core/src/constants.js';

/** The connections HUD's files in the webview build, as paths relative to it. */
export interface ConnectionsHudFiles {
  readonly script: string;
  /** Every stylesheet the script and the chunks it imports need, which a script entry does not load on its own. */
  readonly stylesheets: readonly string[];
}

/** One chunk of Vite's build manifest, the fields read here. */
interface ManifestChunk {
  readonly file: string;
  readonly css?: readonly string[];
  readonly imports?: readonly string[];
}

/**
 * The connections HUD's files, from the manifest of the webview build at `pixiDir`. Read per call, so a rebuild's new
 * hashes are picked up at once. Undefined, with a warning, when the build has no manifest or no HUD in it.
 */
export async function readConnectionsHudFiles(
  pixiDir: string,
): Promise<ConnectionsHudFiles | undefined> {
  const manifestPath = path.join(pixiDir, WEBVIEW_MANIFEST_PATH);
  let manifest: Record<string, ManifestChunk>;
  try {
    manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8')) as Record<
      string,
      ManifestChunk
    >;
  } catch (err) {
    console.warn(`[Terrarium] No connections HUD: cannot read ${manifestPath}:`, err);
    return undefined;
  }
  const entry = manifest[CONNECTIONS_HUD_SOURCE];
  if (!entry) {
    console.warn(
      `[Terrarium] No connections HUD: ${manifestPath} has no ${CONNECTIONS_HUD_SOURCE}`,
    );
    return undefined;
  }
  const stylesheets = new Set<string>();
  const visited = new Set<string>();
  const pending = [entry];
  for (let chunk = pending.pop(); chunk !== undefined; chunk = pending.pop()) {
    for (const stylesheet of chunk.css ?? []) stylesheets.add(stylesheet);
    for (const key of chunk.imports ?? []) {
      const imported = manifest[key];
      if (imported && !visited.has(key)) {
        visited.add(key);
        pending.push(imported);
      }
    }
  }
  return { script: entry.file, stylesheets: [...stylesheets] };
}
