# Godot client: the 3D scene

The Godot export holds a second office scene, in 3D, next to the pixel-art one: low-poly models authored in Blender, flat colours, ambient occlusion and the sun's shadows baked into the models, an orthographic camera on the same 32 × 16 grid. It shows the bundled default layout as a diorama: the room shell, every furniture item at its cell and orientation, a worker seated on every seat, and one worker walking an octagon of eight one-tile legs, one per direction, with a pause at each corner. Every model is generated from the office manifest and the default layout, the same files the 2D client draws. It reads no live state: no layout from `/ws`, no agents.

The 2D scene stays the default. The export starts in it unless told otherwise, and `npm run godot:check` checks it unchanged.

![The 3D office in the web export, at the fitted view](img/office3d-m2.png)

The screenshot is the web export in Chromium (WebGL2 through SwiftShader), taken by `npm run godot:office3d` at the fitted view: the whole room, 12 frame px clear of every edge, in the 640 × 360 frame shown at twice its size.

## Launching it

| Where                     | How                                                        |
| ------------------------- | ---------------------------------------------------------- |
| The server's web export   | `TERRARIUM_GODOT_SCENE=office3d node dist/cli.js`          |
| A desktop run of `godot/` | `godot --path godot -- --scene=office3d`                   |
| The Godot editor          | open `scenes/office3d.tscn` and run the current scene (F6) |

`TERRARIUM_GODOT_SCENE` (`GODOT_SCENE_ENV` in `server/src/constants.ts`) is read once at startup by `parseGodotScene` in `cli.ts`. Unset, empty or `office` serves the export exactly as `npm run godot:export` wrote it. `office3d` makes the server send the export's page, under `/godot/` and at `/` when `TERRARIUM_CLIENT=godot`, with `"args":["--","--scene=office3d"]` in its `GODOT_CONFIG` instead of the empty list the export leaves there, Brotli or gzip as the request accepts. The page is read per request, like the export's other files, and every other file is served as before. Any other value stops the CLI with an error naming it, and a page with no empty argument list to fill stops the server at startup. The switch is independent of `TERRARIUM_CLIENT`: it says which scene the Godot export runs, not which client `/` serves.

The arguments go after `--` because Godot's release web build refuses a scene path on its command line (it is compiled without path overrides). The export's main scene is `scenes/launch.tscn`: `launch.gd` reads the user arguments, finds `--scene=<name>` among `office` (the 2D office, the default), `office3d`, `furniture3d` (the showroom), `scale_check3d` (the scale check) and `grid_proof3d`, and changes to that scene on its first frame. An unknown name logs an error and runs the 2D office. The server launches only `office3d`: the other three are reached by `godot:office3d`, which rewrites the page's arguments, or by a desktop run.

## Layout

```
godot/
  scenes/launch.tscn          Main scene: runs the scene the launch arguments name, the 2D office by default
  scenes/office3d.tscn        The 3D office: Office3D (root) → Camera
  scenes/furniture3d.tscn     The showroom: every furniture item of the manifest
  scenes/scale_check3d.tscn   The scale check: a desk, a chair, a monitor and two workers, measured
  scenes/grid_proof3d.tscn    The projection proof's 3 × 3 checker
  scripts/launch.gd
  scripts/office3d.gd         Loads the room and the worker, seats a worker on every seat, walks the octagon
  scripts/furniture3d.gd
  scripts/scale_check3d.gd
  scripts/office_camera_3d.gd The orthographic camera: projection, pixel-exact aim, fit with margins, wheel zoom
  scripts/office_light_3d.gd  The sun (read from the model), the ambient light, the clear colour
  scripts/gltf_model.gd       Reads a .glb at run time and gives it flat Lambert materials
  scripts/character_3d.gd     One character: walked tile to tile in eight directions or seated, turned smoothly, its clips cross-faded, its shadow cast
  scripts/grid_proof3d.gd
  shaders/projected_shadow.gdshader   A character's shadow on the floor
  models/room.glb, furniture.glb, character.glb   Exported by Blender, shipped as they are (importer "keep")
scripts/iso-art/blender/
  build.py                    Builds every model, bakes its occlusion and shadows, saves the character's source and exports the .glb
  export.py                   Exports an open .blend with the shared glTF settings
  office3d/                   The models in code: units, manifest, layout, colorize, meshes, materials, lighting, occlusion, gltf,
                              room (the shell), placement (cells, seats, the walk), office (the room.glb scene), catalog (the showroom),
                              furniture (the archetype of every item), furniture_shape, furniture_parts, furniture_tables,
                              furniture_seating, furniture_plants, furniture_fixtures, furniture_wall, office_palette,
                              character, character_motion
  sources/character.blend
scripts/godot/
  office3d.ts                 npm run godot:office3d: the proof, the checks, the budget and the screenshots
  office3dScene.ts            What the 3D scenes must hold, from the manifest, the layout and the current client's seat rule
  gridProof.ts                The proof's pixel classification and panels
server/src/godotLaunchPage.ts The page with its launch arguments filled in, and its encoding
```

