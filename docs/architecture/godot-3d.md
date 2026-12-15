# Godot client: the 3D scene

The Godot export holds a second office scene, in 3D, next to the pixel-art one, drawn in direction B ([style-b.md](style-b.md)): low-poly hard-surface models generated in Blender from the office manifest, flat matte colours, soft contact occlusion baked into the models, an orthographic camera on the same 32 × 16 grid. It shows the bundled default layout (22 × 16, revision 3) as a diorama: the walnut floor and its rugs, the two back walls cut away and the glass partitions, every one of its 92 furniture placements generated from the office manifest, a worker typing on each of its 33 seats (at a PC, at a laptop on the table or with a laptop on the lap) and one more walking an octagon of free floor. It reads no live state: no layout from `/ws`, no agents.

The 2D scene stays the default. The export starts in it unless told otherwise, `npm run godot:check` checks it unchanged, and it never downloads the 3D models: the export keeps them beside its pack, and only a 3D scene fetches them.

![The 3D office in the web export at its fitted view](img/office3d.png)

The screenshot is the web export in Chromium (WebGL2 through SwiftShader), taken by `npm run godot:office3d`: the fitted view, zoom 1, so 1 tile is a 32 × 16 diamond in the 640 × 360 frame, drawn at the 1280 × 720 canvas's own pixels with 4× MSAA ([Render resolution](#render-resolution)). The whole diorama is in the frame, 29.6 px from its left and right edges and 12.6 and 13.1 px from its top and bottom. [style-b.md](style-b.md) has the same view rendered by the desktop build at 1920 × 1080, which the web export matches in a 1920 × 1080 window.

## Launching it

| Where                     | How                                                        |
| ------------------------- | ---------------------------------------------------------- |
| The server's web export   | `TERRARIUM_GODOT_SCENE=office3d node dist/cli.js`          |
| A desktop run of `godot/` | `godot --path godot -- --scene=office3d`                   |
| The Godot editor          | open `scenes/office3d.tscn` and run the current scene (F6) |

`TERRARIUM_GODOT_SCENE` (`GODOT_SCENE_ENV` in `server/src/constants.ts`) is read once at startup by `parseGodotScene` in `cli.ts`. Unset, empty or `office` serves the export exactly as `npm run godot:export` wrote it. `office3d` makes the server send the export's page, under `/godot/` and at `/` when `TERRARIUM_CLIENT=godot`, with `"args":["--","--scene=office3d"]` in its `GODOT_CONFIG` instead of the empty list the export leaves there, Brotli or gzip as the request accepts. The page is read per request, like the export's other files, and every other file is served as before. Any other value stops the CLI with an error naming it, and a page with no empty argument list to fill stops the server at startup. The switch is independent of `TERRARIUM_CLIENT`: it says which scene the Godot export runs, not which client `/` serves.

The arguments go after `--` because Godot's release web build refuses a scene path on its command line (it is compiled without path overrides). The export's main scene is `scenes/launch.tscn`: `launch.gd` reads the user arguments, finds `--scene=<name>` among `office` (the 2D office, the default), `office3d`, `grid_proof3d`, `scale_check3d` and `catalogue3d`, and changes to that scene on its first frame. An unknown name logs an error and runs the 2D office. The server only ever names `office3d`. The other three are what `npm run godot:office3d` checks.

## Layout

