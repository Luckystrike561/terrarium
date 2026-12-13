# Godot client: the 3D scene

The Godot export holds a second office scene, in 3D, next to the pixel-art one: low-poly models authored in Blender, flat colours, ambient occlusion and the sun's shadow baked into the models, an orthographic camera on the same 32 × 16 grid. It shows the bundled default layout (22 × 16, revision 3) as a diorama: the floor and its carpets, the two back walls and the glass partitions, every one of its 92 furniture placements generated from the office manifest, a worker seated on each of its 33 seats and one more walking an octagon of free floor. It reads no live state: no layout from `/ws`, no agents.

The 2D scene stays the default. The export starts in it unless told otherwise, and `npm run godot:check` checks it unchanged.

![The 3D office in the web export at its fitted view](img/office3d-m2.png)

The screenshot is the web export in Chromium (WebGL2 through SwiftShader), taken by `npm run godot:office3d`: the fitted view, zoom 1, so 1 tile is a 32 × 16 diamond in the 640 × 360 frame, shown at twice its size. The whole diorama is in the frame, 16 px from its left and right edges and 6 and 5 px from its top and bottom.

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
  scripts/office3d.gd           Lights the office, places it, seats a worker on every seat, walks the octagon
  scripts/office_room_3d.gd     A room Blender generated: its shell, and every item its markers place
  scripts/furniture_library_3d.gd  The 38 furniture models, read once, copied wherever a room places one
  scripts/character_3d.gd       One worker: walked tile to tile in eight directions, or seated, with its contact shadow
  scripts/office_light_3d.gd    The sun and ambient light every 3D scene shares
  scripts/office_camera_3d.gd   The orthographic camera: projection, pixel-exact aim, fit, wheel zoom
  scripts/gltf_model.gd         Reads a .glb at run time and gives it flat Lambert materials
  scripts/scene_stats_3d.gd     Triangles, mesh bounds and frame bounds, for the check
  scripts/scale_check3d.gd, catalogue3d.gd, grid_proof3d.gd
  models/furniture.glb, character.glb, room.glb, scale.glb, catalogue.glb   Exported by Blender, shipped as they are (importer "keep")
scripts/iso-art/blender/
  build.py                      Builds every model, bakes its light, saves the sources and exports the .glb
  export.py                     Exports an open .blend with the shared glTF settings
  office3d/                     The models in code:
    units.py                    One tile is one metre, and the line that turns manifest heights into metres
    manifest.py, layout.py      What the models are built from
    archetypes/                 The 33 hand-modelled families the 38 furniture items are built by
    furniture.py                Every manifest item built by its archetype, its occlusion baked
    placements.py, markers.py   Where a layout puts items, seats and the walker, as glTF empties
    room.py, walls.py, glass.py The shell: lightmapped floor and walls, slab and trim, skirting, partitions
    lighting.py, occlusion.py   The sun, lightmap and vertex-colour bakes
    contact_shadow.py           A standing worker's baked contact shadow
    showcase.py                 The scale check's and the catalogue's layouts
    overlaps.py                 Refuses a shell whose parts overlap
    character.py, character_motion.py, meshes.py, materials.py, palette.py, colorize.py, gltf.py, grid_parts.py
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
| Frame       | the project's fixed 640 × 360, integer-scaled to the window like the 2D scene                                                                                                                                                      |
| Zoom        | whole steps 1 to 4                                                                                                                                                                                                                 |
| Image plane | 32 · zoom / √2 px per unit: 22.627 at zoom 1, 67.882 at zoom 3                                                                                                                                                                     |
| `size`      | 360 / (32 · zoom / √2) units of height: 15.910 at zoom 1, 7.955 at 2, 5.303 at 3, 3.977 at 4                                                                                                                                       |
| Floor tile  | 32 × 16 diamond at zoom 1, 96 × 48 at zoom 3: screen x = 16 · zoom · (col - row), y = 8 · zoom · (col + row)                                                                                                                       |
| Height      | cos 30° · 22.627 = 19.596 px per unit at zoom 1                                                                                                                                                                                    |
| Distance    | `fit` puts the camera 1 unit behind the room's nearest corner along the view axis, `near` 0.5 and `far` 1 unit past its farthest corner, so a layout of any size is drawn whole. 40 units back before a fit, as in the proof scene |
| Pixel snap  | the world origin always lands on a pixel corner (`origin_px`), so every tile corner does too                                                                                                                                       |