## Camera

`OfficeCamera3D` is an orthographic `Camera3D` on the office manifest's projection. One world unit is one tile (16 world px) and one metre. Grid `(col, row)` at a height is Godot `(col, height, row)`.

| Parameter   | Value                                                                                                                                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projection  | orthographic, `keep_aspect = KEEP_HEIGHT`                                                                                                                                                                                          |
| Azimuth     | 45°, on the +col +row side, looking toward -col -row                                                                                                                                                                               |
| Elevation   | 30° (`rotation = (-30°, 45°, 0)`, Euler YXZ)                                                                                                                                                                                       |
| Frame       | the project's fixed 640 × 360, integer-scaled to the window like the 2D scene                                                                                                                                                      |
| Zoom        | whole steps 1 to 4, and the fitted zoom below 1 when nothing larger fits                                                                                                                                                           |
| Image plane | 32 · zoom / √2 px per unit: 22.627 at zoom 1, 67.882 at zoom 3                                                                                                                                                                     |
| `size`      | 360 / (32 · zoom / √2) units of height: 15.910 at zoom 1, 7.955 at 2, 5.303 at 3, 3.977 at 4                                                                                                                                       |
| Floor tile  | 32 × 16 diamond at zoom 1, 96 × 48 at zoom 3: screen x = 16 · zoom · (col - row), y = 8 · zoom · (col + row)                                                                                                                       |
| Height      | cos 30° · 22.627 = 19.596 px per unit at zoom 1                                                                                                                                                                                    |
| Distance    | `fit` puts the camera 1 unit behind the room's nearest corner along the view axis, `near` 0.5 and `far` 1 unit past its farthest corner, so a layout of any size is drawn whole. 40 units back before a fit, as in the proof scene |
| Pixel snap  | the world origin always lands on a pixel corner (`origin_px`), so at a whole zoom every tile corner does too                                                                                                                       |

A unit square seen from elevation _e_ is sin _e_ times as tall as it is wide on screen, so a 2:1 diamond needs sin _e_ = ½: 30°. 26.565° (atan ½) is the slope of the diamond's edges on screen, not the elevation, and draws a tile 32 × 14.3.

On load the camera fits every corner of the room's bounds, centred, with `FIT_MARGIN_PX` (12) frame px clear on every side: the largest whole zoom that does, as the 2D camera fits the office, or the fractional zoom below 1 that does when even zoom 1 is too large. The default layout's room, walls included, is 608 × 349 px at zoom 1, so it fits at 0.962. A wheel gesture zooms one whole step around the cursor (gestures being wheel events less than 150 ms apart, as in the 2D scene), from a fractional zoom to the next whole one, and back down no lower than the fitted zoom. There is no pan yet.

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

