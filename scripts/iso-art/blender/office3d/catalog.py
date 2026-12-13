"""Every furniture item of the manifest side by side on one floor, the
showroom the 3D scene proves all of them with, whether the layout places
them or not.

Items stand in manifest order, wall items first along a back wall, the
others in rows toward the viewer, each in its first variant and its front
orientation. A surface item stands on a plinth at the 2D office's desk
height. Each item is its own object named by its id, and each seat of a
sittable item is an empty child `<id>_seat_<n>` on its seat point.
"""

from dataclasses import dataclass

import bpy

from .empties import add_empty
from .furniture import build_item
from .furniture_shape import DESK_SURFACE_PX, SURFACE_PLACEMENT, WALL_PLACEMENT, item_shape
from .lighting import add_sun_marker
from .manifest import FurnitureItem, OfficeManifest
from .materials import Palette
from .meshes import MeshBuilder, Placement
from .room import DEFAULT_WALL_COLOR, FLOOR_CUTS, SKIRTING_COLOR, SKIRTING_DEPTH, SKIRTING_HEIGHT, WALL_CUTS
from .units import grid_to_world, scaled_height

ROW_UNITS = 25
GAP_UNITS = 1.0
WALL_GAP_UNITS = 0.5
MARGIN_UNITS = 1.0
FLOOR_COLOR = "#c9bfae"
PLINTH_COLOR = "#e2dccf"
PLINTH_SHARE = 0.8
GROUND = "catalog_ground"


@dataclass(frozen=True, slots=True)
class Catalog:
    ground: bpy.types.Object
    items: list[bpy.types.Object]


def assemble_catalog(manifest: OfficeManifest, palette: Palette) -> Catalog:
    wall_items = [item for item in manifest.furniture.values() if item.placement == WALL_PLACEMENT]
    standing_items = [item for item in manifest.furniture.values() if item.placement != WALL_PLACEMENT]
    ground = MeshBuilder()
    items = []
    row = MARGIN_UNITS
    for group, gap in ((wall_items, WALL_GAP_UNITS), (standing_items, GAP_UNITS)):
        col, row_depth = MARGIN_UNITS, 0.0
        for item in group:
            if col + item.footprint_cols > MARGIN_UNITS + ROW_UNITS:
                col, row, row_depth = MARGIN_UNITS, row + row_depth + GAP_UNITS, 0.0
            centre = (col + item.footprint_cols / 2, row + item.footprint_rows / 2)
            items.append(_place(item, centre, ground, palette))
            if item.placement == WALL_PLACEMENT:
                _add_wall_behind(ground, centre, item.footprint_cols + gap, item.footprint_rows, scaled_height(manifest.wall_solid_height_px))
            col += item.footprint_cols + gap
            row_depth = max(row_depth, item.footprint_rows)
        row += row_depth + GAP_UNITS
    _add_floor(ground, MARGIN_UNITS * 2 + ROW_UNITS, row - GAP_UNITS + MARGIN_UNITS)
    add_sun_marker()
    return Catalog(ground.to_object(GROUND, palette), items)


def _place(item: FurnitureItem, centre: tuple[float, float], ground: MeshBuilder, palette: Palette) -> bpy.types.Object:
    base = 0.0
    if item.placement == SURFACE_PLACEMENT:
        base = scaled_height(DESK_SURFACE_PX)
        size = (item.footprint_cols * PLINTH_SHARE, item.footprint_rows * PLINTH_SHARE, base)
        ground.add_box(size, PLINTH_COLOR, Placement(tuple(grid_to_world(*centre, base / 2))), cuts=(2, 2, 1))
    obj = build_item(item, item.first_variant, palette, item.id)
    obj.location = grid_to_world(*centre, base)
    shape = item_shape(item, item.first_variant)
    if shape.seat_height is not None:
        for index, (x, y) in enumerate(shape.seat_tiles):
            seat = add_empty(f"{item.id}_seat_{index}", (x, y, shape.seat_height))
            seat.parent = obj
    return obj


def _add_wall_behind(ground: MeshBuilder, centre: tuple[float, float], width: float, depth: int, height: float) -> None:
    """A solid wall over a wall item's footprint, its gap shared with the next
    item's, so a row of them stands on one wall: the item hangs on its +row face."""
    cells_per_tile = WALL_CUTS[0] + 1
    cuts = (round(width * cells_per_tile) - 1, WALL_CUTS[1], WALL_CUTS[2])
    ground.add_box((width, depth, height), DEFAULT_WALL_COLOR, Placement(tuple(grid_to_world(*centre, height / 2))), cuts=cuts)
    skirting = grid_to_world(centre[0], centre[1] + depth / 2 + SKIRTING_DEPTH / 2, SKIRTING_HEIGHT / 2)
    ground.add_box((width, SKIRTING_DEPTH, SKIRTING_HEIGHT), SKIRTING_COLOR, Placement(tuple(skirting)), cuts=(round(width) * 4, 0, 0))


def _add_floor(ground: MeshBuilder, cols: float, rows: float) -> None:
    for row in range(round(rows)):
        for col in range(round(cols)):
            corners = [tuple(grid_to_world(c, r)) for c, r in ((col, row + 1), (col + 1, row + 1), (col + 1, row), (col, row))]
            ground.add_quad_grid(corners, FLOOR_COLOR, FLOOR_CUTS)
