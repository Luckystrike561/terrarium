"""Direction B's room shell, generated from a layout: a walnut plank floor
on a slab whose warm-brown edge shows on the open sides, thin mint walls
with a lavender baseboard on the layout's solid walls, their cut tops and
open ends in the wall's shade, full-height glass partitions in charcoal
frames along every other wall tile, open wherever floor breaks a
partition's line, and every carpet drawn as a rug, a cream field in a
teal border.

The walls stand on the room side of the layout's solid wall tiles, thin as
real walls are rather than a whole tile thick, and the floor runs to their
backs. Grid (col, row) is Blender (col, -row), as everywhere in the office.

The floor, the walls' faces and the rugs are cut where baked occlusion
varies (near whatever stands on the floor, along walls and partitions) and
left in long strips elsewhere: an office floor cut every 20 cm throughout
would be most of the office's triangles.
"""

import itertools
import math
from collections.abc import Sequence
from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Matrix, Vector

from . import palette
from .archetypes.shapes import FINE_CHAMFER, SMALL_CHAMFER
from .layout import OfficeLayout
from .materials import Palette
from .meshes import NO_BEVEL, Bevel, MeshBuilder, Placement, Vec3
from .placements import CARPET_TOP, GLASS_FRAME_THICKNESS
from .units import height_m
from .walkways import NORTH, WEST, Doorway

WALL_THICKNESS = 0.15
WALL_HEIGHT = height_m(40)
"""The manifest's solidHeight through the height line: 1.988 m."""
BASEBOARD_HEIGHT = 0.10
BASEBOARD_DEPTH = 0.014
SLAB_DEPTH = 0.25
PLANK_WIDTH = 0.18
PLANK_LENGTH = 1.2
PLANK_GAP = 0.008
"""The seam between planks, where the slab's darker top shows through."""
PLANK_CELL = 0.3
"""Planks are cut along their length this often where occlusion varies: the
bake's 0.35 m reach spans about one cell, so a contact shadow fades over it."""
SLAB_SINK = 0.003
WALL_CELL = 0.25
WALL_BANDS = 9
OCCLUSION_REACH = 0.35
"""How far from an occluder the floor is cut: the bake's reach."""

FRAME = GLASS_FRAME_THICKNESS
RAIL = FRAME * 0.8
BASE_RAIL = 0.08
TOP_RAIL = 0.05
PANE_THICKNESS = 0.012
STREAKS = ((-0.08, 0.06), (0.06, 0.025))
"""Offset from a pane's middle and width of each diagonal highlight on it."""
STREAK_TILT = 0.85
DOOR_THICKNESS = 0.04
DOOR_GAP = 0.03
DOOR_OPEN_RAD = 1.75
"""An open door turned a little past square into the room behind the glass."""
LEAF_WIDTH = 0.9
LEAF_HEIGHT = 1.85
"""Under the 1.99 m wall with its casing's head on top: the manifest's walls leave no room for a taller door."""
LEAF_DEPTH = 0.03
LEAF_STANDOFF = 0.02
"""The open leaf rests this far off the wall's face, clear of the baseboard."""
CASING = 0.05
CASING_DEPTH = 0.04
"""The charcoal casing stands proud of the wall round the opening, as a frame stands round a door set in the wall."""
LEAF_GROOVES = (0.35, 0.7)
"""Heights of the leaf's two grooves, as shares of its height, as the zone's door has them."""
LEAF_GROOVE = (0.004, 0.012)
"""A groove's depth proud of the leaf and its height."""
LEAF_HANDLE = (0.12, 0.03, 0.02)
LEAF_HANDLE_HEIGHT = 1.0
LEAF_HANDLE_INSET = 0.1
"""The handle's outer end this far in from the leaf's free edge."""
CLOSED = "closed"
OPEN = "open"

RUG_FIELD_RISE = 0.002
RUG_THICKNESS = CARPET_TOP - RUG_FIELD_RISE
RUG_INSET = 0.08
RUG_BORDER = 0.14
"""The teal band round a rug's cream field."""
RUG_CHAMFER = Bevel(0.006)
RUG_CELL = 0.5

ROWS = "rows"
COLS = "cols"
SIDES = {"west": (-1, 0), "east": (1, 0), "north": (0, -1), "south": (0, 1)}
EPSILON = 1e-6


class ShellError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class FloorRect:
    col_min: float
    col_max: float
    row_min: float
    row_max: float


@dataclass(frozen=True, slots=True)
class WallFrame:
    """A wall's room face, for parts set on it: `origin` on the floor, `along`
    the wall and `inward` into the room, unit vectors in Blender coordinates."""

    origin: Vector
    along: Vector
    inward: Vector


@dataclass(frozen=True, slots=True)
class GlassRun:
    """A straight glass partition on a grid line: along rows on the line
    col = `line`, or along cols on row = `line`, from `start` to `end`,
    with posts centred at `posts` along it and openings `doors`. A run that
    ends against another run's post stops at that post's face without one
    of its own."""

    along: str
    line: float
    start: float
    end: float
    posts: tuple[float, ...]
    doors: tuple[tuple[float, float], ...]


@dataclass(frozen=True, slots=True)
class NearCells:
    """Which PLANK_CELL squares of the floor lie near an occluder, indexed
    [row cell, col cell] from the grid point (col0, row0)."""

    mask: np.ndarray
    col0: float
    row0: float