The 3D office is built to real-world scale, one unit a metre, and the 2D art is not: in 2D a desk top is at 12 px and a seat at 6, so a 32 px worker would sit with its knees above the desk. The manifest's heights are mapped onto metres by one line, `units.scaled_height`: 0.17 m + 0.047 m per px, fitted through the reference sizes (a 0.45 m seat at 6 px, a desk top near 0.75 m at 12 px, a monitor's top near 1.4 m at 27 px, a worker near 1.7 m at 32 px), each within 0.04 m. Every manifest height goes through it, the walls' too (solid 40 px, 2.05 m, glass 30 px, 1.58 m), and a surface item's own height is its height above the 2D desk top, `0.047 · (heightZ - 12)`. Only details the 3D office keeps as the 2D office draws them (the slab under the floor, the partition rails) stay in screen px. Widths come from the footprint, one tile being a metre: a desk or table top spans `TABLE_SHARE` (75%) of its footprint each way.

![The scale check: a worker standing and one seated at a desk with a monitor, each reference size measured on the models](img/office3d-m2-scale.png)

The scale check (`scale_check3d`) takes the desk, the cushioned chair and the monitor out of the showroom, puts the monitor on the desk and the chair in front of it with a worker seated, stands a second worker beside them, and measures each size on the models themselves: the worker's bounds, the desk's bounds, the chair's seat point, the monitor's bounds on the desk. `godot:office3d` fails when a value leaves its range.

| Reference                     | Measured | Held to        |
| ----------------------------- | -------: | -------------- |
| Worker, standing (hair tips)  |   1.74 m | 1.6 to 1.8 m   |
| Desk width                    |   1.50 m | 1.2 to 1.6 m   |
| Desk height (top surface)     |   0.73 m | 0.7 to 0.8 m   |
| Chair seat                    |   0.45 m | 0.43 to 0.47 m |
| Monitor top, standing on desk |   1.44 m | 1.3 to 1.5 m   |

`build.py` prints the same sizes measured in Blender (`reference_sizes_units`).

## Room shell

`build.py`'s `room` stage generates the shell from `assets/office-manifest.json` and a layout (the highest `default-layout-<N>.json` the server would serve, or `--layout <path>`), with no geometry placed by hand. Only layout version 1, revision 3 is read: the 2D client's migrations of older layouts are not ported.

- **Floor.** One quad per floor tile at height 0, split 4 × 4 so the baked occlusion and shadows have vertices to vary across, coloured with the mean of its floor texture colourised as the 2D client colourises it (`colorize.py` ports `colorizeSprite` and `flatColorizeSprite`, rounding included). A glass partition stands on the slab's colour, the dark band the 2D office shows under it.
- **Slab.** The `FLOOR_SLAB_PX` (5 px, 0.255 units) faces below each open +row and +col edge, as the 2D slab draws them: the floor ends in a dark plinth on its two open sides.
- **Walls.** A wall tile open behind it (at -row or -col) is a solid box of the full tile, 2.05 m tall, in its tile colour's flat colour or the 2D default, with a 0.08 m skirting board along each face it turns to the floor. Its faces are split into quarter-metre cells, so the occlusion an item hung on it bakes stays close round the item. Every other wall tile is a glass partition 1.58 m tall: a 2-world-px pane between a 3 px base rail and a 2 px top rail, with 1 world px posts. It runs along cols when a wall neighbours it left or right, along rows when one does above or below. At a junction, where walls neighbour it both ways, a pane runs from the tile's centre to each wall neighbour only, round one post at the centre, so partitions meet in an L or a T and never cross.
- **Diorama.** The default layout's solid walls are its -row and -col edges, so the room is cut away on its two front sides: two walls in the back corner, closed end caps where they stop, the floor bounded by its skirting and its slab, and nothing behind it but the clear colour.

**Floor zones** keep the layout's floor textures and tile colours, so they differ by colour as in the 2D office:

| Zone                      | Floor texture        | Colour    |
| ------------------------- | -------------------- | --------- |
| Open office and corridors | `floor_5` brick      | `#cab291` |
| The CTO's office          | `floor_5` brick      | `#9f6a44` |
| Lounge and kitchen        | `floor_3` small tile | `#b0b5b9` |
| Meeting room              | `floor_2` large tile | `#b6bfc3` |

The layout is read when the models are built, not at run time: a different `layout.json` needs `build.py -- --layout <path>` and a new export.

## Furniture

