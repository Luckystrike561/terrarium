"""Empties in the room's glTF that tell the Godot scene where the layout
puts things, each saying what in its glTF extras, which Godot reads as the
node's `extras` metadata:

- `Place-<uid>`: a furniture item, at the point its model's origin goes and
  turned to its orientation (uid, frame, item, orientation, state, col, row),
- `Seat-<id>`: a seat, at its sitter's root (on the floor under the seat
  point, pulled toward the desk a drawn-up chair faces) and turned to the
  sitter's facing (seat, col, row, facing, pose: `desk` or `lounge`,
  keyboard: the uid of the PC it types on, empty otherwise, area: the
  layout's area label of its tile, reserved: whether it is in the CTO's
  office, and approach: the [col, row] it is sat down on from, absent when
  the doorways reach no tile beside it),
- `Prop-<seat id>`: the laptop a sitter at a desk types on when no PC
  serves it, at the sitter's root and facing (prop, seat),
- `Doorway-<side>`: one per doorway, on the floor at the middle of its
  opening on the wall's room face, turned into the room (doorway: `west` or
  `north`, wall, front and behind: the [col, row] of its wall tile, of the
  floor tile before it and of the one behind it in the module beside,
  closed and open: the names of the meshes it stands as either way),
- `Walkways`: where characters walk (cols, rows, walkable: one string of
  `0` and `1` per row, zones: one string per row, `C` on a tile of the
  CTO's office, `B` on one of the break room, `-` on any other, standing:
  the [col, row] of every standing spot, nearest a doorway first, and
  cto_seat: the CTO's own seat's id, empty when the layout has none).
"""

import math

import bpy
from mathutils import Matrix, Vector

from .layout import OfficeLayout
from .placements import OfficePlan, PlacedItem
from .sitters import Sitter
from .units import grid_to_world
from .walkways import Walkways

PLACE_PREFIX = "Place-"
SEAT_PREFIX = "Seat-"
PROP_PREFIX = "Prop-"
DOORWAY_PREFIX = "Doorway-"
WALKWAYS = "Walkways"
WALKABLE = "1"
BLOCKED = "0"
CTO_OFFICE_ZONE = "C"
BREAK_ROOM_ZONE = "B"
NO_ZONE = "-"


def add_plan_markers(plan: OfficePlan) -> list[bpy.types.Object]:
    """A marker for every placed item."""
    markers = []
    for placed in plan.items:
        extras = {
            "uid": placed.uid,
            "frame": placed.frame,
            "item": placed.item.id,
            "orientation": placed.variant.orientation or "",
            "state": placed.variant.state or "",
            "col": placed.col,
            "row": placed.row,
        }
        markers.append(_marker(PLACE_PREFIX + placed.uid, placed.location, placed.yaw_deg, extras))
    return markers


def add_seat_markers(layout: OfficeLayout, sitters: list[Sitter], walkways: Walkways, doorway_faces: dict[str, Vector], doorway_parts: dict[str, tuple[str, str]]) -> list[bpy.types.Object]:
    """Markers for every seat and laptop, every doorway at its face in
    `doorway_faces` naming its meshes in `doorway_parts` (closed, open), and
    the walkways."""
    markers = []
    for sitter in sitters:
        seat = sitter.seat
        extras: dict[str, object] = {
            "seat": seat.id,
            "col": seat.col,
            "row": seat.row,
            "facing": seat.facing,
            "pose": sitter.pose,
            "keyboard": sitter.keyboard_uid or "",
            "area": layout.area(seat.col, seat.row),
            "reserved": seat.id in walkways.reserved_seats,
        }
        if seat.id in walkways.approaches:
            extras["approach"] = list(walkways.approaches[seat.id])
        markers.append(_marker(SEAT_PREFIX + seat.id, sitter.root, seat.yaw_deg, extras))
        if sitter.prop is not None:
            markers.append(_marker(PROP_PREFIX + seat.id, sitter.root, seat.yaw_deg, {"prop": sitter.prop, "seat": seat.id}))
    for doorway in walkways.doorways:
        yaw = math.degrees(math.atan2(doorway.inward[0], doorway.inward[1]))
        closed, opened = doorway_parts[doorway.side]
        extras = {"doorway": doorway.side, "wall": list(doorway.wall), "front": list(doorway.front), "behind": list(doorway.behind), "closed": closed, "open": opened}
        markers.append(_marker(DOORWAY_PREFIX + doorway.side, doorway_faces[doorway.side], yaw, extras))
    rows = ["".join(WALKABLE if (col, row) in walkways.walkable else BLOCKED for col in range(layout.cols)) for row in range(layout.rows)]
    zones = ["".join(_zone(walkways, (col, row)) for col in range(layout.cols)) for row in range(layout.rows)]
    extras = {
        "cols": layout.cols,
        "rows": layout.rows,
        "walkable": rows,
        "zones": zones,
        "standing": [list(tile) for tile in walkways.standing],
        "cto_seat": walkways.cto_seat or "",
    }
    markers.append(_marker(WALKWAYS, grid_to_world(0, 0), 0.0, extras))
    return markers


def _zone(walkways: Walkways, tile: tuple[int, int]) -> str:
    if tile in walkways.cto_office:
        return CTO_OFFICE_ZONE
    return BREAK_ROOM_ZONE if tile in walkways.break_room else NO_ZONE


def placement_matrix(placed: PlacedItem) -> Matrix:
    return Matrix.Translation(placed.location) @ Matrix.Rotation(math.radians(placed.yaw_deg), 4, "Z")


def _marker(name: str, location: Vector, yaw_deg: float, extras: dict[str, object]) -> bpy.types.Object:
    marker = bpy.data.objects.new(name, None)
    marker.location = location
    marker.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    for key, value in extras.items():
        marker[key] = value
    bpy.context.scene.collection.objects.link(marker)
    return marker