@dataclass(frozen=True, slots=True)
class DoorwayParts:
    """A doorway's two ways of standing, only one of which the scene shows:
    `closed`, the stretch of wall it is cut from, and `opened`, the opening
    in its charcoal casing with the walnut leaf swung back flat against the
    wall, the floor behind the wall that joins the module beside, and the
    wall that carries the line of that module's back wall on to this one's."""

    doorway: Doorway
    closed: bpy.types.Object
    opened: bpy.types.Object


@dataclass(frozen=True, slots=True)
class Shell:
    floor: bpy.types.Object
    slab: bpy.types.Object
    walls: bpy.types.Object
    frames: bpy.types.Object
    panes: bpy.types.Object
    highlights: bpy.types.Object
    """The panes' diagonal streaks, apart from the panes: two on one pane lie side by side and their bounds would meet."""
    rugs: bpy.types.Object | None
    doorways: tuple[DoorwayParts, ...] = ()

    @property
    def parts(self) -> list[bpy.types.Object]:
        """Every part always shown."""
        return [part for part in (self.floor, self.slab, self.walls, self.frames, self.panes, self.highlights, self.rugs) if part is not None and part.data.polygons]

    @property
    def glass(self) -> list[bpy.types.Object]:
        """The translucent parts, which stay out of the occlusion bake: they neither occlude nor take it."""
        return [part for part in (self.panes, self.highlights) if part.data.polygons]

    @property
    def baked(self) -> list[bpy.types.Object]:
        """What the occlusion bake writes into: every part always shown but the glass."""
        return [part for part in self.parts if part not in self.glass]

    @property
    def solids(self) -> list[bpy.types.Object]:
        """The parts always shown no two of which may share any volume."""
        return [part for part in self.parts if part not in (self.floor, self.slab, self.highlights)]

    def standing(self, way: str) -> list[bpy.types.Object]:
        """Every doorway's part for `way`: CLOSED or OPEN."""
        return [parts.closed if way == CLOSED else parts.opened for parts in self.doorways]


def floor_rect(layout: OfficeLayout) -> FloorRect:
    """The floor's extent: every floor and glass tile, which must fill one
    rectangle, reaching back to the backs of the walls behind it."""
    floor = [(col, row) for row in range(layout.rows) for col in range(layout.cols) if layout.is_floor(col, row) or layout.is_glass(col, row)]
    col_min, col_max = min(col for col, _ in floor), max(col for col, _ in floor) + 1
    row_min, row_max = min(row for _, row in floor), max(row for _, row in floor) + 1
    if len(floor) != (col_max - col_min) * (row_max - row_min):
        raise ShellError(f"the floor from ({col_min}, {row_min}) to ({col_max - 1}, {row_max - 1}) is not one rectangle: direction B draws one rectangular room")
    return FloorRect(
        col_min=col_min - (WALL_THICKNESS if _has_side_wall(layout, col_min, row_min, row_max) else 0.0),
        col_max=col_max,
        row_min=row_min - (WALL_THICKNESS if _has_back_wall(layout, row_min, col_min, col_max) else 0.0),
        row_max=row_max,
    )


def build_shell(
    layout: OfficeLayout,
    occluders: Sequence[tuple[float, float, float, float]],
    colors: Palette,
    door_leaves: bool = False,
    doorways: Sequence[Doorway] = (),
) -> Shell:
    """The shell of `layout`. `occluders` are the grid rectangles (col and row
    from, col and row to) of whatever stands on the floor, near which the
    floor is cut finely; `door_leaves` stands an open door in every opening
    of a partition, and each of `doorways` is cut from the solid wall it
    stands on and built both ways it may stand (DoorwayParts)."""
    rect = floor_rect(layout)
    room = _room_rect(rect)
    runs = partition_runs(layout)
    frames, panes, highlights = MeshBuilder(), MeshBuilder(), MeshBuilder()
    for run in runs:
        _add_glass_run(frames, panes, highlights, run, door_leaves)
    rugs = _rugs(layout)
    openings = {doorway.side: _opening(doorway_frame(layout, doorway)) for doorway in doorways}
    return Shell(
        floor=_floor(room, _near_cells(rect, room, list(occluders), runs)).to_object("floor", colors),
        slab=_slab(rect).to_object("slab", colors),
        walls=_walls(rect, room, runs, openings).to_object("walls", colors),
        frames=frames.to_object("partition_frames", colors),
        panes=panes.to_object("partition_glass", colors),
        highlights=highlights.to_object("partition_highlights", colors),
        rugs=rugs.to_object("rugs", colors) if rugs is not None else None,
        doorways=tuple(
            DoorwayParts(
                doorway,
                _closed_doorway(doorway_frame(layout, doorway)).to_object(doorway_part_name(doorway, CLOSED), colors),
                _open_doorway(rect, room, doorway, doorway_frame(layout, doorway)).to_object(doorway_part_name(doorway, OPEN), colors),
            )
            for doorway in doorways
        ),
    )


def doorway_part_name(doorway: Doorway, way: str) -> str:
    """The mesh the Godot scene shows or hides for `doorway` standing `way`: `doorway_west_open`."""
    return f"doorway_{doorway.side}_{way}"


