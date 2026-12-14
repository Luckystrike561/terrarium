"""Potted plants, the vase, the planter box and the hanging plant in
direction B: square charcoal pots chamfered at the top, foliage of long
blades or low-poly clumps in two greens, up to the item's height."""

import math

from ..meshes import MeshBuilder, Placement
from ..palette import CHARCOAL, FLOOR_SEAM, LEAF, LEAF_LIGHT, OAK, OAK_SHADE, POT, UPHOLSTERY
from .shapes import CHAMFER, SMALL_CHAMFER, blob, box, cylinder, turned_box
from .spec import ItemParts, ItemSpec

GOLDEN_ANGLE = math.pi * (3 - math.sqrt(5))
SOIL_DROP = 0.03
"""How far below the pot's rim stems and blades start, so none floats on the soil."""

GRASS_POT = (0.28, 0.36, 0.38)
"""Bottom width, top width and height of a square pot, in metres."""
GRASS_BLADES = 22
SNAKE_POT = (0.24, 0.3, 0.34)
SNAKE_BLADES = ((0.0, 0.0, 1.0), (0.07, 0.03, 0.82), (-0.06, 0.04, 0.9), (0.03, -0.07, 0.74), (-0.04, -0.05, 0.68), (0.09, -0.02, 0.6), (-0.09, 0.0, 0.55))
"""x, y and share of the foliage height of every blade of the snake plant."""
TREE_POT = (0.34, 0.44, 0.44)
CANOPY = ((0.0, 0.0, 1.0, 0.36), (0.16, 0.08, 0.84, 0.26), (-0.15, 0.1, 0.8, 0.26), (0.02, -0.16, 0.78, 0.24), (-0.05, -0.02, 0.62, 0.28))
"""x, y, share of the height and radius of every clump of the tree's canopy."""
CACTUS_POT = (0.18, 0.22, 0.22)
VASE_SHAPE = (0.12, 0.17, 0.09)
"""Bottom, belly and neck radius of the floor vase."""

PLANTER_HEIGHT = 0.42
PLANTER_DEPTH = 0.5
PLANTER_END_INSET = 0.08
PLANTER_BLADES_PER_TILE = 9

HANGING_POT = (0.16, 0.2, 0.17)
VINES = ((-0.1, 0.55), (0.0, 0.75), (0.09, 0.6), (0.05, 0.4))
"""x and length of every vine hanging from the pot."""


def build_grass(spec: ItemSpec, parts: ItemParts) -> None:
    """A square charcoal pot with a clump of long blades fanning out of it, the reference's spiky office grass."""
    body = parts.body
    pot_top = _square_pot(body, GRASS_POT)
    _blades(body, (0.0, 0.0), pot_top, spec.height - pot_top, GRASS_BLADES, 0.05)


def build_snake_plant(spec: ItemSpec, parts: ItemParts) -> None:
    """Upright blades of a snake plant in a square charcoal pot."""
    body = parts.body
    pot_top = _square_pot(body, SNAKE_POT)
    reach = spec.height - pot_top + SOIL_DROP
    for index, (x, y, share) in enumerate(SNAKE_BLADES):
        length = reach * share
        lean = math.atan2(x, 0.5) * 0.6
        tilt = -math.atan2(y, 0.5) * 0.6
        color = LEAF_LIGHT if index % 3 == 0 else LEAF
        turned_box(body, (0.06, 0.02, length), (x, y, pot_top - SOIL_DROP + length / 2), (tilt, lean, index * 0.7), color)


def build_tree(spec: ItemSpec, parts: ItemParts) -> None:
    """A small tree, its trunk in a large square pot, its canopy of clumps up to the item's height."""
    body = parts.body
    pot_top = _square_pot(body, TREE_POT)
    crown = CANOPY[0][3]
    trunk_top = spec.height - 2 * crown
    cylinder(body, 0, 0, (pot_top - SOIL_DROP, trunk_top + crown * 0.5), 0.035, OAK_SHADE, sides=6)
    for index, (x, y, share, radius) in enumerate(CANOPY):
        centre_z = trunk_top + crown + (spec.height - trunk_top - 2 * crown) * share - (crown - radius) * 0.3
        blob(body, (x, y, centre_z), radius, LEAF_LIGHT if index % 2 else LEAF, (1.0, 1.0, 0.85))


def build_cactus(spec: ItemSpec, parts: ItemParts) -> None:
    """A column cactus with two arms in a small square pot."""
    body = parts.body
    pot_top = _square_pot(body, CACTUS_POT)
    cylinder(body, 0, 0, (pot_top - SOIL_DROP, spec.height), 0.075, LEAF, sides=8, top_radius=0.06)
    column = spec.height - pot_top
    for side, share in ((1, 0.35), (-1, 0.55)):
        z = pot_top + column * share
        box(body, (side * 0.06, -0.035, z), (side * 0.06 + side * 0.09, 0.035, z + 0.06), LEAF_LIGHT)
        cylinder(body, side * 0.15, 0, (z, z + column * 0.3), 0.04, LEAF_LIGHT, sides=6, top_radius=0.032)


