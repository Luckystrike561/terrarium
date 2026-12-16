"""The extra room the Godot scene opens beside the office once its roster
outgrows the desks it has: a workroom of desk pods laid out as the default
layout lays out its own, two desks face to face with a PC and a task chair
at each of their four places, behind the two back walls of any room, the
entrance door set on one of them as the main room's is. It has no CTO's
office and no break room: it holds desks and nothing an agent waits in.
"""

from .layout import OfficeLayout, PlacedFurniture
from .manifest import OfficeManifest
from .showcase import grid_layout

EXTRA_ROOM_SIZE = (13, 13)
"""Its two back walls and twelve tiles of floor each way: two rows of three pods."""
POD_COLS = (2, 6, 10)
POD_ROWS = (2, 8)
"""Where each pod's top left chair stands. A pod is two tiles wide and four
deep, sat down on from the row above it and the row below it."""
POD = (
    ("CUSHIONED_CHAIR_FRONT", 0, 0),
    ("CUSHIONED_CHAIR_FRONT", 1, 0),
    ("DESK_BACK", 0, 1),
    ("PC_BACK_OFF", 0, 1),
    ("PC_BACK_OFF", 1, 1),
    ("DESK_FRONT", 0, 2),
    ("PC_FRONT_OFF", 0, 2),
    ("PC_FRONT_OFF", 1, 2),
    ("CUSHIONED_CHAIR_BACK", 0, 3),
    ("CUSHIONED_CHAIR_BACK", 1, 3),
)
DECOR = (("LARGE_PLANT", 1, 1), ("LARGE_PLANT", 12, 1), ("CLOCK_FRONT", 8, 0))
UID_PREFIX = "extra-"


def extra_room_layout(manifest: OfficeManifest) -> OfficeLayout:
    cols, rows = EXTRA_ROOM_SIZE
    frames = [(frame, pod_col + dc, pod_row + dr) for pod_row in POD_ROWS for pod_col in POD_COLS for frame, dc, dr in POD]
    furniture = [PlacedFurniture(f"{UID_PREFIX}{index}", frame, col, row) for index, (frame, col, row) in enumerate([*frames, *DECOR])]
    return grid_layout(manifest, cols, rows, furniture, with_walls=True)
