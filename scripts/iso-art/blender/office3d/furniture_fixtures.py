"""Archetypes for the appliances and fixtures: the bin, the fridge, the
water cooler, the floor lamp, and the monitor, mug and coffee machine that
stand on a surface. A screen glows when its variant is on."""

from . import office_palette as colors
from .furniture_parts import ROUND_SIDES
from .furniture_shape import ItemShape
from .meshes import Bevel, MeshBuilder, Placement

BODY_EDGE = Bevel(0.01)
MUG_HEIGHT = 0.1
MUG_RADIUS = 0.042
"""A mug is drawn mug-sized: the manifest's height for it is the 2D sprite's
rising steam, not the cup."""


def _screen_color(shape: ItemShape) -> str:
    return colors.SCREEN_ON if shape.is_on else colors.SCREEN_OFF


def bin_can(shape: ItemShape, builder: MeshBuilder) -> None:
    """A charcoal bin with a lighter rim."""
    radius = min(shape.width, shape.depth) * 0.2
    rim = 0.03
    builder.add_frustum(radius * 0.85, radius, shape.height - rim, ROUND_SIDES, colors.CHARCOAL)
    builder.add_prism(radius * 1.03, rim, ROUND_SIDES, colors.CHARCOAL_LIGHT, Placement((0, 0, shape.height - rim)))


def fridge(shape: ItemShape, builder: MeshBuilder) -> None:
    """A tall off-white fridge, its two doors on the front with charcoal handles."""
    width, depth = shape.width * 0.72, shape.depth * 0.72
    builder.add_box((width, depth, shape.height), colors.OFF_WHITE, Placement((0, 0, shape.height / 2)), BODY_EDGE, cuts=(1, 1, 4))
    split = shape.height * 0.62
    front = -depth / 2 - 0.004
    builder.add_box((width - 0.02, 0.008, 0.012), colors.CHARCOAL_LIGHT, Placement((0, front, split)))
    for z, length in ((split + 0.25, 0.3), (split - 0.3, 0.4)):
        builder.add_box((0.025, 0.03, length), colors.CHARCOAL, Placement((width / 2 - 0.07, front - 0.012, z)))


def water_cooler(shape: ItemShape, builder: MeshBuilder) -> None:
    """An off-white cabinet with two taps under an upturned blue bottle."""
    side = min(shape.width, shape.depth) * 0.34
    cabinet = shape.height * 0.62
    builder.add_box((side, side, cabinet), colors.OFF_WHITE, Placement((0, 0, cabinet / 2)), BODY_EDGE, cuts=(1, 1, 2))
    builder.add_box((side * 0.6, 0.02, 0.1), colors.CHARCOAL_LIGHT, Placement((0, -side / 2 - 0.01, cabinet * 0.72)))
    for x, color in ((-0.04, colors.WATER), (0.04, colors.CORAL)):
        builder.add_box((0.02, 0.03, 0.03), color, Placement((x, -side / 2 - 0.025, cabinet * 0.75)))
    bottle = shape.height - cabinet
    builder.add_frustum(side * 0.2, side * 0.45, bottle * 0.15, 8, colors.WATER, Placement((0, 0, cabinet)))
    builder.add_prism(side * 0.45, bottle * 0.75, 8, colors.WATER, Placement((0, 0, cabinet + bottle * 0.15)))
    builder.add_frustum(side * 0.45, side * 0.3, bottle * 0.1, 8, colors.WATER, Placement((0, 0, cabinet + bottle * 0.9)))


def floor_lamp(shape: ItemShape, builder: MeshBuilder) -> None:
    """A thin charcoal pole on a round foot under a warm conical shade."""
    builder.add_prism(0.14, 0.025, ROUND_SIDES, colors.CHARCOAL)
    shade = 0.26
    builder.add_prism(0.012, shape.height - shade * 0.6, 6, colors.CHARCOAL)
    builder.add_frustum(0.2, 0.12, shade, ROUND_SIDES, colors.MUSTARD, Placement((0, 0, shape.height - shade)))


def monitor(shape: ItemShape, builder: MeshBuilder) -> None:
    """A screen on a stand at the back of its tile, a keyboard in front of it."""
    width = min(shape.width, shape.depth) * 0.62
    screen_height = width * 0.58
    back_y = 0.12
    builder.add_box((0.2, 0.15, 0.015), colors.CHARCOAL, Placement((0, back_y, 0.0075)))
    builder.add_box((0.04, 0.03, shape.height - screen_height * 0.6), colors.CHARCOAL, Placement((0, back_y + 0.03, (shape.height - screen_height * 0.6) / 2)))
    screen_z = shape.height - screen_height / 2
    builder.add_box((width, 0.035, screen_height), colors.CHARCOAL, Placement((0, back_y, screen_z)), Bevel(0.006))
    builder.add_box((width - 0.03, 0.006, screen_height - 0.03), _screen_color(shape), Placement((0, back_y - 0.02, screen_z)))
    builder.add_box((width * 0.75, 0.15, 0.018), colors.OFF_WHITE, Placement((0, -0.2, 0.009)), Bevel(0.004))
    builder.add_box((0.06, 0.09, 0.016), colors.OFF_WHITE, Placement((width * 0.5, -0.2, 0.008)))


def mug(_shape: ItemShape, builder: MeshBuilder) -> None:
    """A coral mug of coffee with a handle."""
    builder.add_frustum(MUG_RADIUS * 0.9, MUG_RADIUS, MUG_HEIGHT, 8, colors.CORAL)
    builder.add_prism(MUG_RADIUS * 0.85, 0.004, 8, colors.COFFEE, Placement((0, 0, MUG_HEIGHT)))
    builder.add_box((0.015, 0.035, 0.05), colors.CORAL, Placement((MUG_RADIUS + 0.012, 0, MUG_HEIGHT * 0.55)))


def coffee_machine(shape: ItemShape, builder: MeshBuilder) -> None:
    """A charcoal espresso machine: a spout over a drip tray, a lit panel when on."""
    width, depth = min(shape.width, shape.depth) * 0.36, min(shape.width, shape.depth) * 0.4
    builder.add_box((width, depth * 0.55, shape.height), colors.CHARCOAL, Placement((0, depth * 0.225, shape.height / 2)), BODY_EDGE, cuts=(0, 0, 2))
    builder.add_box((width, depth, shape.height * 0.18), colors.CHARCOAL, Placement((0, 0, shape.height * 0.91)), BODY_EDGE)
    builder.add_box((width * 0.9, depth * 0.45, 0.03), colors.METAL, Placement((0, -depth * 0.25, 0.015)))
    builder.add_prism(0.02, 0.05, 6, colors.METAL, Placement((0, -depth * 0.25, shape.height * 0.82 - 0.05)))
    builder.add_box((width * 0.5, 0.008, 0.04), _screen_color(shape), Placement((0, -depth / 2 - 0.004, shape.height * 0.91)))
    builder.add_box((width * 0.8, depth * 0.9, 0.012), colors.OFF_WHITE, Placement((0, 0, shape.height + 0.006)))