A unit square seen from elevation _e_ is sin _e_ times as tall as it is wide on screen, so a 2:1 diamond needs sin _e_ = ½: 30°. 26.565° (atan ½) is the slope of the diamond's edges on screen, not the elevation, and draws a tile 32 × 14.3.

On load the camera takes the largest whole zoom at which every corner of every mesh's bounds fits the frame, centred, as the 2D camera fits the office. The default layout is 608 × 349 px at zoom 1 (its 22 + 16 tiles across, its 1.99 m walls and 0.3 m slab up and down), so it fits only at zoom 1. A wheel gesture zooms one step around the cursor, gestures being wheel events less than 150 ms apart as in the 2D scene. There is no pan yet.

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

A surface item's `heightZ` includes the desk top the 2D art draws it on (the `DESK`'s 12 px), so its own height is the line's slope times the difference: a monitor 0.673 m from the foot of its stand to its top, standing on whatever is under it (0.732 m on a desk, 0.956 m on the kitchen counter). The worker is not in the manifest: it stands 1.74 m to the tips of its hair, 1.65 m to its crown.

![A worker beside a desk with its monitor and a task chair, every height measured from the meshes and labelled, a measuring rod banded every 10 cm beside them](img/office3d-scale.png)

The scale check scene (`scale_check3d`) stands a worker beside the scale layout Blender builds from the manifest (a `DESK` with a `PC` on it, on and lit, and a `CUSHIONED_CHAIR`, on a patch of office floor) and measures the meshes as the export draws them: the top of the worker's bounds, the desk's bounds, the top of the monitor's bounds, and the chair's seat where a plumb line dropped through the chair's centre first meets one of its triangles. The labels in the screenshot are those measurements, drawn by the scene, and `npm run godot:office3d` fails if one falls outside its range:

| Measured in the export    | Target       | Measured   |
| ------------------------- | ------------ | ---------- |
| Worker                    | about 1.7 m  | **1.74 m** |
| Desk width                | 1.2 to 1.6 m | **1.60 m** |
| Desk height               | about 0.75 m | **0.73 m** |
| Chair seat                | 0.45 m       | **0.46 m** |
| Monitor top off the floor | about 1.4 m  | **1.41 m** |

The check's ranges are 1.6 to 1.8 m, 1.2 to 1.6 m, 0.70 to 0.80 m, 0.42 to 0.48 m and 1.3 to 1.5 m. The desk is the two-seat `DESK` of two tiles: a desk leaves 0.2 m of its footprint clear at each end, so it is 1.6 m long, centred on its footprint.

## Furniture from the manifest

`build.py`'s `furniture` stage builds every item of `assets/office-manifest.json` from the manifest alone. An archetype is a family modelled by hand in code (a desk, a swivel chair, a potted bush), and the item it builds is sized and set up by the item's manifest entry:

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
| bush, snake plant, tree, cactus, vase      | `PLANT`, `PLANT_2`, `LARGE_PLANT`, `CACTUS`, `POT`                    |
| planter                                    | `RUG_PLANT`                                                           |
| hanging plant                              | `HANGING_PLANT`                                                       |
| bin, mug, fridge, water cooler, floor lamp | `BIN`, `COFFEE`, `FRIDGE`, `WATER_COOLER`, `FLOOR_LAMP`               |
| bookshelf                                  | `BOOKSHELF`, `DOUBLE_BOOKSHELF` (as many shelves as the height holds) |
| clock                                      | `CLOCK`                                                               |
| painting                                   | `SMALL_PAINTING`, `SMALL_PAINTING_2`, `LARGE_PAINTING`                |
| pinboard                                   | `WHITEBOARD`, `KANBAN_BOARD` (a column of notes per tile)             |
| sign                                       | `CTO_SIGN`                                                            |
| wall shelf                                 | `WALL_SHELF`                                                          |

`ARCHETYPES` maps every item id to its archetype, and the build stops when a manifest item has none or an entry names an item the manifest lacks: a missing item is no office at all. Items sharing an archetype differ by their manifest entries (the bookshelf's shelves follow its height, the pinboard's columns its footprint), and colours that differ from one painting or bookshelf to the next are picked from the accent palette by a hash of the item's id, the same on every build.

