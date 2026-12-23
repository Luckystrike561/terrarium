# Godot client: the 3D scene

The Godot export holds a second office scene, in 3D, next to the pixel-art one, drawn in direction B ([style-b.md](style-b.md)): low-poly hard-surface models generated in Blender from the office manifest, flat matte colours, soft contact occlusion baked into the models, an orthographic camera on the same 32 × 16 grid. It shows a modular office on one floor ([The modular office](#the-modular-office)), one floor plan of rooms that share their walls, a doorway open wherever two meet: at its centre the CTO's office with the CTO at its desk and a door in each of its four walls, east of it the break room every machine shares, and round them one room per machine, five desks and a small kitchen corner each, named by a plaque on its back wall in the machine's colour. Live from the server's `/ws`, every agent of every machine is a worker who comes in through a doorway of a room, walks through the doorways to where its agent belongs (a desk of its own machine's rooms at work, the CTO's office with a permission request, the break room otherwise), and plays what its agent does there, with its work icon, label and the quota jars over it ([Live agents](#live-agents)). A machine with more agents than its rooms have desks opens another room beside its first, joined to the plan by a doorway. The office grows by rooms and never shrinks its view under zoom 1: past the frame it scrolls. The modules are the same whatever `layout.json` the server serves, because they are built from the manifest, not from a layout.

The 2D scene stays the default. The export starts in it unless told otherwise, `npm run godot:check` checks it unchanged, and it never downloads the 3D models: the export keeps them beside its pack, and only a 3D scene fetches them.

![The 3D office in the web export at zoom 1: rooms of the server's own machine round the break room, an agent hovered](img/office3d.png)

The screenshot is the web export in Chromium (WebGL2 through SwiftShader), taken by `npm run godot:office3d` at the end of its live run, at zoom 1, so 1 tile is a 32 × 16 diamond in the 640 × 360 frame, drawn at the 1280 × 720 canvas's own pixels with 4× MSAA ([Render resolution](#render-resolution)). The office has grown past the frame, so the view scrolls over it. [Machines](#machines) has two named machines and a populated break room in one frame, and [Rosters](#rosters) has the office with 1, 8, 24 and 40 agents. [style-b.md](style-b.md) has direction B's own renders.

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
  scripts/office3d.gd           Lights the office, places it, opens /ws once it is on screen, hands the messages to the building, frames the camera on the CTO's office
  scripts/office_building_3d.gd The office: its rooms, its seating, its live agents and the roster they share, the machines floorsLoaded lists
  scripts/office_rooms_3d.gd    The floor plan: the CTO's office and the break room, each machine's rooms opened and closed round them on the grid of cells, the landings that fill it, the doorways open where rooms meet, the walks through them
  scripts/office_room_3d.gd     A module Blender generated: its shell, every item and laptop its markers place, its seats, doorways and walkways, at its origin tile, and a machine room's marks
  scripts/machine_plaque_3d.gd  A machine room's name plate on its back wall: a charcoal board, a monitor pictogram lit in the machine's colour, the name in paper white
  scripts/machine_plinth_3d.gd  A band in the machine's colour round the slab of each of its rooms
  scripts/machine_colour.gd     A machine's colour: the three anchors, else direction B's accents by an FNV-1a hash of its name
  scripts/furniture_library_3d.gd  The 38 furniture models and the laptop, read once, copied wherever a room places one
  scripts/office_walkways_3d.gd One room's floor: its walkable tiles, the CTO's office and break room, the standing spots
  scripts/agent_seating_3d.gd   Where each agent belongs, by what it needs and its machine: a desk of its machine's rooms, the CTO's office, the break room, its machine's lobby
  scripts/office_live_3d.gd     The CTO, and the live agents as characters: the rooms each machine needs, in through a doorway, to where each belongs, the clip for what each does, out again
  scripts/office_overlays_3d.gd The work icons, the hovered label and the quota jars, projected every frame and kept in the frame
  scripts/work_icon_3d.gd       One agent's work icon: its six states, the state an agent is in, the chip drawn in frame px
  scripts/live_check_hook_3d.gd The check's view of the live office, read when it asks
  scripts/character_3d.gd       One worker: walking tile to tile in eight directions, sitting down, seated, standing up, fading in or out
  scripts/office_light_3d.gd    Direction B's sun, ambient light and backdrop, every 3D scene's
  scripts/office_camera_3d.gd   The orthographic camera: projection, pixel-exact aim, fit, wheel zoom, scroll
  scripts/gltf_model.gd         Fetches the models in the web export, reads a .glb at run time, gives it flat Lambert materials
  scripts/scene_capture_3d.gd   Saves a desktop run's render (`--capture=<png>`)
  scripts/scene_stats_3d.gd     Triangles, mesh bounds and frame bounds, for the check
  scripts/scale_check3d.gd, catalogue3d.gd, grid_proof3d.gd, occlusion_check3d.gd
  models/furniture.glb, character.glb, cto_office.glb, break_room.glb, machine_room.glb, landing.glb, scale.glb, catalogue.glb   Exported by Blender, never imported (`.gdignore`), served beside the export
  tests/run_tests.gd, office3d_placement_test.gd, office3d_modular_test.gd   npm run godot:test's suites (`.gdignore`, so never exported)
scripts/iso-art/blender/
  build.py                      Builds every model, bakes its occlusion, proves the sitters' contacts, exports the .glb
  export.py                     Exports an open .blend with the shared glTF settings
  office3d/                     The models in code:
    units.py, ergonomics.py     One tile is one metre, the height line, and the desk, seat, keyboard and laptop numbers
    manifest.py, layout.py      What the models are built from
    archetypes/, props.py       The 34 hand-modelled families the 38 furniture items are built by, the laptop
    furniture.py                Every manifest item built by its archetype, and the laptop, their occlusion baked
    modules.py                  The modular office's four modules: the CTO's office, the break room, a machine room and the landing
    placements.py, sitters.py   Where a layout puts items and seats, and each seat's pose, keyboard and laptop
    walkways.py                 The walkable floor, the two doorways, each seat's approach, the CTO's office and the break room, the standing spots
    markers.py                  All of it as glTF empties for the Godot scene
    shell.py, overlaps.py       The cutaway shell, each doorway built closed and open, and the check that no two of its parts overlap
    showcase.py                 The scale check's and the catalogue's layouts
    contact_proof.py            Every seat's soles on its floor, its thighs on its seat's cushion, and a workstation's hands on its keys, in every seated clip, on every frame
    figure.py, figure_motion.py, rig.py   The 6.5-head figure, its walk, idle and raised hand
    seated_pose.py, seated_rest.py, clips.py   Its seated clips, solved against the keyboard and the thighs, and which seat plays which
    occlusion.py, meshes.py, materials.py, palette.py, gltf.py
  sources/character.blend, furniture.blend
scripts/godot/
  editor.mjs, test.mjs          The pinned editor run headless on a fresh copy of the project, and npm run godot:test
  office3d.ts                   npm run godot:office3d: the proof, the checks, the live run, the window shapes, the screenshots and the budget
  office3dExpectations.ts       What the checks hold the scenes to
  office3dLive.ts               The live run: agents sent through the page's /ws, what the office draws for them, the frame time
  office3dRosters.ts            Rosters of 1, 8, 24 and 40 agents, held to the placement rules and saved as screenshots
  office3dMachines.ts           The live run's machines: two more machines listed, their rooms opened and named, their agents in them only, then gone again
  office3dLiveExpectations.ts   What the live office must show, from the modules and the manifest on their own
  office3dOcclusion.ts          The occlusion check's pixel work: who covers whom in each case, what it must show, the panels
  gridProof.ts                  The proof's pixel classification and panels
  stretch.ts                    The project's stretch as the checks hold a page to it: the frame a page of any shape gets, black bars, a resize
server/src/godotLaunchPage.ts   The page with its launch arguments filled in, and its encoding
```

## Camera

`OfficeCamera3D` is an orthographic `Camera3D` on the office manifest's projection. One world unit is one tile. Grid `(col, row)` at a height is Godot `(col, height, row)`.

| Parameter   | Value                                                                                                                                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projection  | orthographic, `keep_aspect = KEEP_HEIGHT`                                                                                                                                                                                          |
| Azimuth     | 45°, on the +col +row side, looking toward -col -row                                                                                                                                                                               |
| Elevation   | 30° (`rotation = (-30°, 45°, 0)`, Euler YXZ)                                                                                                                                                                                       |
| Frame       | 640 × 360 in the camera's px, widened or heightened to the window's shape (640 × 400 at 16:10, 640 × 480 at 4:3), drawn at the window's own resolution ([Render resolution](#render-resolution), [Window shapes](#window-shapes))  |
| Zoom        | whole steps 1 to 4, never under 1                                                                                                                                                                                                  |
| Image plane | 32 · zoom / √2 px per unit: 22.627 at zoom 1, 67.882 at zoom 3                                                                                                                                                                     |
| `size`      | the frame's height / (32 · zoom / √2) units, so a tile is the same diamond in any frame: 15.910 at zoom 1 in a 360 px frame, 7.955 at 2, 5.303 at 3, 3.977 at 4, and 17.678 at zoom 1 in a 400 px one                              |
| Floor tile  | 32 × 16 diamond at zoom 1, 96 × 48 at zoom 3: screen x = 16 · zoom · (col - row), y = 8 · zoom · (col + row)                                                                                                                       |
| Height      | cos 30° · 22.627 = 19.596 px per unit at zoom 1                                                                                                                                                                                    |
| Distance    | `fit` puts the camera 1 unit behind the room's nearest corner along the view axis, `near` 0.5 and `far` 1 unit past its farthest corner, so a layout of any size is drawn whole. 40 units back before a fit, as in the proof scene |
| Pixel snap  | the world origin always lands on a pixel corner (`origin_px`), so every tile corner does too                                                                                                                                       |

A unit square seen from elevation _e_ is sin _e_ times as tall as it is wide on screen, so a 2:1 diamond needs sin _e_ = ½: 30°. 26.565° (atan ½) is the slope of the diamond's edges on screen, not the elevation, and draws a tile 32 × 14.3.

On load the camera takes the largest whole zoom at which every corner of every mesh's bounds fits the frame, centred, as the 2D camera fits the office. An office that does not fit at zoom 1 is framed at zoom 1, centred on the middle of the CTO's office, and scrolls: the camera never goes under zoom 1, where a tile is the 32 × 16 diamond, the plaques' names about 10 frame px tall and every figure about 34 px. When the office opens or closes a room ([The modular office](#the-modular-office)), or the window takes another shape and with it the frame, the camera frames it again the same way, unless the view was dragged or wheeled since: then the view stays where it is, only kept on the office. A wheel gesture zooms one step around the cursor, gestures being wheel events less than 150 ms apart as in the 2D scene, between zoom 1 and 4. Dragging with the left or middle button scrolls the view, as far as keeps the office covering the frame on an axis it overflows, and centred on an axis it fits, the current client's pan clamp.

## Render resolution

The project's window settings are the 2D office's: a 640 × 360 viewport widened or heightened to the window's shape (aspect `expand`) and scaled to the window by any factor, a whole one wherever the window is a whole multiple of the frame, no antialiasing, so its pixel art stays pixel-exact there ([godot-client.md](godot-client.md#rendering-settings)). Drawn that way, the 3D office is rasterised at its frame and scaled up, its edges stair-stepped and its thin parts (partition frames, chair legs, faces) broken. On its first frame `office3d.gd` switches its own window to `canvas_items` stretch with 4× MSAA. The viewport's visible rectangle stays the frame, so the camera still fits the office at zoom 1 of it and the wheel, the scene hooks and the check keep their numbers, while the 3D scene is rasterised at the window's pixels: in a 1920 × 1080 window each frame pixel is 3 × 3 window pixels, the density, framing and MSAA of direction B's reference render ([style-b.md](style-b.md)). Hosted in another viewport (`style_b/office_view.tscn`, which captures that render), it keeps the host's size and MSAA. The 2D office, the proof scene, the scale check and the catalogue keep the project's settings.

![The 3D office in the web export, in a 1920 × 1080 Chromium page](../media/art-direction/style-b-live.png)

Measured on the export served with `TERRARIUM_GODOT_SCENE=office3d`, in a 1920 × 1080 Chromium page on Intel Iris Xe (ANGLE over Mesa, a 144 Hz display), three page loads each, the median of 300 frame intervals per load:

|                              |                           Median frame | 95th percentile |
| ---------------------------- | -------------------------------------: | --------------: |
| 640 × 360 scaled up, no MSAA | 27.7, 20.9 and 20.9 ms, median 20.9 ms |         34.8 ms |
| Window pixels, 4× MSAA       | 27.8, 27.8 and 27.8 ms, median 27.8 ms |         41.6 ms |

Frames land on the display's 6.9 ms vsync, so the change costs one more vsync interval a frame on this GPU, about 48 to 36 frames a second. At a device pixel ratio of 2 (a 3 840 × 2 160 canvas) the median stays 27.7 ms: four times the pixels add no measurable frame time. A page of another shape gets a frame of its own shape and fills it edge to edge ([Window shapes](#window-shapes)). The image is the page's own screenshot: its mean colour matches the reference's within 0.1 of 255 on every channel, and 95.6 % of its pixels are within 16 of the reference's, the rest being the walker and the typing hands, frozen in the reference and live in the page.

## Window shapes

The frame takes the window's shape ([Render resolution](#render-resolution)), so the office fills a window of any shape to every edge. The camera fits it in the frame the window gives, at zoom 1 or more as in a 16:9 window, so a tile stays the 32 × 16 diamond and the plaques and figures keep their size in frame px. A 16:10 or 4:3 frame is taller than the 16:9 one and shows more of an office that overflows it. A window resized to another shape frames the office again, unless the view was dragged or wheeled.

`npm run godot:office3d` loads the office on a tokened page of 2560 × 1600 with twenty agents seated in four rooms of the server's own machine, then resizes the page to 1600 × 1200, 1920 × 1080 and 1440 × 900. At each the page must publish the frame aspect `expand` gives its shape, the camera must frame the office in it as [Camera](#camera) says, no edge of the canvas may be the black bar Godot letterboxes a window in, and the **Connections** button ([godot-client.md](godot-client.md#connections-menu)) must stand as far from the page's bottom-left corner as in the first page (12 px either way).

| Page        | Shape | Frame     | Window px per frame px | Zoom | Office pixels under the Connections button |
| ----------- | ----- | --------- | ---------------------: | ---: | -----------------------------------------: |
| 2560 × 1600 | 16:10 | 640 × 400 |                      4 |    1 |                                          0 |
| 1600 × 1200 | 4:3   | 640 × 480 |                    2.5 |    1 |                                          0 |
| 1920 × 1080 | 16:9  | 640 × 360 |                      3 |    1 |                                         72 |
| 1440 × 900  | 16:10 | 640 × 400 |                   2.25 |    1 |                                          0 |

At zoom 1 the twenty agents' office is 709 × 398 frame px, wider than any of these frames: centred on the CTO's office and kept covering the frame, its left 69 px stay outside the frame at every shape. The 640 × 360 frame of a 16:9 window also leaves out its bottom 38 px, the bottom-left room passing under the button. The 640 × 400 frame of a 16:10 window and the 640 × 480 frame of a 4:3 one hold it whole from top to bottom, centred.

![The 3D office with twenty agents in a 2560 × 1600 page (16:10), the Connections button in the bottom-left corner](img/office3d-2560x1600.png)

![The same office resized to 1600 × 1200 (4:3)](img/office3d-1600x1200.png)

![The same office resized to 1920 × 1080 (16:9)](img/office3d-1920x1080.png)

## Projection proof

`npm run godot:office3d` (after `npm run build` and `npm run godot:export`) opens the export in Chromium with its launch arguments replaced by `--scene=grid_proof3d --zoom=<z> --elevation=<e>`, once for every zoom the camera offers: in a 1280 × 720 page (16:9, the 640 × 360 frame) at 30° and 26.565°, and at 30° in a 1280 × 800 page (16:10, a 640 × 400 frame) and a 1280 × 960 one (4:3, a 640 × 480 frame). The proof scene lays a 3 × 3 checker of unit tiles, unlit, and aims `OfficeCamera3D` so the top vertex of tile (0, 0) sits on a pixel corner with the checker centred. The page must publish the frame aspect `expand` gives its shape, and for each of its frame pixels the script requires one uniform 2 × 2 block on the canvas, classifies it as background, light or dark tile from the render, and from the office's own projection at the pixel's centre (no centre lies on a diamond edge: the edges cross pixel columns at quarter-pixel heights). Any mismatch at 30° fails the run, so no zoom puts a tile off its grid in a frame of any of the three shapes, which a camera sized for the 360 px frame would in the taller ones. The scene publishes the camera's zoom range with its view, and a zoom in that range the script does not prove, or one the camera clamps to another, fails the run too.

| Frame     | Elevation | Zoom | Tile       | Pixels compared | Mismatched |
| --------- | --------- | ---- | ---------- | --------------: | ---------: |
| 640 × 360 | 30°       | 1    | 32 × 16    |         230 400 |      **0** |
| 640 × 360 | 30°       | 2    | 64 × 32    |         230 400 |      **0** |
| 640 × 360 | 30°       | 3    | 96 × 48    |         230 400 |      **0** |
| 640 × 360 | 30°       | 4    | 128 × 64   |         230 400 |      **0** |
| 640 × 360 | 26.565°   | 1    | 32 × 14.3  |         230 400 |        874 |
| 640 × 360 | 26.565°   | 2    | 64 × 28.6  |         230 400 |      3 466 |
| 640 × 360 | 26.565°   | 3    | 96 × 42.9  |         230 400 |      7 816 |
| 640 × 360 | 26.565°   | 4    | 128 × 57.2 |         230 400 |     13 874 |
| 640 × 400 | 30°       | 1    | 32 × 16    |         256 000 |      **0** |
| 640 × 400 | 30°       | 2    | 64 × 32    |         256 000 |      **0** |
| 640 × 400 | 30°       | 3    | 96 × 48    |         256 000 |      **0** |
| 640 × 400 | 30°       | 4    | 128 × 64   |         256 000 |      **0** |
| 640 × 480 | 30°       | 1    | 32 × 16    |         307 200 |      **0** |
| 640 × 480 | 30°       | 2    | 64 × 32    |         307 200 |      **0** |
| 640 × 480 | 30°       | 3    | 96 × 48    |         307 200 |      **0** |
| 640 × 480 | 30°       | 4    | 128 × 64   |         307 200 |      **0** |

![The checker in the 640 × 360 frame at 30° (first row) and 26.565° (second), and at 30° in the 640 × 400 (third) and 640 × 480 frames (fourth), zoom 1 to 4 (left to right), mismatched pixels in magenta, the 32 × 16 grid in red](img/office3d-grid-proof.png)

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

## The modules

`build.py`'s `cto_office`, `break_room` and `machine_room` stages each lay out one module of the office from the manifest (`modules.py`), all three on the same footprint, two back walls and 9 × 7 tiles of floor (`MODULE_SIZE`, 10 × 8 tiles with the walls), and export its shell with an empty for everything the module puts somewhere, its glTF extras saying what:

- **`Place-<uid>`**, one per furniture placement, at the point the item's model goes and turned to its variant's orientation, carrying uid, frame, item, orientation, state, col and row. `OfficeRoom3D` copies the item's model from the library there, showing the placement's state, and the live office turns a PC on while the agent seated at it works, as the current client does.
- **`Seat-<id>`**, one per seat, at the sitter's root and turned to its facing, carrying its cell, the pose (`desk` or `lounge`), the keyboard's centre (a workstation's only), the layout area its tile is in, whether it is reserved and the tile it is sat down on from. The seats follow the current client's rule: one on every footprint tile of every item the manifest gives a seat height, named after the item's uid (uid, then uid:1, uid:2…), facing the item's orientation, else the first neighbouring desk tile (up, down, left, right), else down. The root is on the floor under the seat cushion: a drawn-up chair's tile centre moved `seat_pull_m` toward what it faces, any other seat's tile centre. `sitters.py` picks the pose ([style-b.md](style-b.md#seated-on-every-seat)).
- **`Prop-<id>`**, one per laptop, on the table of each workstation with no PC, where its sitter types.
- **`Doorway-west`** and **`Doorway-north`**, one per doorway, carrying its wall tile, the floor tile before it, the tile behind it in the module beyond, and the names of its closed and its open parts.
- **`Walkways`**, the grid of walkable tiles as rows of `1` and `0`, the zones as rows of `C` (the CTO's office), `B` (the break room) and `-` (neither), the standing spots in order, and the CTO's own seat.

| Module         | What stands in it                                                                                                                                                                                                                                                         | Placements | Seats                                                            | Standing spots |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------: | ---------------------------------------------------------------- | -------------: |
| `cto_office`   | the executive desk with its PC and a mug, the executive chair, two wooden guest chairs at the desk (their laptops on it), a sofa and a coffee table, a floor lamp, two plants, the CTO sign, a wall shelf and two paintings                                               |         15 | 5, all reserved: the CTO's own and four for a permission request |             39 |
| `break_room`   | a kitchen counter with the coffee machine the quota jars stand on and a mug, a fridge, a water cooler, a second counter with two stools, two sofas facing over a coffee table, a floor lamp, three plants, a wall shelf, a hanging plant and a clock                      |         18 | 6 lounge seats, nothing to type on                               |             35 |
| `machine_room` | five workstations (a pod of two desks face to face, a PC and a task chair at each of its four places, and a desk on its own with its PC, chair and a mug) and a kitchen corner (a counter, a fridge, a small table with two stools), two plants, a whiteboard and a clock |         23 | 5 workstations at a PC and 2 lounge stools                       |             35 |
| `landing`      | open floor between rooms: a large plant, two plants, a large and a small painting and a clock                                                                                                                                                                             |          6 | none                                                             |             56 |

`walkways.py` plans the floor characters walk, the same in Blender and Godot:

- **Walkable.** A floor tile no floor item stands on (wall items hang above the floor, surface items stand on a desk), in the largest region of such tiles that steps connect. A step goes to any of the eight neighbours, a diagonal one only when both tiles beside it are walkable, so no step cuts a corner of furniture. The modules have 47, 45, 44 and 60.
- **The doorways.** Every module has the same two, in the middle of its two back walls: west at (0, 4), entered from (1, 4), and north at (5, 0), entered from (5, 1). A module's east and south walls are the west and north walls of the modules beyond them, so two rooms side by side share one wall and the one doorway cut in it. No wall item hangs on a doorway's tile or on the wall its leaf swings against, no floor item stands before the leaf, and the four tiles that meet the doorways, (1, 4), (5, 1), (9, 4) and (5, 7), are walkable in every module (`walkways.py` stops the build otherwise). `shell.py` builds each doorway twice: closed, a plain stretch of wall, and open, a 0.9 × 1.85 m opening with its jamb, sill and charcoal casing, its walnut leaf swung flat against the wall, and the floor and wall that join the module to the one beyond. Godot shows the open one exactly where a room stands beyond the wall, so no door opens onto the void.
- **Approaches.** A seat is sat down on from the walkable neighbour behind it, else beside it, else in front of it, else diagonally behind it, inside the CTO's office for a seat in it and outside it for any other. Every seat of every module has one.
- **The CTO's office.** Every floor tile the first executive chair reaches without stepping through a doorway (a gap of at most two tiles in a wall line), as the current client bounds it: the whole floor of the `cto_office` module, 63 tiles. Its seats are reserved: the executive chair is the CTO's own, and the guest chairs and the sofa are given only to an agent with a permission request.
- **The break room.** Every floor tile the first coffee machine reaches the same way: the whole floor of the `break_room` module. A machine room's kitchen corner has no coffee machine, so it is no break room.
- **Standing spots.** Walkable tiles no seat is approached from, outside every doorway and off the four tiles before the doorways, nearest a doorway first.

Before it exports, each stage proves every seat's contacts on the placed meshes (`contact_proof.py`) in every clip its pose plays, and stops the build if one hand misses its keys or one sole its floor by more than 0.02 mm on any frame, or the thighs do not sink the seated pose's 8 mm into the cushion of the item the seat is on, within the same 0.02 mm, measured by a plumb line onto that item's placed mesh under every vertex of the thighs over the cushion. The 52 seat clips of the three modules measure 0.00 mm at every hand and sole and 8.002 to 8.004 mm into every cushion, so no sitter hovers over its seat.

`npm run godot:office3d` holds every open module to the layout its placements make (the module's grid, its two back walls, each placement at its cell): every placement's frame, item, orientation and state against the manifest, and its model's turn against its orientation, every seat against the current client's `layoutToSeats` (id, cell, facing), its marker's turn against its facing, its item's seat height in the library (inside the scale check's range), its pose (a workstation exactly when a desk-height top with a PC or a laptop is in front of a drawn-up chair), and whether it is reserved, against the current client's rule, and every zone tile and the CTO's seat against the current client's rooms. It also requires five workstations at a PC and the kitchen corner's fridge, counter and small table in every machine room, no seat an agent at work may take in the CTO's office, no seat at all on a landing, every module's two doorways where they belong, and the four modules the same size.

The modules are built from the manifest alone: the 3D office no longer draws the layout the server serves, and the pixel client keeps drawing that layout as before.

## The modular office

`OfficeRooms3D` lays the modules out on one grid of cells, a cell the module's size (10 × 8 tiles), so rooms stand side by side with no gap: a room's west wall is the east wall of the room west of it, its north wall the south wall of the room north of it. Wherever two rooms meet, the doorway in the wall they share stands open, its leaf swung back, and wherever a room has none beyond a back wall, that doorway stands closed in its wall. Every tile, seat and doorway a room reports is in the office's grid, its seats, keyboards, placements and the CTO's seat named `room-<id>/` after it, so no two rooms share a name, and a room keeps its id, its cell and its place on screen for as long as it is open.

- **The CTO's office** at cell (0, 0), always open, the CTO at its desk, and a room or a landing on each of its four sides, so it has an open door in each wall.
- **The break room** east of it at cell (1, 0), always open, the quota jars on its coffee machine.
- **The machine rooms.** One `machine_room` module per machine at least: the machine the server runs on from the first frame, every machine `floorsLoaded` lists, and every machine an agent names. A machine wants a desk for each of its agents, at work or not, so it has max(1, ⌈agents ÷ 5⌉) rooms (`DESKS_PER_ROOM`): an agent always has a desk of its own machine to go to when its turn starts, and rooms do not open and close with every turn. 1 agent is one room, 7 are two, 25 are five.
- **The landings.** A `landing` module, open floor with a few plants and pictures, takes every side of the CTO's office no room takes yet (north and west at the first frame), and the cell of a machine room that closes beside the CTO's office or between rooms that would lose their way to it. A landing no one is in gives up its cell to the next room that wants it, and one the plan no longer needs closes.
- **Where a room opens.** The cells round the CTO's office, three rings deep, are ordered once by how far the middle of each is from the middle of the CTO's office on screen, a height counted 16 ⁄ 9 times a width as the frame is that much wider than tall, ties going to the cell lower on screen, then further left (`cell_order`). A machine's first room takes the first cell of that order that is free (or holds a landing no one is in) and touches an open room, every machine's first room before any machine's next, the machines the server lists first in its order. A machine's next room takes such a cell nearest its first on screen, so a machine's rooms stand together and each joins the plan by a doorway. At most 28 machine rooms are open (`MAX_MACHINE_ROOMS`): past them agents at work stand in their machine's lobby.
- **Closing.** Once a machine wants fewer rooms than it has, its last room closes as soon as no character is in it, on its way through it or in one of its doorways. A machine the server no longer lists and no agent names keeps no room.
- **Walks.** Characters walk the walkable tiles of every open room and the wall tile of every open doorway, one A\* over the whole plan (`route`), a step from one room to the next only through a doorway. A room's **entrance** is the doorway on the way to it from the CTO's office, the CTO's office's own its south door.

An agent never takes a seat in another machine's room. When its machine changes (a new `existingAgents` after a reconnect) it walks on the next sync, through the doorways, to a room of its new machine.

![The floor plan of three machines in the web export at zoom 1: the CTO's office at the centre with an open door in each of its four walls, the break room east of it, terrarium's room south, omarchy's north and work's west, each sharing its wall with the CTO's office](img/office3d-plan.png)

![Dragged to omarchy's two rooms: omarchy 2 north of omarchy, the doorway in the wall they share open, omarchy's own door open onto the CTO's office](img/office3d-plan-overflow.png)

### Machines

Every machine room carries its machine's marks:

- **Named.** The plaque (`MachinePlaque3D`) stands on the top of the room's back wall, centred along it, above every wall item: a 4.0 × 0.8 m charcoal board (`#333537`, 6.8:1 against the mint wall, 2.1:1 against the walnut floor, about 11:1 against the pale backdrop behind it) with a paper-white monitor whose screen is lit in the machine's colour, and the machine's name as the server reports it in paper white (`#F1F4F4`, 11.1:1 on the board), unshaded in Godot's own font with a 0.5 m em, about 10 frame px at zoom 1, cut short with an ellipsis past the board. A machine's second room and the next are numbered after it, `omarchy 2`, `omarchy 3`. A machine the server has not named yet is named after its id, and a renamed one renames its plaques and recolours in the same frame.
- **Coloured.** `MachineColour` gives the three machines the operator knows their anchors (`terrarium` `#4DC5B3`, the reception accent, `omarchy` `#C98E5D`, honey oak, `work` `#625BA8`, the violet binders) and any other name one of seven of direction B's accents by the 32-bit FNV-1a hash of its UTF-8 bytes, trimmed and lower-cased, so a machine keeps its colour on every load, server and build. The plinth band (`MachinePlinth3D`) runs round the two faces of the room's slab the camera sees, 16 cm of its 25, 1 cm proud of it, in the same colour, so a machine's rooms tell apart from another's wherever their plaques are out of the frame.

![Two named machines and the hub in the web export at zoom 1: work's room, terrarium's room, the CTO at its desk and the break room with its idle agents](img/office3d-machines.png)

The quota jars stand on the break room's coffee machine, whatever machine the quotas come from: they are the server's.

## Room shell

`shell.py` builds the cutaway shell of any rectangular layout, the walls and partitions derived from the layout's wall tiles, as [style-b.md](style-b.md#geometry) draws them:

- **Floor and slab.** Walnut planks a tile wide and 8 mm apart, the slab's top showing through the seams, cut every 30 cm only within 35 cm of whatever stands on the floor, a wall or a partition. The slab is 25 cm deep and shows its brown edge under the open +row and +col sides.
- **Walls.** A 15 cm mint wall on the room side of every wall tile the floor ends against at -row or -col, 1.99 m tall, cut on its room face every 25 cm in 9 bands for the occlusion, and a 10 cm lavender baseboard along it, broken where a partition meets it.
- **Glass partitions.** Every other wall tile, full wall height: 5 cm posts on every tile edge, an 8 cm base rail, a 5 cm top rail, 12 mm panes with two white streaks each. A partition runs along cols when a wall neighbours it left or right, along rows when one does above or below, a post standing at each junction, and every floor gap in a partition's line is an open doorway.
- **Rugs.** Each group of the layout's carpet tiles, inset 8 cm, 14 mm thick: a teal base under a cream plate 14 cm in from its edge.

`overlaps.py` checks the shell before it is baked: every part (a box or a quad, its own island of vertices) against every other, and the build stops when two share any volume. The three modules, the scale layout and the catalogue all measure **0 overlapping parts** among their walls, baseboards, partition frames, panes and rugs.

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

`office3d.gd` opens `/ws` once the office's first frame is drawn, so the handshake never delays it, and hands every message to `OfficeBuilding3D` and `OfficeOverlays3D`. `AgentRoster`, the 2D office's, turns the messages into agents, one roster for every machine, and `OfficeLive3D` draws them all, each in the rooms of its machine or the hub ([The modular office](#the-modular-office)). A server that runs where no agent does, as the Docker image does, reaching every agent over SSH, keeps its own machine's room empty, named, beside the rooms its agents work in.

### Boot

The page's `/ws` handshake leaves the assets out: `OfficeFeed` sends `webviewReady` with `includeAssets: false`, so the 6.4 MB of sprite and furniture hex strings the server sends the current client first, which the Godot client never reads, do not come ahead of `existingAgents`. With them, the deployed office drew its roster 8 to 24 s after its socket opened, later in a larger window and with more else for the browser to draw, since it takes the frames in more slowly the more it spends drawing (14.4 s in a 1600 × 1000 window and 24.0 s in a 2400 × 1500 one with the pixel client open beside it). A capture taken before that showed every chair empty. Without them the snapshot comes 460 bytes in and lands 0.33 to 0.44 s after the socket opens, at either size.

The boot ends when the first snapshot is drawn: `OfficeLive3D` draws it the moment it is applied, its agents where they belong, and `office3d.gd` logs `[Godot] office3d boot: N agents applied, M characters spawned`, sets `window.__terrariumOffice3dBoot` to `{ appliedAgents, spawnedCharacters }` and marks `terrarium:office3d-roster` on the page's performance timeline. M is below N only when every place an agent may be given is taken. Anything that captures or measures the live office waits for that mark rather than a delay: how long the page takes to reach it depends on the machine, what it draws then does not. `OfficeFeed` processes before every other node, so the office draws in the same frame whatever the feed applied, and never ends a frame with fewer characters than its roster holds.

### The CTO

The CTO is no agent: `OfficeLive3D` seats it at the CTO's own seat (the `cto_office` module's executive chair, which its `Walkways` marker names) as soon as the office's first frame is drawn, before `/ws` opens and so before any snapshot, whatever the roster holds, typing at its PC, which it turns on. Seating it one frame later keeps the figure's materials, which compile the first time a character is drawn, out of the first frame the budget measures ([Budget](#budget)). It wears the figure's CTO outfit, a charcoal shirt and grey hair (`cto_outfit` in the character's extras, from `figure.CTO_OUTFIT`), which no agent's outfit is. It never walks, never takes a seat an agent may be given and is never in the roster, so it has no work icon or label and is never hovered. There is one CTO, whatever number of machines.

### Where each agent belongs

`AgentSeating3D` says where each agent belongs by what it needs, over the seats and standing spots of the open rooms:

| The agent                       | Belongs                                                                                                                                   | Where that is full  |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| is at work (active, no request) | at a **workstation** of a room of its own machine, in the first of its rooms with one free                                                | its machine's lobby |
| has a permission request        | in the **CTO's office**: one of its seats (the CTO's own excepted), else one of its 39 standing spots                                     | its machine's lobby |
| is done, or waits for input     | in the **break room**, whatever its machine: one of its 6 seats, none with a keyboard before it (sofas, stools), else one of its 35 spots | its machine's lobby |

A **workstation** is a seat with a keyboard before it in a machine room, so no agent at work ever sits on a sofa, a stool or in the CTO's office. An agent at work goes to its saved seat when that is a free workstation of its machine, else to the workstation it last worked at, else to a free one of its machine's rooms, in one of its areas first, then in no area, then anywhere, at random among those (seeded, so a capture is the same on every run). The break room holds 41 agents with nothing to do and the CTO's office 43 with a permission request. A machine's **lobby** is the standing spots of its own rooms, nearest a doorway first, the kitchen corner among them: an agent stands there only while every place it belongs is taken, idling or raising its hand, and moves on as soon as one frees. No agent ever stands or sits in another machine's room.

The placement is decided anew on every change of the roster: when what an agent needs changes, its place changes on that same sync, so an agent whose permission request is answered (its next tool starts, the request clears or its turn ends) is no longer placed in the CTO's office from that state change on, and walks out to its workstation or the break room. No agent but one with a permission request is ever placed in the CTO's office. Walks keep out of it whenever the open rooms leave a way round it: the CTO's office is the hub of the plan, so while a room's only way to the break room is through its doors (the server's own room south of it at the first frame, before a room or a landing fills the cell between), an agent going there crosses it, and never stops in it. An agent standing where it belongs moves to a seat of the same zone as soon as one frees.

Before placing anyone, the office opens the rooms each machine wants, a desk for every agent of the machine, at work or not ([The modular office](#the-modular-office)). Past the 28 machine rooms, agents at work wait in their machine's lobby, and past its spots too an agent is not drawn, the boot record counting it out.

### Coming and going

An agent that joins comes in at the entrance of the room its place is in: its character appears in the doorway, fades in over 0.4 s facing into the room (dissolving, so it still hides and is hidden by depth: [Occlusion](#occlusion)), walks the A\* route of `OfficeRooms3D` to the tile its seat is approached from (or to its standing spot), and sits down. An agent whose place moves stands up if seated and walks there, picking up from the step under way if it was walking, through the doorways when its place is in another room. An agent that leaves stands up, walks to the entrance of the room it is in and fades out in its doorway. The agents of the first snapshot after the page opens were in the office before it was drawn, so they appear where they belong at once. A workstation's PC is on while its agent sits at it at work, and back in the state the layout places it in otherwise, as the current client turns on what an agent at work faces.

### What a character plays

| What the agent does                    | At a workstation | On a lounge seat | Standing     |
| -------------------------------------- | ---------------- | ---------------- | ------------ |
| runs a tool, or writes                 | `type`           | `sit`            | `idle`       |
| runs a tool its module reads with      | `read`           | `sit`            | `idle`       |
| waits for a permission                 | `sit_raise_hand` | `sit_raise_hand` | `raise_hand` |
| is done, or waits for input            | `sit`            | `sit`            | `idle`       |
| is on its way to its seat or a doorway | `walk`           | `walk`           | `walk`       |

A character changes clip by cross-fading over 0.2 s, and starts its loops a golden-ratio step further into a 2.4 s cycle than the last character spawned, so a full office does not move in step.

### Overlays

`OfficeOverlays3D` draws, in a canvas layer over the rooms, each character's work icon, the label of the character under the pointer (the 2D office's `AgentLabel`), and one coffee-bean jar per quota meter (the 2D office's `QuotaJars`) standing 2 px over the break room's coffee machine's top. Each frame, it projects the top of each character's hair (wherever the clip has put the head) and the machine's top through the camera: the icon is centred over the head, its bottom 3 px over it, and the hovered label's bottom 2 px over the icon. All of them keep their size in frame px at every zoom, so an icon's stroke keeps its weight while the camera zooms, and they always face the viewer, because they are drawn in screen space.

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

`npm run godot:office3d` drives the live office through the page's own `/ws`, the server's messages passed through a proxy that adds the check's agents, and holds it, from the modules and the manifest on their own (`office3dLiveExpectations.ts`), to the steps below. The CTO's office and the break room it holds the agents to are the current client's rooms, worked out from each module's own layout, and every room's own zones must be the same tile for tile. Every read of the office in every step fails the run if it draws fewer characters than the roster it received.

- **The CTO.** Before any agent comes in, and again once the office is empty, the CTO sits at its desk typing, its PC on, and no character of the roster is it.
- **Boot.** On a server of its own whose omp sessions already hold the production roster's shape (twenty-four agents, every one done but the last) before the page opens: no asset message reaches the page, the boot record counts all twenty-four applied and spawned, and once settled the one at work types at a workstation of the server's own rooms and every other rests in the break room.
- **First frame.** Exactly the CTO's office, the break room, the server's own machine room and two landings are open, at (0, 0), (10, 0), (0, 8), (0, -8) and (-10, 0), the camera at zoom 1 or more, centred on the CTO's office as far as the office's edge lets it, and the rooms are one floor plan: on the grid's cells, never two on one, each doorway open exactly where a room stands beyond it, an open door in each of the CTO's office's four walls, and every room reached from the CTO's office through open doorways. Every set of rooms the later steps open is held to the same.
- **Seating.** Twenty agents come in, each at the entrance of the room its desk is in, each step of each trail to a walkable neighbour of the office (a diagonal one past two walkable tiles), so from room to room only through an open doorway, the first on the tile inside the entrance, the last on the tile its seat is approached from, each seated on a workstation, playing `type`, its PC on: they fill four rooms of the server's own machine, and four are open.
- **Work states.** Six agents seated think, type and read at their workstations, wait for input and are done and walk to the break room, and are blocked on a permission and walk to the CTO's office: each character plays the table's clip where it ends up and shows that state's work icon, every state's ring or fill clears 3:1 against the mint wall, its shade, and the walnut boards and seams, its glyph 4.5:1 on its fill, and the office is saved at zooms 1, 2 and 3 around where the six sat, the view dragged there first since they sit in two rooms (`office3d-icons-zoom1.png` to `-zoom3.png`), every icon the same 13 × 13 frame px at each.
- **Growing.** One more agent opens a fifth room, joined to the plan by a doorway, then agents at work join until three are past the four rooms' desks: they come in at the new room's entrance and type at its workstations, their PCs on, and the camera stays at zoom 1.
- **Shrinking.** The agents of the later rooms and three more leave: they walk out through their rooms' entrances, and those rooms close once they are gone.
- **Machines.** The server lists `terrarium`, `omarchy` and `work`, and two, six and two agents join on them, some of them idle: each machine has ⌈agents ÷ 5⌉ rooms, the plaques read `terrarium`, `omarchy`, `omarchy 2` and `work`, each painted in its anchor, every agent at work sits in its own machine's rooms and the idle ones in the break room. A room stands beyond each of the CTO's office's four doors, and the view the camera fitted is saved (`office3d-plan.png`, in [The modular office](#the-modular-office)). The view is dragged, as a user would, until both of omarchy's rooms are in the frame, its second joined to its first by a doorway (`office3d-plan-overflow.png`), then until two plaques and the populated break room are, at zoom 1, and saved (`office3d-machines.png`, in [Machines](#machines)). Once the agents leave and the server lists the server's own machine alone, the other machines' rooms close.
- **Overlays and bodies.** Quota meters stand as jars on the break room's coffee machine, a hovered character shows its label over its icon, and wheeled in to the frame's corner, where most characters are off the frame, no icon, label or jar leaves it. Every character is drawn with its far body at zoom 1 and with its near one wheeled in.
- **Every seat posed.** Every seat of every module a workstation exactly when a drawn-up chair faces a desk-height top with a PC facing it or a laptop on it, its keyboard that PC's or that laptop's, and every other seat a lounge seat with nothing to type on.
- **Rosters.** Rosters of one, eight, twenty-four and forty agents join the empty office in turn, on a page of their own, each agent at work, reading, done, asking for a permission or waiting for input as `office3dRosters.ts` deals them out (mostly at work), and once each roster has settled the office must hold the rules below, have exactly ⌈agents ÷ 5⌉ rooms of the server's own machine open, all of them one floor plan, stay at zoom 1 with every overlay in the frame, and is saved ([Rosters](#rosters)). Then every agent leaves before the next roster joins.

At every step no seat or spot is held twice, no agent is on the CTO's seat, an agent at work sits at a workstation of its own machine's rooms, no character is in another machine's room, an agent with a permission request is in the CTO's office and an agent that is done or waits for input is in the break room off any workstation (a lobby spot of its own machine only while its zone is full), every PC is on exactly while its agent sits at it at work, the CTO's always (read again for up to 5 s, since a character starts typing one frame before the sync that turns its PC on), and the zoom is never under 1: an axis the office fits is centred to 1 px, and on an axis it overflows the frame lies inside the office.

### Tested

`npm run godot:test` runs the GDScript suites of `godot/tests/` headless, with the pinned editor on a fresh copy of the project imported first, at a fixed 60 frames a second and the office's time eight times faster, so characters walk to where they belong within a test, the same on every machine. It fails when a test fails or Godot reports any error, and `godot.yml` runs it on every push and pull request. `office3d_placement_test.gd` builds the office from the very models the export ships and holds it, on synthetic rosters of 0, 1, 8, 24 and 40 agents of the server's own machine (at work, reading, done, asking for a permission and waiting for input in turn), to the rules: on the sync that applies the roster and again once every character has arrived, no agent but one with a permission request is placed in the CTO's office or steps into it on any frame on the way while a way round it is open, every agent that is done or waits for input is in the break room off any workstation, every agent at work holds a workstation of its own machine's rooms, no agent stands or sits in another machine's room, no seat or spot is held twice, in a wall or out of its room, every machine has the rooms it wants, no room more than five desks, and the CTO sits at its desk typing with its PC on. Further tests hold forty agents at work to eight rooms, forty idle ones to the break room, an agent whose request is answered by its next tool, by the request clearing or by its turn ending to be out of the CTO's office on that very sync and on its way, a second room to open for the sixth agent and close once it has left, 400 agents to 28 machine rooms at most, and a walk from the room south of the CTO's office to the break room to cross the CTO's office while it is the only way and to go round it once a room fills the cell between. `office3d_modular_test.gd` holds the modular office ([The modular office](#the-modular-office)) to the issue's cases: one machine with one agent in one room, one machine with seven agents in two rooms side by side, three machines in a room each in the server's order, and twenty-five agents of one machine in five rooms of five desks, each agent at work at a desk of its own machine's rooms, plaques reading `terrarium`, `terrarium 2` and on. It also holds idle agents of two machines to the one break room, an agent whose machine changes to walking from one machine's room to the other's through the doorways, an unlisted machine to a room named after it, the plaques to the server's names, renamed live, a name too long for the board cut with an ellipsis and a machine no longer listed and with no agent to no room, the anchors' colours, FNV-1a's published values and every machine room painted in its machine's colour, the cell order (two rings of 23 free cells, the CTO's office's and the break room's left out, the first three beside the CTO's office, the same on every call), and the floor plan: the rooms tiling the grid with no gap and no two on one cell, none moving when others open, every doorway open exactly where a room stands beyond it, the CTO's office with a room or a landing on each side and an open door in each wall (two landings at the first frame, none once three machines take its sides), every room reached from the CTO's office, an overflow room of a machine joined to the plan by a door and reached by a walk from the CTO's office, every walk from every workstation to the break room and to the CTO's office stepping from room to room only through an open doorway, and a room closing between others leaving a landing in its cell, given up once no room needs it. It holds the camera at zoom 1 or more, centred on the CTO's office with ten rooms open, scrolling to the office's corner and keeping a view the user moved when a room opens, in a 640 × 360 viewport of its own whatever the headless window's shape, the camera in the frames aspect `expand` gives 16:9, 16:10, 4:3 and 21:9 windows (640 × 360, 640 × 400, 640 × 480, 853 × 360) putting every corner of the office where the 32 × 16 projection does (its own projection within 0.01 px of `frame_point`, which a camera sized for a 360 px frame misses by 5 px in a 400 px frame and by 16 px in a 480 px one at the office's first corner) and the office centred on an axis it fits or covering the frame on one it overflows, and the machine room's five desks and kitchen corner, the CTO's office's no desk and the modules' one size.

### Rosters

`npm run godot:office3d` saves the web export's office with rosters of 1, 8, 24 and 40 agents (`office3dRosters.ts`), each agent dealt out in turn at work, at work, reading, done, at work, asking for a permission and waiting for input, once every character has reached where it belongs and the office has been held to the rules ([Checked](#checked)):

| Agents | Machine rooms open | Zoom | At a workstation | In the CTO's office | Idle in the break room | In the lobby |
| -----: | -----------------: | ---: | ---------------: | ------------------: | ---------------------: | -----------: |
|      1 |                  1 |    1 |                1 |                   0 |                      0 |            0 |
|      8 |                  2 |    1 |                5 |                   1 |                      2 |            0 |
|     24 |                  5 |    1 |               15 |                   3 |                      6 |            0 |
|     40 |                  8 |    1 |               24 |                   5 |                     11 |            0 |

Every agent of the roster has a desk to go to when its turn starts, so twenty-four agents open five rooms though fifteen are at work, and forty open eight. The agents with nothing to do, whatever their machine, wait on the break room's sofas and stools and stand round it, and those with a permission request sit and stand round the CTO's desk.

![One agent: at work in the server's own room, the CTO at its desk](img/office3d-roster-1.png)

![Eight agents: five at workstations, one asking for a permission in the CTO's office, two resting in the break room](img/office3d-roster-8.png)

![Twenty-four agents in five rooms round the hub, at zoom 1](img/office3d-roster-24.png)

![Forty agents in eight rooms round the hub, five asking for a permission in the CTO's office, eleven resting in the break room](img/office3d-roster-40.png)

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
blender -b --factory-startup -P scripts/iso-art/blender/build.py -- --stages cto_office,break_room,machine_room
blender -b scripts/iso-art/blender/sources/furniture.blend -P scripts/iso-art/blender/export.py -- godot/models/furniture.glb
npm run godot:export                                                                 # the export, the models beside it
npm run godot:office3d                                                               # the proof, the checks, the screenshots, the budget
```

Blender 4.5 LTS (measured with 4.5.17, its bundled Python 3.11) runs headless, from `--factory-startup` so no user preference changes a model. It is not in `devbox.json` or CI. The scripts run inside Blender's Python, so they have no uv project and no ruff or mypy configuration of their own.

1. **Blender.** `build.py` runs seven stages: `furniture` and `character` are built in code, baked, saved as `sources/<name>.blend` and exported from that state through `office3d/gltf.py`, the same function `export.py` calls. `cto_office`, `break_room`, `machine_room`, `scale` and `catalogue` are generated from the manifest and a layout of their own and exported the same way, with no `.blend`: the manifest and the code that lays them out are their sources. The models are regenerated by script, never edited by hand. Parts are copied in a canonical order (bmesh orders what a bevel creates by memory address), so two builds write byte-identical `.glb` files. A `.blend` differs on every save (Blender writes save metadata into it), so commit one only when the code that builds it changed.
2. **glTF.** Binary `.glb`, +Y up (Blender `(col, -row, height)` becomes Godot `(col, height, row)`), normals, `COLOR_0`, custom properties as extras, the skin with its inverse bind matrices, each action an animation sampled on every frame, no cameras or lights.
3. **Godot.** The `.glb` files are not imported into scenes: `godot/models/.gdignore` keeps the editor from scanning or importing them at all, and `GltfModel` reads them at run time with `GLTFDocument` and `GLTFState`. Godot's scene import gives imported nodes random ids, so imported scenes would make every export differ from the last, which `godot/web-export.sha256` forbids. For the same reason every `.tscn` carries a fixed `uid` in its header and a fixed `unique_id` on each node: a scene without them gets random ones on every fresh import.
4. **Web export.** Godot never sees the models, so they are not in `index.pck`, and `npm run godot:export` copies them beside it (`dist/godot/models/`), precompressed and checksummed like the rest. `GltfModel.fetch` downloads the ones a 3D scene reads from `models/` beside the page, in parallel, before the scene builds, and a desktop run reads them from `res://` as before. The office fetches its three modules with the library and the character before its first frame, and opens every room it opens later, a machine's next room included, as a copy of the module it read once. So the 2D scene, the default, never downloads them, and it never loads a 3D scene's scripts either: `launch.gd` changes to a scene by path only once it is chosen. The models, `godot/style_b/` and `godot/tests/` are kept out with `.gdignore`, and the preset has no exclude filter, because Godot 4.7.2 applies that filter by erasing each match from the set of exported paths in directory listing order, and each erase moves the set's last path into the gap: the global class and UID caches in `index.pck` then follow the filesystem's listing order, which differs between machines.

| Measured                            | Value                                                                                                                                                                                                                                                     |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whole `build.py` run, wall clock    | about 11 s on this machine, most of it the occlusion bakes and the contact proof                                                                                                                                                                          |
| `.glb` sizes                        | 967 076 B furniture, 555 760 B character, 237 276 B CTO's office, 238 384 B break room, 242 624 B machine room, 39 740 B scale, 545 552 B catalogue: 2 826 412 B in all                                                                                   |
| Beside the export, Brotli           | 86 308 B furniture, 48 296 B character, 25 373 B CTO's office, 25 745 B break room, 25 839 B machine room, all before the first frame: 211 561 B the office fetches, every later room a copy of a module already read                                     |
| The export's `index.pck`            | 246 408 B, 218 208 B Brotli (225 160 B and 198 946 B before the modular office, 198 652 B and 174 519 B before the CTO, the placement rules and the extra rooms, 1 680 232 B and 308 924 B with M2's models packed in it)                                 |
| Fetched, read and built at run time | 351 ms fetching the five of the first frame, then 103 ms furniture, 53 ms character and 203 ms the three modules with the hub and the server's own room built, at a load average of 13                                                                    |
| Triangles                           | 13 068 for the 38 furniture models and the laptop, 4 654, 4 588 and 4 648 for the three modules' shells, 1 896 near and 536 far worker. The empty office, three rooms, draws **32 662**, and **84 274** with twenty agents in four rooms of their machine |

Run times are from one machine (Blender's CPU bake on the build machine, the export in headless Chromium on SwiftShader) and vary between runs.

## Budget

`npm run godot:office3d` loads the 3D office the way `npm run godot:check` loads the 2D one: the real server, Chromium throttled to a 100 Mbit/s LAN with a 2 ms round trip, every byte fetched counted, the first frame being the `terrarium:office3d-ready` mark `office3d.gd` sets after the first frame with the office in it is drawn. It fails past godot:check's own limits on a single load (godot:check holds the median of three, and runs in CI), and reports the payload against the pixel client's. It then times the office's frames in a browser of its own that draws as fast as it can (vsync and the frame rate limit off, so a frame's interval is what it cost), at zoom 1. Twenty agents of one machine open three rooms more than the empty office has, which costs frame time whoever sits in them, so the agents' share is measured on rooms that stay the same: four machines listed, one room each, empty, then five agents seated in each, and the run fails when they add more than a third to that empty office's median frame. The plain empty office's median is reported beside it.

|                                                | Budget                                  | Pixel client (godot-client.md) | 3D office                                                                                                               |
| ---------------------------------------------- | --------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Compressed payload                             | under 25 MB                             | 8.52 MB                        | **7.66 MB**                                                                                                             |
| Office on screen on a 100 Mbit/s LAN, 2 ms RTT | under 4 s                               | 3.70 s, median of three        | **3.73 s** at a load average of 4, run alone                                                                            |
| Median frame, twenty agents seated             | at most a third over the empty office's | none                           | **233.8 ms against 188.6 ms** for the same four rooms empty (24.0 %), 163.3 ms for the plain empty office, with 4× MSAA |
| Console errors and warnings                    | none                                    | none                           | none                                                                                                                    |

The payload is the engine and pack both clients download and the models only the 3D scene fetches (258 KB of Brotli, all before its first frame, against 250 KB before its first frame and the extra room's 46 KB after it in the stacked office), less than the 2D office, which also fetches a 1.08 MB pixel font and its sheets: [style-b.md](style-b.md#triangles-payload-and-first-frame) has the frame time with and without the LOD, the LOD rules, and the 2D client's numbers before and after the models left the pack. The connected office fetches four small modules (the CTO's office, the break room, the machine room and the landing) where the stacked office fetched one large room, so its first frame fetches 8 KB more, and builds five rooms (the CTO's office, the break room, the server's own and two landings) where it built one: it reached the screen in 3.73 s, inside the 4 s budget with 0.27 s to spare. Chromium's SwiftShader renders on the CPU, so first frames and frame times grow with whatever else the machine runs: the same build measured 4.19 and 4.38 s with another office3d run sharing the machine at a load average of 26, the stacked office measured 3.46 to 5.74 s over its builds at load averages of 12 to 40, and 2D exports of 8.5 to 8.8 MB measured anywhere from 3.0 to 9.5 s on shared CI runners. Drawn at the canvas's pixels with 4× MSAA, SwiftShader spends most of a frame rasterising, and the same rooms empty measure about 150 ms on some runs and about 190 ms on others, on master as on this build, so the agents' share moves by several points between runs and the rule can fail on a quiet machine. Under that shared load the boot run failed too, three or four agents still walking from a machine room to the break room after its 90 s: agents now walk through the rooms between them instead of fading from door to door, and alone on the machine every walk ended in time.
