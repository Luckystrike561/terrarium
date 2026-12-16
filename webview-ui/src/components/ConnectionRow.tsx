import type { Connection } from '../../../core/src/messages.js';
import { transport } from '../transport/index.js';
import { connectionDetail, STATE_COLOR_CLASS, STATE_LABELS } from './connectionText.js';
import { Button } from './ui/Button.js';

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
      className="flex flex-col gap-4 py-6 px-10 border-b-2 border-border"
    >
      <div className="flex items-center justify-between gap-8">
        <div className="min-w-0 flex-1">
          <span className="text-sm block overflow-hidden text-ellipsis whitespace-nowrap">
            {connection.label}
            {connection.isDefault && (
              <span data-testid="connection-default" className="ml-6 text-2xs text-accent-bright">
                Default
              </span>
            )}
          </span>
          <span
            data-testid="connection-detail"
            className="text-2xs text-text-muted block overflow-hidden text-ellipsis whitespace-nowrap"
          >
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
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={onEdit}>
          Edit
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            transport.send({
              type: 'updateConnection',
              id: connection.id,
              enabled: !connection.enabled,
            })
          }
        >
          {connection.enabled ? 'Disable' : 'Enable'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => transport.send({ type: 'removeConnection', id: connection.id })}
        >
          Remove
        </Button>
      </div>
    </li>
  );
}
