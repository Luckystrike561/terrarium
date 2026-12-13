"""Style B's room shell for a cutaway zone: a walnut plank floor on a slab
whose warm-brown edge shows, two thin mint walls meeting in the back
corner with a lavender baseboard, their cut tops and ends in the wall's
shade, and full-height glass partitions in charcoal frames with a door
opening and an open oak door.

The walls stand on the room side of the layout's solid wall tiles, thin as
real walls are rather than a whole tile thick, and the floor runs to their
backs. Grid (col, row) is Blender (col, -row), as everywhere in the office.
"""

import itertools
import math
from dataclasses import dataclass

import bpy
from mathutils import Matrix, Vector

from office3d.layout import OfficeLayout
from office3d.materials import Palette
from office3d.meshes import NO_BEVEL, Bevel, MeshBuilder, Placement, Vec3
from office3d.units import height_m

from . import palette

WALL_THICKNESS = 0.15
WALL_HEIGHT = height_m(40)
"""The manifest's solidHeight through the height line: 1.988 m."""
BASEBOARD_HEIGHT = 0.10
BASEBOARD_DEPTH = 0.014
CAP_DEPTH = 0.012
"""The shade-coloured skin on a wall's cut top and end."""
SLAB_DEPTH = 0.25
PLANK_WIDTH = 0.18
PLANK_LENGTH = 1.2
PLANK_GAP = 0.008
"""The seam between planks, where the slab's darker top shows through."""
PLANK_CELL = 0.2
"""Planks are cut along their length about this often, so the baked occlusion has vertices to vary across."""
SLAB_SINK = 0.003
WALL_CELL = 0.25

FRAME = 0.05
BASE_RAIL = 0.08
TOP_RAIL = 0.05
PANE_THICKNESS = 0.012
DOOR_THICKNESS = 0.04
DOOR_GAP = 0.03
DOOR_OPEN_RAD = 1.75
"""The open door turned a little past square into the room behind the glass."""
RUG_INSET = 0.08
RUG_THICKNESS = 0.012
RUG_BORDER = 0.14
"""The teal band round the rug's cream field."""
RUG_FIELD_RISE = 0.002
RUG_CHAMFER = Bevel(0.006)
RUG_CELL = 0.3


class ShellError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class GlassRun:
    """A straight glass partition along a grid line, from one tile edge to
    another, with door openings: `col` is the line it stands on for a run
    along rows (or `row` for one along cols)."""

    along: str
    line: float
    start: float
    end: float
    doors: tuple[tuple[float, float], ...]


@dataclass(frozen=True, slots=True)
class FloorRect:
    col_min: float
    col_max: float
    row_min: float
    row_max: float


@dataclass(frozen=True, slots=True)
class Shell:
    floor: bpy.types.Object
    slab: bpy.types.Object
    walls: bpy.types.Object
    frames: bpy.types.Object
    panes: bpy.types.Object
    rug: bpy.types.Object | None
    """The layout's carpet as one rug, None without one."""

    @property
    def baked(self) -> list[bpy.types.Object]:
        return [self.floor, self.slab, self.walls, self.frames, *([self.rug] if self.rug is not None else [])]


def floor_rect(layout: OfficeLayout) -> FloorRect:
    """The floor's extent: every floor tile, reaching back to the backs of the walls."""
    floor = [(col, row) for row in range(layout.rows) for col in range(layout.cols) if layout.is_floor(col, row) or layout.is_glass(col, row)]
    col_min = min(col for col, _ in floor)
    row_min = min(row for _, row in floor)
    has_back_wall = layout.is_solid_wall(col_min, row_min - 1)
    has_side_wall = layout.is_solid_wall(col_min - 1, row_min)
    return FloorRect(
        col_min=col_min - (WALL_THICKNESS if has_side_wall else 0.0),
        col_max=max(col for col, _ in floor) + 1,
        row_min=row_min - (WALL_THICKNESS if has_back_wall else 0.0),
        row_max=max(row for _, row in floor) + 1,
    )


