"""Parts placed by their extent rather than their centre, which is how
furniture is measured: a top from here to there, a leg from the floor up."""

import zlib
from collections.abc import Sequence

from ..meshes import NO_BEVEL, Bevel, MeshBuilder, Placement, Vec3

ROUND_SIDES = 12
THIN_SIDES = 6


def box(
    builder: MeshBuilder,
    low: Vec3,
    high: Vec3,
    color: str,
    bevel: Bevel = NO_BEVEL,
    cuts: tuple[int, int, int] = (0, 0, 0),
) -> None:
    """An axis-aligned box from its lowest corner to its highest."""
    size = (high[0] - low[0], high[1] - low[1], high[2] - low[2])
    centre = ((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2)
    builder.add_box(size, color, Placement(centre), bevel, cuts=cuts)


def turned_box(builder: MeshBuilder, size: Vec3, centre: Vec3, rotation: Vec3, color: str) -> None:
    """A box turned about its centre: a chair's spoke, a leaning leaf."""
    builder.add_box(size, color, Placement(centre, rotation))


def cylinder(
    builder: MeshBuilder,
    x: float,
    y: float,
    z_range: tuple[float, float],
    radius: float,
    color: str,
    sides: int = ROUND_SIDES,
    top_radius: float | None = None,
) -> None:
    """An upright cylinder over (x, y) between two heights, tapered to `top_radius` when given."""
    low, high = z_range
    builder.add_prism(radius, high - low, sides, color, Placement((x, y, low)), top_radius=top_radius)


def blob(builder: MeshBuilder, centre: Vec3, radius: float, color: str, scale: Vec3 = (1.0, 1.0, 1.0)) -> None:
    """A low-poly ball, squashed or stretched by `scale`: foliage, steam."""
    builder.add_ico(radius, color, Placement(centre), scale)


def pick(colors: Sequence[str], key: str, index: int) -> str:
    """A colour picked from `colors` for the index-th part of something named
    `key`: the same on every build, different along a row of parts."""
    return colors[(zlib.crc32(key.encode()) + index) % len(colors)]
