import { useEffect } from 'react';

import { ConnectionsMenu } from './components/ConnectionsMenu.js';
import { isConnectionsShortcut } from './connectionsShortcut.js';
import { CONNECTIONS_CLOSED_MESSAGE } from './constants.js';
import { useConnections } from './hooks/useConnections.js';
import { transport } from './transport/index.js';

/** Tells the Godot page that framed this one to take the frame down and hand focus back to the office. */
function closeFrame(): void {
  window.parent.postMessage({ type: CONNECTIONS_CLOSED_MESSAGE }, window.location.origin);
}

/** The Connections menu alone, opened by the Godot client over its office. The office's sprites stay unsent. */
export function ConnectionsPage() {
  const connectionsState = useConnections();
  useEffect(() => {
    transport.send({ type: 'webviewReady', includeAssets: false });
    const closeOnShortcut = (event: KeyboardEvent) => {
      if (!isConnectionsShortcut(event)) return;
      event.preventDefault();
      closeFrame();
    };
    window.addEventListener('keydown', closeOnShortcut);
    return () => window.removeEventListener('keydown', closeOnShortcut);
  }, []);
  return <ConnectionsMenu isOpen onClose={closeFrame} {...connectionsState} />;
}
