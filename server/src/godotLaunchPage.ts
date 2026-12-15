import * as zlib from 'zlib';

import type { ConnectionsHudFiles } from './connectionsHudFiles.js';
import type { GODOT_SCENES } from './constants.js';

/** A scene the Godot export can be launched into. */
export type GodotScene = (typeof GODOT_SCENES)[number];

/** A content encoding the launch page is sent in. */
export type PageEncoding = 'br' | 'gzip' | 'identity';

/**
 * The export's page starts the engine with the `args` of its GODOT_CONFIG,
 * which `npm run godot:export` leaves empty. Godot's release web build refuses
 * a scene path among them, so the scene is named after `--`, in the user
 * arguments the export's launch scene reads.
 */
const EMPTY_LAUNCH_ARGUMENTS = '"args":[]';

/** The export's page, launching its engine into `scene`. Throws when the page has no empty argument list to fill. */
export function withLaunchScene(page: string, scene: GodotScene): string {
  if (!page.includes(EMPTY_LAUNCH_ARGUMENTS)) {
    throw new Error(
      `The Godot export's index.html sets no ${EMPTY_LAUNCH_ARGUMENTS} to launch the ${scene} scene with. Rebuild it with \`npm run godot:export\`.`,
    );
  }
  const launchArguments = JSON.stringify(['--', `--scene=${scene}`]);
  return page.replace(EMPTY_LAUNCH_ARGUMENTS, `"args":${launchArguments}`);
}

const BODY_END = '</body>';

/**
 * The export's page, loading the connections HUD from the Pixi client's build
 * at `pixiRoute`: its stylesheets and its module script, after everything the
 * export's own page holds, so the HUD draws over the engine's canvas.
 */
export function withConnectionsHud(
  page: string,
  hud: ConnectionsHudFiles,
  pixiRoute: string,
): string {
  const tags =
    hud.stylesheets
      .map((stylesheet) => `<link rel="stylesheet" href="${pixiRoute}/${stylesheet}">`)
      .join('') + `<script type="module" src="${pixiRoute}/${hud.script}"></script>`;
  const bodyEnd = page.lastIndexOf(BODY_END);
  return bodyEnd === -1 ? page + tags : page.slice(0, bodyEnd) + tags + page.slice(bodyEnd);
}

/**
 * The encoding to send a page in, Brotli first, then gzip, as the export's
 * precompressed files are picked. An encoding with `q=0` is refused.
 */
export function pickPageEncoding(acceptEncoding: string | undefined): PageEncoding {
  const accepted = new Set<string>();
  for (const entry of (acceptEncoding ?? '').split(',')) {
    const [name, ...params] = entry.trim().toLowerCase().split(';');
    const refused = params.some((param) => /^q=0(\.0*)?$/.test(param.trim()));
    if (name && !refused) accepted.add(name);
  }
  if (accepted.has('br')) return 'br';
  if (accepted.has('gzip')) return 'gzip';
  return 'identity';
}

export function encodePage(page: string, encoding: PageEncoding): Buffer {
  const body = Buffer.from(page);
  if (encoding === 'br') return zlib.brotliCompressSync(body);
  if (encoding === 'gzip') return zlib.gzipSync(body);
  return body;
}
