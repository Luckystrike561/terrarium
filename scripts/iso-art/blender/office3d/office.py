"""The whole office one layout describes: the shell, every furniture item at
its cell and orientation, and the empties that tell the Godot scene where
things go.

- `Furniture`: one object per layout item, named by its uid.
- `Seats`: one empty per seat, `Seat_<id>` (the seat id with `:` as `_`), on
  the seat point (the tile's centre at its seat height), turned the way its
  sitter faces.
- `WalkStart`: the centre of the tile the walking worker's octagon starts on.
- `Sun`: see lighting.
"""

import math
from dataclasses import dataclass

import bpy

from .furniture import build_item
from .layout import OfficeLayout
from .lighting import add_sun_marker
from .manifest import OfficeManifest
from .materials import Palette
from .placement import FACING_YAW_DEG, Seat, base_height, find_walk_start, list_seats, place_furniture
from .room import Room, build_room
from .units import grid_to_world

FURNITURE_GROUP = "Furniture"
SEATS_GROUP = "Seats"
SEAT_PREFIX = "Seat_"
WALK_START_MARKER = "WalkStart"


@dataclass(frozen=True, slots=True)
class Office:
    room: Room
    furniture: list[bpy.types.Object]
    seats: list[Seat]
    walk_start: tuple[int, int]


def assemble_office(manifest: OfficeManifest, layout: OfficeLayout, palette: Palette) -> Office:
    room = build_room(manifest, layout, palette)
    placed = place_furniture(manifest, layout)
    group = add_empty(FURNITURE_GROUP)
    furniture = []
    for item in placed:
        obj = build_item(item.item, item.variant, palette, item.uid)
        obj.location = grid_to_world(*item.centre, base_height(item, placed))
        obj.rotation_euler = (0.0, 0.0, math.radians(item.yaw_deg))
        obj.parent = group
        furniture.append(obj)
    seats = list_seats(placed)
    seat_group = add_empty(SEATS_GROUP)
    for seat in seats:
        marker = add_empty(seat_marker_name(seat.id), grid_to_world(seat.tile[0] + 0.5, seat.tile[1] + 0.5, seat.height), FACING_YAW_DEG[seat.facing])
        marker.parent = seat_group
    walk_start = find_walk_start(layout, placed)
    add_empty(WALK_START_MARKER, grid_to_world(walk_start[0] + 0.5, walk_start[1] + 0.5))
    add_sun_marker()
    return Office(room, furniture, seats, walk_start)


def seat_marker_name(seat_id: str) -> str:
    """Godot refuses `:` in a node name."""
    return SEAT_PREFIX + seat_id.replace(":", "_")


def add_empty(name: str, location: tuple[float, float, float] = (0.0, 0.0, 0.0), yaw_deg: float = 0.0) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.location = location
    empty.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    bpy.context.scene.collection.objects.link(empty)
    return empty
