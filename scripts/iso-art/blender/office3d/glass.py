"""The glass partitions: every wall tile that is not a solid wall (one with
a wall on its -row or -col side) is a pane between a base rail, a top rail
and a post at every end of its run on a tile edge. A partition runs along
cols when a wall neighbours it left or right, along rows when one does
above or below. At a junction of both every run goes from one post at the
tile's centre to the neighbour it reaches, so no part overlaps another."""

import bpy

from .grid_parts import grid_box
from .layout import OfficeLayout
from .manifest import OfficeManifest
from .materials import Palette
from .meshes import MeshBuilder
from .placements import GLASS_FRAME_THICKNESS
from .units import height_m

FRAME_COLOR = "#2b2d33"
PANE_COLOR = "#bfe3f04d"
PANE_THICKNESS = 0.015
POST_WIDTH = 0.05
JUNCTION_POST = 0.08
BASE_RAIL = 0.08
TOP_RAIL = 0.05
SIDES = {"west": (-1, 0), "east": (1, 0), "north": (0, -1), "south": (0, 1)}


def build_glass(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette, *, frames: bool) -> bpy.types.Object:
    """The partitions' frames, or their panes: two objects, so the panes, the
    one translucent part, stay out of the bakes."""
    builder = MeshBuilder()
    height = height_m(manifest.wall_glass_height_px)
    for row in range(layout.rows):
        for col in range(layout.cols):
            if not layout.is_glass(col, row):
                continue
            runs = _runs(layout, col, row)
            for start, end, along_cols in runs:
                _add_run(builder, (col, row), (start, end), along_cols, height, frames)
            if frames and len(runs) > 1:
                half = JUNCTION_POST / 2
                grid_box(builder, (col + 0.5 - half, row + 0.5 - half, 0), (col + 0.5 + half, row + 0.5 + half, height), FRAME_COLOR)
    return builder.to_object("glass_frames" if frames else "glass_panes", palette)


def _runs(layout: OfficeLayout, col: int, row: int) -> list[tuple[float, float, bool]]:
    """Each run of partition on the tile: its start and end along the run,
    from -0.5 to 0.5 about the tile's centre, and whether it runs along cols."""
    walls = {name for name, (dc, dr) in SIDES.items() if layout.is_wall(col + dc, row + dr)}
    along_cols = bool(walls & {"west", "east"}) or not walls & {"north", "south"}
    along_rows = bool(walls & {"north", "south"})
    if not (along_cols and along_rows):
        return [(-0.5, 0.5, along_cols)]
    post = JUNCTION_POST / 2
    reaches = {"west": (-0.5, -post, True), "east": (post, 0.5, True), "north": (-0.5, -post, False), "south": (post, 0.5, False)}
    return [reaches[name] for name in ("west", "east", "north", "south") if name in walls]


def _add_run(builder: MeshBuilder, tile: tuple[int, int], extent: tuple[float, float], along_cols: bool, height: float, frames: bool) -> None:
    """Rails along the run, a post at every end on a tile edge, the pane between."""
    col, row = tile
    start, end = extent

    def run_box(along: tuple[float, float], across_half: float, z: tuple[float, float], color: str) -> None:
        if along_cols:
            grid_box(builder, (col + 0.5 + along[0], row + 0.5 - across_half, z[0]), (col + 0.5 + along[1], row + 0.5 + across_half, z[1]), color)
        else:
            grid_box(builder, (col + 0.5 - across_half, row + 0.5 + along[0], z[0]), (col + 0.5 + across_half, row + 0.5 + along[1], z[1]), color)

    pane_start = start + POST_WIDTH if start == -0.5 else start
    pane_end = end - POST_WIDTH if end == 0.5 else end
    pane_z = (BASE_RAIL, height - TOP_RAIL)
    if not frames:
        run_box((pane_start, pane_end), PANE_THICKNESS / 2, pane_z, PANE_COLOR)
        return
    half = GLASS_FRAME_THICKNESS / 2
    run_box((start, end), half, (0.0, BASE_RAIL), FRAME_COLOR)
    run_box((start, end), half, (height - TOP_RAIL, height), FRAME_COLOR)
    if start == -0.5:
        run_box((start, pane_start), half, pane_z, FRAME_COLOR)
    if end == 0.5:
        run_box((pane_end, end), half, pane_z, FRAME_COLOR)
