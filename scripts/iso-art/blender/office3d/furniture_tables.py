"""Archetypes for the items things stand on: desks, tables and the kitchen
counter. A top spans TABLE_SHARE of the footprint each way, its upper face
at the item's height, so a surface item stands at exactly that height."""

from . import office_palette as colors
from .furniture_parts import ROUND_SIDES, add_corner_legs
from .furniture_shape import TABLE_SHARE, ItemShape
from .meshes import Bevel, MeshBuilder, Placement

TOP_THICKNESS = 0.04
TOP_EDGE = Bevel(0.008)
TOP_CUTS = (5, 2, 0)
FRAME_THICKNESS = 0.05


def _top(builder: MeshBuilder, width: float, depth: float, height: float, color: str) -> None:
    builder.add_box((width, depth, TOP_THICKNESS), color, Placement((0, 0, height - TOP_THICKNESS / 2)), TOP_EDGE, cuts=TOP_CUTS)


def desk(shape: ItemShape, builder: MeshBuilder) -> None:
    """A wooden top on two charcoal side panels, a modesty panel at the back."""
    width, depth = shape.width * TABLE_SHARE, shape.depth * TABLE_SHARE
    _top(builder, width, depth, shape.height, colors.WOOD)
    leg_height = shape.height - TOP_THICKNESS
    for x in (-width / 2 + 0.06, width / 2 - 0.06):
        builder.add_box((FRAME_THICKNESS, depth - 0.08, leg_height), colors.CHARCOAL, Placement((x, 0, leg_height / 2)), cuts=(0, 1, 2))
    modesty = leg_height * 0.45
    builder.add_box((width - 0.17, 0.025, modesty), colors.CHARCOAL, Placement((0, depth / 2 - 0.08, leg_height - modesty / 2)))


def executive_desk(shape: ItemShape, builder: MeshBuilder) -> None:
    """A dark wooden top on two drawer pedestals, closed at the back."""
    width, depth = shape.width * TABLE_SHARE, shape.depth * TABLE_SHARE
    _top(builder, width, depth, shape.height, colors.WOOD_DARK)
    body_height = shape.height - TOP_THICKNESS
    pedestal = width * 0.24
    for side in (-1, 1):
        x = side * (width / 2 - pedestal / 2 - 0.02)
        builder.add_box((pedestal, depth - 0.06, body_height), colors.WOOD_DARK, Placement((x, 0, body_height / 2)), cuts=(1, 1, 2))
        for drawer in range(3):
            z = body_height * (drawer + 0.5) / 3
            builder.add_box((pedestal * 0.5, 0.01, 0.025), colors.CHARCOAL, Placement((x, -(depth - 0.06) / 2 - 0.005, z)))
    builder.add_box((width - 2 * pedestal, 0.03, body_height * 0.7), colors.WOOD_DARK, Placement((0, depth / 2 - 0.05, body_height * 0.65)))


def round_table(shape: ItemShape, builder: MeshBuilder) -> None:
    """A round off-white top on one charcoal column and foot."""
    radius = min(shape.width, shape.depth) * TABLE_SHARE / 2
    builder.add_prism(radius, TOP_THICKNESS, ROUND_SIDES, colors.OFF_WHITE, Placement((0, 0, shape.height - TOP_THICKNESS)))
    builder.add_prism(0.035, shape.height - TOP_THICKNESS, 8, colors.CHARCOAL)
    builder.add_frustum(radius * 0.6, radius * 0.45, 0.03, ROUND_SIDES, colors.CHARCOAL)


def meeting_table(shape: ItemShape, builder: MeshBuilder) -> None:
    """A long wooden top on two charcoal trestles."""
    width, depth = shape.width * TABLE_SHARE, shape.depth * TABLE_SHARE
    _top(builder, width, depth, shape.height, colors.WOOD_LIGHT)
    leg_height = shape.height - TOP_THICKNESS
    for x in (-width / 2 + 0.3, width / 2 - 0.3):
        builder.add_box((FRAME_THICKNESS, depth * 0.7, leg_height), colors.CHARCOAL, Placement((x, 0, leg_height / 2)), cuts=(0, 1, 2))
        builder.add_box((0.08, depth * 0.8, 0.03), colors.CHARCOAL, Placement((x, 0, 0.015)))
    builder.add_box((width - 0.6, 0.04, 0.06), colors.CHARCOAL, Placement((0, 0, leg_height - 0.1)))


def coffee_table(shape: ItemShape, builder: MeshBuilder) -> None:
    """A low wooden top over a shelf, on four charcoal legs."""
    width, depth = shape.width * TABLE_SHARE, shape.depth * 0.6
    _top(builder, width, depth, shape.height, colors.WOOD)
    add_corner_legs(builder, width / 2 - 0.03, depth / 2 - 0.03, shape.height - TOP_THICKNESS, 0.04, colors.CHARCOAL)
    builder.add_box((width - 0.1, depth - 0.1, 0.025), colors.WOOD_DARK, Placement((0, 0, 0.12)))


def kitchen_counter(shape: ItemShape, builder: MeshBuilder) -> None:
    """Teal cabinets under an off-white worktop with a sink and a tap."""
    width, depth = shape.width - 0.04, shape.depth * 0.8
    worktop = 0.04
    body = shape.height - worktop
    builder.add_box((width - 0.04, depth - 0.04, body - 0.08), colors.TEAL, Placement((0, 0.02, 0.08 + (body - 0.08) / 2)), cuts=(3, 1, 2))
    builder.add_box((width - 0.08, depth - 0.1, 0.08), colors.CHARCOAL, Placement((0, 0.04, 0.04)))
    builder.add_box((width, depth, worktop), colors.OFF_WHITE, Placement((0, 0, shape.height - worktop / 2)), TOP_EDGE, cuts=(5, 2, 0))
    doors = max(2, round(shape.width * 2))
    door_width = (width - 0.04) / doors
    for door in range(doors):
        x = -width / 2 + 0.02 + door_width * (door + 0.5)
        builder.add_box((door_width - 0.02, 0.01, body - 0.16), colors.TEAL_DARK, Placement((x, -depth / 2 + 0.015, 0.08 + (body - 0.08) / 2)))
        builder.add_box((0.012, 0.012, 0.12), colors.CHARCOAL, Placement((x + door_width * 0.35 * (1 if door % 2 == 0 else -1), -depth / 2 + 0.005, body - 0.12)))
    sink_x = -width / 2 + 0.22
    builder.add_box((0.3, depth * 0.55, 0.012), colors.METAL, Placement((sink_x, 0, shape.height + 0.006)))
    builder.add_box((0.24, depth * 0.45, 0.006), colors.CHARCOAL_LIGHT, Placement((sink_x, 0, shape.height + 0.013)))
    builder.add_prism(0.015, 0.25, 6, colors.METAL, Placement((sink_x, depth * 0.36, shape.height)))
    builder.add_box((0.02, 0.14, 0.02), colors.METAL, Placement((sink_x, depth * 0.3, shape.height + 0.24)))
