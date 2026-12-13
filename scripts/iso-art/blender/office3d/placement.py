"""Where the layout puts each furniture item, its seats, and the free floor
the walking worker loops on, worked out as the current client works them
out from the same layout and manifest."""

import math
from dataclasses import dataclass

from .furniture_shape import DESK_SURFACE_PX, SURFACE_PLACEMENT, WALL_PLACEMENT, item_shape
from .layout import OfficeLayout
from .manifest import FurnitureItem, FurnitureVariant, OfficeManifest
from .room import PANE_HALF_WORLD_PX, TILE_WORLD_PX
from .units import scaled_height

DEFAULT_ORIENTATION = "front"
DESK_CATEGORY = "desks"
FLOOR_PLACEMENT = "floor"
TRANSPOSED_ORIENTATIONS = ("right", "left")
YAW_DEG = {"front": 0.0, "right": 90.0, "back": 180.0, "left": -90.0}
"""Turn about the up axis that faces a model's front (-Y, the office's +row)
the way an orientation names: right faces +col, back -row."""
ORIENTATION_FACINGS = {"front": "down", "back": "up", "right": "right", "left": "left"}
FACING_STEPS = {"up": (0, -1), "down": (0, 1), "left": (-1, 0), "right": (1, 0)}
FACING_YAW_DEG = {"down": 0.0, "up": 180.0, "right": 90.0, "left": -90.0}
DESK_FACINGS = ("up", "down", "left", "right")
"""A seat facing no way looks for a desk tile in this order, else faces down."""
DEFAULT_FACING = "down"
OCTAGON_STEPS = ((1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1))
"""The worker's loop: one tile in each of the eight directions in turn."""

Tile = tuple[int, int]


class PlacementError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class PlacedItem:
    uid: str
    item: FurnitureItem
    variant: FurnitureVariant
    col: int
    row: int

    @property
    def orientation(self) -> str:
        return self.variant.orientation or DEFAULT_ORIENTATION

    @property
    def footprint(self) -> Tile:
        """Columns and rows it covers: right and left footprints are transposed."""
        cols, rows = self.item.footprint_cols, self.item.footprint_rows
        return (rows, cols) if self.orientation in TRANSPOSED_ORIENTATIONS else (cols, rows)

    @property
    def tiles(self) -> list[Tile]:
        """The tiles it covers, row by row."""
        cols, rows = self.footprint
        return [(self.col + dc, self.row + dr) for dr in range(rows) for dc in range(cols)]

    @property
    def centre(self) -> tuple[float, float]:
        cols, rows = self.footprint
        return self.col + cols / 2, self.row + rows / 2

    @property
    def yaw_deg(self) -> float:
        return YAW_DEG[self.orientation]


@dataclass(frozen=True, slots=True)
class Seat:
    """One footprint tile of a sittable item. The id is the current client's:
    the item's uid on its first tile, then uid:1, uid:2…"""

    id: str
    tile: Tile
    height: float
    facing: str


def place_furniture(manifest: OfficeManifest, layout: OfficeLayout) -> list[PlacedItem]:
    placed = []
    for entry in layout.furniture:
        item, variant = manifest.item_of_type(entry.type)
        placed.append(PlacedItem(entry.uid, item, variant, entry.col, entry.row))
    return placed


def mounted_centre(placed: PlacedItem, layout: OfficeLayout) -> tuple[float, float]:
    """Where an item's origin goes: its footprint's centre, except that a wall
    item on a glass partition moves back to the pane through the tile's middle,
    since it hangs on the face along its footprint's front edge."""
    col, row = placed.centre
    first = (placed.col, placed.row)
    if placed.item.placement != WALL_PLACEMENT or not layout.is_wall(*first) or layout.is_back_wall(*first):
        return col, row
    step = FACING_STEPS[ORIENTATION_FACINGS[placed.orientation]]
    shift = 0.5 - PANE_HALF_WORLD_PX / TILE_WORLD_PX
    return col - step[0] * shift, row - step[1] * shift


def base_height(placed: PlacedItem, everything: list[PlacedItem]) -> float:
    """Where an item stands: the floor, or for a surface item the top of the
    desk under its first tile (the 2D office's desk height on none)."""
    if placed.item.placement != SURFACE_PLACEMENT:
        return 0.0
    tile = (placed.col, placed.row)
    for other in everything:
        if other.item.category == DESK_CATEGORY and tile in other.tiles:
            return item_shape(other.item, other.variant).height
    return scaled_height(DESK_SURFACE_PX)


def list_seats(everything: list[PlacedItem]) -> list[Seat]:
    """Every seat, in layout order, a tile taken once."""
    desk_tiles = {tile for placed in everything if placed.item.category == DESK_CATEGORY for tile in placed.tiles}
    seats: dict[Tile, Seat] = {}
    for placed in everything:
        if placed.item.seat_z_px is None:
            continue
        for index, tile in enumerate(placed.tiles):
            if tile in seats:
                continue
            seat_id = placed.uid if index == 0 else f"{placed.uid}:{index}"
            seats[tile] = Seat(seat_id, tile, scaled_height(placed.item.seat_z_px), _facing(placed, tile, desk_tiles))
    return list(seats.values())


def _facing(placed: PlacedItem, tile: Tile, desk_tiles: set[Tile]) -> str:
    if placed.variant.orientation is not None:
        return ORIENTATION_FACINGS[placed.variant.orientation]
    for facing in DESK_FACINGS:
        step = FACING_STEPS[facing]
        if (tile[0] + step[0], tile[1] + step[1]) in desk_tiles:
            return facing
    return DEFAULT_FACING


def find_walk_start(layout: OfficeLayout, everything: list[PlacedItem]) -> Tile:
    """The tile nearest the layout's centre from which the worker's octagon
    runs on free floor only: no wall, no void, nothing standing on it."""
    blocked = {tile for placed in everything if placed.item.placement == FLOOR_PLACEMENT for tile in placed.tiles}

    def is_free(tile: Tile) -> bool:
        return layout.is_floor(*tile) and tile not in blocked

    centre = (layout.cols / 2, layout.rows / 2)
    best: tuple[float, Tile] | None = None
    for row in range(layout.rows):
        for col in range(layout.cols):
            route = [(col, row)]
            for step in OCTAGON_STEPS:
                route.append((route[-1][0] + step[0], route[-1][1] + step[1]))
            if not all(is_free(tile) for tile in route):
                continue
            distance = math.dist((col + 0.5, row + 0.5), centre)
            if best is None or distance < best[0]:
                best = (distance, (col, row))
    if best is None:
        raise PlacementError("the layout has no free floor for the worker's octagon")
    return best[1]
