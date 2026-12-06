# Godot client

The Godot client is the office renderer that replaces the Pixi one at cutover. Until then it is a second, independent web build served next to the current client: the current client keeps `/`, the Godot export lives under `/godot/`. Today it draws the first floor's office, still: floor, carpets, walls and furniture, with the current client's camera rules, as a 3D scene whose depth buffer decides who covers whom. Characters can be placed in it, but only by `godot:check`. Animations and live data come in later issues.

## Layout

```
godot/                       Godot 4 project (open this directory in the editor)
  project.godot              Rendering settings (below)
  export_presets.cfg         The one "Web" preset: single-threaded, no GDExtension, no PWA
  icon.png, icon.png.import  The tab icon (a copy of the repo's icon.png) and its import settings, uid included
  scenes/office.tscn         Main scene: Office (root) → World, Camera, Feed, Assets
  scripts/office.gd          Loads manifest, layout and sheets, builds the world, marks the first frame, publishes the view, takes the check's characters
  scripts/office_feed.gd     The layout, from the /ws handshake (webviewReady → layoutLoaded)
  scripts/office_assets.gd   The office manifest and sprite sheets, from /assets/
  scripts/server_origin.gd   The server's origin: the page's in the export, npm run dev's in the editor
  scripts/office_manifest.gd The office manifest: projection, tile textures, furniture frames, anchors and heights, characters
  scripts/office_layout.gd   The layout, with the current client's legacy migrations
  scripts/tile_grid.gd       Tile values on the grid: walls, void, back walls, content bounds
  scripts/office_world.gd    Builds the 3D scene: the ground, the slab, the walls and furniture, the characters
  scripts/sprite_batch.gd    Sprites drawn together: one atlas, one mesh with each sprite's occlusion volume per vertex
  scripts/occlusion_volume.gd The boxes a sprite stands in, which give each of its pixels its depth
  scripts/office_characters.gd Character frames placed standing or seated, with their volumes
  scripts/output_encoding.gd The table that makes the renderer write sprite colours back unchanged
  scripts/office_camera.gd   The orthographic Camera3D: fit, wheel zoom, drag pan, pan clamp
  scripts/colorize.gd, wall_sprites.gd, carpet_sprites.gd, iso_projection.gd
                             Ports of the current client's colouring, wall tracer, carpet autotiling and projection
  shaders/                   sprite_opaque.gdshader, sprite_translucent.gdshader, and the sprite_depth and sprite_color includes they share
  web-export.sha256          SHA-256 of every file Godot exports (not the .br/.gz siblings), committed
scripts/godot/
  pin.mjs                    The pinned Godot release and the hashes of what is downloaded
  export.mjs                 npm run godot:export
  check.mjs                  npm run godot:check
  officeReference.ts         The office rasterised in Node, the reference godot:check compares against
  officeVolumes.ts           The client's occlusion volumes, reimplemented for the reference
  everyFurnitureLayout.mjs   The check's layout with every furniture frame of the manifest
  occlusionScene.mjs         The check's occlusion layout: every sittable variant, the characters around them and the walk around a desk
  zip.mjs                    Reads single ZIP members, from a buffer or by HTTP range
```

Scenes carry their `uid` and every node its `unique_id`, and every script and shader has its `.uid`. Godot invents random ones for anything missing on each import, and they end up in `index.pck`, so a file without them makes the export differ from run to run. The editor writes them on save. A scene written by hand needs them added before it is committed.

## Rendering settings

| Setting                       | Value                                           | Why                                                                                      |
| ----------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Internal resolution           | 640 × 360                                       | Fixed. The office is laid out in these pixels                                            |
| Stretch                       | `viewport`, aspect `keep`, scale mode `integer` | The 640 × 360 frame is scaled by whole numbers only, letterboxed                         |
| Canvas texture filter         | Nearest                                         | No smoothing between texels                                                              |
| MSAA 2D / 3D, screen-space AA | Off                                             | Antialiasing blurs pixel edges                                                           |
| Texture import mipmaps        | Off                                             | Mipmaps blur sprites drawn below 1:1                                                     |
| 2D snap                       | Transforms and vertices to pixel                | No half-pixel shimmer                                                                    |
| Renderer                      | `gl_compatibility` everywhere                   | The only renderer the web export runs. Forward+ would fall back with a console warning   |
| Depth prepass                 | Off                                             | Every sprite writes its depth from its fragment shader, which a prepass would draw twice |

