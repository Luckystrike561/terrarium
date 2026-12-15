import { useState } from 'react';

import type { Connection, ConnectionState } from '../../../core/src/messages.js';
import type { Connections } from '../hooks/useConnections.js';
import { ConnectionForm } from './ConnectionForm.js';
import { Button } from './ui/Button.js';
import { Clipboard } from './ui/Clipboard.js';

const STATE_LABELS: Record<ConnectionState, string> = {
  connecting: 'Connecting',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  error: 'Error',
  disabled: 'Disabled',
};

const STATE_COLOR_CLASS: Record<ConnectionState, string> = {
  connecting: 'text-status-permission border-status-permission',
  connected: 'text-status-success border-status-success',
  reconnecting: 'text-status-waiting border-status-waiting',
  error: 'text-status-error border-status-error',
  disabled: 'text-status-idle border-status-idle',
};

function connectionDetail(connection: Connection): string {
  if (connection.kind === 'local') {
    return connection.session ? `session ${connection.session}` : 'This machine';
  }
  return connection.session
    ? `${connection.target} · session ${connection.session}`
    : (connection.target ?? '');
}

interface ConnectionRowProps {
  connection: Connection;
  connections: Connections;
}

function ConnectionRow({ connection, connections }: ConnectionRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | undefined>();

  if (isEditing) {
    return (
      <div
        data-testid="connection-row"
        data-connection-id={connection.id}
        data-state={connection.state}
        className="py-6 px-10 border-b-2 border-border"
      >
        <ConnectionForm
          connection={connection}
          submitLabel="Save"
          onSubmit={async (fields) => {
            const refusal = await connections.update({ id: connection.id, ...fields });
            if (!refusal) setIsEditing(false);
            return refusal;
          }}
          onCancel={() => setIsEditing(false)}
        />
      </div>
    );
  }

  return (
    <div
      data-testid="connection-row"
      data-connection-id={connection.id}
      data-state={connection.state}
      className="flex flex-col gap-4 py-6 px-10 border-b-2 border-border"
    >
      <div className="flex items-center justify-between gap-8">
        <div className="min-w-0 flex-1">
          <span className="text-sm block overflow-hidden text-ellipsis whitespace-nowrap">
            {connection.label}
          </span>
          <span className="text-2xs text-text-muted block overflow-hidden text-ellipsis whitespace-nowrap">
            {connectionDetail(connection)}
          </span>
        </div>
        <span
          data-testid="connection-state"
          className={`shrink-0 text-2xs py-1 px-6 border-2 rounded-none ${STATE_COLOR_CLASS[connection.state]}`}
        >
          {STATE_LABELS[connection.state]}
        </span>
      </div>
      {connection.message && (
        <p data-testid="connection-message" className="text-2xs text-text-muted break-words">
          {connection.message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-2xs text-status-error">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => setIsEditing(true)}>
          Edit
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () =>
            setError(await connections.update({ id: connection.id, enabled: !connection.enabled }))
          }
        >
          {connection.enabled ? 'Disable' : 'Enable'}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => connections.remove(connection.id)}>
          Remove
        </Button>
      </div>
    </div>
  );
}

interface ConnectionsMenuProps {
  isOpen: boolean;
  onClose: () => void;
  connections: Connections & { list: Connection[] };
}

/** Every connection the office listens to, each editable in place, and a form to add one. */
export function ConnectionsMenu({ isOpen, onClose, connections }: ConnectionsMenuProps) {
  // Remounting the add form empties it once a connection was added.
  const [addFormKey, setAddFormKey] = useState(0);

  return (
    <Clipboard isOpen={isOpen} onClose={onClose} title="Connections">
      {connections.list.map((connection) => (
        <ConnectionRow key={connection.id} connection={connection} connections={connections} />
      ))}
      <div data-testid="connection-add" className="py-6 px-10 border-t-2 border-border">
        <ConnectionForm
          key={addFormKey}
          submitLabel="Add"
          onSubmit={async (fields) => {
            const refusal = await connections.add(fields);
            if (!refusal) setAddFormKey((key) => key + 1);
            return refusal;
          }}
        />
      </div>
      <p className="text-2xs text-text-muted px-10 py-6">
        SSH uses your OpenSSH config and agent. No passwords or keys are stored.
      </p>
    </Clipboard>
  );
}
