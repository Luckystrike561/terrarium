/** Hermes-specific constants (each module keeps its own, so one CLI's numbers never drift into another's). */

/** Hermes' whole home directory is itself overridable, unlike a fixed `~/.hermes` subdir layout: this env var
 *  wins over the platform default. */
export const HERMES_HOME_ENV_VAR = 'HERMES_HOME';

/** Default home directory name under the user's home, when `$HERMES_HOME` is unset. */
export const HERMES_HOME_DIR_UNIX = '.hermes';
/** Windows default lives under `%LOCALAPPDATA%`, with no leading dot. */
export const HERMES_HOME_DIR_WINDOWS = 'hermes';

/** Hermes' single SQLite session store, relative to its home directory. */
export const HERMES_STATE_DB_FILENAME = 'state.db';

/** `finish_reason` values `hermes_state_sessions.classify_session_status` treats as a turn that ended in error,
 *  the same lifecycle outcome as a clean completion for our purposes: idle, not mid-turn. */
export const HERMES_ERROR_FINISH_REASONS: Record<string, true> = {
  error: true,
  agent_error: true,
  content_filter: true,
};

/** Longest tool label shown before truncation. */
export const HERMES_STATUS_MAX_LENGTH = 60;
/** Longest command or subtask description shown inside a tool label. */
export const HERMES_STATUS_DETAIL_MAX_LENGTH = 50;

/** The command `ssh` runs on a machine whose Hermes is read over SSH. Node takes its program from standard input, so
 *  the program never passes through the remote login shell, whatever shell that is. `--no-warnings` keeps
 *  node:sqlite's experimental warning (Node 22 and 23) out of the error text. */
export const HERMES_REMOTE_COMMAND = 'node --no-warnings --input-type=module';

/** Message rows the remote reader sends in one poll at most. The rest follow on the next polls. */
export const HERMES_REMOTE_MAX_ROWS = 500;

/** Delay before a remote link that failed is set up again: the first, then doubled per failure in a row up to the
 *  last, so a host that stays down is not asked every few seconds. */
export const HERMES_SSH_RETRY_FIRST_MS = 5000;
export const HERMES_SSH_RETRY_MAX_MS = 60_000;

/** The exit status a POSIX shell gives a command it cannot find: no `node` on the remote machine. */
export const SHELL_COMMAND_NOT_FOUND_STATUS = 127;

/** The first Node release with node:sqlite unflagged, named when a remote Node lacks it. */
export const NODE_SQLITE_MIN_VERSION = '22.13';