The camera angle is the office manifest's projection: a tile is a 32 × 16 diamond, the same 2:1 dimetric view the Pixi renderer draws. In 3D that is an orthographic `Camera3D` looking down 30° along the tile diagonal, in a world whose x runs along +col and z along +row in pixels and whose y is up, `UP_UNITS_PER_PX` (√(2/3)) units per pixel of height (`IsoProjection`).

## The office

Nothing about the office is authored twice. The client reads what the server already serves the current client:

- **Layout.** It opens `/ws`, sends `webviewReady` and takes the first floor's layout from the `layoutLoaded` reply, then closes the socket. That is `~/.terrarium/layout.json` when it exists, otherwise the bundled default, in the same JSON, migrated the way the current client migrates it (`OfficeLayout`). The handshake also carries every sprite as hex strings in messages of several MB, so the peer's inbound buffer is sized for them. Other floors, characters and live state are not read yet.
- **Geometry and art.** `assets/office-manifest.json` (schema version 1, anything else is refused) and the PNG sheets it names, fetched from `/assets/`. Only the sheets the layout uses are fetched. Pixels under the server decoder's alpha threshold (2) are cleared, as the server clears them.

`OfficeWorld` builds the static office once as a 3D scene, every sprite a quad facing the camera whose pixels land on the iso pixels the current client draws them on, the top vertex of tile (0, 0) at the iso origin: the ground (each colourised floor diamond, then the carpets, one stacking order at a corner after the other, marching-squares pieces in their two colours, composed into one image), the slab faces under the floor's edge as real geometry, then the walls and furniture, each with its occlusion volume (below). A furniture frame stands at `tileCorner(col, row) - anchor`, its anchor, footprint and heights read from the manifest. Walls are traced per pixel as the current client traces them, and the colours they and the slab use mirror the webview's constants. Furniture types the manifest lacks are skipped with a warning, as the current client skips types its catalog lacks. Animated furniture shows the frame the layout places.

The walls and furniture are one `SpriteBatch`, and the characters another: their images packed once each into one atlas, their quads into one mesh whose vertices carry each sprite's volume (`CUSTOM0` to `CUSTOM3`) and the iso pixel of its first atlas texel (`UV2`). A whole office is then two draw calls, its opaque pixels and its translucent ones, where one per sprite missed the frame budget in a browser without a GPU.

`office.gd` exposes `window.__terrariumGodotPlaceCharacters(json)` for `godot:check`: a JSON array of placements (`sheet` and `frame` from the manifest, and either `feet` in world pixels with a `facing`, or a `seat` tile of a sittable item, which faces its sitter the way the current client does), which replace the characters in the office. `OfficeCharacters` stands a frame with its `anchor` on the feet, or sits it with its `seatedAnchor` on the seat point, the seat tile's centre at that item's `seatZ`. Once they are drawn, `window.__terrariumGodotCharactersShown` counts the calls handled. Nothing else places characters until the live state issue.

### Camera

`OfficeCamera` frames the office the way the current client moves its world layer, inside the 640 × 360 frame: the grid centred, then panned, both rounded to whole pixels. It is an orthographic `Camera3D` at the projection's angle, moved in its own plane so the iso origin lands on that whole pixel, its size set so an iso pixel is exactly `zoom` frame pixels, and its near and far planes around the depths the office writes.

