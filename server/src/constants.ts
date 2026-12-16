// ── Context Window Usage ────────────────────────────────────
/** Window size assumed until a transcript proves otherwise. Transcripts never
 *  state the model's context limit, so this is the floor, not the truth. */
export const DEFAULT_MAX_CONTEXT_TOKENS = 200_000;

// ── Display Truncation + Terrarium Server paths ──────────
// Centralized in core/src/constants.ts; re-exported here for back-compat.
export {
  BASH_COMMAND_DISPLAY_MAX_LENGTH,
  HOOK_API_PREFIX,
  HOOK_SCRIPTS_DIR,
  SERVER_JSON_DIR,
  SERVER_JSON_NAME,
  TASK_DESCRIPTION_DISPLAY_MAX_LENGTH,
} from '../../core/src/constants.js';

// ── Multi-Server Discovery ──────────────────────────────────
/** Subdirectory (under SERVER_JSON_DIR) holding one registry entry per live
 *  server, so a hook event can fan out to every running instance instead of
 *  only the single legacy server.json pointer. See server/src/server.ts. */
export const SERVERS_DIR = 'servers';
/** Valid explicit TCP port range. Port 0 remains an internal-only signal for
 *  OS-assigned ephemeral binding and is never accepted from persisted records
 *  or the CLI's --port option. */
export const MIN_PORT = 1;
export const MAX_PORT = 65_535;
/** Format version stamped on every registry entry (both the per-server records
 * and the legacy server.json). Bump on breaking field changes; additive
 * fields don't require a bump -- readers already tolerate unknown/missing
 * fields (see ServerConfig.debugLog precedent). */
export const SERVER_REGISTRY_PROTOCOL_VERSION = 1;

// ── WebSocket close codes (application range 4000-4999) ────
/** The handshake's Origin is not this server's own origin.
 *  WebSocket connects bypass CORS, so this is the only thing standing between
 *  a drive-by web page and the privileged client-message channel. */
export const WS_CLOSE_FORBIDDEN_ORIGIN = 4003;

export const HOOK_EVENT_BUFFER_MS = 5_000;
export const MAX_HOOK_BODY_SIZE = 65_536; // 64KB

// ── Office clients ─────────────────────────────────────────
/** Route the Godot client's web export is served under, whichever client the root route serves. */
export const GODOT_ROUTE_PREFIX = '/godot';
/** Directory under dist/ that `npm run godot:export` writes the export to. */
export const GODOT_EXPORT_DIR = 'godot';
/** The export's page, which starts the engine with the launch arguments it sets. */
export const GODOT_INDEX_FILE = 'index.html';
/** Route the Pixi client is served under, whichever client the root route serves. */
export const PIXI_ROUTE_PREFIX = '/pixi';
/** Route the office manifest and sprite sheets are served under. The Godot client reads them by absolute path. */
export const ASSETS_ROUTE_PREFIX = '/assets';
/** The office clients during the cutover, each on its own route once built. */
export const OFFICE_CLIENTS = ['pixi', 'godot'] as const;
/** The client the root route serves when ROOT_CLIENT_ENV is unset. */
export const DEFAULT_ROOT_CLIENT = 'pixi';
/** Environment variable naming the client the root route serves, one of OFFICE_CLIENTS. */
export const ROOT_CLIENT_ENV = 'TERRARIUM_CLIENT';
/** Scenes the Godot export can be launched into: its 2D office and the 3D one. */
export const GODOT_SCENES = ['office', 'office3d'] as const;
/** The scene the Godot export runs when GODOT_SCENE_ENV is unset, as it runs with no launch argument. */
export const DEFAULT_GODOT_SCENE = 'office';
/** Environment variable naming the scene the Godot export launches into, one of GODOT_SCENES. */
export const GODOT_SCENE_ENV = 'TERRARIUM_GODOT_SCENE';
/** Environment variable pinning the server token, so the printed URL survives a restart. Unset means a random token per start. */
export const SERVER_TOKEN_ENV = 'TERRARIUM_TOKEN';
export const SERVER_TOKEN_MIN_LENGTH = 32;
/** URL-unreserved characters only: the token travels unencoded in the printed `?token=` URL and in a Bearer header. */
export const SERVER_TOKEN_PATTERN = /^[A-Za-z0-9._~-]+$/;

// ── Layout/Config Persistence ──────────────────────────────
export const LAYOUT_FILE_DIR = '.terrarium';
/** The state directory before the rename to Terrarium. Moved to LAYOUT_FILE_DIR on startup. */
export const LEGACY_STATE_DIR = '.pixel-agents';
export const LAYOUT_FILE_NAME = 'layout.json';
export const LAYOUT_REVISION_KEY = 'layoutRevision';
export const CONFIG_FILE_NAME = 'config.json';

// ── Avatar Customization ────────────────────────────────────
/** Inclusive upper bound for a valid agent hue shift, in degrees. Used by
 *  clientMessageHandler to guard saveAgentSeats payloads from a remote or
 *  hand-edited source corrupting the stored values with out-of-range values. */