def _room_rect(rect: FloorRect) -> FloorRect:
    """The floor's whole tiles: `rect` without the walls' thickness."""
    return FloorRect(math.ceil(rect.col_min - EPSILON), rect.col_max, math.ceil(rect.row_min - EPSILON), rect.row_max)


def doorway_frame(layout: OfficeLayout, doorway: Doorway) -> WallFrame:
    """The room face of the wall a doorway is cut in, centred on its wall tile, `along` toward its leaf."""
    room = _room_rect(floor_rect(layout))
    col, row = doorway.wall
    if doorway.side == NORTH:
        return WallFrame(Vector((col + 0.5, -room.row_min, 0.0)), Vector((1.0, 0.0, 0.0)), Vector((0.0, -1.0, 0.0)))
    return WallFrame(Vector((room.col_min, -(row + 0.5), 0.0)), Vector((0.0, -1.0, 0.0)), Vector((1.0, 0.0, 0.0)))


def _opening(frame: WallFrame) -> tuple[float, float]:
    """The stretch of the wall's face a doorway takes, from and to along its line: x for a north wall, row for a west wall."""
    if frame.along.x != 0:
        return (frame.origin.x - 0.5, frame.origin.x + 0.5)
    return (-frame.origin.y - 0.5, -frame.origin.y + 0.5)


def _has_back_wall(layout: OfficeLayout, row_min: int, col_min: int, col_max: int) -> bool:
    return all(layout.is_solid_wall(col, row_min - 1) for col in range(col_min, col_max))


def _has_side_wall(layout: OfficeLayout, col_min: int, row_min: int, row_max: int) -> bool:
    return all(layout.is_solid_wall(col_min - 1, row) for row in range(row_min, row_max))


def partition_runs(layout: OfficeLayout) -> list[GlassRun]:
    """The partitions the layout's glass tiles make. A tile runs along cols
    when a wall neighbours it left or right, along rows when one does above
    or below; a junction tile reaches from its centre to each wall beside it.
    Runs along rows pass through junctions and carry their posts; runs along
    cols stop at those posts' faces. Floor between two stretches of one line
    is a door."""
    stretches: dict[tuple[str, float], list[tuple[float, float]]] = {}
    for row in range(layout.rows):
        for col in range(layout.cols):
            if not layout.is_glass(col, row):
                continue
            for along, start, end in _tile_reaches(layout, col, row):
                line = col + 0.5 if along == ROWS else row + 0.5
                stretches.setdefault((along, line), []).append((start, end))
    junctions: dict[float, list[float]] = {}
    for (along, line), reaches in stretches.items():
        if along == COLS:
            for point in (value for reach in reaches for value in reach if value % 1 == 0.5):
                junctions.setdefault(point, []).append(line)
    runs = []
    for (along, line), reaches in sorted(stretches.items()):
        carried = sorted(junctions.get(line, [])) if along == ROWS else []
        runs += _merge(along, line, sorted(reaches), carried, layout)
    return runs


def _tile_reaches(layout: OfficeLayout, col: int, row: int) -> list[tuple[str, float, float]]:
    walls = {name for name, (dc, dr) in SIDES.items() if layout.is_wall(col + dc, row + dr)}
    along_cols = bool(walls & {"west", "east"}) or not walls & {"north", "south"}
    along_rows = bool(walls & {"north", "south"})
    if not (along_cols and along_rows):
        return [(COLS, col, col + 1.0)] if along_cols else [(ROWS, row, row + 1.0)]
    return [
        (COLS, col if "west" in walls else col + 0.5, col + 1.0 if "east" in walls else col + 0.5),
        (ROWS, row if "north" in walls else row + 0.5, row + 1.0 if "south" in walls else row + 0.5),
    ]


def _merge(along: str, line: float, reaches: list[tuple[float, float]], junctions: list[float], layout: OfficeLayout) -> list[GlassRun]:
    """The reaches on one line joined into runs, floor between two of them a door."""
    joined: list[list[float]] = []
    doors: list[list[tuple[float, float]]] = []
    for start, end in reaches:
        if joined and start <= joined[-1][1] + EPSILON:
            joined[-1][1] = max(joined[-1][1], end)
        elif joined and _all_floor(layout, along, line, joined[-1][1], start):
            doors[-1].append((joined[-1][1], start))
            joined[-1][1] = end
        else:
            joined.append([start, end])
            doors.append([])
    runs = []
    for (start, end), openings in zip(joined, doors, strict=True):
        on_posts = {point for point in (start, end) if along == COLS and point % 1 == 0.5}
        run_start = start + FRAME / 2 if start in on_posts else start
        run_end = end - FRAME / 2 if end in on_posts else end
        edges = {float(edge) for edge in range(math.ceil(run_start), math.floor(run_end) + 1)}
        edges |= {edge for door in openings for edge in door} | {point for point in junctions if start <= point <= end}
        edges -= {edge for edge in edges for low, high in openings if low < edge < high}
        posts = sorted(_post_centre(edge, run_start, run_end, junctions) for edge in edges)
        runs.append(GlassRun(along, line, run_start, run_end, tuple(posts), tuple(openings)))
    return runs


def _all_floor(layout: OfficeLayout, along: str, line: float, start: float, end: float) -> bool:
    fixed = math.floor(line)
    return all(layout.is_floor(*((fixed, other) if along == ROWS else (other, fixed))) for other in range(math.floor(start), math.ceil(end)))