- **Fit.** On load, the largest whole zoom at which the office (its non-void tiles, raised by a back wall's height) fits the frame, clamped to `ZOOM_MIN` (1) and `ZOOM_MAX` (4), centred. The current client fits at a fractional zoom instead. Here the frame is scaled by whole numbers to the window, so every zoom step stays whole on screen.
- **Zoom.** One wheel notch is one zoom step, from `ZOOM_MIN` (1) to `ZOOM_MAX` (4), keeping the office point under the cursor in place. The web export turns every DOM wheel event into a wheel press, so wheel events less than `WHEEL_GESTURE_GAP_MS` (150 ms) apart count as one gesture and zoom one step: a trackpad swipe zooms once, and so does a mouse wheel spun faster than that. A new gesture also needs `WHEEL_GESTURE_GAP_FRAMES` (9, the same gap at 60 Hz) frames without a wheel event. The browser hands wheel events over only between frames, so on a renderer slower than 60 fps the events of one swipe arrive a frame or more apart, and the gap stretches with the frames instead of splitting the swipe into one step per frame. The current client has no user zoom.
- **Pan.** Dragging with the middle button pans, as in the current client, which keeps the left button for selection. Every pan goes through the current client's `clampPan` rule: an axis larger than the frame scrolls but never past the office edge, a smaller one stays centred.

The sky backdrop the current client draws behind the office is not ported: the clear colour shows where it would, including through the glass partitions.

Nor is the building's slab. Once a connection to another host adds a floor, the current client draws every floor, the first included, on a `BUILDING_SLAB_PX` (12) slab, while `OfficeWorld` always draws a lone office's `FLOOR_SLAB_PX` (5). `godot:check` runs with no connection, so it never compares that case.

Nor is mirrored furniture. The current client flips an instance whose asset sets `mirrorSide` and is placed in its left orientation, and `OfficeWorld` would draw it unflipped. No shipped asset sets `mirrorSide`, and the check's reference throws on a mirrored instance, so the first asset that does fails `godot:check` until both sides flip it.

## Occlusion

No draw order exists. Every sprite (a wall tile, a furniture frame, a character frame) is a quad facing the camera, placed so the camera draws it exactly where the current client draws it, and every pixel it writes takes a depth from its occlusion volume. The depth buffer then keeps, per screen pixel, the surface nearest the camera, whatever order the quads are drawn in.

An occlusion volume (`OcclusionVolume`) is one or two boxes in world pixels. A sprite pixel at iso pixel (X, Y) looks along the view ray through it, and on that ray depth s = x + y gives x = (s + X) / 2, y = (s − X) / 2 and z = s / 2 − Y, so the shader intersects the ray with each box and writes the depth of the front-most box surface. A pixel whose ray misses every box, art overhanging its volume, takes the front faces of its fallback box extended up and sideways. The volumes come from the manifest, never from hand-authored data:

| Sprite                              | Volume                                                                                                                                                                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Floor and surface furniture         | Its footprint up to its `heightZ`                                                                                                                                                                                                                                  |
| Wall furniture                      | A `WALL_ITEM_DEPTH_PX` (1) slab on its wall's visible face, up to its `heightZ`                                                                                                                                                                                    |
| Furniture with an `occlusionSplitZ` | The footprint up to the split, and a `BACKREST_DEPTH_PX` (4) backrest from the split to `heightZ` along the edge its sitter turns their back to. The backrest is the fallback, so armrests stand behind a sitter facing the camera and in front of one facing away |
| Back wall, glass partition          | The boxes the wall is traced from: the whole tile, or its panes                                                                                                                                                                                                    |
| Standing character                  | A square around its feet, as wide on screen as its frame, as tall as its anchor                                                                                                                                                                                    |
| Seated character                    | The seat tile moved forward by a backrest's depth, up to its head: its back rests against the backrest and its legs reach past the seat's front edge                                                                                                               |

Two surfaces at exactly the same depth, a monitor on a desk's front edge or the backrests of two chairs side by side, are told apart by a tie break smaller than half a pixel of depth: the taller volume in front, then the one whose footprint centre is nearer the camera. The ground (floor, carpets, and the slab faces under the floor's edge) has no volume: its geometry is moved along the view axis, which leaves it on the same pixels, behind the farthest depth a sprite writes, the slab a little behind the floor so the floor covers it where both reach a pixel.

Where no two sprites overlap, the office is the current client's, pixel for pixel. Where they do, the depth buffer can decide differently from the current client's draw order, and that is the point of it. It can also be wrong where a box is coarser than the art: two surface items on one desk tile share one footprint box, so in the bundled default office the coffee mug beside a monitor loses a few pixels to it (the taller volume wins the tie), and the coffee machine on the kitchen counter loses a few to the counter, whose box is as tall as the machine's. Giving furniture volumes traced from its art would remove both.

