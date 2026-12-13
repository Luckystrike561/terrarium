"""The office's solid walls: one on every wall tile open behind it (at -row
or -col), the full tile, lightmapped as the floor is so the shadow of what
stands against a wall stays where it falls, and a skirting board on every
face toward the floor.

Only the faces the camera can see are built: the top, every face toward
+row or +col that no other solid wall covers, and a face toward -row or
-col only where floor or glass is in front of it. Each face takes a cell of
the walls' lightmap, a gutter around it so linear filtering never reaches
the next.
"""

from dataclasses import dataclass

import bpy
import numpy as np

from .colorize import flat_color
from .grid_parts import GridPoint, grid_box, shaded
from .layout import OfficeLayout
from .lighting import LightBake, bake_light_factor, image_from_pixels
from .manifest import OfficeManifest
from .materials import Palette, lightmapped_material, linear_rgba
from .meshes import MeshBuilder
from .units import grid_to_world, height_m

DEFAULT_WALL_COLOR = "#d9c4a0"
TEXELS_PER_METRE = 32
ATLAS_WIDTH = 512
GUTTER_TEXELS = 2
SLOT_COLOR = "#808080"
SKIRTING_DEPTH = 0.02
SKIRTING_HEIGHT = 0.08
SKIRTING_SHADE = 0.6
"""A skirting board's colour: its wall's, this much as bright."""
SKIRTING_CUTS = 3
"""Cuts along a board's length, so its occlusion varies along it."""


@dataclass(frozen=True, slots=True)
class LightmappedWalls:
    walls: bpy.types.Object
    colors: np.ndarray
    """The lightmap before light: height x width x 3, linear, rows bottom up."""

    @property
    def size(self) -> tuple[int, int]:
        return self.colors.shape[1], self.colors.shape[0]


@dataclass(frozen=True, slots=True)
class _Face:
    corners: tuple[GridPoint, GridPoint, GridPoint, GridPoint]
    """Bottom left, bottom right, top right and top left, seen from outside."""
    color: str
    texels: tuple[int, int]


def build_walls(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> LightmappedWalls:
    faces = _visible_faces(layout, height_m(manifest.wall_solid_height_px))
    cells, atlas_height = _pack(faces)
    colors = np.zeros((atlas_height, ATLAS_WIDTH, 3), dtype=np.float32)
    builder = MeshBuilder()
    for face, (x, y) in zip(faces, cells, strict=True):
        width, height = face.texels
        colors[y : y + height + 2 * GUTTER_TEXELS, x : x + width + 2 * GUTTER_TEXELS] = linear_rgba(face.color)[:3]
        u0, v0 = (x + GUTTER_TEXELS) / ATLAS_WIDTH, (y + GUTTER_TEXELS) / atlas_height
        u1, v1 = u0 + width / ATLAS_WIDTH, v0 + height / atlas_height
        builder.add_uv_quad([tuple(grid_to_world(*corner)) for corner in face.corners], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], SLOT_COLOR)
    walls = builder.to_object("walls", palette)
    if walls.data.polygons:
        walls.data.materials[0] = lightmapped_material("walls", bpy.data.images.new("walls_bake_target", 1, 1), blended=False)
    return LightmappedWalls(walls=walls, colors=colors)


def bake_walls(walls: LightmappedWalls, bake: LightBake) -> float:
    """Bakes the walls' light into their lightmap and returns the seconds the bakes took."""
    if not walls.walls.data.polygons:
        return 0.0
    factor, seconds = bake_light_factor(walls.walls, walls.size, bake)
    pixels = np.ones((*walls.colors.shape[:2], 4), dtype=np.float32)
    pixels[:, :, :3] = walls.colors * factor[:, :, None]
    walls.walls.active_material.node_tree.nodes.active.image = image_from_pixels("walls_lightmap", pixels)
    return seconds


def build_skirting(layout: OfficeLayout, palette: Palette) -> bpy.types.Object:
    """A board along every face of a solid wall that meets floor, each
    stopping short of the board it meets in an inside corner."""
    builder = MeshBuilder()
    depth, height = SKIRTING_DEPTH, SKIRTING_HEIGHT
    for row in range(layout.rows):
        for col in range(layout.cols):
            if not layout.is_solid_wall(col, row):
                continue
            color = shaded(wall_color(layout, col, row), SKIRTING_SHADE)
            if layout.is_floor(col, row + 1):
                grid_box(builder, (col, row + 1, 0), (col + 1, row + 1 + depth, height), color, (SKIRTING_CUTS, 0, 0))
            if layout.is_floor(col, row - 1):
                grid_box(builder, (col, row - depth, 0), (col + 1, row, height), color, (SKIRTING_CUTS, 0, 0))
            for side in (1, -1):
                if not layout.is_floor(col + side, row):
                    continue
                start = row + depth if layout.is_solid_wall(col + side, row - 1) else row
                end = row + 1 - depth if layout.is_solid_wall(col + side, row + 1) else row + 1
                x0 = col + 1 if side > 0 else col - depth
                grid_box(builder, (x0, start, 0), (x0 + depth, end, height), color, (0, SKIRTING_CUTS, 0))
    return builder.to_object("skirting", palette)


def wall_color(layout: OfficeLayout, col: int, row: int) -> str:
    """A solid wall's colour: a 50% grey in its tile colour, the current client's default without one."""
    tile_color = layout.tile_color(col, row)
    return flat_color(tile_color) if tile_color is not None else DEFAULT_WALL_COLOR


def _visible_faces(layout: OfficeLayout, height: float) -> list[_Face]:
    side_texels = (TEXELS_PER_METRE, round(height * TEXELS_PER_METRE))
    faces = []
    for row in range(layout.rows):
        for col in range(layout.cols):
            if not layout.is_solid_wall(col, row):
                continue
            color = wall_color(layout, col, row)
            c0, c1, r0, r1 = col, col + 1, row, row + 1
            faces.append(_Face(((c0, r1, height), (c1, r1, height), (c1, r0, height), (c0, r0, height)), color, (TEXELS_PER_METRE, TEXELS_PER_METRE)))
            sides = {
                "south": ((c0, r1, 0), (c1, r1, 0), (c1, r1, height), (c0, r1, height)),
                "east": ((c1, r1, 0), (c1, r0, 0), (c1, r0, height), (c1, r1, height)),
                "north": ((c1, r0, 0), (c0, r0, 0), (c0, r0, height), (c1, r0, height)),
                "west": ((c0, r0, 0), (c0, r1, 0), (c0, r1, height), (c0, r0, height)),
            }
            steps = {"south": (0, 1), "east": (1, 0), "north": (0, -1), "west": (-1, 0)}
            for name, corners in sides.items():
                neighbour = (col + steps[name][0], row + steps[name][1])
                if layout.is_solid_wall(*neighbour):
                    continue
                if name in ("north", "west") and layout.is_open(*neighbour):
                    continue
                faces.append(_Face(corners, color, side_texels))
    return faces


def _pack(faces: list[_Face]) -> tuple[list[tuple[int, int]], int]:
    """Each face's cell, its lower left texel, packed in rows across the
    atlas, and the atlas height."""
    cells = []
    x = y = row_height = 0
    for face in faces:
        width, height = (texels + 2 * GUTTER_TEXELS for texels in face.texels)
        if x + width > ATLAS_WIDTH:
            x, y, row_height = 0, y + row_height, 0
        cells.append((x, y))
        x += width
        row_height = max(row_height, height)
    return cells, max(1, y + row_height)