def _post_centre(edge: float, start: float, end: float, junctions: list[float]) -> float:
    """A post at an end of its run stands inside it, unless the end is a junction the run carries."""
    if edge in junctions:
        return edge
    if abs(edge - start) < EPSILON:
        return edge + FRAME / 2
    if abs(edge - end) < EPSILON:
        return edge - FRAME / 2
    return edge


def _near_cells(rect: FloorRect, room: FloorRect, occluders: list[tuple[float, float, float, float]], runs: list[GlassRun]) -> NearCells:
    """The floor cells within OCCLUSION_REACH of an occluder, a wall or a partition."""
    cols = math.ceil((rect.col_max - rect.col_min) / PLANK_CELL)
    rows = math.ceil((rect.row_max - rect.row_min) / PLANK_CELL)
    mask = np.zeros((rows, cols), dtype=bool)
    blockers = [*occluders, (rect.col_min, rect.row_min, rect.col_max, room.row_min), (rect.col_min, rect.row_min, room.col_min, rect.row_max)]
    for run in runs:
        if run.along == ROWS:
            blockers.append((run.line - FRAME / 2, run.start, run.line + FRAME / 2, run.end))
        else:
            blockers.append((run.start, run.line - FRAME / 2, run.end, run.line + FRAME / 2))
    for col0, row0, col1, row1 in blockers:
        c0 = max(0, math.floor((col0 - OCCLUSION_REACH - rect.col_min) / PLANK_CELL))
        c1 = min(cols, math.ceil((col1 + OCCLUSION_REACH - rect.col_min) / PLANK_CELL))
        r0 = max(0, math.floor((row0 - OCCLUSION_REACH - rect.row_min) / PLANK_CELL))
        r1 = min(rows, math.ceil((row1 + OCCLUSION_REACH - rect.row_min) / PLANK_CELL))
        mask[r0:r1, c0:c1] = True
    return NearCells(mask, rect.col_min, rect.row_min)


def _floor(room: FloorRect, near: NearCells, builder: MeshBuilder | None = None) -> MeshBuilder:
    """Walnut planks over `room`, into `builder` when given."""
    builder = builder if builder is not None else MeshBuilder()
    strips = round((room.row_max - room.row_min) / PLANK_WIDTH)
    width = (room.row_max - room.row_min) / strips
    for strip in range(strips):
        y0 = room.row_min + strip * width
        first_row = max(0, math.floor((y0 - near.row0) / PLANK_CELL))
        last_row = math.ceil((y0 + width - near.row0) / PLANK_CELL)
        cells_near = near.mask[first_row:last_row].any(axis=0)
        stagger = ((strip * 7) % 5) / 5 * PLANK_LENGTH
        x = room.col_min
        cut = room.col_min + stagger if stagger > 0 else room.col_min + PLANK_LENGTH
        index = 0
        while x < room.col_max - EPSILON:
            x_end = min(cut, room.col_max)
            _add_plank(builder, (x, y0), (x_end, y0 + width), _plank_color(strip, index), cells_near, near.col0)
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


def _add_plank(builder: MeshBuilder, low: tuple[float, float], high: tuple[float, float], color: str, cells_near: np.ndarray, col0: float) -> None:
    """A plank inset by half a seam all round, cut on the PLANK_CELL grid wherever a cell beside the cut is near an occluder."""
    half_gap = PLANK_GAP / 2
    x0, x1 = low[0] + half_gap, high[0] - half_gap
    row0, row1 = low[1] + half_gap, high[1] - half_gap
    last = len(cells_near) - 1
    cuts = []
    for cell in range(math.floor((x0 - col0) / PLANK_CELL) + 1, math.ceil((x1 - col0) / PLANK_CELL)):
        x = col0 + cell * PLANK_CELL
        if x0 + EPSILON < x < x1 - EPSILON and (cells_near[min(cell, last)] or cells_near[min(cell - 1, last)]):
            cuts.append((x - x0) / (x1 - x0))
    builder.add_quad_strip([(x0, -row1, 0.0), (x1, -row1, 0.0), (x1, -row0, 0.0), (x0, -row0, 0.0)], color, cuts)


def _slab(rect: FloorRect) -> MeshBuilder:
    """The slab's top under the planks, and the two faces the camera sees: toward +row and toward +col."""
    builder = MeshBuilder()
    top, bottom = -SLAB_SINK, -SLAB_DEPTH
    x0, x1, y0, y1 = rect.col_min, rect.col_max, -rect.row_max, -rect.row_min
    builder.add_quad_grid([(x0, y0, top), (x1, y0, top), (x1, y1, top), (x0, y1, top)], palette.SLAB_EDGE, 0)
    builder.add_quad_grid([(x0, y0, bottom), (x1, y0, bottom), (x1, y0, top), (x0, y0, top)], palette.SLAB_EDGE, round((x1 - x0) / WALL_CELL), 1)
    builder.add_quad_grid([(x1, y0, bottom), (x1, y1, bottom), (x1, y1, top), (x1, y0, top)], palette.SLAB_EDGE, round((y1 - y0) / WALL_CELL), 1)
    return builder


