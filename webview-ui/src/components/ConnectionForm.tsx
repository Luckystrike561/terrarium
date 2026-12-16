import type { FormEvent, ReactNode } from 'react';
import { useState } from 'react';

import {
  CONNECTION_LABEL_MAX_CHARS,
  CONNECTION_PASSWORD_MAX_CHARS,
} from '../../../core/src/constants.js';
import type {
  Connection,
  ConnectionAuth,
  ConnectionKind,
  ConnectionProvider,
} from '../../../core/src/messages.js';
import { joinSshDestination, splitSshDestination } from '../../../core/src/sshDestination.js';
import type { AddConnectionInput } from '../hooks/useConnections.js';
import { AUTH_LABELS, PROVIDER_LABELS } from './connectionText.js';
import { Button } from './ui/Button.js';

const FIELD_CLASS = 'text-xs py-2 px-4 bg-bg border-2 border-border rounded-none text-text';
const PROVIDERS = Object.keys(PROVIDER_LABELS) as ConnectionProvider[];
const AUTH_METHODS = Object.keys(AUTH_LABELS) as ConnectionAuth[];

interface ConnectionFormProps {
  /** The connection being edited. Absent adds a new one. */
  connection?: Connection;
  /** Resolve with why the server did not save it, or undefined once it did. */
  onSave: (input: AddConnectionInput) => Promise<string | undefined>;
  /** Called once saved, or cancelled. */
  onDone: () => void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2 text-2xs text-text-muted">
      {label}
      {children}
    </label>
  );
}

/**
 * Add or edit one connection. The SSH destination is edited as host, user and port, and joined into the one
 * destination the server validates. A stored password is never shown: the field starts empty and, left empty, keeps it.
 */
export function ConnectionForm({ connection, onSave, onDone }: ConnectionFormProps) {
  const destination = splitSshDestination(connection?.target ?? '');
  const [label, setLabel] = useState(connection?.label ?? '');
  const [provider, setProvider] = useState<ConnectionProvider>(connection?.provider ?? 'herdr');
  const [kind, setKind] = useState<ConnectionKind>(connection?.kind ?? 'ssh');
  const [host, setHost] = useState(destination.host);
  const [user, setUser] = useState(destination.user);
  const [port, setPort] = useState(destination.port);
  const [auth, setAuth] = useState<ConnectionAuth>(connection?.auth ?? 'agent');
  const [password, setPassword] = useState('');
  const [session, setSession] = useState(connection?.session ?? '');
  const [isDefault, setIsDefault] = useState(connection?.isDefault ?? false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSsh = kind === 'ssh';
  const isHerdr = provider === 'herdr';
  const hasStoredPassword = connection?.auth === 'password' && connection.hasPassword;

  const chooseProvider = (chosen: ConnectionProvider) => {
    setProvider(chosen);
    if (chosen !== 'herdr') setKind('ssh');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setError('Give the connection a label');
      return;
    }
    let target: string | undefined;
    if (isSsh) {
      const joined = joinSshDestination({ host, user, port });
      if ('error' in joined) {
        setError(joined.error);
        return;
      }
      target = joined.target;
    }
    const isPasswordLogin = isSsh && auth === 'password';
    if (isPasswordLogin && !password && !hasStoredPassword) {
      setError('Enter the SSH password');
      return;
    }
    setIsPending(true);
    const saveError = await onSave({
      label: trimmedLabel,
      kind,
      provider,
      target,
      session: isHerdr && session.trim() ? session.trim() : undefined,
      auth: isSsh ? auth : undefined,
      password: isPasswordLogin && password ? password : undefined,
      isDefault,
    });
    setIsPending(false);
    if (saveError) {
      setError(saveError);
      return;
    }
    setPassword('');
    onDone();
  };

  return (
    <form
      aria-label={connection ? `Edit ${connection.label}` : 'Add a connection'}
      onSubmit={handleSubmit}
      className="flex flex-col gap-6 py-6 px-10"
    >
      <fieldset disabled={isPending} className="flex flex-col gap-6 border-0 p-0 m-0">
        <Field label="Label">
          <input
            type="text"
            value={label}
            maxLength={CONNECTION_LABEL_MAX_CHARS}
            onChange={(e) => setLabel(e.target.value)}
            className={FIELD_CLASS}
          />
        </Field>
        <Field label="Runs">
          <select
            value={provider}
            onChange={(e) => chooseProvider(e.target.value as ConnectionProvider)}
            className={FIELD_CLASS}
          >
            {PROVIDERS.map((value) => (
              <option key={value} value={value}>
                {PROVIDER_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
        {isHerdr && (
          <Field label="Where">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as ConnectionKind)}
              className={FIELD_CLASS}
            >
              <option value="ssh">Over SSH</option>
              <option value="local">This machine</option>
            </select>
          </Field>
        )}
        {isSsh && (
          <>
            <Field label="Host">
              <input
                type="text"
                value={host}
                placeholder="host, address or SSH config alias"
                onChange={(e) => setHost(e.target.value)}
                className={FIELD_CLASS}
              />
            </Field>
            <div className="flex gap-6">
              <Field label="User">
                <input
                  type="text"
                  value={user}
                  placeholder="from SSH config"
                  autoComplete="username"
                  onChange={(e) => setUser(e.target.value)}
                  className={FIELD_CLASS}
                />
              </Field>
              <Field label="Port">
                <input
                  type="text"
                  inputMode="numeric"
                  value={port}
                  placeholder="22"
                  onChange={(e) => setPort(e.target.value)}
                  className={`${FIELD_CLASS} w-80`}
                />
              </Field>
            </div>
            <Field label="Login">
              <select
                value={auth}
                onChange={(e) => setAuth(e.target.value as ConnectionAuth)}
                className={FIELD_CLASS}
              >
                {AUTH_METHODS.map((value) => (
                  <option key={value} value={value}>
                    {AUTH_LABELS[value]}
                  </option>
                ))}
              </select>
            </Field>
            {auth === 'password' && (
              <Field label="Password">
                <input
                  type="password"
                  value={password}
                  maxLength={CONNECTION_PASSWORD_MAX_CHARS}
                  autoComplete="new-password"
                  placeholder={hasStoredPassword ? 'Set. Leave empty to keep it' : ''}
                  onChange={(e) => setPassword(e.target.value)}
                  className={FIELD_CLASS}
                />
              </Field>
            )}
          </>
        )}
        {isHerdr && (
          <Field label="herdr session">
            <input
              type="text"
              value={session}
              placeholder="default session"
              onChange={(e) => setSession(e.target.value)}
              className={FIELD_CLASS}
            />
          </Field>
        )}
        <label className="flex items-center gap-6 text-xs">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
          />
          Default connection
        </label>
      </fieldset>
      {error && (
        <p role="alert" data-testid="connection-form-error" className="text-2xs text-status-error">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <Button type="submit" variant="default" size="sm" disabled={isPending}>
          {isPending ? 'Checking…' : connection ? 'Save' : 'Add'}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={isPending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
