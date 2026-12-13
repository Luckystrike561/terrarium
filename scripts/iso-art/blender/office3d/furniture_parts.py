"""Parts several furniture archetypes share: legs at a top's corners, an
office chair's five-spoke base, a plant pot."""

import math

from .meshes import MeshBuilder, Placement

ROUND_SIDES = 12
SPOKES = 5


def add_corner_legs(builder: MeshBuilder, half_width: float, half_depth: float, height: float, thickness: float, color: str) -> None:
    """Four square legs from the floor to `height`, their outer faces flush
    with a top `2 * half_width` by `2 * half_depth`."""
    x = half_width - thickness / 2
    y = half_depth - thickness / 2
    for sx in (-1, 1):
        for sy in (-1, 1):
            builder.add_box((thickness, thickness, height), color, Placement((sx * x, sy * y, height / 2)))


def add_star_base(builder: MeshBuilder, radius: float, column_top: float, color: str) -> None:
    """Five spokes on castors round a gas column rising to `column_top`."""
    spoke = 0.035
    for index in range(SPOKES):
        angle = 2 * math.pi * index / SPOKES + math.pi / 2
        middle = (math.cos(angle) * radius / 2, math.sin(angle) * radius / 2, spoke / 2 + 0.03)
        builder.add_box((radius, spoke, spoke), color, Placement(middle, (0, 0, angle)))
        builder.add_box((0.04, 0.04, 0.03), color, Placement((math.cos(angle) * radius, math.sin(angle) * radius, 0.015)))
    builder.add_prism(0.028, column_top, 8, color)


def add_pot(builder: MeshBuilder, radius: float, height: float, color: str, soil: str) -> None:
    """A round pot narrowing toward its foot, soil showing inside its rim."""
    builder.add_frustum(radius * 0.78, radius, height, ROUND_SIDES, color)
    builder.add_prism(radius * 0.88, 0.008, ROUND_SIDES, soil, Placement((0, 0, height)))
