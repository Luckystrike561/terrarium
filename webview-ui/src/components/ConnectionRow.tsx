import type { Connection } from '../../../core/src/messages.js';
import { transport } from '../transport/index.js';
import { connectionDetail, STATE_LABELS } from './connectionText.js';

interface ConnectionRowProps {
  connection: Connection;
  onEdit: () => void;
}

export function ConnectionRow({ connection, onEdit }: ConnectionRowProps) {
  return (
    <li
      data-testid="connection-row"
      data-connection-id={connection.id}
      data-state={connection.state}
      className="style-b-card"
    >
      <div className="flex items-start justify-between gap-12">
        <div className="min-w-0 flex-1">
          <span className="flex items-center gap-8 min-w-0">
            <span className="style-b-card-title overflow-hidden text-ellipsis whitespace-nowrap">
              {connection.label}
            </span>
            {connection.isDefault && (
              <span data-testid="connection-default" className="style-b-badge">
                Default
              </span>
            )}
          </span>
          <span
            data-testid="connection-detail"
            className="style-b-muted block overflow-hidden text-ellipsis whitespace-nowrap"
          >
            {connectionDetail(connection)}
          </span>
        </div>
        <span data-testid="connection-state" data-state={connection.state} className="style-b-chip">
          {STATE_LABELS[connection.state]}
        </span>
      </div>
      {connection.message && (
        <p data-testid="connection-message" className="style-b-notice style-b-notice-error">
          {connection.message}
        </p>
      )}
      <div className="flex items-center gap-4 -ml-8">
        <button type="button" className="style-b-button style-b-button-quiet" onClick={onEdit}>
          Edit
        </button>
        <button
          type="button"
          className="style-b-button style-b-button-quiet"
          onClick={() =>
            transport.send({
              type: 'updateConnection',
              id: connection.id,
              enabled: !connection.enabled,
            })
          }
        >
          {connection.enabled ? 'Disable' : 'Enable'}
        </button>
        <button
          type="button"
          className="style-b-button style-b-button-quiet"
          onClick={() => transport.send({ type: 'removeConnection', id: connection.id })}
        >
          Remove
        </button>
      </div>
    </li>
  );
}