Every item of the office manifest is modelled by `furniture.py`'s `ARCHETYPES`: one archetype function per kind of item, hand-modelled in code from bevelled boxes, prisms, frustums and faceted spheres, and sized by each item's own manifest entry, so a manifest change rebuilds the geometry. An item the table does not name, or an archetype for no item, stops the build (`check_archetypes`). Each archetype builds its item around the centre of its footprint with its front (where a sitter faces, a screen shows, a picture stands out of its wall) toward -Y, the office's +row, the `front` orientation.

| Archetype                                                                                             | Items                                                                                                                           | From the manifest                                                                                                      |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `desk`, `executive_desk`                                                                              | DESK, EXEC_DESK                                                                                                                 | footprint (top at 75% of it), `heightZ` as the top surface                                                             |
| `round_table`, `meeting_table`, `coffee_table`, `kitchen_counter`                                     | SMALL_TABLE, MEETING_TABLE, COFFEE_TABLE, KITCHEN_COUNTER                                                                       | footprint, `heightZ` as the top surface                                                                                |
| `office_chair`                                                                                        | CUSHIONED_CHAIR, EXEC_CHAIR                                                                                                     | footprint, `seatZ`, `occlusionSplitZ` as the backrest's base, `heightZ` as its top                                     |
| `side_chair`, `sofa`, `bench`, `stool`                                                                | WOODEN_CHAIR, SOFA, CUSHIONED_BENCH, WOODEN_BENCH, STOOL                                                                        | footprint (a sofa cushion per tile), `seatZ`, `heightZ`                                                                |
| `bush_plant`, `snake_plant`, `tree_plant`, `cactus`, `empty_pot`, `planter_box`                       | PLANT, PLANT_2, LARGE_PLANT, CACTUS, POT, RUG_PLANT                                                                             | footprint (the pot), `heightZ` as the foliage's top                                                                    |
| `bin_can`, `fridge`, `water_cooler`, `floor_lamp`                                                     | BIN, FRIDGE, WATER_COOLER, FLOOR_LAMP                                                                                           | footprint, `heightZ`                                                                                                   |
| `monitor`, `coffee_machine`, `mug`                                                                    | PC, COFFEE_MACHINE, COFFEE                                                                                                      | `placement` surface: `heightZ` above the desk top, the screen lit when the variant is on                               |
| `picture`, `whiteboard`, `kanban_board`, `clock`, `television`, `sign`, `wall_shelf`, `hanging_plant` | SMALL_PAINTING, SMALL_PAINTING_2, LARGE_PAINTING, WHITEBOARD, KANBAN_BOARD, CLOCK, WALL_TV, CTO_SIGN, WALL_SHELF, HANGING_PLANT | `placement` wall: hung on the wall face along the footprint's front edge, footprint as its width, `heightZ` as its top |
| `bookshelf`                                                                                           | BOOKSHELF, DOUBLE_BOOKSHELF                                                                                                     | `placement` wall: stands on the floor against the wall face, `heightZ` as its top, a shelf every 0.4 m                 |

Two choices an archetype makes on its own: a mug is drawn mug-sized (0.1 m), since the manifest's height for COFFEE is the 2D sprite's rising steam, and a double bookshelf (45 px, 2.29 m) stands taller than the 2.05 m wall behind it, as it does in 2D.

**Placement.** The `room` stage places every item of the layout (`placement.py`), each its own object named by its uid under the `Furniture` empty, at the centre of its footprint (right and left footprints transposed) and turned to its variant's orientation: front 0°, right 90°, back 180°, left -90°, an item with no orientation front. A floor or wall item stands on the floor, and a wall item on a glass partition moves back half a tile to the pane through the partition's middle. A surface item stands on the top of the desk-category item under its first tile, at that item's height, or at the 2D desk height (12 px) on none. The default layout places 92 items of 32 kinds, all its wall items on solid walls, and `godot:office3d` requires each, by uid, at its cell and rotation with triangles drawn.

