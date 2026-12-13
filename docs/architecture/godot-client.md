# Godot client

The Godot client is the office renderer that replaces the Pixi one at cutover. Until then it is a second, independent web build served by the same server: the Godot export lives under `/godot/`, the current client under `/pixi/`, and `TERRARIUM_CLIENT` picks the one `/` serves, the current client unless it says `godot` (see [Cutover](#cutover)). Today it draws the first floor's office (floor, carpets, walls and furniture) with the current client's camera rules, and every agent of that floor as a character faced, animated and seated from the office manifest, live from the server's `/ws`, with the status badges, speech bubbles, labels and quota jars the current client draws over the office. The export also holds a 3D scene, launched only when asked for, which [godot-3d.md](godot-3d.md) describes. Everything below is the 2D scene, the default.

## Layout

```
godot/                       Godot 4 project (open this directory in the editor)
  project.godot              Rendering settings (below)
  export_presets.cfg         The one "Web" preset: single-threaded, no GDExtension, no PWA
  icon.png, icon.png.import  The tab icon (a copy of the repo's icon.png) and its import settings, uid included
  scenes/launch.tscn         Main scene: runs office.tscn unless the launch arguments name another scene (see godot-3d.md)
  scenes/office.tscn         The 2D office: Office (root) → OfficeMap, Camera, Feed, Assets
  scripts/office.gd          Loads manifest, layout and sheets, builds the map, starts the cast and the live state, marks the first frame, publishes the view
  scripts/office_feed.gd     The transport to /ws, held open: webviewReady each time it opens, reopened with backoff, the first layout
  scripts/office_assets.gd   The office manifest, sprite sheets and overlay sprites, from /assets/, and the pixel font, from /fonts/
  scripts/server_origin.gd   The server's origin: the page's in the export, npm run dev's in the editor
  scripts/office_manifest.gd The office manifest: projection, tile textures, furniture frames, anchors and seat heights, character frames, facings and animations
  scripts/office_layout.gd   The layout, with the current client's legacy migrations
  scripts/tile_grid.gd       Tile values on the grid: walls, void, back walls, content bounds
  scripts/office_map.gd      Builds the map: slab, floor and carpet TileMapLayers, walls, furniture and characters in draw order
  scripts/office_seats.gd    The layout's seats: the current client's seat id, seat point and facing
  scripts/office_cast.gd     The characters by id, stepped every frame, their sheets fetched when first used, hue-shifted when asked
  scripts/office_character.gd One character: standing, seated or walking a route, drawn from its sheet
  scripts/character_animator.gd Plays a manifest animation, each frame for its duration
  scripts/cast_check_hook.gd godot:check's handle on the cast
  scripts/office_live.gd     The live agents drawn as characters: spawn, despawn, what each plays
  scripts/agent_roster.gd    The agents as the server last reported them, read from its messages
  scripts/agent_seating.gd   The current client's rule for the seat or tile of an agent that joins
  scripts/office_overlays.gd The overlays' canvas layer: badges and bubbles, the hovered agent's label, the quota jars
  scripts/agent_label.gd     The label of the agent hovered: its activity label and more, on a paper tag
  scripts/quota_jars.gd      The coffee-bean jars on the coffee machine, and the readout of the jar hovered
  scripts/quota_meters.gd    The quota meters as the server last reported them
  scripts/paper_tag.gd       The current client's paper tag and the pixel font's lines on it
  scripts/live_check_hook.gd godot:check's view of the live state and the overlays
  scripts/office_camera.gd   Fit, wheel zoom, drag pan, pan clamp
  scripts/colorize.gd, wall_sprites.gd, carpet_sprites.gd, iso_sort.gd, iso_projection.gd
                             Ports of the current client's colouring, wall tracer, carpet autotiling, draw order and projection
  web-export.sha256          SHA-256 of every file Godot exports (not the .br/.gz siblings), committed
scripts/godot/
  pin.mjs                    The pinned Godot release and the hashes of what is downloaded
  export.mjs                 npm run godot:export
  check.mjs                  npm run godot:check
  officeReference.ts         The current client's office and character frames rasterised in Node, the reference godot:check compares against
  castCheck.ts               The check's characters: where each must be and which frame it shows, from the manifest
  liveCheck.ts               The check's live agents: the scenario and how long each change took to draw
  liveExpectations.ts        What the live office must show: the current client's seat rule and each agent's look, seat, animation, badge and bubble
  liveState.ts               The live state the page publishes, and the canvas compared with the reference holding its characters and their overlays
  overlayCheck.ts            The check's overlays: an agent through every overlay state, the label, zoom, pan and frame scales, the quota jars
  transportProxy.ts          The check's /ws proxy (forwards every frame, notes when each reached the page, cuts the page off) and a transport of its own
  ompSessions.ts             omp session files written as a running omp writes them
  everyFurnitureLayout.mjs   The check's layout with every furniture frame of the manifest
  zip.mjs                    Reads single ZIP members, from a buffer or by HTTP range
```

Scenes carry their `uid` and every node its `unique_id`, and every script has its `.gd.uid`. Godot invents random ones for anything missing on each import, and they end up in `index.pck`, so a file without them makes the export differ from run to run. The editor writes them on save. A scene written by hand needs them added before it is committed.

## Rendering settings

| Setting                       | Value                                           | Why                                                                                    |
| ----------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| Internal resolution           | 640 × 360                                       | Fixed. The office is laid out in these pixels                                          |
| Stretch                       | `viewport`, aspect `keep`, scale mode `integer` | The 640 × 360 frame is scaled by whole numbers only, letterboxed                       |
| Canvas texture filter         | Nearest                                         | No smoothing between texels                                                            |
| MSAA 2D / 3D, screen-space AA | Off                                             | Antialiasing blurs pixel edges                                                         |
| Texture import mipmaps        | Off                                             | Mipmaps blur sprites drawn below 1:1                                                   |
| 2D snap                       | Transforms and vertices to pixel                | No half-pixel shimmer                                                                  |
| Renderer                      | `gl_compatibility` everywhere                   | The only renderer the web export runs. Forward+ would fall back with a console warning |

The camera angle is the office manifest's projection: a tile is a 32 × 16 diamond, the same 2:1 dimetric view the Pixi renderer draws.

## The office

Nothing about the office is authored twice. The client reads what the server already serves the current client:

- **Layout.** It opens `/ws`, sends `webviewReady` and takes the first floor's layout from the first `layoutLoaded` reply. That is `~/.terrarium/layout.json` when it exists, otherwise the bundled default, in the same JSON, migrated the way the current client migrates it (`OfficeLayout`). The handshake also carries every sprite as hex strings in messages of several MB, so the peer's inbound buffer is sized for them. The office is drawn once, so a layout changed on the server shows after a reload. Other floors are not read.
- **Geometry and art.** `assets/office-manifest.json` (schema version 1, anything else is refused) and the PNG sheets it names, fetched from `/assets/`. Only the sheets the layout uses are fetched at load, and a character sheet when the first character drawn from it joins. Pixels under the server decoder's alpha threshold (2) are cleared, as the server clears them.

`OfficeMap` builds the static office once, in iso pixels with the top vertex of tile (0, 0) at its origin, in the current client's order: the floor slab, the floor (one `TileMapLayer` on an isometric `TileSet` whose atlas holds each colourised floor diamond once), the carpets (one `TileMapLayer` per stacking order at a corner, marching-squares pieces in their two colours), then walls and furniture as `Sprite2D`s in the iso draw order of their footprint boxes. A furniture frame stands at `tileCorner(col, row) - anchor`, its anchor and footprint read from the manifest. Walls are traced per pixel as the current client traces them, and the colours they and the slab use mirror the webview's constants. Furniture types the manifest lacks are skipped with a warning, as the current client skips types its catalog lacks. Animated furniture shows the frame the layout places.

### Camera

`OfficeCamera` moves and scales the map the way the current client moves its world layer, inside the 640 × 360 frame: the grid centred, then panned, both rounded to whole pixels.

- **Fit.** On load, the largest whole zoom at which the office (its non-void tiles, raised by a back wall's height) fits the frame, clamped to `ZOOM_MIN` (1) and `ZOOM_MAX` (4), centred. The current client fits at a fractional zoom instead. Here the frame is scaled by whole numbers to the window, so every zoom step stays whole on screen.
- **Zoom.** One wheel notch is one zoom step, from `ZOOM_MIN` (1) to `ZOOM_MAX` (4), keeping the office point under the cursor in place. The web export turns every DOM wheel event into a wheel press, so wheel events less than `WHEEL_GESTURE_GAP_MS` (150 ms) apart count as one gesture and zoom one step: a trackpad swipe zooms once, and so does a mouse wheel spun faster than that. The current client has no user zoom.
- **Pan.** Dragging with the middle button pans, as in the current client, which keeps the left button for selection. Every pan goes through the current client's `clampPan` rule: an axis larger than the frame scrolls but never past the office edge, a smaller one stays centred.

The sky backdrop the current client draws behind the office is not ported: the clear colour shows where it would, including through the glass partitions.

Nor is the building's slab. Once a connection to another host adds a floor, the current client draws every floor, the first included, on a `BUILDING_SLAB_PX` (12) slab, while `OfficeMap` always draws a lone office's `FLOOR_SLAB_PX` (5). `godot:check` runs with no connection, so it never compares that case.

Nor is mirrored furniture. The current client flips an instance whose asset sets `mirrorSide` and is placed in its left orientation, and `OfficeMap` would draw it unflipped. No shipped asset sets `mirrorSide`, and the check's reference throws on a mirrored instance, so the first asset that does fails `godot:check` until both sides flip it.

## Characters

`OfficeCast` holds the office's characters by id and steps them every frame. Each is a `Sprite2D` (`OfficeCharacter`) cut from its sheet as the manifest's `characters` section says, and nothing else about a character is authored in the client:

- **Frames.** Every sheet shares one `frameSize` grid. The frame for step `s` of an animation, facing `f`, is column `animations[].frames[s]` of row `facings[f].row`, flipped when that facing is `mirrored`.
- **Facings.** A walking character faces the way its current step goes: the facing whose grid direction (down +row, right +col, up -row, left -col) is that step. A route steps between adjacent tiles only, as the current client's paths do, so a step never lies between two facings and nothing is interpolated. A seated character faces the way its seat does, a standing one the way it was put down. These are the four facings the manifest declares: schema version 1 has no name for a diagonal, and the sheets draw three rows, `left` being `up` mirrored.
- **Animations.** `CharacterAnimator` plays an animation by its manifest name, each frame for its `frameDurationSec`, looping. The step is worked out from the time since the animation started, not advanced once per tick, so playback keeps the manifest's rate at any frame rate. Switching to another animation starts it at its first frame in the same frame as the switch, and replaying the one already playing changes nothing. A standing character plays the animations the manifest marks standing, a seated one those it marks `seated`, `walk` plays exactly while the character walks, and a walk ends in `idle`.
- **Grounding.** Standing, the frame's `anchor` sits on the iso point of the floor under the feet. Seated, its `seatedAnchor` sits on the seat point: the seat tile's centre at the `seatZ` of the item that seat belongs to, never a client constant. A mirrored frame mirrors the anchor. The frame's top-left is rounded to whole iso pixels as the current client rounds it.
- **Seats.** `OfficeSeats` gives every footprint tile of every layout item with a `seatZ` one seat, named and facing as the current client's `layoutToSeats` names and faces it. Its id is the item's `uid` on the first footprint tile, then `uid:1`, `uid:2` and so on, which saved seat assignments use. It faces the item's orientation (front down, back up, right and left alike), else the first adjacent desk tile looking up, down, left, then right, else down.
- **Walking.** A route is a list of tiles, each adjacent to the one before, starting next to the tile the character is on. It walks from tile centre to tile centre at the current client's `WALK_SPEED_PX_PER_SEC` (48, so one tile every third of a second), and a step that overruns a tile carries into the next one, so the tiles go by at that cadence at any frame rate. The current client drops that overrun instead, so its walk runs up to one frame per tile slower than its speed. The tile a walking character is on is the last one it reached.
- **Draw order.** Characters sort among walls and furniture by the current client's rule, each a tiny `ACTOR` box around its point. `IsoSort.Relations` compares the walls and furniture with each other once, at load, and the order is redone only when a character moved, joined or left, once a frame however many joined or left in it.

Live state places the agents' characters through `OfficeCast` (below). `godot:check` places its own through `CastCheckHook`: a page function that takes one command (replace the cast, walk, play, step the clock) and publishes every character's state once the frame showing it is drawn. Its first command stops the frame clock, so the check alone moves time on.

## Live state

The client follows the agents over the same `/ws` the current client holds, with no change to the protocol.

- **Transport.** `OfficeFeed` keeps the transport to `/ws` open. Each time it opens it sends `webviewReady`, which the server answers as it answers the current client: the whole office state (`existingAgents`, the layout), then a replay of what each agent is doing (its tools, a finished turn), then every change as it happens. So a transport that drops and reopens resynchronises the office. A dropped transport is reopened after `RETRY_MIN_SEC` (0.25 s), the delay doubling up to `RETRY_MAX_SEC` (4 s). It starts over only once the transport delivered a message since it opened, so a server that accepts and drops at once is retried ever more slowly. The current client's transport backs off from 1 s to 30 s instead. While the main loop stands still, as it does in a hidden tab, the browser keeps writing frames into the peer's inbound queue (Godot's default of 4096 frames, or `INBOUND_BUFFER_BYTES`), which drops them once full and would leave the office wrong. So when the feed polls again more than `STALL_RESYNC_MSEC` (10 s) after the last time, it closes and reopens the transport, and the office comes back whole.
- **Roster.** `AgentRoster` reads the agent messages as the current client does. `existingAgents` replaces the whole roster: an agent it does not list is gone, and one it keeps starts its activity over, since the replay after it says again what each is doing. `agentCreated` and `agentClosed` add and remove one agent. `agentStatus`, `agentToolStart`, `agentToolDone`, `agentToolsClear`, `agentToolPermission` and `agentToolPermissionClear` say what it does and which tools its turn ran, with one reason to wait on the human at a time and a permission request outranking waiting for input, as the current client's CTO queue keeps it. `providerCapabilities` says which tools read and `areaMappingsLoaded` which areas a folder's agents prefer. A frame that is not a JSON object with a string `type` is dropped by the feed. A message with a field of the wrong type, and a stale one about an agent the roster does not hold (it left, or never joined), change nothing and log nothing. A second `agentCreated` for an agent held already is ignored, so no agent is drawn twice.
- **Characters.** `OfficeLive` brings the cast in step with the roster in the frame a message arrives. A character is placed when its agent joins, in the order agents join, by the current client's rule for a joining agent (`AgentSeating`): its saved seat (`existingAgents` carries it) when that is free, unless it is a lounge seat while a desk is free, else a free desk, else a free lounge seat, either in one of the agent's areas first, then in no area, then anywhere, at random among those, and with every seat taken a random walkable tile. A desk is a seat facing electronics up to three tiles ahead, a lounge seat one facing none. Nothing in the CTO's office (the room around the first `EXEC_CHAIR`, up to its doorways) is handed out. The character is drawn from its palette's sheet (palette `p` is the `p`-th sheet of role `agent`, counting round), its hue turned by the agent's hue shift, once that sheet is fetched. An agent the server sends no palette for gets one as the current client picks it: a palette the fewest characters have, hue-shifted at random once every palette is taken. Seated, it plays `typing`, `reading` while its tool is one the agent modules read with, `rest` once its turn is done, `raiseHandSeated` while waiting for input and `holdFormSeated` on a permission request. Standing, it plays `idle`, `raiseHand` or `holdForm`. It despawns when its agent leaves or the server gives the agent another palette or hue shift. Agents of other floors are held but not drawn.

The current client does more with the same messages, which this client does not do yet:

- It walks a done agent to the lounge, an agent that waits on the human to the CTO queue, lets idle ones wander and walks an active one back to its desk. Here a character stays where it was placed and shows the inactive form by what it plays.
- It draws sub-agents, seats a teammate next to its lead in the lead's palette, and plays the spawn and despawn effect.
- It saves seat assignments (`saveAgentSeats`). This client sends nothing but `webviewReady`, so a seat it picks lasts until the page reloads.
- It selects a character on a click, outlines the one hovered or selected, and puts a close button on the selected one's label. Here hovering shows the label and nothing selects.

The replay the server sends each time the transport opens carries neither a pending permission request nor the waiting-for-input flag (`agentStatus` replays `waiting` alone), so once a dropped transport reopens both clients show such an agent as done until its next change.

`LiveCheckHook` publishes, once the frame showing each change is drawn, how many snapshots the roster took and every agent's character on screen: its sheet, hue shift, seat, tile, animation, badge and bubble. It also publishes, in frame px, the agent hovered with its label's lines and where its tag, text, dot and gauge are, and every quota jar with its beans and flags and the readout of the one hovered.

## Overlays

`OfficeOverlays` draws what the current client shows about the agents and their quotas in a `CanvasLayer` of its own over the office (layer 1, the office being in layer 0). Nothing in it takes part in the office's draw order, so no wall or furniture ever covers an overlay, and it is redrawn every frame from the roster and the characters, after the cast has moved them.

- **Badges and bubbles.** Every agent's character has a status badge, the sprite the current client's `statusBadgeSprite` picks: a permission request, active, waiting for input or done while a turn end's bubble is up, else resting (the current client's `status-idle`). A permission request's speech bubble (`…`) stays until resolved. A turn end's (a checkmark) stays `WAITING_BUBBLE_DURATION_SEC` (2 s), fading out over the last `BUBBLE_FADE_DURATION_SEC` (0.5 s), and waiting for input shows none. `AgentRoster` keeps each agent's bubble as the current client's characters keep it, on the same messages, and runs it down on the office clock (`OfficeCast.advanced`), so the check's stopped clock stops it too. The current client keeps a turn end that waits for input up while the agent is queued at the CTO's door, which here is while it waits for input: this client has no queue to run out of spots. Both are the sprites the current client bundles, which its build writes to `assets/overlay-sprites.json` for this client, at the current client's offsets from the floor point under the character (`BUBBLE_VERTICAL_OFFSET_PX`, `STATUS_BADGE_VERTICAL_OFFSET_PX`, `STATUS_BADGE_HORIZONTAL_OFFSET_PX`, dropped by `BUBBLE_SITTING_OFFSET_PX` for a seated character), in a node that follows the map's position and whole zoom, so they scale and move with the office pixel for pixel.
- **Label.** Hovering a character, by the current client's hit box (`CHARACTER_HIT_HALF_WIDTH_PX` either side of the floor point under it, `CHARACTER_HIT_HEIGHT_PX` up, the frontmost first), shows its label as the current client writes it: LEAD or its teammate name, its activity label (`Needs approval`, `Waiting for input`, its newest running tool's label, its last tool's while still active, else `Idle`), its folder and its task, the status dot beside them (permission-coloured while it waits on the human, active-coloured and pulsing while a tool runs) and its context gauge under the tag. The tag's bottom edge is centred `TOOL_OVERLAY_VERTICAL_OFFSET_PX` (44) iso px over the floor point, so it stays on the character while zooming and panning, but the tag keeps its size in frame px at every zoom, as the current client's HTML label keeps its size. Over a character near the frame's edge, a back-row desk at the fitted view for one, the tag and its gauge slide along each axis only as far as keeps them whole in the frame.
- **Coffee beans.** The meters of the last `quotaUpdate` stand as one jar each on the first `COFFEE_MACHINE` of the layout, `QUOTA_JARS_RISE_PX` (44) iso px over its tile centre, or in the frame's top-left corner when the layout has none: one bean per tenth of the quota left, red at two or fewer, an empty jar flagged `!` in a red border, an unavailable one dashed and flagged `?`, a stale one greyed and faded. Hovering a jar reads its label, use, reset and age out on a paper tag over it, below it in the corner.

Labels and readouts are written in the current client's pixel font (`/fonts/FSPixelSansUnicode-Regular.ttf`, fetched once the office is on screen) on its paper tag. The font has 2048 units per em on a 128-unit pixel grid, so at `FONT_SIZE_PX` (16) every font pixel is one frame pixel: drawn there unsmoothed, unhinted and at whole pixels, a glyph is exactly its line's colour and the frame's whole-number stretch keeps it crisp at any window size. Every line is set at that one size, where the current client sets its lines from 12 to 22 CSS px, bold is drawn twice a pixel apart and nothing is set in italic. The tag's padding, dot, gauge and jars are the current client's CSS px halved, the frame being shown at twice its size in a 1280 × 720 window.

## Building the export

```bash
npm run godot:export
```

From a clean checkout this is the only step. It:

1. Downloads the pinned Godot editor (`scripts/godot/pin.mjs`, Linux x86_64 and arm64) and checks its SHA-512 against the value copied from the release's `SHA512-SUMS.txt`.
2. Reads `templates/web_nothreads_release.zip` out of the 1.3 GB export templates archive by HTTP range, without downloading the rest, and checks its pinned SHA-256.
3. Keeps both under `.cache/godot/<version>/`, with a `_sc_` marker so Godot runs self-contained and never touches `~/.local/share/godot`.
4. Copies `godot/` without `.godot/` to a temporary directory, imports it and exports the `Web` preset into `dist/godot/`. Godot ignores the 3D scene's models (`godot/models/` holds a `.gdignore`), so they stay out of `index.pck`, and the step copies them beside it into `dist/godot/models/`, so the 2D scene never downloads them ([godot-3d.md](godot-3d.md#pipeline)).
5. Writes a Brotli (quality 11) and a gzip (level 9) sibling for every `.html`, `.js`, `.wasm`, `.pck` and `.glb`.
6. Rewrites `godot/web-export.sha256` from the files step 4 wrote, the models included, siblings excluded.

The export is deterministic on the pinned Linux x86_64 and arm64 editors: from the same commit, Godot exports byte-identical files. `godot/web-export.sha256` records only those, not the `.br` and `.gz` siblings, because their bytes depend on the zlib and Brotli Node was built with. A Node linked against the system zlib, the devbox one included, writes different `.gz` siblings. The `Godot` workflow runs the same command and fails when `godot/web-export.sha256` changes, so a commit that changes the export must commit the new checksums too. Bumping Godot means changing `VERSION` and every hash in `pin.mjs`.

The export is not part of `npm run build`, the npm package or the Docker image yet.

## Serving

`createHttpServer` serves `dist/godot/` under `/godot/` when that directory exists at startup (`GODOT_ROUTE_PREFIX`, `GODOT_EXPORT_DIR` in `server/src/constants.ts`). It checks once, so a first export needs a server restart, while a re-export over an existing `dist/godot/` is served at once because every file is read per request. `@fastify/static` with `preCompressed` picks the `.br` or `.gz` sibling by `Accept-Encoding` and keeps the original's `Content-Type` (`application/wasm` for the wasm, which streaming compilation requires). A missing file is a 404, not the current client's `index.html`, and `/godot` redirects to `/godot/` because the export loads its files by relative URL. The build is single-threaded, so it needs no cross-origin isolation headers. Every other route is unchanged.

## Cutover

`TERRARIUM_CLIENT` (`ROOT_CLIENT_ENV` in `server/src/constants.ts`) is the one switch between the clients, read once at startup by `parseRootClient` in `cli.ts`. Unset, empty or `pixi` keeps the current client at `/` exactly as before, history fallback included. `godot` serves the export at `/` instead, Brotli or gzip as under `/godot/`, with `/assets/` still served from the webview build because the export reads the office manifest and sheets there by absolute path. An unknown path is then a 404, not either client's `index.html`. Any other value stops the CLI with an error naming it, and `createHttpServer` throws when the switch says `godot` and `dist/godot/` was not there at startup, so a server never starts with a root route that cannot load.

Whatever the switch says, each client keeps its own route: `/godot/` once exported, and `/pixi/` for the webview build, which Vite builds with a relative `base` so it loads from any directory URL. As under `/godot/`, a missing file there is a 404 and `/pixi` redirects to `/pixi/` with its query, the `?token=` included. Both clients are clients of the same `/ws`: every socket gets its own handshake and its own store subscriptions, so they run side by side against one office without seeing each other.

Rollback is the same switch: restart the server without it. Nothing is rebuilt or swapped, since both clients are already in `dist/`.

The switch is ready before the client is. A browser on another machine over plain HTTP cannot run the export (see [Budget](#budget)), and the Docker image does not ship it, so `godot` fits a browser on the server's own machine or behind HTTPS until both change.

A second, independent switch, `TERRARIUM_GODOT_SCENE`, picks the scene the export runs wherever it is served, the 2D office unless it says `office3d` (see [godot-3d.md](godot-3d.md#launching-it)).

## Budget

|                                                | Budget      | Measured (Godot 4.7.2)                                        |
| ---------------------------------------------- | ----------- | ------------------------------------------------------------- |
| Compressed payload                             | under 25 MB | 7.3 MB (`index.wasm` 7.1 MB Brotli, from 39.5 MB, and sheets) |
| Office on screen on a 100 Mbit/s LAN, 2 ms RTT | under 4 s   | 2.3 s                                                         |
| Console errors and warnings                    | none        | none                                                          |

`npm run godot:check` enforces it, after `npm run build` and `npm run godot:export`. It starts the real server with a throwaway `HOME`, opens `/godot/` in Chromium throttled to that LAN, and fails on any console error or warning, on an uncompressed `.html`, `.js`, `.wasm` or `.pck` response, on a wasm not sent as `application/wasm`, or past either budget. The first frame is the `terrarium:first-frame` performance mark `office.gd` sets after the first frame with the office in it is drawn, measured from navigation start. Chromium renders WebGL through SwiftShader for the check on every machine, as a CI runner without a GPU does anyway, because headless Chromium on a GPU reads each WebGL frame back and the driver logs "GPU stall due to ReadPixels" warnings that a headed browser never shows. For the same reason the client never reads a texture back: its `TileSetAtlasSource`s have texture padding off, since padding reads the atlas back from the GPU.

The check also holds the drawn office to the current client's, pixel for pixel. `scripts/godot/officeReference.ts` rasterises the office from the server's own asset cache through the webview's own layout migration, colouring, wall tracer, carpet autotiling, tile and furniture placement and draw order, its floor, wall and furniture loops following the scene's own, and reimplements the compositing WebGL does. For each view the check reads the zoom and the office origin `office.gd` publishes as `window.__terrariumGodot`, requires every Godot pixel to be one uniform 2 × 2 block of the 1280 × 720 canvas (no filtering, no half-pixel offset) and to match the reference exactly, or within 2 per channel where the reference's top layer is translucent (each blend rounds once in WebGL and once in the reference), and saves both frames to `test-results/godot-check/<view>/` when they differ, which the workflow uploads as the `godot-check-frames` artifact when it fails. It does so:

- with the bundled default layout: at the fitted view (the zoom and origin the current client's `fitZoom`, floored and capped at `ZOOM_MAX`, and `centeredPan` give), at each wheel step in to `ZOOM_MAX` and back out to `ZOOM_MIN` with the cursor off the frame centre (one notch, one step, the office point under the cursor kept in place, then the origin the current client's `clampPan` gives), dragged past each corner at every zoom (the origin the current client's `clampPan` gives), after a 7 px drag from the last corner, which is 3.5 Godot pixels (the origin `clampPan` gives that drag), and after a burst of ten small wheel events, which must zoom exactly one step.
- with `everyFurnitureLayout.mjs` as `~/.terrarium/layout.json`: every furniture frame of the manifest, both furniture colour modes, every floor texture, wall colours with and without a tile colour, default-coloured and stacked carpets, a void band in front of the office (so the fitted and clamped views follow the office, not the grid) and a void notch beside the glass wall (inner slab faces, glass turned back wall), at the fitted view and dragged to each corner, which together show the whole office.

It holds the characters to the office manifest the same way. Through `CastCheckHook`, with the frame clock stopped, it places characters and steps the clock by 1/32 s or 1/16 s, binary fractions that add up exactly in GDScript and in Node alike. `scripts/godot/castCheck.ts` works out from the manifest and the current client's constants where each character must be at every step, which frame it must show and where that frame's top-left lands. Every state Godot reports must equal that, and every frame compared must equal the reference, which draws the current client's own character frames there, in its draw order:

- **Seats.** A sitter on every seat of the default layout, cycling through every sheet and every seated animation, at the fitted view, which shows the whole office. Then a sitter on every seat of every sittable item in the every-furniture layout, dragged to each corner. The seats are every footprint tile of every item the manifest gives a `seatZ`, and they must be exactly the current client's seats first. The every-furniture page reads a manifest in which every sittable item declares its own seat height (the built one gives every seat 6), served in place of the built one, so a client seating everyone at one height fails.
- **Animations.** Every animation but the walk, switched to in turn on a sitter or on a standing character drawn from the CTO's sheet and facing the manifest's first mirrored facing (`left`): the switch must show the new animation's first frame in the frame it happens, then two loops of clock steps must show each frame for exactly its duration, every step checked. Then the sitter walks off its seat onto a neighbouring tile: the walk's first frame must stand on the floor in the frame the walk starts, and every step after it is checked down to `idle`.
- **Walk.** A round trip along the current client's paths, from the first walkable tile to the nearest walkable tile at least three tiles away along both axes and back, so it steps in all four directions. Every step's tile, point, facing and walk frame is checked, the tiles must be crossed in route order, every facing the manifest declares must be used, and a frame is compared every four steps, down to the walker idling where it ends.

It follows live agents end to end (`scripts/godot/liveCheck.ts`). The agents are omp sessions written into the server's `HOME` as a running omp writes them, and that `HOME` also holds the default layout with two desks in an area, a config mapping one folder to that area, and a saved seat for the agent whose session is there before the server starts. The page's `/ws` runs through a proxy (Playwright's `routeWebSocket`) that forwards every frame, notes when each server message reached the page, sends frames of its own and can cut the page off. With the frame clock stopped by the cast check hook's first command, every character must sit on a seat the current client's rule allows (from the current client's own `layoutToSeats`, `computeRestSeats`, `computeOfficeTiles` and `seatZone`) and on that seat's tile, or stand on a walkable tile when no seat is left, be drawn from its palette's sheet at its hue shift, and play what its agent does:

- **Changes.** The agent there before the page on its saved seat, an agent joining on a desk of its area, an agent starting to read and agents ending their turn, each drawn within 2 s of the server's message reaching the page.
- **Malformed and stale frames.** 46 frames no server sends (not JSON, not an object, no string `type`, an unknown type, fields of the wrong type, malformed snapshots, a binary frame) or about agents the office does not hold: the office must stay as it was, and the next real change must still be drawn in time.
- **Agents the server never reported.** One with no palette, which must be drawn from a sheet of a palette no character has yet, at no hue shift. One on another floor, never drawn. And on this floor enough to take every seat left and two more, those past the last sheet each at its own hue shift, as the server shifts a palette it hands out again: each must take a seat of the class the rule has reached by its turn (desks in no area, desks in an area, then lounge seats the same way), the last two stand, and all of them must be drawn within the same 2 s.
- **Resync.** The page is cut off for 8 s while the server drops one agent, adopts another and puts a third to work, then let back: once its transport reopens, the office must show the server's agents and only them, each once, with what they do now, the agents the server never reported gone.
- **Stall.** The page's main thread is held for 11 s, as a hidden tab stops the main loop, while the server ends an agent's turn: the transport must reopen and the office show the agent done. The check hears the turn end on a transport of its own, because Playwright opens the proxy's server side inside the page, which relays nothing while its main thread is held.
- **Departure.** An agent whose session is deleted, gone within 2 s of `agentClosed`.

At every step each character's badge and bubble must be the ones the current client's own `statusBadgeSprite`, `speechBubbleOf`, bubble setters and `tickSpeechBubble` give it. After the agents the server never reported join, after the resync and after the departure, the canvas at the fitted view must equal the reference holding exactly the characters the cast reports, drawn from the current client's own frames at their hue shift, with their badges and bubbles drawn over the office at the current client's `speechBubbleOrigin` and `statusBadgeOrigin`. With every seat taken, overlays must lie over walls and furniture, so the comparison proves them on top.

Then it holds the overlays to the current client's (`scripts/godot/overlayCheck.ts`). The agent left is taken through every state the current client draws an overlay for, by frames sent to the page as the server would send them: working as a team's lead with a task and a context gauge, a permission request, the permission granted and its tool done, a finished turn, the clock stepped until its bubble is half faded and then gone, and waiting for input, which the clock does not run down. In each the canvas must equal the reference, and hovering the character must show the lines the current client's own `getActivityText` and `getActivityDot` give, on a tag whose bottom edge is centred on the anchor, slid only as far as keeps it and its gauge in the frame, with an ink border, every text pixel paper or exactly its line's colour, the dot and the gauge in the current client's colours (`getFuelColor`), and every frame pixel of it one uniform block of screen pixels. The label must be as crisp with the frame shown at 1× and 3×. Four quota meters (fresh, used up, stale in dollars, unavailable) must stand as jars centred on the coffee machine with the beans and flags the current client's `beansLeft` gives, every bean drawn and a solid jar's glass sides in its border colour over what is behind it, and hovering each must read out the current client's `usageText`, `resetText` and `freshnessText`. Then, named as a teammate and with a permission request up again, the canvas must equal the reference at zoom 2 and 3, each wheeled in on the label's anchor, and after a 7 px drag, with the label on the character at each. Last, a snapshot without the agent and one bringing it back with a back-row desk saved seat it there, at the top of the fitted view, and named as a teammate with a task, a context gauge and a permission request up its tag must have slid down to stay whole in the frame, then, wheeled in to zoom 3 and dragged so its label's anchor lies against the frame's top-left and then top-right corner, along both axes, with the canvas equal to the reference and the label checked as at every other step.

The LAN is emulated: the check loads `/godot/` from `127.0.0.1` and throttles it, and browsers treat loopback as a secure context. A browser on another machine that reaches the server over plain HTTP (`--host 0.0.0.0`, as the Docker image runs) does not run the export yet. The web shell stops at its feature check with `Secure Context - Check web server configuration (use HTTPS)`, and past that check the engine's audio driver needs `AudioWorklet`, which browsers expose only in a secure context. The Godot client has to run for a plain-HTTP LAN browser before cutover.