def _walls(rect: FloorRect, room: FloorRect, runs: list[GlassRun], openings: dict[str, tuple[float, float]]) -> MeshBuilder:
    """The back wall along the room's -row edge and the side wall along its
    -col edge, whichever the layout has, the side wall reaching into the
    corner: their room faces cut for the bake, their cut tops and open ends
    in the shade, a baseboard on each room face, broken where a partition
    meets it, and the stretch `openings` gives each wall left out for its
    doorway. Faces the camera never sees are not built."""
    builder = MeshBuilder()
    height, bands = WALL_HEIGHT, WALL_BANDS - 1
    if room.row_min > rect.row_min:
        face, back = -room.row_min, -rect.row_min
        cut = [openings[NORTH]] if NORTH in openings else []
        for low, high in _broken(room.col_min, rect.col_max, cut):
            builder.add_quad_grid([(low, face, 0), (high, face, 0), (high, face, height), (low, face, height)], palette.WALL, round((high - low) / WALL_CELL), bands)
        for low, high in _broken(rect.col_min, rect.col_max, cut):
            builder.add_quad_grid([(low, face, height), (high, face, height), (high, back, height), (low, back, height)], palette.WALL_SHADE, 0)
        builder.add_quad_grid([(rect.col_max, face, 0), (rect.col_max, back, 0), (rect.col_max, back, height), (rect.col_max, face, height)], palette.WALL_SHADE, 0, bands)
        gaps = [(line - FRAME / 2, line + FRAME / 2) for line in (run.line for run in runs if run.along == ROWS and abs(run.start - room.row_min) < EPSILON)]
        start = room.col_min + (BASEBOARD_DEPTH if room.col_min > rect.col_min else 0.0)
        for low, high in _broken(start, rect.col_max, gaps + cut):
            _baseboard(builder, (low, face - BASEBOARD_DEPTH), (high, face))
    if room.col_min > rect.col_min:
        face, back = room.col_min, rect.col_min
        cut = [openings[WEST]] if WEST in openings else []
        for low, high in _broken(room.row_min, rect.row_max, cut):
            builder.add_quad_grid([(face, -high, 0), (face, -low, 0), (face, -low, height), (face, -high, height)], palette.WALL, round((high - low) / WALL_CELL), bands)
            builder.add_quad_grid([(back, -high, height), (face, -high, height), (face, -low, height), (back, -low, height)], palette.WALL_SHADE, 0)
        builder.add_quad_grid([(back, -rect.row_max, 0), (face, -rect.row_max, 0), (face, -rect.row_max, height), (back, -rect.row_max, height)], palette.WALL_SHADE, 0, bands)
        gaps = [(line - FRAME / 2, line + FRAME / 2) for line in (run.line for run in runs if run.along == COLS and abs(run.start - room.col_min) < EPSILON)]
        for low, high in _broken(room.row_min, rect.row_max, gaps + cut):
            _baseboard(builder, (face, -high), (face + BASEBOARD_DEPTH, -low))
    return builder


