/**
 * Shared constants used across server, extension, and webview.
 * Only constants needed by core interfaces live here.
 * Server-specific timing constants stay in server/src/constants.ts.
 * Webview-specific rendering constants stay in webview-ui/src/constants.ts.
 * Provider-specific constants stay in their provider directory.
 */

// ── Hook API ─────────────────────────────────────────────────

export const HOOK_API_PREFIX = '/api/hooks';
export const SERVER_JSON_DIR = '.terrarium';
export const SERVER_JSON_NAME = 'server.json';
export const HOOK_SCRIPTS_DIR = '.terrarium/hooks';

// ── Display ──────────────────────────────────────────────────

export const BASH_COMMAND_DISPLAY_MAX_LENGTH = 30;
export const TASK_DESCRIPTION_DISPLAY_MAX_LENGTH = 40;

// A connection label's length cap, shared by the server's validation and the webview's inputs.
export const CONNECTION_LABEL_MAX_CHARS = 64;

// The highest TCP port, the most an `ssh://` target may name, shared by the server's validation and the webview's.
export const SSH_PORT_MAX = 65_535;

// The machine the server runs on, as a floor id. The webview builds that floor before any floorsLoaded arrives.
export const LOCAL_MACHINE_ID = 'local';

// The connections HUD's entry in the webview build, which the 3D office's page loads beside the export, and the
// build manifest the server finds that entry's hashed files in.
export const CONNECTIONS_HUD_SOURCE = 'src/connectionsHud.tsx';
export const WEBVIEW_MANIFEST_PATH = '.vite/manifest.json';

// ── Transport ────────────────────────────────────────────────
// Connection-state names for the MessageTransport state machine.

export const TRANSPORT_STATE_CONNECTING = 'connecting';
export const TRANSPORT_STATE_CONNECTED = 'connected';
export const TRANSPORT_STATE_RECONNECTING = 'reconnecting';
export const TRANSPORT_STATE_DISCONNECTED = 'disconnected';
