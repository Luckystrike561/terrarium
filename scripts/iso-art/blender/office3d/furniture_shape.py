"""What a furniture archetype is built from: one manifest item's footprint
and heights, on the office's real-world scale.

Every archetype builds its item around the origin, the centre of its
footprint, with its front (where a sitter faces, a screen shows, a picture
hangs out from its wall) toward -Y, the office's +row, the `front`
orientation. A floor item stands on the origin, a surface item on the
surface under it, and a wall item hangs on the wall face along its
footprint's front edge.
"""

from dataclasses import dataclass

from .manifest import FurnitureItem, FurnitureVariant
from .units import scaled_height, scaled_rise

SURFACE_PLACEMENT = "surface"
WALL_PLACEMENT = "wall"
DESK_SURFACE_PX = 12
"""Where the 2D office starts drawing a surface item: its desks' top."""
TABLE_SHARE = 0.75
"""How much of its footprint a desk or table top spans each way: a two-tile
desk is 1.5 m wide."""


@dataclass(frozen=True, slots=True)
class ItemShape:
    item_id: str
    width: float
    """Along X, the footprint's columns in the `front` orientation."""
    depth: float
    """Along Y, the footprint's rows in the `front` orientation."""
    height: float
    """The top: above the floor, or above the surface for a surface item."""
    seat_height: float | None
    backrest_base: float | None
    """Where a backrest starts: the 2D office draws a chair over its sitter from there."""
    is_on: bool

    @property
    def seat_tiles(self) -> list[tuple[float, float]]:
        """The centre of every footprint tile, row by row: one seat each."""
        cols, rows = round(self.width), round(self.depth)
        return [(col + 0.5 - cols / 2, -(row + 0.5 - rows / 2)) for row in range(rows) for col in range(cols)]


def item_shape(item: FurnitureItem, variant: FurnitureVariant) -> ItemShape:
    if item.placement == SURFACE_PLACEMENT:
        height = scaled_rise(item.height_z_px - DESK_SURFACE_PX)
    else:
        height = scaled_height(item.height_z_px)
    return ItemShape(
        item_id=item.id,
        width=float(item.footprint_cols),
        depth=float(item.footprint_rows),
        height=height,
        seat_height=None if item.seat_z_px is None else scaled_height(item.seat_z_px),
        backrest_base=None if item.occlusion_split_z_px is None else scaled_height(item.occlusion_split_z_px),
        is_on=variant.is_on,
    )
