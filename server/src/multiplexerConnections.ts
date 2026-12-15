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
import {
  connectionLabelError,
  type ConnectionPatch,
  type ConnectionSettings,
  isSameServer,
  type NewConnection,
  parseNewConnection,
} from './connectionSettings.js';
import { CONNECTION_ID_BYTES } from './constants.js';
import { machineIdOf } from './floors.js';
import { MultiplexerFeed } from './multiplexerFeed.js';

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
}

/**
 * The herdr servers the office listens to (persisted in config.json) and the feeds watching them. Every enabled
 * connection feeds the same runtime, so its agents join the office like any other. Adding one, or pointing one at
 * another herdr server, checks it with a probe first, and nothing is saved unless the multiplexer answered.
 */
export class MultiplexerConnections implements ModuleHandle {
  private settings: ConnectionSettings[];
  private readonly running = new Map<string, RunningConnection>();
  private readonly listeners = new Set<() => void>();

  constructor(private readonly options: MultiplexerConnectionsOptions) {
    this.settings = readConnections();
  }

  start(): void {
    for (const connection of this.settings) {
      if (connection.enabled) this.startConnection(connection);
    }
  }

  stop(): void {
    for (const id of [...this.running.keys()]) this.stopConnection(id);
  }

  /** Every connection with its live state, in the order they were added. */
  list(): Connection[] {
    return this.settings.map((connection) => {
      const status = this.statusOf(connection);
      return {
        id: connection.id,
        label: connection.label,
        kind: connection.kind,
        target: connection.target,
        session: connection.session,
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

  /** Probe, then save and start. Resolves with why the connection was not added, or undefined once it was. */
  async add(connection: NewConnection): Promise<string | undefined> {
    const added: ConnectionSettings = {
      ...connection,
      id: crypto.randomBytes(CONNECTION_ID_BYTES).toString('hex'),
      enabled: true,
    };
    const refusal = (await this.refusalOf(added)) ?? this.duplicateRefusal(added);
    if (refusal) return refusal;
    this.settings = [...this.settings, added];
    writeConnections(this.settings);
    this.startConnection(added);
    this.notify();
    return undefined;
  }

  /**
   * Rename, turn on or off, and, when the patch names a `kind`, point at the herdr server its kind, target and session
   * lead to, which is probed first as add() probes one. Resolves with why nothing changed, or undefined once saved.
   */
  async update(id: string, patch: ConnectionPatch): Promise<string | undefined> {
    const current = this.find(id);
    if (!current) return `No connection ${id}`;
    const label = typeof patch.label === 'string' ? patch.label.trim() : current.label;
    const labelError = connectionLabelError(label);
    if (labelError) return labelError;
    const server = patch.kind === undefined ? current : parseNewConnection({ ...patch, label });
    if ('error' in server) return server.error;
    const updated: ConnectionSettings = {
      id,
      label,
      kind: server.kind,
      target: server.target,
      session: server.session,
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    };
    if (!isSameServer(current, updated)) {
      const refusal = (await this.refusalOf(updated)) ?? this.duplicateRefusal(updated);
      if (refusal) return refusal;
    }
    const latest = this.find(id);
    if (!latest) return `No connection ${id}`;
    this.settings = this.settings.map((connection) =>
      connection.id === id ? updated : connection,
    );
    writeConnections(this.settings);
    if (!updated.enabled || !isSameServer(latest, updated)) this.stopConnection(id);
    if (updated.enabled) this.listenTo(updated);
    this.notify();
    return undefined;
  }

  /** Stop listening and forget the connection. Returns why nothing changed, or undefined. */
  remove(id: string): string | undefined {
    if (!this.find(id)) return `No connection ${id}`;
    this.stopConnection(id);
    this.settings = this.settings.filter((connection) => connection.id !== id);
    writeConnections(this.settings);
    this.notify();
    return undefined;
  }

  private find(id: string): ConnectionSettings | undefined {
    return this.settings.find((connection) => connection.id === id);
  }

  /** Why the office cannot listen to `connection`: another connection reaches its herdr server already, or a
   *  multiplexer did not answer through it. Undefined once every multiplexer answered. Another add or edit may take
   *  the same server while the probe runs, so a caller checks duplicateRefusal again before it saves. */
  private async refusalOf(connection: ConnectionSettings): Promise<string | undefined> {
    const duplicate = this.duplicateRefusal(connection);
    if (duplicate) return duplicate;
    for (const multiplexer of this.options.multiplexers) {
      const error = await multiplexer.probe(endpointOf(connection));
      if (error) return error;
    }
    return undefined;
  }

  /** Why `connection` would be a second way to the same herdr server, or undefined. */
  private duplicateRefusal(connection: ConnectionSettings): string | undefined {
    const duplicate = this.settings.find(
      (existing) => existing.id !== connection.id && isSameServer(existing, connection),
    );
    return duplicate && `Already listening to that herdr server as "${duplicate.label}"`;
  }

  /** Start listening, or name a running connection's characters after its new label. */
  private listenTo(connection: ConnectionSettings): void {
    if (this.running.has(connection.id)) this.relabel(connection);
    else this.startConnection(connection);
  }

  private startConnection(connection: ConnectionSettings): void {
    const statuses = new Map<string, LinkStatus>();
    const feeds = this.options.multiplexers.map((multiplexer) => {
      const host = this.options.hostFor(multiplexer);
      statuses.set(multiplexer.id, { state: 'connecting' });
      return new MultiplexerFeed({
        multiplexer,
        endpoint: endpointOf(connection),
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

function endpointOf(connection: ConnectionSettings): MultiplexerEndpoint {
  return {
    id: connection.id,
    kind: connection.kind,
    target: connection.target,
    session: connection.session,
  };
}

/** Characters name the machine or session they run on, except on this machine's default session. */
function characterLabelOf(connection: ConnectionSettings): string | undefined {
  return connection.kind === 'ssh' || connection.session ? connection.label : undefined;
}
