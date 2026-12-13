"""The office's shell, generated from the office manifest and a layout as the
current client draws it: the floor slab's open edges, one flat-coloured
floor per floor tile, a solid wall on every wall tile open behind it (at
-row or -col) and a glass partition on every other wall tile. Carpets and
furniture are not part of the shell.

Two empties tell the Godot scene where things go: `DeskSpot` at the centre
of the first desk's footprint, turned to its orientation, and `WalkArea` at
the centre of the WALK_AREA_TILES square of free floor nearest that desk.
"""

import math
from dataclasses import dataclass

import bpy

from .colorize import colorized_mean, flat_color
from .layout import NEUTRAL_COLOR, OfficeLayout, PlacedFurniture
from .manifest import FurnitureItem, OfficeManifest
from .materials import Palette
from .meshes import MeshBuilder, Placement
from .units import grid_to_world, height_units

DESK_ITEM = "DESK"
DEFAULT_WALL_COLOR = "#d9c4a0"
SLAB_COLOR = "#4a3f5c"
FLOOR_SLAB_PX = 5
GLASS_FRAME_COLOR = "#1a1426"
GLASS_PANE_COLOR = "#bfe3f04d"
TILE_WORLD_PX = 16
PANE_HALF_WORLD_PX = 1
MULLION_WORLD_PX = 1
FRAME_BASE_PX = 3
FRAME_TOP_PX = 2
FLOOR_CUTS = 3
WALL_CUTS = (1, 1, 3)
WALK_AREA_TILES = 7
DESK_SPOT_MARKER = "DeskSpot"
WALK_AREA_MARKER = "WalkArea"

ORIENTATION_YAW_DEG = {"front": 0.0, "right": 90.0, "back": 180.0, "left": -90.0}
"""Turn about the up axis that faces a model's front (-Y, the office's +row)
the way an orientation names: right faces +col, back -row."""


class RoomError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class DeskPlacement:
    item: FurnitureItem
    uid: str
    col: int
    row: int
    orientation: str

    @property
    def footprint(self) -> tuple[int, int]:
        cols, rows = self.item.footprint_cols, self.item.footprint_rows
        return (rows, cols) if self.orientation in ("right", "left") else (cols, rows)

    @property
    def tiles(self) -> set[tuple[int, int]]:
        cols, rows = self.footprint
        return {(self.col + dc, self.row + dr) for dc in range(cols) for dr in range(rows)}

    @property
    def centre(self) -> tuple[float, float]:
        cols, rows = self.footprint
        return self.col + cols / 2, self.row + rows / 2


@dataclass(frozen=True, slots=True)
class Room:
    floor: bpy.types.Object
    walls: bpy.types.Object
    glass: bpy.types.Object
    desk: DeskPlacement


def find_first_desk(manifest: OfficeManifest, layout: OfficeLayout) -> DeskPlacement:
    for placed in layout.furniture:
        found = manifest.item_of_type(placed.type)
        if found is not None and found[0].id == DESK_ITEM:
            return _desk_placement(found[0], placed, found[1])
    raise RoomError(f"the layout places no {DESK_ITEM}")