**Palette** (`office_palette.py`, from the 2D art's palette where it has the colour): warm wood (`#c98b52`, `#dcab74`, `#7a4528`) for desk and table tops, chair frames and shelves, off-white (`#f1ede4`, `#f6f1e2`) for worktops, the fridge, the water cooler, boards and pots, charcoal (`#2e3036`, `#4a4d55`) for frames, legs, bases and screens, teal (`#3fa59a`, `#2a7d75`) for office chairs, the sofa and the kitchen cabinets, coral (`#e9785f`) for side chair and bench cushions, the sofa's cushions, mugs and picture accents, greens (`#5fae4e`, `#3e7d3a`, `#8fd36a`) and terracotta for plants. Walls and floors keep the layout's colours.

### The showroom

![Every furniture item of the manifest, in its first variant and front orientation](img/office3d-m2-furniture.png)

`build.py`'s `furniture` stage builds every manifest item side by side on one floor, `godot/models/furniture.glb`: wall items first along a back wall, the others in rows toward the viewer, a surface item on a plinth at the 2D desk height, each its own object named by its id and each seat of a sittable item an empty child on its seat point. The layout places 32 of the 38 items (CACTUS, POT, CUSHIONED_BENCH, WOODEN_BENCH, BOOKSHELF and DOUBLE_BOOKSHELF are in the manifest only), so the showroom is where all 38 are drawn: `furniture3d` shows it lit as the office, and `godot:office3d` fails unless every manifest id, and nothing else, is drawn there.

## Seats and sitters

Every footprint tile of every item the manifest gives a `seatZ` is a seat, found as the current client finds them (`placement.list_seats`, `layoutToSeats` in the webview): its id is the item's uid on its first tile, then `uid:1`, `uid:2`, and it faces the item's orientation (front down, back up, right right, left left), else the first desk tile next to it (up, down, left, right), else down. The `room` stage puts one empty per seat under `Seats`, named `Seat_<id>` with `:` as `_`, on the seat point (the tile's centre at the seat height, 0.45 m) and turned the way its sitter faces.

`office3d.gd` seats a worker on each: the worker's root on the seat point, playing `sit`. The default layout has 33 seats (12 cushioned and 12 wooden chairs, the executive chair, two stools and three two-seat sofas), and `godot:office3d` requires a sitter on each of the current client's seats, at its tile's centre, its seat height and its facing, playing `sit`, and on nothing else.

The walking worker loops on the free floor nearest the layout's centre from which an octagon of one-tile legs crosses no wall, void or floor item (`placement.find_walk_start`, the `WalkStart` empty): around the kitchen counter, from (7, 10).

## Materials and light

The project renders with GL Compatibility, the only renderer the web export runs, so there is no SSAO, no Forward+ lighting and no post-process. The recipe keeps to what WebGL2 draws the same everywhere:

- **Materials.** Blender writes one Principled material per colour (roughness 1, metallic 0, specular 0, no textures), which the glTF carries as a base colour. `GltfModel` turns each into a `StandardMaterial3D` with Lambert diffuse, specular disabled, roughness 1, metallic 0, and the vertex colours (the baked occlusion and shadows) multiplied into the albedo. The glass pane is the one blended material, `#bfe3f0` at 30% alpha.
- **Sun.** One `DirectionalLight3D` from the viewer's left (horizontal (-0.5, 0.87), toward -col +row), 64° high, energy 0.6. Tops are brightest, faces turned to +row 70% of them and faces turned to +col, which it does not reach, 48%, as the 2D art shades them (100%, 70%, 45%), and shadows fall to the right of what casts them, where the camera sees them. Every model carries the direction as its `Sun` empty, at the unit vector pointing to the sun, and `OfficeLight3D` aims the light by it, so Blender's bake and Godot's light cannot disagree. The light casts no shadow: in Godot 4.7.2's Compatibility renderer a shadowed directional light is added twice once the ambient light is not black, which doubled the office's brightness in the web export (measured on a floor pixel: albedo `#9f6a44` came out `#986643` without shadows and `#dc925d` with them).
- **Ambient.** A flat `#e8eef8` at energy 0.5, no sky, linear tone mapping, the 2D scene's clear colour behind.
- **Characters' shadows.** A character casts its own shadow, `shaders/projected_shadow.gdshader` on a copy of its skinned mesh: every vertex is moved along the sun onto the floor (0.004 units up), and each pixel it covers draws the frame as it was before the transparent pass, darkened by 0.5, the baked shadows' strength. Reading that one copy rather than blending into the frame darkens a pixel once however many triangles or characters cover it, so a character's shadow is exactly as dark as a desk's. It replaces M1's soft disc.

### Occlusion and shadow bake

Every model's occlusion is baked in Blender, into a colour attribute the glTF exporter writes as `COLOR_0`:

1. Build the model, plus whatever should occlude it (the table below lists them).
2. Add a `BYTE_COLOR` attribute named `occlusion` on the face corners of each mesh to bake and make it the active colour attribute.
3. Bake with Cycles on the CPU, seed 0, 256 samples: `bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")`, with the world's AO distance set per model.
4. Soften it: each corner becomes `1 - strength · (1 - occlusion)`.
5. For the office and the showroom, add a sun lamp along the `Sun` direction, 8° wide so the shadows' edges soften, bake `type="SHADOW"` into a second attribute and multiply it in: each corner's value times `1 - 0.5 · (1 - lit)`. 0.5 is the share of a lit floor's light the Godot sun gives (energy 0.6 at 64° against ambient 0.5), so a shadowed surface keeps only the ambient light.
6. Remove the helper occluders and lamp and export with `export_vertex_color="ACTIVE"`.

| Model     | AO distance | Strength | Shadows | Occluders while baking                                 |
| --------- | ----------: | -------: | ------- | ------------------------------------------------------ |
| Character |  0.25 units |      0.7 | no      | itself, a floor under it                               |
| Room      |   0.5 units |     0.85 | yes     | its floor, walls and glass, all 92 items, each other   |
| Showroom  |   0.5 units |     0.85 | yes     | its floor, walls and plinths, all 38 items, each other |

Every item and every wall is baked in place, among everything else the layout puts in the room, so a monitor darkens the desk under it, a desk shades the chair pushed under it and a wall shades the items hung on it, with one recipe throughout. Corners rather than vertices, so a crease between two faces darkens one without bleeding into the other. The bake repeats bit for bit on one machine.

## The character

A worker about 6.5 heads tall (6.2 heads, 1.65 units to the top of the skull, 1.74 m to the tips of the hair, 32 px at zoom 1), from bevelled boxes, prisms and pyramids, in `char_0.png`'s palette: skin `#f7c79c`, shirt `#49b3a6`, collar `#ffffff`, tie `#2a4b45`, trousers `#4a5a78`, shoes `#55311c`, hair `#8a5532`, eyes `#2a1e1a`. 1 128 triangles.

- **Rig.** A 12-bone skeleton (root, hips, spine, head, and each side's upper arm, forearm, thigh and shin) and one skinned mesh. Every part follows exactly one bone with full weight, so nothing stretches.
- **Clips.** `walk` lasts 0.6 s, the 2D walk's four frames of 0.15 s, `idle` 2 s, the 2D idle's two frames of 1 s, and `sit` 2 s. All are keyed on every frame at 40 fps from periodic functions of the cycle's phase, so the last frame equals the first and the loop has no seam. The walk swings the legs ±26° with the swinging knee bent up to 38° and the arms ±22°, drops the hips just enough to keep the leading heel on the floor, and twists and leans a little. The idle breathes and nods. `sit` lowers the hips so the seat of the trousers rests on the root (the hip joint 0.07 units above it), thighs 80° forward and shins hanging straight, leans in 5° with the hands forward over the lap, and breathes: with the root on a 0.45 m seat point the feet reach the floor. No clip moves or turns the root.
- **Eight directions.** `Character3D` walks a route of tiles, each step to one of the eight neighbours, at 1.283 units per 0.6 s cycle, the ground the walk covers per cycle, so the feet do not slide. It faces each step (yaw `atan2(dcol, drow)`, +row being the model's front), turning at 540° a second rather than snapping, and cross-fades its clips over 0.2 s, the clip under way left where it is. A new facing never restarts or pops the clip. `sit_on` puts it on a seat point, turned the way the seat faces.

`npm run godot:office3d` holds the walking worker to that in the export: after the screenshot it waits for it to walk and idle in all eight facings, and fails if its facing ever turned faster than 540° a second between two frames, which a facing that snapped would. Measured: all eight walked and idled, fastest turn 540° a second.

## Pipeline

```bash
blender -b --factory-startup -P scripts/iso-art/blender/build.py                       # every model
blender -b --factory-startup -P scripts/iso-art/blender/build.py -- --stages room --layout ~/.terrarium/layout.json
blender -b scripts/iso-art/blender/sources/character.blend -P scripts/iso-art/blender/export.py -- godot/models/character.glb
npm run godot:export                                                                   # the export, with the models in it
npm run godot:office3d                                                                 # the proof, the checks and the screenshots
```

Blender 4.5 LTS (measured with 4.5.17, its bundled Python 3.11) runs headless, from `--factory-startup` so no user preference changes a model. It is not in `devbox.json` or CI. The scripts run inside Blender's Python, so they have no uv project and no ruff or mypy configuration of their own.

1. **Blender.** `build.py` builds the character in code, bakes its occlusion, saves it as `sources/character.blend` and exports `godot/models/character.glb` from that state through `office3d/gltf.py`, the same function `export.py` calls. The showroom and the room are generated and exported the same way, with no `.blend`: the manifest and the layout are their sources. The models are regenerated by script, never edited by hand. Parts are copied in a canonical order (bmesh orders what a bevel creates by memory address), so two builds write byte-identical `.glb` files. A `.blend` differs on every save (Blender writes save metadata into it), so commit one only when the code that builds it changed.
2. **glTF.** Binary `.glb`, +Y up (Blender `(col, -row, height)` becomes Godot `(col, height, row)`), normals and `COLOR_0`, the skin with its inverse bind matrices, each action an animation sampled on every frame, empties as nodes, no textures, cameras or lights.
3. **Godot.** The `.glb` files are not imported into scenes: their importer is `keep`, so the export ships them as they are and `GltfModel` reads them at run time with `GLTFDocument` and `GLTFState`. Godot's scene import gives imported nodes random ids, so imported scenes would make every export differ from the last, which `godot/web-export.sha256` forbids. The office reads `character.glb` once and duplicates the worker for each of its 34 characters.

## Budget

`godot:office3d` loads the office on the LAN `godot:check` states its budget for (100 Mbit/s, 2 ms round trip, Chromium throttled) and fails past that budget. The pixel client's figures are the 2D scene's in [godot-client.md](godot-client.md#budget).

| Measured                                 | 3D office                                                                        | Pixel client (2D scene) |
| ---------------------------------------- | -------------------------------------------------------------------------------- | ----------------------- |
| Compressed payload                       | 7.57 MB (the wasm 7.1 MB, the pack with the models 0.39 MB, from 4.0 MB)         | 7.35 MB                 |
| First frame with the office, on that LAN | 2.5 s                                                                            | 2.3 s, budget 4 s       |
| Triangles drawn per frame                | 121 432 (shell 25 152, furniture 19 576, 34 characters and their shadows 76 704) | n/a                     |
| Draw calls per frame                     | 858                                                                              | n/a                     |

| Measured                                  | Value                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| Whole `build.py` run, wall clock          | 21 s (character 0.9 s, showroom 6.4 s, room 13.0 s)                              |
| Occlusion and shadow bakes                | room 3.5 s and 7.4 s, showroom 1.3 s and 4.1 s                                   |
| `.glb` sizes                              | 220 412 B character, 1 347 556 B showroom, 2 301 356 B room                      |
| Read and built at run time, in the export | about 20 ms character, 100 to 140 ms room                                        |
| Triangles                                 | 1 128 character, 25 152 shell, 19 576 the layout's 92 items, 56 to 2 424 an item |

Run times are from one machine (Blender's CPU bake on the build machine, the export in headless Chromium on SwiftShader) and vary between runs.
