# Direction B

Direction B is the clean cartoon office the operator chose: low-poly hard surface, pastel, flat matte colour, subtle chamfers, soft contact occlusion, a cutaway room read whole from the game camera. It is the art of the 3D office the web export draws (the `office3d` scene, [godot-3d.md](godot-3d.md)): every furniture item of the office manifest generated in B from its manifest entry, the bundled default layout assembled with a sitter on each of its 33 seats, hands on the keys and soles on the floor, proved at full-office scale. This page records the whole office, its items, its budget and its LOD rules, and before them the zone built to try B, the numbers that put a seated worker's hands on the keyboard, and the cast test. The M2 data layer (the office manifest, the default layout, the seat rule) is reused unchanged.

![The whole office at the game camera's fitted zoom 1, drawn at 1920 x 1080](../media/art-direction/style-b-office.png)

The web export draws the same office at the same density in a 1920 × 1080 page, served with `TERRARIUM_GODOT_SCENE=office3d` ([godot-3d.md](godot-3d.md#render-resolution)):

![The web export's 3D office in a 1920 × 1080 Chromium page](../media/art-direction/style-b-live.png)

## The whole office

The default layout (22 × 16 tiles, revision 3) places 92 items of 32 distinct manifest items and gives 33 seats. Every one of the manifest's 38 items is built (the catalogue scene shows the six the layout leaves out), each by its archetype from its own manifest entry: footprint, height through the height line, seat height, variants and their states, category. No item is placed by hand: the room's markers put each model where the layout puts it, so a changed manifest or layout is a new build of `build.py`, not an edit.

The room is a diorama: the layout's two solid walls stand as thin mint walls with a lavender baseboard, cut away on the other two sides, with no ceiling, and the slab's warm-brown edge shows under the open sides. The layout's other wall tiles become full-height glass partitions in charcoal frames, every gap of floor in a partition's line an open doorway (the default layout's three are each two tiles wide, too wide for a door leaf). Each group of carpet tiles is a rug, a cream field in a teal border (the lounge and the CTO's office), and the teal accent's second home is the kitchen counter's front edge. The camera fits the room at zoom 1 with 29.6 px to spare on the left and right of the 640 × 360 frame and 12.6 and 13.1 px above and below, nothing cropped. The overlap check finds 0 overlapping parts among the walls, baseboards, partition frames, panes and rugs, so no partition crosses another or a wall. The walker's octagon of free floor still fits between the desks.

Props, all built into the items or placed by rule: a sheet of paper and a mouse beside every PC's keyboard, paper on the coffee tables, three mugs of coffee, binders and books on the wall shelves, eleven potted plants, a planter and a hanging plant, the wall clock, the whiteboard, the kanban board, the wall screen's bar chart and the paintings, a laptop for each of the 20 sitters no PC serves, and the PC of each of the other 13 turned on, as the current client turns on what an agent at work faces.

## Seated on every seat

`sitters.py` gives every seat a sitter and decides where its keyboard is. A drawn-up chair (task, executive and wooden chairs, whose seats stand `SEAT_PULL` toward what they face) facing a desk-height top on the same floor types there, the `desk` pose: on the PC on the tile it faces when that PC faces it, else on a laptop placed in its own frame, its key field where a PC's keyboard would be and as high. Every other seat types on a laptop resting on its thighs, the `lap` pose: the sofas and the stools, whose seats keep their tiles' centres, and anything facing nothing of desk height (the kitchen counter's 0.956 m, the coffee tables' 0.508 m). The character carries one typing clip per pose, each solved by `seated_pose.py` against its keyboard exactly as the zone's.

| Pose   | Seats | Where                                                                                             | Key tops | Lean, elbows, knees |
| ------ | ----: | ------------------------------------------------------------------------------------------------- | -------: | ------------------- |
| `desk` |    25 | 13 at a PC (12 desks and the CTO's), 12 at a laptop (meeting and café tables, the CTO's visitors) |  0.754 m | 6°, 107.4°, 100°    |
| `lap`  |     8 | 6 on the sofas, 2 on the stools at the kitchen counter                                            |  0.633 m | 6°, 85.6°, 100°     |

The proof, `contact_proof.py`, runs in the `room` stage and stops the build when it fails. It appends the character from `sources/character.blend`, samples each typing clip on all 49 frames on the skinned mesh, moves the samples into every seat's frame, and reads each sitter's keyboard from the meshes the room places (the up-facing faces of the key field's colour on its PC or laptop: their highest point is the key tops, their extent the field):

| Measured at full-office scale, every sitter, both hands, all 49 frames | Desk (25) |  Lap (8) |
| ---------------------------------------------------------------------- | --------: | -------: |
| Lowest point of each hand above the key tops                           |  0.000 mm | 0.000 mm |
| Middle of each hand's contact patch inside the key field               |       yes |      yes |
| Lowest point of each sole above the floor under the seat               |  0.000 mm | 0.000 mm |

Gaps are printed to the micrometre, and the build fails past 0.02 mm. The seven seats on a rug (the CTO's chair, its two visitors' and the four lounge sofa seats) stand with their furniture on the rug's top, 14 mm up, and their soles are measured against it. The laptop on the lap rests 0.058 mm above the thighs' highest point under its base, measured on the posed mesh, level: its far edge, over the knees, stands about 2 cm above them.

The workers are one character mesh, 1 896 triangles on 16 bones with `idle`, `walk`, `type` and `type_lap`, copied for each of the 34 (33 sitters and the walker) and dressed in one of eight outfits, its shirt, hair and skin materials recoloured on that copy only: the office holds 1 896 unique character triangles and draws 64 464.

## Items

Triangles of each model, every state part counted (a PC holds both its lit and its dark screen, 12 triangles each), and how many the default layout places.

| Item                | Archetype            | Category    | Cells | Triangles | In the office | Drawn there |
| ------------------- | -------------------- | ----------- | ----: | --------: | ------------: | ----------: |
| `DESK`              | desk                 | desks       | 2 × 1 |       848 |             6 |       5 088 |
| `SMALL_TABLE`       | round table          | desks       | 1 × 1 |       208 |             2 |         416 |
| `MEETING_TABLE`     | table                | desks       | 3 × 2 |       556 |             1 |         556 |
| `COFFEE_TABLE`      | table                | desks       | 2 × 1 |       244 |             2 |         488 |
| `EXEC_DESK`         | executive desk       | desks       | 3 × 2 |     1 332 |             1 |       1 332 |
| `PC`                | monitor and keyboard | electronics | 1 × 1 |       236 |            13 |       3 068 |
| `CUSHIONED_CHAIR`   | task chair           | chairs      | 1 × 1 |       552 |            12 |       6 624 |
| `WOODEN_CHAIR`      | wooden chair         | chairs      | 1 × 1 |       224 |            12 |       2 688 |
| `SOFA`              | sofa                 | chairs      | 2 × 1 |       536 |             3 |       1 608 |
| `CUSHIONED_BENCH`   | upholstered bench    | chairs      | 2 × 1 |       140 |             0 |           0 |
| `WOODEN_BENCH`      | wooden bench         | chairs      | 2 × 1 |       156 |             0 |           0 |
| `EXEC_CHAIR`        | executive chair      | chairs      | 1 × 1 |       552 |             1 |         552 |
| `STOOL`             | stool                | chairs      | 1 × 1 |       268 |             2 |         536 |
| `PLANT`             | office grass         | decor       | 1 × 1 |       320 |             4 |       1 280 |
| `PLANT_2`           | snake plant          | decor       | 1 × 1 |       140 |             3 |         420 |
| `LARGE_PLANT`       | tree                 | decor       | 1 × 1 |       176 |             4 |         704 |
| `CACTUS`            | cactus               | decor       | 1 × 1 |       148 |             0 |           0 |
| `POT`               | vase                 | decor       | 1 × 1 |       108 |             0 |           0 |
| `BIN`               | bin                  | misc        | 1 × 1 |        88 |             1 |          88 |
| `COFFEE`            | mug                  | misc        | 1 × 1 |       144 |             3 |         432 |
| `COFFEE_MACHINE`    | coffee machine       | electronics | 1 × 1 |       324 |             1 |         324 |
| `KITCHEN_COUNTER`   | counter              | desks       | 2 × 1 |       512 |             3 |       1 536 |
| `FRIDGE`            | fridge               | misc        | 1 × 1 |       200 |             1 |         200 |
| `WATER_COOLER`      | water cooler         | misc        | 1 × 1 |       300 |             2 |         600 |
| `FLOOR_LAMP`        | floor lamp           | misc        | 1 × 1 |       144 |             2 |         288 |
| `RUG_PLANT`         | planter              | misc        | 2 × 1 |       348 |             1 |         348 |
| `BOOKSHELF`         | bookshelf            | wall        | 2 × 1 |     1 216 |             0 |           0 |
| `DOUBLE_BOOKSHELF`  | bookshelf            | wall        | 2 × 1 |     1 444 |             0 |           0 |
| `CLOCK`             | clock                | wall        | 1 × 1 |       144 |             1 |         144 |
| `SMALL_PAINTING`    | painting             | wall        | 1 × 1 |        92 |             1 |          92 |
| `SMALL_PAINTING_2`  | painting             | wall        | 1 × 1 |        92 |             1 |          92 |
| `LARGE_PAINTING`    | painting             | wall        | 2 × 1 |       104 |             1 |         104 |
| `WHITEBOARD`        | whiteboard           | wall        | 2 × 1 |       140 |             1 |         140 |
| `KANBAN_BOARD`      | kanban board         | wall        | 3 × 1 |       284 |             1 |         284 |
| `HANGING_PLANT`     | hanging plant        | wall        | 1 × 1 |       216 |             1 |         216 |
| `WALL_TV`           | wall screen          | electronics | 2 × 1 |       140 |             1 |         140 |
| `CTO_SIGN`          | sign                 | wall        | 1 × 1 |        92 |             1 |          92 |
| `WALL_SHELF`        | wall shelf           | wall        | 1 × 1 |       188 |             3 |         564 |
| `LAPTOP` (prop)     | laptop               |             |       |       112 |            12 |       1 344 |
| `LAP_LAPTOP` (prop) | laptop               |             |       |       112 |             8 |         896 |

The 38 items hold 12 956 unique triangles and the two laptops 224. The "Drawn there" column, every state part counted, sums to 33 284. As placed, each showing only its placement's state, items and laptops draw 33 104: 180 fewer, the parts of the states not shown, such as each PC's dark screen.

## Triangles, payload and first frame

| Model                                | Triangles |      `.glb` |    Brotli | Before the reduction           |
| ------------------------------------ | --------: | ----------: | --------: | ------------------------------ |
| `furniture.glb`: 38 items, 2 laptops |    13 180 |   976 376 B |  87 899 B | 14 036, 1 030 900 B, 93 863 B  |
| `room.glb`: the shell and markers    |    22 290 | 1 185 688 B | 112 379 B | 33 608, 1 676 592 B, 161 823 B |
| `character.glb`                      |     1 896 |   360 156 B |  37 729 B | unchanged                      |
| `scale.glb`                          |       716 |    39 912 B |   5 143 B | 942, 50 072 B, 6 262 B         |
| `catalogue.glb`                      |    11 202 |   547 436 B |  52 310 B | 13 766, 661 704 B, 62 240 B    |

The shell's 22 290 are the floor's 11 768, the walls' 3 836, the partitions' 2 984 frame and 1 188 glass, the rugs' 1 920 and the slab's 594. The office draws 119 858 triangles (135 176 before the reduction): the shell, 33 104 of furniture and laptops, and 64 464 of workers.

The web export no longer packs the models into `index.pck`: `npm run godot:export` copies them beside it (`dist/godot/models/`, precompressed like the rest), and the 3D scenes fetch the ones they read. The 2D default never downloads them. Measured with the 3D scene's check (`npm run godot:office3d`, on godot:check's 100 Mbit/s LAN with a 2 ms round trip, three runs on a quiet machine):

|                     | Budget      |    Pixel client | M2's 3D office | B, before the reduction | **B**                                    |
| ------------------- | ----------- | --------------: | -------------: | ----------------------: | ---------------------------------------- |
| Compressed payload  | under 25 MB |         8.52 MB |        8.01 MB |                 7.62 MB | **7.56 MB**                              |
| Of it the 3D models |             |                 |    in the pack |                  293 KB | **238 KB**                               |
| First frame         | under 4 s   | 3.70 s (median) |   3.0 to 3.6 s |                  3.29 s | **3.19, 3.24 and 3.23 s, median 3.23 s** |

**The payload is 0.21 MB over the 7.35 MB the pixel client was documented at, all of it the three models**, on top of the engine and the pack both clients download (7.32 MB, 7.10 MB of it the engine's `index.wasm`). Measured today the pixel client downloads more, 8.52 MB, since it also fetches a 1.08 MB pixel font and its sheets. The reduction below took 55 KB of Brotli and 15 318 drawn triangles off. Below 7.35 MB lies only dropping the models, so it stops there. The first frame keeps at least 0.75 s of the budget. 0.42 to 0.46 s of it is the models' fetch, which starts once the engine runs.

The pack the 2D office downloads before its first frame went from 2 188 920 B (833 616 B Brotli) on this branch's base to 167 188 B (145 269 B), against 1 680 328 B (309 168 B) for master's export with the furnished M2 models. Every one of the pack's 2D files is byte for byte master's: 86 of its 100 entries are identical, and the other 14 are the 3D scenes' scripts and the two caches that list every script class. The 3D scripts stay in the pack (35 561 B, 31 928 B Brotli), but the 2D office never loads them. Three runs of `npm run godot:check` on a quiet machine (load average under 2) measured 8.68 MB and 4 180, 3 666 and 3 678 ms for master's export, and 8.52 MB and 3 555, 3 670 and 3 971 ms for this one: the models cost the 2D start 0.16 MB, about 13 ms on the check's LAN, well inside the spread between runs.

## LOD rules

1. **Chamfer by size.** 2.5 cm on the large edges that catch the key light (tops, cushions, pots, the worktop), 1.2 cm on parts too thin for it (drawer fronts, panel ends, bezels, frames), 0.6 cm on the thinnest (keyboards, laptops, posts, a mouse), square below that. Every chamfer is one segment: the zone's two-segment cushions were the reduction's first cut.
2. **Cut only where occlusion varies.** The floor's planks are cut every 30 cm within 35 cm of whatever stands on the floor, a wall or a partition, and left one quad each elsewhere. Rugs are cut every 50 cm, walls every 25 cm in 9 bands on their room face only, tops in cells of about 40 cm.
3. **No cuts along a rod.** A part no thicker than 5 cm across both other axes (a post, a rail) is never cut along its length (`meshes.THIN_PART`).
4. **Build only what the camera sees.** No back faces of walls, no slab bottom or far sides.
5. **One mesh per model, copied.** Every placement of an item and every worker shares its model's mesh: unique triangles stay at 13 180 for the furniture and 1 896 for the cast however many the layout places, and an outfit is a recoloured material, not a mesh.
6. **No zoom LOD.** A lower-detail cast past zoom 2 would cut the drawn triangles (the 34 workers are 64 464 of 119 858 at zoom 1) but add a second mesh to the payload, the budget the office is over, while the first frame is inside its own. Per-category atlasing has no texture to pack: every material is one flat colour.

## Where the office still differs from the reference

- **Wall height and camera.** As for the zone: 1.99 m walls from the manifest against the reference's 2.7 m, a true 2:1 isometric camera against its shallower, turned one.
- **Doors.** The reference's partitions have closed oak doors in charcoal frames, a mullion about every 60 cm and a transom. The office's openings are two tiles wide and open, its posts a metre apart, with no transom: 1.99 m walls leave no room above a door.
- **Floor.** Dark walnut planks without grain, and the contact occlusion, baked into the planks' vertices, streaks along them beside tall items (the counter, the sofas) rather than fading round them.
- **Props.** No printers, filing cabinets or ceiling fixtures, no manifest item stands for them. The trees are a trunk under a clump of low-poly leaves, read at zoom 1 as lollipops.
- **People.** The reference has none. Every seat's worker types: the office shows no idle or lounging worker, and the laptop on a lap stays level rather than tilting with the thighs.

## The zone

![The zone at the game camera's zoom 2, drawn at 1920 x 1080](../media/art-direction/style-b-zone.png)

The zone is a corner of open-plan office on the office's own grid, 9 × 7 tiles with its walls: three desks in an L (two along the back wall, a return at the floor's right-hand edge), a monitor and keyboard on each, a task chair at each, two of them taken, a full-height glass partition from the back wall to the floor's front edge with a door opening and an open oak door, a plant in the back corner of the room behind the glass, a teal-bordered rug on the open floor, and a worker walking the aisle through the door and back. The items, their footprints and heights, the seats and their facings come from the office manifest and `office3d.placements.plan_office`. The default layout has no L of desks, so the zone's layout is written in `style_b/zone.py` rather than cut from it.

## Running it

```bash
blender -b --factory-startup -P scripts/iso-art/blender/build.py                      # the office's models (godot/models/)
blender -b --factory-startup -P scripts/iso-art/blender/build_style_b.py              # zone, desk set, cast
godot --path godot -- --scene=office3d                                                # the office, live
godot --path godot res://style_b/office_view.tscn -- --capture=docs/media/art-direction/style-b-office.png
godot --path godot res://style_b/zone.tscn                                            # the zone, live
godot --path godot res://style_b/zone.tscn -- --view=hands                            # the 3x close-up
godot --path godot res://style_b/zone.tscn -- --cast=quaternius_man                   # another cast
godot --path godot res://style_b/cast_sheet.tscn                                      # the cast sheet
godot --path godot res://style_b/zone.tscn -- --capture=docs/media/art-direction/style-b-zone.png
```

`--capture=<png>` freezes every clip at a fixed time, saves the 1920 × 1080 render and quits. The scenes are desktop runs of the same project, renderer (GL Compatibility) and camera code as the web export. `godot/style_b/.gdignore` keeps Godot from scanning the folder, so nothing in it is imported or exported: its scripts load each other by path and its models through `GltfModel`, which needs no import. `office_view.tscn` hosts the office scene itself in a 1920 × 1080 render target, so its camera fits the office at zoom 3 of that target, the game's zoom 1 drawn at three times its frame.

| File                                       | What                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `scripts/iso-art/blender/build.py`         | The office: `furniture`, `character`, `room`, `scale`, `catalogue` (godot-3d.md)       |
| `scripts/iso-art/blender/build_style_b.py` | Stages `zone`, `desk_set`, `cast`, and one JSON line of measurements                   |
| `office3d/palette.py`                      | Every colour B uses                                                                    |
| `office3d/ergonomics.py`                   | The desk, seat, keyboard and laptop numbers, shared by the models and the poses        |
| `office3d/archetypes/`, `props.py`         | Every item by its archetype, the laptops                                               |
| `office3d/shell.py`                        | The cutaway shell of any rectangular layout: floor, slab, walls, partitions, rugs      |
| `office3d/sitters.py`, `contact_proof.py`  | Each seat's sitter, pose and keyboard, and the proof of its contacts                   |
| `office3d/figure.py`, `figure_motion.py`   | B's own figure at any head ratio, its outfits, its `walk` and `idle`                   |
| `office3d/rig.py`, `seated_pose.py`        | Bone aiming, two-bone limbs, the seated poses and their typing loops                   |
| `style_b/zone.py`, `quaternius.py`         | The zone's layout and seats, the pinned Quaternius characters, imported and recoloured |
| `godot/style_b/`                           | `zone.tscn`, `cast_sheet.tscn`, `office_view.tscn`, their scripts and the zone models  |

Two builds write byte-identical `.glb` files (checked by SHA-256 over two consecutive runs). `build_style_b.py` takes about 13 s, 11 of them the cast, and `build.py` about 9 s.

## Palette

Flat, matte, untextured. `office3d/palette.py` is the only copy, the zone's and the office's.

| Role                      | Hex                             | Used on                                                                                      |
| ------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------- |
| Walls (mint)              | `#8FCF98`                       | Wall faces                                                                                   |
| Wall shade                | `#75B780`                       | The walls' cut tops and open ends                                                            |
| Baseboard, trim           | `#A1A5CC`                       | Baseboard, 10 cm high, 1.4 cm proud                                                          |
| Floor (walnut)            | `#7A4F2E`                       | Most planks                                                                                  |
| Floor, light / dark board | `#825535`, `#73492A`            | About one plank in seven / one in nine                                                       |
| Floor seams               | `#664226`                       | The slab's top showing through 8 mm seams, the slab edge, the pot's soil                     |
| Honey oak                 | `#C98E5D`, `#B77A49`            | Desk tops and drawer fronts, desk ends, modesty panel and pedestal, the door and its grooves |
| Charcoal                  | `#333537`                       | Partition frames, monitor, keyboard body, mouse, chair bases, arms and casters, drawer pulls |
| Glass                     | `#A9C7C3` at 28 %               | Partition panes                                                                              |
| Paper, screens            | `#F1F4F4`                       | Lit screens, paper on the desk, the figure's collar                                          |
| Upholstery                | `#E7DCC5`                       | Chair seat and back, the rug's field                                                         |
| Cubicle grey              | `#7F8D9E`                       | The keyboard's key field, a screen that is off                                               |
| Reception accent          | `#4DC5B3`                       | The rug's 14 cm border, the 6.5-head figure's shirt, the Quaternius man's tie                |
| Binder blues              | `#3E67A6`, `#625BA8`, `#2D3B69` | The Quaternius jacket, the 7.5-head shirt and the Quaternius suit, every figure's trousers   |
| Plant                     | `#3D6B4A`, pot `#2C2D2D`        | Blades, pot, shoes, dark hair, eyes                                                          |
| Accent chair              | `#A23E39`                       | The 5.5-head shirt                                                                           |

The floor is the brief's walnut deepened toward `#7A4F2E` on the operator's call, its boards held within 3 L\* of it:

| Floor  | Base                 | Plank tones, L\* | Spread | Seam ΔL\* | Rendered floor (200 × 100 px patch): mean, L\* sd, P5 to P95 |
| ------ | -------------------- | ---------------- | -----: | --------: | ------------------------------------------------------------ |
| Before | `#8B5A36` (L\* 42.9) | 32.6 to 57.4     |   24.8 |      10.3 | `#8A5A36`, 8.28, 28.9                                        |
| After  | `#7A4F2E` (L\* 37.7) | 35.2 to 40.4     |    5.2 |       6.2 | `#764D2C`, 4.49, 15.4                                        |

The plank spread drops by 79 %, the rendered floor's spread by 47 % (what is left is mostly the seams and the contact occlusion). Luminance ratio of the lightest to the darkest board: 3.44 to 1 before, 1.34 to 1 after.

**Teal in the decor: the rug's border.** The reception accent `#4DC5B3` now borders the zone's one rug, a 2 × 2 tile carpet in the layout drawn as a cream field in a 14 cm teal band, on the open floor before the desks, clear of the walker and of every wall. It does not fight the mint walls because it never meets them: walnut and the lavender baseboard lie between, and seen from the game camera the rug sits low in the frame while the walls fill the top. Teal and mint are close in value (L\* 72.7 against 77.7) and neighbours in hue, so side by side they would blur into one green. On walnut (L\* 38) the teal has a 35 L\* step and the warm-against-cool contrast to itself, and as a thin band rather than a field it stays an accent. A teal planter in the corner would have stood against both mint walls, and a teal chair would have sat between the teal-shirted workers.

Additions, each named in `palette.py`: skin `#E8B48E` and `#B9825C`, brown hair `#4A3226`, a lighter blade `#4F8560` so a plant is more than one mass, a white glass streak at 22 %, a warm bulb `#FFE2A8` (the floor lamps, the one glowing colour), and the backdrop `#EEF6C5` sampled from the reference render. The office gives the binder blues to binders and books, the cubicle greys to the sofa, the bin and the laptops, and the accent chair's red to the executive chair and the upholstered bench.

## Geometry

Low-poly hard surface, flat shaded, no outlines, no textures, no cables, no keycaps. The chamfer is **2.5 cm** (`archetypes/shapes.CHAMFER`) on the edges that catch the key light: tops, seat cushions and backs, pots, the counter's worktop. Parts too thin to carry it take 1.2 cm (drawer fronts, desk ends, monitor bezel, frames) or 0.6 cm (keyboards, laptops, posts, a mouse). Walls are 15 cm thick and stand on the room side of the layout's wall tiles, not a whole tile thick as M2's are. The floor slab is 25 cm deep and its brown edge shows on the two open sides. The partition reaches the full wall height (1.988 m, the manifest's `solidHeight`), not the manifest's 1.54 m `glassHeight`: 5 cm posts on every tile edge, an 8 cm base rail, a 5 cm top rail, 12 mm panes with two diagonal streaks each. Desks fill their two-tile footprint (1.96 × 0.80 m) so that an L reads as an L. A rug is a group of the layout's carpet tiles inset 8 cm: a 12 mm teal base under a 2 mm cream plate 14 cm in from its edge, whatever stands on all-carpet tiles standing on the plate's top.

## Light and occlusion

The Godot side (`OfficeLight3D`, which every 3D scene of the office now shares): one sun 45° high from the viewer's front left (the office's horizontal `(0.5, 0.87)` toward the sun) at energy 0.35, a white ambient at 0.75, linear tone mapping, no shadow, no visible fixture, the backdrop behind the cutaway. The B scenes and the web export's 3D office render with 4× MSAA, the office at the window's own pixels ([godot-3d.md](godot-3d.md#render-resolution)). Tops and faces turned to +row come out near their palette colour, faces turned to +col at about 0.87 of it, the ratio of the palette's wall to wall shade.

The occlusion is baked, as for M2, by Cycles on the CPU, seed 0, 256 samples, into a byte colour attribute that the glTF carries as `COLOR_0` and Godot multiplies into the base colour:

| What                                  | AO distance | Strength | Sun's shadow | Occluders while baking                                         |
| ------------------------------------- | ----------: | -------: | ------------ | -------------------------------------------------------------- |
| Office furniture, each item           |      0.35 m |     0.65 | none         | itself on a floor, a wall item against a wall, as M2's library |
| Office room (shell)                   |      0.35 m |     0.65 | none         | every item and laptop where the layout puts it, glass hidden   |
| Zone (shell and every item, together) |      0.35 m |     0.65 | none         | everything standing where the layout puts it, the glass hidden |
| Desk set (cast sheet)                 |      0.35 m |     0.65 | none         | itself on a 2 × 2 m floor cut every 20 cm                      |
| A character                           |      0.15 m |     0.40 | none         | itself in its rest pose on a 6 × 6 m floor                     |

light = 1 - strength × (1 - occlusion). Every surface the bake should vary across is cut finely enough to hold it: planks every 30 cm within 35 cm of whatever stands on the floor and uncut elsewhere, walls every 25 cm and in 9 bands up on their room face, desk tops in cells of about 40 cm. There is no lightmap and no sun's shadow at all, so nothing goes crisp or black. The zone is baked as one piece, the office's furniture item by item (see [The whole office](#the-whole-office)).

## Triangles and payload of the zone

| Model                                                    | Triangles |      `.glb` |    Brotli | The validated zone          |
| -------------------------------------------------------- | --------: | ----------: | --------: | --------------------------- |
| Zone, whole                                              |     9 746 |   619 856 B |  57 065 B | 17 576, 889 216 B, 87 818 B |
| of it the shell (floor, slab, walls, frames, glass, rug) |     4 554 |             |           | 12 012                      |
| one desk                                                 |       848 |             |           | 812                         |
| one task chair                                           |       552 |             |           | 712                         |
| one monitor with keyboard, mouse and paper               |       224 |             |           | 224                         |
| the plant                                                |       320 |             |           | 320                         |
| B figure (any head ratio), 16 bones, 3 clips             |     1 896 |   342 564 B |  33 017 B | unchanged                   |
| Quaternius Business Man, 62 bones, 3 clips               |     6 634 | 1 459 196 B | 266 548 B | unchanged                   |
| Quaternius Suit, 62 bones, 3 clips                       |     6 482 | 1 482 268 B | 265 948 B | unchanged                   |
| Desk set (cast sheet only)                               |     1 824 |   128 664 B |  15 847 B | 1 948, 136 288 B, 16 878 B  |

The zone is now built by the office's own archetypes and shell, so it changed with them: the floor cut only near what stands on it, rods never cut, cushions chamfered in one segment rather than two, the desk's modesty panel and pedestal placed by the rules every desk follows. The validated zone column is the build the operator approved. The zone with its three B figures draws 15 434 triangles.

## Hands on the keyboard

![Both seated workers at the game camera's zoom 6, three times the zone shot, hands on the keys](../media/art-direction/style-b-hands.png)

The keyboard never moves to meet the hands. `ergonomics.py` fixes the desks, chairs, keyboards and laptops, they are modelled from it, and the seated poses are solved against the same numbers, every one in the seat's frame: origin on the floor under the middle of the seat cushion, the sitter facing -Y. The numbers below are the desk pose's, the one the zone validated. The office adds a second, on the lap ([Seated on every seat](#seated-on-every-seat)).

| Number                                                                        | Value                                                                                                                                                  |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Desk top (manifest `DESK` 12 px through the height line)                      | 0.732 m                                                                                                                                                |
| Seat surface (manifest `seatZ` 6 px through the height line)                  | 0.463 m                                                                                                                                                |
| Seat depth, width                                                             | 0.46 m, 0.48 m                                                                                                                                         |
| Seat front edge to desk front edge (`SEAT_GAP`, brief 12 to 18 cm)            | **15 cm**, so the desk edge is at y = -0.38 m                                                                                                          |
| Keyboard front edge behind the desk edge (`KEYBOARD_INSET`, brief 8 to 12 cm) | **10 cm**, y = -0.48 m                                                                                                                                 |
| Keyboard                                                                      | 44 × 14 × 2.2 cm, key tops at **0.754 m**                                                                                                              |
| Home row                                                                      | 5.5 cm behind the keyboard's front edge, y = -0.535 m, hands at x = ±7.5 cm                                                                            |
| Seat pull                                                                     | The seat rule puts a seat at its tile's centre, 0.60 m from the desk edge. The chair's seat and the sitter's root stand 0.22 m toward the desk from it |

The solve, in `seated_pose.py`, for any skeleton a `RigMap` names:

1. The pelvis drops until the hip joints are 3 cm behind the seat point, then the skinned thighs are measured over the back of the cushion and the pelvis moved until their undersides sink 8 mm into it.
2. Each thigh runs forward, sloping down at most 5° (steeper, it would sink into the cushion's front edge), and the shin, tilted 6° forward, brings the ankle to its standing height, the foot bone kept level. The skinned shoe is then measured and the ankle moved by what is left until the lowest point of the sole is within 0.02 mm of the floor. A leg too short for the seat stops at 5° and keeps its gap, which is printed.
3. Each arm is a two-bone limb from the shoulder to a wrist placed so the hand, fingertips pitched 6° down and turned 12° inward, covers its half of the home row, the elbow bending out, back and down. The skinned hand is then measured and the wrist moved by what is left: the middle of its contact patch onto the home row, its lowest point onto the key tops, settled until within 0.02 mm. Each pass starts from where the wrist got to.
4. The upper body leans toward the desk by the smallest whole degree from 6° up at which the wrists come within 0.90 of the arms' full length, so the elbows stay bent.
5. `type` is 1.2 s at 40 fps (49 keyed frames, the last equal to the first): each hand in turn presses, its fingertips pitching a further 10° down so the wrist rises about 3 cm while the fingertips stay on the keys, both hands drift 6 mm along the row, the head nods 1.5°. On every frame the wrists are settled again until both hands' lowest points are within 0.02 mm of the key tops, and the gap is measured on the skinned mesh and printed.

What it gives, with the rest heights of the B figure at 6.5 heads (shoulder pivot 1.322 m, hip joint 0.819 m, knee 0.521 m standing):

| Measured                                                |                   B 5.5 |                   **B 6.5** |                   B 7.5 |          Quaternius man |        Quaternius woman |
| ------------------------------------------------------- | ----------------------: | --------------------------: | ----------------------: | ----------------------: | ----------------------: |
| Shoulder pivot standing                                 |                 1.246 m |                 **1.322 m** |                 1.378 m |                 1.343 m |                 1.362 m |
| Hip joint seated                                        |                 0.548 m |                 **0.540 m** |                 0.531 m |                 0.536 m |                 0.556 m |
| Lean toward the desk                                    |                      6° |                      **6°** |                      6° |                      6° |                      6° |
| Shoulder pivot seated                                   |                 1.035 m |                 **1.041 m** |                 1.027 m |                 0.972 m |                 0.939 m |
| Wrist at rest                                           | (±0.072, -0.376, 0.795) | **(±0.073, -0.390, 0.791)** | (±0.073, -0.401, 0.788) | (±0.102, -0.315, 0.826) | (±0.099, -0.321, 0.819) |
| Elbow (180° straight)                                   |                    107° |                    **107°** |                    110° |                    108° |                     96° |
| Knee                                                    |                     95° |                    **100°** |                    115° |                    101° |                    100° |
| Soles above the floor, seated                           |                 40.2 mm |                **0.000 mm** |                0.000 mm |                0.000 mm |                0.000 mm |
| Soles above the floor, standing: rest, every idle frame |         0.000, 0.000 mm |         **0.000, 0.000 mm** |         0.000, 0.000 mm |   -1.2, -1.8 to -1.4 mm |   -1.8, -2.9 to -2.1 mm |
| Hands above the key tops, rest and all 49 frames        |                0.000 mm |                **0.000 mm** |                0.000 mm |                0.000 mm |                0.000 mm |
| Contact patch on the keyboard, every frame              |                     yes |                     **yes** |                     yes |                     yes |                     yes |

Gaps are printed to the micrometre (`hand_gap_mm_per_frame`, `seated_sole_gap_mm`, `standing_sole_gap_mm` in `build_style_b.py`'s output). For the 6.5-head figure every one of the 49 frames reads 0.000 mm for both hands, before and after the fixes:

|                     | Before                                                           | After                                                          |
| ------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------- |
| Soles, seated       | 51 mm above the floor (thighs at their 5° limit)                 | 0.000 mm                                                       |
| Soles, standing     | 0 mm (the shoe's sole is at z = 0 by construction, not measured) | 0.000 mm at rest and on every idle frame, measured             |
| Hands at rest       | 1.0 mm above the key tops                                        | 0.000 mm                                                       |
| Hands over the loop | 1.0 to 7.0 mm (the press lifted the hand 6 mm)                   | 0.000 mm on all 49 frames, the press pitching the hand instead |
| Lean, elbow         | 9°, 125°                                                         | 6°, 107°                                                       |

**Feet: the shins were lengthened, the leg and the seat were not.** The knee joint moves up 6.4 cm (0.457 to 0.521 m standing): the thigh takes 40 % of the leg from hip joint to ankle instead of 49 %, and the shin grows from 0.382 to 0.446 m. Height, head ratio, hip height, total leg length and every width are unchanged, so the standing silhouette is the same and only the bend moves, inside the trousers. Of the three options it is the one that keeps both the data and the figure's proportions where they matter: a real 1.74 m person's knee joint stands about 0.50 m and their shin is about 0.43 m knee to ankle, so the old shin was the figure's unrealistic part, and the big head's shortening of the leg now goes to the thigh, which is hidden in the lap when seated. Lowering the seat would break the manifest's 0.463 m, which M2's check holds to 0.42 to 0.48 m, and every chair in the office with it. Raising the foot target means heels off the floor or a footrest, not soles on it. Each foot also gets its own bone (14 to 16 bones), kept level, so the whole sole rests on the floor rather than the heel of a shoe tilted with its shin.

The 1.38 m shoulder pivot of the brief is the 7.5-head figure's. The 5.5-head figure's shins are still too short for the seat (40.2 mm), which is one more reason it is not the cast. The Quaternius arms are short for their height (shoulder to wrist 0.39 m for the man and 0.43 m for the woman, against 0.57 m for the B figure at 6.5 heads). Their shoes sink 1 to 3 mm below the floor standing, as the packs ship them: not fixed, since they are not the cast.

## Cast

![The two Quaternius characters and the B figure at 5.5, 6.5 and 7.5 heads, each typing at the same desk and standing, with what was measured on them](../media/art-direction/style-b-cast.png)

Five candidates at the same desk, same seat, same camera, all in the B palette:

| Candidate                                      | Heads | Triangles | Bones |      `.glb` | Clips                                            |
| ---------------------------------------------- | ----: | --------: | ----: | ----------: | ------------------------------------------------ |
| Quaternius Business Man (Ultimate Modular Men) |  6.46 |     6 634 |    62 | 1 459 196 B | `idle`, `walk` from the pack, `type` solved here |
| Quaternius Suit (Ultimate Modular Women)       |  6.73 |     6 482 |    62 | 1 482 268 B | the same                                         |
| B figure                                       |   5.5 |     1 896 |    16 |   339 396 B | `idle`, `walk`, `type`                           |
| B figure                                       |   6.5 |     1 896 |    16 |   342 564 B | the same                                         |
| B figure                                       |   7.5 |     1 896 |    16 |   339 580 B | the same                                         |

The Quaternius head ratios are measured on the mesh, crown to chin (the lowest skin of the head mesh in its front quarter), and come out higher than the 6.03 and 5.68 quoted for the packs. The packs ship no sitting clip, so `type` is keyed for their rig by the same solve (its finger bones curl 14° a joint). Their sources are fetched at build time from poly.pizza, refused unless their SHA-256 matches the pin, and only the derived, recoloured models are committed, with `godot/style_b/models/QUATERNIUS-LICENCE.md`.

**Which reads better in the zone: Quaternius**, as people. Tapered limbs, hands with fingers on the keys and modelled hair read as a person at every zoom, and B's hard-surface figure reads as a well-made toy beside them. At the game's own zoom 2 the gap is small (both read as office workers at a desk), while the costs are not: 3.5 times the triangles, 4.4 times the bytes, 62 bones against 16, and arms so short their wrists stop 7 to 8 cm short of the B figure's at the same keyboard.

**Cast: the B figure at 6.5 heads**, validated by the operator. At 5.5 the head reads best but its shins stay 4 cm short of the floor from the 0.463 m seat, and the torso is a block. At 7.5 the figure matches the furniture, but its 23 cm head is about 9 px tall in the game's own 640 × 360 frame at zoom 2, too small for a face. At 6.5 the face holds and, since the shin fix, the soles are on the floor. The typing loop, which an office shows far more than any walk, solves the same for all three (6° lean, 107 to 110° elbows, hands on the keys on every frame), so the choice is about reading, not about the hands.

## Where the zone still differs from the reference

![The reference next to the zone, each cropped to its room](../media/art-direction/style-b-compare.png)

- **Scale of the room.** The reference is a whole office with six rooms. The zone is one corner, and most of its floor is aisle.
- **Wall height.** The walls are the manifest's 1.99 m, the reference's look about 2.7 m beside their doors. The data layer stays, so the walls stay low and the glass door's opening is 1.93 m.
- **Camera.** The game camera is a true 2:1 isometric view at 45° and 30°. The reference is framed at a shallower angle and turned off 45°, so its room reads longer and its walls taller.
- **Floor.** The reference's planks are long and narrow with a fine grain. The zone's are 1.2 m by 18 cm in three flat tones, now within 5 L\* of one another, so the floor reads as dark walnut and as quiet as the reference's, but without its grain.
- **Wall shading.** The reference's walls are smoothly lit. The zone's contact occlusion on a 25 cm vertex grid leaves soft blotches behind the desks and monitors.
- **Partitions and doors.** The reference's partitions have a mullion about every 60 cm, a transom at door height and closed oak doors in charcoal frames. The zone's have a post every metre, no transom, and one door standing open.
- **Props.** The reference fills its rooms with binders, shelves, printers, a water cooler, frames, clocks, cabinets and a teal reception desk. The zone has a desk set, a plant and a teal-bordered rug.
- **People.** The reference has none. The zone's figures are a decision this page makes, not a match.

## Checks run for this page

The office: `build.py` twice, every `godot/models/*.glb` byte-identical between the two runs, the contact proof and the overlap check passing in the `room` stage, its printed numbers quoted above. `npm run godot:export` with the pinned 4.7.2 release, then `npm run godot:office3d` three times on a quiet machine (load average under 2): grid proof, placements, seats, sitters, library, framing, scale and catalogue checks green, the three first frames and the payload quoted above. `npm run godot:check` three times before and three times after the models left the pack, quoted above. The office image rendered by `style_b/office_view.tscn` in the desktop build of Godot 4.7.2 on Mesa (Intel Iris Xe).

The zone: `build_style_b.py` once more on the shared archetypes and shell, the cast's five `.glb` files byte-identical to the committed ones (the figure, the rig and the solve moved, unchanged), the zone and the desk set rebuilt and their images, the close-up and the cast sheet captured again.

The web export: `npm run godot:export`, the server run with `TERRARIUM_CLIENT=godot` and `TERRARIUM_GODOT_SCENE=office3d`, its root page captured in a 1920 × 1080 Chromium page (`style-b-live.png`: 92 placements of 32 items, a library of 38, 33 seats, 33 seated), and `/pixi/` on the same server still drawing the pixel office (`style-b-live-pixi.png`).
