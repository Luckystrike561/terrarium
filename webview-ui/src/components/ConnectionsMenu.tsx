import { useState } from 'react';

import type { ConnectionsState } from '../hooks/useConnections.js';
import { ConnectionForm } from './ConnectionForm.js';
import { ConnectionRow } from './ConnectionRow.js';
import { Button } from './ui/Button.js';
import { Clipboard } from './ui/Clipboard.js';

const NEW_CONNECTION = 'new';

interface ConnectionsMenuProps extends ConnectionsState {
  isOpen: boolean;
  onClose: () => void;
}

/** Every connection, default first, with a form to add one or edit one in place. Both office clients show it: the
 *  Pixi client in its HUD, the Godot client in a frame over its canvas. */
export function ConnectionsMenu({
  isOpen,
  onClose,
  connections,
  addConnection,
  editConnection,
}: ConnectionsMenuProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const close = () => {
    setEditingId(null);
    onClose();
  };
  const listed = [...(connections ?? [])].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

  return (
    <Clipboard isOpen={isOpen} onClose={close} title="Connections">
      {connections === null ? (
        <p data-testid="connections-loading" className="text-xs text-text-muted px-10 py-6">
          Loading connections. The list needs the tokened URL the server printed and herdr enabled.
        </p>
      ) : (
        <ul aria-label="Connections" className="list-none m-0 p-0">
          {listed.map((connection) =>
            editingId === connection.id ? (
              <li key={connection.id} className="border-b-2 border-border">
                <ConnectionForm
                  connection={connection}
                  onSave={(input) => editConnection({ id: connection.id, ...input })}
                  onDone={() => setEditingId(null)}
                />
              </li>
            ) : (
              <ConnectionRow
                key={connection.id}
                connection={connection}
                onEdit={() => setEditingId(connection.id)}
              />
            ),
          )}
        </ul>
      )}
      {editingId === NEW_CONNECTION ? (
        <ConnectionForm onSave={addConnection} onDone={() => setEditingId(null)} />
      ) : (
        connections !== null && (
          <div className="py-6 px-10">
            <Button variant="default" size="sm" onClick={() => setEditingId(NEW_CONNECTION)}>
              Add connection
            </Button>
          </div>
        )
      )}
      <p className="text-2xs text-text-muted px-10 py-6">
        SSH agent and key logins use your OpenSSH config and agent. A password is kept owner-only on
        the server and never shown again.
      </p>
    </Clipboard>
  );
}
