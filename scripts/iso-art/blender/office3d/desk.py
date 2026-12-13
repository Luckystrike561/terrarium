"""The desk, sized from the office manifest: its footprint in its `front`
orientation and its `heightZ`, the screen height of the surface items stand
on. The origin is the footprint's centre on the floor, and the sitter's side
(the front) faces -Y, the office's +row, so Godot turns it to any
orientation about that point.
"""

import bpy

from .manifest import FurnitureItem
from .materials import Palette
from .meshes import Bevel, MeshBuilder, Placement
from .units import height_units

DESK_TOP = "#dcbd91"
DESK_EDGE = "#2c2d33"
DESK_FRAME = "#26262c"
TOP_THICKNESS = 0.05
EDGE_THICKNESS = 0.03
INSET = 0.04
PANEL_THICKNESS = 0.06
PANEL_INSET = 0.1
MODESTY_THICKNESS = 0.03
MODESTY_SHARE = 0.45


def build_desk(item: FurnitureItem, palette: Palette, name: str = "desk") -> bpy.types.Object:
    width = item.footprint_cols - 2 * INSET
    depth = item.footprint_rows - 2 * INSET
    surface = height_units(item.height_z_px)
    builder = MeshBuilder()
    builder.add_box((width, depth, TOP_THICKNESS), DESK_TOP, Placement((0, 0, surface - TOP_THICKNESS / 2)), Bevel(0.012))
    band_z = surface - TOP_THICKNESS - EDGE_THICKNESS / 2
    builder.add_box((width, depth, EDGE_THICKNESS), DESK_EDGE, Placement((0, 0, band_z)))
    leg_height = surface - TOP_THICKNESS - EDGE_THICKNESS
    for x in (-width / 2 + PANEL_INSET, width / 2 - PANEL_INSET):
        builder.add_box(
            (PANEL_THICKNESS, depth - 2 * PANEL_INSET, leg_height),
            DESK_FRAME,
            Placement((x, 0, leg_height / 2)),
            Bevel(0.01),
            cuts=(0, 1, 2),
        )
    modesty_height = leg_height * MODESTY_SHARE
    builder.add_box(
        (width - 2 * PANEL_INSET - PANEL_THICKNESS, MODESTY_THICKNESS, modesty_height),
        DESK_FRAME,
        Placement((0, depth / 2 - PANEL_INSET, leg_height - modesty_height / 2)),
    )
    return builder.to_object(name, palette)
