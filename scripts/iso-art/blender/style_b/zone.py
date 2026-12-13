"""The one zone direction B is tried on: a cutaway corner of open-plan office
laid out on the office's own grid, from the office manifest's items, with
its seats found by the office's seat rule (`office3d.placements`).

Three desks make an L, two along the back wall and a return at the
floor's right-hand edge, a monitor on each and a task chair at each; two of
the chairs are taken, one at the back wall and one at the return, facing
the camera. A full-height glass partition
runs from the back wall to the floor's front edge with a door opening,
closing off a side room whose back corner holds a plant. A teal-bordered rug
lies on the open floor before the desks. A worker walks the aisle in front of the
desks, through the door and back.

The default layout has no L of desks, so the zone is laid out here rather
than cut from it; everything else (the items, their footprints and heights,
the seats and which way they face) is the office's data.
"""

import math
from dataclasses import dataclass

import bpy
from mathutils import Matrix, Vector

from office3d.layout import CarpetTile, OfficeLayout, PlacedFurniture, TileColor
from office3d.manifest import OfficeManifest
from office3d.materials import Palette
from office3d.meshes import MeshBuilder
from office3d.placements import FACING_STEPS, OfficePlan, PlacedItem, Seat, plan_office
from office3d.units import height_m

from .desk_set import build_desk, build_monitor_and_keyboard, build_potted_plant, build_task_chair
from .ergonomics import SEAT_PULL
from .shell import GlassRun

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
GLASS_RUNS = (GlassRun("rows", PARTITION_COL + 0.5, 1.0, float(ROWS), ((float(DOOR_ROW), float(DOOR_ROW + 1)),)),)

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


def build_item(placed: PlacedItem, colors: Palette) -> bpy.types.Object:
    """The style B model of a placed item, where the layout puts it."""
    builder = MeshBuilder()
    item = placed.item.id
    if item == "DESK":
        build_desk(builder, placed.item.footprint_cols)
    elif item == "PC":
        build_monitor_and_keyboard(builder, screen_on=placed.variant.state == "on")
    elif item == "CUSHIONED_CHAIR":
        build_task_chair(builder)
    elif item == "PLANT":
        build_potted_plant(builder, height_m(placed.item.height_z_px))
    else:
        raise ZoneError(f"style B has no model for {item} yet")
    obj = builder.to_object(f"Place-{placed.uid}", colors)
    obj.matrix_world = Matrix.Translation(placed.location) @ Matrix.Rotation(math.radians(placed.yaw_deg), 4, "Z")
    obj["item"] = item
    return obj


@dataclass(frozen=True, slots=True)
class SeatPoint:
    seat: Seat
    location: Vector
    occupied: bool


def seat_points(plan: OfficePlan) -> list[SeatPoint]:
    """Each seat moved SEAT_PULL toward the desk it faces and down to the
    floor: where a sitter's root goes, its seated pose being solved from the floor up."""
    points = []
    for seat in plan.seats:
        step = FACING_STEPS[seat.facing]
        pull = Vector((step[0], -step[1], 0.0)) * SEAT_PULL
        on_floor = Vector((seat.location.x, seat.location.y, 0.0))
        points.append(SeatPoint(seat, on_floor + pull, (seat.col, seat.row) in OCCUPIED_SEATS))
    return points


def add_markers(points: list[SeatPoint]) -> list[bpy.types.Object]:
    markers = []
    for point in points:
        marker = bpy.data.objects.new(SEAT_PREFIX + point.seat.id, None)
        marker.location = point.location
        marker.rotation_euler = (0.0, 0.0, math.radians(point.seat.yaw_deg))
        marker["seat"], marker["facing"], marker["occupied"] = point.seat.id, point.seat.facing, point.occupied
        bpy.context.scene.collection.objects.link(marker)
        markers.append(marker)
    route = bpy.data.objects.new(WALK_ROUTE_NAME, None)
    route["points"] = [list(point) for point in WALK_ROUTE]
    bpy.context.scene.collection.objects.link(route)
    return [*markers, route]
