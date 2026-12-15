"""Who sits where in the office and how: one sitter on every seat of the
plan, its root on the floor (or the rug) under the seat point, pulled
toward the desk a drawn-up chair faces (`ergonomics.SEAT_PULL`).

A drawn-up chair facing a desk-height top that stands on the same floor is
a workstation (`desk`): its sitter types on the PC on the tile it faces
when that PC faces it, else on a LAPTOP placed for it. Every other seat (a
sofa, a stool, a chair facing nothing of desk height) is a lounge seat
(`lounge`): nothing to type on, so its sitter rests and never types."""

import math
from dataclasses import dataclass

from mathutils import Matrix, Vector

from .archetypes import ARCHETYPES, seat_pull_m
from .archetypes.electronics import build_monitor
from .ergonomics import DESK_TOP
from .placements import DESK_CATEGORY, FACING_STEPS, ORIENTATION_FACINGS, OfficePlan, PlacedItem, Seat
from .props import DESK_LAPTOP
from .units import height_m

HEIGHT_TOLERANCE = 1e-6
OPPOSITE = {"up": "down", "down": "up", "left": "right", "right": "left"}
DESK_POSE = "desk"
LOUNGE_POSE = "lounge"


@dataclass(frozen=True, slots=True)
class Sitter:
    seat: Seat
    pose: str
    root: Vector
    """On the floor under the seat point, pulled toward the desk a drawn-up chair faces."""
    keyboard_uid: str | None
    """The PC typed on, None when the sitter types on its laptop or has nothing to type on."""
    prop: str | None
    """The laptop placed at the root for this sitter, None when a PC serves or nothing does."""

    @property
    def is_workstation(self) -> bool:
        return self.pose == DESK_POSE

    @property
    def matrix(self) -> Matrix:
        """The seat's frame: origin on the floor at the root, the sitter facing -Y turned to the seat's facing."""
        return Matrix.Translation(self.root) @ Matrix.Rotation(math.radians(self.seat.yaw_deg), 4, "Z")


def plan_sitters(plan: OfficePlan) -> list[Sitter]:
    by_uid = {placed.uid: placed for placed in plan.items}
    return [_sitter(seat, by_uid[seat.id.split(":")[0]], plan.items) for seat in plan.seats]


def _sitter(seat: Seat, seated_on: PlacedItem, items: list[PlacedItem]) -> Sitter:
    step = FACING_STEPS[seat.facing]
    pull = seat_pull_m(seated_on.item.id)
    root = Vector((seat.location.x, seat.location.y, seat.floor_z)) + Vector((step[0], -step[1], 0.0)) * pull
    faced = (seat.col + step[0], seat.row + step[1])
    if pull > 0 and _desk_at(faced, seat.floor_z, items):
        monitor = _monitor_facing(faced, seat.facing, items)
        if monitor is not None:
            return Sitter(seat, DESK_POSE, root, monitor.uid, None)
        return Sitter(seat, DESK_POSE, root, None, DESK_LAPTOP)
    return Sitter(seat, LOUNGE_POSE, root, None, None)


def _desk_at(tile: tuple[int, int], floor_z: float, items: list[PlacedItem]) -> bool:
    """A desk-category top at desk height on `tile`, standing on the same floor as the seat."""
    return any(
        placed.item.category == DESK_CATEGORY
        and tile in placed.tiles
        and abs(height_m(placed.item.height_z_px) - DESK_TOP) < HEIGHT_TOLERANCE
        and abs(placed.location.z - floor_z) < HEIGHT_TOLERANCE
        for placed in items
    )


def _monitor_facing(tile: tuple[int, int], seat_facing: str, items: list[PlacedItem]) -> PlacedItem | None:
    """The monitor and keyboard standing on `tile` turned toward a seat facing `seat_facing`."""
    for placed in items:
        if ARCHETYPES[placed.item.id] is not build_monitor or (placed.col, placed.row) != tile:
            continue
        if ORIENTATION_FACINGS[placed.variant.orientation or "front"] == OPPOSITE[seat_facing]:
            return placed
    return None
