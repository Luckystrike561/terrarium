import { SSH_PORT_MAX, SSH_PORT_MIN } from './constants.js';

/** The parts of an SSH destination the Connections menu edits. An empty string is an unset part. */
export interface SshDestinationParts {
  readonly host: string;
  readonly user: string;
  readonly port: string;
}

const URI_PREFIX = 'ssh://';
/** A host name, an SSH config alias or an address: what the server's destination syntax takes as the host. */
const HOST = /^(?:[A-Za-z0-9][A-Za-z0-9._-]*|[0-9A-Fa-f]*:[0-9A-Fa-f:.]*)$/;
/** ssh splits a destination on its last `@`, so a user may hold one, as bastion gateways expect. */
const USER = /^[A-Za-z0-9_][A-Za-z0-9._@-]*$/;
const DIGITS = /^[0-9]+$/;

/**
 * The parts of a destination the server accepted: `[user@]host`, or `ssh://[user@]host[:port]` with a bracketed IPv6
 * address. The user is everything before the last `@`.
 */
export function splitSshDestination(target: string): SshDestinationParts {
  const isUri = target.startsWith(URI_PREFIX);
  const destination = isUri ? target.slice(URI_PREFIX.length) : target;
  const userEnd = destination.lastIndexOf('@');
  const user = userEnd === -1 ? '' : destination.slice(0, userEnd);
  const hostAndPort = destination.slice(userEnd + 1);
  if (!isUri) return { host: hostAndPort, user, port: '' };
  if (hostAndPort.startsWith('[')) {
    const bracketEnd = hostAndPort.indexOf(']');
    return {
      host: hostAndPort.slice(1, bracketEnd),
      user,
      port: hostAndPort.slice(bracketEnd + 2),
    };
  }
  const portStart = hostAndPort.lastIndexOf(':');
  if (portStart === -1) return { host: hostAndPort, user, port: '' };
  return { host: hostAndPort.slice(0, portStart), user, port: hostAndPort.slice(portStart + 1) };
}

/**
 * The destination `ssh` is given for `parts`, or why there is none. Without a port it is `[user@]host`, which also
 * takes an SSH config alias. A port needs the URI form, whose user cannot hold an `@`.
 */
export function joinSshDestination(
  parts: SshDestinationParts,
): { target: string } | { error: string } {
  const host = parts.host.trim();
  const user = parts.user.trim();
  const port = parts.port.trim();
  if (!host) return { error: 'Enter a host: a name, an address or an SSH config alias' };
  if (!HOST.test(host)) {
    return {
      error: `"${host}" is not a host: use letters, digits, ".", "_" and "-", or an address`,
    };
  }
  if (user && !USER.test(user)) {
    return {
      error: `"${user}" is not a user: use letters, digits, ".", "_", "-" and "@", starting with a letter, digit or "_"`,
    };
  }
  if (!port) return { target: user ? `${user}@${host}` : host };
  const portNumber = Number(port);
  if (!DIGITS.test(port) || portNumber < SSH_PORT_MIN || portNumber > SSH_PORT_MAX) {
    return { error: `Ports are whole numbers from ${SSH_PORT_MIN} to ${SSH_PORT_MAX}` };
  }
  if (user.includes('@')) {
    return { error: 'A user holding "@" cannot take a port here: set the port in ~/.ssh/config' };
  }
  const uriHost = host.includes(':') ? `[${host}]` : host;
  return { target: `${URI_PREFIX}${user ? `${user}@` : ''}${uriHost}:${port}` };
}
