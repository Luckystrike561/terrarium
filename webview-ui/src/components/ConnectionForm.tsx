import type { FormEvent, ReactNode } from 'react';
import { useId, useState } from 'react';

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
import { splitSshDestination } from '../../../core/src/sshDestination.js';
import type { AddConnectionInput, CheckConnectionInput } from '../hooks/useConnections.js';
import { connectionInputFrom } from './connectionInput.js';
import { AUTH_LABELS, KIND_LABELS, PROVIDER_LABELS } from './connectionText.js';

const PROVIDERS = Object.keys(PROVIDER_LABELS) as ConnectionProvider[];
const AUTH_METHODS = Object.keys(AUTH_LABELS) as ConnectionAuth[];
const KINDS = Object.keys(KIND_LABELS) as ConnectionKind[];

interface ConnectionFormProps {
  /** The connection being edited. Absent adds a new one. */
  connection?: Connection;
  /** Where a new connection leads until the form says otherwise. */
  initialKind?: ConnectionKind;
  /** Resolve with why the server did not save it, or undefined once it did. */
  onSave: (input: AddConnectionInput) => Promise<string | undefined>;
  /** Resolve with why the server could not reach it, or undefined once it did. Saves nothing. */
  onCheck: (input: CheckConnectionInput) => Promise<string | undefined>;
  /** Called once saved, or cancelled. */
  onDone: () => void;
}

interface Notice {
  readonly isError: boolean;
  readonly text: string;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="style-b-field">
      {label}
      {children}
    </label>
  );
}

interface SegmentedProps<T extends string> {
  legend: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}