def build_shell(layout: OfficeLayout, runs: list[GlassRun], colors: Palette) -> Shell:
    rect = floor_rect(layout)
    room = FloorRect(rect.col_min + WALL_THICKNESS, rect.col_max, rect.row_min + WALL_THICKNESS, rect.row_max)
    frames, panes = MeshBuilder(), MeshBuilder()
    for run in runs:
        _add_glass_run(frames, panes, run)
    rug = _rug(layout)
    return Shell(
        floor=_floor(room).to_object("floor", colors),
        slab=_slab(rect).to_object("slab", colors),
        walls=_walls(rect, room).to_object("walls", colors),
        frames=frames.to_object("partition_frames", colors),
        panes=panes.to_object("partition_glass", colors),
        rug=rug.to_object("rug", colors) if rug is not None else None,
    )


def _rug(layout: OfficeLayout) -> MeshBuilder | None:
    """The layout's carpet tiles, which must cover one rectangle, as a low
    rug inset from its edges: a cream field in a teal border. Direction B
    draws every carpet in these two colours, whatever the layout gives it."""
    tiles = [(col, row) for row in range(layout.rows) for col in range(layout.cols) if layout.carpet(col, row) is not None]
    if not tiles:
        return None
    col_min, col_max = min(col for col, _ in tiles), max(col for col, _ in tiles) + 1
    row_min, row_max = min(row for _, row in tiles), max(row for _, row in tiles) + 1
    if len(tiles) != (col_max - col_min) * (row_max - row_min):
        raise ShellError(f"the carpet tiles from ({col_min}, {row_min}) to ({col_max - 1}, {row_max - 1}) leave holes: direction B draws one rectangular rug")
    width, depth = col_max - col_min - 2 * RUG_INSET, row_max - row_min - 2 * RUG_INSET
    centre = ((col_min + col_max) / 2, -(row_min + row_max) / 2, RUG_THICKNESS / 2)
    builder = MeshBuilder()
    builder.add_box((width, depth, RUG_THICKNESS), palette.ACCENT, Placement(centre), RUG_CHAMFER, cuts=(round(width / RUG_CELL), round(depth / RUG_CELL), 0))
    field = (width - 2 * RUG_BORDER, depth - 2 * RUG_BORDER, RUG_THICKNESS)
    field_centre = (centre[0], centre[1], centre[2] + RUG_FIELD_RISE)
    builder.add_box(field, palette.UPHOLSTERY, Placement(field_centre), cuts=(round(field[0] / RUG_CELL), round(field[1] / RUG_CELL), 0))
    return builder


def _floor(room: FloorRect) -> MeshBuilder:
    builder = MeshBuilder()
    rows = round((room.row_max - room.row_min) / PLANK_WIDTH)
    width = (room.row_max - room.row_min) / rows
    for strip in range(rows):
        y0 = room.row_min + strip * width
        stagger = ((strip * 7) % 5) / 5 * PLANK_LENGTH
        x = room.col_min
        cut = room.col_min + stagger if stagger > 0 else room.col_min + PLANK_LENGTH
        index = 0
        while x < room.col_max - 1e-6:
            x_end = min(cut, room.col_max)
            _add_plank(builder, (x, y0), (x_end, y0 + width), _plank_color(strip, index))
            x, cut, index = x_end, x_end + PLANK_LENGTH, index + 1
    return builder


def _plank_color(strip: int, index: int) -> str:
    """Mostly walnut, a lighter plank in about one of seven and a darker one in
    about one of nine, the same on every build."""
    key = (strip * 31 + index * 17) % 63
    if key % 7 == 3:
        return palette.FLOOR_LIGHT
    if key % 9 == 5:
        return palette.FLOOR_DARK
    return palette.FLOOR


def _add_plank(builder: MeshBuilder, low: tuple[float, float], high: tuple[float, float], color: str) -> None:
    half_gap = PLANK_GAP / 2
    x0, x1 = low[0] + half_gap, high[0] - half_gap
    row0, row1 = low[1] + half_gap, high[1] - half_gap
    cuts = max(0, round((x1 - x0) / PLANK_CELL) - 1)
    corners = [(x0, -row1, 0.0), (x1, -row1, 0.0), (x1, -row0, 0.0), (x0, -row0, 0.0)]
    builder.add_quad_grid(corners, color, cuts, 0)


