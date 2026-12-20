"""Where the office's characters walk and where they come in: the floor
nothing stands on, the room's door, the tile each seat is sat down on
from, the CTO's office and the break room, and the spots agents stand on.

A step goes to any of the eight neighbouring tiles, a diagonal one only
when both tiles beside it are walkable, so no step cuts a corner of
furniture: the Godot scene's A* takes the same steps.

The door is a closed oak door on the room's solid wall, on a wall tile no
wall item hangs on, framed by wall on both sides and opening onto free
floor outside the CTO's office, or onto any free floor in a room that is
the CTO's office whole: of those, the one from which the walks to every
agent seat are shortest in total. Agents come in and leave there.

A room is every floor tile reachable from one of its tiles without
stepping through a doorway, furniture ignored, as the current client bounds
the CTO's office. The CTO's office is the room of the first executive
chair, whose seat is the CTO's. The break room is the room of the first
coffee machine, the one the quota jars stand on.

A seat is sat down on from its approach tile: the walkable neighbour
behind it, else beside it, else in front of it, else diagonally behind it,
inside the CTO's office for a seat in it and outside it for any other.

Agents stand on the standing spots: free floor no seat is approached from,
outside every doorway, nearest the door first, so the agent that waits
longest stands where a freed seat is reached first. The Godot scene tells
the spots of the CTO's office and of the break room from the others.
"""

import heapq
import math
from dataclasses import dataclass

from .furniture import SURFACE_PLACEMENT, WALL_PLACEMENT
from .layout import OfficeLayout
from .placements import FACING_STEPS, OfficePlan, Seat

Tile = tuple[int, int]

ORTHOGONAL_STEPS: tuple[Tile, ...] = ((1, 0), (-1, 0), (0, 1), (0, -1))
DIAGONAL_STEPS: tuple[Tile, ...] = ((1, 1), (1, -1), (-1, 1), (-1, -1))
CTO_CHAIR_ITEM = "EXEC_CHAIR"
"""The current client's CTO: the first executive chair's seat, its room the CTO's office."""
BREAK_ROOM_ITEM = "COFFEE_MACHINE"
"""The break room's: its room is where agents with nothing to do wait."""
MAX_DOOR_WIDTH = 2
"""The widest gap in a wall line that is still a doorway, as the current client reads one."""


class WalkwaysError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class Door:
    wall: Tile
    """The solid wall tile the door stands on."""
    entry: Tile
    """The floor tile in front of it, where an agent's walk in starts and its walk out ends."""
    inward: Tile
    """The grid step from the wall into the room."""


@dataclass(frozen=True, slots=True)
class Walkways:
    walkable: frozenset[Tile]
    """Floor tiles nothing stands on that the door reaches."""
    door: Door
    approaches: dict[str, Tile]
    """Seat id → the tile it is sat down on from, for every seat the door reaches."""
    reserved_seats: frozenset[str]
    """The seats of the CTO's office, never given to an agent at work."""
    cto_seat: str | None
    """The CTO's own seat, None when the layout has no executive chair."""
    cto_office: frozenset[Tile]
    break_room: frozenset[Tile]
    standing: tuple[Tile, ...]
    """Where agents stand, nearest the door first."""


def plan_walkways(layout: OfficeLayout, plan: OfficePlan) -> Walkways:
    free = _free_floor(layout, plan)
    reachable = _largest_region(free)
    cto_seat = _first_seat_of(plan, CTO_CHAIR_ITEM)
    cto_office = _room_around(layout, (cto_seat.col, cto_seat.row)) if cto_seat is not None else set()
    break_room = _room_of_first(layout, plan, BREAK_ROOM_ITEM)
    reserved_seats = frozenset(seat.id for seat in plan.seats if (seat.col, seat.row) in cto_office)
    approaches = {
        seat.id: tile for seat in plan.seats if (tile := _approach(seat.col, seat.row, seat.facing, reachable, cto_office, seat.id in reserved_seats)) is not None
    }
    agent_approaches = [tile for seat_id, tile in approaches.items() if seat_id not in reserved_seats]
    door = _door(layout, plan, reachable, cto_office, agent_approaches)
    from_door = path_lengths(reachable, door.entry)
    taken = set(approaches.values()) | {door.entry}
    spots = [tile for tile in reachable if tile not in taken and not _is_doorway(layout, *tile)]
    spots.sort(key=lambda tile: (from_door[tile], tile[1], tile[0]))
    return Walkways(
        walkable=frozenset(reachable),
        door=door,
        approaches=approaches,
        reserved_seats=reserved_seats,
        cto_seat=cto_seat.id if cto_seat is not None else None,
        cto_office=frozenset(cto_office),
        break_room=frozenset(break_room),
        standing=tuple(spots),
    )


def path_lengths(walkable: set[Tile] | frozenset[Tile], start: Tile) -> dict[Tile, float]:
    """The length of the shortest walk from `start` to every tile it reaches, a diagonal step √2 long."""
    lengths = {start: 0.0}
    queue = [(0.0, start)]
    while queue:
        length, tile = heapq.heappop(queue)
        if length > lengths[tile]:
            continue
        for step, next_tile in neighbours(walkable, tile):
            next_length = length + math.hypot(*step)
            if next_length < lengths.get(next_tile, math.inf):
                lengths[next_tile] = next_length
                heapq.heappush(queue, (next_length, next_tile))
    return lengths


