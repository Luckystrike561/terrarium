# Direction B: one zone

Direction B is the clean cartoon office the operator chose: low-poly hard surface, pastel, flat matte colour, subtle chamfers, soft contact occlusion, a cutaway room read whole from the game camera. This page records the one zone built to try it, what it is made of, the numbers that put a seated worker's hands on the keyboard, and the cast test. It is a spike on `feat/godot3d-style-b`: the M2 data layer (the office manifest, the default layout, the seat rule) is reused unchanged, the art is rebuilt, and nothing here is in the web export.

![The zone at the game camera's zoom 2, drawn at 1920 x 1080](../media/art-direction/style-b-zone.png)

The zone is a corner of open-plan office on the office's own grid, 9 × 7 tiles with its walls: three desks in an L (two along the back wall, a return at the floor's right-hand edge), a monitor and keyboard on each, a task chair at each, two of them taken, a full-height glass partition from the back wall to the floor's front edge with a door opening and an open oak door, a plant in the back corner of the room behind the glass, a teal-bordered rug on the open floor, and a worker walking the aisle through the door and back. The items, their footprints and heights, the seats and their facings come from the office manifest and `office3d.placements.plan_office`. The default layout has no L of desks, so the zone's layout is written in `style_b/zone.py` rather than cut from it.

## Running it

```bash
blender -b --factory-startup -P scripts/iso-art/blender/build_style_b.py              # zone, desk set, cast
godot --path godot res://style_b/zone.tscn                                            # the zone, live
godot --path godot res://style_b/zone.tscn -- --view=hands                            # the 3x close-up
godot --path godot res://style_b/zone.tscn -- --cast=quaternius_man                   # another cast
godot --path godot res://style_b/cast_sheet.tscn                                      # the cast sheet
godot --path godot res://style_b/zone.tscn -- --capture=docs/media/art-direction/style-b-zone.png
```

`--capture=<png>` freezes every clip at a fixed time, saves the 1920 × 1080 render and quits. The scenes are desktop runs of the same project, renderer (GL Compatibility) and camera code as the web export. `godot/export_presets.cfg` excludes `style_b/*`, so the web export, `godot:check`, the e2e suite and the 2D client are untouched: a web export of this branch holds the same 103 files as one of its base commit, byte for byte apart from `scale_check3d.scn` and `catalogue3d.scn`, which differ from one export to the next on the base commit as well.

| File                                         | What                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| `scripts/iso-art/blender/build_style_b.py`   | Stages `zone`, `desk_set`, `cast`, and one JSON line of measurements   |
| `scripts/iso-art/blender/style_b/palette.py` | Every colour B uses                                                    |
| `style_b/ergonomics.py`                      | The desk, seat and keyboard numbers, shared by the models and the pose |
| `style_b/desk_set.py`, `shell.py`            | Desk, task chair, monitor and keyboard, plant, the cutaway shell       |
| `style_b/zone.py`                            | The zone's layout, its items, its seat markers and the walker's route  |
| `style_b/figure.py`, `figure_motion.py`      | B's own figure at any head ratio, its `walk` and `idle`                |
| `style_b/rig.py`, `seated_pose.py`           | Bone aiming, two-bone limbs, the seated pose and the `type` loop       |
| `style_b/quaternius.py`                      | The pinned Quaternius characters, imported and recoloured              |
| `godot/style_b/`                             | `zone.tscn`, `cast_sheet.tscn`, their scripts and the exported models  |

Two builds write byte-identical `.glb` files (checked by SHA-256 over two consecutive runs). A whole build takes about 13 s, 11 of them the cast.

## Palette

Flat, matte, untextured. `palette.py` is the only copy.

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

Additions, each named in `palette.py`: skin `#E8B48E` and `#B9825C`, brown hair `#4A3226`, a lighter blade `#4F8560` so the plant is more than one mass, a white glass streak at 22 %, and the backdrop `#EEF6C5` sampled from the reference render. The cubicle panels, filing cabinets and binders have no item in this zone.

