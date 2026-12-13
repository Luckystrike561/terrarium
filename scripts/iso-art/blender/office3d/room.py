"""The office's shell, generated from the office manifest and a layout as the
current client draws it, framed as a diorama.

- **Floor.** One quad per tile, lightmapped: its texture holds every tile's
  colour (its floor texture colourised as the current client colourises it,
  carpets painted on with their accent border) times the light the bake
  leaves it, so furniture keeps its contact shadow on a carpet too. A glass
  partition's tile takes the colours of the floor on either side of it.
- **Edge.** The slab's faces below every open +row and +col floor edge and a
  low trim along those edges, so the floor ends in a finished edge.
- **Walls** and **glass partitions**, from their own modules.
"""

from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np

from .colorize import colorized_mean, flat_color
from .glass import build_glass
from .grid_parts import grid_box
from .layout import NEUTRAL_COLOR, OfficeLayout
from .lighting import LightBake, bake_light_factor, image_from_pixels
from .manifest import OfficeManifest
from .materials import Palette, lightmapped_material, linear_rgba
from .meshes import MeshBuilder
from .units import grid_to_world
from .walls import SKIRTING_DEPTH, LightmappedWalls, bake_walls, build_skirting, build_walls

LIGHTMAP_SLOT_COLOR = "#808080"
"""The colour the floor's quads are built with, its slot then given the lightmapped material."""
SLAB_COLOR = "#4a3f5c"
EDGE_TRIM_COLOR = "#34373e"
FLOOR_TEXELS_PER_TILE = 32
SLAB_DEPTH = 0.3
EDGE_TRIM_WIDTH = 0.05
EDGE_TRIM_HEIGHT = 0.04
RUG_INSET = 0.06
RUG_BORDER = 0.12

SIDES = {"west": (-1, 0), "east": (1, 0), "north": (0, -1), "south": (0, 1)}
"""Grid neighbours by direction: west is -col, north -row."""


class RoomError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class Room:
    floor: bpy.types.Object
    floor_colors: np.ndarray
    """The floor's texture before light: height x width x 3, linear, rows bottom up."""
    edge: bpy.types.Object
    walls: LightmappedWalls
    skirting: bpy.types.Object
    glass_frames: bpy.types.Object
    glass_panes: bpy.types.Object

    @property
    def parts(self) -> list[bpy.types.Object]:
        return [self.floor, self.edge, self.walls.walls, self.skirting, self.glass_frames, self.glass_panes]

    @property
    def baked_by_vertex(self) -> list[bpy.types.Object]:
        """The parts the bake writes into vertex colours, those the layout gives any faces."""
        return [obj for obj in (self.edge, self.skirting, self.glass_frames) if obj.data.polygons]


