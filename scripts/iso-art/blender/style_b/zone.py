"""The one zone direction B was tried on: a cutaway corner of open-plan
office laid out on the office's own grid, from the office manifest's items,
built by the office's own archetypes and shell, its seats found by the
office's seat rule and its sitters placed as the office places them.

Three desks make an L, two along the back wall and a return at the
floor's right-hand edge, a monitor on each and a task chair at each; two of
the chairs are taken, one at the back wall and one at the return, facing
the camera. A full-height glass partition runs from the back wall to the
floor's front edge with an open door, closing off a side room whose back
corner holds a plant. A teal-bordered rug lies on the open floor before the
desks. A worker walks the aisle in front of the desks, through the door
and back.

The default layout has no L of desks, so the zone is laid out here rather
than cut from it; everything else (the items, their footprints and heights,
the seats and which way they face) is the office's data.
"""

import math
from dataclasses import dataclass

import bpy
from mathutils import Matrix, Vector

from office3d.archetypes import ARCHETYPES, ItemParts
from office3d.furniture import item_spec
from office3d.layout import CarpetTile, OfficeLayout, PlacedFurniture, TileColor
from office3d.manifest import OfficeManifest
from office3d.materials import Palette
from office3d.placements import OfficePlan, PlacedItem, plan_office
from office3d.sitters import Sitter, plan_sitters

COLS, ROWS = 9, 7
FLOOR_TILE = 5
NEUTRAL = TileColor(0, 0, 0, 0)
PARTITION_COL = 3
DOOR_ROW = 4
FURNITURE = (
    ("DESK_FRONT", 4, 1),
    ("DESK_FRONT", 6, 1),
    ("DESK_LEFT", 8, 1),
    ("PC_FRONT_ON_1", 5, 1),
    ("PC_FRONT_OFF", 6, 1),
    ("PC_LEFT_ON_1", 8, 2),
    ("CUSHIONED_CHAIR_BACK", 5, 2),
    ("CUSHIONED_CHAIR_BACK", 6, 2),
    ("CUSHIONED_CHAIR_RIGHT", 7, 2),
    ("PLANT", 1, 1),
)
OCCUPIED_SEATS = ((5, 2), (7, 2))
"""One worker with their back to the camera, one turned toward it at the L's return."""
RUG_TILES = {(col, row) for col in range(5, 7) for row in range(5, 7)}
"""Carpet tiles in the open floor before the desks, clear of the walker's
route and of every wall: drawn as the zone's one rug, teal-bordered."""
WALK_ROUTE = ((7.5, 4.5), (1.6, 4.5))
"""The walker goes back and forth between these floor points, through the door."""

SEAT_PREFIX = "Seat-"
WALK_ROUTE_NAME = "WalkRoute"


class ZoneError(ValueError):
    pass


def zone_layout(manifest: OfficeManifest) -> OfficeLayout:
    tiles = []
    for row in range(ROWS):
        for col in range(COLS):
            is_wall = row == 0 or col == 0 or (col == PARTITION_COL and row != DOOR_ROW)
            tiles.append(manifest.wall_tile if is_wall else FLOOR_TILE)
    furniture = [PlacedFurniture(f"zone-{index}", frame, col, row) for index, (frame, col, row) in enumerate(FURNITURE)]
    rug = CarpetTile(0, NEUTRAL, NEUTRAL)
    carpets = [rug if (col, row) in RUG_TILES else None for row in range(ROWS) for col in range(COLS)]
    return OfficeLayout(COLS, ROWS, tiles, [NEUTRAL] * len(tiles), carpets, furniture, manifest.void_tile, manifest.wall_tile)


def zone_plan(manifest: OfficeManifest) -> OfficePlan:
    plan = plan_office(manifest, zone_layout(manifest))
    taken = {(seat.col, seat.row) for seat in plan.seats}
    missing = [tile for tile in OCCUPIED_SEATS if tile not in taken]
    if missing:
        raise ZoneError(f"the zone seats people where it has no seat: {missing}")
    return plan


def build_item(placed: PlacedItem, manifest: OfficeManifest, colors: Palette) -> list[bpy.types.Object]:
    """The office's model of a placed item, in its placed state, where the layout puts it."""
    parts = ItemParts()
    ARCHETYPES[placed.item.id](item_spec(manifest, placed.item), parts)
    builders = [parts.body] + ([parts.states[placed.variant.state]] if placed.variant.state in parts.states else [])
    matrix = Matrix.Translation(placed.location) @ Matrix.Rotation(math.radians(placed.yaw_deg), 4, "Z")
    objects = []
    for index, builder in enumerate(builder for builder in builders if not builder.is_empty):
        obj = builder.to_object(f"Place-{placed.uid}" + (f"-{index}" if index else ""), colors)
        obj.matrix_world = matrix
        obj["item"] = placed.item.id
        objects.append(obj)
    return objects


@dataclass(frozen=True, slots=True)
class SeatPoint:
    sitter: Sitter
    occupied: bool

    @property
    def location(self) -> Vector:
        return self.sitter.root


def seat_points(plan: OfficePlan) -> list[SeatPoint]:
    """Every seat's sitter, as the office places it, and whether the zone fills it."""
    return [SeatPoint(sitter, (sitter.seat.col, sitter.seat.row) in OCCUPIED_SEATS) for sitter in plan_sitters(plan)]


def add_markers(points: list[SeatPoint]) -> list[bpy.types.Object]:
    markers = []
    for point in points:
        seat = point.sitter.seat
        marker = bpy.data.objects.new(SEAT_PREFIX + seat.id, None)
        marker.location = point.location
        marker.rotation_euler = (0.0, 0.0, math.radians(seat.yaw_deg))
        marker["seat"], marker["facing"], marker["occupied"] = seat.id, seat.facing, point.occupied
        bpy.context.scene.collection.objects.link(marker)
        markers.append(marker)
    route = bpy.data.objects.new(WALK_ROUTE_NAME, None)
    route["points"] = [list(point) for point in WALK_ROUTE]
    bpy.context.scene.collection.objects.link(route)
    return [*markers, route]
