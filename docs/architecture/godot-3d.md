# Godot client: the 3D scene

The Godot export holds a second office scene, in 3D, next to the pixel-art one, drawn in direction B ([style-b.md](style-b.md)): low-poly hard-surface models generated in Blender from the office manifest, flat matte colours, soft contact occlusion baked into the models, an orthographic camera on the same 32 × 16 grid. It shows the bundled default layout (22 × 16, revision 3) as a diorama: the walnut floor and its rugs, the two back walls cut away, the glass partitions and the entrance door, every one of its 92 furniture placements generated from the office manifest, the CTO at its desk, and, live from the server's `/ws`, every agent of its machine as a worker who comes in at the door, walks to where its agent belongs (a workstation at work, the CTO's office with a permission request, the break room otherwise), and plays what its agent does there, with its work icon, label and the quota jars over it ([Live agents](#live-agents)). Once the roster outgrows the room's workstations the office opens an extra room of desks beside it ([Extra rooms](#extra-rooms)). Each machine the server reports is one such diorama, a floor, stacked over the one before it as the current client stacks its floors, and named by a plaque on its back wall once there are several ([Floors](#floors)). The room is the bundled default layout whatever `layout.json` the server serves, because the models are built from it.

The 2D scene stays the default. The export starts in it unless told otherwise, `npm run godot:check` checks it unchanged, and it never downloads the 3D models: the export keeps them beside its pack, and only a 3D scene fetches them.

![The 3D office in the web export at its fitted view](img/office3d.png)

The screenshot is the web export in Chromium (WebGL2 through SwiftShader), taken by `npm run godot:office3d` at the end of its live run: the fitted view, zoom 1, so 1 tile is a 32 × 16 diamond in the 640 × 360 frame, drawn at the 1280 × 720 canvas's own pixels with 4× MSAA ([Render resolution](#render-resolution)), twenty-two agents (nineteen at workstations, one asking for a permission in the CTO's office, two resting in the break room), the CTO at its desk, one character hovered and the quota jars on the coffee machine. The whole diorama is in the frame, 29.6 px from its left and right edges and 12.6 and 13.1 px from its top and bottom. [Rosters](#rosters) has the office with 1, 8, 24 and 40 agents, the extra room open for the last two. [style-b.md](style-b.md) has the same view rendered by the desktop build at 1920 × 1080, which the web export matches in a 1920 × 1080 window.

## Launching it

| Where                     | How                                                        |
| ------------------------- | ---------------------------------------------------------- |
| The server's web export   | `TERRARIUM_GODOT_SCENE=office3d node dist/cli.js`          |
| A desktop run of `godot/` | `godot --path godot -- --scene=office3d`                   |
| The Godot editor          | open `scenes/office3d.tscn` and run the current scene (F6) |

`TERRARIUM_GODOT_SCENE` (`GODOT_SCENE_ENV` in `server/src/constants.ts`) is read once at startup by `parseGodotScene` in `cli.ts`. Unset, empty or `office` serves the export exactly as `npm run godot:export` wrote it. `office3d` makes the server send the export's page, under `/godot/` and at `/` when `TERRARIUM_CLIENT=godot`, with `"args":["--","--scene=office3d"]` in its `GODOT_CONFIG` instead of the empty list the export leaves there, Brotli or gzip as the request accepts. The page is read per request, like the export's other files, and every other file is served as before. Any other value stops the CLI with an error naming it, and a page with no empty argument list to fill stops the server at startup. The switch is independent of `TERRARIUM_CLIENT`: it says which scene the Godot export runs, not which client `/` serves.

The arguments go after `--` because Godot's release web build refuses a scene path on its command line (it is compiled without path overrides). The export's main scene is `scenes/launch.tscn`: `launch.gd` reads the user arguments, finds `--scene=<name>` among `office` (the 2D office, the default), `office3d`, `grid_proof3d`, `scale_check3d`, `catalogue3d` and `occlusion_check3d`, and changes to that scene on its first frame. An unknown name logs an error and runs the 2D office. The server only ever names `office3d`. The other four are what `npm run godot:office3d` checks.

## Layout

```
godot/
  scenes/launch.tscn            Main scene: runs the scene the launch arguments name, the 2D office by default
  scenes/office3d.tscn          The 3D office: Office3D (root) → Camera
  scenes/scale_check3d.tscn     A desk, a monitor, a chair and a worker, measured
  scenes/catalogue3d.tscn       Every furniture item of the manifest
  scenes/grid_proof3d.tscn      The projection proof's 3 × 3 checker
  scenes/occlusion_check3d.tscn A worker beside, on and around the furniture, each case drawn as the office draws it and in flat colours
  scripts/office3d.gd           Lights the office, places it, opens /ws once it is on screen, hands the messages to the building, fits the camera to the stack
  scripts/office_building_3d.gd The floors, one per machine, bottom to top: the shared roster, floors added, renamed and removed as floorsLoaded says, each raised clear of the one under it
  scripts/office_floor_3d.gd    One floor: its rooms, its seating, its live agents, and its plaque and plinth band once the building has several
  scripts/floor_plaque_3d.gd    A floor's name plate on its back wall: a charcoal board, a monitor pictogram lit in the floor's colour, the name in paper white
  scripts/floor_plinth_3d.gd    A band in the floor's colour round the slab of each of its open rooms
  scripts/floor_colour.gd       A floor's colour: the three anchors, else direction B's accents by an FNV-1a hash of its name
  scripts/office_room_3d.gd     A room Blender generated: its shell, every item and laptop its markers place, its seats, door and walkways, at its origin tile
  scripts/office_rooms_3d.gd    The open rooms: the main room and the extra rooms it opens and closes beside it
  scripts/furniture_library_3d.gd  The 38 furniture models and the laptop, read once, copied wherever a room places one
  scripts/office_walkways_3d.gd Where characters walk: the walkable tiles (an A* over them), the door, the CTO's office and break room, the standing spots
  scripts/agent_seating_3d.gd   Where each agent belongs, by what it needs: a workstation, the CTO's office, the break room, the lobby
  scripts/office_live_3d.gd     One floor's CTO, and the live agents of its machine as characters: in at the door, to where each belongs, the clip for what each does, out again
  scripts/office_overlays_3d.gd The work icons, the hovered label and the quota jars, projected every frame and kept in the frame
  scripts/work_icon_3d.gd       One agent's work icon: its six states, the state an agent is in, the chip drawn in frame px
  scripts/live_check_hook_3d.gd The check's view of the live office, read when it asks
  scripts/character_3d.gd       One worker: walking tile to tile in eight directions, sitting down, seated, standing up, fading in or out
  scripts/office_light_3d.gd    Direction B's sun, ambient light and backdrop, every 3D scene's
  scripts/office_camera_3d.gd   The orthographic camera: projection, pixel-exact aim, fit, wheel zoom
  scripts/gltf_model.gd         Fetches the models in the web export, reads a .glb at run time, gives it flat Lambert materials
  scripts/scene_capture_3d.gd   Saves a desktop run's render (`--capture=<png>`)
  scripts/scene_stats_3d.gd     Triangles, mesh bounds and frame bounds, for the check
  scripts/scale_check3d.gd, catalogue3d.gd, grid_proof3d.gd, occlusion_check3d.gd
  models/furniture.glb, character.glb, room.glb, extra_room.glb, scale.glb, catalogue.glb   Exported by Blender, never imported (`.gdignore`), served beside the export
  tests/run_tests.gd, office3d_placement_test.gd, office3d_floors_test.gd   npm run godot:test's suites (`.gdignore`, so never exported)
scripts/iso-art/blender/
  build.py                      Builds every model, bakes its occlusion, proves the sitters' contacts, exports the .glb
  export.py                     Exports an open .blend with the shared glTF settings
  office3d/                     The models in code:
    units.py, ergonomics.py     One tile is one metre, the height line, and the desk, seat, keyboard and laptop numbers
    manifest.py, layout.py      What the models are built from
    archetypes/, props.py       The 34 hand-modelled families the 38 furniture items are built by, the laptop
    furniture.py                Every manifest item built by its archetype, and the laptop, their occlusion baked
    placements.py, sitters.py   Where a layout puts items and seats, and each seat's pose, keyboard and laptop
    walkways.py                 The walkable floor, the door, each seat's approach, the CTO's office and the break room, the standing spots
    markers.py                  All of it as glTF empties for the Godot scene
    shell.py, overlaps.py       The cutaway shell and its entrance door, and the check that no two of its parts overlap
    showcase.py, extra_room.py  The scale check's and the catalogue's layouts, and the extra room's desk pods
    contact_proof.py            Every seat's soles on its floor, its thighs on its seat's cushion, and a workstation's hands on its keys, in every seated clip, on every frame
    figure.py, figure_motion.py, rig.py   The 6.5-head figure, its walk, idle and raised hand
    seated_pose.py, seated_rest.py, clips.py   Its seated clips, solved against the keyboard and the thighs, and which seat plays which
    occlusion.py, meshes.py, materials.py, palette.py, gltf.py
  sources/character.blend, furniture.blend
scripts/godot/
  editor.mjs, test.mjs          The pinned editor run headless on a fresh copy of the project, and npm run godot:test
  office3d.ts                   npm run godot:office3d: the proof, the checks, the live run, the screenshots and the budget
  office3dExpectations.ts       What the checks hold the scenes to
  office3dLive.ts               The live run: agents sent through the page's /ws, what the office draws for them, the frame time
  office3dRosters.ts            Rosters of 1, 8, 24 and 40 agents, held to the placement rules and saved as screenshots
  office3dFloors.ts             The live run's second floor: two dioramas stacked, named, each with its own agents, then the first alone again
  office3dLiveExpectations.ts   What the live office must show, from the layout and the manifest on their own
  office3dOcclusion.ts          The occlusion check's pixel work: who covers whom in each case, what it must show, the panels
  gridProof.ts                  The proof's pixel classification and panels
server/src/godotLaunchPage.ts   The page with its launch arguments filled in, and its encoding
```

## Camera

`OfficeCamera3D` is an orthographic `Camera3D` on the office manifest's projection. One world unit is one tile. Grid `(col, row)` at a height is Godot `(col, height, row)`.

| Parameter   | Value                                                                                                                                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projection  | orthographic, `keep_aspect = KEEP_HEIGHT`                                                                                                                                                                                          |
| Azimuth     | 45°, on the +col +row side, looking toward -col -row                                                                                                                                                                               |
| Elevation   | 30° (`rotation = (-30°, 45°, 0)`, Euler YXZ)                                                                                                                                                                                       |
| Frame       | the project's fixed 640 × 360 in the camera's px, drawn by the office scene at the window's own resolution ([Render resolution](#render-resolution))                                                                               |
| Zoom        | whole steps 1 to 4, and the fitted zoom under 1 when extra rooms are open: 0.751 with one, 0.581 with two, 0.474 with three                                                                                                        |
| Image plane | 32 · zoom / √2 px per unit: 22.627 at zoom 1, 67.882 at zoom 3                                                                                                                                                                     |
| `size`      | 360 / (32 · zoom / √2) units of height: 15.910 at zoom 1, 7.955 at 2, 5.303 at 3, 3.977 at 4                                                                                                                                       |
| Floor tile  | 32 × 16 diamond at zoom 1, 96 × 48 at zoom 3: screen x = 16 · zoom · (col - row), y = 8 · zoom · (col + row)                                                                                                                       |
| Height      | cos 30° · 22.627 = 19.596 px per unit at zoom 1                                                                                                                                                                                    |
| Distance    | `fit` puts the camera 1 unit behind the room's nearest corner along the view axis, `near` 0.5 and `far` 1 unit past its farthest corner, so a layout of any size is drawn whole. 40 units back before a fit, as in the proof scene |
| Pixel snap  | the world origin always lands on a pixel corner (`origin_px`), so every tile corner does too                                                                                                                                       |

A unit square seen from elevation _e_ is sin _e_ times as tall as it is wide on screen, so a 2:1 diamond needs sin _e_ = ½: 30°. 26.565° (atan ½) is the slope of the diamond's edges on screen, not the elevation, and draws a tile 32 × 14.3.

On load the camera takes the largest whole zoom at which every corner of every mesh's bounds fits the frame, centred, as the 2D camera fits the office. The default layout is 581 × 334 px at zoom 1 (its 22 + 16 tiles across less the walls' backs, its 1.99 m walls and 0.25 m slab up and down), so it fits only at zoom 1. When the office opens or closes an extra room ([Extra rooms](#extra-rooms)) or a floor comes, goes or moves ([Floors](#floors)) the camera fits the whole stack again, and a stack that does not fit at zoom 1 is fitted at the zoom under 1 that frames it whole with 12 px of the frame clear on every side, so nothing of it is ever outside the frame at the fitted view. It is never fitted under the zoom at which a frame px is one device px (`min_fit_zoom`, 1 over the window's stretch: 0.5 in a 1280 × 720 canvas, 0.333 in a 1920 × 1080 one), where a tile would be drawn smaller than the 2D office's 1x: a stack that needs less is framed there, centred, and scrolls instead, as the current client does past its least zoom. The office fits again when the window's stretch changes that zoom. A wheel gesture zooms one step around the cursor, gestures being wheel events less than 150 ms apart as in the 2D scene, from a fitted zoom under 1 to zoom 1 and back. Dragging with the left or middle button scrolls the view, as far as keeps the office covering the frame on an axis it overflows, and centred on an axis it fits, the current client's pan clamp. Under zoom 1 the tile corners no longer land on pixel corners, which the 3D scene, drawn at the window's pixels with 4× MSAA, does not need, and the work icons, the label and the jars keep their size in frame px.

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
- **`Walkways`**, the grid of walkable tiles as rows of `1` and `0`, the zones as rows of `C` (the CTO's office), `B` (the break room) and `-` (neither), the standing spots in order, and the CTO's own seat.

`walkways.py` plans the floor characters walk, the same in Blender and Godot:

- **Walkable.** A floor tile no floor item stands on (wall items hang above the floor, surface items stand on a desk), in the largest region of such tiles that steps connect. A step goes to any of the eight neighbours, a diagonal one only when both tiles beside it are walkable, so no step cuts a corner of furniture. The default layout has 198.
- **The door.** A closed oak door on a solid wall tile that no wall item hangs on, framed by solid wall on both sides, opening onto free floor outside the CTO's office: of those, the one from which the walks to every agent seat are shortest in total. In the default layout that is the left wall's tile (0, 7), opening onto (1, 7). `shell.py` cuts the baseboard for it and stands the door, its casing and its handle on the wall's face.
- **Approaches.** A seat is sat down on from the walkable neighbour behind it, else beside it, else in front of it, else diagonally behind it, inside the CTO's office for a seat in it and outside it for any other. Every one of the 33 seats has one.
- **The CTO's office.** Every floor tile the first executive chair reaches without stepping through a doorway (a gap of at most two tiles in a wall line), as the current client bounds it: 49 tiles. Its seats are reserved: `office-45`, the executive chair, is the CTO's own, and `office-48`, `office-49`, `office-56` and `office-56:1` are given only to an agent with a permission request.
- **The break room.** Every floor tile the first coffee machine reaches the same way: the 78 tiles of the kitchen, its café tables, its counter and the sofas under the jars' machine.
- **Standing spots.** Walkable tiles no seat is approached from, outside every doorway, nearest the door first: 158 in the default layout, 28 of them in the CTO's office, 42 in the break room and 88 in neither, the lobby.

Before it exports, the stage proves every seat's contacts on the placed meshes (`contact_proof.py`) in every clip its pose plays, and stops the build if one hand misses its keys or one sole its floor by more than 0.02 mm on any frame, or the thighs do not sink the seated pose's 8 mm into the cushion of the item the seat is on, within the same 0.02 mm, measured by a plumb line onto that item's placed mesh under every vertex of the thighs over the cushion. Every seat measures 8.002 to 8.004 mm on every frame, so no sitter hovers over its seat.

`npm run godot:office3d` holds the office to the layout: every placement's frame, item, orientation, state and cell against the layout and the manifest, and its model's turn against its orientation, every seat against the current client's `layoutToSeats` (id, cell, facing), its marker's turn against its facing, its item's seat height in the library (inside the scale check's range), its pose (a workstation exactly when a desk-height top with a PC or a laptop is in front of a drawn-up chair), and whether it is reserved, against the current client's rule, and every zone tile and the CTO's seat against the current client's rooms.

Only layout version 1, revision 3 is read: the 2D client's migrations of older layouts are not ported. The layout is read when the models are built, not at run time: a different `layout.json` needs `build.py -- --stages room --layout <path>` and a new export. A layout with no executive chair has no CTO's office and no CTO, and one with no coffee machine has no break room ([Where each agent belongs](#where-each-agent-belongs)).

## Extra rooms

`build.py`'s `extra_room` stage builds a second room the same way from a layout of its own (`extra_room.py`): two back walls, 12 × 12 tiles of floor, two rows of three desk pods laid out as the default layout lays out its own (two `DESK`s face to face, a `PC` and a `CUSHIONED_CHAIR` at each of their four places), two large plants and a clock, its entrance door on the back wall where the walks to its 24 workstations are shortest in total ((5, 0), opening onto (5, 1)). It has no CTO's office and no break room. Its seats' contacts are proved like the main room's: 96 seat clips, every hand on its keys and every sole on its floor to 0.00 mm, every thigh 8.002 to 8.003 mm into its cushion.

`OfficeRooms3D` opens a copy of it whenever the roster outgrows the workstations of the open rooms, before any agent is placed, and up to three: 22 workstations in the main room, 46 with one extra room, 70 with two and 94 with three. A copy stands past the last open room along the columns, its back wall in line with the main room's, two tiles of open ground between them: a 1.99 m back wall hides the 2.4 tiles of floor behind it as the camera looks, so its wall tile stands two tiles past the room before and hides none of it. Every tile, seat and door it reports is in the office's grid, its seats, keyboards and placements named `room-<n>/` after it, so the copies never share a name. The last extra room closes once the roster fits the rooms before it and no character is in it or on its way out of it, and the camera fits the open rooms again each time ([Camera](#camera)).

## Floors

The office is the current client's building: one floor per machine, bottom to top as `floorsLoaded` lists them, the machine the server runs on first ([CONTEXT.md](../../CONTEXT.md)). `OfficeBuilding3D` holds the floors and the one `AgentRoster` they share, and each `OfficeFloor3D` is a whole diorama: its own copy of the room, its own extra rooms, seating and CTO, and the agents whose `machineId` is its machine only. An agent never takes a seat on another floor. When its machine changes (a new `existingAgents` after a reconnect) it walks out of its floor's door on the next sync and comes in at the door of its new floor.

- **Live.** A floor `floorsLoaded` lists for the first time is opened from `room.glb` (already fetched for the first floor) and stands on top. One it no longer lists goes, with every character on it, and a renamed one renames its plaque and recolours in the same frame. An agent that names a machine no floor stands for yet gets a floor on top, named after the machine until the server names it, as the current client's `floorFor` does. A floor added after the first snapshot draws its agents in the frame it is added, so no frame ends with an agent of the roster undrawn.
- **Stacked.** Every floor stands as high over the first as the current client raises it: its slab's foot on screen 16 frame px at zoom 1 (`FLOOR_GAP_PX`, the current client's `BUILDING_FLOOR_GAP_PX`) over the top of the floor under it, measured on the camera's own projection from every mesh of both floors, and rounded up to a whole px at zoom 1, so its tiles stay on the pixel grid there. Raising a floor along the world's height moves it straight up the screen, so no floor covers any part of another. The two default rooms stack 17.9 m apart, and the camera frames the pair at 0.49 in a 1920 × 1080 page and at 0.5, its least zoom there, in a 1280 × 720 one ([Camera](#camera)).
- **Named.** Once more than one floor stands, each carries a plaque and a plinth band, and a lone office, as in the current client, neither. The plaque (`FloorPlaque3D`) stands on the top of the main room's back wall, centred along it, above every wall item and where the floor over it leaves the most room: a 2.6 × 0.56 m charcoal board (`#333537`, 6.8:1 against the mint wall, 2.1:1 against the walnut floor, about 11:1 against the pale backdrop behind it) with a paper-white monitor whose screen is lit in the floor's colour, and the floor's name as the server reports it in paper white (`#F1F4F4`, 11.1:1 on the board), unshaded in Godot's own font with a 0.36 m em, about 7 frame px at zoom 1, cut short with an ellipsis past the board. The plinth band (`FloorPlinth3D`) runs round the two faces of every open room's slab the camera sees, 16 cm of its 25, 1 cm proud of it, in the floor's colour: it tells the floors apart at the fitted view, where the names are too small to read.
- **Coloured.** `FloorColour` gives the three floors the operator knows their anchors (`terrarium` `#4DC5B3`, the reception accent, `omarchy` `#C98E5D`, honey oak, `work` `#625BA8`, the violet binders) and any other name one of seven of direction B's accents by the 32-bit FNV-1a hash of its UTF-8 bytes, trimmed and lower-cased, so a floor keeps its colour on every load, server and build.

![Two floors in the web export: the server's own, terrarium, at the bottom with its Hermes sessions, and omarchy over it with the herdr panes reached over SSH](../media/floors-live.png)

The image is the web export at 1920 × 1080 from a dev server whose machine is named `terrarium`, holding local Hermes sessions, with an SSH herdr connection labelled `omarchy` whose panes run on the operator's machine, at the fitted view (zoom 0.49), then wheeled in to zoom 1 on the first floor's plaque:

![The first floor's plaque at zoom 1](../media/floors-plaque-zoom1.png)

The quota jars stand on the first floor's coffee machine, whatever floor the quotas come from: they are the server's.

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

`office3d.gd` opens `/ws` once the office's first frame is drawn, so the handshake never delays it, and hands every message to `OfficeBuilding3D` and `OfficeOverlays3D`. `AgentRoster`, the 2D office's, turns the messages into agents, and each floor draws those of its machine ([Floors](#floors)). A server that runs where no agent does, as the Docker image does, reaching every agent over SSH, leaves its own floor empty, named, under the floors its agents work on.

### Boot

The page's `/ws` handshake leaves the assets out: `OfficeFeed` sends `webviewReady` with `includeAssets: false`, so the 6.4 MB of sprite and furniture hex strings the server sends the current client first, which the Godot client never reads, do not come ahead of `existingAgents`. With them, the deployed office drew its roster 8 to 24 s after its socket opened, later in a larger window and with more else for the browser to draw, since it takes the frames in more slowly the more it spends drawing (14.4 s in a 1600 × 1000 window and 24.0 s in a 2400 × 1500 one with the pixel client open beside it). A capture taken before that showed every chair empty. Without them the snapshot comes 460 bytes in and lands 0.33 to 0.44 s after the socket opens, at either size.

The boot ends when the first snapshot is drawn: `OfficeLive3D` draws it the moment it is applied, its agents where they belong, and `office3d.gd` logs `[Godot] office3d boot: N agents applied, M characters spawned`, sets `window.__terrariumOffice3dBoot` to `{ appliedAgents, spawnedCharacters }` and marks `terrarium:office3d-roster` on the page's performance timeline. M is below N only when every place an agent may be given is taken. Anything that captures or measures the live office waits for that mark rather than a delay: how long the page takes to reach it depends on the machine, what it draws then does not. `OfficeFeed` processes before every other node, so the office draws in the same frame whatever the feed applied, and never ends a frame with fewer characters than its roster holds.

### The CTO

The CTO is no agent: `OfficeLive3D` seats it at the CTO's own seat (`office-45`, the executive chair, which the `Walkways` marker names) as soon as the office's first frame is drawn, before `/ws` opens and so before any snapshot, whatever the roster holds, typing at its PC, which it turns on. Seating it one frame later keeps the figure's materials, which compile the first time a character is drawn, out of the first frame the budget measures ([Budget](#budget)). It wears the figure's CTO outfit, a charcoal shirt and grey hair (`cto_outfit` in the character's extras, from `figure.CTO_OUTFIT`), which no agent's outfit is. It never walks, never takes a seat an agent may be given and is never in the roster, so it has no work icon or label and is never hovered. A layout with no executive chair has no CTO.

### Where each agent belongs

`AgentSeating3D` says where each agent belongs by what it needs, over the seats and standing spots of the open rooms:

| The agent                       | Belongs                                                                                                      | Where that is full |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------ |
| is at work (active, no request) | at a **workstation** outside the CTO's office, in the first open room with one free                          | the lobby          |
| has a permission request        | in the **CTO's office**: one of its seats (the CTO's own excepted), else one of its 28 standing spots        | the lobby          |
| is done, or waits for input     | in the **break room**: one of its seats with no keyboard before it (sofas, stools), else one of its 42 spots | the lobby          |

A **workstation** is a seat with a keyboard before it, a PC's or a laptop's, so no agent at work ever sits on a sofa or a stool. An agent at work goes to its saved seat when that is a free workstation, else to the workstation it last worked at, else to a free one, in one of its areas first, then in no area, then anywhere, at random among those (seeded, so a capture is the same on every run). In the default layout the main room has 22 workstations (12 at a PC, 10 at a laptop, the four café tables of the break room among them), the CTO's office 4 seats besides the CTO's and the break room 6 lounge seats and 42 spots, room for 48 agents with nothing to do. The **lobby** is the main room's 88 standing spots in neither, nearest the door first: an agent stands there only while every place it belongs is taken, idling or raising its hand, and moves on as soon as one frees.

The placement is decided anew on every change of the roster: when what an agent needs changes, its place changes on that same sync, so an agent whose permission request is answered (its next tool starts, the request clears or its turn ends) is no longer placed in the CTO's office from that state change on, and walks out to its workstation or the break room. No agent but one with a permission request is ever placed in the CTO's office, and no route of an agent going anywhere else steps into it: `OfficeWalkways3D` routes it around the office unless one end of the route is in it. An agent standing where it belongs moves to a seat of the same zone as soon as one frees. A layout with no CTO's office keeps an agent with a permission request at its workstation, raising its hand, and one with no break room rests on any seat with no keyboard outside the CTO's office, else in the lobby.

Before placing anyone, the office opens extra rooms until the open rooms have a workstation for every agent of the roster, at work or not, so an agent always has a desk to go to when its turn starts and rooms do not open and close with every turn ([Extra rooms](#extra-rooms)). An agent at work takes the main room's workstations first. Past the 94 workstations of three extra rooms, agents at work wait in the lobby, and past its spots too an agent is not drawn, the boot record counting it out.

### Coming and going

An agent that joins comes in at the door of the room its place is in: its character appears 0.3 m in front of the door's face, fades in over 0.4 s facing into the room (dissolving, so it still hides and is hidden by depth: [Occlusion](#occlusion)), walks the A\* route of `OfficeWalkways3D` to the tile its seat is approached from (or to its standing spot), and sits down. An agent whose place moves stands up if seated and walks there, picking up from the step under way if it was walking, and to a place in another room it walks out at the door of the room it is in, fades out, and comes in at the other room's door. An agent that leaves stands up, walks back to the tile in front of the door of the room it is in and fades out there. The agents of the first snapshot after the page opens were in the office before it was drawn, so they appear where they belong at once. A workstation's PC is on while its agent sits at it at work, and back in the state the layout places it in otherwise, as the current client turns on what an agent at work faces.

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

`OfficeOverlays3D` draws, in a canvas layer over the room, each character's work icon, the label of the character under the pointer (the 2D office's `AgentLabel`), and one coffee-bean jar per quota meter (the 2D office's `QuotaJars`) standing 2 px over the coffee machine's top. Each frame, it projects the top of each character's hair (wherever the clip has put the head) and the machine's top through the camera: the icon is centred over the head, its bottom 3 px over it, and the hovered label's bottom 2 px over the icon. All of them keep their size in frame px at every zoom, the fitted zoom under 1 with extra rooms open included, so an icon's stroke keeps its weight while the camera zooms, and they always face the viewer, because they are drawn in screen space.

**Work icons.** `WorkIcon3D` is one set of six, drawn in direction B rather than taken from the 2D office's pixel sprites: a 13 × 13 px chip with 4 px corners in a 1.5 px charcoal ring (`#333537`, the partition frames' charcoal), a glyph in the same stroke with round caps, and a pastel fill, each a colour of the B palette lifted to OKLab lightness 0.82 with its hue and chroma kept, but the warm bulb, which is lighter already. Drawn with antialiasing at the window's pixels, as the room is ([Render resolution](#render-resolution)).

| State             | When                                                  | Glyph                 | Fill from                           |
| ----------------- | ----------------------------------------------------- | --------------------- | ----------------------------------- |
| Thinking          | at work, no tool running                              | three dots            | the baseboard's lavender, `#BCC1E9` |
| Typing            | running a tool its module does not read with          | a prompt and a cursor | the reception accent, `#66DCC9`     |
| Reading           | running a tool its module reads with                  | an open book          | the binders' blue, `#A1C6FE`        |
| Waiting for input | done, and waiting for the human to answer             | a question mark       | the lamps' warm bulb, `#FFE2A8`     |
| Blocked           | waiting for a permission (outranks every other state) | an exclamation mark   | the accent chair's red, `#FEABA3`   |
| Done              | its turn ended                                        | a check               | the plants' sunlit leaf, `#9BD4AB`  |

The ring parts every chip from the mint wall (6.77:1, 5.19:1 on its shade), where the pastel fills are too close to the mint to do it alone, and the fill parts it from the walnut floor (3.51:1 at the least, the blocked chip on the light board), where the charcoal ring alone is not enough (about 1.7:1). Every glyph reads at 6.78:1 or more on its fill. `npm run godot:office3d` holds each state to 3:1 against every one of those six colours and to 4.5:1 for its glyph.

![Six agents in the six work states at zoom 1](img/office3d-icons-zoom1.png)
![Wheeled in to zoom 2 around where the six sat](img/office3d-icons-zoom2.png)
![The same at zoom 3](img/office3d-icons-zoom3.png)

**Clamping.** Every overlay slides along each axis only as far as keeps it whole in the frame (the 2D overlays' rule for the label, applied to all of them): an icon or a label never leaves the frame, a character's off it included, and one that fits needs no slide.

### Checked

`npm run godot:office3d` drives the live office through the page's own `/ws`, the server's messages passed through a proxy that adds the check's agents, and holds it, from the layout and the manifest on their own (`office3dLiveExpectations.ts`), to the steps below. The CTO's office and the break room it holds the agents to are the current client's rooms, worked out from the layout, and the room's own zones must be the same tile for tile. Every read of the office in every step fails the run if it draws fewer characters than the roster it received.

- **The CTO.** Before any agent comes in, and again once the office is empty, the CTO sits at its desk typing, its PC on, and no character of the roster is it.
- **Boot.** On a server of its own whose omp sessions already hold the production roster's shape (twenty-four agents, every one done but the last) before the page opens: no asset message reaches the page, the boot record counts all twenty-four applied and spawned, and once settled the one at work types at a workstation and every other rests in the break room.
- **Seating.** Twenty agents come in at the door, each step of each trail to a walkable neighbour (a diagonal one past two walkable tiles), the first from the tile in front of the door, the last on the tile its seat is approached from, each seated on a workstation, playing `type`, its PC on.
- **Work states.** Six agents seated side by side think, type and read at their workstations, wait for input and are done and walk to the break room, and are blocked on a permission and walk to the CTO's office: each character plays the table's clip where it ends up and shows that state's work icon, every state's ring or fill clears 3:1 against the mint wall, its shade, and the walnut boards and seams, its glyph 4.5:1 on its fill, and the office is saved at zooms 1, 2 and 3 around where the six sat (`office3d-icons-zoom1.png` to `-zoom3.png`), every icon the same 13 × 13 frame px at each.
- **Growing.** Agents at work join until they outnumber the main room's 22 workstations by three: an extra room opens, the camera fits both rooms under zoom 1 with every corner 4 px or more inside the frame, and the three come in at the extra room's own door and type at its workstations, their PCs on.
- **Shrinking.** Those three, and enough agents at work in the main room for the roster to fit its workstations, leave: the three walk out at the extra room's door, the extra room closes once they are gone and the camera fits the main room at zoom 1 again.
- **Floors.** The server lists a second floor, `omarchy` over `terrarium`, and two agents join on it: the plaques read the two names bottom to top, the second floor stands over the first, its two agents type at its workstations and every other stays on the first, each floor's places hold the rules, the camera frames the stack under zoom 1 with every corner 4 px or more inside the frame, and the stack is saved (`office3d-floors.png`). Once the two leave and the server lists the first floor alone, it shows no plaque and is fitted at zoom 1 again.
- **Overlays and bodies.** Quota meters stand as jars on the coffee machine, a hovered character shows its label over its icon, and wheeled in to the frame's corner, where most characters are off the frame, no icon, label or jar leaves it. Every character is drawn with its far body at the fitted view and with its near one wheeled in.
- **Every seat posed.** Every seat a workstation exactly when a drawn-up chair faces a desk-height top with a PC facing it or a laptop on it, its keyboard that PC's or that laptop's, and every other seat a lounge seat with nothing to type on.
- **Rosters.** Rosters of one, eight, twenty-four and forty agents join the empty office in turn, each agent at work, reading, done, asking for a permission or waiting for input as `office3dRosters.ts` deals them out (mostly at work), and once each roster has settled the office must hold the rules below, open one extra room exactly when the roster outgrows the main room's workstations, frame the open rooms 4 px or more inside the frame with every overlay in it, and is saved ([Rosters](#rosters)). Then every agent leaves before the next roster joins.

At every step no seat or spot is held twice, no agent is on the CTO's seat, an agent at work sits at a workstation outside the CTO's office, an agent with a permission request is in the CTO's office and an agent that is done or waits for input is in the break room off any workstation, and every PC is on exactly while its agent sits at it at work, the CTO's always.

### Tested

`npm run godot:test` runs the GDScript suites of `godot/tests/` headless, with the pinned editor on a fresh copy of the project imported first, at a fixed 60 frames a second and the office's time eight times faster, so characters walk to where they belong within a test, the same on every machine. It fails when a test fails or Godot reports any error, and `godot.yml` runs it on every push and pull request. `office3d_placement_test.gd` builds the office from the very models the export ships and holds it, on synthetic rosters of 0, 1, 8, 24 and 40 agents (at work, reading, done, asking for a permission and waiting for input in turn), to the rules: on the sync that applies the roster and again once every character has arrived, no agent but one with a permission request is placed in the CTO's office or steps into it on any frame on the way, every agent that is done or waits for input is in the break room off any workstation, every agent at work holds a workstation, no seat or spot is held twice, in a wall or out of its room, no extra room opens that the roster does not need and none is missing, the CTO sits at its desk typing with its PC on, and every open room is inside the fitted frame. Further tests hold forty agents at work to two rooms, forty idle ones to the break room, an agent whose request is answered by its next tool, by the request clearing or by its turn ending to be out of the CTO's office on that very sync and on its way, the extra room to open for the 23rd agent and close once it has left, 150 agents to the three extra rooms at most, the fitted zoom to be 1 for the main room alone and under it with every extra room, and a route passing by the CTO's office to go around it. `office3d_floors_test.gd` holds the floors ([Floors](#floors)) to theirs on three named floors and one an agent names before the server does: every agent drawn on its machine's floor and no other, an agent whose machine changes walking out of one floor and in at the other's door, the floors bottom to top as listed, the first at height 0, each at least 16 px clear of the one under it at zoom 1 and raised by whole px, the camera framing the stack under zoom 1 or, under a least zoom of 1, scrolling from its top to its foot, each floor's plaque reading its name, renamed live, an empty floor's included, a name too long for the board cut with an ellipsis, a lone office and one left alone again showing none, and the anchors' colours and FNV-1a's published values for the hash.

### Rosters

`npm run godot:office3d` saves the web export's office with rosters of 1, 8, 24 and 40 agents (`office3dRosters.ts`), each agent dealt out in turn at work, at work, reading, done, at work, asking for a permission and waiting for input, once every character has reached where it belongs and the office has been held to the rules ([Checked](#checked)):

| Agents | Rooms open | Fitted zoom | At a workstation | Of them in the extra room | In the CTO's office | Idle in the break room |
| -----: | ---------: | ----------: | ---------------: | ------------------------: | ------------------: | ---------------------: |
|      1 |          1 |           1 |                1 |                         0 |                   0 |                      0 |
|      8 |          1 |           1 |                5 |                         0 |                   1 |                      2 |
|     24 |          2 |       0.751 |               15 |                         0 |                   3 |                      6 |
|     40 |          2 |       0.751 |               24 |                         2 |                   5 |                     11 |

Twenty-four agents outgrow the main room's 22 workstations, so the extra room opens though the fifteen at work all fit the main room: every agent has a desk to go to when its turn starts. With forty, the two agents at work past the main room's workstations type in the extra room. Some agents at work sit at the break room's café tables, which are workstations, while the agents with nothing to do wait on its sofas and stools and stand around it.

![One agent: at work at a workstation, the CTO at its desk](img/office3d-roster-1.png)

![Eight agents: five at workstations, one asking for a permission in the CTO's office, two resting at the break room's counter](img/office3d-roster-8.png)

![Twenty-four agents: the extra room open beside the main room, fitted under zoom 1](img/office3d-roster-24.png)

![Forty agents: two of them at work in the extra room, five asking for a permission in the CTO's office, eleven resting in the break room](img/office3d-roster-40.png)

## Occlusion

What covers what in the 3D office is decided by the depth buffer, pixel by pixel: no draw order, sort key or render priority is authored anywhere in it, and the renderer sorts nothing but the glass. Its furniture has real volume, built by archetype from the manifest, a chair's back rising from the manifest's `occlusionSplitZ` ([Furniture from the manifest](#furniture-from-the-manifest)), so a chair's back stands in front of a worker sitting in it while its seat is behind them, which a draw order computed from footprints cannot say. Every surface but the glass is opaque and writes depth:

- **The glass.** The partitions' panes and streaks are translucent, by design. They are drawn after everything opaque, tested against its depth, and write none themselves, so whatever stands behind a pane shows through it and whatever stands in front hides it. They are the only surfaces drawn blended, and the only ones the renderer sorts, back to front.
- **A fading character.** A character fading in or out at the door stays opaque: `Character3D` draws each body with a copy of its outfit's material cut by noise (alpha scissor), so every fragment is drawn whole or not at all and the body keeps writing depth. A translucent body would show its far limbs through its near ones, and the renderer would sort it against the glass. The noise is a white 64 × 64 texture whose alpha is random (seeded), read in the body's own space by triplanar mapping, so it moves with the body, and a fragment whose noise is under 1 - opacity is cut. Godot 4.7.2's Compatibility renderer ignores `TRANSPARENCY_ALPHA_HASH`, the stock way to do this (its scene shader declares the hash scale but never cuts a fragment), so the cut is built from alpha scissor, which it honours.

`npm run godot:office3d` checks the office as it loads: before any agent comes in, `SceneStats3D.depth_bypasses` lists every mesh with a sorting offset or sorted other than by its bounds' centre, and every surface with a render priority, without the depth test or writing no depth while opaque, and every surface drawn blended. The office must list none of the first and only `partition_glass` and `partition_highlights` of the second. Its empty frame, drawn at the window's pixels with 4× MSAA as the office always is, must also be the same, byte for byte, on all three page loads of the run (the office's and the two frame-time browsers'), but in the box around the CTO, who is typing at its desk from the first frame on: 12 frame px around its head and feet.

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

1. **Blender.** `build.py` runs six stages: `furniture` and `character` are built in code, baked, saved as `sources/<name>.blend` and exported from that state through `office3d/gltf.py`, the same function `export.py` calls. `room`, `extra_room`, `scale` and `catalogue` are generated from the manifest and a layout and exported the same way, with no `.blend`: the manifest and the layout are their sources. The models are regenerated by script, never edited by hand. Parts are copied in a canonical order (bmesh orders what a bevel creates by memory address), so two builds write byte-identical `.glb` files. A `.blend` differs on every save (Blender writes save metadata into it), so commit one only when the code that builds it changed.
2. **glTF.** Binary `.glb`, +Y up (Blender `(col, -row, height)` becomes Godot `(col, height, row)`), normals, `COLOR_0`, custom properties as extras, the skin with its inverse bind matrices, each action an animation sampled on every frame, no cameras or lights.
3. **Godot.** The `.glb` files are not imported into scenes: `godot/models/.gdignore` keeps the editor from scanning or importing them at all, and `GltfModel` reads them at run time with `GLTFDocument` and `GLTFState`. Godot's scene import gives imported nodes random ids, so imported scenes would make every export differ from the last, which `godot/web-export.sha256` forbids. For the same reason every `.tscn` carries a fixed `uid` in its header and a fixed `unique_id` on each node: a scene without them gets random ones on every fresh import.
4. **Web export.** Godot never sees the models, so they are not in `index.pck`, and `npm run godot:export` copies them beside it (`dist/godot/models/`), precompressed and checksummed like the rest. `GltfModel.fetch` downloads the ones a 3D scene reads from `models/` beside the page, in parallel, before the scene builds, and a desktop run reads them from `res://` as before. The office fetches the extra room after its first frame, before it opens `/ws`, since only a roster larger than the room's workstations needs it. When that fetch fails the office opens `/ws` all the same and holds its agents in the rooms it has. So the 2D scene, the default, never downloads them, and it never loads a 3D scene's scripts either: `launch.gd` changes to a scene by path only once it is chosen. The models, `godot/style_b/` and `godot/tests/` are kept out with `.gdignore`, and the preset has no exclude filter, because Godot 4.7.2 applies that filter by erasing each match from the set of exported paths in directory listing order, and each erase moves the set's last path into the gap: the global class and UID caches in `index.pck` then follow the filesystem's listing order, which differs between machines.

| Measured                            | Value                                                                                                                                                                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whole `build.py` run, wall clock    | about 11 s on this machine, most of it the occlusion bakes and the contact proof                                                                                                                                                       |
| `.glb` sizes                        | 967 076 B furniture, 555 760 B character, 1 211 856 B room, 461 748 B extra room, 39 740 B scale, 545 552 B catalogue: 3 781 732 B in all                                                                                              |
| Beside the export, Brotli           | 86 308 B furniture, 48 296 B character, 115 784 B room before the first frame, 45 606 B extra room after it: 295 994 B the office fetches                                                                                              |
| The export's `index.pck`            | 225 160 B, 198 946 B Brotli (198 652 B and 174 519 B before the CTO, the placement rules and the extra rooms, 167 188 B and 145 269 B before the live office's scripts, 1 680 232 B and 308 924 B with M2's models packed in it)       |
| Fetched, read and built at run time | 535 to 1 050 ms fetching the three of the first frame, then 80 to 200 ms furniture, 70 to 100 ms room, 25 to 50 ms character, at a load average of 18 to 40                                                                            |
| Triangles                           | 13 068 for the 38 furniture models and the laptop, 22 634 room shell, 8 812 extra room shell, 1 896 near and 536 far worker. The empty office draws **54 842** before the CTO sits down, and **66 098** with the CTO and twenty agents |

Run times are from one machine (Blender's CPU bake on the build machine, the export in headless Chromium on SwiftShader) and vary between runs.

## Budget

`npm run godot:office3d` loads the 3D office the way `npm run godot:check` loads the 2D one: the real server, Chromium throttled to a 100 Mbit/s LAN with a 2 ms round trip, every byte fetched counted, the first frame being the `terrarium:office3d-ready` mark `office3d.gd` sets after the first frame with the office in it is drawn. It fails past godot:check's own limits on a single load (godot:check holds the median of three, and runs in CI), and reports the payload against the pixel client's. It then times the office's frames in a browser of its own that draws as fast as it can (vsync and the frame rate limit off, so a frame's interval is what it cost), at the fitted view, empty and with twenty agents seated, and fails when the twenty add more than a third to the empty office's median frame.

|                                                | Budget                                  | Pixel client (godot-client.md) | 3D office                                                                                                                                                                |
| ---------------------------------------------- | --------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Compressed payload                             | under 25 MB                             | 8.52 MB                        | **7.63 MB**                                                                                                                                                              |
| Office on screen on a 100 Mbit/s LAN, 2 ms RTT | under 4 s                               | 3.70 s, median of three        | **3.67 s** at a load average of 12, and 3.46, 3.98, 3.99, 4.23 and 5.74 s on earlier builds of the same change at 13 to 40 (3.85 and 3.63 s before it)                   |
| Median frame, twenty agents seated             | at most a third over the empty office's | none                           | **172.2 ms against 178.7 ms empty**, within the noise, with 4× MSAA (214.6 ms, 31 %, without the LOD), 4 % and 18 % on earlier builds of the same change, 12 % before it |
| Console errors and warnings                    | none                                    | none                           | none                                                                                                                                                                     |

The payload is the engine and pack both clients download (7.35 MB) and the models only the 3D scene fetches (250 KB of Brotli before its first frame, and the extra room's 46 KB after it), less than the 2D office, which also fetches a 1.08 MB pixel font and its sheets: [style-b.md](style-b.md#triangles-payload-and-first-frame) has the frame time with and without the LOD, the LOD rules, and the 2D client's numbers before and after the models left the pack. The live office added about 41 KB: 13 KB of models (the character's clips and far body, less the lap laptop) and 29 KB of scripts in the pack, which the 2D office downloads too. The CTO, the placement rules and the extra rooms added 24 KB of Brotli to the pack, and the extra room's model, fetched after the first frame: the first frame fetches and builds what it did before, and the CTO sits down on the frame after it. Its final build, merged with the work icons, took 3.67 s to its first frame at a load average of 12. Earlier builds of it, measured while other work kept the machine at a load average of 18 to 40, took 3.98 to 5.74 s over four loads, two of them past the budget. The three first frames and the frame times before 4× MSAA were measured while the machine ran other work (load average 8 to 14), the two loads and the frame times with it at a load average of 5 to 13. Drawn at the canvas's pixels with 4× MSAA, SwiftShader spends most of a frame rasterising, so twenty agents add less to it than they did to the 640 × 360 frame and the LOD saves less. Chromium's SwiftShader renders on the CPU, so first frames and frame times grow with whatever else the machine runs. The same office measured 3.19 to 3.24 s on a quiet machine before the live agents, and 2D exports of 8.5 to 8.8 MB measured anywhere from 3.0 to 9.5 s on shared CI runners.