def build_room(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> Room:
    return Room(
        floor=_build_floor(layout, palette),
        floor_colors=_floor_colors(manifest, layout),
        edge=_build_edge(layout, palette),
        walls=build_walls(manifest, layout, palette),
        skirting=build_skirting(layout, palette),
        glass_frames=build_glass(manifest, layout, palette, frames=True),
        glass_panes=build_glass(manifest, layout, palette, frames=False),
    )


def bake_lightmaps(room: Room, layout: OfficeLayout, bake: LightBake) -> float:
    """Bakes the floor's and the walls' light into their lightmaps and returns the seconds the bakes took."""
    size = (layout.cols * FLOOR_TEXELS_PER_TILE, layout.rows * FLOOR_TEXELS_PER_TILE)
    factor, seconds = bake_light_factor(room.floor, size, bake)
    pixels = np.ones((size[1], size[0], 4), dtype=np.float32)
    pixels[:, :, :3] = room.floor_colors * factor[:, :, None]
    room.floor.active_material.node_tree.nodes.active.image = image_from_pixels("floor_lightmap", pixels)
    return seconds + bake_walls(room.walls, bake)


def _build_floor(layout: OfficeLayout, palette: Palette) -> bpy.types.Object:
    builder = MeshBuilder()
    for row in range(layout.rows):
        for col in range(layout.cols):
            if layout.is_open(col, row) or layout.is_solid_wall(col, row):
                continue
            corners = ((col, row + 1), (col + 1, row + 1), (col + 1, row), (col, row))
            builder.add_uv_quad([tuple(grid_to_world(c, r)) for c, r in corners], [(c / layout.cols, 1 - r / layout.rows) for c, r in corners], LIGHTMAP_SLOT_COLOR)
    floor = builder.to_object("floor", palette)
    floor.data.materials[0] = lightmapped_material("floor", bpy.data.images.new("floor_bake_target", 1, 1), blended=False)
    return floor


def _floor_colors(manifest: OfficeManifest, layout: OfficeLayout) -> np.ndarray:
    """Every floor texel's colour, linear RGB, rows bottom up."""
    texels = FLOOR_TEXELS_PER_TILE
    colors = np.zeros((layout.rows * texels, layout.cols * texels, 3), dtype=np.float32)
    texture_pixels = {tile: _load_rgba8(path) for tile, path in manifest.floor_files.items()}
    tile_colors = {}
    for row in range(layout.rows):
        for col in range(layout.cols):
            if layout.is_floor(col, row):
                tile_colors[(col, row)] = _linear(_floor_color(layout, texture_pixels, col, row))
    local = (np.arange(texels) + 0.5) / texels
    across, up = np.meshgrid(local, local)
    down = up[::-1]
    for row in range(layout.rows):
        for col in range(layout.cols):
            block = colors[(layout.rows - 1 - row) * texels : (layout.rows - row) * texels, col * texels : (col + 1) * texels]
            if (col, row) in tile_colors:
                block[:] = tile_colors[(col, row)]
                _paint_carpet(block, layout, col, row, across, down)
            elif layout.is_glass(col, row):
                block[:] = _partition_floor(layout, tile_colors, col, row, across, down)
    return colors


def _floor_color(layout: OfficeLayout, texture_pixels: dict[int, list[tuple[int, int, int, int]]], col: int, row: int) -> str:
    tile = layout.at(col, row)
    if tile not in texture_pixels:
        raise RoomError(f"tile ({col}, {row}) has value {tile}, which the office manifest gives no floor texture")
    return colorized_mean(texture_pixels[tile], layout.tile_color(col, row) or NEUTRAL_COLOR)


def _paint_carpet(block: np.ndarray, layout: OfficeLayout, col: int, row: int, across: np.ndarray, down: np.ndarray) -> None:
    """A carpet's field, inset from every edge it does not share with more
    carpet and bordered there in its accent colour."""
    carpet = layout.carpet(col, row)
    if carpet is None:
        return
    open_sides = {name for name, (dc, dr) in SIDES.items() if layout.carpet(col + dc, row + dr) is None}
    distances = {"west": across, "east": 1 - across, "north": down, "south": 1 - down}
    inside = np.ones(across.shape, dtype=bool)
    border = np.zeros(across.shape, dtype=bool)
    for side in open_sides:
        inside &= distances[side] >= RUG_INSET
        border |= distances[side] < RUG_INSET + RUG_BORDER
    block[inside] = _linear(flat_color(carpet.color))
    block[inside & border] = _linear(flat_color(carpet.accent_color))


def _partition_floor(layout: OfficeLayout, tile_colors: dict[tuple[int, int], np.ndarray], col: int, row: int, across: np.ndarray, down: np.ndarray) -> np.ndarray:
    """A glass partition's tile: each texel the colour of the floor on its
    side of the partition, then of any floor beside it, the slab's when no
    floor touches it."""
    neighbours = {name: tile_colors.get((col + dc, row + dr)) for name, (dc, dr) in SIDES.items()}
    found = [color for color in neighbours.values() if color is not None]
    block = np.empty((*across.shape, 3), dtype=np.float32)
    block[:] = found[0] if found else _linear(SLAB_COLOR)
    by_side = {"west": across < 0.5, "east": across >= 0.5, "north": down < 0.5, "south": down >= 0.5}
    walls = {name for name, (dc, dr) in SIDES.items() if layout.is_wall(col + dc, row + dr)}
    separates_west_from_east = bool(walls & {"north", "south"}) and not walls & {"west", "east"}
    order = ("north", "south", "west", "east") if separates_west_from_east else ("west", "east", "north", "south")
    for name in order:
        if neighbours[name] is not None:
            block[by_side[name]] = neighbours[name]
    return block


def _build_edge(layout: OfficeLayout, palette: Palette) -> bpy.types.Object:
    builder = MeshBuilder()
    for row in range(layout.rows):
        for col in range(layout.cols):
            if layout.is_open(col, row):
                continue
            south_open, east_open = layout.is_open(col, row + 1), layout.is_open(col + 1, row)
            if south_open:
                builder.add_quad_grid(_slab_face((col, row + 1), (col + 1, row + 1)), SLAB_COLOR, 0)
            if east_open:
                builder.add_quad_grid(_slab_face((col + 1, row + 1), (col + 1, row)), SLAB_COLOR, 0)
            if not layout.is_floor(col, row):
                continue
            if south_open:
                start = col + SKIRTING_DEPTH if layout.is_solid_wall(col - 1, row) else col
                grid_box(builder, (start, row + 1 - EDGE_TRIM_WIDTH, 0), (col + 1, row + 1, EDGE_TRIM_HEIGHT), EDGE_TRIM_COLOR)
            if east_open:
                start = row + SKIRTING_DEPTH if layout.is_solid_wall(col, row - 1) else row
                end = row + 1 - EDGE_TRIM_WIDTH if south_open else row + 1
                grid_box(builder, (col + 1 - EDGE_TRIM_WIDTH, start, 0), (col + 1, end, EDGE_TRIM_HEIGHT), EDGE_TRIM_COLOR)
    return builder.to_object("edge", palette)


def _slab_face(start: tuple[int, int], end: tuple[int, int]) -> list[tuple[float, float, float]]:
    """A vertical face below the floor from `start` to `end`, facing right of
    that direction seen from above."""
    a, b = grid_to_world(*start), grid_to_world(*end)
    return [(a.x, a.y, -SLAB_DEPTH), (b.x, b.y, -SLAB_DEPTH), (b.x, b.y, 0.0), (a.x, a.y, 0.0)]


def _linear(color: str) -> np.ndarray:
    return np.array(linear_rgba(color)[:3], dtype=np.float32)


def _load_rgba8(path: Path) -> list[tuple[int, int, int, int]]:
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        values = list(image.pixels)
        return [tuple(round(channel * 255) for channel in values[i : i + 4]) for i in range(0, len(values), 4)]
    finally:
        bpy.data.images.remove(image)
