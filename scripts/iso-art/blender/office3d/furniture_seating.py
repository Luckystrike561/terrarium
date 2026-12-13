"""Archetypes for the items a character sits on: office chairs, side chairs,
the sofa, benches and the stool. The seat's upper face is at the item's seat
height and its middle on each footprint tile's centre, where a sitter's
hips go. A backrest rises from the item's backrest base to its height at
the back (+Y), so a sitter faces -Y, the item's front."""

import math

from . import office_palette as colors
from .furniture_parts import ROUND_SIDES, add_corner_legs, add_star_base
from .furniture_shape import ItemShape
from .meshes import Bevel, MeshBuilder, Placement

CUSHION_EDGE = Bevel(0.015)
BACKREST_TILT_RAD = math.radians(8)
SEAT_SHARE = 0.5
"""A one-tile chair's seat spans half its tile: 0.5 m."""


def _seat_height(shape: ItemShape) -> float:
    if shape.seat_height is None:
        raise ValueError(f"{shape.item_id} is seated on but has no seat height")
    return shape.seat_height


def _backrest_base(shape: ItemShape) -> float:
    return shape.backrest_base if shape.backrest_base is not None else _seat_height(shape)


def office_chair(shape: ItemShape, builder: MeshBuilder, upholstery: str, size: float = SEAT_SHARE) -> None:
    """A swivel chair: upholstered seat and tilted backrest on a five-spoke base, with armrests."""
    seat = _seat_height(shape)
    width = min(shape.width, shape.depth) * size
    cushion = 0.08
    add_star_base(builder, width * 0.62, seat - cushion, colors.CHARCOAL)
    builder.add_box((width, width * 0.95, cushion), upholstery, Placement((0, 0.02, seat - cushion / 2)), CUSHION_EDGE)
    back_bottom = _backrest_base(shape) + 0.08
    back_height = shape.height - back_bottom
    back_y = width * 0.5
    builder.add_box(
        (width * 0.92, 0.07, back_height),
        upholstery,
        Placement((0, back_y + math.sin(BACKREST_TILT_RAD) * back_height / 2, back_bottom + back_height / 2), (-BACKREST_TILT_RAD, 0, 0)),
        CUSHION_EDGE,
        cuts=(0, 0, 2),
    )
    builder.add_box((0.06, 0.04, back_bottom - seat + 0.06), colors.CHARCOAL, Placement((0, back_y - 0.02, seat + (back_bottom - seat) / 2)))
    for side in (-1, 1):
        x = side * (width / 2 + 0.02)
        builder.add_box((0.03, 0.03, 0.2), colors.CHARCOAL, Placement((x, 0.06, seat + 0.08)))
        builder.add_box((0.05, width * 0.55, 0.03), colors.CHARCOAL, Placement((x, 0.02, seat + 0.19)))


def side_chair(shape: ItemShape, builder: MeshBuilder) -> None:
    """A wooden chair with a coral seat cushion and a railed back."""
    seat = _seat_height(shape)
    width = min(shape.width, shape.depth) * SEAT_SHARE * 0.9
    frame = seat - 0.03
    add_corner_legs(builder, width / 2, width / 2, frame - 0.03, 0.035, colors.WOOD)
    builder.add_box((width, width, 0.03), colors.WOOD, Placement((0, 0, frame - 0.015)))
    builder.add_box((width - 0.04, width - 0.04, 0.03), colors.CORAL, Placement((0, -0.005, seat - 0.015)), CUSHION_EDGE)
    post_height = shape.height - frame
    for side in (-1, 1):
        builder.add_box((0.035, 0.035, post_height), colors.WOOD, Placement((side * (width / 2 - 0.0175), width / 2 - 0.0175, frame + post_height / 2)))
    for rail_z in (shape.height - 0.06, _backrest_base(shape) + (shape.height - _backrest_base(shape)) * 0.45):
        builder.add_box((width - 0.03, 0.025, 0.07), colors.WOOD, Placement((0, width / 2 - 0.0175, rail_z)))


