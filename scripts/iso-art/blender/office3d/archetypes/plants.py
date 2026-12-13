"""Potted plants, the planter box and the hanging plant: a pot, soil, and
foliage that reaches the item's height."""

import math

from ..meshes import MeshBuilder
from ..palette import CHARCOAL, LEAF, LEAF_DARK, LEAF_LIGHT, OFF_WHITE, SOIL, TEAL, TERRACOTTA, WOOD, WOOD_DARK
from .shapes import blob, box, cylinder, turned_box
from .spec import ItemParts, ItemSpec

POT_SIDES = 8
SOIL_DROP = 0.02
"""How far into the pot stems and blades start, so none floats on the soil."""
SOIL_THICKNESS = 0.006

BUSH_POT = (0.19, 0.16, 0.32)
"""Top radius, bottom radius and height of a pot, in metres."""
TREE_POT = (0.24, 0.2, 0.4)
SNAKE_POT = (0.17, 0.15, 0.36)
CACTUS_POT = (0.15, 0.12, 0.24)
VASE_SHAPE = (0.12, 0.17, 0.09)
"""Bottom, belly and neck radius of the floor vase."""

SNAKE_BLADES = ((0.0, 0.0, 1.0), (0.07, 0.03, 0.82), (-0.06, 0.04, 0.9), (0.03, -0.07, 0.74), (-0.04, -0.05, 0.68), (0.09, -0.02, 0.6), (-0.09, 0.0, 0.55))
"""x, y and share of the foliage height of every blade of the snake plant."""
CANOPY = ((0.0, 0.0, 1.0, 0.42), (0.16, 0.08, 0.84, 0.3), (-0.15, 0.1, 0.8, 0.3), (0.02, -0.16, 0.78, 0.28))
"""x, y, share of the height and radius of every ball of the tree's canopy."""

PLANTER_HEIGHT = 0.42
PLANTER_DEPTH = 0.5
PLANTER_END_INSET = 0.08
GRASS_ROWS = 2
GRASS_PER_TILE = 4

HANGING_POT = (0.15, 0.1, 0.18)
HANGING_DROP = 0.3
VINES = ((-0.1, 0.55), (0.0, 0.75), (0.09, 0.6), (0.05, 0.4))
"""x and length of every vine hanging from the pot."""


def build_bush(spec: ItemSpec, parts: ItemParts) -> None:
    """A round bush in a terracotta pot."""
    body = parts.body
    pot_top = _pot(body, BUSH_POT, TERRACOTTA)
    crown = spec.height - pot_top
    blob(body, (0, 0, pot_top + crown * 0.45), crown * 0.42, LEAF, (1.0, 1.0, 1.1))
    blob(body, (0.08, -0.06, pot_top + crown * 0.7), crown * 0.3, LEAF_LIGHT)
    blob(body, (-0.09, 0.07, pot_top + crown * 0.62), crown * 0.28, LEAF_DARK)


def build_snake_plant(spec: ItemSpec, parts: ItemParts) -> None:
    """Upright blades of a snake plant in a charcoal pot."""
    body = parts.body
    pot_top = _pot(body, SNAKE_POT, CHARCOAL)
    reach = spec.height - pot_top + SOIL_DROP
    for index, (x, y, share) in enumerate(SNAKE_BLADES):
        length = reach * share
        lean = math.atan2(x, 0.5) * 0.6
        tilt = -math.atan2(y, 0.5) * 0.6
        color = (LEAF_DARK, LEAF, LEAF_LIGHT)[index % 3]
        turned_box(body, (0.06, 0.02, length), (x, y, pot_top - SOIL_DROP + length / 2), (tilt, lean, index * 0.7), color)


def build_tree(spec: ItemSpec, parts: ItemParts) -> None:
    """A small tree, its trunk in a large off-white pot, its canopy up to the item's height."""
    body = parts.body
    pot_top = _pot(body, TREE_POT, OFF_WHITE)
    canopy_radius = CANOPY[0][3]
    trunk_top = spec.height - 2 * canopy_radius
    cylinder(body, 0, 0, (pot_top - SOIL_DROP, trunk_top + canopy_radius * 0.5), 0.035, WOOD_DARK, sides=6)
    for index, (x, y, share, radius) in enumerate(CANOPY):
        centre_z = trunk_top + canopy_radius + (spec.height - trunk_top - 2 * canopy_radius) * share - (canopy_radius - radius) * 0.3
        blob(body, (x, y, centre_z), radius, (LEAF, LEAF_LIGHT, LEAF_DARK, LEAF)[index], (1.0, 1.0, 0.85))