Opaque pixels are cutouts: `sprite_opaque.gdshader` reads each texel with `texelFetch`, discards anything below alpha 1 before any other work, and writes the rest with depth. Nothing is filtered, so no texel ever mixes with a transparent neighbour and no sprite gets a halo or a dark fringe. The art also has deliberately translucent pixels: the glass panes and their sheen, characters' contact shadows, the floor lamp's glow and the coffee's steam. The sprites that have any are drawn again by `sprite_translucent.gdshader`, which draws only those pixels after every opaque one, tested against the depth buffer without writing it, blended over what they cover, back to front by the point each sprite stands on. Without it the glass partitions would vanish and the rooms behind them would no longer read as behind glass. That order holds within a batch. Godot orders two batches by their distance to the camera, so a character's contact shadow over a translucent pixel of the office could blend in the other order. Nothing in the static office puts one there, and characters are placed only by the check.

Godot's Compatibility renderer decodes `ALBEDO` from sRGB and encodes its output with two approximations that do not cancel out, which shifts colours by up to 4 levels. `OutputEncoding` holds, per 8-bit level, the `ALBEDO` that comes out of both as that level, and the shaders look every texel channel up in it, so every opaque sprite pixel is written back as its own 8 bits.

## Building the export

```bash
npm run godot:export
```

From a clean checkout this is the only step. It:

1. Downloads the pinned Godot editor (`scripts/godot/pin.mjs`, Linux x86_64 and arm64) and checks its SHA-512 against the value copied from the release's `SHA512-SUMS.txt`.
2. Reads `templates/web_nothreads_release.zip` out of the 1.3 GB export templates archive by HTTP range, without downloading the rest, and checks its pinned SHA-256.
3. Keeps both under `.cache/godot/<version>/`, with a `_sc_` marker so Godot runs self-contained and never touches `~/.local/share/godot`.
4. Copies `godot/` without `.godot/` to a temporary directory, imports it and exports the `Web` preset into `dist/godot/`.
5. Writes a Brotli (quality 11) and a gzip (level 9) sibling for every `.html`, `.js`, `.wasm` and `.pck`.
6. Rewrites `godot/web-export.sha256` from the files step 4 exported, siblings excluded.

The export is deterministic on the pinned Linux x86_64 and arm64 editors: from the same commit, Godot exports byte-identical files. `godot/web-export.sha256` records only those, not the `.br` and `.gz` siblings, because their bytes depend on the zlib and Brotli Node was built with. A Node linked against the system zlib, the devbox one included, writes different `.gz` siblings. The `Godot` workflow runs the same command and fails when `godot/web-export.sha256` changes, so a commit that changes the export must commit the new checksums too. Bumping Godot means changing `VERSION` and every hash in `pin.mjs`.

The export is not part of `npm run build`, the npm package or the Docker image yet.

## Serving

`createHttpServer` serves `dist/godot/` under `/godot/` when that directory exists at startup (`GODOT_ROUTE_PREFIX`, `GODOT_EXPORT_DIR` in `server/src/constants.ts`). It checks once, so a first export needs a server restart, while a re-export over an existing `dist/godot/` is served at once because every file is read per request. `@fastify/static` with `preCompressed` picks the `.br` or `.gz` sibling by `Accept-Encoding` and keeps the original's `Content-Type` (`application/wasm` for the wasm, which streaming compilation requires). A missing file is a 404, not the current client's `index.html`, and `/godot` redirects to `/godot/` because the export loads its files by relative URL. The build is single-threaded, so it needs no cross-origin isolation headers. Every other route is unchanged.

## Budget

|                                                | Budget      | Measured (Godot 4.7.2)                                        |
| ---------------------------------------------- | ----------- | ------------------------------------------------------------- |
| Compressed payload                             | under 25 MB | 7.3 MB (`index.wasm` 7.1 MB Brotli, from 39.5 MB, and sheets) |
| Office on screen on a 100 Mbit/s LAN, 2 ms RTT | under 4 s   | 2.3 s for the 2D client, about 0.25 s more since the 3D scene |
| Console errors and warnings                    | none        | none                                                          |