/** One choice of a few, as radio buttons drawn side by side. */
function Segmented<T extends string>({
  legend,
  options,
  labels,
  value,
  onChange,
}: SegmentedProps<T>) {
  const name = useId();
  return (
    <fieldset className="style-b-field border-0 p-0 m-0">
      <legend className="p-0 mb-5">{legend}</legend>
      <div className="style-b-segmented">
        {options.map((option) => (
          <label key={option} className="style-b-segment">
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {labels[option]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Add or edit one connection. An SSH host is a short path: label, host, user, port, login and what runs there. The
 * destination is edited as host, user and port, and joined into the one destination the server validates. A stored
 * password is never shown: the field starts empty and, left empty, keeps it. The login can be tested before saving.
 */
export function ConnectionForm({
  connection,
  initialKind = 'ssh',
  onSave,
  onCheck,
  onDone,
}: ConnectionFormProps) {
  const headingId = useId();
  const destination = splitSshDestination(connection?.target ?? '');
  const [kind, setKind] = useState<ConnectionKind>(connection?.kind ?? initialKind);
  const [label, setLabel] = useState(connection?.label ?? '');
  const [host, setHost] = useState(destination.host);
  const [user, setUser] = useState(destination.user);
  const [port, setPort] = useState(destination.port);
  const [auth, setAuth] = useState<ConnectionAuth>(connection?.auth ?? 'agent');
  const [password, setPassword] = useState('');
  const [provider, setProvider] = useState<ConnectionProvider>(connection?.provider ?? 'herdr');
  const [session, setSession] = useState(connection?.session ?? '');
  const [isDefault, setIsDefault] = useState(connection?.isDefault ?? false);
  const [pending, setPending] = useState<'save' | 'check' | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const isSsh = kind === 'ssh';
  const isHerdr = provider === 'herdr';
  const hasStoredPassword = connection?.auth === 'password' && connection.hasPassword;
  const heading = connection
    ? `Edit ${connection.label}`
    : isSsh
      ? 'Add an SSH host'
      : 'Add a herdr session on this machine';

  const chooseKind = (chosen: ConnectionKind) => {
    setKind(chosen);
    if (chosen === 'local') setProvider('herdr');
    setNotice(null);
  };

  const chooseAuth = (chosen: ConnectionAuth) => {
    setAuth(chosen);
    if (chosen === 'agent') setPassword('');
    setNotice(null);
  };

  const readInput = (): AddConnectionInput | undefined => {
    const read = connectionInputFrom(
      { label, kind, provider, host, user, port, auth, password, session, isDefault },
      hasStoredPassword,
    );
    if ('error' in read) {
      setNotice({ isError: true, text: read.error });
      return undefined;
    }
    return read.input;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    const input = readInput();
    if (!input) return;
    setPending('save');
    const saveError = await onSave(input);
    setPending(null);
    if (saveError) {
      setNotice({ isError: true, text: saveError });
      return;
    }
    setPassword('');
    onDone();
  };

  const handleCheck = async () => {
    setNotice(null);
    const input = readInput();
    if (!input) return;
    setPending('check');
    const checkError = await onCheck({ ...input, id: connection?.id });
    setPending(null);
    setNotice(
      checkError
        ? { isError: true, text: checkError }
        : {
            isError: false,
            text: isHerdr
              ? `Logged in to ${host.trim()}, and herdr answered.`
              : `Logged in to ${host.trim()}.`,
          },
    );
  };

  return (
    <form
      aria-labelledby={headingId}
      onSubmit={handleSubmit}
      className="style-b-card"
      data-testid="connection-form"
    >
      <h3 id={headingId} className="style-b-card-title m-0">
        {heading}
      </h3>
      <fieldset
        disabled={pending !== null}
        className="flex flex-col gap-12 border-0 p-0 m-0 min-w-0"
      >
        <Segmented
          legend="Where"
          options={KINDS}
          labels={KIND_LABELS}
          value={kind}
          onChange={chooseKind}
        />
        <Field label="Label">
          <input
            type="text"
            value={label}
            maxLength={CONNECTION_LABEL_MAX_CHARS}
            placeholder={isSsh ? 'Build box' : 'Night shift'}
            autoFocus
            onChange={(e) => setLabel(e.target.value)}
            className="style-b-input"
          />
        </Field>
        {isSsh && (
          <>
            <Field label="Host">
              <input
                type="text"
                value={host}
                placeholder="host, address or SSH config alias"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => setHost(e.target.value)}
                className="style-b-input"
              />
            </Field>
            <div className="grid grid-cols-[1fr_96px] gap-10">
              <Field label="User">
                <input
                  type="text"
                  value={user}
                  placeholder="from SSH config"
                  autoComplete="username"
                  autoCapitalize="off"
                  spellCheck={false}
                  onChange={(e) => setUser(e.target.value)}
                  className="style-b-input"
                />
              </Field>
              <Field label="Port">
                <input
                  type="text"
                  inputMode="numeric"
                  value={port}
                  placeholder="22"
                  onChange={(e) => setPort(e.target.value)}
                  className="style-b-input"
                />
              </Field>
            </div>
            <Segmented
              legend="Login"
              options={AUTH_METHODS}
              labels={AUTH_LABELS}
              value={auth}
              onChange={chooseAuth}
            />
            {auth === 'password' && (
              <Field label="SSH password">
                <input
                  type="password"
                  value={password}
                  maxLength={CONNECTION_PASSWORD_MAX_CHARS}
                  autoComplete="new-password"
                  placeholder={hasStoredPassword ? 'Set. Leave empty to keep it' : ''}
                  onChange={(e) => setPassword(e.target.value)}
                  className="style-b-input"
                />
              </Field>
            )}
            <Field label="Runs">
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as ConnectionProvider)}
                className="style-b-input"
              >
                {PROVIDERS.map((value) => (
                  <option key={value} value={value}>
                    {PROVIDER_LABELS[value]}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        {isHerdr && (
          <Field label="herdr session">
            <input
              type="text"
              value={session}
              placeholder="default session"
              onChange={(e) => setSession(e.target.value)}
              className="style-b-input"
            />
          </Field>
        )}
        <label className="flex items-center gap-8 text-[14px]">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="style-b-checkbox"
          />
          Default connection
        </label>
      </fieldset>
      {notice &&
        (notice.isError ? (
          <p
            role="alert"
            data-testid="connection-form-error"
            className="style-b-notice style-b-notice-error"
          >
            {notice.text}
          </p>
        ) : (
          <p
            role="status"
            data-testid="connection-form-checked"
            className="style-b-notice style-b-notice-success"
          >
            {notice.text}
          </p>
        ))}
      <div className="flex flex-wrap items-center gap-8">
        <button
          type="submit"
          className="style-b-button style-b-button-primary"
          disabled={pending !== null}
        >
          {pending === 'save' ? 'Checking…' : connection ? 'Save' : 'Add'}
        </button>
        {isSsh && (
          <button
            type="button"
            className="style-b-button"
            onClick={handleCheck}
            disabled={pending !== null}
          >
            {pending === 'check' ? 'Testing…' : 'Test login'}
          </button>
        )}
        <button
          type="button"
          className="style-b-button style-b-button-quiet"
          onClick={onDone}
          disabled={pending !== null}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
