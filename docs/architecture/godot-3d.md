# Godot client: the 3D scene

The Godot export holds a second office scene, in 3D, next to the pixel-art one: low-poly models authored in Blender, flat colours, ambient occlusion baked into the models, an orthographic camera on the same 32 × 16 grid. It is the foundation the 3D office grows from. Today it shows the room shell (floor, slab and walls) generated from the office manifest and the bundled default layout, the first desk of that layout, and one rigged worker walking an octagon of eight legs, one per direction, with a pause at each corner. It reads no live state: no layout from `/ws`, no agents.

The 2D scene stays the default. The export starts in it unless told otherwise, and `npm run godot:check` checks it unchanged.

![The 3D scene in the web export, zoomed one step from the fitted view](img/office3d-m1.png)

The screenshot is the web export in Chromium (WebGL2 through SwiftShader), taken by `npm run godot:office3d`: the fitted view zoomed one wheel step, so 1 tile is a 64 × 32 diamond in the 640 × 360 frame, shown at twice its size.

## Launching it

| Where                     | How                                                        |
| ------------------------- | ---------------------------------------------------------- |
| The server's web export   | `TERRARIUM_GODOT_SCENE=office3d node dist/cli.js`          |
| A desktop run of `godot/` | `godot --path godot -- --scene=office3d`                   |
| The Godot editor          | open `scenes/office3d.tscn` and run the current scene (F6) |

`TERRARIUM_GODOT_SCENE` (`GODOT_SCENE_ENV` in `server/src/constants.ts`) is read once at startup by `parseGodotScene` in `cli.ts`. Unset, empty or `office` serves the export exactly as `npm run godot:export` wrote it. `office3d` makes the server send the export's page, under `/godot/` and at `/` when `TERRARIUM_CLIENT=godot`, with `"args":["--","--scene=office3d"]` in its `GODOT_CONFIG` instead of the empty list the export leaves there, Brotli or gzip as the request accepts. The page is read per request, like the export's other files, and every other file is served as before. Any other value stops the CLI with an error naming it, and a page with no empty argument list to fill stops the server at startup. The switch is independent of `TERRARIUM_CLIENT`: it says which scene the Godot export runs, not which client `/` serves.

The arguments go after `--` because Godot's release web build refuses a scene path on its command line (it is compiled without path overrides). The export's main scene is `scenes/launch.tscn`: `launch.gd` reads the user arguments, finds `--scene=<name>` among `office` (the 2D office, the default), `office3d` and `grid_proof3d`, and changes to that scene on its first frame. An unknown name logs an error and runs the 2D office.

## Layout

```
godot/
  scenes/launch.tscn          Main scene: runs the scene the launch arguments name, the 2D office by default
  scenes/office3d.tscn        The 3D office: Office3D (root) → Camera
  scenes/grid_proof3d.tscn    The projection proof's 3 × 3 checker
  scripts/launch.gd
  scripts/office3d.gd         Loads the models, places the desk and the worker, lights the scene, walks the octagon
  scripts/office_camera_3d.gd The orthographic camera: projection, pixel-exact aim, fit, wheel zoom
  scripts/gltf_model.gd       Reads a .glb at run time and gives it flat Lambert materials
  scripts/character_3d.gd     One character: walked tile to tile in eight directions, turned smoothly, walk and idle cross-faded
  scripts/grid_proof3d.gd
  models/room.glb, desk.glb, character.glb   Exported by Blender, shipped as they are (importer "keep")
scripts/iso-art/blender/
  build.py                    Builds every model, bakes its occlusion, saves the sources and exports the .glb
  export.py                   Exports an open .blend with the shared glTF settings
  office3d/                   The models in code: units, meshes, materials, occlusion, character, character_motion, desk, room, manifest, layout, colorize, gltf
  sources/character.blend, desk.blend
scripts/godot/
  office3d.ts                 npm run godot:office3d: the proof and the screenshot
  gridProof.ts                The proof's pixel classification and panels
server/src/godotLaunchPage.ts The page with its launch arguments filled in, and its encoding
```

## Camera

`OfficeCamera3D` is an orthographic `Camera3D` on the office manifest's projection. One world unit is one tile (16 world px). Grid `(col, row)` at a height is Godot `(col, height, row)`.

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

On load the camera takes the largest whole zoom at which every corner of the room's bounds fits the frame, centred, as the 2D camera fits the office. A wheel gesture zooms one step around the cursor, gestures being wheel events less than 150 ms apart as in the 2D scene. There is no pan yet.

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

## Room shell from the manifest