```
godot/
  scenes/launch.tscn            Main scene: runs the scene the launch arguments name, the 2D office by default
  scenes/office3d.tscn          The 3D office: Office3D (root) → Camera
  scenes/scale_check3d.tscn     A desk, a monitor, a chair and a worker, measured
  scenes/catalogue3d.tscn       Every furniture item of the manifest
  scenes/grid_proof3d.tscn      The projection proof's 3 × 3 checker
  scripts/office3d.gd           Lights the office, places it, seats a typing worker on every seat, walks the octagon
  scripts/office_room_3d.gd     A room Blender generated: its shell, every item and laptop its markers place, its seats
  scripts/furniture_library_3d.gd  The 38 furniture models and the laptops, read once, copied wherever a room places one
  scripts/character_3d.gd       One worker: walked tile to tile in eight directions, or seated typing, in one of its outfits
  scripts/office_light_3d.gd    Direction B's sun, ambient light and backdrop, every 3D scene's
  scripts/office_camera_3d.gd   The orthographic camera: projection, pixel-exact aim, fit, wheel zoom
  scripts/gltf_model.gd         Fetches the models in the web export, reads a .glb at run time, gives it flat Lambert materials
  scripts/scene_capture_3d.gd   Saves a desktop run's render (`--capture=<png>`)
  scripts/scene_stats_3d.gd     Triangles, mesh bounds and frame bounds, for the check
  scripts/scale_check3d.gd, catalogue3d.gd, grid_proof3d.gd
  models/furniture.glb, character.glb, room.glb, scale.glb, catalogue.glb   Exported by Blender, never imported (`.gdignore`), served beside the export
scripts/iso-art/blender/
  build.py                      Builds every model, bakes its occlusion, proves the sitters' contacts, exports the .glb
  export.py                     Exports an open .blend with the shared glTF settings
  office3d/                     The models in code:
    units.py, ergonomics.py     One tile is one metre, the height line, and the desk, seat, keyboard and laptop numbers
    manifest.py, layout.py      What the models are built from
    archetypes/, props.py       The 34 hand-modelled families the 38 furniture items are built by, the laptops
    furniture.py                Every manifest item built by its archetype, and the laptops, their occlusion baked
    placements.py, sitters.py, markers.py   Where a layout puts items, seats, sitters and laptops and the walker, as glTF empties
    shell.py, overlaps.py       The cutaway shell, and the check that no two of its parts overlap
    showcase.py                 The scale check's and the catalogue's layouts
    contact_proof.py            Every sitter's hands on its keys and soles on its floor, on every frame
    figure.py, figure_motion.py, rig.py, seated_pose.py   The 6.5-head figure, its clips and its solved seated poses
    occlusion.py, meshes.py, materials.py, palette.py, gltf.py
  sources/character.blend, furniture.blend
scripts/godot/
  office3d.ts                   npm run godot:office3d: the proof, the checks, the screenshots and the budget
  office3dExpectations.ts       What the checks hold the scenes to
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

`npm run godot:office3d` (after `npm run build` and `npm run godot:export`) opens the export in Chromium with its launch arguments replaced by `--scene=grid_proof3d --zoom=<z> --elevation=<e>`. The proof scene lays a 3 × 3 checker of unit tiles, unlit, and aims `OfficeCamera3D` so the top vertex of tile (0, 0) sits on a pixel corner with the checker centred. For each of the 640 × 360 frame pixels the script requires one uniform 2 × 2 block on the 1280 × 720 canvas, classifies it as background, light or dark tile from the render, and from the office's own projection at the pixel's centre (no centre lies on a diamond edge: the edges cross pixel columns at quarter-pixel heights). Any mismatch at 30° fails the run.

| Elevation | Zoom | Tile      | Pixels compared | Mismatched |
| --------- | ---- | --------- | --------------: | ---------: |
| 30°       | 1    | 32 × 16   |         230 400 |      **0** |
| 30°       | 3    | 96 × 48   |         230 400 |      **0** |
| 26.565°   | 1    | 32 × 14.3 |         230 400 |        874 |
| 26.565°   | 3    | 96 × 42.9 |         230 400 |      7 816 |

![The checker at 30° (top) and 26.565° (bottom), zoom 1 (left) and 3 (right), mismatched pixels in magenta, the 32 × 16 grid in red](img/office3d-grid-proof.png)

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

The library is exported as **one `furniture.glb`**, a root per item, rather than a file per archetype. Godot reads it with one `GLTFDocument` parse (about 100 ms) and copies a root wherever a room places the item, the copies sharing their meshes, and the items share the palette's materials across the whole library. Each root carries glTF extras (item, category, placement, footprint, height in metres, seat height, how far a chair's seat stands drawn up toward what it faces, states, orientations), which Godot reads as node metadata, and each state part says its state. Two roots are props, not manifest items: the laptop a sitter types on at a table and the one on a lap (`props.py`), each modelled round the keyboard numbers of its pose.

![Every item of the manifest once, in the catalogue scene](img/office3d-catalogue.png)

The catalogue scene (`catalogue3d`) shows all 38 items: Blender builds its layout from the manifest (wall items on the two back walls, floor items a tile apart in manifest order, each surface item on the next free tile of a desk), and the check requires every item of the manifest to be placed once, draw triangles and land inside the frame.

## The office from the layout

`build.py`'s `room` stage reads the layout the server would serve (the highest `default-layout-<N>.json`, or `--layout <path>`), the same file the 2D client draws, and exports the shell with an empty for everything the layout puts somewhere, its glTF extras saying what:

- **`Place-<uid>`**, one per furniture placement (92 in the default layout), at the point the item's model goes and turned to its variant's orientation, carrying uid, frame, item, orientation, state, col and row. `OfficeRoom3D` copies the item's model from the library there, showing the placement's state, except that a PC a sitter types at is shown `on`, as the current client turns on what an agent at work faces. An item whose whole footprint is carpet stands on the rug's top, 14 mm up.
- **`Seat-<id>`**, one per seat (33), at the sitter's root and turned to its facing, carrying the pose (`desk` or `lap`), the clip that pose types with and the keyboard's centre. The seats follow the current client's rule: one on every footprint tile of every item the manifest gives a seat height, named after the item's uid (uid, then uid:1, uid:2…), facing the item's orientation, else the first neighbouring desk tile (up, down, left, right), else down. The root is on the floor (or the rug) under the seat cushion: a drawn-up chair's tile centre moved `seat_pull_m` toward what it faces, any other seat's tile centre. `sitters.py` picks the pose ([style-b.md](style-b.md#seated-on-every-seat)), and `office3d.gd` seats a worker on each playing its clip, its phase offset by the golden ratio from the last so the room does not type in step, each worker in one of eight outfits in turn so a full office is not one worker cloned.
- **`Prop-<id>`**, one per laptop (20), where its sitter types, carrying which laptop.
- **`WalkStart`**, the tile a worker starts its octagon from, the octagon's leg length (`leg_tiles`) and the grid step of each leg in turn (`legs`), so the scene walks the very route the floor was checked along: the octagon of free floor (no wall, no item standing on it, no seat) nearest the first desk, its legs along each grid direction in turn, two tiles long where such an octagon fits and one tile otherwise. Its two-tile legs span 7 × 7 tiles, and no such octagon fits the free floor of the furnished default layout, so its walker's legs are one tile long.

Before it exports, the stage proves every sitter's contacts on the placed meshes (`contact_proof.py`) and stops the build if one hand misses its keys or one sole its floor by more than 0.02 mm on any frame of its clip.

`npm run godot:office3d` holds the office to the layout: every placement's frame, item, orientation, state and cell against the layout and the manifest, and its model's turn against its orientation, and every seat against the current client's `layoutToSeats` (id, cell, facing), its marker's turn against its facing, its item's seat height in the library (inside the scale check's range), and its sitter's pose, clip and root on the floor or the rug, with a sitter on it.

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

- **Materials.** Blender writes one Principled material per colour (roughness 1, metallic 0, specular 0), which the glTF carries as a base colour. `GltfModel` turns each into a `StandardMaterial3D` with Lambert diffuse, specular disabled, roughness 1, metallic 0, and the vertex colours (the baked occlusion) multiplied into the albedo. A glowing part (a lit screen, an LED, a lamp's bulb) emits its colour over a black base, so light never brightens it past itself. The glass panes and their streaks are the room's only translucent materials. No model has a texture.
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

Direction B's figure at 6.5 heads, 1.74 m to the top of its hair, bevelled boxes in the palette ([style-b.md](style-b.md#cast)): 1 896 triangles on a 16-bone skeleton (root, hips, spine, head, each side's upper arm, forearm, hand, thigh, shin and foot) and one skinned mesh, every part following exactly one bone with full weight, so nothing stretches.

- **Clips.** `walk` 0.8 s and `idle` 2 s, keyed on every frame at 40 fps from periodic functions of the cycle's phase, so the last frame equals the first and the loop has no seam, the soles on the floor on every frame. `type` and `type_lap`, 1.2 s each, are the two seated typing loops `seated_pose.py` solves, the root on the floor under the seat cushion. No clip moves or turns the root: the scene does.
- **Eight directions.** `Character3D` walks a route of tiles, each step to one of the eight neighbours, at the ground one `walk` cycle covers (the root's extras say how far), so the feet do not slide. It faces each step (yaw `atan2(dcol, drow)`, +row being the model's front), turning its body at 540° a second rather than snapping, and cross-fades `walk` and `idle` over 0.2 s, the clip under way left where it is. A new facing never restarts or pops the clip.
- **Outfits.** `Character3D.dress` recolours the shirt, hair and skin materials of one character only, from eight outfits the root's extras list.

The office walks one worker around the octagon from `WalkStart`, along its `legs` from +col clockwise, with a one-second idle at every corner, so it walks and idles facing all eight directions. `npm run godot:office3d` holds it to that: after the screenshot it waits for the walker to walk and idle in all eight facings, and fails if its facing ever turned faster than 540° a second between two frames, which a facing that snapped would.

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

| Measured                            | Value                                                                                                                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whole `build.py` run, wall clock    | about 9 s on this machine, most of it the occlusion bakes and the contact proof                                                                                      |
| `.glb` sizes                        | 976 376 B furniture, 360 156 B character, 1 185 688 B room, 39 912 B scale, 547 436 B catalogue: 3 109 568 B in all                                                  |
| Beside the export, Brotli           | 87 899 B furniture, 37 729 B character, 112 379 B room: 238 007 B the office fetches                                                                                 |
| The export's `index.pck`            | 167 188 B, 145 269 B Brotli (1 680 232 B and 308 924 B with M2's models packed in it)                                                                                |
| Fetched, read and built at run time | 420 to 460 ms fetching the three, then about 70 ms furniture, 57 ms room, 15 ms character                                                                            |
| Triangles                           | 13 180 for the 38 furniture models and two laptops, 22 290 room shell, 1 896 worker. The office draws **119 858**: shell, 92 placed items, 20 laptops and 34 workers |

Run times are from one machine (Blender's CPU bake on the build machine, the export in headless Chromium on SwiftShader) and vary between runs.

## Budget

`npm run godot:office3d` loads the 3D office the way `npm run godot:check` loads the 2D one: the real server, Chromium throttled to a 100 Mbit/s LAN with a 2 ms round trip, every byte fetched counted, the first frame being the `terrarium:office3d-ready` mark `office3d.gd` sets after the first frame with the office in it is drawn. It fails past godot:check's own limits on a single load (godot:check holds the median of three, and runs in CI), and reports the payload against the pixel client's.

|                                                | Budget      | Pixel client (godot-client.md) | 3D office                                                        |
| ---------------------------------------------- | ----------- | ------------------------------ | ---------------------------------------------------------------- |
| Compressed payload                             | under 25 MB | 8.52 MB                        | **7.56 MB**                                                      |
| Office on screen on a 100 Mbit/s LAN, 2 ms RTT | under 4 s   | 3.70 s, median of three        | **3.36, 3.36 and 3.19 s, median 3.36 s** (3.23 s before 4× MSAA) |
| Console errors and warnings                    | none        | none                           | none                                                             |

The payload is the engine and pack both clients download (7.32 MB) and the three models only the 3D scene fetches (238 KB of Brotli), less than the 2D office, which also fetches a 1.08 MB pixel font and its sheets: [style-b.md](style-b.md#triangles-payload-and-first-frame) has the reduction that took it from 7.62 MB, the LOD rules, and the 2D client's numbers before and after the models left the pack. The first frames at the canvas's pixels with 4× MSAA were measured at a load average of about 13, the 3.23 s before them on a quiet machine (load average under 2), so the two medians are not a like-for-like measure of what the antialiased render costs. Chromium's SwiftShader renders on the CPU, so the first frame grows with whatever else the machine runs: 2D exports of 8.5 to 8.8 MB measured anywhere from 3.0 to 9.5 s on shared CI runners.
