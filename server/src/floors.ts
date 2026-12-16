import * as crypto from 'node:crypto';
import * as os from 'node:os';

import { LOCAL_MACHINE_ID } from '../../core/src/constants.js';
import type { ConnectionKind, ConnectionProvider, Floor } from '../../core/src/messages.js';
import { splitSshDestination } from '../../core/src/sshDestination.js';
import { isWatchedProvider } from './connectionSettings.js';
import { MACHINE_ID_HEX_CHARS, MACHINE_ID_KEY_BYTES } from './constants.js';

/** Floor ids reach every socket while SSH targets are for tokened ones only, and a host like `pi` is guessable
 *  from a plain hash, so the id is keyed. Per process: nothing stores a floor id. */
const MACHINE_ID_KEY = crypto.randomBytes(MACHINE_ID_KEY_BYTES);

/** What a floor needs from a connection: where it leads, whether its agents are watched, and what the user called
 *  it. */
interface FloorSource {
  readonly kind: ConnectionKind;
  readonly provider: ConnectionProvider;
  readonly target?: string;
  readonly label: string;
}

/**
 * The floor id of the machine a connection reaches, opaque so it never names the host. A machine is the host part
 * of the SSH destination, compared case-insensitively: `pi`, `luc@pi` and `ssh://pi:2222` reach one machine.
 * Nothing is resolved, so an SSH config alias and the address it stands for are two machines.
 */
export function machineIdOf(connection: Pick<FloorSource, 'kind' | 'target'>): string {
  if (connection.kind === 'local' || !connection.target) return LOCAL_MACHINE_ID;
  return crypto
    .createHmac('sha256', MACHINE_ID_KEY)
    .update(splitSshDestination(connection.target).host.toLowerCase())
    .digest('hex')
    .slice(0, MACHINE_ID_HEX_CHARS);
}

/**
 * The office's floors, bottom to top: the machine the server runs on, then every other machine in the order its
 * first watched connection was added, named after that connection. A machine keeps its floor as long as one of its
 * watched connections exists, turned on or not. A connection whose provider is not watched brings no agents, so no
 * floor.
 */
export function listFloors(
  connections: readonly FloorSource[],
  localName: string = os.hostname(),
): Floor[] {
  const floors: Floor[] = [{ id: LOCAL_MACHINE_ID, name: localName }];
  for (const connection of connections) {
    if (!isWatchedProvider(connection.provider)) continue;
    const id = machineIdOf(connection);
    if (!floors.some((floor) => floor.id === id)) floors.push({ id, name: connection.label });
  }
  return floors;
}
