"""World units of the 3D office and their link to the 2D office's pixels.

One Blender unit is one grid tile, 16 world px, and one metre: the office is
built to real-world scale, a worker about 1.7 m tall. Grid (col, row) at a
height maps to Blender (col, -row, height), which the glTF exporter turns
into Godot's (col, height, row). The Godot camera looks down 30 degrees
from azimuth 45, so a vertical unit spans cos(30) * 32 / sqrt(2) = 19.6
screen px at 1x.

The manifest's heights are 2D screen px, and the 2D art is not to scale (a
desk top at 12 px, a seat at 6, a 32 px worker would sit with its knees
above the desk). `scaled_height` maps them onto the real-world scale with
one line through the reference sizes: a seat at 0.45 m (6 px), a desk top
near 0.75 m (12 px), a monitor's top near 1.4 m (27 px) and a worker near
1.7 m (32 px), each within 0.04 m.
"""

import math

from mathutils import Vector

CAMERA_ELEVATION_DEG = 30.0
ISO_TILE_WIDTH_PX = 32
SCREEN_PX_PER_HEIGHT_UNIT = math.cos(math.radians(CAMERA_ELEVATION_DEG)) * ISO_TILE_WIDTH_PX / math.sqrt(2)
HEIGHT_AT_FLOOR_UNITS = 0.17
HEIGHT_UNITS_PER_PX = 0.047


def height_units(screen_px: float) -> float:
    """A height drawn `screen_px` tall at 1x: for details the 3D office keeps
    as the 2D office draws them, such as the slab under the floor."""
    return screen_px / SCREEN_PX_PER_HEIGHT_UNIT


def scaled_height(manifest_px: float) -> float:
    """A manifest height above the floor, on the office's real-world scale."""
    return HEIGHT_AT_FLOOR_UNITS + HEIGHT_UNITS_PER_PX * manifest_px


def scaled_rise(manifest_px: float) -> float:
    """A manifest height difference, such as a surface item's height above
    the desk it stands on, on the office's real-world scale."""
    return HEIGHT_UNITS_PER_PX * manifest_px


def grid_to_world(col: float, row: float, height: float = 0.0) -> Vector:
    return Vector((col, -row, height))
