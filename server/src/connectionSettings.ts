import {
  CONNECTION_LABEL_MAX_CHARS,
  CONNECTION_PASSWORD_MAX_CHARS,
} from '../../core/src/constants.js';
import type {
  ConnectionAuth,
  ConnectionKind,
  ConnectionProvider,
} from '../../core/src/messages.js';
import {
  DEFAULT_CONNECTION_ID,
  DEFAULT_CONNECTION_LABEL,
  HERDR_SESSION_NAME_MAX_CHARS,
  SSH_TARGET_MAX_CHARS,
} from './constants.js';

/** A connection the office knows, as persisted in config.json. Its password, when it has one, lives apart. */
export interface ConnectionSettings {
  readonly id: string;
  readonly label: string;
  readonly kind: ConnectionKind;
  readonly provider: ConnectionProvider;
  /** SSH destination, `ssh` connections only. */
  readonly target?: string;
  /** herdr session name, `herdr` connections only. Absent means herdr's default session. */
  readonly session?: string;
  /** How an `ssh` connection logs in. Absent on `local` ones. */
  readonly auth?: ConnectionAuth;
  readonly isDefault: boolean;
  readonly enabled: boolean;
}

/** What a client asks to save: everything but the id the server assigns and whether the connection runs. */
export type ConnectionFields = Omit<ConnectionSettings, 'id' | 'enabled'>;

/** A client's add or edit: the fields, and the password it typed, if any. */
export interface ConnectionDraft {
  readonly fields: ConnectionFields;
  readonly password?: string;
}

/** Listened to when config.json names no connections: herdr's default local session. */
export const DEFAULT_CONNECTIONS: readonly ConnectionSettings[] = [
  {
    id: DEFAULT_CONNECTION_ID,
    label: DEFAULT_CONNECTION_LABEL,
    kind: 'local',
    provider: 'herdr',
    isDefault: true,
    enabled: true,
  },
];

const PROVIDERS: readonly ConnectionProvider[] = [
  'herdr',
  'hermesDesktop',
  'claudeDesktop',
  'genericSsh',
];
const AUTH_METHODS: readonly ConnectionAuth[] = ['agent', 'password'];

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const WHITESPACE = /\s/;
/** Connection ids name a forwarded socket file, so nothing that could leave its directory. */
const CONNECTION_ID = /^[A-Za-z0-9_-]+$/;
/** herdr session names become a directory under `~/.config/herdr/sessions/`, so nothing that could leave it. */
const SESSION_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** OpenSSH substitutes the user and host into ssh_config `%r`/`%h` (ProxyCommand, Match exec) unquoted, and filters
 *  shell metacharacters out of them only since 9.6, so a target is held to destination syntax. The user may contain
 *  `@`: ssh splits on the last one, which bastion gateways rely on. A port or a bracketed IPv6 address only parses in
 *  the URI form. */
const SSH_DESTINATION =
  /^(?:[A-Za-z0-9_][A-Za-z0-9._@-]*@)?(?:[A-Za-z0-9][A-Za-z0-9._-]*|[0-9A-Fa-f]*:[0-9A-Fa-f:.]*)$/;
const SSH_URI =
  /^ssh:\/\/(?:[A-Za-z0-9_][A-Za-z0-9._-]*@)?(?:[A-Za-z0-9][A-Za-z0-9._-]*|\[[0-9A-Fa-f:.]+\])(?::[0-9]{1,5})?$/;

/** Whether connections to this provider reach a multiplexer, watched by the multiplexer modules. Agent modules
 *  declare the providers they read themselves (`RemoteAgentSource.connectionProvider`). */
export function isMultiplexerProvider(provider: ConnectionProvider): boolean {
  return provider === 'herdr';
}

export function connectionLabelError(label: string): string | undefined {
  if (!label) return 'Give the connection a label';
  if (label.length > CONNECTION_LABEL_MAX_CHARS) {
    return `Labels are at most ${CONNECTION_LABEL_MAX_CHARS} characters`;
  }
  if (CONTROL_CHARS.test(label)) return 'Labels cannot contain control characters';
  return undefined;
}

/** The target becomes an `ssh` argument: a leading `-` would be read as an option, whitespace would split it, and
 *  anything else outside destination syntax would reach ssh_config's `%h`/`%r`. */
