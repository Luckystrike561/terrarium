# Terrarium: Compressed Reference

Terrarium is a pixel art office where AI coding agents become animated characters. A standalone Node server watches agent CLIs (Claude Code hooks and transcripts, the session stores of 21 other CLIs) and terminal multiplexers (herdr, locally or over SSH), and serves the office to a browser.

`CONTEXT.md` is the canonical glossary. Read it for what Agent, Sub-agent, Teammate, Lead or Adopt mean here, and use its vocabulary in code, comments and docs.

## Naming

The product is **Terrarium**, a fork of Pixel Agents v1.4.1 (the README credits the upstream project). The repository is `https://github.com/Luckystrike561/terrarium`.

Code, paths and commands use the Terrarium name too: the npm package and CLI `terrarium`, the state directory `~/.terrarium/`, the hook script path `~/.terrarium/hooks/claude-hook.js`, the `TERRARIUM_*` environment variables, the `[Terrarium]` log prefix, and `TerrariumServer`. Say Pixel Agents only when you mean the upstream project. Installs from before the rename are migrated on startup: `stateDirMigration.ts` moves `~/.pixel-agents/` to `~/.terrarium/` when the new directory does not exist yet, and the Claude hook installer still recognizes `/.pixel-agents/hooks/claude-hook.js` entries and a `settings.json.pixel-agents.backup` as its own. The old environment variable names are not read.

## Where to look