def _slab(rect: FloorRect) -> MeshBuilder:
    builder = MeshBuilder()
    width, depth = rect.col_max - rect.col_min, rect.row_max - rect.row_min
    centre = ((rect.col_min + rect.col_max) / 2, -(rect.row_min + rect.row_max) / 2, -(SLAB_DEPTH + SLAB_SINK) / 2)
    builder.add_box((width, depth, SLAB_DEPTH - SLAB_SINK), palette.SLAB_EDGE, Placement(centre), cuts=(round(width / WALL_CELL), round(depth / WALL_CELL), 0))
    return builder


def _walls(rect: FloorRect, room: FloorRect) -> MeshBuilder:
    """The back wall along the room's -row edge and the side wall along its
    -col edge, the side wall reaching into the corner, each with its cut top
    and open end capped in the shade and a baseboard on its room face."""
    builder = MeshBuilder()
    body = WALL_HEIGHT - CAP_DEPTH
    back_length = rect.col_max - room.col_min
    side_length = rect.row_max - rect.row_min
    back_centre_x = (room.col_min + rect.col_max) / 2
    side_centre_y = -(rect.row_min + rect.row_max) / 2
    back_y = -(rect.row_min + WALL_THICKNESS / 2)
    side_x = rect.col_min + WALL_THICKNESS / 2
    builder.add_box((back_length, WALL_THICKNESS, body), palette.WALL, Placement((back_centre_x, back_y, body / 2)), cuts=(round(back_length / WALL_CELL), 0, 8))
    builder.add_box((WALL_THICKNESS, side_length, body), palette.WALL, Placement((side_x, side_centre_y, body / 2)), cuts=(0, round(side_length / WALL_CELL), 8))
    builder.add_box((back_length, WALL_THICKNESS, CAP_DEPTH), palette.WALL_SHADE, Placement((back_centre_x, back_y, WALL_HEIGHT - CAP_DEPTH / 2)))
    builder.add_box((WALL_THICKNESS, side_length, CAP_DEPTH), palette.WALL_SHADE, Placement((side_x, side_centre_y, WALL_HEIGHT - CAP_DEPTH / 2)))
    builder.add_box((CAP_DEPTH, WALL_THICKNESS, body), palette.WALL_SHADE, Placement((rect.col_max + CAP_DEPTH / 2, back_y, body / 2)))
    builder.add_box((WALL_THICKNESS, CAP_DEPTH, body), palette.WALL_SHADE, Placement((side_x, -(rect.row_max + CAP_DEPTH / 2), body / 2)))
    side_board = rect.row_max - room.row_min
    builder.add_box(
        (BASEBOARD_DEPTH, side_board, BASEBOARD_HEIGHT),
        palette.BASEBOARD,
        Placement((room.col_min + BASEBOARD_DEPTH / 2, -(room.row_min + rect.row_max) / 2, BASEBOARD_HEIGHT / 2)),
        cuts=(0, round(side_board / WALL_CELL), 0),
    )
    back_board = rect.col_max - room.col_min - BASEBOARD_DEPTH
    builder.add_box(
        (back_board, BASEBOARD_DEPTH, BASEBOARD_HEIGHT),
        palette.BASEBOARD,
        Placement((room.col_min + BASEBOARD_DEPTH + back_board / 2, -(room.row_min + BASEBOARD_DEPTH / 2), BASEBOARD_HEIGHT / 2)),
        cuts=(round(back_board / WALL_CELL), 0, 0),
    )
    return builder


def _add_glass_run(frames: MeshBuilder, panes: MeshBuilder, run: GlassRun) -> None:
    """Posts on every tile edge and at both sides of each door, a base rail
    and a top rail between them, a pane in every bay that is not a door and a
    door leaf standing open in each opening. The run reaches the full wall
    height."""
    edges = sorted({float(edge) for edge in range(round(run.start), round(run.end) + 1)} | {edge for door in run.doors for edge in door})
    for edge in edges:
        _post(frames, run, edge)
    for low, high in itertools.pairwise(edges):
        is_door = any(door[0] <= low and high <= door[1] for door in run.doors)
        _rails(frames, run, low, high, with_base=not is_door)
        if is_door:
            _open_door(frames, run, low, high)
        else:
            _pane(panes, run, low, high)


