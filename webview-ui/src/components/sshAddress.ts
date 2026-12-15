import { SSH_PORT_MAX } from '../../../core/src/constants.js';

/** Where an SSH connection leads, as the Connections menu's fields hold it. Empty user or port leaves them to
 *  OpenSSH and `~/.ssh/config`. */
export interface SshAddress {
  host: string;
  user: string;
  port: string;
}

const URI_SCHEME = 'ssh://';
const DIGITS = /^[0-9]+$/;

/** The SSH target the server stores for these fields: `user@host`, or the `ssh://` form when a port is named, the
 *  only form that carries one, with an IPv6 host bracketed as that form requires. */
export function sshTargetOf({ host, user, port }: SshAddress): string {
  const login = user ? `${user}@` : '';
  if (!port) return `${login}${host}`;
  const uriHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return `${URI_SCHEME}${login}${uriHost}:${port}`;
}

/** The fields an SSH target fills, the inverse of sshTargetOf. ssh splits a login off at the last `@`, so a user that
 *  holds one (a bastion's `user@inner`) stays whole. */
export function sshAddressOf(target: string): SshAddress {
  const isUri = target.startsWith(URI_SCHEME);
  const rest = isUri ? target.slice(URI_SCHEME.length) : target;
  const loginEnd = rest.lastIndexOf('@');
  const user = loginEnd === -1 ? '' : rest.slice(0, loginEnd);
  const hostAndPort = rest.slice(loginEnd + 1);
  if (!isUri) return { host: hostAndPort, user, port: '' };
  const portStart = hostAndPort.startsWith('[')
    ? hostAndPort.indexOf(']') + 1
    : hostAndPort.lastIndexOf(':');
  const hasPort = portStart > 0 && hostAndPort[portStart] === ':';
  const host = hasPort ? hostAndPort.slice(0, portStart) : hostAndPort;
  return {
    host: host.startsWith('[') ? host.slice(1, -1) : host,
    user,
    port: hasPort ? hostAndPort.slice(portStart + 1) : '',
  };
}

/** Why these fields name no SSH destination, or undefined. The server checks the target they make in full. */
export function sshAddressError({ host, port }: SshAddress): string | undefined {
  if (!host) return 'Enter the SSH host or an SSH config alias.';
  if (port && (!DIGITS.test(port) || Number(port) < 1 || Number(port) > SSH_PORT_MAX)) {
    return `SSH ports run from 1 to ${SSH_PORT_MAX}.`;
  }
  return undefined;
}