def build_vase(spec: ItemSpec, parts: ItemParts) -> None:
    """A tall cream floor vase with dried oak twigs."""
    body = parts.body
    bottom, belly, neck = VASE_SHAPE
    vase_top = spec.height * 0.62
    cylinder(body, 0, 0, (0, vase_top * 0.55), bottom, UPHOLSTERY, sides=10, top_radius=belly)
    cylinder(body, 0, 0, (vase_top * 0.55, vase_top), belly, UPHOLSTERY, sides=10, top_radius=neck)
    for index, lean in enumerate((-0.25, 0.05, 0.3)):
        length = spec.height - vase_top + 0.12 - 0.06 * index
        turned_box(body, (0.012, 0.012, length), (lean * length * 0.5, 0, vase_top - 0.12 + length / 2), (0, lean, index * 1.1), OAK_SHADE)


def build_planter(spec: ItemSpec, parts: ItemParts) -> None:
    """An oak planter box the length of its footprint, long blades up to the item's height."""
    body = parts.body
    half = spec.width / 2 - PLANTER_END_INSET
    half_y = PLANTER_DEPTH / 2
    box(body, (-half, -half_y, 0), (half, half_y, PLANTER_HEIGHT), OAK, CHAMFER, cuts=(round(spec.width) * 2 - 1, 0, 1))
    box(body, (-half + 0.03, -half_y + 0.03, PLANTER_HEIGHT - 0.02), (half - 0.03, half_y - 0.03, PLANTER_HEIGHT + 0.002), FLOOR_SEAM)
    tiles = round(spec.width)
    for tile in range(tiles):
        x = -spec.width / 2 + tile + 0.5
        _blades(body, (x, 0.0), PLANTER_HEIGHT, spec.height - PLANTER_HEIGHT, PLANTER_BLADES_PER_TILE, 0.12)


def build_hanging_plant(spec: ItemSpec, parts: ItemParts) -> None:
    """A square pot on a wall bracket, its top at the item's height, vines trailing below."""
    body = parts.body
    bottom, top, height = HANGING_POT
    pot_top = spec.height - 0.06
    pot_y = -0.04 - top / 2
    box(body, (-0.02, -0.04 - top / 2, pot_top + 0.02), (0.02, 0, pot_top + 0.05), CHARCOAL)
    box(body, (-0.02, -0.02, pot_top - height), (0.02, 0, pot_top + 0.05), CHARCOAL)
    body.add_frustum((bottom, bottom), (top, top), height, POT, Placement((0, pot_y, pot_top - height)), SMALL_CHAMFER)
    blob(body, (0, pot_y, pot_top + 0.02), top * 0.45, LEAF, (1.0, 1.0, 0.6))
    for index, (x, length) in enumerate(VINES):
        color = LEAF_LIGHT if index % 2 else LEAF
        box(body, (x - 0.02, pot_y - top * 0.25, pot_top - length), (x + 0.02, pot_y - top * 0.25 + 0.03, pot_top), color)
        blob(body, (x, pot_y - top * 0.25, pot_top - length), 0.035, color)


def _square_pot(builder: MeshBuilder, shape: tuple[float, float, float]) -> float:
    """A square charcoal pot widening to a chamfered rim, soil just under it, and the rim's height."""
    bottom, top, height = shape
    builder.add_frustum((bottom, bottom), (top, top), height, POT, Placement((0, 0, 0)), CHAMFER)
    builder.add_box((top - 0.05, top - 0.05, 0.02), FLOOR_SEAM, Placement((0, 0, height - 0.03)))
    return height


def _blades(builder: MeshBuilder, centre: tuple[float, float], root_z: float, reach: float, count: int, spread: float) -> None:
    """Long blades fanning out of a clump at `centre`, the tallest `reach` above their roots."""
    for index in range(count):
        turn = index * GOLDEN_ANGLE
        lean = 0.12 + 0.42 * ((index * 7) % count) / count
        length = reach * (0.62 + 0.38 * ((index * 5) % count) / count) / math.cos(lean)
        color = LEAF_LIGHT if index % 3 == 0 else LEAF
        root = (centre[0] + spread * math.cos(turn), centre[1] + spread * math.sin(turn), root_z - SOIL_DROP)
        builder.add_frustum((0.05, 0.014), (0.004, 0.004), length, color, Placement(root, (lean, 0, turn + math.pi / 2)))
