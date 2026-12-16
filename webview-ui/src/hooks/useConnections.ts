import { useCallback, useEffect, useRef, useState } from 'react';

import type {
  AddConnection,
  CheckConnection,
  Connection,
  EditConnection,
} from '../../../core/src/messages.js';
import { transport } from '../transport/index.js';

export type AddConnectionInput = Omit<AddConnection, 'type' | 'requestId'>;
export type EditConnectionInput = Omit<EditConnection, 'type' | 'requestId'>;
export type CheckConnectionInput = Omit<CheckConnection, 'type' | 'requestId'>;

export interface ConnectionsState {
  /** Null until the first connectionsLoaded, which the server sends only to tokened clients with a multiplexer
   *  enabled. */
  connections: Connection[] | null;
  /** Resolve with why the server did not save the connection, or undefined once it did. */
  addConnection: (input: AddConnectionInput) => Promise<string | undefined>;
  editConnection: (input: EditConnectionInput) => Promise<string | undefined>;
  /** Resolve with why the server could not reach the connection, or undefined once it did. Nothing is saved. */
  checkConnection: (input: CheckConnectionInput) => Promise<string | undefined>;
}

/** The connection list and the requests in flight, shared by the office's Connections menu and the Connections page. */
export function useConnections(): ConnectionsState {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const pendingRequestsRef = useRef(new Map<string, (error: string | undefined) => void>());
  const lastRequestIdRef = useRef(0);

  useEffect(
    () =>
      transport.onMessage((msg) => {
        if (msg.type === 'connectionsLoaded') {
          setConnections(msg.connections);
          return;
        }
        if (msg.type !== 'connectionSaveResult' && msg.type !== 'connectionCheckResult') return;
        const resolve = pendingRequestsRef.current.get(msg.requestId);
        if (!resolve) return;
        pendingRequestsRef.current.delete(msg.requestId);
        resolve(msg.error);
      }),
    [],
  );

  // The server answers a request on the socket that carried it, so a transport drop mid-check strands the promise
  // and the form stays on "Checking…" until a reload.
  useEffect(
    () =>
      transport.onStateChange((state) => {
        if (state === 'connected') return;
        for (const resolve of pendingRequestsRef.current.values()) {
          resolve('Lost the connection to the server. Check the list before retrying.');
        }
        pendingRequestsRef.current.clear();
      }),
    [],
  );

  const request = useCallback(
    (message: (requestId: string) => AddConnection | EditConnection | CheckConnection) =>
      new Promise<string | undefined>((resolve) => {
        const requestId = String(++lastRequestIdRef.current);
        pendingRequestsRef.current.set(requestId, resolve);
        transport.send(message(requestId));
      }),
    [],
  );

  return {
    connections,
    addConnection: useCallback(
      (input) => request((requestId) => ({ type: 'addConnection', requestId, ...input })),
      [request],
    ),
    editConnection: useCallback(
      (input) => request((requestId) => ({ type: 'editConnection', requestId, ...input })),
      [request],
    ),
    checkConnection: useCallback(
      (input) => request((requestId) => ({ type: 'checkConnection', requestId, ...input })),
      [request],
    ),
  };
}
