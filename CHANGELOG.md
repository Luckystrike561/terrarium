# Changelog

Terrarium forked from Pixel Agents at v1.4.1. **Unreleased** is Terrarium's own work. Every entry from v1.4.1 down is upstream Pixel Agents history, kept as it was published, with its links to the upstream repository.

## Unreleased

### Added

- **A connected 3D office: one floor plan, four doors on the CTO's office** ([#110](https://github.com/Luckystrike561/terrarium/issues/110)). The 3D office's rooms no longer float apart on open ground, each with a door onto nothing. They now stand side by side and share their walls, and wherever two rooms meet the wall between them has a doorway, its walnut leaf swung open in a charcoal frame. The CTO's office sits at the centre with a door in each of its four walls, the break room east of it, and every side no machine's room takes yet holds a landing, open floor with a few plants and pictures, so no door ever opens onto the void. Agents come in through their room's doorway on the CTO's office's side, walk from room to room only through doorways, and leave the same way. A machine's next room joins the plan by a doorway beside its first, and a room that closes between others leaves a landing in its place, so every room stays reachable.
- **A modular 3D office: the CTO at the centre, one room per machine** ([#108](https://github.com/Luckystrike561/terrarium/issues/108)). The 3D office no longer stacks a whole diorama per machine, which made three machines unreadable. It is now one floor built from modules: at its centre the CTO's office, where the CTO sits alone but for an agent waiting on a permission, and the break room every machine shares, where idle agents wait, and round them a room per machine, five desks and a small kitchen corner with a fridge, a counter and a table, its plaque naming the machine on the back wall in the machine's colour (terrarium, omarchy and work keep theirs). A machine with more than five agents opens another room beside its first, `omarchy 2`, then `omarchy 3`, and closes it once it is empty and no longer needed. An agent sits only in its own machine's rooms. The camera stays at zoom 1 or closer, centred on the hub, and the office scrolls when you drag it once it grows past the window. `npm run godot:test` covers one machine with one agent, one with seven (two rooms), three machines and twenty-five agents on one machine (five rooms), and `npm run godot:office3d` checks every module, the machines and the rosters and saves two named machines and the break room in one frame. The pixel client and its floors are unchanged.
- **Hermes on another machine, read over SSH** ([#106](https://github.com/Luckystrike561/terrarium/issues/106)). A **Hermes desktop** connection is now watched by the hermes module instead of only saved: it reads Hermes where it runs, over SSH, so nothing is mounted and Terrarium and Hermes no longer need a shared volume or the same machine or Kubernetes node. One `ssh` per connection runs Node there (`node:sqlite`, Node 22.13 or later, as the Hermes image ships) on a small reader handed over standard input, which opens `$HERMES_HOME/state.db` or `~/.hermes/state.db` read-only, runs the local module's own queries at its pace, and prints JSON, so nothing is copied, nothing is written there and nothing secret reaches a command line. Its sessions move their characters exactly as local ones do, on that machine's floor. The connection shows _Connected_ or the short reason it cannot read (the `ssh` error, `node not found`, `no Hermes database at …`), and retries after 5 seconds, twice as long after each failure in a row, up to a minute, without holding up any other connection. A Hermes on the same machine is read from its file as before.
- **One diorama per floor in the 3D office, each named by a plaque** ([#104](https://github.com/Luckystrike561/terrarium/issues/104)). The 3D office used to put the agents of every machine in one room. It now stacks one diorama per machine the server reports, bottom to top as the pixel client stacks its floors, the server's own machine at the bottom: each with its own desks, CTO's office, break room and CTO, holding the agents of that machine only. Floors come, go and are renamed live, and an agent whose machine changes walks out of one floor and in at the door of the other. Once there are several, each floor carries a plaque on its back wall with its name as the server reports it, legible at zoom 1, beside a small monitor lit in the floor's colour, and a band of that colour round its plinth: `terrarium` teal, `omarchy` honey oak, `work` violet, and any other name one of direction B's accents by a stable hash. The camera frames the whole stack, and a stack that would need a tile smaller than the pixel client's 1x scrolls instead, by dragging with the left or middle button. `npm run godot:test` holds the floors to their rules and `npm run godot:office3d` stacks a second floor in its live run.
- **The Connections menu in the office's design, and an SSH host with a user and a password** ([#100](https://github.com/Luckystrike561/terrarium/issues/100)). The menu now looks like the 3D office instead of the pixel HUD: a cream card under a walnut title bar, matte surfaces in the office's mint, honey oak, charcoal, glass, teal and panel greys, a subtle radius and a plain sans-serif, in the Pixi client and in the frame the Godot client opens alike. **Add SSH host** is the short path (label, host, user, port, login, what runs there, default), and **Test login** logs in without saving the connection. A password login used to answer `ssh`'s question about an unknown host key with the password, over and over, until it gave up after 20 seconds: `ssh` is no longer asked that question. A failed login shows `ssh`'s own last line, never its command line.
- **Configure connections and apps from the office** ([#91](https://github.com/Luckystrike561/terrarium/issues/91)). The Connections menu now edits a connection in place as well as adding, turning off and removing it, and takes a label, what runs there (herdr, Hermes desktop, Claude desktop or generic SSH), a host, user and port, a login (SSH agent or key, or a password) and whether it is the default. A password is stored owner-only in `~/.terrarium/connection-secrets.json`, handed to `ssh` through askpass, and never sent back to the page, which shows only _Password set_. The Godot client, 2D or 3D, opens the same menu over its office from a **Connections** button or **Alt+Shift+C** on a page opened with the token URL, and Escape hands the keyboard back to the office. Hermes desktop, Claude desktop and generic SSH connections are saved once their SSH login works and list as _Not watched_: nothing reads those applications over SSH yet.
- **Where each agent belongs in the 3D office** ([#92](https://github.com/Luckystrike561/terrarium/issues/92)). The 3D office now has its CTO, a fixed figure in a charcoal shirt who types at the executive desk as soon as the office is drawn, with no agent at all, and is never one of the agents. Every agent goes where what it does says: an agent at work to a workstation, an agent with a permission request to the CTO's office, the only one ever placed there, and out again on the state change that answers it, and an agent that is done or waits for input to the break room, never holding a desk. Once the roster outgrows the room's 22 workstations, the office opens an extra room of 24 desks beside it (up to three), its agents coming in at its own door, and fits the camera to the open rooms under zoom 1, and closes it again once the roster fits without it and no one is in it. `npm run godot:test` runs the new GDScript placement tests on synthetic rosters of 0, 1, 8, 24 and 40 agents headless, in CI too, and `npm run godot:office3d` holds the live office to the same rules and saves it with 1, 8, 24 and 40 agents.
- **A work icon set that belongs to the 3D office** ([#93](https://github.com/Luckystrike561/terrarium/issues/93)). Each agent in the 3D office now shows what it is doing in one icon over its head, drawn in the office's own pastel palette instead of the pixel client's badges and bubbles: thinking, typing, reading, waiting for input, blocked on a permission and done, each a 13 px chip with the same charcoal ring, stroke and corner radius. The icons keep their size and stroke at every zoom, stay whole inside the frame, and stand out from both the mint walls and the walnut floor. `npm run godot:office3d` now puts six agents through the six states, checks each icon's contrast against the walls and the floor, and saves the six at zoom 1, 2 and 3.
- **Occlusion in the 3D office decided by depth alone, and proved** ([#49](https://github.com/Luckystrike561/terrarium/issues/49)). A character fading in or out at the 3D office's door now dissolves instead of turning translucent, so even mid-fade it hides what stands behind it and is hidden by what stands in front, and the renderer no longer sorts it against the glass. `npm run godot:office3d` now proves, pixel by pixel through the office's own camera, that a chair's back hides a worker behind it and nothing hides one in front, that a back hides a sitter facing away and nothing behind a sitter facing the camera covers it, that a worker walking around a desk disappears behind it and comes out in front without a pixel changing hands between two steps, that no render holds a blended pixel, that a whole-pixel move of the view moves the image and that every render repeats byte for byte. It also checks that nothing in the office but its glass is drawn blended or ordered other than by depth, and runs the grid proof at every zoom the camera offers. The Blender build now proves every sitter's thighs on its seat's cushion on every frame.
- **Live agents in the 3D office** ([#73](https://github.com/Luckystrike561/terrarium/issues/73)). The Godot export's 3D scene now shows the operator's real agents from the server's live state instead of hard-coded workers. Every agent the pixel client shows, of every machine the server reaches, comes in at the room's new entrance door, walks the free floor in eight directions to a seat chosen by the current client's seat rule, sits down and plays what its agent does: typing or reading at a desk, raising a hand for a permission, resting when done. A server in a container that reaches its agents over SSH, as the Docker image does, fills the room with them instead of leaving it empty. The agents arrive right after the page connects: the Godot client asks the server to leave out the 6.4 MB of pixel-art sprites it never reads (`webviewReady` now takes `includeAssets: false`), which held them back by 8 to 24 seconds, longer in a larger window, so a capture taken in between showed an empty room. The page logs how many agents its first snapshot held and how many characters it drew, and marks `terrarium:office3d-roster` once they are on screen. Agents past the seats wait standing by the door and take a seat as one frees, an agent at work with no desk free takes the desk of one that is done, which moves to the seat it leaves, and an agent that leaves walks out through the door. Every seat is posed for what stands before it, so no one types on a sofa or a stool, and the badges, bubbles, hover label and per-provider quota jars of the 2D office follow the characters, kept whole inside the frame. `npm run godot:office3d` now drives the live office end to end, boots it on a server that already holds two dozen agents, fails the moment it draws fewer characters than its roster, and measures the frame time with twenty agents.
- **The Godot client in the Docker image**. The image now ships the Godot web export at `/app/dist/godot`, so `TERRARIUM_CLIENT=godot` starts instead of refusing for lack of an export, and `/godot/` is served whatever the switch says. A build stage of its own runs `npm run godot:export` with the pinned, hash-checked Godot 4.7.2 editor and web template, and fails unless the export reproduces the committed `godot/web-export.sha256`. The editor and the template never reach the runtime image.
- **The furnished 3D office** ([#77](https://github.com/Luckystrike561/terrarium/issues/77)). The Godot export's 3D scene now shows the whole default layout: all 38 furniture items of the office manifest, built in Blender by hand-modelled archetypes and sized by their manifest entries (every height through one calibration that puts a seat at 0.46 m, a desk at 0.73 m and a monitor's top at 1.41 m beside a 1.74 m worker), the layout's 92 placements with a seated worker on each of its 33 seats and one walking, its floor zones and carpets, glass partitions that meet without overlapping, and ambient occlusion and the sun's shadow baked into lightmaps and vertex colours, a standing worker's contact shadow included. `npm run godot:office3d` now also checks every placement and seat, the measured scale and a catalogue of every item, and reports the payload and first frame against the budget.
- **A 3D scene in the Godot client** ([#74](https://github.com/Luckystrike561/terrarium/issues/74)). The Godot export holds a second office scene in 3D next to the pixel-art one, which stays the default: an orthographic camera at azimuth 45° and elevation 30° that puts every floor tile on the 32 × 16 grid (0 pixels off at zoom 1 and 3, proven in the web export by `npm run godot:office3d`), the room shell generated from the office manifest and the default layout, flat Lambert materials, one sun and a flat ambient light with ambient occlusion baked into the models, the first desk sized from the manifest, and a rigged worker in `char_0`'s colours that walks and idles in all eight directions. The models are built in Blender by `scripts/iso-art/blender/build.py` and read by Godot as glTF. `TERRARIUM_GODOT_SCENE=office3d` makes the server launch the export into it.
- **A switch between the two clients** ([#53](https://github.com/Luckystrike561/terrarium/issues/53)). `TERRARIUM_CLIENT=godot` makes the root route serve the Godot client, while unset or `pixi` keeps the Pixi client there exactly as before. Whatever it says, both clients stay on their own routes of the same server, `/pixi/` and `/godot/`, against the same office, so rolling back is restarting without it, with nothing rebuilt or swapped. Asked for the Godot client without an export, or for any other value, the server refuses to start and says why.
- **The office in the Godot client** ([#48](https://github.com/Luckystrike561/terrarium/issues/48)). `/godot/` now draws the office instead of an empty grid: it reads the layout from the same `/ws` handshake as the current client (`~/.terrarium/layout.json` or the bundled default, legacy layouts migrated alike) and the art and anchors from the office manifest and its sheets, and builds the floor slab, floor and carpet tile layers, walls and furniture in iso draw order. It fits the office at a whole zoom on load, zooms one whole step per wheel notch, pans by dragging and never past the office edge, with every office pixel a whole block of screen pixels. `npm run godot:check` now compares every view, at each zoom step and panned to each edge, with the current client's office pixel for pixel, for the default layout and for one holding every furniture frame.
- **Godot client scaffold** ([#47](https://github.com/Luckystrike561/terrarium/issues/47)). A Godot 4 project in `godot/` with pixel-art rendering settings (fixed 640 × 360, integer scaling, nearest filtering, no MSAA, no mipmaps) draws an empty isometric grid at the office's 2:1 angle. `npm run godot:export` builds its single-threaded web export with a pinned, hash-checked Godot 4.7.2 into `dist/godot/`, with Godot's own files byte for byte reproducible on the pinned Linux editors, and the server serves it under `/godot/` with Brotli or gzip. The current client keeps `/`. `npm run godot:check` holds it to its budget in Chromium (under 25 MB compressed, first frame under 4 s on a 100 Mbit/s LAN, a clean console), and a new `Godot` workflow runs both.
- **Machine-readable office manifest** ([#46](https://github.com/Luckystrike561/terrarium/issues/46)). The art pipeline now writes `assets/office-manifest.json` beside the sprite sheets: one versioned document with every furniture item's footprint, anchor, height, seat height and occlusion split, every character and pet sheet's frame size, facings, anchors and animations with their frame durations, and the floor, wall and carpet tiles. `npm run assets:validate` checks every sheet against it and exits non-zero naming the asset and the expected vs actual value. Builds, the pre-push hook and a new `Assets` workflow run it, and the workflow also fails when the committed art or manifest is out of date with its generator.
- **One floor per machine** ([#19](https://github.com/Luckystrike561/terrarium/issues/19)). The office is a building: this machine is the first floor, and each host reached through a connection gets its own floor stacked above, labelled with its name, with its own desks, lounge and CTO queue. Two connections to one host share its floor, and an agent never leaves its machine's floor.
- Updated CLAUDE, README, guide, and site build process
- **Account quotas as coffee beans** ([#16](https://github.com/Luckystrike561/terrarium/issues/16)). Claude's 5-hour and weekly limits show as jars of beans on the break-room coffee machine, one bean per tenth left, greyed when stale and flagged when used up, with the exact numbers on hover. They come from Claude Code's status line, which the hook install now chains: an existing status line keeps printing exactly what it printed, and uninstalling restores it. A `quotaUpdate` server message and a `QuotaSourceModule` kind let other providers report quotas. Ollama Cloud is deferred until it has a usage API.
- **Separate consent for the status line** ([#16](https://github.com/Luckystrike561/terrarium/issues/16)). Claude's hook entries and its status line are now two independent consent grants: declining or reverting one leaves the other's `~/.claude/settings.json` entries and its own `config.json` record untouched. Quota readings need the status line's own grant, asked right after the hooks ask in the Intro. `terrarium --uninstall-hooks` reverts both independently, and an old flat `hooksConsent` record migrates onto the hooks grant only, so an existing install keeps its hooks and is asked once, for the status line alone.

### Fixed

- **A Claude teammate that finished no longer comes back as a ghost** ([#119](https://github.com/Luckystrike561/terrarium/issues/119)). When the office saw a teammate's own session before it knew the session belonged to a team, the teammate left when its session ended and a copy of it walked in a second later, and stayed.
- **The pixel office keeps real time on a slow machine** ([#119](https://github.com/Luckystrike561/terrarium/issues/119)). Below 10 frames per second the office ran slower than the clock: a finished turn's checkmark bubble, meant to last 2 seconds, stayed up for 7 at 3 frames per second, and characters walked in slow motion. A slow frame now advances the office by the time it took, up to one second.
- **The Godot client fills a window of any shape** ([#113](https://github.com/Luckystrike561/terrarium/issues/113)). The export kept a fixed 16:9 frame and letterboxed every other window in black, so a 16:10 or 4:3 screen lost a band above and below the office. Its stretch is now aspect `expand` with fractional scaling: the frame grows to the window's shape (640 × 400 at 16:10, 640 × 480 at 4:3, 853 × 360 at 21:9) and fills it edge to edge, in the 2D office and the 3D one, and a window resized to another shape fits the office again. A tile stays a 32 × 16 diamond, so nothing is stretched, and the frame is still scaled by a whole number wherever the window is a whole multiple of it (1280 × 720, 1920 × 1080, 1280 × 800, 2560 × 1600). `npm run godot:check` now also holds the 2D office to the current client in 16:10 and 4:3 pages and after a resize, and `npm run godot:office3d` proves the grid in them and saves the 3D office at 2560 × 1600, 1600 × 1200 and 1920 × 1080.
- **An SSH host added in the Connections menu connects without a terminal, and its host key outlives a restart.** Connecting to a host whose key no `known_hosts` held failed with `Host key verification failed.`, and the menu said to run `ssh` once from a terminal, which a container has none of, and whose `~/.ssh` a pod restart wipes. Terrarium now behaves as OpenSSH's `StrictHostKeyChecking accept-new`: the first connection accepts the key and remembers it in `~/.terrarium/known_hosts`, on the data volume, every later connection must present the same key, and a changed key is refused. Keys already in `~/.ssh/known_hosts` still count, and a host whose `~/.ssh/config` sets `StrictHostKeyChecking` keeps its own checking and known_hosts files.

### Removed

- **Removed obsolete omp session handling** ([#20](https://github.com/Luckystrike561/terrarium/pull/20)). The herdr bridge no longer parses omp transcripts itself. That parsing now lives in the omp agent module.

### Maintenance

- **600-line cap on source files** ([#25](https://github.com/Luckystrike561/terrarium/issues/25)). `OfficeState`, the scene renderer, the server-message hook and the hooks-on lifecycle e2e spec are split along their responsibility seams (CTO office, seat assignment, greeter, sub-agents, pets, render layers, message families, scenario groups), with no behaviour change. ESLint `max-lines` now enforces 600 lines in `server/src`, `webview-ui/src` and `e2e`, except four Claude module files that still need their own split.

## v1.4.1

### Features

- **Render headless agents as ghosts** ([#369](https://github.com/pixel-agents-hq/pixel-agents/pull/369)) — Agents adopted from outside the office (`claude -p`, Watch All Sessions) have no terminal to focus; a new **Display Headless as Ghosts** setting renders them translucent so they read differently from clickable agents. Off by default.

### Fixes

- **Never overwrite user settings** ([#378](https://github.com/pixel-agents-hq/pixel-agents/pull/378)) — The hook installer now aborts instead of rewriting `~/.claude/settings.json` when the file is unparseable or holds shapes it did not author, takes a one-time backup before the first write, verifies every write, and serializes consent answers. Closes [#377](https://github.com/pixel-agents-hq/pixel-agents/issues/377).
- **Sync agent state on standalone webview connect** ([#371](https://github.com/pixel-agents-hq/pixel-agents/pull/371)) — A standalone browser client that connects while agents are mid-work now receives active tool statuses, waiting status, and team metadata instead of showing every agent as idle until its next update.
- **Consistent palette and hue for every client** ([#370](https://github.com/pixel-agents-hq/pixel-agents/pull/370)) — Character palette and hue shift are now assigned server-side at agent creation, so every connecting webview (including read-only viewers) sees the same colors instead of each connection rolling its own.

### Maintenance

- Dependency updates: Vitest 4, ESLint 10, and GitHub Actions bumps, with the accompanying test and lint fixes.

### Contributors

Thank you to the contributors who made this release possible:

- [@giawa](https://github.com/giawa) — Standalone connect state sync and server-side palette assignment
- [@pablodelucca](https://github.com/pablodelucca) — Merge-safe hook installer and headless-agent ghosts
- [@florintimbuc](https://github.com/florintimbuc) — Merge-safe hook installer review and fixes

## v1.4.0

### Features

- **Claude Code Agent Teams visualization** ([#218](https://github.com/pixel-agents-hq/pixel-agents/pull/218)) — Renders team leads and teammates as coordinated characters in both tmux and inline modes, with role labels, lead badges, token fuel gauges, tool activity, persistence, and coordinated cleanup. Builds on the early implementations in [#79](https://github.com/pixel-agents-hq/pixel-agents/pull/79) and [#177](https://github.com/pixel-agents-hq/pixel-agents/pull/177). Closes [#65](https://github.com/pixel-agents-hq/pixel-agents/issues/65).
- **Claude Code sub-agents and teammates compatible up to v2.1.220** ([#351](https://github.com/pixel-agents-hq/pixel-agents/pull/351)) — Supports the newer Claude harness, where every `Agent` spawn runs in the background against an implicit per-session team. Named spawns become seated teammate characters with their own hook routing; unnamed spawns stay Subtask sub-agents whose transcripts are watched for live tool activity. Resumed leads re-latch to their newest team instead of stranding departed teammates or showing a phantom lead, and teammates take the free seat closest to their lead.
- **Context gauge on every agent** ([#351](https://github.com/pixel-agents-hq/pixel-agents/pull/351)) — Shows each agent's context occupancy above its character, sized to the context window of the model that session actually runs.
- **Animated pets** ([#315](https://github.com/pixel-agents-hq/pixel-agents/pull/315)) — Adds Claudio and Gitcat to the layout editor, autonomous walking and idle animations, petting interactions, saved placement, and custom pets loaded from external asset directories. Reimplements and supersedes [#219](https://github.com/pixel-agents-hq/pixel-agents/pull/219) on the new architecture.
- **Carpets and workspace Areas** ([#316](https://github.com/pixel-agents-hq/pixel-agents/pull/316)) — Adds three auto-tiling carpet styles with WYSIWYG color controls, paint/erase/eyedropper tools, undo, and persistence. Named Areas can be painted onto the office, mapped to workspace folders, and used to seat agents in the right part of the layout. Integrates the original carpet work from [#213](https://github.com/pixel-agents-hq/pixel-agents/pull/213) and Areas work from [#259](https://github.com/pixel-agents-hq/pixel-agents/pull/259).
- **Optional startup automation** ([#221](https://github.com/pixel-agents-hq/pixel-agents/pull/221)) — Adds `pixel-agents.autoShowPanel` and `pixel-agents.autoSpawnAgent` settings to open the panel and launch an agent automatically when VS Code starts. Both remain off by default.

### Standalone and Architecture

- **Layered architecture and provider-ready core** ([#236](https://github.com/pixel-agents-hq/pixel-agents/pull/236), [#238](https://github.com/pixel-agents-hq/pixel-agents/pull/238), [#273](https://github.com/pixel-agents-hq/pixel-agents/pull/273), merged through [#275](https://github.com/pixel-agents-hq/pixel-agents/pull/275)) — Separates shared contracts, the runtime server, the VS Code adapter, and the webview; centralizes lifecycle state in `AgentRuntime` and `AgentStateStore`; and removes runtime VS Code dependencies from the server. Provider, adapter, transport, and state interfaces now give future clients and agent providers stable integration points.
- **Standalone browser app and npm package** ([#273](https://github.com/pixel-agents-hq/pixel-agents/pull/273), [#344](https://github.com/pixel-agents-hq/pixel-agents/pull/344)) — `npx pixel-agents` starts a local Fastify server and browser office with WebSocket state delivery. The standalone UI now covers the core VS Code experience, including settings, diagnostics, asset reloads, layout import/export, Areas, carpets, and pets, while user state is centralized under `~/.pixel-agents/`. Closes [#120](https://github.com/pixel-agents-hq/pixel-agents/issues/120).
- **Multi-server hook discovery and fan-out** ([#344](https://github.com/pixel-agents-hq/pixel-agents/pull/344)) — Lets the VS Code extension and one or more standalone servers run together. Each server registers independently, Claude hook events fan out to every live server, and each surface adopts only the sessions in its configured scope.
- **Published WebSocket protocol contract** ([#273](https://github.com/pixel-agents-hq/pixel-agents/pull/273)) — Makes `core/asyncapi.yaml` the authoritative AsyncAPI contract and generates the shared TypeScript message bindings with CI drift detection.

### Fixes

- **Agent and teammate lifecycle reliability** ([#287](https://github.com/pixel-agents-hq/pixel-agents/pull/287), [#344](https://github.com/pixel-agents-hq/pixel-agents/pull/344)) — Fixes idle/done state regressions, aligns teammate lifecycle behavior, and preserves agent tracking when terminals move between VS Code locations.
- **Standalone server and development reliability** ([#316](https://github.com/pixel-agents-hq/pixel-agents/pull/316), [#344](https://github.com/pixel-agents-hq/pixel-agents/pull/344)) — Honors an explicit `--port`, restores browser-mock hot reload, adds connection-state feedback, and fixes Windows e2e startup behavior.
- **Areas editor and seating polish** ([#316](https://github.com/pixel-agents-hq/pixel-agents/pull/316)) — Correctly seats agents from custom-named workspace folders, fits four Area cards per row, and prevents the folder picker from being clipped.
- **File watching and session adoption** ([#352](https://github.com/pixel-agents-hq/pixel-agents/pull/352)) — Fixes duplicate agent adoption on Windows, where case-sensitive path comparison let the same session be adopted twice, and closes a `/clear` race in which the external scanner could adopt a replacement transcript before `SessionStart` reassigned it.
- **Hook install failures and restored-agent rendering** ([#351](https://github.com/pixel-agents-hq/pixel-agents/pull/351)) — Hook installation now reports failure instead of logging false success, and restored agents render regardless of the order in which `layoutLoaded` and `existingAgents` arrive. Closes [#333](https://github.com/pixel-agents-hq/pixel-agents/issues/333), [#334](https://github.com/pixel-agents-hq/pixel-agents/issues/334).
- **Standalone rendering of already-running agents** ([#349](https://github.com/pixel-agents-hq/pixel-agents/pull/349)) — Sends `layoutLoaded` after `existingAgents` on `webviewReady`, so a standalone client that connects once agents already exist renders their characters instead of an empty office.
- **Workspace transcript discovery with hooks enabled** ([#330](https://github.com/pixel-agents-hq/pixel-agents/pull/330)) — Keeps workspace JSONL discovery active when hooks are installed, so sessions are still found by file path rather than relying on hook delivery alone.
- **Cross-platform build and server tests** ([#289](https://github.com/pixel-agents-hq/pixel-agents/pull/289)) — Fixes `npm run build` failing outright on Windows for paths containing spaces, and server tests that bypassed temp-home isolation and wrote to the real `~/.pixel-agents`.

### Testing and Release Infrastructure

- **Comprehensive Playwright e2e suite** ([#287](https://github.com/pixel-agents-hq/pixel-agents/pull/287), [#344](https://github.com/pixel-agents-hq/pixel-agents/pull/344)) — Expands coverage across VS Code and standalone, hooks-on and hooks-off lifecycles, Agent Teams, pets, carpets, Areas, and multi-server behavior. Adds a deterministic mock Claude process, narrated run videos, an in-repo coverage inventory, and combined Allure reporting.
- **Verified npm publishing pipeline** ([#344](https://github.com/pixel-agents-hq/pixel-agents/pull/344)) — Adds package-contract tests, installed-tarball smoke verification, release tag/version checks, and provenance-ready npm publishing for the standalone package.
- **CI gating and platform coverage** ([#352](https://github.com/pixel-agents-hq/pixel-agents/pull/352)) — Adds a single aggregate `Required Checks` job so branch protection can gate on one stable check instead of every shard name, and unblocks the e2e suite on macOS Tahoe by making video recording optional.

### Maintenance

- **Move project links to `pixel-agents-hq`** ([#274](https://github.com/pixel-agents-hq/pixel-agents/pull/274)) — Updates repository, issue, and community links after the GitHub organization migration.
- Dependency and release-action updates ([#224](https://github.com/pixel-agents-hq/pixel-agents/pull/224), [#225](https://github.com/pixel-agents-hq/pixel-agents/pull/225), [#226](https://github.com/pixel-agents-hq/pixel-agents/pull/226), [#227](https://github.com/pixel-agents-hq/pixel-agents/pull/227))

### Contributors

Thank you to the contributors who made this release possible:

- [@itsManeka](https://github.com/itsManeka) — Animated pet system, bundled pet sprites, and pet interactions
- [@NNTin](https://github.com/NNTin) — Carpet system and foundational Playwright e2e infrastructure
- [@balgaly](https://github.com/balgaly) — Automatic panel display and agent startup settings
- [@elietwd](https://github.com/elietwd) — Cross-platform Windows build script and server test isolation
- [@snvtac](https://github.com/snvtac) — Workspace JSONL discovery with hooks enabled
- [@bezzborodth-tech](https://github.com/bezzborodth-tech) — Standalone rendering fix for agents that already exist on connect
- [@srasantos](https://github.com/srasantos) — Reported the hook-install and restored-agent rendering bugs
- [@ErickGross-19](https://github.com/ErickGross-19), [@ZenidX](https://github.com/ZenidX) — Early Agent Teams implementations that informed the shipped design
- [@pablodelucca](https://github.com/pablodelucca) — Claude 2.1.220 sub-agent and teammate support, context gauge, Workspace Areas, layout-editor polish, and watchable narrated e2e review
- [@modtanoii](https://github.com/modtanoii) — Architecture refactor collaboration, server and WebSocket design, and extensibility hardening
- [@florintimbuc](https://github.com/florintimbuc) — Architecture refactor, Agent Teams integration, standalone and npm package, multi-server support, file-watcher and CI hardening, e2e expansion, and release coordination

### Community acknowledgements

#### Architecture and standalone direction

Earlier standalone implementations from [@rollecode](https://github.com/rollecode) ([#156](https://github.com/pixel-agents-hq/pixel-agents/pull/156)), [@MikaelDDavidd](https://github.com/MikaelDDavidd) ([#166](https://github.com/pixel-agents-hq/pixel-agents/pull/166)), and [@TimpiaAI](https://github.com/TimpiaAI) ([#63](https://github.com/pixel-agents-hq/pixel-agents/pull/63)) demonstrated community demand and validated the browser SPA, WebSocket, and server discovery direction. These PRs were closed as superseded, with many thanks to their authors.

#### Independent fixes

Several community PRs independently diagnosed or fixed issues resolved in v1.4.0. Some overlapped with the final implementation, but each helped validate and strengthen the release:

- **Standalone hook path:** [@sakuramoon44](https://github.com/sakuramoon44) ([#283](https://github.com/pixel-agents-hq/pixel-agents/pull/283)), [@joemanat1997](https://github.com/joemanat1997) ([#292](https://github.com/pixel-agents-hq/pixel-agents/pull/292)), [@Ralphive](https://github.com/Ralphive) ([#295](https://github.com/pixel-agents-hq/pixel-agents/pull/295)), [@AxlLinares](https://github.com/AxlLinares) ([#306](https://github.com/pixel-agents-hq/pixel-agents/pull/306)), [@mariopablobarron](https://github.com/mariopablobarron) ([#325](https://github.com/pixel-agents-hq/pixel-agents/pull/325)), and [@NatVich](https://github.com/NatVich) ([#326](https://github.com/pixel-agents-hq/pixel-agents/pull/326)).
- **Windows message generation:** [@sakuramoon44](https://github.com/sakuramoon44) ([#280](https://github.com/pixel-agents-hq/pixel-agents/pull/280)) and [@joemanat1997](https://github.com/joemanat1997) ([#291](https://github.com/pixel-agents-hq/pixel-agents/pull/291)).
- **Standalone agent rendering:** shipped through [@bezzborodth-tech](https://github.com/bezzborodth-tech) ([#349](https://github.com/pixel-agents-hq/pixel-agents/pull/349)), with independent fixes and tests from [@miguemlima-creator](https://github.com/miguemlima-creator) ([#324](https://github.com/pixel-agents-hq/pixel-agents/pull/324)), [@Ralphive](https://github.com/Ralphive) ([#297](https://github.com/pixel-agents-hq/pixel-agents/pull/297)), [@meganechan](https://github.com/meganechan) ([#299](https://github.com/pixel-agents-hq/pixel-agents/pull/299)), [@SichAlexander](https://github.com/SichAlexander) ([#336](https://github.com/pixel-agents-hq/pixel-agents/pull/336)), and [@yshyuk](https://github.com/yshyuk) ([#338](https://github.com/pixel-agents-hq/pixel-agents/pull/338)).
- **Windows test isolation:** [@sakuramoon44](https://github.com/sakuramoon44) ([#281](https://github.com/pixel-agents-hq/pixel-agents/pull/281)), consolidated by [@elietwd](https://github.com/elietwd) ([#289](https://github.com/pixel-agents-hq/pixel-agents/pull/289)).
- **Dependency audit cleanup:** [@Suoriks](https://github.com/Suoriks) ([#345](https://github.com/pixel-agents-hq/pixel-agents/pull/345)).

Special thanks to [@sakuramoon44](https://github.com/sakuramoon44), [@Ralphive](https://github.com/Ralphive), and [@joemanat1997](https://github.com/joemanat1997) for contributing multiple fixes during this release cycle.

## v1.3.0

### Features

- **Hooks-first session management with dual-mode architecture** ([#214](https://github.com/pablodelucca/pixel-agents/pull/214)) — Splits agent detection into a preferred hooks path and a heuristic fallback. When Claude Code hooks are available, session lifecycle, tool activity, permissions, and sub-agent events are reported instantly via a local HTTP server; when unavailable, the extension transparently falls back to JSONL polling. Builds on [#187](https://github.com/pablodelucca/pixel-agents/pull/187). Closes [#188](https://github.com/pablodelucca/pixel-agents/issues/188), [#201](https://github.com/pablodelucca/pixel-agents/issues/201).
- **Claude Code hooks for instant agent status detection** ([#187](https://github.com/pablodelucca/pixel-agents/pull/187)) — Adds a standalone HTTP server and hook installer that routes 11 Claude Code hook events (SessionStart, Stop, PreToolUse, PostToolUse, SubagentStart, Notification, and others) to the webview for sub-second status updates, replacing filesystem polling when hooks are installed.
- **External session support and Agent tool recognition** ([#115](https://github.com/pablodelucca/pixel-agents/pull/115)) — Detects Claude sessions launched outside the extension (external CLIs, other editors) and recognizes the renamed `Agent` sub-agent tool so sub-agent characters spawn correctly with current Claude Code versions. Closes [#184](https://github.com/pablodelucca/pixel-agents/issues/184), [#74](https://github.com/pablodelucca/pixel-agents/issues/74), [#9](https://github.com/pablodelucca/pixel-agents/issues/9), [#8](https://github.com/pablodelucca/pixel-agents/issues/8), [#1](https://github.com/pablodelucca/pixel-agents/issues/1). Supersedes [#2](https://github.com/pablodelucca/pixel-agents/pull/2), [#77](https://github.com/pablodelucca/pixel-agents/pull/77), [#101](https://github.com/pablodelucca/pixel-agents/pull/101), [#141](https://github.com/pablodelucca/pixel-agents/pull/141).
- **Multi-root workspace agent detection** ([#102](https://github.com/pablodelucca/pixel-agents/pull/102)) — Scans all workspace folders in multi-root workspaces instead of only the first, so agents launched in any folder are discovered and adopted. Closes [#30](https://github.com/pablodelucca/pixel-agents/issues/30). Supersedes [#103](https://github.com/pablodelucca/pixel-agents/pull/103), [#157](https://github.com/pablodelucca/pixel-agents/pull/157).
- **Load custom characters from external asset directories** ([#208](https://github.com/pablodelucca/pixel-agents/pull/208)) — Users can drop custom character PNGs into an external asset directory and have them loaded alongside the built-in palettes, enabling community-contributed character skins without forking the extension.
- **Tailwind CSS v4 migration for the webview UI** ([#204](https://github.com/pablodelucca/pixel-agents/pull/204)) — Modernizes the webview styling stack to Tailwind v4, simplifying theming, reducing custom CSS, and improving build times.

### Fixes

- **Prevent duplicate restores, fix tool status reconnect, and improve agent tool detection** ([#197](https://github.com/pablodelucca/pixel-agents/pull/197)) — Stops agents being restored twice on reload, restores tool status correctly after a reconnect, and tightens the tool-name detection heuristics so active tool animations match the running tool.

### Maintenance

- **Add `shared/` to lint, format, and lint-staged** ([#212](https://github.com/pablodelucca/pixel-agents/pull/212)) — Brings the shared package under the project's lint, format, and pre-commit pipeline so cross-package code stays consistent.
- Dependabot dev-dependency group bumps ([#209](https://github.com/pablodelucca/pixel-agents/pull/209), [#210](https://github.com/pablodelucca/pixel-agents/pull/210))

### Contributors

Thank you to the contributors who made this release possible:

- [@drewf](https://github.com/drewf) — External session support and Agent tool recognition
- [@Commandershadow9](https://github.com/Commandershadow9) — Multi-root workspace agent detection
- [@mitre88](https://github.com/mitre88), [@noam971](https://github.com/noam971) — Duplicate restore, tool status reconnect, and tool detection fixes
- [@itsManeka](https://github.com/itsManeka) — Custom characters from external asset directories
- [@pablodelucca](https://github.com/pablodelucca), [@NNTin](https://github.com/NNTin) — Claude Code hooks integration, Tailwind v4 migration
- [@florintimbuc](https://github.com/florintimbuc) — Hooks-first dual-mode architecture, review coordination

## v1.2.0

### Features

- **External asset packs** ([#169](https://github.com/pablodelucca/pixel-agents/pull/169)) — Load furniture assets from user-defined directories outside the extension, enabling third-party asset packs alongside built-in furniture. Add/remove directories via Settings modal with live palette refresh.
- **Bypass permissions mode** ([#170](https://github.com/pablodelucca/pixel-agents/pull/170)) — Right-click the "+ Agent" button to launch with `--dangerously-skip-permissions`, skipping all tool-call approval prompts.
- **Improved seating, sub-agent spawning, and background agents** ([#180](https://github.com/pablodelucca/pixel-agents/pull/180)) — Agents prefer seats facing electronics (PCs, monitors). Sub-agents spawn on the closest walkable tile to their parent instead of claiming seats. Background agents stay alive until their queue-operation completes.
- **Agent connection diagnostics and JSONL parser resilience** ([#183](https://github.com/pablodelucca/pixel-agents/pull/183)) — Debug View shows agent connection state with diagnostic info. JSONL parser handles malformed/partial records gracefully. Simplified file watching to single poll for reliability.
- **Browser preview mode** ([#143](https://github.com/pablodelucca/pixel-agents/pull/143)) — Preview the Pixel Agents webview in a browser for development and review.
- **Always show overlay setting** — Option to keep agent overlay labels visible at all times, with reduced opacity for non-focused agents.

### Fixes

- **Agents not appearing on Linux Mint and macOS without a folder open** ([#70](https://github.com/pablodelucca/pixel-agents/pull/70)) — Falls back to `os.homedir()` when no workspace folder is open, matching Claude Code's own behavior.

### Testing

- **Playwright e2e tests** ([#161](https://github.com/pablodelucca/pixel-agents/pull/161)) — End-to-end test infrastructure using Playwright's Electron API with a mock Claude CLI, validating agent spawn flow in a real VS Code instance.

### Maintenance

- Add feature request template and update community docs ([#164](https://github.com/pablodelucca/pixel-agents/pull/164))
- Bump Vite 8.0, ESLint 10, and various dependency updates
- CI improvements: skip PR title check for Dependabot, restrict badge updates to main repo ([#181](https://github.com/pablodelucca/pixel-agents/pull/181))

### Contributors

Thank you to the contributors who made this release possible:

- [@marctebo](https://github.com/marctebo) — External asset packs support
- [@dankadr](https://github.com/dankadr) — Bypass permissions mode
- [@d4rkd0s](https://github.com/d4rkd0s) — Linux/macOS fix for no-folder workspaces
- [@daniel-dallimore](https://github.com/daniel-dallimore) — Always show overlay setting
- [@NNTin](https://github.com/NNTin) — Playwright e2e tests, browser preview mode
- [@florintimbuc](https://github.com/florintimbuc) — Agent diagnostics, JSONL resilience, CI improvements, code review

## v1.1.1

### Fixes

- **Fix Open VSX publishing** — Created namespace on Open VSX and added `skipDuplicate` to publish workflow for idempotent releases.

## v1.1.0

### Features

- **Migrate to open-source assets with modular manifest-based loading** ([#117](https://github.com/pablodelucca/pixel-agents/pull/117)) — Replaces bundled proprietary tileset with open-source assets loaded via a manifest system, enabling community contributions and modding.
- **Recognize 'Agent' tool name for sub-agent visualization** ([#76](https://github.com/pablodelucca/pixel-agents/pull/76)) — Claude Code renamed the sub-agent tool from 'Task' to 'Agent'; sub-agent characters now spawn correctly with current Claude Code versions.
- **Dual-publish workflow for VS Code Marketplace + Open VSX** ([#44](https://github.com/pablodelucca/pixel-agents/pull/44)) — Automates extension releases to both VS Code Marketplace and Open VSX via GitHub Actions.

### Maintenance

- **Add linting, formatting, and repo infrastructure** ([#82](https://github.com/pablodelucca/pixel-agents/pull/82)) — ESLint, Prettier, Husky pre-commit hooks, and lint-staged for consistent code quality.
- **Add CI workflow, Dependabot, and ESLint contributor rules** ([#116](https://github.com/pablodelucca/pixel-agents/pull/116)) — Continuous integration, automated dependency updates, and shared linting configuration.
- **Lower VS Code engine requirement to ^1.105.0** — Broadens compatibility with older VS Code versions and forks (Cursor, Antigravity, Windsurf, VSCodium, Kiro, TRAE, Positron, etc.).

### Contributors

Thank you to the contributors who made this release possible:

- [@drewf](https://github.com/drewf) — Agent tool recognition for sub-agent visualization
- [@Matthew-Smith](https://github.com/Matthew-Smith) — Open VSX publishing workflow
- [@florintimbuc](https://github.com/florintimbuc) — Project coordination, CI workflow, Dependabot, linting infrastructure, publish workflow hardening, code review

## v1.0.2

### Bug Fixes

- **macOS path sanitization and file watching reliability** ([#45](https://github.com/pablodelucca/pixel-agents/pull/45)) — Comprehensive path sanitization for workspace paths with underscores, Unicode/CJK chars, dots, spaces, and special characters. Added `fs.watchFile()` as reliable secondary watcher on macOS. Fixes [#32](https://github.com/pablodelucca/pixel-agents/issues/32), [#39](https://github.com/pablodelucca/pixel-agents/issues/39), [#40](https://github.com/pablodelucca/pixel-agents/issues/40).

### Features

- **Workspace folder picker for multi-root workspaces** ([#12](https://github.com/pablodelucca/pixel-agents/pull/12)) — Clicking "+ Agent" in a multi-root workspace now shows a picker to choose which folder to open Claude Code in.

### Maintenance

- **Lower VS Code engine requirement to ^1.107.0** ([#13](https://github.com/pablodelucca/pixel-agents/pull/13)) — Broadens compatibility with older VS Code versions and forks (Cursor, etc.) without code changes.

### Contributors

Thank you to the contributors who made this release possible:

- [@johnnnzhub](https://github.com/johnnnzhub) — macOS path sanitization and file watching fixes
- [@pghoya2956](https://github.com/pghoya2956) — multi-root workspace folder picker, VS Code engine compatibility

## v1.0.1

Initial public release.
