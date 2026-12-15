import { useState } from 'react';

import { CONNECTION_LABEL_MAX_CHARS } from '../../../core/src/constants.js';
import type { Connection, ConnectionKind } from '../../../core/src/messages.js';
import type { NewConnectionFields } from '../hooks/useConnections.js';
import type { SshAddress } from './sshAddress.js';
import { sshAddressError, sshAddressOf, sshTargetOf } from './sshAddress.js';
import { Button } from './ui/Button.js';

const DEFAULT_KIND: ConnectionKind = 'ssh';
const FIELD_CLASS = 'text-xs py-2 px-4 bg-bg border-2 border-border rounded-none text-text';

interface ConnectionFormProps {
  /** The connection being edited. Absent for a new one. */
  connection?: Connection;
  submitLabel: string;
  /** Resolves with why the server refused the fields, or undefined once it saved them. */
  onSubmit: (fields: NewConnectionFields) => Promise<string | undefined>;
  onCancel?: () => void;
}

function fieldsError(label: string, kind: ConnectionKind, address: SshAddress): string | undefined {
  if (!label) return 'Label is required.';
  return kind === 'ssh' ? sshAddressError(address) : undefined;
}

/** The fields of one connection, checked here as far as they can be before the server checks them in full. */
export function ConnectionForm({
  connection,
  submitLabel,
  onSubmit,
  onCancel,
}: ConnectionFormProps) {
  const [initialAddress] = useState(() => sshAddressOf(connection?.target ?? ''));
  const [kind, setKind] = useState<ConnectionKind>(connection?.kind ?? DEFAULT_KIND);
  const [label, setLabel] = useState(connection?.label ?? '');
  const [host, setHost] = useState(initialAddress.host);
  const [user, setUser] = useState(initialAddress.user);
  const [port, setPort] = useState(initialAddress.port);
  const [session, setSession] = useState(connection?.session ?? '');
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const trimmedLabel = label.trim();
    const sshAddress = { host: host.trim(), user: user.trim(), port: port.trim() };
    const fieldError = fieldsError(trimmedLabel, kind, sshAddress);
    if (fieldError) {
      setError(fieldError);
      return;
    }
    setError(null);
    setIsPending(true);
    const refusal = await onSubmit({
      label: trimmedLabel,
      kind,
      target: kind === 'ssh' ? sshTargetOf(sshAddress) : undefined,
      session: session.trim() || undefined,
    });
    setIsPending(false);
    if (refusal) setError(refusal);
  };

  return (
    <form
      data-testid="connection-form"
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <select
        aria-label="Connection kind"
        value={kind}
        onChange={(e) => setKind(e.target.value as ConnectionKind)}
        disabled={isPending}
        className={FIELD_CLASS}
      >
        <option value="ssh">SSH</option>
        <option value="local">Local session</option>
      </select>
      <input
        type="text"
        aria-label="Connection label"
        placeholder="Label"
        value={label}
        maxLength={CONNECTION_LABEL_MAX_CHARS}
        onChange={(e) => setLabel(e.target.value)}
        disabled={isPending}
        className={FIELD_CLASS}
      />
      {kind === 'ssh' && (
        <>
          <input
            type="text"
            aria-label="SSH host"
            placeholder="Host or SSH config alias"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            disabled={isPending}
            className={FIELD_CLASS}
          />
          <div className="flex gap-6">
            <input
              type="text"
              aria-label="SSH user"
              placeholder="User (optional)"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              disabled={isPending}
              className={`${FIELD_CLASS} min-w-0 flex-1`}
            />
            <input
              type="text"
              inputMode="numeric"
              aria-label="SSH port"
              placeholder="Port (optional)"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              disabled={isPending}
              className={`${FIELD_CLASS} min-w-0 flex-1`}
            />
          </div>
        </>
      )}
      <input
        type="text"
        aria-label="herdr session"
        placeholder="herdr session (optional)"
        value={session}
        onChange={(e) => setSession(e.target.value)}
        disabled={isPending}
        className={FIELD_CLASS}
      />
      {error && (
        <p role="alert" data-testid="connection-form-error" className="text-2xs text-status-error">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <Button type="submit" variant="default" size="sm" disabled={isPending}>
          {isPending ? 'Checking…' : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