export const HUE_SHIFT_MAX_DEG = 360;

// ── Multiplexer connections ─────────────────────────────────
/** Id of the connection to this machine's default herdr session, present until the user removes it. */
export const DEFAULT_CONNECTION_ID = 'local';
export const DEFAULT_CONNECTION_LABEL = 'This machine';
/** Random bytes in a generated connection id. Short: the id is part of a forwarded socket's path, which Unix caps
 *  near 104 bytes. */
export const CONNECTION_ID_BYTES = 4;
export const SSH_TARGET_MAX_CHARS = 255;
export const HERDR_SESSION_NAME_MAX_CHARS = 64;
/** A remote floor id is this many hex characters of an HMAC of its host, keyed with this many random bytes. */
export const MACHINE_ID_HEX_CHARS = 16;
export const MACHINE_ID_KEY_BYTES = 32;

/** Connection passwords live here, under LAYOUT_FILE_DIR, apart from config.json so that file holds no secret. */
export const CONNECTION_SECRETS_FILE_NAME = 'connection-secrets.json';
/** Owner read/write only: the file holds SSH passwords. */
export const CONNECTION_SECRETS_FILE_MODE = 0o600;

// ── SSH ──────────────────────────────────────────────────────
/** The OpenSSH client every SSH connection runs, resolved through PATH. */
export const SSH_COMMAND = 'ssh';

/** How long one SSH round trip (the login and one remote command) may take. */
export const SSH_COMMAND_TIMEOUT_MS = 20_000;

/** Options every SSH invocation carries. BatchMode: no TTY to answer a password or host-key prompt, so authentication
 *  is the SSH agent, keys and `~/.ssh/config`.
 *  ControlPath none: a shared master from ssh_config would own the forward and outlive the `ssh` we kill, and it skips
 *  a forward it already holds without binding it again, so the next set-up never sees its socket. ControlMaster no on
 *  its own still joins an existing master. No agent or X11 forwarding: the target comes from a browser, not from the
 *  user's shell. */
export const SSH_BASE_OPTIONS = [
  '-T',
  '-o',
  'BatchMode=yes',
  '-o',
  'ControlMaster=no',
  '-o',
  'ControlPath=none',
  '-o',
  'ForwardAgent=no',
  '-o',
  'ForwardX11=no',
  '-o',
  'ConnectTimeout=10',
  '-o',
  'ServerAliveInterval=15',
  '-o',
  'ServerAliveCountMax=3',
] as const;

/** Options a password login adds before SSH_BASE_OPTIONS. ssh keeps the first value it reads for an option, so these
 *  override BatchMode there and the user's ssh_config. One prompt: a wrong password fails at once instead of asking
 *  again with the same answer. Out of batch mode ssh puts every yes/no question to askpass too, which answers it with
 *  the password, so ssh asks again until the login times out: the host key options never leave it a question to ask,
 *  and UpdateHostKeys=ask would ask the same way after the login. */
export const SSH_PASSWORD_OPTIONS = [
  '-o',
  'BatchMode=no',
  '-o',
  'PreferredAuthentications=password,keyboard-interactive',
  '-o',
  'NumberOfPasswordPrompts=1',
  '-o',
  'UpdateHostKeys=no',
] as const;

/** The known_hosts file under LAYOUT_FILE_DIR that remembers the host key of a host the user's ssh_config says nothing
 *  about. It lives on the data volume, so a key survives a container whose `~/.ssh` does not. */
export const SSH_KNOWN_HOSTS_FILE_NAME = 'known_hosts';
/** OpenSSH's own UserKnownHostsFile default, read after SSH_KNOWN_HOSTS_FILE_NAME so a key the user already verified
 *  still decides. ssh expands the `~` itself. */
export const SSH_DEFAULT_USER_KNOWN_HOSTS_FILES = '~/.ssh/known_hosts ~/.ssh/known_hosts2';

/** The askpass program a password login points SSH_ASKPASS at, under LAYOUT_FILE_DIR. It prints the password from
 *  SSH_PASSWORD_ENV, so the password reaches `ssh` through its environment, never its arguments. */
export const SSH_ASKPASS_FILE_NAME = 'ssh-askpass';
export const SSH_ASKPASS_FILE_MODE = 0o700;
export const SSH_PASSWORD_ENV = 'TERRARIUM_SSH_PASSWORD';
/** OpenSSH before 8.4 ignores SSH_ASKPASS_REQUIRE and runs askpass only when DISPLAY is set. */
export const SSH_ASKPASS_FALLBACK_DISPLAY = ':0';

/** The remote command a login check runs: one that every login shell has and that prints nothing. */
export const SSH_LOGIN_CHECK_COMMAND = 'true';

/** The longest delay setTimeout honours: Node fires anything longer after 1 ms. */
export const MAX_TIMER_DELAY_MS = 2_147_483_647;