`npm run godot:check` enforces it, after `npm run build` and `npm run godot:export`. It starts the real server with a throwaway `HOME`, opens `/godot/` in Chromium throttled to that LAN, and fails on any console error or warning, on an uncompressed `.html`, `.js`, `.wasm` or `.pck` response, on a wasm not sent as `application/wasm`, or past either budget. The first frame is the `terrarium:first-frame` performance mark `office.gd` sets after the first frame with the office in it is drawn, measured from navigation start. Chromium renders WebGL through SwiftShader for the check on every machine, as a CI runner without a GPU does anyway, because headless Chromium on a GPU reads each WebGL frame back and the driver logs "GPU stall due to ReadPixels" warnings that a headed browser never shows. For the same reason the client never reads a texture back.

The check also holds the drawn office to its reference, pixel for pixel. `scripts/godot/officeReference.ts` rasterises the office from the server's own asset cache through the webview's own layout migration, colouring, wall tracer, carpet autotiling and tile and furniture placement, its floor, wall and furniture loops following the scene's own, then resolves occlusion the way the client does, through a depth buffer fed by the same volumes (`officeVolumes.ts`), and reimplements the compositing WebGL does: the ground, the opaque pixels nearest first, the translucent pixels sprite by sprite back to front. Where no two sprites overlap, that is the current client's office exactly. For each view the check reads the zoom and the office origin `office.gd` publishes as `window.__terrariumGodot`, requires every Godot pixel to be one uniform 2 × 2 block of the 1280 × 720 canvas (no filtering, no half-pixel offset) and to match the reference exactly, or within 2 per channel where the reference's top layer is translucent (each blend rounds once in WebGL and once in the reference), and saves both frames to `test-results/godot-check/<view>/` when they differ, which the workflow uploads as the `godot-check-frames` artifact when it fails. It does so:

- with the bundled default layout: at the fitted view (the zoom and origin the current client's `fitZoom`, floored and capped at `ZOOM_MAX`, and `centeredPan` give), at each wheel step in to `ZOOM_MAX` and back out to `ZOOM_MIN` with the cursor off the frame centre (one notch, one step, the office point under the cursor kept in place, then the origin the current client's `clampPan` gives), dragged past each corner at every zoom (the origin the current client's `clampPan` gives), after a 7 px drag from the last corner, which is 3.5 Godot pixels (the origin `clampPan` gives that drag), and after a burst of ten small wheel events, which must zoom exactly one step.
- with `everyFurnitureLayout.mjs` as `~/.terrarium/layout.json`: every furniture frame of the manifest, both furniture colour modes, every floor texture, wall colours with and without a tile colour, default-coloured and stacked carpets, a void band in front of the office (so the fitted and clamped views follow the office, not the grid) and a void notch beside the glass wall (inner slab faces, glass turned back wall), at the fitted view and dragged to each corner, which together show the whole office.
- with `occlusionScene.mjs` as `~/.terrarium/layout.json`, at the fitted view, placing characters through `office.gd`'s hook: a sitter on every seat of every sittable variant of the manifest, a character standing behind and one in front of each chair whose backrest is on its far side (each on its own), and a character walking from behind a desk with a monitor, around its end, to in front of it, 2 world px a step. Beyond matching the reference, each frame must show the occlusion the issue asks for, read from the reference's per-pixel owner: a sitter facing the camera is covered by nothing of its own chair, one facing away by its chair's backrest, a character behind a chair by the backrest and one in front by nothing of the chair, and the walker starts covered by the desk, ends uncovered, and never has more pixels change hands between two steps than a moving edge sweeps (a whole-sprite swap would). The sitters are then placed again and must draw the same frame.

The LAN is emulated: the check loads `/godot/` from `127.0.0.1` and throttles it, and browsers treat loopback as a secure context. A browser on another machine that reaches the server over plain HTTP (`--host 0.0.0.0`, as the Docker image runs) does not run the export yet. The web shell stops at its feature check with `Secure Context - Check web server configuration (use HTTPS)`, and past that check the engine's audio driver needs `AudioWorklet`, which browsers expose only in a secure context. The Godot client has to run for a plain-HTTP LAN browser before cutover.