`build.py`'s `room` stage generates the shell from `assets/office-manifest.json` and a layout (the highest `default-layout-<N>.json` the server would serve, or `--layout <path>`), the same files the 2D client reads, with no geometry placed by hand. Only layout version 1, revision 3 is read: the 2D client's migrations of older layouts are not ported.

- **Floor.** One quad per floor tile at height 0, split 4 × 4 so the baked occlusion has vertices to vary across, coloured with the mean of its floor texture colourised as the 2D client colourises it (`colorize.py` ports `colorizeSprite` and `flatColorizeSprite`, rounding included). A glass partition stands on the slab's colour, the dark band the 2D office shows under it.
- **Slab.** The `FLOOR_SLAB_PX` (5 px, 0.255 units) faces below each open +row and +col edge, as the 2D slab draws them.
- **Walls.** A wall tile open behind it (at -row or -col) is a solid box of the full tile, `solidHeight` (40 px, 2.041 units) tall, in its tile colour's flat colour or the 2D default. Any other wall tile is a glass partition `glassHeight` (30 px, 1.531 units) tall, along cols when a wall neighbours it left or right, along rows when one does above or below, both at a junction: a 2-world-px pane between a 3 px base rail, a 2 px top rail and 1 world px posts, as the 2D partition is drawn.
- **Markers.** Two empties tell the scene where things go: `DeskSpot` at the centre of the first desk's footprint, turned to its orientation, and `WalkArea` at the centre of the 7 × 7 square of free floor nearest that desk.

Carpets and every other furniture item are not in the shell yet. The layout is read when the models are built, not at run time: a different `layout.json` needs `build.py -- --layout <path>` and a new export.

## Materials and light

The project renders with GL Compatibility, the only renderer the web export runs, so there is no SSAO, no Forward+ lighting and no post-process. The recipe keeps to what WebGL2 draws the same everywhere:

- **Materials.** Blender writes one Principled material per colour (roughness 1, metallic 0, specular 0, no textures), which the glTF carries as a base colour. `GltfModel` turns each into a `StandardMaterial3D` with Lambert diffuse, specular disabled, roughness 1, metallic 0, and the vertex colours (the baked occlusion) multiplied into the albedo. The glass pane is the one blended material, `#bfe3f0` at 30% alpha.
- **Sun.** One `DirectionalLight3D` from the viewer's front left (horizontal (0.5, 0.87) toward +col +row), 64° high, energy 0.6, so tops are brightest, faces turned to +row mid and faces turned to +col darkest, as in the 2D art. It casts no shadow: in Godot 4.7.2's Compatibility renderer a shadowed directional light is added twice once the ambient light is not black, which doubled the office's brightness in the web export (measured on a floor pixel: albedo `#9f6a44` came out `#986643` without shadows and `#dc925d` with them).
- **Ambient.** A flat `#e8eef8` at energy 0.5, no sky, linear tone mapping, the 2D scene's clear colour behind.
- **Contact shadow.** The worker stands on a soft dark disc (radius 0.34 units, 40% at its centre, unlit, 0.005 units over the floor) in place of the shadow the sun does not cast.

### Ambient occlusion bake

Every model's occlusion is baked in Blender, into a colour attribute the glTF exporter writes as `COLOR_0`:

1. Build the model, plus whatever should occlude it: a floor under the desk, the first desk standing in the room.
2. Add a `BYTE_COLOR` attribute named `occlusion` on the face corners of each mesh to bake and make it the active colour attribute.
3. Bake with Cycles on the CPU, seed 0, 256 samples: `bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")`, with the world's AO distance set per model.
4. Soften it: each corner becomes `1 - strength · (1 - occlusion)`.
5. Remove the helper occluders and export with `export_vertex_color="ACTIVE"`.

| Model     | AO distance | Strength | Occluders while baking   |
| --------- | ----------: | -------: | ------------------------ |
| Character |  0.25 units |      0.7 | itself, a floor under it |
| Desk      |   0.4 units |     0.85 | a floor under it         |
| Room      |   0.8 units |     0.85 | its walls, the desk      |

Corners rather than vertices, so a crease between two faces darkens one without bleeding into the other. The bake repeats bit for bit on one machine.

## The desk

Sized from the manifest's `DESK`: its `front` footprint (2 × 1 tiles, inset 0.04 units each side) and its `heightZ` (12 px) as the height of its top surface, 0.612 units. A top, an edge band, two side panels and a modesty panel on the back half. Its origin is the centre of its footprint on the floor and its front (the sitter's side) faces +row, so the scene turns it about that point to the layout's orientation: front 0°, right 90°, back 180°, left -90°. 268 triangles.

## The character

