import * as crypto from 'node:crypto';

import type { Connection, ConnectionState } from '../../core/src/messages.js';
import type {
  ModuleHandle,
  ModuleHost,
  MultiplexerEndpoint,
  MultiplexerLinkState,
  MultiplexerModule,
  RunningAgentModule,
} from '../../core/src/provider.js';
import { readConnections, writeConnections } from './configPersistence.js';
import { readConnectionPasswords, writeConnectionPasswords } from './connectionSecrets.js';
import {
  type ConnectionDraft,
  type ConnectionFields,
  type ConnectionSettings,
  isSameServer,
  isWatchedProvider,
} from './connectionSettings.js';
import { CONNECTION_ID_BYTES } from './constants.js';
import { machineIdOf } from './floors.js';
import { MultiplexerFeed } from './multiplexerFeed.js';
import { checkSshLogin, type SshLogin } from './sshLogin.js';

interface LinkStatus {
  state: MultiplexerLinkState;
  message?: string;
}

/** One enabled connection: a feed per multiplexer module, and how each is doing. */
interface RunningConnection {
  readonly feeds: MultiplexerFeed[];
  readonly statuses: Map<string, LinkStatus>;
}

/** Worst first: a connection reads as its least healthy multiplexer link. */
const STATE_SEVERITY: Record<MultiplexerLinkState, number> = {
  error: 3,
  reconnecting: 2,
  connecting: 1,
  connected: 0,
};

export interface MultiplexerConnectionsOptions {
  readonly multiplexers: readonly MultiplexerModule[];
  readonly hostFor: (module: MultiplexerModule) => ModuleHost;
  /** Running agent modules by id, for panes on this machine to hand their sessions to. */
  readonly agentModules: ReadonlyMap<string, RunningAgentModule>;
  /** Test seam: logs in to a connection no multiplexer watches. Resolves with the SSH error text, or undefined. */
  readonly checkLogin?: (login: SshLogin) => Promise<string | undefined>;
}

/**
 * The connections the office knows (persisted in config.json, their passwords in an owner-only file beside it) and
 * the feeds watching the herdr ones. Every enabled herdr connection feeds the same runtime, so its agents join the
 * office like any other. Saving a connection checks it first, and nothing is saved unless it was reached: a herdr
 * connection answers a probe, any other one logs in over SSH.
 */
export class MultiplexerConnections implements ModuleHandle {
  private settings: ConnectionSettings[];
  private passwords: Map<string, string>;
  private readonly running = new Map<string, RunningConnection>();
  private readonly listeners = new Set<() => void>();

  constructor(private readonly options: MultiplexerConnectionsOptions) {
    this.settings = readConnections();
    const ids = new Set(this.settings.map((connection) => connection.id));
    this.passwords = new Map([...readConnectionPasswords()].filter(([id]) => ids.has(id)));
  }

  start(): void {
    for (const connection of this.settings) {
      if (connection.enabled) this.startConnection(connection);
    }
  }

  stop(): void {
    for (const id of [...this.running.keys()]) this.stopConnection(id);
  }

  /** Every connection with its live state, in the order they were added. Passwords are never listed. */
  list(): Connection[] {
    return this.settings.map((connection) => {
      const status = this.statusOf(connection);
      return {
        id: connection.id,
        label: connection.label,
        kind: connection.kind,
        provider: connection.provider,
        target: connection.target,
        session: connection.session,
        auth: connection.auth,
        hasPassword: this.passwords.has(connection.id),
        isDefault: connection.isDefault,
        enabled: connection.enabled,
        state: status.state,
        message: status.message,
      };
    });
  }

  /** Called after any change to list(). Returns the unsubscribe function. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Check, then save and start. Resolves with why the connection was not added, or undefined once it was. */
  async add(draft: ConnectionDraft): Promise<string | undefined> {
    const duplicateError = this.duplicateError(draft.fields);
    if (duplicateError) return duplicateError;
    const password = this.passwordOf(draft);
    if (draft.fields.auth === 'password' && password === undefined) return 'Enter the SSH password';
    const added: ConnectionSettings = { ...draft.fields, id: newConnectionId(), enabled: true };
    const checkError = await this.check(added, password);
    if (checkError) return checkError;
    const racedError = this.duplicateError(draft.fields);
    if (racedError) return racedError;
    this.save(withDefault([...this.settings, added], added), added.id, password);
    this.startConnection(added);
    this.notify();
    return undefined;
  }

