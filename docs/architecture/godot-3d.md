# Godot client: the 3D scene

The Godot export holds a second office scene, in 3D, next to the pixel-art one, drawn in direction B ([style-b.md](style-b.md)): low-poly hard-surface models generated in Blender from the office manifest, flat matte colours, soft contact occlusion baked into the models, an orthographic camera on the same 32 × 16 grid. It shows the bundled default layout (22 × 16, revision 3) as a diorama: the walnut floor and its rugs, the two back walls cut away, the glass partitions and the entrance door, every one of its 92 furniture placements generated from the office manifest, and, live from the server's `/ws`, every agent of every floor as a worker who comes in at the door, walks to a seat, sits down and plays what its agent does, with the 2D office's badges, bubbles, label and quota jars over it ([Live agents](#live-agents)). The room is the bundled default layout whatever `layout.json` the server serves, because the models are built from it.

The 2D scene stays the default. The export starts in it unless told otherwise, `npm run godot:check` checks it unchanged, and it never downloads the 3D models: the export keeps them beside its pack, and only a 3D scene fetches them.

![The 3D office in the web export at its fitted view](img/office3d.png)

The screenshot is the web export in Chromium (WebGL2 through SwiftShader), taken by `npm run godot:office3d` at the end of its live run: the fitted view, zoom 1, so 1 tile is a 32 × 16 diamond in the 640 × 360 frame, drawn at the 1280 × 720 canvas's own pixels with 4× MSAA ([Render resolution](#render-resolution)), every seat taken, one agent standing by the door, one character hovered and the quota jars on the coffee machine. The whole diorama is in the frame, 29.6 px from its left and right edges and 12.6 and 13.1 px from its top and bottom. [style-b.md](style-b.md) has the same view rendered by the desktop build at 1920 × 1080, which the web export matches in a 1920 × 1080 window.

## Launching it

| Where                     | How                                                        |
| ------------------------- | ---------------------------------------------------------- |
| The server's web export   | `TERRARIUM_GODOT_SCENE=office3d node dist/cli.js`          |
| A desktop run of `godot/` | `godot --path godot -- --scene=office3d`                   |
| The Godot editor          | open `scenes/office3d.tscn` and run the current scene (F6) |

`TERRARIUM_GODOT_SCENE` (`GODOT_SCENE_ENV` in `server/src/constants.ts`) is read once at startup by `parseGodotScene` in `cli.ts`. Unset, empty or `office` serves the export exactly as `npm run godot:export` wrote it. `office3d` makes the server send the export's page, under `/godot/` and at `/` when `TERRARIUM_CLIENT=godot`, with `"args":["--","--scene=office3d"]` in its `GODOT_CONFIG` instead of the empty list the export leaves there, Brotli or gzip as the request accepts. The page is read per request, like the export's other files, and every other file is served as before. Any other value stops the CLI with an error naming it, and a page with no empty argument list to fill stops the server at startup. The switch is independent of `TERRARIUM_CLIENT`: it says which scene the Godot export runs, not which client `/` serves.

The arguments go after `--` because Godot's release web build refuses a scene path on its command line (it is compiled without path overrides). The export's main scene is `scenes/launch.tscn`: `launch.gd` reads the user arguments, finds `--scene=<name>` among `office` (the 2D office, the default), `office3d`, `grid_proof3d`, `scale_check3d`, `catalogue3d` and `occlusion_check3d`, and changes to that scene on its first frame. An unknown name logs an error and runs the 2D office. The server only ever names `office3d`. The other four are what `npm run godot:office3d` checks.

## Connections menu

The 3D office has no HUD of its own in Godot. The connections HUD over it is the Pixi client's own `ConnectionsHud` (`webview-ui/src/components/ConnectionsHud.tsx`): the bottom plank's **Connections** button and the clipboard menu it opens, which lists every connection and adds, edits, turns off and removes one. One React component serves both clients, so the menu, its checks and its wire messages exist once. The webview build has a second entry for it, `webview-ui/src/connectionsHud.tsx`, which mounts the HUD alone in a `<div>` it appends to the page's body, opens a `/ws` of its own and sends `webviewReady` with `includeAssets: false`. It reads `connectionsLoaded` and the add and update answers from that socket and nothing else.

The office3d page is the one that loads it. When the page is asked for with the server's token as its `?token=` (the URL the CLI prints, opened on `/godot/`, or `/` when `TERRARIUM_CLIENT=godot`), the server finds the entry's hashed script and every stylesheet its chunks import in the webview build's `.vite/manifest.json` (`readConnectionsHudFiles`, read per request like the page), and adds a `<link>` per stylesheet and a module `<script>`, all under `/pixi/`, before the page's `</body>`. A page asked for without the token, or with a wrong one, is sent as before: only a tokened socket is sent `connectionsLoaded` or may change a connection, so no other page downloads the HUD, and `npm run godot:office3d`, which opens the page without a token, measures the export alone. The page never holds the token: the HUD's transport reads it from the address bar, as the Pixi client's does. A webview build without the manifest, or without the entry in it, logs a warning and sends the page without the HUD.

The HUD covers only the plank in the bottom-left corner until the menu opens, so the canvas keeps every pointer and wheel event elsewhere. The engine's loop runs throughout, whatever holds the focus: an agent walks in while the open menu holds it. The menu takes the keyboard focus when it opens, closes on Escape, its close button or a click beside it, and hands the focus back to what held it before. Godot's canvas holds the focus once the engine starts and prevents the default of every key it receives, Tab included, so the HUD's entry catches a Tab on the canvas before the canvas does and moves the focus to the plank's button. The HUD is laid out in CSS pixels over the canvas, so the camera's zoom never moves it, and a browser zoomed in up to 500 % lays it out as the Pixi client's: the clipboard stays inside the window, over the plank once the window is too short for both, and scrolls its list.

## Layout

```
godot/
  scenes/launch.tscn            Main scene: runs the scene the launch arguments name, the 2D office by default
  scenes/office3d.tscn          The 3D office: Office3D (root) → Camera
  scenes/scale_check3d.tscn     A desk, a monitor, a chair and a worker, measured
  scenes/catalogue3d.tscn       Every furniture item of the manifest
  scenes/grid_proof3d.tscn      The projection proof's 3 × 3 checker
  scenes/occlusion_check3d.tscn A worker beside, on and around the furniture, each case drawn as the office draws it and in flat colours
  scripts/office3d.gd           Lights the office, places it, opens /ws once it is on screen, hands the agents to the live office
  scripts/office_room_3d.gd     A room Blender generated: its shell, every item and laptop its markers place, its seats, door and walkways
  scripts/furniture_library_3d.gd  The 38 furniture models and the laptop, read once, copied wherever a room places one
  scripts/office_walkways_3d.gd Where characters walk: the walkable tiles (an A* over them), the door, the standing spots
  scripts/agent_seating_3d.gd   The seat rule: which seat, or which standing spot, an agent that joins is given
  scripts/office_live_3d.gd     The live agents as characters: in at the door, to a seat, the clip for what each does, out again
  scripts/office_overlays_3d.gd Badges, bubbles, the hovered label and the quota jars, projected every frame and kept in the frame
  scripts/live_check_hook_3d.gd The check's view of the live office, read when it asks
  scripts/character_3d.gd       One worker: walking tile to tile in eight directions, sitting down, seated, standing up, fading in or out
  scripts/office_light_3d.gd    Direction B's sun, ambient light and backdrop, every 3D scene's
  scripts/office_camera_3d.gd   The orthographic camera: projection, pixel-exact aim, fit, wheel zoom
  scripts/gltf_model.gd         Fetches the models in the web export, reads a .glb at run time, gives it flat Lambert materials
  scripts/scene_capture_3d.gd   Saves a desktop run's render (`--capture=<png>`)
  scripts/scene_stats_3d.gd     Triangles, mesh bounds and frame bounds, for the check
  scripts/scale_check3d.gd, catalogue3d.gd, grid_proof3d.gd, occlusion_check3d.gd
  models/furniture.glb, character.glb, room.glb, scale.glb, catalogue.glb   Exported by Blender, never imported (`.gdignore`), served beside the export
scripts/iso-art/blender/
  build.py                      Builds every model, bakes its occlusion, proves the sitters' contacts, exports the .glb
  export.py                     Exports an open .blend with the shared glTF settings
  office3d/                     The models in code:
    units.py, ergonomics.py     One tile is one metre, the height line, and the desk, seat, keyboard and laptop numbers
    manifest.py, layout.py      What the models are built from
    archetypes/, props.py       The 34 hand-modelled families the 38 furniture items are built by, the laptop
    furniture.py                Every manifest item built by its archetype, and the laptop, their occlusion baked
    placements.py, sitters.py   Where a layout puts items and seats, and each seat's pose, keyboard and laptop
    walkways.py                 The walkable floor, the door, each seat's approach, the CTO's office, the standing spots
    markers.py                  All of it as glTF empties for the Godot scene
    shell.py, overlaps.py       The cutaway shell and its entrance door, and the check that no two of its parts overlap
    showcase.py                 The scale check's and the catalogue's layouts
    contact_proof.py            Every seat's soles on its floor, its thighs on its seat's cushion, and a workstation's hands on its keys, in every seated clip, on every frame
    figure.py, figure_motion.py, rig.py   The 6.5-head figure, its walk, idle and raised hand
    seated_pose.py, seated_rest.py, clips.py   Its seated clips, solved against the keyboard and the thighs, and which seat plays which
    occlusion.py, meshes.py, materials.py, palette.py, gltf.py
  sources/character.blend, furniture.blend
scripts/godot/
  office3d.ts                   npm run godot:office3d: the proof, the checks, the live run, the screenshots and the budget
  office3dExpectations.ts       What the checks hold the scenes to
  office3dLive.ts               The live run: agents sent through the page's /ws, what the office draws for them, the frame time
  office3dLiveExpectations.ts   What the live office must show, from the layout and the manifest on their own
  office3dOcclusion.ts          The occlusion check's pixel work: who covers whom in each case, what it must show, the panels
  gridProof.ts                  The proof's pixel classification and panels
server/src/godotLaunchPage.ts   The page with its launch arguments filled in, the connections HUD for a tokened page, and its encoding
server/src/connectionsHudFiles.ts   The connections HUD's script and stylesheets, from the webview build's manifest
webview-ui/src/connectionsHud.tsx   The webview build's second entry: the connections HUD alone, over the export's canvas
```

## Camera

`OfficeCamera3D` is an orthographic `Camera3D` on the office manifest's projection. One world unit is one tile. Grid `(col, row)` at a height is Godot `(col, height, row)`.

| Parameter   | Value                                                                                                                                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projection  | orthographic, `keep_aspect = KEEP_HEIGHT`                                                                                                                                                                                          |
| Azimuth     | 45°, on the +col +row side, looking toward -col -row                                                                                                                                                                               |
| Elevation   | 30° (`rotation = (-30°, 45°, 0)`, Euler YXZ)                                                                                                                                                                                       |
| Frame       | the project's fixed 640 × 360 in the camera's px, drawn by the office scene at the window's own resolution ([Render resolution](#render-resolution))                                                                               |
| Zoom        | whole steps 1 to 4                                                                                                                                                                                                                 |
| Image plane | 32 · zoom / √2 px per unit: 22.627 at zoom 1, 67.882 at zoom 3                                                                                                                                                                     |
| `size`      | 360 / (32 · zoom / √2) units of height: 15.910 at zoom 1, 7.955 at 2, 5.303 at 3, 3.977 at 4                                                                                                                                       |
| Floor tile  | 32 × 16 diamond at zoom 1, 96 × 48 at zoom 3: screen x = 16 · zoom · (col - row), y = 8 · zoom · (col + row)                                                                                                                       |
| Height      | cos 30° · 22.627 = 19.596 px per unit at zoom 1                                                                                                                                                                                    |
| Distance    | `fit` puts the camera 1 unit behind the room's nearest corner along the view axis, `near` 0.5 and `far` 1 unit past its farthest corner, so a layout of any size is drawn whole. 40 units back before a fit, as in the proof scene |
| Pixel snap  | the world origin always lands on a pixel corner (`origin_px`), so every tile corner does too                                                                                                                                       |

A unit square seen from elevation _e_ is sin _e_ times as tall as it is wide on screen, so a 2:1 diamond needs sin _e_ = ½: 30°. 26.565° (atan ½) is the slope of the diamond's edges on screen, not the elevation, and draws a tile 32 × 14.3.

On load the camera takes the largest whole zoom at which every corner of every mesh's bounds fits the frame, centred, as the 2D camera fits the office. The default layout is 581 × 334 px at zoom 1 (its 22 + 16 tiles across less the walls' backs, its 1.99 m walls and 0.25 m slab up and down), so it fits only at zoom 1. A wheel gesture zooms one step around the cursor, gestures being wheel events less than 150 ms apart as in the 2D scene. There is no pan yet.

## Render resolution

The project's window settings are the 2D office's: a fixed 640 × 360 viewport scaled to the window by whole numbers, no antialiasing, so its pixel art stays pixel-exact. Drawn that way, the 3D office is rasterised at 640 × 360 and scaled up, its edges stair-stepped and its thin parts (partition frames, chair legs, faces) broken. On its first frame `office3d.gd` switches its own window to `canvas_items` stretch, scaled by any factor, with 4× MSAA. The viewport's visible rectangle stays the 640 × 360 frame, so the camera still fits the office at zoom 1 of it and the wheel, the scene hooks and the check keep their numbers, while the 3D scene is rasterised at the window's pixels: in a 1920 × 1080 window each frame pixel is 3 × 3 window pixels, the density, framing and MSAA of direction B's reference render ([style-b.md](style-b.md)). Hosted in another viewport (`style_b/office_view.tscn`, which captures that render), it keeps the host's size and MSAA. The 2D office, the proof scene, the scale check and the catalogue keep the project's settings.

![The 3D office in the web export, in a 1920 × 1080 Chromium page](../media/art-direction/style-b-live.png)

Measured on the export served with `TERRARIUM_GODOT_SCENE=office3d`, in a 1920 × 1080 Chromium page on Intel Iris Xe (ANGLE over Mesa, a 144 Hz display), three page loads each, the median of 300 frame intervals per load:

|                              |                           Median frame | 95th percentile |
| ---------------------------- | -------------------------------------: | --------------: |
| 640 × 360 scaled up, no MSAA | 27.7, 20.9 and 20.9 ms, median 20.9 ms |         34.8 ms |
| Window pixels, 4× MSAA       | 27.8, 27.8 and 27.8 ms, median 27.8 ms |         41.6 ms |

Frames land on the display's 6.9 ms vsync, so the change costs one more vsync interval a frame on this GPU, about 48 to 36 frames a second. At a device pixel ratio of 2 (a 3 840 × 2 160 canvas) the median stays 27.7 ms: four times the pixels add no measurable frame time. A page of another shape is letterboxed to the 640 × 360 frame and scaled by any factor (1.875 in a 1200 × 900 page), the camera still at zoom 1. The image is the page's own screenshot: its mean colour matches the reference's within 0.1 of 255 on every channel, and 95.6 % of its pixels are within 16 of the reference's, the rest being the walker and the typing hands, frozen in the reference and live in the page.

## Projection proof

`npm run godot:office3d` (after `npm run build` and `npm run godot:export`) opens the export in Chromium with its launch arguments replaced by `--scene=grid_proof3d --zoom=<z> --elevation=<e>`, once for every zoom the camera offers. The proof scene lays a 3 × 3 checker of unit tiles, unlit, and aims `OfficeCamera3D` so the top vertex of tile (0, 0) sits on a pixel corner with the checker centred. For each of the 640 × 360 frame pixels the script requires one uniform 2 × 2 block on the 1280 × 720 canvas, classifies it as background, light or dark tile from the render, and from the office's own projection at the pixel's centre (no centre lies on a diamond edge: the edges cross pixel columns at quarter-pixel heights). Any mismatch at 30° fails the run, so no zoom puts a tile off its grid. The scene publishes the camera's zoom range with its view, and a zoom in that range the script does not prove, or one the camera clamps to another, fails the run too.

| Elevation | Zoom | Tile       | Pixels compared | Mismatched |
| --------- | ---- | ---------- | --------------: | ---------: |
| 30°       | 1    | 32 × 16    |         230 400 |      **0** |
| 30°       | 2    | 64 × 32    |         230 400 |      **0** |
| 30°       | 3    | 96 × 48    |         230 400 |      **0** |
| 30°       | 4    | 128 × 64   |         230 400 |      **0** |
| 26.565°   | 1    | 32 × 14.3  |         230 400 |        874 |
| 26.565°   | 2    | 64 × 28.6  |         230 400 |      3 466 |
| 26.565°   | 3    | 96 × 42.9  |         230 400 |      7 816 |
| 26.565°   | 4    | 128 × 57.2 |         230 400 |     13 874 |

![The checker at 30° (top) and 26.565° (bottom), zoom 1 to 4 (left to right), mismatched pixels in magenta, the 32 × 16 grid in red](img/office3d-grid-proof.png)

The renders are the web export's own, in GL Compatibility on WebGL2, through the same camera code the office uses.

## Scale

One tile is one metre. At the camera's 19.6 px per unit of height that keeps the 2D office's proportions where they are realistic: its 32 px worker stands 1.63 m and its 40 px back walls 2.04 m. A tile-sized seat, desk tile and walkway are each a metre, and the room is 22 × 16 m.

The manifest's heights are the 2D art's, in screen px, and the art is a cartoon: a chair seat at 6 px is half a desk's 12 px, which no office is. No single factor turns 6 px into a 0.45 m seat and 12 px into a 0.75 m desk, so every height the manifest gives goes through one straight line instead, the one closest (least squares) to three ergonomic anchors at the heights the manifest gives those items: a chair seat (`seatZ` 6 px, 0.45 m), a desk top (`DESK` `heightZ` 12 px, 0.75 m) and a monitor's top on that desk (`PC` `heightZ` 27 px, 1.40 m). The line is **height = 0.1936 m + 0.04487 m per px** (`units.py`, fitted from the anchors at import). Every item keeps its manifest height's order and spacing, and a changed height moves its model.

| Manifest height                              |  px | Metres |
| -------------------------------------------- | --: | -----: |
| Chair, bench and stool seats (`seatZ`)       |   6 |  0.463 |
| Coffee table                                 |   7 |  0.508 |
| Desk, executive desk, meeting and café table |  12 |  0.732 |
| Kitchen counter, sofa back, bin              |  17 |  0.956 |
| Task chair back                              |  18 |  1.001 |
| Monitor top (on a desk)                      |  27 |  1.405 |
| Glass partition (`glassHeight`)              |  30 |  1.540 |
| Back wall (`solidHeight`)                    |  40 |  1.988 |
| Large plant                                  |  42 |  2.078 |
| Tall bookcase                                |  45 |  2.213 |

A surface item's `heightZ` includes the desk top the 2D art draws it on (the `DESK`'s 12 px), so its own height is the line's slope times the difference: a monitor 0.673 m from the foot of its stand to its top, standing on whatever is under it (0.732 m on a desk, 0.956 m on the kitchen counter). The worker is not in the manifest: it stands 1.74 m to the top of its hair, the 6.5-head figure of [style-b.md](style-b.md#cast). The partitions stand the full wall height, not `glassHeight` (style-b.md).