A worker about 6.5 heads tall (6.2 heads, 1.65 units or 32 px at zoom 1, to the top of the skull, 6.6 to the tips of the hair), from bevelled boxes, prisms and pyramids, in `char_0.png`'s palette: skin `#f7c79c`, shirt `#49b3a6`, collar `#ffffff`, tie `#2a4b45`, trousers `#4a5a78`, shoes `#55311c`, hair `#8a5532`, eyes `#2a1e1a`. 1 128 triangles.

- **Rig.** A 12-bone skeleton (root, hips, spine, head, and each side's upper arm, forearm, thigh and shin) and one skinned mesh. Every part follows exactly one bone with full weight, so nothing stretches.
- **Clips.** `walk` lasts 0.6 s, the 2D walk's four frames of 0.15 s, and `idle` 2 s, the 2D idle's two frames of 1 s. Both are keyed on every frame at 40 fps from periodic functions of the cycle's phase, so the last frame equals the first and the loop has no seam. The walk swings the legs ±26° with the swinging knee bent up to 38° and the arms ±22°, drops the hips just enough to keep the leading heel on the floor, and twists and leans a little. The idle breathes and nods. Neither moves nor turns the root.
- **Eight directions.** `Character3D` walks a route of tiles, each step to one of the eight neighbours, at 1.283 units per 0.6 s cycle, the ground the walk covers per cycle, so the feet do not slide. It faces each step (yaw `atan2(dcol, drow)`, +row being the model's front), turning at 540° a second rather than snapping, and cross-fades `walk` and `idle` over 0.2 s, the clip under way left where it is. A new facing never restarts or pops the clip.

The office walks it around an octagon: two tiles in each grid direction in turn, from (1, 0) clockwise, with a one-second idle at every corner, so it walks and idles facing all eight directions.

`npm run godot:office3d` holds it to that in the export: after the screenshot it waits for the worker to walk and idle in all eight facings, and fails if its facing ever turned faster than 540° a second between two frames, which a facing that snapped would. Measured: all eight walked and idled, fastest turn 540° a second.

## Pipeline

```bash
blender -b --factory-startup -P scripts/iso-art/blender/build.py                       # every model
blender -b --factory-startup -P scripts/iso-art/blender/build.py -- --stages room --layout ~/.terrarium/layout.json
blender -b scripts/iso-art/blender/sources/character.blend -P scripts/iso-art/blender/export.py -- godot/models/character.glb
npm run godot:export                                                                   # the export, with the models in it
npm run godot:office3d                                                                 # the proof and the screenshot
```

Blender 4.5 LTS (measured with 4.5.17, its bundled Python 3.11) runs headless, from `--factory-startup` so no user preference changes a model. It is not in `devbox.json` or CI. The scripts run inside Blender's Python, so they have no uv project and no ruff or mypy configuration of their own.

1. **Blender.** `build.py` builds the desk and the character in code, bakes their occlusion, saves them as `sources/<name>.blend` and exports `godot/models/<name>.glb` from that state through `office3d/gltf.py`, the same function `export.py` calls. The room is generated and exported the same way, with no `.blend`: the manifest and the layout are its sources. The models are regenerated by script, never edited by hand. Parts are copied in a canonical order (bmesh orders what a bevel creates by memory address), so two builds write byte-identical `.glb` files. A `.blend` differs on every save (Blender writes save metadata into it), so commit one only when the code that builds it changed.
2. **glTF.** Binary `.glb`, +Y up (Blender `(col, -row, height)` becomes Godot `(col, height, row)`), normals and `COLOR_0`, the skin with its inverse bind matrices, each action an animation sampled on every frame, no textures, cameras or lights.
3. **Godot.** The `.glb` files are not imported into scenes: their importer is `keep`, so the export ships them as they are and `GltfModel` reads them at run time with `GLTFDocument` and `GLTFState`. Godot's scene import gives imported nodes random ids, so imported scenes would make every export differ from the last, which `godot/web-export.sha256` forbids. Reading them at run time costs a few milliseconds.

| Measured                                  | Value                                              |
| ----------------------------------------- | -------------------------------------------------- |
| Whole `build.py` run, wall clock          | 2.2 s (desk 0.4 s, character 0.4 s, room 0.6 s)    |
| Occlusion bakes                           | 0.03 to 0.2 s each                                 |
| `.glb` sizes                              | 18 968 B desk, 194 484 B character, 540 668 B room |
| Read and built at run time, in the export | about 2 ms desk, 20 to 25 ms character, 40 ms room |
| Office on screen, loopback, unthrottled   | 1.9 s                                              |
| Triangles                                 | 268 desk, 1 128 character, 14 976 room             |

Run times are from one machine (Blender's CPU bake on the build machine, the export in headless Chromium on SwiftShader) and vary between runs.
