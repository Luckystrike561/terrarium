import * as zlib from 'zlib';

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
const SCRIPT_END = '</script';

/**
 * The export's page with the Connections launcher run at the end of its body, inline so the office's first frame
 * waits on no extra request. The launcher reads the page it opens from its script element. Throws when the page has
 * no body to end, or when the launcher would close its own script element early.
 */
export function withConnectionsLauncher(
  page: string,
  launcherSource: string,
  connectionsPageUrl: string,
): string {
  const bodyEnd = page.lastIndexOf(BODY_END);
  if (bodyEnd === -1) {
    throw new Error(
      `The Godot export's index.html has no ${BODY_END} to add the Connections launcher before. Rebuild it with \`npm run godot:export\`.`,
    );
  }
  if (launcherSource.toLowerCase().includes(SCRIPT_END)) {
    throw new Error(`The Connections launcher cannot be inlined: its source holds "${SCRIPT_END}"`);
  }
  const script = `<script type="module" data-connections-page="${connectionsPageUrl}">${launcherSource}</script>`;
  return `${page.slice(0, bodyEnd)}${script}${page.slice(bodyEnd)}`;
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
