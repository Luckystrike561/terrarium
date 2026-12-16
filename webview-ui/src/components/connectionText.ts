import type {
  Connection,
  ConnectionAuth,
  ConnectionKind,
  ConnectionProvider,
  ConnectionState,
} from '../../../core/src/messages.js';

export const KIND_LABELS: Record<ConnectionKind, string> = {
  ssh: 'SSH host',
  local: 'This machine',
};

export const PROVIDER_LABELS: Record<ConnectionProvider, string> = {
  herdr: 'herdr',
  hermesDesktop: 'Hermes desktop',
  claudeDesktop: 'Claude desktop',
  genericSsh: 'Generic SSH',
};

export const AUTH_LABELS: Record<ConnectionAuth, string> = {
  agent: 'SSH agent or key',
  password: 'Password',
};

export const STATE_LABELS: Record<ConnectionState, string> = {
  connecting: 'Connecting',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  error: 'Error',
  disabled: 'Disabled',
  unwatched: 'Not watched',
};

/** What runs at the far end, where, and how it logs in. A password shows only as set or missing. */
export function connectionDetail(connection: Connection): string {
  if (connection.kind === 'local') {
    return connection.session ? `herdr session ${connection.session}` : 'This machine';
  }
  const login =
    connection.auth === 'password'
      ? connection.hasPassword
        ? 'Password set'
        : 'Password missing'
      : AUTH_LABELS.agent;
  return [
    PROVIDER_LABELS[connection.provider],
    connection.target,
    connection.session && `session ${connection.session}`,
    login,
  ]
    .filter(Boolean)
    .join(' · ');
}
