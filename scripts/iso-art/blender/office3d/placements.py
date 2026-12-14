"""Where a layout puts things in the 3D office: every furniture item at its
cell and orientation, standing on the floor, on the surface under it or on
the wall behind it, every seat at its seat height, faced the way the
current client faces its sitter, and a free octagon of floor for a worker
to walk.

The seats follow the current client's rule: one on every footprint tile of
every item the manifest gives a seat height, named after the item's uid
(uid, then uid:1, uid:2...), facing the item's orientation, else the first
neighbouring desk tile (up, down, left, right), else down.
"""

import math
from dataclasses import dataclass

from mathutils import Vector

from .furniture import SURFACE_PLACEMENT, WALL_PLACEMENT, item_spec
from .layout import OfficeLayout
from .manifest import FRONT, FurnitureItem, FurnitureVariant, OfficeManifest
from .units import grid_to_world, height_m

ORIENTATION_YAW_DEG = {"front": 0.0, "right": 90.0, "back": 180.0, "left": -90.0}
"""Turn about the up axis that faces a model's front (-Y, the office's +row)
the way an orientation names: right faces +col, back -row."""
ORIENTATION_FACINGS = {"front": "down", "back": "up", "right": "right", "left": "left"}
FACING_STEPS = {"down": (0, 1), "up": (0, -1), "right": (1, 0), "left": (-1, 0)}
DESK_FACING_ORDER = ("up", "down", "left", "right")
DEFAULT_FACING = "down"
DESK_CATEGORY = "desks"
GLASS_FRAME_THICKNESS = 0.05
"""A glass partition's thickness: a wall item on one hangs half of it off the tile's centre line."""
CARPET_TOP = 0.014
"""The top of a rug's field: what an item whose whole footprint is carpet stands on, and a seat on a carpet tile."""

WALK_LEG_TILES = (2, 1)
"""The octagon's leg lengths tried, longest first."""
WALK_DIRECTIONS = ((1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1))
"""The octagon's legs: a step along each grid direction in turn, clockwise from +col."""


class PlacementError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class PlacedItem:
    uid: str
    frame: str
    item: FurnitureItem
    variant: FurnitureVariant
    col: int
    row: int
    location: Vector
    yaw_deg: float

    @property
    def footprint(self) -> tuple[int, int]:
        return self.variant.footprint_cols, self.variant.footprint_rows

    @property
    def tiles(self) -> list[tuple[int, int]]:
        cols, rows = self.footprint
        return [(self.col + dc, self.row + dr) for dr in range(rows) for dc in range(cols)]


@dataclass(frozen=True, slots=True)
class Seat:
    id: str
    col: int
    row: int
    facing: str
    location: Vector
    yaw_deg: float
    floor_z: float
    """The floor under the seat: CARPET_TOP on a carpet tile, else 0."""


@dataclass(frozen=True, slots=True)
class WalkStart:
    col: int
    row: int
    leg_tiles: int


@dataclass(frozen=True, slots=True)
class OfficePlan:
    items: list[PlacedItem]
    seats: list[Seat]
    walk_start: WalkStart | None
    """None when no octagon of free floor fits the layout."""


def plan_office(manifest: OfficeManifest, layout: OfficeLayout) -> OfficePlan:
    items = _place_items(manifest, layout)
    seats = _seats(manifest, items)
    return OfficePlan(items=items, seats=seats, walk_start=_walk_start(layout, items, seats))


def _place_items(manifest: OfficeManifest, layout: OfficeLayout) -> list[PlacedItem]:
    unplaced = [(placed.uid, placed.type) for placed in layout.furniture if not _is_known(manifest, placed.type)]
    if unplaced:
        raise PlacementError(f"the layout places furniture the office manifest lacks: {unplaced}")
    surfaces = _surface_heights(manifest, layout)
    items = []
    for placed in layout.furniture:
        item, variant = manifest.variant_of_type(placed.type)
        orientation = variant.orientation or FRONT
        cols, rows = variant.footprint_cols, variant.footprint_rows
        centre = (placed.col + cols / 2, placed.row + rows / 2)
        if item.placement == WALL_PLACEMENT:
            location = _wall_mount(layout, placed.col, placed.row, (cols, rows), orientation)
        elif item.placement == SURFACE_PLACEMENT:
            location = grid_to_world(*centre, surfaces.get((placed.col, placed.row), 0.0))
        else:
            location = grid_to_world(*centre, stand_height(layout, placed.col, placed.row, (cols, rows)))
        items.append(PlacedItem(placed.uid, placed.type, item, variant, placed.col, placed.row, location, ORIENTATION_YAW_DEG[orientation]))
    return items


def stand_height(layout: OfficeLayout, col: int, row: int, footprint: tuple[int, int]) -> float:
    """What a floor item stands on: a rug when its whole footprint is carpet, else the floor."""
    cols, rows = footprint
    on_carpet = all(layout.carpet(col + dc, row + dr) is not None for dr in range(rows) for dc in range(cols))
    return CARPET_TOP if on_carpet else 0.0