def sofa(shape: ItemShape, builder: MeshBuilder) -> None:
    """A teal sofa, one seat cushion per footprint tile, a coral cushion at each end."""
    seat = _seat_height(shape)
    width, depth = shape.width - 0.08, shape.depth * 0.85
    arm = 0.14
    back = 0.2
    cushion = 0.14
    base_top = seat - cushion
    add_corner_legs(builder, width / 2 - 0.02, depth / 2 - 0.02, 0.06, 0.05, colors.CHARCOAL)
    builder.add_box((width, depth, base_top - 0.06), colors.TEAL_DARK, Placement((0, 0, 0.06 + (base_top - 0.06) / 2)), cuts=(3, 1, 0))
    tiles = round(shape.width)
    inner = width - 2 * arm
    for tile in range(tiles):
        x = -inner / 2 + inner * (tile + 0.5) / tiles
        builder.add_box((inner / tiles - 0.02, depth - back, cushion), colors.TEAL, Placement((x, -back / 2, seat - cushion / 2)), CUSHION_EDGE, cuts=(1, 1, 0))
    builder.add_box((inner, back, shape.height - base_top), colors.TEAL, Placement((0, depth / 2 - back / 2, (shape.height + base_top) / 2)), CUSHION_EDGE, cuts=(3, 0, 1))
    arm_top = seat + 0.18
    for side in (-1, 1):
        builder.add_box((arm, depth, arm_top - 0.06), colors.TEAL_DARK, Placement((side * (width / 2 - arm / 2), 0, 0.06 + (arm_top - 0.06) / 2)), CUSHION_EDGE)
        builder.add_box((0.28, 0.1, 0.26), colors.CORAL, Placement((side * (inner / 2 - 0.17), depth / 2 - back - 0.04, seat + 0.13), (-0.25, 0, side * 0.2)), CUSHION_EDGE)


def bench(shape: ItemShape, builder: MeshBuilder, cushion: str | None) -> None:
    """A bench at seat height: wooden slats, or a wooden frame under a cushion."""
    seat = _seat_height(shape)
    width, depth = shape.width - 0.2, shape.depth * 0.42
    frame_top = seat - (0.05 if cushion else 0.0)
    for side in (-1, 1):
        x = side * (width / 2 - 0.12)
        builder.add_box((0.05, depth - 0.04, frame_top - 0.03), colors.CHARCOAL, Placement((x, 0, (frame_top - 0.03) / 2)))
    if cushion is not None:
        builder.add_box((width, depth, 0.03), colors.WOOD, Placement((0, 0, frame_top - 0.015)))
        builder.add_box((width - 0.03, depth - 0.03, 0.05), cushion, Placement((0, 0, seat - 0.025)), CUSHION_EDGE, cuts=(3, 0, 0))
        return
    slats = 3
    for slat in range(slats):
        y = -depth / 2 + depth * (slat + 0.5) / slats
        builder.add_box((width, depth / slats - 0.015, 0.03), colors.WOOD, Placement((0, y, seat - 0.015)), cuts=(3, 0, 0))


def stool(shape: ItemShape, builder: MeshBuilder) -> None:
    """A round wooden seat on four charcoal legs joined by a foot rail."""
    seat = _seat_height(shape)
    radius = min(shape.width, shape.depth) * 0.19
    builder.add_prism(radius, 0.04, ROUND_SIDES, colors.WOOD, Placement((0, 0, seat - 0.04)))
    leg = radius * 0.7
    add_corner_legs(builder, leg, leg, seat - 0.04, 0.03, colors.CHARCOAL)
    for angle in (0.0, math.pi / 2):
        builder.add_box((2 * leg, 0.02, 0.02), colors.CHARCOAL, Placement((0, 0, 0.14), (0, 0, angle)))