| Topic                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Document                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| User setup: per-provider quick start, Docker mounts, connections, troubleshooting                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | [docs/guide.md](docs/guide.md). The website's per-agent cards come from `AGENT_COVERAGE` in `scripts/build-site.ts`, so keep both in step |
| Agent, multiplexer and quota source modules, routing, one agent one character, adding a module                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | [docs/architecture/providers.md](docs/architecture/providers.md)                                                                          |
| AgentRuntime, store, router, HTTP/WS server, persistence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | [docs/architecture/server-runtime.md](docs/architecture/server-runtime.md)                                                                |
| Claude transcripts, hooks vs heuristics, timers, idle detection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | [docs/architecture/status-tracking.md](docs/architecture/status-tracking.md)                                                              |
| Claude teams, teammates, background agents, sub-agents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | [docs/architecture/claude-teams.md](docs/architecture/claude-teams.md)                                                                    |
| Hooks consent, the hook installer, the Claude status line, the `/ws` privilege gate                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | [docs/architecture/consent.md](docs/architecture/consent.md)                                                                              |
| Context gauge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | [docs/architecture/context-usage.md](docs/architecture/context-usage.md)                                                                  |
| Pixi iso renderer, UI styling, characters, CTO queue, seats, layout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | [docs/architecture/renderer.md](docs/architecture/renderer.md)                                                                            |
| Godot client: project, stretch (aspect expand: the frame takes the window's shape), office loading, characters, live agents, overlays, camera, pinned web export, `/godot/` and `/pixi/` routes, the `TERRARIUM_CLIENT` cutover switch, budget and parity check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | [docs/architecture/godot-client.md](docs/architecture/godot-client.md)                                                                    |
| Godot 3D scene: camera numbers and grid proof, scale calibration and measured heights, furniture generated from the manifest by archetype, the modules (the CTO's office, the break room, the machine room, the landing: placements, seats, poses, laptops, doorways, walkways), the modular office (one floor plan of rooms sharing their walls, the CTO's office at the centre with a door in each wall, one room per machine round it on a grid of cells, another room per five agents joined by a doorway, landings filling the gaps, plaques and plinth bands in a colour stable per machine name, the camera never under zoom 1 and its scroll), room shell, materials, light, baked AO, the rigged character and its clips, the CTO, live agents (where each belongs, walking in and out through the doorways, clip per activity, overlays and their clamping), the Godot tests, occlusion by the depth buffer and its check, the Blender → glTF → Godot pipeline, models fetched beside the export, budget, `TERRARIUM_GODOT_SCENE` | [docs/architecture/godot-3d.md](docs/architecture/godot-3d.md)                                                                            |
| Direction B, the 3D office's art: the whole office (every seat posed, workstation or lounge, the contact proof), the item table, payload, first frame and frame time, LOD rules, and the trial zone: palette, chamfer, contact AO recipe, the seated pose solved against the keyboard, the cast test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | [docs/architecture/style-b.md](docs/architecture/style-b.md)                                                                              |
| Assets, generated art, catalog, office manifest, load order                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | [docs/architecture/assets.md](docs/architecture/assets.md)                                                                                |
| Test tiers, mocks, inventory, drift checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | [docs/architecture/testing.md](docs/architecture/testing.md)                                                                              |
| Consent revision rule (ADR)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | [docs/adr/0001-…](docs/adr/0001-consent-choices-send-immediately-and-revise-as-absolute-state.md)                                         |
| Art direction                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | [docs/art-direction.md](docs/art-direction.md)                                                                                            |
| Claude spawn formats research                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | [docs/research/claude-harness-spawn-formats.md](docs/research/claude-harness-spawn-formats.md)                                            |
| E2E rules and inventory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | [e2e/README.md](e2e/README.md)                                                                                                            |
| The original, unbuilt design                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | [docs/history/original-plan.md](docs/history/original-plan.md)                                                                            |

## Architecture

Strict layering: `core/` depends on nothing. `server/` and `webview-ui/` depend only on `core/`. The server never imports `webview-ui/` and vice versa. `server/` and `webview-ui/` are npm workspaces. `core/` is not a package: both import its sources directly.

```
core/                                Protocol + interface definitions
  asyncapi.yaml                      AsyncAPI 3.0 contract, single source of truth for the wire protocol
  src/
    messages.ts                      AUTO-GENERATED discriminated unions (do not edit)
    schemas.ts                       AgentMeta, SpriteData, FurnitureCatalogEntry, PersistedAgent
    provider.ts                      AgentModule, RunningAgentModule, RemoteAgentSource, MultiplexerModule, QuotaSourceModule, AgentEvent, QuotaReading (the integration boundary)
    transport.ts                     MessageTransport, TransportState
    adapter.ts                       StateAdapter, AssetCache, PersistedAgent, AgentSeat
    paletteUtils.ts                  Palette diversity for character assignment
    normalizeProjectPath.ts
    sshDestination.ts                SSH destination ↔ host, user, port (the Connections form, floors)
    constants.ts
    assets/                          PNG decoders, manifest helpers, buildFurnitureCatalog, CHARACTER_FRAMES, the office manifest and its validation

server/                              Runtime + Fastify HTTP/WS server + CLI
  src/
    cli.ts                           `terrarium` entry (npm bin)
    server.ts                        Top-level composition (TerrariumServer)
    serverConfig.ts                  server.json record shape
    httpServer.ts                    POST /api/hooks/:providerId, GET /api/health, GET /ws, /godot/ (Godot export, when built), /pixi/ (SPA), and at / the client TERRARIUM_CLIENT picks
    godotLaunchPage.ts               The Godot export's page: launched into the scene TERRARIUM_GODOT_SCENE names, the Connections launcher inlined
    clientMessageHandler.ts          Single dispatch point for ClientMessage
    agentRuntime.ts                  Lifecycle core: starts modules, creates/removes agents, restores persisted agents through their module, routes hooks
    agentEventHandler.ts             Applies every module's AgentEvent to CLI-neutral agent state and broadcasts what the office shows
    agentStateStore.ts               EventEmitter-backed single source of truth
    agentActivityResend.ts           Replays an agent's active state to a connecting client
    sessionRouter.ts                 session_id → agent_id, event buffering, pending sessions (generic, also used by the Claude module)
    multiplexerFeed.ts               Diffs one endpoint's snapshots into AgentEvents
    remoteAgentFeed.ts               An agent module's sessions on another machine as AgentEvents: namespaced ids, the machine's floor, ended when the link drops
    multiplexerConnections.ts        Persisted connection list: add (checked), edit, on/off, remove, one default, a feed per enabled watched connection (herdr, or a CLI an agent module reads over SSH)
    connectionSettings.ts            Connection model (provider, login, default), defaults, validation
    connectionSecrets.ts             Connection passwords, owner-only, apart from config.json, never sent to a client
    sshLogin.ts                      Every ssh the server runs: agent or password (askpass) login, host key options from ssh -G, the login check
    floors.ts                        Machine identity of a connection, the office's floor list
    paletteAssigner.ts               Server-side palette assignment
    pathKey.ts                       Canonical path key for Maps and identity
    fileStateAdapter.ts              ~/.terrarium/ persistence
    stateDirMigration.ts             Moves a pre-rename ~/.pixel-agents/ to ~/.terrarium/ on startup
    configPersistence.ts             config.json read/write
    layoutPersistence.ts             Read-only layout.json loader
    assetLoader.ts                   PNG → SpriteData, furniture manifests, loadDefaultLayout
    assetReload.ts                   Builds the in-memory asset cache
    quotaBoard.ts                    Latest reading per quota meter, staleness timers, the quotaUpdate broadcast
    types.ts                         AgentState (CLI-neutral), AgentTeam
    constants.ts                     Server-wide constants (hook body size, event buffer, default context window)
    providers/
      index.ts                       Module registry, loadEnabledModules, providerCapabilitiesMessage
      consentGate.ts                 Consent policy: when to ask, what an answer means
      consentExecutor.ts             Consent execution, serialized across providers
      claude/                        The Claude Code module, the only code that knows Claude specifics
        claude.ts                    The module object: vocabulary, hooks installer, start() → the running module
        claudeRunningModule.ts       RunningAgentModule: discovery, followSession, receiveHook, restore, dismiss. Owns every timer and watcher
        claudeAgentStore.ts          The module's PRIVATE per-agent state (transcript cursor, hookDelivered, hook correlation, teams)
        claudeBridge.ts              Private store → AgentEvents on the ModuleHost
        claudeHookEvents.ts          normalizeHookEvent → ClaudeHookEvent (Claude-local union)
        claudeHookHandler.ts         Hook routing on the private store: adoption, /clear + /resume, teammates
        claudeFileWatcher.ts         fs.watch + 500 ms polling, line buffering, /clear detection, teammate and session scanners
        claudeTranscriptParser.ts    JSONL records → private-store activity
        claudeTimers.ts              Heuristic waiting / permission timers
        claudeVocabulary.ts          formatToolStatus, tool taxonomy, ~/.claude/projects layout, context window per model
        contextUsage.ts              Context gauge
        subagentWatch.ts             Shadow store for unnamed background spawns
        inlineTeammates.ts           Inline-teammate helpers
        dismissalTracker.ts          Unified transcript dismissal state
        transcriptFollower.ts        followSession: a herdr pane's Claude session id → its transcript
        teamProvider.ts, claudeTeamProvider.ts   TeamProvider (Lead + Teammates) over ~/.claude/teams/
        claudeStatusLine.ts          The statusLine slot: chains the user's status line, restores it on uninstall
        claudeStatusLineShell.ts     The shell the chained status line runs in (Claude Code's: Git Bash or PowerShell on Windows)
        claudeQuota.ts               Status-line rate_limits → quota readings (5h, 7d, gateway spend)
        claudeHookInstaller.ts, claudeHookIdentity.ts, consentCopy.ts, constants.ts
        hooks/claude-hook.ts         Hook script (and, with --status-line, the status line), bundled to dist/hooks/claude-hook.js
      sessionStore/                  sessionStoreTracker.ts + jsonl / jsonDocument / sqlite stores, constants.ts
      herdr/                         herdr.ts, herdrBridge.ts, herdrSocket.ts, herdrSsh.ts, constants.ts
      hermes/                        hermes.ts, hermesTranscript.ts (queries and row mappers), and over SSH: hermesSsh.ts (link, probe),
                                     hermesRemoteScript.ts (the reader Node runs there), hermesRemoteStore.ts (its mirror), constants.ts
      <cli>/                         omp, pi, codex, copilot, cursor, opencode, kilo, kimi, droid, devin,
                                     qodercli, qwen, letta, mastracode, agy, grok, kiro, maki, gemini, cline
  __tests__/                         Vitest suites (+ fakeHerdr.ts, fakeHermes.ts, fakeRemoteAgent.ts)
  manual-hook-events.http            Manual hook testing (REST-Client format)

webview-ui/                          React 19 HUD + PixiJS (WebGL) office
  public/assets/                     Bundled sprites, furniture manifests, default layout
  public/fonts/                      FSPixelSansUnicode-Regular.ttf
  src/
    main.tsx, App.tsx                Entry and composition root
    connectionsMain.tsx, ConnectionsPage.tsx   connections.html: the Connections menu alone, framed by the Godot client
    godotConnectionsLauncher.ts      Built alone (vite.launcher.config.ts), inlined by the server into the Godot page: button + Alt+Shift+C
    transport/                       createTransport() → WebSocketTransport
    runtime.ts, browserMock.ts, testHooks.ts
    constants.ts, index.css          Webview magic numbers, CSS variables
    notificationSound.ts, changelogData.ts
    components/                      BottomToolbar, ConnectionsMenu (+ ConnectionForm, ConnectionRow), IntroBubble, ChangelogModal, Tooltip, ui/ …
    hooks/                           useExtensionMessages.ts (dispatch), useConnections.ts, introTourState.ts, useIntroTour.ts
      serverMessages/                One handler per message family (agentLifecycle, toolActivity, teamAndContext, asset, settings) and their shared messageContext.ts
    office/
      iso.ts, projection.ts          Iso projection, fitted view
      backdrop.ts, isoWalls.ts       Skyline, wall boxes and glass partitions
      colorize.ts, floorTiles.ts, floorSlab.ts, wallTiles.ts, toolUtils.ts, types.ts
      sprites/                       spriteData.ts, textureCache.ts, carpetTiles.ts, petSpriteData.ts, *.json
      layout/                        furnitureCatalog.ts, layoutSerializer.ts, tileMap.ts
      engine/
        building.ts                  The floors, bottom to top
        officeState.ts               One floor's world state (layout, seats, characters, pets), delegating every rule below
        ctoOffice.ts                 CtoOffice: the CTO's desk and couch loop and the CTO queue, plus office and door geometry
        seatAssignment.ts, seatPlacement.ts   Desk vs lounge seats, seat picking by area, work-seat claims, teammate clustering
        greeterAgent.ts              The Intro greeter's spawn and despawn
        subagents.ts                 Sub-agent characters and their id maps
        agentMovement.ts             Seat reassignment, back-to-seat and walk-to-tile commands
        agentStatus.ts               Tool, bubble, team, context and task setters
        pets.ts, petEntity.ts        Pet roster and relocation, and the per-pet FSM
        furnitureAutoState.ts        Auto-on electronics and furniture animation frames
        hitTesting.ts                Character hit-testing
        characters.ts, matrixEffect.ts, matrixEffectState.ts, existingAgents.ts, worldAccess.ts, isoSort.ts, gameLoop.ts, simulationSteps.ts, pixiColor.ts, index.ts
        sceneRenderer.ts             OfficeSceneRenderer: Pixi stage and per-frame sequencing of the scene* layers
        sceneFloor.ts, sceneAreas.ts, sceneEntities.ts, sceneBubbles.ts, sceneBuilding.ts, scenePools.ts   Floor and carpet, areas and seat indicator, iso-sorted entities, bubbles and badges, pillars and floor names, sprite pools
        speechBubbles.ts             Which speech bubble and status badge a character shows and where, and the turn-end bubble's timer
      agentLabel.ts, coffeeBeans.ts  What the activity label and a quota jar say (shared with the Godot client's check)
      components/                    OfficeCanvas.tsx, ToolOverlay.tsx, QuotaJars.tsx (coffee-bean quota jars)
  test/                              Vitest (Node runner)

site/                                GitHub Pages website source (index.html template + style.css), built by scripts/build-site.ts

godot/                               Godot 4 client (office, characters, live agents and their overlays), web export served at /godot/, and at / under TERRARIUM_CLIENT=godot
  project.godot, export_presets.cfg  Pixel-art rendering settings, the single-threaded Web preset
  scenes/, scripts/                  launch.tscn + launch.gd (main scene: the 2D office unless `-- --scene=<name>`),
                                     office.tscn + office.gd (load, first frame), office_feed.gd (/ws transport held open, reopened with backoff), office_assets.gd,
                                     server_origin.gd, office_manifest.gd, office_layout.gd, tile_grid.gd, office_map.gd, office_camera.gd,
                                     office_seats.gd, office_cast.gd + office_character.gd + character_animator.gd (characters),
                                     office_live.gd + agent_roster.gd + agent_seating.gd (live agents drawn as characters),
                                     office_overlays.gd + agent_label.gd + quota_jars.gd + quota_meters.gd + paper_tag.gd (badges, bubbles, labels, quota jars),
                                     cast_check_hook.gd + live_check_hook.gd (godot:check's handles on them), and the current client's ports
                                     colorize, wall_sprites, carpet_sprites, iso_sort, iso_projection,
                                     and the 3D scene: office3d.tscn + office3d.gd, office_room_3d.gd, furniture_library_3d.gd, office_light_3d.gd,
                                     office_camera_3d.gd, gltf_model.gd, character_3d.gd, scene_stats_3d.gd, scene_capture_3d.gd,
                                     office_building_3d.gd + office_rooms_3d.gd + machine_plaque_3d.gd + machine_plinth_3d.gd + machine_colour.gd
                                     (the modular office: one floor plan, the CTO's office at its centre and one room per machine round it on a grid of cells, doorways where rooms meet, each machine room named by a plaque and a plinth band in its colour),
                                     office_walkways_3d.gd + agent_seating_3d.gd + office_live_3d.gd + office_overlays_3d.gd + work_icon_3d.gd
                                     (live agents: walkways, where each agent belongs, the CTO and the characters, overlays, work icons),
                                     live_check_hook_3d.gd (godot:office3d's handle on them), and grid_proof3d, scale_check3d,
                                     catalogue3d, occlusion_check3d (.tscn + .gd each: its projection proof, scale check, furniture
                                     catalogue and occlusion check)
  tests/                             run_tests.gd + office3d_placement_test.gd + office3d_modular_test.gd: godot:test's suites, headless on synthetic rosters and machine lists (.gdignore: never exported)
  models/                            furniture.glb (every manifest item, the laptops), cto_office.glb, break_room.glb, machine_room.glb, character.glb, scale.glb, catalogue.glb from Blender, never imported (.gdignore), read at run time, fetched from beside the page in the web export
  style_b/                           Direction B's trial zone, cast sheet and office capture (zone.tscn, cast_sheet.tscn, office_view.tscn, their models), desktop runs only: the web export excludes it
  web-export.sha256                  Committed checksums of the files the export writes, the models included (siblings excluded), which must reproduce byte for byte

e2e/                                 Playwright, Chromium only
  playwright.config.ts, global-setup.ts, run-config.ts, retry-summary-reporter.ts
  fixtures/                          standalone.ts, mock-claude(.cmd), mock-claude-runner.cjs, fake-ssh.cjs (runs remote commands here, stdin and output streamed)
  helpers/                           mock-claude.ts, office.ts, hooks.ts, standalone.ts, lifecycle.ts, team.ts, herdr.ts, hermes.ts, intro.ts, …
  tests/claude/hooks-on/             basic, consent, clear-resume, subagent-and-teammate-spawns, teammate-routing-and-dismissal, cross-cutting-invariants, teams
  tests/claude/hooks-off/            lifecycle, matrix, areas, areas-multiroot, carpet, pets
  tests/standalone/                  hooks, omp, herdr, hermes, connections, ui, client-switch
  demo/                              record.demo.ts (README demo GIF)

scripts/
  generate-messages.ts               AsyncAPI → core/src/messages.ts via Modelina
  validate-asyncapi.mjs              AsyncAPI validation
  run-e2e.mjs                        Playwright wrapper (run-id namespacing, video attach flags)
  generate-e2e-inventory.mjs         Splices the test list into e2e/README.md
  build-allure-report.mjs            Combines e2e + server + webview Allure results
  assemble-vercel-output.mjs         Stages /reports/allure/ for Vercel
  build-site.ts                      site/ → dist/site/, supported-agents table from the provider registry (fails on a module missing from AGENT_COVERAGE)
  npm-package-contract.mjs (+ .test) What the npm tarball must contain
  verify-npm-package.mjs             Packs, installs and smoke-tests the tarball
  publish-npm-package.mjs            Publishes a verified tarball
  record-demo.mjs                    Records docs/media/demo.gif
  iso-art/                           Generators for furniture, characters, floors, the default layout and the office manifest
  iso-art/blender/                   build.py + export.py + office3d/: the 3D scene's models built in Blender in direction B from the office manifest (furniture by archetype, the laptop, the four modules with their doorways built closed and open, walkways, CTO's office and break room, character and its seven clips), AO baked, every seat's hands, soles and thighs proved in every clip it plays, exported as glTF, sources/*.blend
  iso-art/blender/build_style_b.py   + style_b/: direction B's zone and cast (B figure, pinned Quaternius characters) on the office's own modules
  validate-assets.ts                 Validates the office manifest against every sprite sheet
  asset-manager.html, wall-tile-editor.html, jsonl-viewer.html
  godot/                             pin.mjs (pinned Godot + hashes), editor.mjs (the pinned editor, run on a fresh copy of the project), export.mjs (godot:export), test.mjs (godot:test), check.mjs (godot:check), officeReference.ts (its parity reference), castCheck.ts (its character checks), liveCheck.ts (its live state checks), overlayCheck.ts (its overlay checks), liveExpectations.ts, liveState.ts, transportProxy.ts and ompSessions.ts (what the live office must show, what it publishes, its /ws proxy, its omp sessions), everyFurnitureLayout.mjs (its every-furniture layout), stretch.ts (the project's stretch: the frame a page of any shape gets, black bars), wheelBurst.ts (whether a wheel burst zoomed one step, failed or was too slow to measure), zip.mjs, office3d.ts + office3dExpectations.ts + office3dLive.ts + office3dLiveExpectations.ts + office3dRosters.ts + office3dMachines.ts + office3dOcclusion.ts + gridProof.ts (godot:office3d: the 3D scenes' projection proof, module, placement, seat, scale, catalogue and occlusion checks, the live agents run, the machines run, the roster screenshots, budget and screenshots)

eslint-rules/terrarium-rules.mjs  no-inline-colors, pixel-shadow, pixel-font
Dockerfile                           Standalone server image (herdr + omp)
```

## Distribution

- **npm package** (`terrarium`). `terrarium [--port 3100]` runs the Fastify server and serves the SPA on the same port. Nothing from this fork is published to npm, and the `terrarium` name on npm belongs to an unrelated package, so never document `npx terrarium`. Run Terrarium from source (`node dist/cli.js`) or Docker. The `package.json` `files` allowlist is `CHANGELOG.md`, `LICENSE`, `dist/cli.js`, `dist/hooks/claude-hook.js`, `dist/assets/`, `dist/webview/` and `icon.png`. `scripts/npm-package-contract.mjs` pins it.
- **Docker image** (`Dockerfile`): multi-stage, `npm ci` + `npm run package`, a `godot` stage that runs `npm run godot:export` with the pinned, hash-checked editor and template and fails unless the export reproduces `godot/web-export.sha256`, then a runtime stage with only the server workspace's production dependencies plus `dist/` and `dist/godot/`, running as `node` (UID 1000, `HOME=/home/node`) with `--provider herdr,omp --host 0.0.0.0 --port 8790`. The editor and template stay in the `godot` stage. herdr and omp by default, never Claude, because Claude hooks installed from a container would point at container paths. [docs/guide.md](docs/guide.md#docker) is the source of truth for the mounts.
- **Godot export** (`dist/godot/`, `npm run godot:export`) is in the Docker image but not the npm package: the server serves it at `/godot/` only when it was built beside `dist/cli.js`, and at `/` too when `TERRARIUM_CLIENT=godot`, which refuses to start without it. The Pixi client is always at `/pixi/` as well, so rolling back is restarting without the variable. See [godot-client.md](docs/architecture/godot-client.md#cutover).

## Communication flow

Hub and spoke. The server is the single aggregation point for all agent activity.

```
Hook scripts ─POST /api/hooks/:providerId─→ that running module's receiveHook() ─┐
Agent modules (session stores, Claude transcripts + hooks) ─ModuleHost.emit────┤
Multiplexer snapshots ─MultiplexerFeed─ModuleHost.emit─────────────────────────┤
Agent modules over SSH (Hermes) ─RemoteAgentFeed─ModuleHost.emit───────────────┤
                                                                              ↓
                                                        AgentEvent → AgentRuntime → AgentStateStore
                                                                              ↓
                                                        StoreEvents → broadcast → WebSocket /ws → browser

Agent modules / quota source modules ─reportQuota─→ QuotaBoard ─quotaUpdate─→ broadcast
```

## Protocol contract

`core/asyncapi.yaml` is the contract, pinned to **AsyncAPI 3.0.0** because `@asyncapi/modelina@5.10.1` declares `supportedVersions: ['3.0.0']` only (3.1.0 produces `export type Root = any`). Revisit when Modelina supports 3.1.0.

- **35 ServerMessage variants** (server → client): agent lifecycle and activity, sub-agent activity, team and context usage, assets, settings, hooks consent, connections (`connectionsLoaded`, `connectionSaveResult`, `connectionCheckResult`), floors, quotas.
- **12 ClientMessage variants** (client → server): `webviewReady`, `closeAgent`, `saveAgentSeats`, `setLastSeenVersion`, `setHooksInfoShown`, `hooksConsentResponse`, `saveAreaMappings`, and the privileged `addConnection`, `editConnection`, `checkConnection`, `updateConnection`, `removeConnection`. A connection's `password` is write-only: clients only ever see `hasPassword`.

Both unions use `oneOf` with `discriminator: type`, and every concrete message sets `additionalProperties: false`. `core/src/messages.ts` is generated by `npm run asyncapi:generate` (Modelina with custom constraints: `propertyKey` preserves `type`/`status`, `constant` inlines `const` literals). Never edit it by hand. Regenerate and commit it with every contract change.

## Transport

```typescript
export interface MessageTransport {
  send(msg: ClientMessage): void;
  onMessage(handler: (msg: ServerMessage) => void): () => void;
  readonly ready: Promise<void>;
  readonly state: TransportState; // 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  onStateChange(handler: (state: TransportState) => void): () => void;
  dispose(): void;
}
```

`createTransport()` in `webview-ui/src/transport/index.ts` is the one construction point. It forwards the page URL's `?token=` into the socket URL, which makes the socket privileged. `WebSocketTransport` reconnects with exponential backoff (250 ms to 4 s, capped) and queues sends while disconnected.

## Provider modules

Three kinds, any combination per process, chosen with `--provider <ids>` and saved in `config.json` `modules` (default `['claude']`):

- **Agent module** (one per CLI, Claude included) owns that CLI's vocabulary and how to read it: `hooks: HookInstaller` for consent-gated hook installs, and `start(host)` returning a `RunningAgentModule` for its own session discovery (built on `providers/sessionStore/`, or Claude's transcripts and hooks). The running module takes hook payloads (`receiveHook`), the hooks preference (`setHooksEnabled`), persisted sessions after a restart (`restoreSession`) and closed characters (`dismissSession`). A module that reads its CLI on another machine adds `remote: RemoteAgentSource`, watched per connection to its provider: Hermes runs a read-only reader under Node there over SSH (`hermesDesktop` connections), nothing mounted.
- **Multiplexer module** (herdr) reports live panes and its link state per connection, never parses a transcript, and hands each pane to the agent module for its kind when that module runs.
- **Quota source module** (none shipped yet) reads an account quota of a provider that runs no agent CLI here and reports `QuotaReading`s through its `QuotaHost`. An agent module that sees its provider's quota reports it through `ModuleHost.reportQuota` instead: Claude does, from Claude Code's status line `rate_limits`. `QuotaBoard` keeps the latest reading per meter and the office draws each as a coffee-bean jar on the break-room coffee machine. Ollama Cloud is deferred: it has no usage API.

The runtime dispatches on `AgentEvent.kind`, never on CLI-specific tool names. One session is one character, whichever modules see it. Adding a CLI, a multiplexer or a quota source is one directory under `server/src/providers/<id>/` plus one registry entry in `server/src/providers/index.ts`. Details and the step-by-step guide: [providers.md](docs/architecture/providers.md).

## Server runtime

`AgentRuntime` knows no CLI: it starts the modules, hands each its hooks preference and its persisted agents, routes `POST /api/hooks/:providerId` to that module's `receiveHook`, and applies every module's events through `AgentEventHandler`. `AgentStateStore` is the single source of truth: typed mutations, typed events, and a broadcast layer that is the only code allowed to call the transport. `handleClientMessage` (`clientMessageHandler.ts`) is the single dispatch point for client messages. Details: [server-runtime.md](docs/architecture/server-runtime.md).

Claude agents are tracked inside `providers/claude/` in two modes: hooks (instant, preferred) and heuristics over JSONL transcripts (fallback). The per-agent `hookDelivered` flag, in the module's private state, suppresses the heuristic permission (7 s) and text-idle (5 s) timers. Details: [status-tracking.md](docs/architecture/status-tracking.md).

## Persistence

Everything lives under `~/.terrarium/`: `config.json` (consent and hooks preference per provider, enabled modules, connections, area mappings), `connection-secrets.json` (connection passwords, mode 0600), `standalone-state.json` (agents, seats), an optional read-only `layout.json`, `server.json` (`{ port, pid, authToken }` discovery), the staged hook script under `hooks/`, the `ssh-askpass` helper, `known_hosts` (the host keys of SSH hosts whose ssh_config sets no `StrictHostKeyChecking`, accepted on first connection), and forwarded herdr sockets under `herdr/`. Leftover keys from older installs are ignored, never an error. Nothing writes `layout.json`. Details: [server-runtime.md](docs/architecture/server-runtime.md#persistence).

**Token.** The token the CLI prints in the `?token=` URL, writes to `server.json` and checks on hooks and `/ws` is a fresh `crypto.randomUUID()` per start, unless `TERRARIUM_TOKEN` pins it (`resolveServerToken` in `server.ts`): a stable URL that survives a restart or a pod redeploy. A set value shorter than `SERVER_TOKEN_MIN_LENGTH` (32) or outside the URL-unreserved characters refuses the start, and the error never quotes it. The URL line is the only log line that carries the token.

## Office UI

Game state lives in imperative classes, not React state, and is drawn as 2:1 isometric pixel art by a PixiJS retained scene graph (`office/engine/sceneRenderer.ts`). The simulation stays on the top-down tile grid. Only drawing and hit-testing go through `office/iso.ts`. The office fits the viewport exactly (non-integer `fitZoom`, no user zoom). Agents that need the human queue at the CTO's office. Idle agents rest in the lounge. There is no in-app layout editor and no settings panel: the office is authored in `scripts/iso-art/layout.ts`. Details: [renderer.md](docs/architecture/renderer.md) and [assets.md](docs/architecture/assets.md).

**Floors.** The office is a `Building` (`office/engine/building.ts`): one floor per machine, stacked bottom to top, each a whole `OfficeState` with its own seats, lounge, CTO office and CTO queue. The first floor is the machine the server runs on (`LOCAL_MACHINE_ID`, named after its host name). Every other host reached through a connection gets one floor, named after its first connection, and two connections to one host share it (`server/src/floors.ts`, `machineIdOf`). An agent carries its floor as `machineId` (`agentCreated`, `existingAgents.machineIds`, set by a multiplexer feed through `sessionStart.machineId`), is added to that floor's `OfficeState` and never leaves it. The server sends `floorsLoaded` on connect and whenever a connection changes the list. `layout.json` furnishes the first floor and every other uses the bundled default (`layoutLoaded.floorLayout`). Floor N is drawn `elevation` iso px higher on the same projection, clear of the walls below, so floors never overlap and hit-testing shifts by the same height. Selection, hover and camera follow belong to the building.

## Commands

```bash
npm install                # root + all workspaces
npm run build              # asyncapi:generate, assets:validate, check-types, lint, esbuild, vite (alias of compile)
npm run package            # production build
npm run watch              # esbuild watch + tsc --noEmit watch (no Vite)
npm run dev                # build, then watch esbuild + vite and run the server with herdr,omp on :8790
npm run dev -w webview-ui  # Vite dev server with the browser mock
npm test                   # webview + server Vitest + package contract
npm run test:server        # server Vitest only
npm run test:webview       # webview Vitest only
npm run e2e                # Playwright (needs a build)
npm run e2e:inventory      # regenerate the e2e/README.md inventory
npm run lint               # core + server + webview + e2e ESLint
npm run check-types        # tsc across all packages
npm run asyncapi:validate  # validate the contract
npm run asyncapi:generate  # regenerate core/src/messages.ts
npm run assets:generate    # regenerate the art and assets/office-manifest.json
npm run assets:validate    # check every sprite sheet against the office manifest
npm run verify:npm-package # pack, install and smoke-test the tarball
npm run site:build         # build the website from site/ into dist/site/
npm run godot:export       # pinned Godot → dist/godot/ (+ .br/.gz), rewrites godot/web-export.sha256
npm run godot:check        # needs build + godot:export: browser check of /godot/ against its budget and the current client's office
npm run godot:office3d     # needs build + godot:export: the 3D scenes' grid proof, checks (occlusion included), budget and screenshots, written to docs/architecture/img/
npm run godot:test         # the Godot client's GDScript suites, headless with the pinned editor
```

`esbuild.js` bundles the CLI (`dist/cli.js`, Fastify externals) and the hook script (`dist/hooks/claude-hook.js`, CJS with shebang), and copies `webview-ui/public/assets/` to `dist/assets/`. `process.env.TERRARIUM_VERSION` is stamped into all bundles.

## Checks

No workflow runs the full checks. `.github/workflows/` holds `docker.yml` (builds the image for `linux/amd64` and `linux/arm64` and pushes it to `ghcr.io/luckystrike561/terrarium`: `latest` on every push to `master`, `X.Y.Z` on each published release), `pages.yml` (builds the website on every push and pull request, deploys it to GitHub Pages from `master`), `assets.yml` (validates the office manifest against the sprite sheets, fails if regenerating the art changes anything committed, and runs the corrupted-sheet tests on every push and pull request), `unit-tests.yml` (builds, then runs `npm test` on every pull request and every push to `master`), `e2e-tests.yml` (builds, then runs the whole Playwright suite on every pull request and every push to `master`, lists the retried tests on the run's summary page and uploads the report and videos when a test fails) and `godot.yml` (exports the Godot client, fails if `godot/web-export.sha256` changes, runs `godot:test` and `godot:check` and uploads the export, on every push and pull request). Run the checks locally before pushing:

```bash
npm run lint && npm run check-types && npm run asyncapi:validate && npm run assets:validate
npm run asyncapi:generate && npm run assets:generate && npm run e2e:inventory   # must leave no git diff
npm run build && npm test && npm run e2e
```

The husky `pre-commit` hook runs gitleaks and lint-staged (ESLint, Prettier). The `pre-push` hook runs `check-types` and fails if `core/src/messages.ts`, the generated art in `webview-ui/public/assets` (with `office-manifest.json`) or `e2e/README.md` drift from their generators. Test tiers and authoring rules: [testing.md](docs/architecture/testing.md) and [e2e/README.md](e2e/README.md).

## TypeScript constraints

- **No `enum`** (`erasableSyntaxOnly` in the webview): use `as const` objects (`TileType`, `CharacterState`, `Direction`).
- **`import type`** for type-only imports (`verbatimModuleSyntax` in the webview, convention in the server).
- **`noUnusedLocals` / `noUnusedParameters`** everywhere.
- **`.js` extensions** on all relative imports in the server (Node16 module resolution, target ES2022).
- `noFallthroughCasesInSwitch` in the webview.
- **At most 600 lines per file** in `server/src`, `webview-ui/src` and `e2e`: ESLint `max-lines` fails `npm run lint` past that. Split along a responsibility seam, as `office/engine/` does. The only exemptions are the four oversized Claude module files listed in `eslint.config.mjs`, until they are split too.

## Constants

All magic numbers and strings are centralized, never inline:

| Where                                    | What                                       |
| ---------------------------------------- | ------------------------------------------ |
| `server/src/constants.ts`                | Timing and scanning constants, server-wide |
| `server/src/providers/<id>/constants.ts` | One module's own tuning and paths          |
| `core/src/constants.ts`                  | Protocol-level constants                   |
| `webview-ui/src/constants.ts`            | Webview magic numbers and colour strings   |
| `webview-ui/src/index.css` `:root`       | CSS custom properties                      |

The custom ESLint rules `no-inline-colors`, `pixel-shadow` and `pixel-font` are `error` level.

## Errors and logging

Errors are caught and logged, and never crash the server. Malformed JSONL lines are ignored. Missing assets log a warning and fall back to null. There is no telemetry. Log with `console.log` / `warn` / `error` and a prefix: `[Terrarium]` (server), `[AssetLoader]` (asset loading), `[Webview]` (webview).

## Key decisions

- **Layered codebase** (core → server, core → webview-ui), with the AsyncAPI contract as the single source of truth for the wire protocol.
- **AgentStateStore is the single source of truth.** No transport calls outside the broadcast layer.
- **Provider modules are the integration boundary.** No module id appears in the runtime, the UI, `cli.ts` or `clientMessageHandler.ts`.
- **Single-namespace persistence** under `~/.terrarium/`.
- **The server always starts** regardless of the hooks preference. Only hook installation is gated by it.
- **Consent before any first write outside `~/.terrarium/`**, asked once per `(module, subject)` pair in the Intro (Claude has two: `hooks` for the 12 entries, `statusLine` for the quota slot, each with its own grant, disclosure and revision), and a choice is an absolute state command. A subject's preference is persisted only after its own install or uninstall verifiably landed. See [consent.md](docs/architecture/consent.md), ADR 0001 and ADR 0002.
- **Never rewrite a JSON shape we did not author**, and identify our hook by an anchored, case-insensitive path suffix, never a substring. See [consent.md](docs/architecture/consent.md#writing-settingsjson-safely).
- **Privilege is a token, never a network position.** See [consent.md](docs/architecture/consent.md#who-may-answer-the-ws-gate).
- **E2E over webview unit tests** for user-facing behaviour. See [testing.md](docs/architecture/testing.md).

## Condensed lessons

- `fs.watch` is unreliable on Windows: always pair it with polling.
- Carry unterminated lines across reads of append-only files.
- Delay `agentToolDone` 300 ms so React batching cannot hide brief active states.
- `/clear` creates a NEW JSONL file. The old file just stops.
- Heuristic permission bubbles land 7 s after the SUB-TOOL is registered, not after the parent Task: budget 9 to 10 s in tests.
- Context usage is a snapshot of the newest turn against a provider-declared window, never a sum. See [context-usage.md](docs/architecture/context-usage.md).
- The webview's `runInBackground` sub-character gate depends on the parent's `teamName`. See [claude-teams.md](docs/architecture/claude-teams.md#the-webview-gate).