## Geometry

Low-poly hard surface, flat shaded, no outlines, no textures, no cables, no keycaps. The chamfer is **2.5 cm** (`desk_set.CHAMFER`) on the edges that catch the key light: desk tops, seat cushions and backs, the pot. Parts too thin to carry it take 1.2 cm (drawer fronts, desk ends, monitor bezel) or 0.6 cm (keyboard, posts, mouse). Walls are 15 cm thick and stand on the room side of the layout's wall tiles, not a whole tile thick as M2's are. The floor slab is 25 cm deep and its brown edge shows on the two open sides. The partition reaches the full wall height (1.988 m, the manifest's `solidHeight`), not the manifest's 1.54 m `glassHeight`: 5 cm posts on every tile edge, an 8 cm base rail, a 5 cm top rail, 12 mm panes with two diagonal streaks each. Desks fill their two-tile footprint (1.96 × 0.80 m) so that an L reads as an L. The rug is the layout's carpet tiles (2 × 2 in the zone) inset 8 cm, 12 mm thick: a teal base with a cream field 2 mm proud of it, 14 cm in from its edge.

## Light and occlusion

The Godot side (`style_b_stage.gd`): one sun 45° high from the viewer's front left (the office's horizontal `(0.5, 0.87)` toward the sun) at energy 0.35, a white ambient at 0.75, linear tone mapping, no shadow, 4× MSAA, no visible fixture. Tops and faces turned to +row come out near their palette colour, faces turned to +col at about 0.87 of it, the ratio of the palette's wall to wall shade.

The occlusion is baked, as for M2, by Cycles on the CPU, seed 0, 256 samples, into a byte colour attribute that the glTF carries as `COLOR_0` and Godot multiplies into the base colour:

| What                                  | AO distance | Strength | Sun's shadow | Occluders while baking                                         |
| ------------------------------------- | ----------: | -------: | ------------ | -------------------------------------------------------------- |
| Zone (shell and every item, together) |      0.35 m |     0.65 | none         | everything standing where the layout puts it, the glass hidden |
| Desk set (cast sheet)                 |      0.35 m |     0.65 | none         | itself on a 2 × 2 m floor cut every 20 cm                      |
| A character                           |      0.15 m |     0.40 | none         | itself in its rest pose on a 6 × 6 m floor                     |

light = 1 - strength × (1 - occlusion). Every surface the bake should vary across is cut finely enough to hold it: planks every 20 cm, walls and baseboards every 25 cm and in 9 bands up, desk tops in 5 × 3. There is no lightmap and no sun's shadow at all, so nothing goes crisp or black, and the zone is baked as one piece rather than item by item.

## Triangles and payload

| Model                                                    | Triangles |      `.glb` |    Brotli | Before the fixes                     |
| -------------------------------------------------------- | --------: | ----------: | --------: | ------------------------------------ |
| Zone, whole                                              |    17 576 |   889 216 B |  87 818 B | 17 004, 863 312 B, 84 227 B          |
| of it the shell (floor, slab, walls, frames, glass, rug) |    12 012 |             |           | 11 440 (no rug)                      |
| the rug                                                  |       572 |             |           |                                      |
| one desk                                                 |       812 |             |           | unchanged                            |
| one task chair                                           |       712 |             |           | unchanged                            |
| one monitor with keyboard, mouse and paper               |       224 |             |           | unchanged                            |
| the plant                                                |       320 |             |           | unchanged                            |
| B figure (any head ratio), 16 bones, 3 clips             |     1 896 |   342 564 B |  33 017 B | 1 896, 14 bones, 328 348 B, 31 932 B |
| Quaternius Business Man, 62 bones, 3 clips               |     6 634 | 1 459 196 B | 266 548 B | 6 634, 1 459 172 B                   |
| Quaternius Suit, 62 bones, 3 clips                       |     6 482 | 1 482 268 B | 265 948 B | 6 482, 1 482 952 B                   |
| Desk set (cast sheet only)                               |     1 948 |   136 288 B |  16 878 B | 1 948, 136 284 B                     |