def _at(run: GlassRun, along: float, across: float, z: float) -> tuple[float, float, float]:
    """A point `along` the run and `across` its line, in Blender coordinates."""
    if run.along == "rows":
        return (run.line + across, -along, z)
    return (along, -(run.line + across), z)


def _sized(run: GlassRun, length: float, thickness: float, height: float) -> Vec3:
    return (thickness, length, height) if run.along == "rows" else (length, thickness, height)


def _post(frames: MeshBuilder, run: GlassRun, edge: float) -> None:
    inset = FRAME / 2 if edge == run.start else -FRAME / 2 if edge == run.end else 0.0
    frames.add_box(_sized(run, FRAME, FRAME, WALL_HEIGHT), palette.CHARCOAL, Placement(_at(run, edge + inset, 0.0, WALL_HEIGHT / 2)), Bevel(0.006), cuts=(0, 0, 6))


def _rails(frames: MeshBuilder, run: GlassRun, low: float, high: float, with_base: bool) -> None:
    length = high - low - FRAME
    middle = (low + high) / 2
    frames.add_box(_sized(run, length, FRAME * 0.8, TOP_RAIL), palette.CHARCOAL, Placement(_at(run, middle, 0.0, WALL_HEIGHT - TOP_RAIL / 2)), cuts=(2, 2, 0))
    if with_base:
        frames.add_box(_sized(run, length, FRAME * 0.8, BASE_RAIL), palette.CHARCOAL, Placement(_at(run, middle, 0.0, BASE_RAIL / 2)), cuts=(2, 2, 0))


def _open_door(frames: MeshBuilder, run: GlassRun, low: float, high: float) -> None:
    """An oak leaf hinged on the opening's far post, swung open toward the room behind the run's line."""
    width = high - low - FRAME - 2 * DOOR_GAP
    height = WALL_HEIGHT - TOP_RAIL - DOOR_GAP
    hinge = Vector(_at(run, high - FRAME / 2 - DOOR_GAP, 0.0, 0.0))
    closed_turn = -math.pi / 2 if run.along == "rows" else 0.0
    turn = closed_turn + (DOOR_OPEN_RAD if run.along == "rows" else -DOOR_OPEN_RAD)
    rotation = Matrix.Rotation(turn, 3, "Z")
    parts: list[tuple[Vec3, str, Vec3, Bevel, tuple[int, int, int]]] = [
        ((width, DOOR_THICKNESS, height), palette.OAK, (-width / 2, 0.0, height / 2), Bevel(0.01), (2, 0, 4)),
        ((0.12, DOOR_THICKNESS + 0.05, 0.02), palette.CHARCOAL, (-width + 0.1, 0.0, 1.0), Bevel(0.005), (0, 0, 0)),
    ]
    parts += [((width - 0.12, DOOR_THICKNESS + 0.004, 0.012), palette.OAK_SHADE, (-width / 2, 0.0, z), NO_BEVEL, (0, 0, 0)) for z in (height * 0.35, height * 0.7)]
    for size, color, local, bevel, cuts in parts:
        centre = hinge + rotation @ Vector(local)
        frames.add_box(size, color, Placement(tuple(centre), (0.0, 0.0, turn)), bevel, cuts=cuts)


def _pane(panes: MeshBuilder, run: GlassRun, low: float, high: float) -> None:
    length = high - low - FRAME
    height = WALL_HEIGHT - TOP_RAIL - BASE_RAIL
    middle = (low + high) / 2
    centre_z = BASE_RAIL + height / 2
    panes.add_box(_sized(run, length, PANE_THICKNESS, height), palette.translucent(palette.GLASS, palette.GLASS_ALPHA), Placement(_at(run, middle, 0.0, centre_z)))
    streak = palette.translucent(palette.GLASS_HIGHLIGHT, palette.GLASS_HIGHLIGHT_ALPHA)
    tilt = 0.85 if run.along == "rows" else -0.85
    axis_rotation = (tilt, 0.0, 0.0) if run.along == "rows" else (0.0, tilt, 0.0)
    for offset, width in ((-0.08, 0.06), (0.06, 0.025)):
        size = _sized(run, width, 0.002, min(length, height) * 0.9)
        panes.add_box(size, streak, Placement(_at(run, middle + offset, PANE_THICKNESS / 2 + 0.002, centre_z + 0.1), axis_rotation))


