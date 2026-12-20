import * as path from 'path';

import type {
  AgentEvent,
  AgentModule,
  LinkState,
  ModuleHandle,
  ModuleHost,
  RemoteAgentSource,
  SshEndpoint,
} from '../../core/src/provider.js';

/** An agent module that reads its CLI on other machines. */
export type RemoteAgentModule = AgentModule & { readonly remote: RemoteAgentSource };

export interface RemoteAgentFeedOptions {
  readonly module: RemoteAgentModule;
  readonly endpoint: SshEndpoint;
  readonly host: ModuleHost;
  /** Appended to every session's folder name as ` @<label>`, so a character shows which machine it runs on. */
  readonly label?: string;
  /** Floor id of the machine the endpoint reaches, carried by every session's `sessionStart`. */
  readonly machineId: string;
  onState(state: LinkState, message?: string): void;
}

/**
 * Turns what an agent module reads on another machine into AgentEvents attributed to that module, as MultiplexerFeed
 * does for a multiplexer's panes. Each session is announced under `<module id>-<endpoint id>-<module's session id>`,
 * so equal session ids on two machines stay two agents, and its `sessionStart` carries the machine's floor.
 *
 * Losing the link ends every session it reported: nothing says they still exist until the machine answers again,
 * and the module then reports them anew.
 */
export class RemoteAgentFeed {
  /** The folder name of every session announced and not ended, by the id it was announced under. */
  private readonly sessions = new Map<string, string>();
  private link: ModuleHandle | null = null;
  private label: string | undefined;
  private isLinkUp = false;

  constructor(private readonly options: RemoteAgentFeedOptions) {
    this.label = options.label;
  }

  /** Rename every character, now and from then on. */
  relabel(label: string | undefined): void {
    this.label = label;
    for (const [sessionId, folderName] of this.sessions) {
      this.options.host.emit(sessionId, { kind: 'sessionInfo', name: this.nameOf(folderName) });
    }
  }

  start(): void {
    const { module, endpoint, host } = this.options;
    this.link = module.remote.connect(endpoint, {
      emit: (sessionId, event) => {
        if (this.isLinkUp) this.forward(sessionId, event);
      },
      onState: (state, message) => {
        this.isLinkUp = state === 'connected';
        if (!this.isLinkUp) this.endAll();
        this.options.onState(state, message);
      },
      log: (message) => host.log(message),
    });
  }

  /** Disconnect and end every session this feed announced. */
  stop(): void {
    this.link?.stop();
    this.link = null;
    this.isLinkUp = false;
    this.endAll();
  }

  private forward(moduleSessionId: string, event: AgentEvent): void {
    const { module, endpoint, host, machineId } = this.options;
    const sessionId = `${module.id}-${endpoint.id}-${moduleSessionId}`;
    if (event.kind === 'sessionStart') {
      const folderName = event.folderName ?? (event.cwd ? path.basename(event.cwd) : '');
      this.sessions.set(sessionId, folderName);
      host.emit(sessionId, { ...event, folderName: this.nameOf(folderName), machineId });
      return;
    }
    if (event.kind === 'sessionEnd') this.sessions.delete(sessionId);
    host.emit(sessionId, event);
  }

  private nameOf(folderName: string): string | undefined {
    if (!folderName) return undefined;
    return this.label ? `${folderName} @${this.label}` : folderName;
  }

  private endAll(): void {
    for (const sessionId of this.sessions.keys()) {
      this.options.host.emit(sessionId, { kind: 'sessionEnd', reason: 'exit' });
    }
    this.sessions.clear();
  }
}