def _broken(start: float, end: float, gaps: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """The stretches from start to end left between `gaps`: the posts of the partitions meeting a wall, a door's casing."""
    stretches, low = [], start
    for gap_low, gap_high in sorted(gaps):
        stretches.append((low, gap_low))
        low = gap_high
    stretches.append((low, end))
    return [(a, b) for a, b in stretches if b - a > EPSILON]


def _closed_doorway(frame: WallFrame) -> MeshBuilder:
    """The stretch of wall a doorway is cut from: its face, its cut top and its baseboard, as the rest of the wall has them."""
    builder = MeshBuilder()
    _face_quad(builder, frame, (-0.5, 0.5), (0.0, WALL_HEIGHT), palette.WALL, WALL_BANDS - 1)
    _top_quad(builder, frame, (-0.5, 0.5))
    _on_wall(builder, frame, (-0.5, 0.5), (0.0, BASEBOARD_DEPTH), (0.0, BASEBOARD_HEIGHT), palette.BASEBOARD, NO_BEVEL, (round(1 / WALL_CELL) - 1, 0))
    return builder


def _open_doorway(rect: FloorRect, room: FloorRect, doorway: Doorway, frame: WallFrame) -> MeshBuilder:
    """The opening cut through the wall, its lintel, its visible jamb and the
    floor across its sill, the charcoal casing round it, the walnut leaf swung
    back flat against the wall beside it, the floor behind the wall that
    joins the module beside, and the stretch of wall that carries that
    module's back wall on to this one's corner."""
    builder = MeshBuilder()
    half = LEAF_WIDTH / 2
    _face_quad(builder, frame, (-0.5, 0.5), (LEAF_HEIGHT + CASING, WALL_HEIGHT), palette.WALL, 0)
    _top_quad(builder, frame, (-0.5, 0.5))
    _quad_facing(builder, [_on_frame(frame, -half, out, z) for out, z in ((-WALL_THICKNESS, 0.0), (0.0, 0.0), (0.0, LEAF_HEIGHT), (-WALL_THICKNESS, LEAF_HEIGHT))], frame.along, palette.WALL_SHADE, 0, 0)
    _quad_facing(builder, [_on_frame(frame, along, out, 0.0) for along, out in ((-half, -WALL_THICKNESS), (half, -WALL_THICKNESS), (half, 0.0), (-half, 0.0))], Vector((0.0, 0.0, 1.0)), palette.FLOOR, 0, 0)
    for low, high in ((-0.5, -half), (half, 0.5)):
        _on_wall(builder, frame, (low, high), (0.0, CASING_DEPTH), (0.0, LEAF_HEIGHT), palette.CHARCOAL, FINE_CHAMFER)
    _on_wall(builder, frame, (-0.5, 0.5), (0.0, CASING_DEPTH), (LEAF_HEIGHT, LEAF_HEIGHT + CASING), palette.CHARCOAL, FINE_CHAMFER)
    _leaf(builder, frame, 0.5 + DOOR_GAP)
    _joining_floor(builder, rect, room, doorway)
    _joining_wall(builder, rect, room, doorway)
    return builder


def _leaf(builder: MeshBuilder, frame: WallFrame, hinge: float) -> None:
    """The walnut leaf, hinged at `hinge` along the wall, swung back flat against it, with two grooves and a handle at its free edge."""
    leaf = (LEAF_STANDOFF, LEAF_STANDOFF + LEAF_DEPTH)
    free_edge = hinge + LEAF_WIDTH
    _on_wall(builder, frame, (hinge, free_edge), leaf, (0.0, LEAF_HEIGHT), palette.DOOR, SMALL_CHAMFER, (2, 4))
    groove_depth, groove_height = LEAF_GROOVE
    for share in LEAF_GROOVES:
        z = LEAF_HEIGHT * share
        _on_wall(builder, frame, (hinge + 0.06, free_edge - 0.06), (leaf[1], leaf[1] + groove_depth), (z - groove_height / 2, z + groove_height / 2), palette.DOOR_SHADE, NO_BEVEL)
    handle_length, handle_depth, handle_height = LEAF_HANDLE
    handle_end = free_edge - LEAF_HANDLE_INSET
    handle_z = (LEAF_HANDLE_HEIGHT - handle_height / 2, LEAF_HANDLE_HEIGHT + handle_height / 2)
    _on_wall(builder, frame, (handle_end - handle_length, handle_end), (leaf[1], leaf[1] + handle_depth), handle_z, palette.CHARCOAL, FINE_CHAMFER)


def _joining_floor(builder: MeshBuilder, rect: FloorRect, room: FloorRect, doorway: Doorway) -> None:
    """The planks and slab behind the wall, from the module's grid edge to
    the wall's back: the floor of the module beside runs on over it to this
    wall, with the slab's face under its open end."""
    edge = 0.0
    top, bottom = -SLAB_SINK, -SLAB_DEPTH
    if doorway.side == WEST:
        planks = FloorRect(edge, rect.col_min, room.row_min, room.row_max)
        x0, x1, y0, y1 = edge, rect.col_min, -rect.row_max, -rect.row_min
        builder.add_quad_grid([(x0, y0, bottom), (x1, y0, bottom), (x1, y0, top), (x0, y0, top)], palette.SLAB_EDGE, 0, 1)
    else:
        planks = FloorRect(room.col_min, room.col_max, edge, rect.row_min)
        x0, x1, y0, y1 = rect.col_min, rect.col_max, -rect.row_min, edge
        builder.add_quad_grid([(x1, y0, bottom), (x1, y1, bottom), (x1, y1, top), (x1, y0, top)], palette.SLAB_EDGE, 0, 1)
    builder.add_quad_grid([(x0, y0, top), (x1, y0, top), (x1, y1, top), (x0, y1, top)], palette.SLAB_EDGE, 0)
    cells = NearCells(np.zeros((1, 1), dtype=bool), planks.col_min, planks.row_min)
    _floor(planks, cells, builder)


def _joining_wall(builder: MeshBuilder, rect: FloorRect, room: FloorRect, doorway: Doorway) -> None:
    """The stretch of the other back wall across the module's grid edge,
    behind this wall's corner: with a module west, its north wall runs on
    west over the floor behind the side wall to meet the north wall of the
    module beside, and with a module north, its west wall runs on north to
    meet the west wall of that one."""
    height, edge = WALL_HEIGHT, 0.0
    if doorway.side == WEST:
        face, back = -room.row_min, -rect.row_min
        builder.add_quad_grid([(edge, face, 0), (rect.col_min, face, 0), (rect.col_min, face, height), (edge, face, height)], palette.WALL, round((rect.col_min - edge) / WALL_CELL), WALL_BANDS - 1)
        builder.add_quad_grid([(edge, face, height), (rect.col_min, face, height), (rect.col_min, back, height), (edge, back, height)], palette.WALL_SHADE, 0)
        _baseboard(builder, (edge, face - BASEBOARD_DEPTH), (rect.col_min, face))
    else:
        face, back = room.col_min, rect.col_min
        builder.add_quad_grid([(face, -rect.row_min, 0), (face, edge, 0), (face, edge, height), (face, -rect.row_min, height)], palette.WALL, round((rect.row_min - edge) / WALL_CELL), WALL_BANDS - 1)
        builder.add_quad_grid([(back, -rect.row_min, height), (face, -rect.row_min, height), (face, edge, height), (back, edge, height)], palette.WALL_SHADE, 0)
        _baseboard(builder, (face, -rect.row_min), (face + BASEBOARD_DEPTH, edge))


def _on_frame(frame: WallFrame, along: float, out: float, z: float) -> Vec3:
    """A point `along` the wall from the frame's origin, `out` from its face into the room and `z` up."""
    point = frame.origin + frame.along * along + frame.inward * out
    return (point.x, point.y, z)


def _face_quad(builder: MeshBuilder, frame: WallFrame, along: tuple[float, float], z: tuple[float, float], color: str, bands: int) -> None:
    """A stretch of the wall's room face, cut every WALL_CELL along it for the bake."""
    corners = [_on_frame(frame, a, 0.0, h) for a, h in ((along[0], z[0]), (along[1], z[0]), (along[1], z[1]), (along[0], z[1]))]
    _quad_facing(builder, corners, frame.inward, color, round((along[1] - along[0]) / WALL_CELL), bands)


def _top_quad(builder: MeshBuilder, frame: WallFrame, along: tuple[float, float]) -> None:
    """The wall's cut top over a stretch of it, in the shade."""
    corners = [_on_frame(frame, a, out, WALL_HEIGHT) for a, out in ((along[0], -WALL_THICKNESS), (along[1], -WALL_THICKNESS), (along[1], 0.0), (along[0], 0.0))]
    _quad_facing(builder, corners, Vector((0.0, 0.0, 1.0)), palette.WALL_SHADE, 0, 0)


def _quad_facing(builder: MeshBuilder, corners: list[Vec3], normal: Vector, color: str, cuts: int, cuts_v: int) -> None:
    """A flat quad turned to face `normal`: its corners reversed when they run clockwise seen from that side."""
    a, b, d = (Vector(corner) for corner in (corners[0], corners[1], corners[3]))
    if (b - a).cross(d - a).dot(normal) < 0:
        corners = [corners[1], corners[0], corners[3], corners[2]]
    builder.add_quad_grid(corners, color, cuts, cuts_v)


def _on_wall(
    builder: MeshBuilder,
    frame: WallFrame,
    along: tuple[float, float],
    depth: tuple[float, float],
    z: tuple[float, float],
    color: str,
    bevel: Bevel,
    cuts: tuple[int, int] = (0, 0),
) -> None:
    """A box on the wall's face, from `along[0]` to `along[1]` along it,
    `depth[0]` to `depth[1]` out into the room and `z[0]` to `z[1]` up,
    cut `cuts` times along the wall and up for the bake."""
    centre = frame.origin + frame.along * ((along[0] + along[1]) / 2) + frame.inward * ((depth[0] + depth[1]) / 2)
    length, thickness = along[1] - along[0], depth[1] - depth[0]
    on_x = frame.along.x != 0
    size = (length, thickness, z[1] - z[0]) if on_x else (thickness, length, z[1] - z[0])
    builder.add_box(size, color, Placement((centre.x, centre.y, (z[0] + z[1]) / 2)), bevel, cuts=(cuts[0], 0, cuts[1]) if on_x else (0, cuts[0], cuts[1]))


def _baseboard(builder: MeshBuilder, low: tuple[float, float], high: tuple[float, float]) -> None:
    """A baseboard over a rectangle in Blender (x, y), cut along its length for the bake."""
    size = (high[0] - low[0], high[1] - low[1], BASEBOARD_HEIGHT)
    centre = ((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, BASEBOARD_HEIGHT / 2)
    cuts = max(0, round(max(size[0], size[1]) / WALL_CELL) - 1)
    builder.add_box(size, palette.BASEBOARD, Placement(centre), cuts=(cuts, 0, 0) if size[0] >= size[1] else (0, cuts, 0))


def _add_glass_run(frames: MeshBuilder, panes: MeshBuilder, highlights: MeshBuilder, run: GlassRun, door_leaves: bool) -> None:
    """Its posts, a top rail over every bay, a base rail and a pane in every
    bay that is not a door, and, with `door_leaves`, an open door in each
    opening. The run reaches the full wall height."""
    for post in run.posts:
        frames.add_box(_sized(run, FRAME, FRAME, WALL_HEIGHT), palette.CHARCOAL, Placement(_at(run, post, 0.0, WALL_HEIGHT / 2)), Bevel(0.006), cuts=(0, 0, 6))
    for low, high in itertools.pairwise(sorted({run.start, *run.posts, run.end})):
        bay_low = low + FRAME / 2 if low in run.posts else low
        bay_high = high - FRAME / 2 if high in run.posts else high
        if bay_high - bay_low < EPSILON:
            continue
        is_door = any(door[0] - FRAME <= low and high <= door[1] + FRAME for door in run.doors)
        _rails(frames, run, bay_low, bay_high, with_base=not is_door)
        if not is_door:
            _pane(panes, highlights, run, bay_low, bay_high)
        elif door_leaves:
            _open_door(frames, run, bay_low, bay_high)


def _at(run: GlassRun, along: float, across: float, z: float) -> Vec3:
    """A point `along` the run and `across` its line, in Blender coordinates."""
    if run.along == ROWS:
        return (run.line + across, -along, z)
    return (along, -(run.line + across), z)


def _sized(run: GlassRun, length: float, thickness: float, height: float) -> Vec3:
    return (thickness, length, height) if run.along == ROWS else (length, thickness, height)


def _rails(frames: MeshBuilder, run: GlassRun, low: float, high: float, with_base: bool) -> None:
    middle = (low + high) / 2
    cuts = (0, 2, 0) if run.along == ROWS else (2, 0, 0)
    frames.add_box(_sized(run, high - low, RAIL, TOP_RAIL), palette.CHARCOAL, Placement(_at(run, middle, 0.0, WALL_HEIGHT - TOP_RAIL / 2)), cuts=cuts)
    if with_base:
        frames.add_box(_sized(run, high - low, RAIL, BASE_RAIL), palette.CHARCOAL, Placement(_at(run, middle, 0.0, BASE_RAIL / 2)), cuts=cuts)


def _open_door(frames: MeshBuilder, run: GlassRun, low: float, high: float) -> None:
    """An oak leaf hinged on the opening's far post, swung open toward the room behind the run's line."""
    width = high - low - 2 * DOOR_GAP
    height = WALL_HEIGHT - TOP_RAIL - DOOR_GAP
    hinge = Vector(_at(run, high - DOOR_GAP, 0.0, 0.0))
    closed_turn = -math.pi / 2 if run.along == ROWS else 0.0
    turn = closed_turn + (DOOR_OPEN_RAD if run.along == ROWS else -DOOR_OPEN_RAD)
    rotation = Matrix.Rotation(turn, 3, "Z")
    parts: list[tuple[Vec3, str, Vec3, Bevel, tuple[int, int, int]]] = [
        ((width, DOOR_THICKNESS, height), palette.OAK, (-width / 2, 0.0, height / 2), Bevel(0.01), (2, 0, 4)),
        ((0.12, DOOR_THICKNESS + 0.05, 0.02), palette.CHARCOAL, (-width + 0.1, 0.0, 1.0), Bevel(0.005), (0, 0, 0)),
    ]
    parts += [((width - 0.12, DOOR_THICKNESS + 0.004, 0.012), palette.OAK_SHADE, (-width / 2, 0.0, z), NO_BEVEL, (0, 0, 0)) for z in (height * 0.35, height * 0.7)]
    for size, color, local, bevel, cuts in parts:
        centre = hinge + rotation @ Vector(local)
        frames.add_box(size, color, Placement(tuple(centre), (0.0, 0.0, turn)), bevel, cuts=cuts)


def _pane(panes: MeshBuilder, highlights: MeshBuilder, run: GlassRun, low: float, high: float) -> None:
    length = high - low
    height = WALL_HEIGHT - TOP_RAIL - BASE_RAIL
    middle = (low + high) / 2
    centre_z = BASE_RAIL + height / 2
    panes.add_box(_sized(run, length, PANE_THICKNESS, height), palette.translucent(palette.GLASS, palette.GLASS_ALPHA), Placement(_at(run, middle, 0.0, centre_z)))
    streak = palette.translucent(palette.GLASS_HIGHLIGHT, palette.GLASS_HIGHLIGHT_ALPHA)
    tilt = STREAK_TILT if run.along == ROWS else -STREAK_TILT
    axis_rotation = (tilt, 0.0, 0.0) if run.along == ROWS else (0.0, tilt, 0.0)
    for offset, width in STREAKS:
        size = _sized(run, width, 0.002, min(length, height) * 0.9)
        highlights.add_box(size, streak, Placement(_at(run, middle + offset * min(1.0, length), PANE_THICKNESS / 2 + 0.002, centre_z + 0.1), axis_rotation))


def _rugs(layout: OfficeLayout) -> MeshBuilder | None:
    """Every carpet as a low rug inset from its edges, a cream field in a teal
    border: direction B draws every carpet in these two colours, whatever
    the layout gives it. Each group of touching carpet tiles must fill a rectangle."""
    tiles = {(col, row) for row in range(layout.rows) for col in range(layout.cols) if layout.carpet(col, row) is not None}
    if not tiles:
        return None
    builder = MeshBuilder()
    for group in _groups(tiles):
        col_min, col_max = min(col for col, _ in group), max(col for col, _ in group) + 1
        row_min, row_max = min(row for _, row in group), max(row for _, row in group) + 1
        if len(group) != (col_max - col_min) * (row_max - row_min):
            raise ShellError(f"the carpet tiles from ({col_min}, {row_min}) to ({col_max - 1}, {row_max - 1}) leave holes: direction B draws rectangular rugs")
        width, depth = col_max - col_min - 2 * RUG_INSET, row_max - row_min - 2 * RUG_INSET
        centre = ((col_min + col_max) / 2, -(row_min + row_max) / 2, RUG_THICKNESS / 2)
        builder.add_box((width, depth, RUG_THICKNESS), palette.ACCENT, Placement(centre), RUG_CHAMFER, cuts=(round(width / RUG_CELL), round(depth / RUG_CELL), 0))
        field = (width - 2 * RUG_BORDER, depth - 2 * RUG_BORDER, RUG_FIELD_RISE)
        field_centre = (centre[0], centre[1], RUG_THICKNESS + RUG_FIELD_RISE / 2)
        builder.add_box(field, palette.UPHOLSTERY, Placement(field_centre), cuts=(round(field[0] / RUG_CELL), round(field[1] / RUG_CELL), 0))
    return builder


def _groups(tiles: set[tuple[int, int]]) -> list[list[tuple[int, int]]]:
    """The tiles split into groups that touch along an edge, each in a fixed order."""
    left, groups = set(tiles), []
    for start in sorted(tiles):
        if start not in left:
            continue
        group, frontier = [], [start]
        left.discard(start)
        while frontier:
            col, row = frontier.pop()
            group.append((col, row))
            for dc, dr in SIDES.values():
                neighbour = (col + dc, row + dr)
                if neighbour in left:
                    left.discard(neighbour)
                    frontier.append(neighbour)
        groups.append(sorted(group))
    return groups
