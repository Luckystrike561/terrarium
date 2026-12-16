import { useState } from 'react';

import type { ConnectionKind } from '../../../core/src/messages.js';
import type { ConnectionsState } from '../hooks/useConnections.js';
import { ConnectionForm } from './ConnectionForm.js';
import { ConnectionRow } from './ConnectionRow.js';
import { StyleBDialog } from './ui/StyleBDialog.js';

interface ConnectionsMenuProps extends ConnectionsState {
  isOpen: boolean;
  onClose: () => void;
}

/** Every connection, default first, with a form to add one or edit one in place, drawn in the 3D office's direction
 *  B. Both office clients show it: the Pixi client in its HUD, the Godot client in a frame over its canvas. */
export function ConnectionsMenu({
  isOpen,
  onClose,
  connections,
  addConnection,
  editConnection,
  checkConnection,
}: ConnectionsMenuProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  /** The kind of connection the add form is open for, or null while the add buttons show. */
  const [adding, setAdding] = useState<ConnectionKind | null>(null);
  const startAdding = (kind: ConnectionKind) => {
    setEditingId(null);
    setAdding(kind);
  };
  const startEditing = (id: string) => {
    setAdding(null);
    setEditingId(id);
  };
  const close = () => {
    setEditingId(null);
    setAdding(null);
    onClose();
  };
  const listed = [...(connections ?? [])].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

  return (
    <StyleBDialog isOpen={isOpen} onClose={close} title="Connections">
      {connections === null ? (
        <p data-testid="connections-loading" className="style-b-muted m-0">
          Loading connections. The list needs the tokened URL the server printed and herdr enabled.
        </p>
      ) : (
        <ul aria-label="Connections" className="list-none m-0 p-0 flex flex-col gap-10">
          {listed.map((connection) =>
            editingId === connection.id ? (
              <li key={connection.id}>
                <ConnectionForm
                  connection={connection}
                  onSave={(input) => editConnection({ id: connection.id, ...input })}
                  onCheck={checkConnection}
                  onDone={() => setEditingId(null)}
                />
              </li>
            ) : (
              <ConnectionRow
                key={connection.id}
                connection={connection}
                onEdit={() => startEditing(connection.id)}
              />
            ),
          )}
        </ul>
      )}
      {adding !== null ? (
        <ConnectionForm
          key={adding}
          initialKind={adding}
          onSave={addConnection}
          onCheck={checkConnection}
          onDone={() => setAdding(null)}
        />
      ) : (
        connections !== null && (
          <div className="flex flex-wrap gap-8">
            <button
              type="button"
              className="style-b-button style-b-button-primary"
              onClick={() => startAdding('ssh')}
            >
              Add SSH host
            </button>
            <button type="button" className="style-b-button" onClick={() => startAdding('local')}>
              Add local session
            </button>
          </div>
        )
      )}
      <p className="style-b-muted m-0">
        SSH agent and key logins use your OpenSSH config and agent. A password is kept owner-only on
        the server and never shown again. Either way the host key must already be known: run{' '}
        <code>ssh</code> to the host once from a terminal.
      </p>
    </StyleBDialog>
  );
}