  /**
   * Reach a draft the way saving it would, and save nothing: the form's login test. `id` names the connection being
   * edited, whose stored password stands in when the draft brings none. Resolves with why it was not reached, or
   * undefined.
   */
  async checkDraft(draft: ConnectionDraft, id?: string): Promise<string | undefined> {
    if (id !== undefined && !this.settings.some((connection) => connection.id === id)) {
      return `No connection ${id}`;
    }
    const password = this.passwordOf(draft, id);
    if (draft.fields.auth === 'password' && password === undefined) return 'Enter the SSH password';
    return await this.check(
      { ...draft.fields, id: id ?? newConnectionId(), enabled: true },
      password,
    );
  }

  /**
   * Replace a connection's fields, keeping its stored password unless the draft brings one or stops logging in with
   * one. A new destination or login is checked first, and the connection restarts on it. Resolves with why nothing
   * changed, or undefined.
   */
  async edit(id: string, draft: ConnectionDraft): Promise<string | undefined> {
    const current = this.settings.find((connection) => connection.id === id);
    if (!current) return `No connection ${id}`;
    const duplicateError = this.duplicateError(draft.fields, id);
    if (duplicateError) return duplicateError;
    const password = this.passwordOf(draft, id);
    if (draft.fields.auth === 'password' && password === undefined) return 'Enter the SSH password';
    const edited: ConnectionSettings = { ...draft.fields, id, enabled: current.enabled };
    const isReachChanged =
      !isSameServer(current, edited) ||
      current.auth !== edited.auth ||
      password !== this.passwords.get(id);
    if (isReachChanged) {
      const checkError = await this.check(edited, password);
      if (checkError) return checkError;
      if (!this.settings.some((connection) => connection.id === id)) return `No connection ${id}`;
      const racedError = this.duplicateError(draft.fields, id);
      if (racedError) return racedError;
    }
    const settings = this.settings.map((connection) =>
      connection.id === id ? edited : connection,
    );
    this.save(withDefault(settings, edited), id, password);
    if (isReachChanged) {
      this.stopConnection(id);
      if (edited.enabled) this.startConnection(edited);
    } else {
      this.relabel(edited);
    }
    this.notify();
    return undefined;
  }

  /** Turn on or off. Returns why nothing changed, or undefined. */
  update(id: string, enabled: unknown): string | undefined {
    const current = this.settings.find((connection) => connection.id === id);
    if (!current) return `No connection ${id}`;
    if (typeof enabled !== 'boolean') return 'Say whether to turn the connection on or off';
    if (enabled === current.enabled) return undefined;
    const updated: ConnectionSettings = { ...current, enabled };
    this.settings = this.settings.map((connection) =>
      connection.id === id ? updated : connection,
    );
    writeConnections(this.settings);
    if (enabled) this.startConnection(updated);
    else this.stopConnection(id);
    this.notify();
    return undefined;
  }

  /** Stop listening and forget the connection and its password. Returns why nothing changed, or undefined. */
  remove(id: string): string | undefined {
    if (!this.settings.some((connection) => connection.id === id)) return `No connection ${id}`;
    this.stopConnection(id);
    this.save(
      this.settings.filter((connection) => connection.id !== id),
      id,
      undefined,
    );
    this.notify();
    return undefined;
  }

  private duplicateError(fields: ConnectionFields, exceptId?: string): string | undefined {
    const duplicate = this.settings.find(
      (existing) => existing.id !== exceptId && isSameServer(existing, fields),
    );
    return duplicate && `Already connected to that server as "${duplicate.label}"`;
  }

  /** The password a draft logs in with: the one it brings, else the stored one of the connection it edits. None
   *  unless it logs in with a password. */
  private passwordOf(draft: ConnectionDraft, id?: string): string | undefined {
    if (draft.fields.auth !== 'password') return undefined;
    return draft.password ?? (id === undefined ? undefined : this.passwords.get(id));
  }

