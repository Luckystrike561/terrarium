"""Empties in the room's glTF that tell the Godot scene where the layout
puts things, each saying what in its glTF extras, which Godot reads as the
node's `extras` metadata:

- `Place-<uid>`: a furniture item, at the point its model's origin goes and
  turned to its orientation (uid, frame, item, orientation, state, col, row),
- `Seat-<id>`: a seat, at the seat point and turned to the sitter's facing
  (seat, col, row, facing),
- `WalkStart`: the centre of the tile a worker's octagon walk starts from
  (col, row, leg_tiles, legs: the grid step of each leg in turn, the route
  the free floor was checked along).
"""

import math

import bpy
from mathutils import Matrix, Vector

from .placements import WALK_DIRECTIONS, OfficePlan, PlacedItem
from .units import grid_to_world

PLACE_PREFIX = "Place-"
SEAT_PREFIX = "Seat-"
WALK_START = "WalkStart"


def add_plan_markers(plan: OfficePlan) -> list[bpy.types.Object]:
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
    for seat in plan.seats:
        markers.append(_marker(SEAT_PREFIX + seat.id, seat.location, seat.yaw_deg, {"seat": seat.id, "col": seat.col, "row": seat.row, "facing": seat.facing}))
    if plan.walk_start is not None:
        start = plan.walk_start
        extras = {"col": start.col, "row": start.row, "leg_tiles": start.leg_tiles, "legs": [list(step) for step in WALK_DIRECTIONS]}
        markers.append(_marker(WALK_START, grid_to_world(start.col + 0.5, start.row + 0.5), 0.0, extras))
    return markers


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