def build_room(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> Room:
    desk = find_first_desk(manifest, layout)
    room = Room(
        floor=_build_floor(manifest, layout, palette),
        walls=_build_solid_walls(manifest, layout, palette),
        glass=_build_glass(manifest, layout, palette),
        desk=desk,
    )
    _add_marker(DESK_SPOT_MARKER, desk.centre, ORIENTATION_YAW_DEG[desk.orientation])
    _add_marker(WALK_AREA_MARKER, _walk_area_centre(layout, desk), 0.0)
    return room


def _desk_placement(item: FurnitureItem, placed: PlacedFurniture, orientation: str) -> DeskPlacement:
    return DeskPlacement(item=item, uid=placed.uid, col=placed.col, row=placed.row, orientation=orientation)


def _build_floor(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> bpy.types.Object:
    builder = MeshBuilder()
    texture_pixels = {tile: _load_rgba8(path) for tile, path in manifest.floor_files.items()}
    slab_depth = height_units(FLOOR_SLAB_PX)
    for row in range(layout.rows):
        for col in range(layout.cols):
            if layout.is_open(col, row):
                continue
            if not (layout.is_wall(col, row) and layout.is_back_wall(col, row)):
                builder.add_quad_grid(_tile_corners(col, row), _floor_color(layout, texture_pixels, col, row), FLOOR_CUTS)
            if layout.is_open(col, row + 1):
                builder.add_quad_grid(_edge_face((col, row + 1), (col + 1, row + 1), slab_depth), SLAB_COLOR, 0)
            if layout.is_open(col + 1, row):
                builder.add_quad_grid(_edge_face((col + 1, row + 1), (col + 1, row), slab_depth), SLAB_COLOR, 0)
    return builder.to_object("floor", palette)


def _floor_color(layout: OfficeLayout, texture_pixels: dict[int, list[tuple[int, int, int, int]]], col: int, row: int) -> str:
    """A floor tile's colourised texture. A glass partition has no floor texture
    and stands on the slab's colour, the dark band the 2D office shows there."""
    if layout.is_wall(col, row):
        return SLAB_COLOR
    tile = layout.at(col, row)
    if tile not in texture_pixels:
        raise RoomError(f"tile ({col}, {row}) has value {tile}, which the office manifest gives no floor texture")
    return colorized_mean(texture_pixels[tile], layout.tile_color(col, row) or NEUTRAL_COLOR)


def _build_solid_walls(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> bpy.types.Object:
    builder = MeshBuilder()
    height = height_units(manifest.wall_solid_height_px)
    for row in range(layout.rows):
        for col in range(layout.cols):
            if not layout.is_wall(col, row) or not layout.is_back_wall(col, row):
                continue
            color = layout.tile_color(col, row)
            builder.add_box(
                (1.0, 1.0, height),
                flat_color(color) if color is not None else DEFAULT_WALL_COLOR,
                Placement(tuple(grid_to_world(col + 0.5, row + 0.5, height / 2))),
                cuts=WALL_CUTS,
            )
    return builder.to_object("walls", palette)


def _build_glass(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> bpy.types.Object:
    """Thin panes along the partition's run: along cols when a wall neighbours
    it left or right, along rows when one neighbours it above or below, both
    at a junction, and along cols when it stands alone."""
    builder = MeshBuilder()
    height = height_units(manifest.wall_glass_height_px)
    for row in range(layout.rows):
        for col in range(layout.cols):
            if not layout.is_wall(col, row) or layout.is_back_wall(col, row):
                continue
            along_cols = layout.is_wall(col - 1, row) or layout.is_wall(col + 1, row)
            along_rows = layout.is_wall(col, row - 1) or layout.is_wall(col, row + 1)
            if along_cols or not along_rows:
                _add_glass_run(builder, col, row, height, along_cols=True)
            if along_rows:
                _add_glass_run(builder, col, row, height, along_cols=False)
    return builder.to_object("glass", palette)


def _add_glass_run(builder: MeshBuilder, col: int, row: int, height: float, along_cols: bool) -> None:
    thickness = 2 * PANE_HALF_WORLD_PX / TILE_WORLD_PX
    mullion = MULLION_WORLD_PX / TILE_WORLD_PX
    base = height_units(FRAME_BASE_PX)
    top = height_units(FRAME_TOP_PX)
    yaw = 0.0 if along_cols else math.pi / 2
    centre = grid_to_world(col + 0.5, row + 0.5)

    def add(size: tuple[float, float, float], color: str, along: float, z: float) -> None:
        offset = (along, 0.0) if along_cols else (0.0, -along)
        builder.add_box(size, color, Placement((centre.x + offset[0], centre.y + offset[1], z), (0, 0, yaw)))

    add((1.0, thickness, base), GLASS_FRAME_COLOR, 0.0, base / 2)
    add((1.0, thickness, top), GLASS_FRAME_COLOR, 0.0, height - top / 2)
    for end in (-0.5 + mullion / 2, 0.5 - mullion / 2):
        add((mullion, thickness, height - base - top), GLASS_FRAME_COLOR, end, base + (height - base - top) / 2)
    add((1.0 - 2 * mullion, thickness * 0.5, height - base - top), GLASS_PANE_COLOR, 0.0, base + (height - base - top) / 2)


def _walk_area_centre(layout: OfficeLayout, desk: DeskPlacement) -> tuple[float, float]:
    """Centre of the free square nearest the desk: floor on every tile, none
    under the desk."""
    blocked = desk.tiles
    desk_col, desk_row = desk.centre
    best: tuple[float, tuple[float, float]] | None = None
    for row in range(layout.rows - WALK_AREA_TILES + 1):
        for col in range(layout.cols - WALK_AREA_TILES + 1):
            square = [(c, r) for c in range(col, col + WALK_AREA_TILES) for r in range(row, row + WALK_AREA_TILES)]
            if any(not layout.is_floor(c, r) or (c, r) in blocked for c, r in square):
                continue
            centre = (col + WALK_AREA_TILES / 2, row + WALK_AREA_TILES / 2)
            distance = math.dist(centre, (desk_col, desk_row))
            if best is None or distance < best[0]:
                best = (distance, centre)
    if best is None:
        raise RoomError(f"the layout has no {WALK_AREA_TILES} x {WALK_AREA_TILES} square of free floor")
    return best[1]


def _add_marker(name: str, grid_point: tuple[float, float], yaw_deg: float) -> bpy.types.Object:
    marker = bpy.data.objects.new(name, None)
    marker.location = grid_to_world(*grid_point)
    marker.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    bpy.context.scene.collection.objects.link(marker)
    return marker


def _tile_corners(col: int, row: int) -> list[tuple[float, float, float]]:
    """Counter-clockwise seen from above, so the floor faces up."""
    return [tuple(grid_to_world(c, r)) for c, r in ((col, row + 1), (col + 1, row + 1), (col + 1, row), (col, row))]


def _edge_face(start: tuple[int, int], end: tuple[int, int], depth: float) -> list[tuple[float, float, float]]:
    """A vertical face below the floor from `start` to `end`, facing right of
    that direction seen from above."""
    a, b = grid_to_world(*start), grid_to_world(*end)
    return [(a.x, a.y, -depth), (b.x, b.y, -depth), (b.x, b.y, 0.0), (a.x, a.y, 0.0)]


def _load_rgba8(path) -> list[tuple[int, int, int, int]]:
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        values = list(image.pixels)
        return [tuple(round(channel * 255) for channel in values[i : i + 4]) for i in range(0, len(values), 4)]
    finally:
        bpy.data.images.remove(image)