![A worker beside a desk with its monitor and a task chair, every height measured from the meshes and labelled, a measuring rod banded every 10 cm beside them](img/office3d-scale.png)

The scale check scene (`scale_check3d`) stands a worker beside the scale layout Blender builds from the manifest (a `DESK` with a `PC` on it, on and lit, and a `CUSHIONED_CHAIR`, on a patch of office floor) and measures the meshes as the export draws them: the top of the worker's bounds, the desk's bounds, the top of the monitor's bounds, and the chair's seat where a plumb line dropped through its seat point (the chair's centre drawn `seat_pull_m` toward its desk, as its extras say) first meets one of its triangles. The labels in the screenshot are those measurements, drawn by the scene, and `npm run godot:office3d` fails if one falls outside its range:

| Measured in the export    | Target                         | Measured   |
| ------------------------- | ------------------------------ | ---------- |
| Worker                    | about 1.7 m                    | **1.74 m** |
| Desk width                | its two tiles less 2 cm an end | **1.96 m** |
| Desk height               | about 0.75 m                   | **0.73 m** |
| Chair seat                | 0.45 m                         | **0.46 m** |
| Monitor top off the floor | about 1.4 m                    | **1.41 m** |

The check's ranges are 1.6 to 1.8 m, 1.9 to 2.0 m, 0.70 to 0.80 m, 0.42 to 0.48 m and 1.3 to 1.5 m. The desk is the two-seat `DESK` of two tiles: direction B's desks fill their footprints but 2 cm at each end, so desks placed end to end read as one run.

## Furniture from the manifest

`build.py`'s `furniture` stage builds every item of `assets/office-manifest.json` from the manifest alone. An archetype is a family modelled by hand in code (a desk, a swivel chair, a potted snake plant), in direction B's grammar ([style-b.md](style-b.md)), and the item it builds is sized and set up by the item's manifest entry:

| Manifest field    | What it sets                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `footprint`       | The model's width and depth, in its `front` orientation                                                                                                                                |
| `heightZ`         | Its top, through the height line: above the floor for floor and wall items, above the surface under it for surface items                                                               |
| `seatZ`           | The seat surface, where the scene seats a sitter                                                                                                                                       |
| `occlusionSplitZ` | Where a seat's back and arms rise from (the seat, when the manifest gives none). In 3D depth resolves what the 2D art splits a chair's sprite for, so the split marks the back instead |
| `placement`       | Floor items stand on the floor, surface items on the top of the desk-category item under them, wall items hang on the face of the wall tile they are placed on                         |
| `variants`        | Each orientation turns the model about its origin (front 0°, right 90°, back 180°, left -90°), and each state is a part of the model only that state shows                             |
| `category`        | Which items are desks: their tiles are the surfaces surface items stand on and the tiles a sitter without an orientation faces                                                         |

Every model faces -Y in Blender (the office's +row), the way its `front` variant faces. A floor or surface item's origin is the centre of its footprint, a wall item's the foot of the wall face it hangs on.

| Archetype (`archetypes/`)                  | Items                                                                 |
| ------------------------------------------ | --------------------------------------------------------------------- |
| desk                                       | `DESK`                                                                |
| executive desk                             | `EXEC_DESK`                                                           |
| table                                      | `MEETING_TABLE`, `COFFEE_TABLE`                                       |
| round table                                | `SMALL_TABLE`                                                         |
| counter                                    | `KITCHEN_COUNTER`                                                     |
| monitor and keyboard                       | `PC` (screen lit `on`, dark `off`)                                    |
| coffee machine                             | `COFFEE_MACHINE` (LED and steam `on`)                                 |
| wall screen                                | `WALL_TV` (bar chart `on`)                                            |
| task chair                                 | `CUSHIONED_CHAIR`                                                     |
| executive chair                            | `EXEC_CHAIR`                                                          |
| wooden chair                               | `WOODEN_CHAIR`                                                        |
| sofa                                       | `SOFA`                                                                |
| upholstered bench                          | `CUSHIONED_BENCH`                                                     |
| wooden bench                               | `WOODEN_BENCH`                                                        |
| stool                                      | `STOOL`                                                               |
| grass, snake plant, tree, cactus, vase     | `PLANT`, `PLANT_2`, `LARGE_PLANT`, `CACTUS`, `POT`                    |
| planter                                    | `RUG_PLANT`                                                           |
| hanging plant                              | `HANGING_PLANT`                                                       |
| bin, mug, fridge, water cooler, floor lamp | `BIN`, `COFFEE`, `FRIDGE`, `WATER_COOLER`, `FLOOR_LAMP`               |
| bookshelf                                  | `BOOKSHELF`, `DOUBLE_BOOKSHELF` (as many shelves as the height holds) |
| clock                                      | `CLOCK`                                                               |
| painting                                   | `SMALL_PAINTING`, `SMALL_PAINTING_2`, `LARGE_PAINTING`                |
| whiteboard                                 | `WHITEBOARD`                                                          |
| kanban board                               | `KANBAN_BOARD` (a column of notes per tile)                           |
| sign                                       | `CTO_SIGN`                                                            |
| wall shelf                                 | `WALL_SHELF`                                                          |

`ARCHETYPES` maps every item id to its archetype, and the build stops when a manifest item has none or an entry names an item the manifest lacks: a missing item is no office at all. Items sharing an archetype differ by their manifest entries (the bookshelf's shelves follow its height, the kanban board's columns its footprint), and colours that differ from one painting or bookshelf to the next are picked from the accent palette by a hash of the item's id, the same on every build.

The library is exported as **one `furniture.glb`**, a root per item, rather than a file per archetype. Godot reads it with one `GLTFDocument` parse (about 100 ms) and copies a root wherever a room places the item, the copies sharing their meshes, and the items share the palette's materials across the whole library. Each root carries glTF extras (item, category, placement, footprint, height in metres, seat height, how far a chair's seat stands drawn up toward what it faces, states, orientations), which Godot reads as node metadata, and each state part says its state. One root is a prop, not a manifest item: the laptop a worker types on at a table with no PC (`props.py`), modelled round the keyboard numbers of the desk pose.

![Every item of the manifest once, in the catalogue scene](img/office3d-catalogue.png)

The catalogue scene (`catalogue3d`) shows all 38 items: Blender builds its layout from the manifest (wall items on the two back walls, floor items a tile apart in manifest order, each surface item on the next free tile of a desk), and the check requires every item of the manifest to be placed once, draw triangles and land inside the frame.

## The office from the layout

`build.py`'s `room` stage reads the layout the server would serve (the highest `default-layout-<N>.json`, or `--layout <path>`), the same file the 2D client draws, and exports the shell with an empty for everything the layout puts somewhere, its glTF extras saying what:

- **`Place-<uid>`**, one per furniture placement (92 in the default layout), at the point the item's model goes and turned to its variant's orientation, carrying uid, frame, item, orientation, state, col and row. `OfficeRoom3D` copies the item's model from the library there, showing the placement's state, and the live office turns a PC on while the agent seated at it works, as the current client does. An item whose whole footprint is carpet stands on the rug's top, 14 mm up.
- **`Seat-<id>`**, one per seat (33), at the sitter's root and turned to its facing, carrying its cell, the pose (`desk` or `lounge`), the keyboard's centre (a workstation's only), the layout area its tile is in, whether it is reserved and the tile it is sat down on from. The seats follow the current client's rule: one on every footprint tile of every item the manifest gives a seat height, named after the item's uid (uid, then uid:1, uid:2…), facing the item's orientation, else the first neighbouring desk tile (up, down, left, right), else down. The root is on the floor (or the rug) under the seat cushion: a drawn-up chair's tile centre moved `seat_pull_m` toward what it faces, any other seat's tile centre. `sitters.py` picks the pose ([style-b.md](style-b.md#seated-on-every-seat)).
- **`Prop-<id>`**, one per laptop (12), on the table of each workstation with no PC, where its sitter types.
- **`Door`**, on the wall tile the entrance stands on, carrying that tile and the floor tile in front of it.
- **`Walkways`**, the grid of walkable tiles as rows of `#` and `.`, and the standing spots in order.

`walkways.py` plans the floor characters walk, the same in Blender and Godot:

- **Walkable.** A floor tile no floor item stands on (wall items hang above the floor, surface items stand on a desk), in the largest region of such tiles that steps connect. A step goes to any of the eight neighbours, a diagonal one only when both tiles beside it are walkable, so no step cuts a corner of furniture. The default layout has 198.
- **The door.** A closed oak door on a solid wall tile that no wall item hangs on, framed by solid wall on both sides, opening onto free floor outside the CTO's office: of those, the one from which the walks to every agent seat are shortest in total. In the default layout that is the left wall's tile (0, 7), opening onto (1, 7). `shell.py` cuts the baseboard for it and stands the door, its casing and its handle on the wall's face.
- **Approaches.** A seat is sat down on from the walkable neighbour behind it, else beside it, else in front of it, else diagonally behind it. Every one of the 28 agent seats has one.
- **Reserved seats.** The seats of the CTO's office, every floor tile the first executive chair reaches without stepping through a doorway (a gap of at most two tiles in a wall line), as the current client bounds it: `office-45`, `office-48`, `office-49`, `office-56` and `office-56:1`. No agent is given one.
- **Standing spots.** Walkable tiles no seat is approached from, outside the CTO's office and every doorway, nearest the door first: 130 in the default layout.

Before it exports, the stage proves every seat's contacts on the placed meshes (`contact_proof.py`) in every clip its pose plays, and stops the build if one hand misses its keys or one sole its floor by more than 0.02 mm on any frame, or the thighs do not sink the seated pose's 8 mm into the cushion of the item the seat is on, within the same 0.02 mm, measured by a plumb line onto that item's placed mesh under every vertex of the thighs over the cushion. Every seat measures 8.002 to 8.004 mm on every frame, so no sitter hovers over its seat.

`npm run godot:office3d` holds the office to the layout: every placement's frame, item, orientation, state and cell against the layout and the manifest, and its model's turn against its orientation, and every seat against the current client's `layoutToSeats` (id, cell, facing), its marker's turn against its facing, its item's seat height in the library (inside the scale check's range), its pose (a workstation exactly when a desk-height top with a PC or a laptop is in front of a drawn-up chair), and whether it is reserved, against the current client's rule.

Only layout version 1, revision 3 is read: the 2D client's migrations of older layouts are not ported. The layout is read when the models are built, not at run time: a different `layout.json` needs `build.py -- --stages room --layout <path>` and a new export.

## Room shell

`shell.py` builds the cutaway shell of any rectangular layout, the walls and partitions derived from the layout's wall tiles, as [style-b.md](style-b.md#geometry) draws them:

- **Floor and slab.** Walnut planks a tile wide and 8 mm apart, the slab's top showing through the seams, cut every 30 cm only within 35 cm of whatever stands on the floor, a wall or a partition. The slab is 25 cm deep and shows its brown edge under the open +row and +col sides.
- **Walls.** A 15 cm mint wall on the room side of every wall tile the floor ends against at -row or -col, 1.99 m tall, cut on its room face every 25 cm in 9 bands for the occlusion, and a 10 cm lavender baseboard along it, broken where a partition meets it.
- **Glass partitions.** Every other wall tile, full wall height: 5 cm posts on every tile edge, an 8 cm base rail, a 5 cm top rail, 12 mm panes with two white streaks each. A partition runs along cols when a wall neighbours it left or right, along rows when one does above or below, a post standing at each junction, and every floor gap in a partition's line is an open doorway.
- **Rugs.** Each group of the layout's carpet tiles, inset 8 cm, 14 mm thick: a teal base under a cream plate 14 cm in from its edge.

`overlaps.py` checks the shell before it is baked: every part (a box or a quad, its own island of vertices) against every other, and the build stops when two share any volume. The default layout, the scale layout and the catalogue all measure **0 overlapping parts** among their walls, baseboards, partition frames, panes and rugs.

## Materials and light

The project renders with GL Compatibility, the only renderer the web export runs, so there is no SSAO, no Forward+ lighting and no post-process. The recipe keeps to what WebGL2 draws the same everywhere:

- **Materials.** Blender writes one Principled material per colour (roughness 1, metallic 0, specular 0), which the glTF carries as a base colour. `GltfModel` turns each into a `StandardMaterial3D` with Lambert diffuse, specular disabled, roughness 1, metallic 0, and the vertex colours (the baked occlusion) multiplied into the albedo. A glowing part (a lit screen, an LED, a lamp's bulb) emits its colour over a black base, so light never brightens it past itself. The glass panes and their streaks are the room's only translucent materials: a character fading in or out dissolves instead ([Occlusion](#occlusion)). No model has a texture.
- **Palette** (`palette.py`), direction B's, every role named once ([style-b.md](style-b.md#palette)).
- **Light.** `OfficeLight3D`: one `DirectionalLight3D` from the viewer's front left (horizontal (0.5, 0.87) toward +col +row), 45° high, energy 0.35, and a white ambient at 0.75, linear tone mapping, the reference's pale backdrop behind the cutaway. Tops and faces turned to +row come out near their palette colour, faces turned to +col at about 0.87 of it. It casts no shadow: in Godot 4.7.2's Compatibility renderer a shadowed directional light is added twice once the ambient light is not black, which doubled the office's brightness in the web export. B bakes no sun's shadow either.

### Ambient occlusion, baked

Every model's occlusion is baked in Blender by Cycles on the CPU, seed 0, 256 samples, into a byte colour attribute the glTF carries as `COLOR_0`, so a bake repeats bit for bit on one machine:

| What                | AO distance | AO strength | Occluders while baking                                  |
| ------------------- | ----------: | ----------: | ------------------------------------------------------- |
| The room shell      |      0.35 m |        0.65 | every item and laptop of the layout in its placed state |
| Each furniture item |      0.35 m |        0.65 | itself, a floor under it, a wall behind a wall item     |
| The worker          |      0.15 m |        0.40 | itself in its rest pose, a floor under it               |

light = 1 - strength × (1 - occlusion). Each item is baked alone, 6 m from the next, because the scene turns it to four orientations and its occlusion must turn with it. The floor under an item holds the item's contact shadow, since the room is baked with every item where it stands. The glass panes stay out of every bake (`hide_render`), so they neither occlude nor shadow.

## The character

Direction B's figure at 6.5 heads, 1.74 m to the top of its hair, bevelled boxes in the palette ([style-b.md](style-b.md#cast)), on a 16-bone skeleton (root, hips, spine, head, each side's upper arm, forearm, hand, thigh, shin and foot), every part following exactly one bone with full weight, so nothing stretches.

- **Two bodies.** The skeleton carries two skinned meshes. The near body is the figure as modelled, 1 896 triangles. The far body, 536 triangles, is the same parts built coarser (`figure.FAR`): the chamfers under 3 cm left out, the head's, the hair's and the chest's kept in one segment so the silhouette keeps its rounding, the joint balls plain icosahedrons, every part at its near extent. `OfficeLive3D` draws every character with the far body below zoom 2, where the figure stands about 34 px tall in the 640 × 360 frame and a centimetre is a fifth of a frame pixel (three fifths of a window pixel in a 1920 × 1080 window, [Render resolution](#render-resolution)), and with the near body from zoom 2 on. The contact proof holds the near body. The far body's hands and soles are the same boxes without their 1 and 2 cm chamfers, so where they meet the keys or the floor it differs by a few millimetres, a twentieth of a frame pixel where it is drawn.

- **Clips.** Seven loops, keyed on every frame at 40 fps from periodic functions of the cycle's phase, so the last frame equals the first and no loop has a seam:

  | Clip             | Length | Pose                                                                                                          |
  | ---------------- | -----: | ------------------------------------------------------------------------------------------------------------- |
  | `walk`           |  0.8 s | standing, the soles on the floor on every frame                                                               |
  | `idle`           |    2 s | standing, breathing                                                                                           |
  | `raise_hand`     |  1.2 s | standing, breathing, the right arm raised and swaying out and in                                              |
  | `type`           |  1.2 s | seated at the keyboard, the hands typing on its keys                                                          |
  | `read`           |  2.4 s | seated at the keyboard, the hands resting on its keys, the head scanning the screen                           |
  | `sit`            |  2.4 s | seated upright, breathing, the hands resting on the thighs                                                    |
  | `sit_raise_hand` |  1.2 s | seated upright, the right arm raised over the head, its hand swaying side to side, the left hand on its thigh |

  `seated_pose.py` solves `type` and `read` against the keyboard, `seated_rest.py` solves `sit` and `sit_raise_hand` against the thighs, the root on the floor under the seat cushion. No clip moves or turns the root: the scene does.

- **Eight directions.** `Character3D` walks a route of tiles, each step to one of the eight neighbours, at the ground one `walk` cycle covers (the root's extras say how far), so the feet do not slide. It faces each step (yaw `atan2(dcol, drow)`, +row being the model's front), turning its body at 540° a second rather than snapping, and cross-fades its clips over 0.2 s, the clip under way left where it is. A new facing never restarts or pops the clip.
- **Sitting down and standing up.** From the tile its seat is approached from, the root slides onto the seat's root in 0.6 s, turning to the seat's facing, while the clip cross-fades into the seated one, and standing up does the reverse, so a character never jumps onto or off a seat.
- **Outfits.** Eight, from the root's extras: each recolours the shirt, hair and skin. `Character3D.outfits_of` builds one mesh per outfit and body once, the body's six colours merged into one surface with each part's colour multiplied into the occlusion in its vertex colours, so every character is one draw and characters in one outfit share their meshes. The light falls on it exactly as on the figure's own materials: the colours are kept in sRGB in the vertices so the dark shoes and hair keep their shades in 8 bits.

## Live agents

`office3d.gd` opens `/ws` once the office's first frame is drawn, so the handshake never delays it, and hands every message to `OfficeLive3D` and `OfficeOverlays3D`. `AgentRoster`, the 2D office's, turns the messages into agents. The 3D office draws the agents of every floor in its one room, whatever their `machineId`: it is the whole office, not one floor of the current client's building. The server often runs where no agent does, as the Docker image does, reaching every agent through an SSH connection, so every agent is on a connection's floor and the server's own floor alone would leave the room empty.

### Boot

The page's `/ws` handshake leaves the assets out: `OfficeFeed` sends `webviewReady` with `includeAssets: false`, so the 6.4 MB of sprite and furniture hex strings the server sends the current client first, which the Godot client never reads, do not come ahead of `existingAgents`. With them, the deployed office drew its roster 8 to 24 s after its socket opened, later in a larger window and with more else for the browser to draw, since it takes the frames in more slowly the more it spends drawing (14.4 s in a 1600 × 1000 window and 24.0 s in a 2400 × 1500 one with the pixel client open beside it). A capture taken before that showed every chair empty. Without them the snapshot comes 460 bytes in and lands 0.33 to 0.44 s after the socket opens, at either size.

The boot ends when the first snapshot is drawn: `OfficeLive3D` draws it the moment it is applied, its agents on their seats, and `office3d.gd` logs `[Godot] office3d boot: N agents applied, M characters spawned`, sets `window.__terrariumOffice3dBoot` to `{ appliedAgents, spawnedCharacters }` and marks `terrarium:office3d-roster` on the page's performance timeline. M is below N only when every seat and standing spot is taken. Anything that captures or measures the live office waits for that mark rather than a delay: how long the page takes to reach it depends on the machine, what it draws then does not. `OfficeFeed` processes before every other node, so the office draws in the same frame whatever the feed applied, and never ends a frame with fewer characters than its roster holds.

### Seats

`AgentSeating3D` gives an agent that joins a seat by the current client's rule, over the 3D room's own seats:

1. its saved seat when that is free, unless it is a lounge seat while a workstation is free,
2. else a free workstation,
3. else a free lounge seat,

at each step preferring a seat in one of the agent's areas, then one in no area, then any, at random among those (seeded, so a capture is the same on every run). A **workstation** is a seat with a keyboard before it, a PC's or a laptop's, so no agent at work ever sits on a sofa or a stool. The CTO's office is the CTO's: its five seats are never given. In the default layout that leaves 28 agent seats, 22 workstations (12 at a PC, 10 at a laptop) and 6 lounge seats.

**Overflow.** With every seat taken, an agent stands on the first free standing spot, nearest the door first: a lobby by the door, idling or raising its hand. The 130 spots of the default layout hold far more agents than a few machines run. When a seat frees, an agent at work on a lounge seat or a standing spot moves to it if it is a workstation, and a standing agent takes any seat: both walk there. The office is never given a second room for overflow.

**Desks belong to whoever is working them**, as the current client hands them out. An agent at work on a lounge seat or a standing spot, with no workstation free, takes the workstation of an agent that is done or waits for input (never one at work or asking for a permission), and that agent moves to the seat or spot it leaves, or to a lounge seat still free: both stand up and walk there. Agents at work are moved first, so an agent that needs no keyboard never takes a workstation one at work is about to. This holds from the first snapshot on: the activity the server replays after it arrives a moment later, so an agent at work the snapshot put on a lounge seat walks to a workstation as soon as the page knows the others are done.

### Coming and going

An agent that joins comes in at the door: its character appears 0.3 m in front of the door's face, fades in over 0.4 s facing into the room (dissolving, so it still hides and is hidden by depth: [Occlusion](#occlusion)), walks the A\* route of `OfficeWalkways3D` to the tile its seat is approached from (or to its standing spot), and sits down. An agent that leaves stands up, walks back to the tile in front of the door and fades out there. The agents of the first snapshot after the page opens were in the office before it was drawn, so they appear on their seats at once. A workstation's PC is on while its agent sits at it at work, and back in the state the layout places it in otherwise, as the current client turns on what an agent at work faces.

### What a character plays

| What the agent does                   | At a workstation | On a lounge seat | Standing     |
| ------------------------------------- | ---------------- | ---------------- | ------------ |
| runs a tool, or writes                | `type`           | `sit`            | `idle`       |
| runs a tool its module reads with     | `read`           | `sit`            | `idle`       |
| waits for a permission                | `sit_raise_hand` | `sit_raise_hand` | `raise_hand` |
| is done, or waits for input           | `sit`            | `sit`            | `idle`       |
| is on its way to its seat or the door | `walk`           | `walk`           | `walk`       |

A character changes clip by cross-fading over 0.2 s, and starts its loops a golden-ratio step further into a 2.4 s cycle than the last character spawned, so a full office does not move in step.

### Overlays

`OfficeOverlays3D` draws, in a canvas layer over the room, the 2D office's own overlays: each character's status badge, its speech bubble when one is up, the label of the character under the pointer (the same `AgentLabel`), and one coffee-bean jar per quota meter (the same `QuotaJars`) standing 2 px over the coffee machine's top. Each frame, it projects the top of each character's hair (wherever the clip has put the head) and the machine's top through the camera, and places the overlays where the 2D office places them over a 32 px figure: the bubble's bottom 4 px over the head, the badge's centre 13 px to its right, the label's bottom 12 px over it, all scaled by the zoom with the badge and bubble sprites, as the 2D office scales them. The label and the jars keep their size in frame px at every zoom. They always face the viewer, because they are drawn in screen space.

**Clamping.** Every overlay slides along each axis only as far as keeps it whole in the frame (the 2D overlays' rule for the label, applied to all of them): a badge, a bubble or a label never leaves the frame, a character's off it included, and one that fits needs no slide.

### Checked

`npm run godot:office3d` drives the live office through the page's own `/ws`, the server's messages passed through a proxy that adds the check's agents, and holds it, from the layout and the manifest on their own (`office3dLiveExpectations.ts`), to the steps below. Every read of the office in every step fails the run if it draws fewer characters than the roster it received.

- **Boot.** On a server of its own whose omp sessions already hold the production roster's shape (twenty-four agents, every one done but the last) before the page opens: no asset message reaches the page, the boot record counts all twenty-four applied and spawned, and once settled the one at work types at a workstation and every other rests.
- **Seating.** Twenty agents, every other one on another machine's floor, come in at the door, each step of each trail to a walkable neighbour (a diagonal one past two walkable tiles), the first from the tile in front of the door, the last on the tile its seat is approached from, each seated on a workstation, playing `type`, its PC on.
- **Activities.** One agent reads, one waits for a permission, one is done and one waits for input: each character plays the table's clip on its seat and shows the current client's badge and bubble.
- **Overflow.** Agents join until every seat is taken and two more: the last workstations, then the lounge seats, where an agent at work sits and never types, then the standing spots by the door, in order. The agent that is done and the one that waits for input hand their workstations to two of them, each typing once seated, and sit or stand where those were, resting. No agent at work is then away from a keyboard while one not active holds a workstation.
- **Leaving.** An agent at a workstation leaves: its character walks out at the door and fades, an agent at work moves from a lounge seat to the freed workstation and a standing one takes the freed lounge seat.
- **Overlays and bodies.** Quota meters stand as jars on the coffee machine, a hovered character shows its label, and wheeled in to the frame's corner, where most characters are off the frame, no badge, bubble, label or jar leaves it. Every character is drawn with its far body at the fitted view and with its near one wheeled in.
- **Every seat posed.** Every seat a workstation exactly when a drawn-up chair faces a desk-height top with a PC facing it or a laptop on it, its keyboard that PC's or that laptop's, and every other seat a lounge seat with nothing to type on.

Then every agent leaves and the office is empty again. No seat is held twice, none in the CTO's office, and a workstation's PC is on exactly while its agent sits at it at work, at every step.

## Occlusion

What covers what in the 3D office is decided by the depth buffer, pixel by pixel: no draw order, sort key or render priority is authored anywhere in it, and the renderer sorts nothing but the glass. Its furniture has real volume, built by archetype from the manifest, a chair's back rising from the manifest's `occlusionSplitZ` ([Furniture from the manifest](#furniture-from-the-manifest)), so a chair's back stands in front of a worker sitting in it while its seat is behind them, which a draw order computed from footprints cannot say. Every surface but the glass is opaque and writes depth:

- **The glass.** The partitions' panes and streaks are translucent, by design. They are drawn after everything opaque, tested against its depth, and write none themselves, so whatever stands behind a pane shows through it and whatever stands in front hides it. They are the only surfaces drawn blended, and the only ones the renderer sorts, back to front.
- **A fading character.** A character fading in or out at the door stays opaque: `Character3D` draws each body with a copy of its outfit's material cut by noise (alpha scissor), so every fragment is drawn whole or not at all and the body keeps writing depth. A translucent body would show its far limbs through its near ones, and the renderer would sort it against the glass. The noise is a white 64 × 64 texture whose alpha is random (seeded), read in the body's own space by triplanar mapping, so it moves with the body, and a fragment whose noise is under 1 - opacity is cut. Godot 4.7.2's Compatibility renderer ignores `TRANSPARENCY_ALPHA_HASH`, the stock way to do this (its scene shader declares the hash scale but never cuts a fragment), so the cut is built from alpha scissor, which it honours.

`npm run godot:office3d` checks the office as it loads: before any agent comes in, `SceneStats3D.depth_bypasses` lists every mesh with a sorting offset or sorted other than by its bounds' centre, and every surface with a render priority, without the depth test or writing no depth while opaque, and every surface drawn blended. The office must list none of the first and only `partition_glass` and `partition_highlights` of the second. Its empty frame, drawn at the window's pixels with 4× MSAA as the office always is, must also be the same, byte for byte, on all three page loads of the run (the office's and the two frame-time browsers').

### The occlusion check

The occlusion check scene (`occlusion_check3d`) stands a worker beside, on and around the furniture of the library, through `OfficeCamera3D` at zoom 3, and draws each case three times: as the office draws it, the worker alone in white, and the worker with the furniture in four flat, unlit colours that tell, for every pixel the furniture covers, whether it is the item's seat or anything lower, or what rises above the seat (its back and arms), and whether that part is nearer the camera than the worker's root or farther. `office3dOcclusion.ts` reads from those pixels alone which of the worker's pixels each part hides, and holds every case to what the depth buffer must show. It loads the scene twice.

| Case                                                                                                                                 | Cases | Must show                                                                                                    | Measured                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------ | ----: | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Standing diagonally behind each seat of every chair with a back (the task, executive and wooden chairs, the sofa), every orientation |    20 | The chair's back hides part of the worker                                                                    | **27 px** at the least                                                          |
| Standing diagonally in front of each of those seats                                                                                  |    20 | Nothing hides the worker                                                                                     | **0 px**                                                                        |
| Either                                                                                                                               |    40 | Nothing of the chair farther from the camera than the worker hides it                                        | **0 px**                                                                        |
| Seated, playing `sit`, facing away from the camera on a chair with a back                                                            |    10 | The back hides part of the sitter                                                                            | **241 px** at the least                                                         |
| Seated facing the camera, on every chair (the task, executive and wooden chairs, the sofa, both benches, the stool)                  |    19 | Nothing of the chair behind the sitter's root hides it                                                       | **0 px**                                                                        |
| Walking around a desk with a PC on it, from diagonally behind the PC to in front of the desk, a tenth of a tile a step               |    61 | Hidden at the start, whole at the end, and no step flipping more than a quarter of the most it hides at once | 588 px hidden at the start, **0** from step 24 on, **0 px** flipped in any step |
| Half dissolved in front of a task chair                                                                                              |     1 | Part of it kept                                                                                              | **60.1 %** of its pixels                                                        |
| Every flat render of every case                                                                                                      |   132 | Only the flat colours: nothing blended, no fringe around any edge                                            | **0 px** in another colour                                                      |
| The walk's first step, the view moved by (5, 3) px                                                                                   |     1 | Every render moved by (5, 3) px, but for a pixel in 100 000 handed across a triangle's edge                  | **1 px** of 680 085                                                             |
| The second page load                                                                                                                 |   132 | Every render the same, byte for byte                                                                         | **identical**                                                                   |

A sitter facing the camera is hidden only by parts of its seat nearer the camera than its root: the near armrest of a task chair hides 17 px of it, the sofa's 45 px. A fading worker keeps a little more of its pixels than its opacity, because a pixel shows it when any of the fragments it draws there survives, and its flat renders hold only the flat colours, where a translucent worker would have blended them. In the walk the worker disappears behind the PC and the desk and comes out at the desk's end without a single pixel changing hands between two steps: what it gains or loses on screen is only what its silhouette sweeps. The view moved by whole pixels moves the flat renders exactly and the shaded one but for one pixel on the worker's shirt, where moving the camera rounds a vertex by its float's last bit and hands the pixel to the face beside it.

![The occlusion check's cases: standing behind and in front of a task chair, seated facing away and toward the camera, seated facing away on a sofa, half dissolved (top), and seven steps of the walk around the desk (bottom), each as the office draws it over its classification: the worker where it shows in white, hidden by a back or arms in magenta, by a seat, a desk or anything lower in orange, the furniture in grey](img/office3d-occlusion.png)

A worker on a seat is placed by the seat's root and its seated pose, never by a sprite's anchor, so it cannot float above its chair: the `room` stage proves its thighs sunk 8 mm into every seat's cushion on every frame ([The office from the layout](#the-office-from-the-layout)).

## Pipeline

```bash
blender -b --factory-startup -P scripts/iso-art/blender/build.py                     # every model
blender -b --factory-startup -P scripts/iso-art/blender/build.py -- --stages room --layout ~/.terrarium/layout.json
blender -b scripts/iso-art/blender/sources/furniture.blend -P scripts/iso-art/blender/export.py -- godot/models/furniture.glb
npm run godot:export                                                                 # the export, the models beside it
npm run godot:office3d                                                               # the proof, the checks, the screenshots, the budget
```

Blender 4.5 LTS (measured with 4.5.17, its bundled Python 3.11) runs headless, from `--factory-startup` so no user preference changes a model. It is not in `devbox.json` or CI. The scripts run inside Blender's Python, so they have no uv project and no ruff or mypy configuration of their own.

1. **Blender.** `build.py` runs five stages: `furniture` and `character` are built in code, baked, saved as `sources/<name>.blend` and exported from that state through `office3d/gltf.py`, the same function `export.py` calls. `room`, `scale` and `catalogue` are generated from the manifest and a layout and exported the same way, with no `.blend`: the manifest and the layout are their sources. The models are regenerated by script, never edited by hand. Parts are copied in a canonical order (bmesh orders what a bevel creates by memory address), so two builds write byte-identical `.glb` files. A `.blend` differs on every save (Blender writes save metadata into it), so commit one only when the code that builds it changed.
2. **glTF.** Binary `.glb`, +Y up (Blender `(col, -row, height)` becomes Godot `(col, height, row)`), normals, `COLOR_0`, custom properties as extras, the skin with its inverse bind matrices, each action an animation sampled on every frame, no cameras or lights.
3. **Godot.** The `.glb` files are not imported into scenes: `godot/models/.gdignore` keeps the editor from scanning or importing them at all, and `GltfModel` reads them at run time with `GLTFDocument` and `GLTFState`. Godot's scene import gives imported nodes random ids, so imported scenes would make every export differ from the last, which `godot/web-export.sha256` forbids. For the same reason every `.tscn` carries a fixed `uid` in its header and a fixed `unique_id` on each node: a scene without them gets random ones on every fresh import.
4. **Web export.** Godot never sees the models, so they are not in `index.pck`, and `npm run godot:export` copies them beside it (`dist/godot/models/`), precompressed and checksummed like the rest. `GltfModel.fetch` downloads the ones a 3D scene reads from `models/` beside the page, in parallel, before the scene builds, and a desktop run reads them from `res://` as before. So the 2D scene, the default, never downloads them, and it never loads a 3D scene's scripts either: `launch.gd` changes to a scene by path only once it is chosen. The models and `godot/style_b/` are kept out with `.gdignore`, and the preset has no exclude filter, because Godot 4.7.2 applies that filter by erasing each match from the set of exported paths in directory listing order, and each erase moves the set's last path into the gap: the global class and UID caches in `index.pck` then follow the filesystem's listing order, which differs between machines.

| Measured                            | Value                                                                                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whole `build.py` run, wall clock    | about 11 s on this machine, most of it the occlusion bakes and the contact proof                                                                                          |
| `.glb` sizes                        | 967 076 B furniture, 555 716 B character, 1 211 136 B room, 39 740 B scale, 545 552 B catalogue: 3 319 220 B in all                                                       |
| Beside the export, Brotli           | 86 308 B furniture, 48 324 B character, 116 162 B room: 250 794 B the office fetches                                                                                      |
| The export's `index.pck`            | 198 652 B, 174 519 B Brotli (167 188 B and 145 269 B before the live office's scripts, 1 680 232 B and 308 924 B with M2's models packed in it)                           |
| Fetched, read and built at run time | 420 to 475 ms fetching the three, then 45 to 80 ms furniture, about 45 ms room, 20 ms character                                                                           |
| Triangles                           | 13 068 for the 38 furniture models and the laptop, 22 634 room shell, 1 896 near and 536 far worker. The empty office draws **54 842**, and **65 562** with twenty agents |

Run times are from one machine (Blender's CPU bake on the build machine, the export in headless Chromium on SwiftShader) and vary between runs.

## Budget

`npm run godot:office3d` loads the 3D office the way `npm run godot:check` loads the 2D one: the real server, Chromium throttled to a 100 Mbit/s LAN with a 2 ms round trip, every byte fetched counted, the first frame being the `terrarium:office3d-ready` mark `office3d.gd` sets after the first frame with the office in it is drawn. It fails past godot:check's own limits on a single load (godot:check holds the median of three, and runs in CI), and reports the payload against the pixel client's. It then times the office's frames in a browser of its own that draws as fast as it can (vsync and the frame rate limit off, so a frame's interval is what it cost), at the fitted view, empty and with twenty agents seated, and fails when the twenty add more than a third to the empty office's median frame.

|                                                | Budget                                  | Pixel client (godot-client.md) | 3D office                                                                                                         |
| ---------------------------------------------- | --------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Compressed payload                             | under 25 MB                             | 8.52 MB                        | **7.60 MB**                                                                                                       |
| Office on screen on a 100 Mbit/s LAN, 2 ms RTT | under 4 s                               | 3.70 s, median of three        | **3.85 and 3.63 s** with 4× MSAA (3.33 s, median of three, before it)                                             |
| Median frame, twenty agents seated             | at most a third over the empty office's | none                           | **212.8 ms over 190.3 ms, 12 % more** with 4× MSAA (241.4 ms, 22 %, without the LOD), 13 % against 46 % before it |
| Console errors and warnings                    | none                                    | none                           | none                                                                                                              |

The payload is the engine and pack both clients download (7.35 MB) and the three models only the 3D scene fetches (251 KB of Brotli), less than the 2D office, which also fetches a 1.08 MB pixel font and its sheets: [style-b.md](style-b.md#triangles-payload-and-first-frame) has the frame time with and without the LOD, the LOD rules, and the 2D client's numbers before and after the models left the pack. The live office added about 41 KB: 13 KB of models (the character's clips and far body, less the lap laptop) and 29 KB of scripts in the pack, which the 2D office downloads too. The three first frames and the frame times before 4× MSAA were measured while the machine ran other work (load average 8 to 14), the two loads and the frame times with it at a load average of 5 to 13. Drawn at the canvas's pixels with 4× MSAA, SwiftShader spends most of a frame rasterising, so twenty agents add less to it than they did to the 640 × 360 frame and the LOD saves less: 12 % against 22 % without it. Chromium's SwiftShader renders on the CPU, so first frames and frame times grow with whatever else the machine runs. The same office measured 3.19 to 3.24 s on a quiet machine before the live agents, and 2D exports of 8.5 to 8.8 MB measured anywhere from 3.0 to 9.5 s on shared CI runners.
