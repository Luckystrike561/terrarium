import type { RemoteSessionWatcher, SshEndpoint } from '../../core/src/provider.js';
import type { RemoteAgentModule } from '../src/remoteAgentFeed.js';

/** An agent module reading `hermesDesktop` connections, whose links the test drives: one watcher per endpoint id. */
export function fakeRemoteAgent(probeError?: (endpoint: SshEndpoint) => string | undefined): {
  module: RemoteAgentModule;
  links: Map<string, RemoteSessionWatcher>;
  probed: SshEndpoint[];
} {
  const links = new Map<string, RemoteSessionWatcher>();
  const probed: SshEndpoint[] = [];
  return {
    module: {
      kind: 'agent',
      id: 'hermes',
      displayName: 'Fake Hermes',
      protocolVersion: 2,
      formatToolStatus: (toolName) => toolName,
      permissionExemptTools: new Set(),
      subagentToolNames: new Set(),
      readingTools: new Set(),
      remote: {
        connectionProvider: 'hermesDesktop',
        connect: (endpoint, watcher) => {
          links.set(endpoint.id, watcher);
          watcher.onState('connecting');
          return { stop: () => links.delete(endpoint.id) };
        },
        probe: (endpoint) => {
          probed.push(endpoint);
          return Promise.resolve(probeError?.(endpoint));
        },
      },
    },
    links,
    probed,
  };
}
