"""The rooms the modular office is built from, each one module of the same
footprint behind the two back walls of any room, its entrance door set on
one of them as `walkways.py` picks it:

- **The CTO's office**, the hub's centre: the executive desk, the CTO's
  chair and PC, two guest chairs facing the desk, a sofa and a coffee table,
  the CTO sign and the shelves on the back wall. Every seat in it is
  reserved, the CTO's own and those given to an agent with a permission
  request.
- **The break room**, the hub's other module, shared by every machine: the
  kitchen and its coffee machine (where the quota jars stand), stools at a
  counter and two sofas round a coffee table, nothing to type on, and the
  open floor idle agents stand on.
- **A machine room**, one machine's workplace: five workstations (a pod of
  two desks face to face and a desk on its own, a PC and a task chair at
  each place) and a small kitchen corner with a counter, a fridge and a
  table with stools.

Every module is MODULE_SIZE, so the Godot scene lays them out on one grid.
"""

from .layout import OfficeLayout, PlacedFurniture
from .manifest import OfficeManifest
from .showcase import grid_layout

MODULE_SIZE = (10, 8)
"""Its two back walls and nine by seven tiles of floor."""

CTO_OFFICE = (
    ("EXEC_DESK_BACK", 3, 3),
    ("EXEC_CHAIR_FRONT", 4, 2),
    ("PC_BACK_OFF", 4, 3),
    ("COFFEE", 5, 3),
    ("WOODEN_CHAIR_BACK", 3, 5),
    ("WOODEN_CHAIR_BACK", 5, 5),
    ("CTO_SIGN_FRONT", 2, 0),
    ("WALL_SHELF_FRONT", 4, 0),
    ("SMALL_PAINTING_FRONT", 6, 0),
    ("SMALL_PAINTING_2_FRONT", 7, 0),
    ("FLOOR_LAMP", 2, 1),
    ("LARGE_PLANT", 8, 1),
    ("COFFEE_TABLE_RIGHT", 7, 4),
    ("SOFA_LEFT", 8, 4),
    ("PLANT", 8, 7),
)

BREAK_ROOM = (
    ("KITCHEN_COUNTER_RIGHT", 1, 1),
    ("COFFEE_MACHINE_ON_1", 1, 1),
    ("COFFEE", 1, 2),
    ("FRIDGE_RIGHT", 1, 3),
    ("WATER_COOLER", 1, 4),
    ("WALL_SHELF_RIGHT", 0, 2),
    ("HANGING_PLANT_RIGHT", 0, 5),
    ("KITCHEN_COUNTER_FRONT", 4, 1),
    ("STOOL", 4, 2),
    ("STOOL", 5, 2),
    ("CLOCK_FRONT", 7, 0),
    ("LARGE_PLANT", 9, 1),
    ("SOFA_FRONT", 6, 3),
    ("COFFEE_TABLE_FRONT", 6, 4),
    ("SOFA_BACK", 6, 6),
    ("FLOOR_LAMP", 8, 3),
    ("PLANT", 9, 7),
    ("PLANT_2", 3, 7),
)

MACHINE_ROOM = (
    ("CUSHIONED_CHAIR_FRONT", 2, 2),
    ("CUSHIONED_CHAIR_FRONT", 3, 2),
    ("DESK_BACK", 2, 3),
    ("PC_BACK_OFF", 2, 3),
    ("PC_BACK_OFF", 3, 3),
    ("DESK_FRONT", 2, 4),
    ("PC_FRONT_OFF", 2, 4),
    ("PC_FRONT_OFF", 3, 4),
    ("CUSHIONED_CHAIR_BACK", 2, 5),
    ("CUSHIONED_CHAIR_BACK", 3, 5),
    ("CUSHIONED_CHAIR_FRONT", 5, 2),
    ("DESK_BACK", 5, 3),
    ("PC_BACK_OFF", 5, 3),
    ("COFFEE", 6, 3),
    ("KITCHEN_COUNTER_FRONT", 7, 1),
    ("FRIDGE_FRONT", 9, 1),
    ("SMALL_TABLE", 8, 5),
    ("STOOL", 7, 5),
    ("STOOL", 9, 5),
    ("LARGE_PLANT", 1, 1),
    ("PLANT", 1, 7),
    ("CLOCK_FRONT", 4, 0),
    ("WHITEBOARD_RIGHT", 0, 3),
)


def cto_office_layout(manifest: OfficeManifest) -> OfficeLayout:
    return _module_layout(manifest, "cto-", CTO_OFFICE)


def break_room_layout(manifest: OfficeManifest) -> OfficeLayout:
    return _module_layout(manifest, "break-", BREAK_ROOM)


def machine_room_layout(manifest: OfficeManifest) -> OfficeLayout:
    return _module_layout(manifest, "desk-", MACHINE_ROOM)


def _module_layout(manifest: OfficeManifest, uid_prefix: str, placed: tuple[tuple[str, int, int], ...]) -> OfficeLayout:
    cols, rows = MODULE_SIZE
    furniture = [PlacedFurniture(f"{uid_prefix}{index}", frame, col, row) for index, (frame, col, row) in enumerate(placed)]
    return grid_layout(manifest, cols, rows, furniture, with_walls=True)
