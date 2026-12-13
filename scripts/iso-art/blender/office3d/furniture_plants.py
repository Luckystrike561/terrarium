"""Archetypes for the plants and their pots: each foliage reaches its item's
height, from a pot sized to its footprint."""

import math

from . import office_palette as colors
from .furniture_parts import ROUND_SIDES, add_pot
from .furniture_shape import ItemShape
from .meshes import MeshBuilder, Placement

POT_SHARE = 0.2
"""A pot's radius as a share of its footprint's narrow side."""


def _pot_radius(shape: ItemShape) -> float:
    return min(shape.width, shape.depth) * POT_SHARE


def bush_plant(shape: ItemShape, builder: MeshBuilder) -> None:
    """A round leafy bush in an off-white pot."""
    radius = _pot_radius(shape)
    pot = shape.height * 0.3
    add_pot(builder, radius, pot, colors.OFF_WHITE, colors.SOIL)
    crown = (shape.height - pot) / 2
    builder.add_prism(0.02, crown, 5, colors.WOOD_DARK, Placement((0, 0, pot)))
    for x, y, z, scale, color in (
        (0.0, 0.0, 1.0, 1.0, colors.LEAF),
        (-0.4, 0.2, 0.75, 0.75, colors.LEAF_DARK),
        (0.4, -0.15, 0.8, 0.7, colors.LEAF_LIGHT),
        (0.1, 0.35, 1.25, 0.6, colors.LEAF_DARK),
    ):
        r = crown * 0.75 * scale
        builder.add_blob((r, r, r * 0.9), color, Placement((x * crown, y * crown, pot + crown * z)))


def snake_plant(shape: ItemShape, builder: MeshBuilder) -> None:
    """Tall upright blades fanning out of an off-white pot."""
    radius = _pot_radius(shape)
    pot = shape.height * 0.25
    add_pot(builder, radius, pot, colors.OFF_WHITE, colors.SOIL)
    blades = 7
    for blade in range(blades):
        angle = 2 * math.pi * blade / blades
        lean = 0.12 + 0.06 * (blade % 2)
        length = (shape.height - pot) * (1.0 if blade % 3 == 0 else 0.82)
        offset = radius * 0.4
        color = colors.LEAF_DARK if blade % 2 else colors.LEAF
        builder.add_frustum(
            0.04,
            0.004,
            length,
            4,
            color,
            Placement((math.cos(angle) * offset, math.sin(angle) * offset, pot - 0.02), (lean * math.sin(angle), -lean * math.cos(angle), angle)),
        )


def tree_plant(shape: ItemShape, builder: MeshBuilder) -> None:
    """A small tree: a trunk in a terracotta pot under a layered crown."""
    radius = _pot_radius(shape) * 1.2
    pot = shape.height * 0.18
    add_pot(builder, radius, pot, colors.TERRACOTTA, colors.SOIL)
    trunk = shape.height * 0.55
    builder.add_frustum(0.04, 0.025, trunk, 6, colors.WOOD_DARK, Placement((0, 0, pot)))
    crown = shape.height - pot - trunk * 0.7
    for z, scale, color in ((0.3, 1.0, colors.LEAF_DARK), (0.62, 0.85, colors.LEAF), (0.88, 0.55, colors.LEAF_LIGHT)):
        r = crown * 0.48 * scale
        builder.add_blob((r, r, r * 0.8), color, Placement((0, 0, shape.height - crown + crown * z)))


def cactus(shape: ItemShape, builder: MeshBuilder) -> None:
    """A column cactus with two arms and a coral flower, in a square off-white pot."""
    side = min(shape.width, shape.depth) * 0.36
    pot = shape.height * 0.28
    builder.add_box((side, side, pot), colors.OFF_WHITE, Placement((0, 0, pot / 2)))
    builder.add_box((side - 0.03, side - 0.03, 0.008), colors.SOIL, Placement((0, 0, pot + 0.004)))
    stem = shape.height - pot - 0.05
    builder.add_prism(0.07, stem, 8, colors.LEAF, Placement((0, 0, pot)))
    builder.add_blob((0.07, 0.07, 0.05), colors.LEAF, Placement((0, 0, pot + stem)))
    for side_sign, z in ((-1, 0.4), (1, 0.6)):
        builder.add_prism(0.035, 0.1, 6, colors.LEAF_DARK, Placement((side_sign * 0.07, 0, pot + stem * z), (0, side_sign * math.pi / 2, 0)))
        builder.add_prism(0.035, stem * 0.25, 6, colors.LEAF_DARK, Placement((side_sign * 0.16, 0, pot + stem * z - 0.03)))
    builder.add_blob((0.035, 0.035, 0.03), colors.CORAL, Placement((0, 0, shape.height - 0.03)))


def empty_pot(shape: ItemShape, builder: MeshBuilder) -> None:
    """A tall charcoal planter, soil showing."""
    add_pot(builder, _pot_radius(shape) * 1.3, shape.height, colors.CHARCOAL_LIGHT, colors.SOIL)


def planter_box(shape: ItemShape, builder: MeshBuilder) -> None:
    """A long charcoal planter along its footprint, tall grasses rising to its height."""
    width, depth = shape.width - 0.12, shape.depth * 0.45
    box = shape.height * 0.27
    builder.add_box((width, depth, box), colors.CHARCOAL, Placement((0, 0, box / 2)), cuts=(3, 0, 1))
    builder.add_box((width - 0.06, depth - 0.06, 0.008), colors.SOIL, Placement((0, 0, box + 0.004)))
    clumps = round(shape.width * 2)
    for clump in range(clumps):
        x = -width / 2 + width * (clump + 0.5) / clumps
        tall = shape.height - box if clump % 2 == 0 else (shape.height - box) * 0.7
        for blade, lean in enumerate((-0.18, 0.0, 0.18)):
            color = colors.LEAF if blade == 1 else colors.LEAF_DARK
            builder.add_frustum(0.05, 0.005, tall * (1.0 if blade == 1 else 0.8), 4, color, Placement((x, 0, box - 0.02), (0, lean, math.pi / 4)))


def hanging_plant(shape: ItemShape, builder: MeshBuilder) -> None:
    """A terracotta pot on a wall bracket, its leaves trailing below."""
    wall_y = -shape.depth / 2
    top = shape.height
    reach = 0.2
    builder.add_box((0.03, reach, 0.03), colors.CHARCOAL, Placement((0, wall_y - reach / 2, top - 0.015)))
    builder.add_box((0.06, 0.02, 0.1), colors.CHARCOAL, Placement((0, wall_y - 0.01, top - 0.05)))
    pot_top = top - 0.12
    builder.add_frustum(0.07, 0.1, 0.13, ROUND_SIDES, colors.TERRACOTTA, Placement((0, wall_y - reach, pot_top - 0.13)))
    for x, z, scale, color in ((0.0, -0.05, 1.0, colors.LEAF), (-0.08, -0.2, 0.7, colors.LEAF_DARK), (0.08, -0.3, 0.6, colors.LEAF_LIGHT), (0.0, -0.42, 0.45, colors.LEAF)):
        r = 0.1 * scale
        builder.add_blob((r, r, r * 1.2), color, Placement((x, wall_y - reach, pot_top + z)))
