"""World units of the 3D office and their link to the 2D office's pixels.

One Blender unit is one grid tile (16 world px). Grid (col, row) at a height
maps to Blender (col, -row, height), which the glTF exporter turns into
Godot's (col, height, row). The Godot camera looks down 30 degrees from
azimuth 45, so a vertical unit spans cos(30) * 32 / sqrt(2) = 19.6 screen px
at 1x: the manifest's heights, which are in screen px, divide by that.
"""

import math

from mathutils import Vector

CAMERA_ELEVATION_DEG = 30.0
ISO_TILE_WIDTH_PX = 32
SCREEN_PX_PER_HEIGHT_UNIT = math.cos(math.radians(CAMERA_ELEVATION_DEG)) * ISO_TILE_WIDTH_PX / math.sqrt(2)


def height_units(screen_px: float) -> float:
    return screen_px / SCREEN_PX_PER_HEIGHT_UNIT


def grid_to_world(col: float, row: float, height: float = 0.0) -> Vector:
    return Vector((col, -row, height))