The library is exported as **one `furniture.glb`**, a root per item, rather than a file per archetype. Godot reads it with one `GLTFDocument` parse (about 100 ms) and copies a root wherever a room places the item, the copies sharing their meshes, and the items share the palette's materials across the whole library. Each root carries glTF extras (item, category, placement, footprint, height in metres, seat height, states, orientations), which Godot reads as node metadata, and each state part says its state.

![Every item of the manifest once, in the catalogue scene](img/office3d-catalogue.png)

The catalogue scene (`catalogue3d`) shows all 38 items: Blender builds its layout from the manifest (wall items on the two back walls, floor items a tile apart in manifest order, each surface item on the next free tile of a desk), bakes it like the office, and the check requires every item of the manifest to be placed once, draw triangles and land inside the frame.

## The office from the layout

`build.py`'s `room` stage reads the layout the server would serve (the highest `default-layout-<N>.json`, or `--layout <path>`), the same file the 2D client draws, and exports the shell with an empty for everything the layout puts somewhere, its glTF extras saying what:

- **`Place-<uid>`**, one per furniture placement (92 in the default layout), at the point the item's model goes and turned to its variant's orientation, carrying uid, frame, item, orientation, state, col and row. `OfficeRoom3D` copies the item's model from the library there, showing the placement's state.
- **`Seat-<id>`**, one per seat (33), at the seat point and turned to the sitter's facing. The seats follow the current client's rule: one on every footprint tile of every item the manifest gives a seat height, named after the item's uid (uid, then uid:1, uid:2…), facing the item's orientation, else the first neighbouring desk tile (up, down, left, right), else down. `office3d.gd` seats a worker on each, playing `sit`, each in one of six shirts in turn so a full office is not one worker cloned.
- **`WalkStart`**, the tile a worker starts its octagon from, the octagon's leg length (`leg_tiles`) and the grid step of each leg in turn (`legs`), so the scene walks the very route the floor was checked along: the octagon of free floor (no wall, no item standing on it, no seat) nearest the first desk, its legs along each grid direction in turn, two tiles long where such an octagon fits and one tile otherwise. Its two-tile legs span 7 × 7 tiles, and no such octagon fits the free floor of the furnished default layout, so its walker's legs are one tile long.

`npm run godot:office3d` holds the office to the layout: every placement's frame, item, orientation, state and cell against the layout and the manifest, and its model's turn against its orientation, and every seat against the current client's `layoutToSeats` (id, cell, facing), its marker's turn against its facing and its height against its item's seat height in the library, with a sitter on it.

Only layout version 1, revision 3 is read: the 2D client's migrations of older layouts are not ported. The layout is read when the models are built, not at run time: a different `layout.json` needs `build.py -- --stages room --layout <path>` and a new export.

## Room shell

- **Floor.** One quad per floor and glass tile, lightmapped at 32 texels a tile. The texture holds every tile's colour times the light the bake leaves it: the tile's floor texture colourised as the 2D client colourises it (`colorize.py` ports `colorizeSprite`, rounding included) and reduced to its mean, and the layout's carpets painted over it, their field in the carpet colour, inset 6 cm from every edge they do not share with more carpet and bordered there for 12 cm in the accent colour. Carpets are painted rather than modelled so furniture standing on one keeps the contact shadow the floor bakes. A glass partition's tile takes the colour of the floor on each side of it. The floor zones are the layout's own: the open-plan office's planks, the kitchen and lounge's tile, the meeting room's pale tile and the CTO office's dark wood are its floor textures and tile colours, the lounge's teal and the CTO's blue carpet its carpets.
- **Edge.** The slab's faces, 0.3 m deep, under every open +row and +col floor edge, and a 5 × 4 cm charcoal trim along those edges, so the floor ends in a finished edge.
- **Walls.** A solid wall on every wall tile open behind it (at -row or -col), the full tile and 1.99 m tall, in the layout's wall colour. Only the faces the camera can see are built (the top, every face toward +row or +col no other wall covers, a face toward -row or -col only where floor or glass is in front of it), each with its own cell of the walls' lightmap and a gutter around it. A skirting board 8 cm high, the wall's colour at 60%, runs along every face that meets floor, each stopping short of the board it meets in an inside corner.
- **Glass partitions.** Every other wall tile, 1.54 m tall: a pane between an 8 cm base rail and a 5 cm top rail, a post at every end of a run on a tile edge. A partition runs along cols when a wall neighbours it left or right, along rows when one does above or below, and at a junction of both each run goes from one 8 cm post at the tile's centre to the neighbour it reaches, so the partitions of a T or an L meet without crossing or overlapping.