  /** Reach the connection as it would run: probe its multiplexers, or log in when none watches it. */
  private async check(
    connection: ConnectionSettings,
    password: string | undefined,
  ): Promise<string | undefined> {
    if (!isWatchedProvider(connection.provider)) {
      const checkLogin = this.options.checkLogin ?? checkSshLogin;
      return await checkLogin({ target: connection.target ?? '', password });
    }
    for (const multiplexer of this.options.multiplexers) {
      const error = await multiplexer.probe(endpointOf(connection, password));
      if (error) return error;
    }
    return undefined;
  }

  /** Persist the list and `id`'s password (undefined forgets it). The password lands first, so a connection is never
   *  saved needing one it does not have. */
  private save(settings: ConnectionSettings[], id: string, password: string | undefined): void {
    if (this.passwords.get(id) !== password) {
      const passwords = new Map(this.passwords);
      if (password === undefined) passwords.delete(id);
      else passwords.set(id, password);
      writeConnectionPasswords(passwords);
      this.passwords = passwords;
    }
    this.settings = settings;
    writeConnections(settings);
  }

  private startConnection(connection: ConnectionSettings): void {
    if (!connection.enabled || !isWatchedProvider(connection.provider)) return;
    const statuses = new Map<string, LinkStatus>();
    const endpoint = endpointOf(connection, this.passwords.get(connection.id));
    const feeds = this.options.multiplexers.map((multiplexer) => {
      const host = this.options.hostFor(multiplexer);
      statuses.set(multiplexer.id, { state: 'connecting' });
      return new MultiplexerFeed({
        multiplexer,
        endpoint,
        host,
        agentModules: this.options.agentModules,
        label: characterLabelOf(connection),
        machineId: machineIdOf(connection),
        onState: (state, message) =>
          this.onLinkState(connection.id, multiplexer, host, { state, message }),
      });
    });
    this.running.set(connection.id, { feeds, statuses });
    for (const feed of feeds) feed.start();
  }

  private stopConnection(id: string): void {
    const running = this.running.get(id);
    if (!running) return;
    this.running.delete(id);
    for (const feed of running.feeds) feed.stop();
  }

  private relabel(connection: ConnectionSettings): void {
    for (const feed of this.running.get(connection.id)?.feeds ?? []) {
      feed.relabel(characterLabelOf(connection));
    }
  }

  private onLinkState(
    id: string,
    multiplexer: MultiplexerModule,
    host: ModuleHost,
    status: LinkStatus,
  ): void {
    const running = this.running.get(id);
    if (!running) return;
    const previous = running.statuses.get(multiplexer.id);
    if (previous?.state === status.state && previous.message === status.message) return;
    running.statuses.set(multiplexer.id, status);
    const label = this.settings.find((connection) => connection.id === id)?.label ?? id;
    host.log(`${label}: ${status.state}${status.message ? ` (${status.message})` : ''}`);
    this.notify();
  }

  private statusOf(connection: ConnectionSettings): { state: ConnectionState; message?: string } {
    if (!connection.enabled) return { state: 'disabled' };
    if (!isWatchedProvider(connection.provider)) return { state: 'unwatched' };
    const statuses = [...(this.running.get(connection.id)?.statuses.values() ?? [])];
    return statuses.reduce<LinkStatus>(
      (worst, status) =>
        STATE_SEVERITY[status.state] > STATE_SEVERITY[worst.state] ? status : worst,
      { state: 'connected' },
    );
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

/** `settings` with `chosen` as the only default when it is one. */
function withDefault(
  settings: ConnectionSettings[],
  chosen: ConnectionSettings,
): ConnectionSettings[] {
  if (!chosen.isDefault) return settings;
  return settings.map((connection) =>
    connection.id === chosen.id || !connection.isDefault
      ? connection
      : { ...connection, isDefault: false },
  );
}

function newConnectionId(): string {
  return crypto.randomBytes(CONNECTION_ID_BYTES).toString('hex');
}

function endpointOf(
  connection: ConnectionSettings,
  password: string | undefined,
): MultiplexerEndpoint {
  return {
    id: connection.id,
    kind: connection.kind,
    target: connection.target,
    password,
    session: connection.session,
  };
}

/** Characters name the machine or session they run on, except on this machine's default session. */
function characterLabelOf(connection: ConnectionSettings): string | undefined {
  return connection.kind === 'ssh' || connection.session ? connection.label : undefined;
}
