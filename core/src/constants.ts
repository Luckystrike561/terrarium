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

// A stored SSH password's length cap, shared the same way.
export const CONNECTION_PASSWORD_MAX_CHARS = 1024;

// TCP's port range, which the Connections menu holds an SSH port to.
export const SSH_PORT_MIN = 1;
export const SSH_PORT_MAX = 65535;

// The Pixi client's build files the Godot client borrows its Connections menu from: the page holding the menu, and
// the launcher the server inlines into the Godot export's page to open it.
export const CONNECTIONS_PAGE_FILE = 'connections.html';
export const GODOT_CONNECTIONS_LAUNCHER_FILE = 'godot-connections-launcher.js';

// The machine the server runs on, as a floor id. The webview builds that floor before any floorsLoaded arrives.
export const LOCAL_MACHINE_ID = 'local';

// ── Transport ────────────────────────────────────────────────
// Connection-state names for the MessageTransport state machine.

export const TRANSPORT_STATE_CONNECTING = 'connecting';
export const TRANSPORT_STATE_CONNECTED = 'connected';
export const TRANSPORT_STATE_RECONNECTING = 'reconnecting';
export const TRANSPORT_STATE_DISCONNECTED = 'disconnected';