def build_cactus(spec: ItemSpec, parts: ItemParts) -> None:
    """A column cactus with two arms in a terracotta pot."""
    body = parts.body
    pot_top = _pot(body, CACTUS_POT, TERRACOTTA)
    cylinder(body, 0, 0, (pot_top - SOIL_DROP, spec.height), 0.075, LEAF_DARK, sides=8, top_radius=0.06)
    column = spec.height - pot_top
    for side, share in ((1, 0.35), (-1, 0.55)):
        z = pot_top + column * share
        box(body, (side * 0.06, -0.035, z), (side * 0.06 + side * 0.09, 0.035, z + 0.06), LEAF)
        arm_x = side * 0.15
        cylinder(body, arm_x, 0, (z, z + column * 0.3), 0.04, LEAF, sides=6, top_radius=0.032)


def build_vase(spec: ItemSpec, parts: ItemParts) -> None:
    """A tall teal floor vase with dried twigs."""
    body = parts.body
    bottom, belly, neck = VASE_SHAPE
    vase_top = spec.height * 0.62
    cylinder(body, 0, 0, (0, vase_top * 0.55), bottom, TEAL, sides=10, top_radius=belly)
    cylinder(body, 0, 0, (vase_top * 0.55, vase_top), belly, TEAL, sides=10, top_radius=neck)
    for index, lean in enumerate((-0.25, 0.05, 0.3)):
        length = spec.height - vase_top + 0.12 - 0.06 * index
        turned_box(body, (0.012, 0.012, length), (lean * length * 0.5, 0, vase_top - 0.12 + length / 2), (0, lean, index * 1.1), WOOD_DARK)


def build_planter(spec: ItemSpec, parts: ItemParts) -> None:
    """A wooden planter box the length of its footprint, tall grasses up to the item's height."""
    body = parts.body
    half = spec.width / 2 - PLANTER_END_INSET
    half_y = PLANTER_DEPTH / 2
    box(body, (-half, -half_y, 0), (half, half_y, PLANTER_HEIGHT), WOOD, cuts=(round(spec.width) * 2 - 1, 0, 1))
    box(body, (-half + 0.03, -half_y + 0.03, PLANTER_HEIGHT), (half - 0.03, half_y - 0.03, PLANTER_HEIGHT + 0.003), SOIL)
    blades = round(spec.width) * GRASS_PER_TILE
    reach = spec.height - PLANTER_HEIGHT
    for row in range(GRASS_ROWS):
        y = (row - (GRASS_ROWS - 1) / 2) * half_y
        for index in range(blades):
            x = -half + 0.12 + (2 * half - 0.24) * (index + 0.5 * row) / blades
            share = 0.7 + 0.3 * ((index * 7 + row * 3) % 5) / 4
            length = reach * share
            lean = 0.18 * ((index + row) % 3 - 1)
            color = (LEAF_DARK, LEAF, LEAF_LIGHT)[(index + row) % 3]
            turned_box(body, (0.05, 0.02, length), (x, y, PLANTER_HEIGHT + length / 2), (0, lean, index * 0.9), color)


def build_hanging_plant(spec: ItemSpec, parts: ItemParts) -> None:
    """A pot on a wall bracket, its top at the item's height, vines trailing below."""
    body = parts.body
    top_radius, bottom_radius, height = HANGING_POT
    pot_top = spec.height - 0.06
    pot_y = -0.04 - top_radius
    box(body, (-0.02, -0.04 - top_radius, pot_top + 0.02), (0.02, 0, pot_top + 0.05), CHARCOAL)
    box(body, (-0.02, -0.02, pot_top - height), (0.02, 0, pot_top + 0.05), CHARCOAL)
    cylinder(body, 0, pot_y, (pot_top - height, pot_top), bottom_radius, OFF_WHITE, sides=POT_SIDES, top_radius=top_radius)
    blob(body, (0, pot_y, pot_top + 0.02), top_radius * 0.9, LEAF, (1.0, 1.0, 0.6))
    for index, (x, length) in enumerate(VINES):
        color = (LEAF, LEAF_DARK, LEAF_LIGHT, LEAF)[index]
        box(body, (x - 0.02, pot_y - top_radius * 0.5, pot_top - length), (x + 0.02, pot_y - top_radius * 0.5 + 0.03, pot_top), color)
        blob(body, (x, pot_y - top_radius * 0.5, pot_top - length), 0.035, color)


def _pot(builder: MeshBuilder, shape: tuple[float, float, float], color: str) -> float:
    """A tapered pot with soil on it, and the height of its rim."""
    top_radius, bottom_radius, height = shape
    cylinder(builder, 0, 0, (0, height), bottom_radius, color, sides=POT_SIDES, top_radius=top_radius)
    cylinder(builder, 0, 0, (height, height + SOIL_THICKNESS), top_radius * 0.86, SOIL, sides=POT_SIDES)
    return height