function sshTargetError(target: string): string | undefined {
  if (!target) return 'Enter an SSH target (host, user@host or an SSH config alias)';
  if (target.length > SSH_TARGET_MAX_CHARS) {
    return `SSH targets are at most ${SSH_TARGET_MAX_CHARS} characters`;
  }
  if (target.startsWith('-')) return 'SSH targets cannot start with "-"';
  if (WHITESPACE.test(target) || CONTROL_CHARS.test(target)) {
    return 'SSH targets cannot contain spaces or control characters';
  }
  if (!SSH_DESTINATION.test(target) && !SSH_URI.test(target)) {
    return `"${target}" is not an SSH target: use host, user@host, ssh://user@host:port or an SSH config alias`;
  }
  return undefined;
}

function sessionNameError(session: string): string | undefined {
  if (session.length > HERDR_SESSION_NAME_MAX_CHARS) {
    return `herdr session names are at most ${HERDR_SESSION_NAME_MAX_CHARS} characters`;
  }
  if (!SESSION_NAME.test(session)) {
    return 'herdr session names use letters, digits, ".", "_" and "-", starting with a letter or digit';
  }
  return undefined;
}

/** askpass hands the password to `ssh` as one line, so a line break would cut it short. */
function passwordError(password: string): string | undefined {
  if (password.length > CONNECTION_PASSWORD_MAX_CHARS) {
    return `Passwords are at most ${CONNECTION_PASSWORD_MAX_CHARS} characters`;
  }
  if (CONTROL_CHARS.test(password))
    return 'Passwords cannot contain line breaks or control characters';
  return undefined;
}

function optionalTrimmed(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}

/** Validate the fields of a client's addConnection, editConnection or checkConnection, or of a stored entry. */
export function parseConnectionFields(
  raw: Record<string, unknown>,
): ConnectionFields | { error: string } {
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  const labelError = connectionLabelError(label);
  if (labelError) return { error: labelError };
  const kind = raw.kind;
  if (kind !== 'local' && kind !== 'ssh') return { error: 'Pick SSH or a local herdr session' };
  const provider = raw.provider;
  if (!isOneOf(PROVIDERS, provider)) {
    return { error: 'Pick what runs there: herdr, Hermes desktop, Claude desktop or generic SSH' };
  }
  if (kind === 'local' && provider !== 'herdr') {
    return { error: 'Only herdr runs as a local session: reach the other applications over SSH' };
  }
  const session = optionalTrimmed(raw.session);
  if (session !== undefined && provider !== 'herdr') {
    return { error: 'Only herdr connections take a session name' };
  }
  const sessionError = session === undefined ? undefined : sessionNameError(session);
  if (sessionError) return { error: sessionError };
  const isDefault = raw.isDefault === true;
  if (kind === 'local') return { label, kind, provider, session, isDefault };
  const target = typeof raw.target === 'string' ? raw.target.trim() : '';
  const targetError = sshTargetError(target);
  if (targetError) return { error: targetError };
  const auth = raw.auth ?? 'agent';
  if (!isOneOf(AUTH_METHODS, auth)) {
    return { error: 'Pick how it logs in: the SSH agent and keys, or a password' };
  }
  return { label, kind, provider, target, session, auth, isDefault };
}

/** Validate a client's addConnection, editConnection or checkConnection. A password is taken only by a password
 *  login. */
export function parseConnectionDraft(
  raw: Record<string, unknown>,
): ConnectionDraft | { error: string } {
  const fields = parseConnectionFields(raw);
  if ('error' in fields) return fields;
  if (raw.password === undefined || raw.password === '') return { fields };
  if (typeof raw.password !== 'string') return { error: 'Passwords are text' };
  if (fields.auth !== 'password') return { error: 'Only a password login takes a password' };
  const error = passwordError(raw.password);
  if (error) return { error };
  return { fields, password: raw.password };
}

/**
 * A persisted connection, or undefined when the entry is malformed (hand-edited, or written by another build).
 * Entries written before connections had a provider, a login method or a default were herdr connections logging in
 * through OpenSSH, none of them the default.
 */
export function parseStoredConnection(raw: unknown): ConnectionSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entry = raw as Record<string, unknown>;
  if (typeof entry.id !== 'string' || !CONNECTION_ID.test(entry.id)) return undefined;
  if (typeof entry.enabled !== 'boolean') return undefined;
  const fields = parseConnectionFields({ ...entry, provider: entry.provider ?? 'herdr' });
  if ('error' in fields) return undefined;
  return { ...fields, id: entry.id, enabled: entry.enabled };
}

/** Whether two connections reach the same application on the same machine. */
export function isSameServer(a: ConnectionFields, b: ConnectionFields): boolean {
  return (
    a.kind === b.kind &&
    a.provider === b.provider &&
    a.target === b.target &&
    a.session === b.session
  );
}