def _is_known(manifest: OfficeManifest, layout_type: str) -> bool:
    return any(layout_type in item.variants for item in manifest.furniture.values())


def _surface_heights(manifest: OfficeManifest, layout: OfficeLayout) -> dict[tuple[int, int], float]:
    """The top of the highest desk-category item standing on each tile."""
    heights: dict[tuple[int, int], float] = {}
    for placed in layout.furniture:
        item, variant = manifest.variant_of_type(placed.type)
        if item.category != DESK_CATEGORY or item.placement == SURFACE_PLACEMENT:
            continue
        top = item_spec(manifest, item).height + stand_height(layout, placed.col, placed.row, (variant.footprint_cols, variant.footprint_rows))
        for dr in range(variant.footprint_rows):
            for dc in range(variant.footprint_cols):
                tile = (placed.col + dc, placed.row + dr)
                heights[tile] = max(heights.get(tile, 0.0), top)
    return heights


def _wall_mount(layout: OfficeLayout, col: int, row: int, footprint: tuple[int, int], orientation: str) -> Vector:
    """The point on the wall face a wall item hangs from: the room-facing face
    of a solid wall, the pane of a glass partition."""
    cols, rows = footprint
    if layout.is_wall(col, row):
        depth = 1.0 if layout.is_solid_wall(col, row) else 0.5 + GLASS_FRAME_THICKNESS / 2
    else:
        depth = 0.0
    if orientation == "right":
        return grid_to_world(col + depth, row + rows / 2)
    if orientation == FRONT:
        return grid_to_world(col + cols / 2, row + depth)
    raise PlacementError(f"a wall item at ({col}, {row}) faces {orientation}, but walls only face front or right")


def _seats(manifest: OfficeManifest, items: list[PlacedItem]) -> list[Seat]:
    desk_tiles = {tile for placed in items if placed.item.category == DESK_CATEGORY for tile in placed.tiles}
    seats: list[Seat] = []
    taken: set[tuple[int, int]] = set()
    for placed in items:
        if placed.item.seat_z_px is None:
            continue
        seat_height = height_m(placed.item.seat_z_px)
        floor_z = placed.location.z
        for index, (col, row) in enumerate(placed.tiles):
            if (col, row) in taken:
                continue
            taken.add((col, row))
            facing = _facing(placed.variant, (col, row), desk_tiles)
            step = FACING_STEPS[facing]
            seats.append(
                Seat(
                    id=placed.uid if index == 0 else f"{placed.uid}:{index}",
                    col=col,
                    row=row,
                    facing=facing,
                    location=grid_to_world(col + 0.5, row + 0.5, floor_z + seat_height),
                    yaw_deg=math.degrees(math.atan2(step[0], step[1])),
                    floor_z=floor_z,
                )
            )
    return seats


def _facing(variant: FurnitureVariant, tile: tuple[int, int], desk_tiles: set[tuple[int, int]]) -> str:
    if variant.orientation is not None:
        return ORIENTATION_FACINGS[variant.orientation]
    for facing in DESK_FACING_ORDER:
        step = FACING_STEPS[facing]
        if (tile[0] + step[0], tile[1] + step[1]) in desk_tiles:
            return facing
    return DEFAULT_FACING


def _walk_start(layout: OfficeLayout, items: list[PlacedItem], seats: list[Seat]) -> WalkStart | None:
    """The start of the octagon of free floor (no wall, no furniture standing
    on it, no seat) nearest the first desk, its legs as long as any octagon fits."""
    blocked = {tile for placed in items if placed.item.placement not in (WALL_PLACEMENT, SURFACE_PLACEMENT) for tile in placed.tiles}
    blocked |= {(seat.col, seat.row) for seat in seats}
    desks = [placed for placed in items if placed.item.category == DESK_CATEGORY]
    anchor = (desks[0].col, desks[0].row) if desks else (layout.cols / 2, layout.rows / 2)
    for leg_tiles in WALK_LEG_TILES:
        start = _nearest_octagon(layout, blocked, anchor, leg_tiles)
        if start is not None:
            return WalkStart(start[0], start[1], leg_tiles)
    return None


def _nearest_octagon(layout: OfficeLayout, blocked: set[tuple[int, int]], anchor: tuple[float, float], leg_tiles: int) -> tuple[int, int] | None:
    best: tuple[float, tuple[int, int]] | None = None
    for row in range(layout.rows):
        for col in range(layout.cols):
            route = _octagon((col, row), leg_tiles)
            if any(not layout.is_floor(*tile) or tile in blocked for tile in route):
                continue
            centre = (sum(tile[0] for tile in route) / len(route), sum(tile[1] for tile in route) / len(route))
            distance = math.dist(centre, anchor)
            if best is None or distance < best[0]:
                best = (distance, (col, row))
    return best[1] if best is not None else None


def _octagon(start: tuple[int, int], leg_tiles: int) -> list[tuple[int, int]]:
    route = [start]
    for step in WALK_DIRECTIONS:
        for _ in range(leg_tiles):
            route.append((route[-1][0] + step[0], route[-1][1] + step[1]))
    return route
