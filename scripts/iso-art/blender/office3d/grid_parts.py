"""Parts of the room placed in grid terms, (col, row, height), the way a
layout measures them."""

from .meshes import MeshBuilder, Placement
from .units import grid_to_world

GridPoint = tuple[float, float, float]


def grid_box(builder: MeshBuilder, low: GridPoint, high: GridPoint, color: str, cuts: tuple[int, int, int] = (0, 0, 0)) -> None:
    """An axis-aligned box between two grid corners, with `cuts` along col, row and height."""
    size = (high[0] - low[0], high[1] - low[1], high[2] - low[2])
    centre = grid_to_world((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2)
    builder.add_box(size, color, Placement(tuple(centre)), cuts=cuts)


def shaded(color: str, factor: float) -> str:
    """`#rrggbb` with every channel scaled by `factor`."""
    digits = color.lstrip("#")
    return "#" + "".join(f"{min(255, round(int(digits[i : i + 2], 16) * factor)):02x}" for i in (0, 2, 4))