def neighbours(walkable: set[Tile] | frozenset[Tile], tile: Tile) -> list[tuple[Tile, Tile]]:
    """Each step from `tile` and the walkable tile it reaches, a diagonal one only past two walkable tiles."""
    col, row = tile
    found = [(step, (col + step[0], row + step[1])) for step in ORTHOGONAL_STEPS if (col + step[0], row + step[1]) in walkable]
    for dc, dr in DIAGONAL_STEPS:
        if (col + dc, row + dr) in walkable and (col + dc, row) in walkable and (col, row + dr) in walkable:
            found.append(((dc, dr), (col + dc, row + dr)))
    return found


def _free_floor(layout: OfficeLayout, plan: OfficePlan) -> set[Tile]:
    """Floor tiles no item stands on: wall items hang above the floor and surface items stand on a desk's tiles."""
    covered = {tile for placed in plan.items if placed.item.placement not in (WALL_PLACEMENT, SURFACE_PLACEMENT) for tile in placed.tiles}
    return {(col, row) for row in range(layout.rows) for col in range(layout.cols) if layout.is_floor(col, row) and (col, row) not in covered}


def _largest_region(free: set[Tile]) -> set[Tile]:
    """The largest set of free tiles that steps connect: the walkable office."""
    left, largest = set(free), set()
    for start in sorted(free, key=lambda tile: (tile[1], tile[0])):
        if start not in left:
            continue
        region = set(path_lengths(free, start))
        left -= region
        if len(region) > len(largest):
            largest = region
    return largest


def _approach(col: int, row: int, facing: str, reachable: set[Tile], cto_office: set[Tile], is_in_cto_office: bool) -> Tile | None:
    ahead = FACING_STEPS[facing]
    side = (ahead[1], ahead[0])
    behind = (-ahead[0], -ahead[1])
    for dc, dr in (behind, side, (-side[0], -side[1]), ahead, (behind[0] + side[0], behind[1] + side[1]), (behind[0] - side[0], behind[1] - side[1])):
        tile = (col + dc, row + dr)
        if tile in reachable and (tile in cto_office) == is_in_cto_office:
            return tile
    return None


def _first_seat_of(plan: OfficePlan, item_id: str) -> Seat | None:
    items = {placed.uid: placed.item.id for placed in plan.items}
    return next((seat for seat in plan.seats if items[seat.id.split(":")[0]] == item_id), None)


def _room_of_first(layout: OfficeLayout, plan: OfficePlan, item_id: str) -> set[Tile]:
    """The room of the first placement of `item_id`, empty when the layout places none."""
    placed = next((placed for placed in plan.items if placed.item.id == item_id), None)
    return _room_around(layout, (placed.col, placed.row)) if placed is not None else set()


def _room_around(layout: OfficeLayout, start: Tile) -> set[Tile]:
    """Every floor tile reachable from `start` without stepping through a
    doorway, furniture ignored, as the current client bounds the CTO's office."""
    room, queue = {start}, [start]
    while queue:
        col, row = queue.pop(0)
        for dc, dr in ORTHOGONAL_STEPS:
            tile = (col + dc, row + dr)
            if tile not in room and layout.is_floor(*tile) and not _is_doorway(layout, *tile):
                room.add(tile)
                queue.append(tile)
    return room


def _is_doorway(layout: OfficeLayout, col: int, row: int) -> bool:
    """A floor tile in a gap of at most MAX_DOOR_WIDTH tiles in a wall line, along cols or rows."""
    for dc, dr in ((1, 0), (0, 1)):
        before = 0
        while before <= MAX_DOOR_WIDTH and not layout.is_wall(col - dc * (before + 1), row - dr * (before + 1)):
            before += 1
        after = 0
        while after <= MAX_DOOR_WIDTH and not layout.is_wall(col + dc * (after + 1), row + dr * (after + 1)):
            after += 1
        if before + after + 1 <= MAX_DOOR_WIDTH:
            return True
    return False


def _door(layout: OfficeLayout, plan: OfficePlan, reachable: set[Tile], cto_office: set[Tile], approaches: list[Tile]) -> Door:
    hung = {tile for placed in plan.items if placed.item.placement == WALL_PLACEMENT for tile in placed.tiles}
    has_outside = not reachable <= cto_office
    best: tuple[float, int, int, Door] | None = None
    for row in range(layout.rows):
        for col in range(layout.cols):
            door = _door_at(layout, col, row)
            if door is None or (col, row) in hung or door.entry not in reachable or (door.entry in cto_office and has_outside):
                continue
            lengths = path_lengths(reachable, door.entry)
            total = sum(lengths.get(tile, math.inf) for tile in approaches)
            if best is None or total < best[0]:
                best = (total, row, col, door)
    if best is None or math.isinf(best[0]):
        raise WalkwaysError("no wall tile of the room's solid walls can take a door that reaches every agent seat")
    return best[3]


def _door_at(layout: OfficeLayout, col: int, row: int) -> Door | None:
    """A door on the solid wall tile (col, row), framed on both sides by solid wall with floor before it, so never against a corner, or None."""
    for inward in ((0, 1), (1, 0)):
        behind = (col - inward[0], row - inward[1])
        along = (inward[1], inward[0])
        if not (layout.is_solid_wall(col, row) and layout.is_open(*behind)):
            continue
        sides = [(col + along[0], row + along[1]), (col - along[0], row - along[1])]
        if all(layout.is_solid_wall(*side) and layout.is_open(side[0] - inward[0], side[1] - inward[1]) and layout.is_floor(side[0] + inward[0], side[1] + inward[1]) for side in sides):
            return Door((col, row), (col + inward[0], row + inward[1]), inward)
    return None