`overlaps.py` checks the shell before it is baked: every part (a box or a quad, its own island of vertices) against every other, and the build stops when two share any volume. The default layout, the scale layout and the catalogue all measure **0 overlapping parts** among their edge trims, skirting, glass frames and panes.

## Materials and light

The project renders with GL Compatibility, the only renderer the web export runs, so there is no SSAO, no Forward+ lighting and no post-process. The recipe keeps to what WebGL2 draws the same everywhere:

- **Materials.** Blender writes one Principled material per colour (roughness 1, metallic 0, specular 0), which the glTF carries as a base colour. `GltfModel` turns each into a `StandardMaterial3D` with Lambert diffuse, specular disabled, roughness 1, metallic 0, and the vertex colours (the baked light) multiplied into the albedo. A glowing part (a lit screen, an LED, a lamp's bulb) emits its colour over a black base, so light never brightens it past itself. The floor's and the walls' lightmaps are their materials' textures, filtered linearly. The glass pane is the one translucent material of the room, `#bfe3f0` at 30% alpha, and a worker's contact shadow the other.
- **Palette** (`palette.py`), after the reference: warm wood `#c98b52` (desk tops, chairs, planters, frames), off-white `#efe9df` (counters, fridge, café tables, pots), charcoal `#34373e` (desk panels, chair bases, monitors, frames), teal `#2a9d8f` and coral `#e9765b` accents (upholstery, the vase, the stools, the bench, books, notes and canvases, with mustard and sky), and greens `#5fae4e`, `#8fd36a`, `#3e7d3a` for the plants. Walls, floors and carpets take the layout's colours.
- **Sun.** `OfficeLight3D`: one `DirectionalLight3D` from the viewer's front left (horizontal (0.5, 0.87) toward +col +row), 64° high, energy 0.6, so tops are brightest, faces turned to +row mid and faces turned to +col darkest, as in the 2D art. It casts no shadow: in Godot 4.7.2's Compatibility renderer a shadowed directional light is added twice once the ambient light is not black, which doubled the office's brightness in the web export (measured on a floor pixel: albedo `#9f6a44` came out `#986643` without shadows and `#dc925d` with them). The shadow it would cast is baked instead.
- **Ambient.** A flat `#e8eef8` at energy 0.5, no sky, linear tone mapping, the 2D scene's clear colour behind.

### Ambient occlusion and the sun's shadow, baked

Every model's light is baked in Blender by Cycles on the CPU, seed 0, 256 samples, so a bake repeats bit for bit on one machine:

| What                                   | Into                         | AO distance | AO strength | Sun's shadow | Occluders while baking                                                        |
| -------------------------------------- | ---------------------------- | ----------: | ----------: | -----------: | ----------------------------------------------------------------------------- |
| Floor and walls                        | their lightmaps, 32 texels/m |       0.6 m |        0.85 |         0.45 | every item of the layout in its placed state, the walls, the partition frames |
| Slab, trim, skirting, partition frames | vertex colours               |       0.6 m |        0.85 |         0.45 | the same                                                                      |
| A standing worker's contact shadow     | a 64 × 64 lightmap           |       0.6 m |        0.85 |         0.45 | the worker in its standing pose                                               |
| Each furniture item                    | vertex colours               |      0.35 m |        0.85 |         none | itself, a floor under it, a wall behind a wall item                           |
| The worker                             | vertex colours               |      0.25 m |         0.7 |         none | itself, a floor under it                                                      |

1. Build the model and whatever should occlude it. For the room, a copy of every placed item's meshes stands where the layout puts it, in its placed state. For the furniture, every item stands 6 m from the next over one floor, so each sees only its own.
2. For vertex colours, add a `BYTE_COLOR` attribute on the face corners of each mesh to bake and make it active. For a lightmap, give the material an image node and unlink it from the shader while baking: Blender 4.5's Cycles bakes no shadow at all onto a surface whose colour comes from the image being baked.
3. Bake `AO` with the world's AO distance set, then, where the table gives the sun's shadow a strength, `SHADOW` from a sun lamp turned as `OfficeLight3D`'s sun is, 6° wide so its edges are soft.
4. Combine: light = (1 - AO strength · (1 - occlusion)) · (1 - shadow strength · (1 - lit)). A lightmap texel is its colour times that light, stored as sRGB. The contact shadow is black whose alpha is 1 minus that light, so it darkens any floor as the floor's own lightmap would.
5. Remove the occluders and export with `export_vertex_color="ACTIVE"`. A room's lightmaps are embedded as JPEG at quality 90, a quarter of their PNG size since they are opaque and smooth, and the contact shadow as PNG for its alpha.

The furniture's own bakes hold no sun's shadow because the scene turns furniture to four orientations and the sun does not turn with it. The floor beneath an item does hold the item's shadow, since the room is baked with every item where it stands. The glass panes stay out of every bake (`hide_render`), so they neither occlude nor shadow. `Character3D` keeps the contact shadow under a standing worker, unturned with the body because the sun it was baked from is fixed to the office, and hides it on a seated one, whose chair's shadow is already in the floor.

## The character

A worker about 6.5 heads tall (6.2 heads, 1.65 m to the crown, 1.74 m to the tips of the hair), from bevelled boxes, prisms and pyramids, in `char_0.png`'s palette: skin `#f7c79c`, shirt `#49b3a6`, collar `#ffffff`, tie `#2a4b45`, trousers `#4a5a78`, shoes `#55311c`, hair `#8a5532`, eyes `#2a1e1a`. 1 128 triangles, and 2 more for the contact shadow.

- **Rig.** A 12-bone skeleton (root, hips, spine, head, and each side's upper arm, forearm, thigh and shin) and one skinned mesh. Every part follows exactly one bone with full weight, so nothing stretches.
- **Clips.** `walk` lasts 0.6 s, the 2D walk's four frames of 0.15 s, `idle` 2 s, the 2D idle's two frames of 1 s, and `sit` 0.6 s, the 2D typing's two frames of 0.3 s. All are keyed on every frame at 40 fps from periodic functions of the cycle's phase, so the last frame equals the first and the loop has no seam. The walk swings the legs ±26° with the swinging knee bent up to 38° and the arms ±22°, drops the hips just enough to keep the leading heel on the floor, and twists and leans a little. The idle breathes and nods. `sit` drops the hips until the thighs' undersides rest on the root (so the scene puts the root on the seat surface), raises the thighs 80° and hangs the shins back down, leans 5° toward the desk and taps the hands in turn. No clip moves or turns the root.
- **Eight directions.** `Character3D` walks a route of tiles, each step to one of the eight neighbours, at 1.283 m per 0.6 s cycle, the ground the walk covers per cycle, so the feet do not slide. It faces each step (yaw `atan2(dcol, drow)`, +row being the model's front), turning its body at 540° a second rather than snapping, and cross-fades `walk` and `idle` over 0.2 s, the clip under way left where it is. A new facing never restarts or pops the clip.
- **Shirts.** `Character3D.dress` swaps the material Blender named after the shirt colour on one character only.

The office walks one worker around the octagon from `WalkStart`, along its `legs` from +col clockwise, with a one-second idle at every corner, so it walks and idles facing all eight directions. `npm run godot:office3d` holds it to that: after the screenshot it waits for the walker to walk and idle in all eight facings, and fails if its facing ever turned faster than 540° a second between two frames, which a facing that snapped would.

## Pipeline

```bash
blender -b --factory-startup -P scripts/iso-art/blender/build.py                     # every model
blender -b --factory-startup -P scripts/iso-art/blender/build.py -- --stages room --layout ~/.terrarium/layout.json
blender -b scripts/iso-art/blender/sources/furniture.blend -P scripts/iso-art/blender/export.py -- godot/models/furniture.glb
npm run godot:export                                                                 # the export, with the models in it
npm run godot:office3d                                                               # the proof, the checks, the screenshots, the budget
```

Blender 4.5 LTS (measured with 4.5.17, its bundled Python 3.11) runs headless, from `--factory-startup` so no user preference changes a model. It is not in `devbox.json` or CI. The scripts run inside Blender's Python, so they have no uv project and no ruff or mypy configuration of their own.

1. **Blender.** `build.py` runs five stages: `furniture` and `character` are built in code, baked, saved as `sources/<name>.blend` and exported from that state through `office3d/gltf.py`, the same function `export.py` calls. `room`, `scale` and `catalogue` are generated from the manifest and a layout and exported the same way, with no `.blend`: the manifest and the layout are their sources. The models are regenerated by script, never edited by hand. Parts are copied in a canonical order (bmesh orders what a bevel creates by memory address), so two builds write byte-identical `.glb` files. A `.blend` differs on every save (Blender writes save metadata into it), so commit one only when the code that builds it changed.
2. **glTF.** Binary `.glb`, +Y up (Blender `(col, -row, height)` becomes Godot `(col, height, row)`), normals, `COLOR_0`, lightmap UVs and their image (JPEG for a room's lightmaps, PNG for the contact shadow), custom properties as extras, the skin with its inverse bind matrices, each action an animation sampled on every frame, no cameras or lights.
3. **Godot.** The `.glb` files are not imported into scenes: their importer is `keep`, so the export ships them as they are and `GltfModel` reads them at run time with `GLTFDocument` and `GLTFState`. Godot's scene import gives imported nodes random ids, so imported scenes would make every export differ from the last, which `godot/web-export.sha256` forbids. For the same reason every `.tscn` carries a fixed `uid` in its header and a fixed `unique_id` on each node: a scene without them gets random ones on every fresh import.

| Measured                                  | Value                                                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Whole `build.py` run, wall clock          | about 55 s on a loaded machine: furniture 2.1 s, character 0.9 s, room 30 s, scale 1.6 s, catalogue 20 s, nearly all of it the lightmap bakes |
| `.glb` sizes                              | 736 176 B furniture, 212 836 B character, 375 760 B room, 17 320 B scale, 175 032 B catalogue: 1 517 124 B in all                             |
| In the export's `index.pck`               | 1 680 232 B, 308 924 B Brotli (899 068 B and 185 840 B before the furniture, the lightmaps and the scale and catalogue rooms)                 |
| Read and built at run time, in the export | about 80 to 100 ms furniture, 50 to 90 ms room, 15 to 20 ms character                                                                         |
| Triangles                                 | 9 256 for the 38 furniture models, 4 420 room shell, 1 130 worker. The office draws **61 514**: shell, 92 placed items and 34 workers         |

Run times are from one machine (Blender's CPU bake on the build machine, the export in headless Chromium on SwiftShader) and vary between runs.

## Budget

`npm run godot:office3d` loads the 3D office the way `npm run godot:check` loads the 2D one: the real server, Chromium throttled to a 100 Mbit/s LAN with a 2 ms round trip, every byte fetched counted, the first frame being the `terrarium:office3d-ready` mark `office3d.gd` sets after the first frame with the office in it is drawn. It fails past godot:check's own limits, and reports the payload against the pixel client's reference of 7.35 MB (godot-client.md rounds it to 7.3 MB).

|                                                | Budget      | Pixel client, reference | 2D office, same runs | 3D office   |
| ---------------------------------------------- | ----------- | ----------------------- | -------------------- | ----------- |
| Compressed payload                             | under 25 MB | 7.35 MB                 | 8.68 MB              | **7.49 MB** |
| Office on screen on a 100 Mbit/s LAN, 2 ms RTT | under 4 s   | 2.3 s                   | 3.73 s               | **3.08 s**  |
| Console errors and warnings                    | none        | none                    | none                 | none        |

The 2D and 3D columns are `npm run godot:check` and `npm run godot:office3d` run one after the other on one machine, starting with the load average under 4. The reference first frame of 2.3 s was measured on a quieter machine: in these runs the 2D office itself takes 3.7 s, and the 3D office, which fetches no sprite sheets and waits for no layout over `/ws`, is on screen 0.65 s sooner. The 3D office is 0.14 MB over the reference payload and 1.2 MB under the 2D office's.

The 3D models are in the export's one `index.pck`, which the 2D scene downloads too: the 2D office's payload grows by 0.12 MB of Brotli, 10 ms on the LAN. Of the 3D office's first frame, about 1 s is the engine starting, as for the 2D scene, about 0.15 s reading and building the models and about 0.8 s the first draw, which compiles the materials' shaders and draws 61 514 triangles. Chromium's SwiftShader renders on the CPU, so the first frame grows with whatever else the machine runs: 3.01 s with the load average at 10 and 3.62 s with it at 17 in earlier runs.