The zone with its three B figures draws 23 264 triangles. Shipping the zone and one B figure would add 121 KB of Brotli to the export's `index.pck`, against M2's 833 KB. Most of the zone's bytes are the shell's flat-shaded planks (every face its own vertices, each with a colour). The figure's 4 % larger file is its two foot bones and the `type` loop keyed with every frame settled.

## Hands on the keyboard

![Both seated workers at the game camera's zoom 6, three times the zone shot, hands on the keys](../media/art-direction/style-b-hands.png)

The keyboard never moves to meet the hands. `ergonomics.py` fixes the desk set, the desk set is modelled from it, and the seated pose is solved against the same numbers, every one in the seat's frame: origin on the floor under the middle of the seat cushion, the sitter facing -Y.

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

## Applying it to the remaining 35 items

1. Move `palette.py`'s roles into the furniture library's palette (`office3d/palette.py`), keeping its names as the single copy, and add the cubicle grey and binder colours to the archetypes that hold them (bookshelf, wall shelf, kanban board).
2. Port `desk_set.CHAMFER` and `SMALL_CHAMFER` into `archetypes/shapes.py` and apply the 2.5 cm chamfer only to the light-catching edges of each archetype (tops, cushions, pots, the counter's edge), the small one to thin parts.
3. Rebuild the 32 archetypes in B's grammar, the four done here first: `desk` and `executive desk` (fill the footprint, pedestal where no seat goes), `task chair` and `executive chair` (seat pulled toward its desk by `ergonomics.SEAT_PULL`), `monitor and keyboard` (keyboard placed by `KEYBOARD_INSET`), the plants.
4. Make the seat point and the sitter's root follow `seat_points` (pulled toward the desk, on the floor) in `office3d.markers`, and change `Character3D.sit` to expect a root on the floor.
5. Replace the room shell's lightmapped floor and whole-tile walls with `style_b/shell.py`: thin walls, plank floor with vertex occlusion, slab edge, full-height partitions with transoms and closed doors in the layout's door openings.
6. Bake every item alone on a floor (as M2's library does, so it turns with its orientation) with the B recipe (0.35 m, 0.65, no sun's shadow), and the room with the items standing in it for the floor's contact shadows.
7. Swap `OfficeLight3D` for B's light (45°, 0.35, white ambient 0.75) and the clear colour for the backdrop.
8. Replace M2's worker with the B figure at 6.5 heads, its `type` solved per seat by `seated_pose`, and check every seated item (stools, sofas, benches) against the seat measurement it makes.
9. Extend `npm run godot:office3d` with the contact checks: for every seat, both hands' gap to the key tops on every frame of the loop and both soles' gap to the floor within 0 to 1 mm.
10. Draw every layout carpet as a B rug (teal border, cream field) and give the teal accent one more home where the full office has one: the reception counter's edge.
11. Cut the shell's triangle count (merge each plank's cells into one strip per row, cut only where occlusion varies) before the floor grows from the zone's 48 m² to the office's 352 m².

## Checks run for this page

`build_style_b.py` twice, byte-identical `.glb` files, and once more after the contact and floor fixes, its printed gaps quoted above. The zone, the close-up, the four other casts in the zone and the cast sheet rendered by the desktop build of Godot 4.7.2 on Mesa (Intel Iris Xe), and a side view of a seated worker to see the soles on the floor. `npm run godot:export` with the pinned 4.7.2 release on this branch and on its base commit, and the two `index.pck` files compared file by file. M2's `build.py` stages `furniture`, `character` and `room`, whose shared mesh helpers gained two optional arguments: `godot/models/*.glb` came out byte-identical to the committed files. No other suite was run: nothing it covers changed.
