"""The office's shell, generated from the office manifest and a layout as the
current client draws it: the floor slab's open edges, one flat-coloured
floor per floor tile, a solid wall on every wall tile open behind it (at
-row or -col) with a skirting board along each face it turns to the floor,
and a glass partition on every other wall tile. Carpets and furniture are
not part of the shell.
"""

from dataclasses import dataclass

import bpy

from . import office_palette as colors
from .colorize import colorized_mean, flat_color
from .layout import NEUTRAL_COLOR, OfficeLayout
from .manifest import OfficeManifest
from .materials import Palette
from .meshes import MeshBuilder, Placement
from .units import grid_to_world, height_units, scaled_height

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
WALL_CUTS = (3, 3, 7)
"""A wall face split into quarter-metre cells, so the occlusion an item hung on
it bakes stays close round the item instead of spreading half a tile."""
SKIRTING_HEIGHT = 0.08
SKIRTING_DEPTH = 0.015
SKIRTING_COLOR = colors.CHARCOAL_LIGHT

Tile = tuple[int, int]
NEIGHBOURS: dict[str, Tile] = {"-col": (-1, 0), "+col": (1, 0), "-row": (0, -1), "+row": (0, 1)}


class RoomError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class Room:
    floor: bpy.types.Object
    walls: bpy.types.Object
    glass: bpy.types.Object


def build_room(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> Room:
    return Room(
        floor=_build_floor(manifest, layout, palette),
        walls=_build_solid_walls(manifest, layout, palette),
        glass=_build_glass(manifest, layout, palette),
    )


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
    height = scaled_height(manifest.wall_solid_height_px)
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
            _add_skirting(builder, layout, col, row)
    return builder.to_object("walls", palette)


def _add_skirting(builder: MeshBuilder, layout: OfficeLayout, col: int, row: int) -> None:
    """A board along each face of a solid wall that turns to the floor in front of it (+row, +col)."""
    if layout.is_floor(col, row + 1):
        centre = grid_to_world(col + 0.5, row + 1 + SKIRTING_DEPTH / 2, SKIRTING_HEIGHT / 2)
        builder.add_box((1.0, SKIRTING_DEPTH, SKIRTING_HEIGHT), SKIRTING_COLOR, Placement(tuple(centre)), cuts=(3, 0, 0))
    if layout.is_floor(col + 1, row):
        centre = grid_to_world(col + 1 + SKIRTING_DEPTH / 2, row + 0.5, SKIRTING_HEIGHT / 2)
        builder.add_box((SKIRTING_DEPTH, 1.0, SKIRTING_HEIGHT), SKIRTING_COLOR, Placement(tuple(centre)), cuts=(0, 3, 0))


def _build_glass(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> bpy.types.Object:
    """Thin panes along the partition's run: along cols when a wall neighbours
    it left or right, along rows when one neighbours it above or below, and
    along cols when it stands alone. At a junction, where walls neighbour it
    both ways, a pane runs from the tile's centre to each wall neighbour only,
    so runs meet in an L or a T instead of crossing."""
    builder = MeshBuilder()
    height = scaled_height(manifest.wall_glass_height_px)
    for row in range(layout.rows):
        for col in range(layout.cols):
            if not layout.is_wall(col, row) or layout.is_back_wall(col, row):
                continue
            walled = {side for side, (dc, dr) in NEIGHBOURS.items() if layout.is_wall(col + dc, row + dr)}
            along_cols = bool(walled & {"-col", "+col"})
            along_rows = bool(walled & {"-row", "+row"})
            if along_cols and along_rows:
                for side in sorted(walled):
                    _add_glass_run(builder, (col, row), NEIGHBOURS[side], 0.0, 0.5, height, post_at_start=False)
                _add_post(builder, (col, row), height)
            elif along_rows:
                _add_glass_run(builder, (col, row), NEIGHBOURS["+row"], -0.5, 0.5, height, post_at_start=True)
            else:
                _add_glass_run(builder, (col, row), NEIGHBOURS["+col"], -0.5, 0.5, height, post_at_start=True)
    return builder.to_object("glass", palette)


def _add_glass_run(builder: MeshBuilder, tile: Tile, direction: Tile, start: float, end: float, height: float, post_at_start: bool) -> None:
    """A pane between rails from `start` to `end` tiles along `direction` from
    the tile's centre, with a post at its end (and at its start when asked)."""
    thickness = 2 * PANE_HALF_WORLD_PX / TILE_WORLD_PX
    mullion = MULLION_WORLD_PX / TILE_WORLD_PX
    base = height_units(FRAME_BASE_PX)
    top = height_units(FRAME_TOP_PX)
    along_cols = direction[0] != 0
    length = end - start
    pane_height = height - base - top

    def add(span: float, color: str, middle: float, z: float, part_height: float, depth: float) -> None:
        col = tile[0] + 0.5 + direction[0] * middle
        row = tile[1] + 0.5 + direction[1] * middle
        size = (span, depth, part_height) if along_cols else (depth, span, part_height)
        builder.add_box(size, color, Placement(tuple(grid_to_world(col, row, z))))

    middle = (start + end) / 2
    add(length, GLASS_FRAME_COLOR, middle, base / 2, base, thickness)
    add(length, GLASS_FRAME_COLOR, middle, height - top / 2, top, thickness)
    posts = [end - mullion / 2] + ([start + mullion / 2] if post_at_start else [])
    for post in posts:
        add(mullion, GLASS_FRAME_COLOR, post, base + pane_height / 2, pane_height, thickness)
    inner_start = start + (mullion if post_at_start else mullion / 2)
    inner_end = end - mullion
    add(inner_end - inner_start, GLASS_PANE_COLOR, (inner_start + inner_end) / 2, base + pane_height / 2, pane_height, thickness * 0.5)


def _add_post(builder: MeshBuilder, tile: Tile, height: float) -> None:
    """The one post at a junction's centre, where its runs meet."""
    thickness = 2 * PANE_HALF_WORLD_PX / TILE_WORLD_PX
    base = height_units(FRAME_BASE_PX)
    top = height_units(FRAME_TOP_PX)
    pane_height = height - base - top
    centre = grid_to_world(tile[0] + 0.5, tile[1] + 0.5, base + pane_height / 2)
    builder.add_box((thickness, thickness, pane_height), GLASS_FRAME_COLOR, Placement(tuple(centre)))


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
