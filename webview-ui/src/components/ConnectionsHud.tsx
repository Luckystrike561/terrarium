import { useEffect, useState } from 'react';

import type { Connections } from '../hooks/useConnections.js';
import { useConnections } from '../hooks/useConnections.js';
import { transport } from '../transport/index.js';
import { BottomToolbar } from './BottomToolbar.js';
import { ConnectionsMenu } from './ConnectionsMenu.js';

interface ConnectionsHudProps {
  /** From useConnections in a component mounted before the page's webviewReady is answered, so the first
   *  connectionsLoaded is never missed. */
  connections: Connections;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

/**
 * The bottom plank's Connections button and the menu it opens, drawn over whichever office the page holds: the Pixi
 * client's, or the Godot export's 3D office. Nothing is drawn until the server lists the connections, which it does
 * only for a tokened page while a multiplexer module runs.
 */
export function ConnectionsHud({ connections, isOpen, onOpenChange }: ConnectionsHudProps) {
  const { list } = connections;
  if (list === null) return null;
  return (
    <>
      <BottomToolbar isConnectionsOpen={isOpen} onToggleConnections={() => onOpenChange(!isOpen)} />
      <ConnectionsMenu
        isOpen={isOpen}
        onClose={() => onOpenChange(false)}
        connections={{ ...connections, list }}
      />
    </>
  );
}

/**
 * The connections HUD alone, on a page whose office another client draws: the Godot export's 3D office. Its own
 * socket asks for the office state without the sprites, and only connectionsLoaded and the answers are read from it.
 * It asks each time the socket opens, as the Godot client's feed does: the server sends the list on a handshake and
 * on a change, so a socket that reopened after a drop would otherwise keep the list from before it.
 */
export function ConnectionsHudPage() {
  const connections = useConnections();
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    const greet = () => transport.send({ type: 'webviewReady', includeAssets: false });
    if (transport.state === 'connected') greet();
    return transport.onStateChange((state) => {
      if (state === 'connected') greet();
    });
  }, []);
  return <ConnectionsHud connections={connections} isOpen={isOpen} onOpenChange={setIsOpen} />;
}
