import { useCallback, useEffect, useRef, useState } from 'react';

import type { AddConnection, Connection, UpdateConnection } from '../../../core/src/messages.js';
import { transport } from '../transport/index.js';

export type NewConnectionFields = Omit<AddConnection, 'type' | 'requestId'>;
export type ConnectionChanges = Omit<UpdateConnection, 'type' | 'requestId'>;

/** Called with why the server refused a change, or undefined once it saved it. */
type ChangeAnswer = (error: string | undefined) => void;

const LOST_SERVER_ERROR = 'Lost the connection to the server. Check the list before retrying.';

export interface Connections {
  /** Every connection with its live state. Null until the first connectionsLoaded, which the server sends only to
   *  tokened clients with a multiplexer enabled: null hides the Connections menu. */
  list: Connection[] | null;
  /** Resolves with why the connection was not added, or undefined once it was. */
  add: (fields: NewConnectionFields) => Promise<string | undefined>;
  /** Resolves with why nothing changed, or undefined once the change was saved. */
  update: (changes: ConnectionChanges) => Promise<string | undefined>;
  remove: (id: string) => void;
}

/** The connections the office listens to, and the requests that change them, over the page's transport. */
export function useConnections(): Connections {
  const [list, setList] = useState<Connection[] | null>(null);
  const answersRef = useRef(new Map<string, ChangeAnswer>());
  const lastRequestIdRef = useRef(0);

  useEffect(
    () =>
      transport.onMessage((msg) => {
        if (msg.type === 'connectionsLoaded') {
          if (Array.isArray(msg.connections)) setList(msg.connections);
          return;
        }
        if (msg.type !== 'connectionAddResult' && msg.type !== 'connectionUpdateResult') return;
        const answer = answersRef.current.get(msg.requestId);
        if (!answer) return;
        answersRef.current.delete(msg.requestId);
        answer(typeof msg.error === 'string' ? msg.error : undefined);
      }),
    [],
  );

  // The server answers on the socket that carried the request, so a transport drop mid-probe would strand the
  // promise and leave the form on "Checking…" until a reload.
  useEffect(
    () =>
      transport.onStateChange((state) => {
        if (state === 'connected') return;
        for (const answer of answersRef.current.values()) answer(LOST_SERVER_ERROR);
        answersRef.current.clear();
      }),
    [],
  );

  const request = useCallback(
    (send: (requestId: string) => void) =>
      new Promise<string | undefined>((resolve) => {
        const requestId = String(++lastRequestIdRef.current);
        answersRef.current.set(requestId, resolve);
        send(requestId);
      }),
    [],
  );

  return {
    list,
    add: useCallback(
      (fields: NewConnectionFields) =>
        request((requestId) => transport.send({ type: 'addConnection', requestId, ...fields })),
      [request],
    ),
    update: useCallback(
      (changes: ConnectionChanges) =>
        request((requestId) => transport.send({ type: 'updateConnection', requestId, ...changes })),
      [request],
    ),
    remove: useCallback((id: string) => transport.send({ type: 'removeConnection', id }), []),
  };
}
