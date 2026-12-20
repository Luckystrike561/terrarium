// Core package: shared types, interfaces, and protocol definitions
// Everything in this package is types-only (no runtime behavior)

export type { StateAdapter } from './adapter.js';
export {
  BASH_COMMAND_DISPLAY_MAX_LENGTH,
  HOOK_API_PREFIX,
  HOOK_SCRIPTS_DIR,
  SERVER_JSON_DIR,
  SERVER_JSON_NAME,
  TASK_DESCRIPTION_DISPLAY_MAX_LENGTH,
} from './constants.js';
export type { ClientMessage, FurnitureAssetMessage, ServerMessage } from './messages.js';
export type {
  AgentEvent,
  AgentModule,
  HookInstaller,
  LinkState,
  ModuleHandle,
  ModuleHost,
  MultiplexedAgent,
  MultiplexedAgentStatus,
  MultiplexerEndpoint,
  MultiplexerModule,
  MultiplexerWatcher,
  ProviderModule,
  RemoteAgentSource,
  RemoteSessionWatcher,
  RestoredSession,
  RunningAgentModule,
  SshEndpoint,
  TeamMembership,
} from './provider.js';
export type {
  AgentMeta,
  ColorValue,
  Disposable,
  FloorColor,
  FurnitureCatalogEntry,
  HookEvent,
  OfficeLayout,
  PersistedAgent,
  PlacedFurniture,
  SpriteData,
} from './schemas.js';
