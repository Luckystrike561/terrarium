"""Chairs, the sofa, benches and the stool in direction B. Every seat's top
surface is the item's seat height, where the office seats a sitter.

A chair drawn up to a desk (the task chair, the executive chair, the
wooden chair) stands SEAT_PULL toward the desk it faces, its seat's front
edge SEAT_GAP short of the desk's: the seat rule puts the seat at its
tile's centre, and a chair there would leave its sitter 0.37 m short of
the keyboard. The sofa, the benches and the stool keep their seats on
their tiles' centres, where their sitters type on a laptop on their lap."""

import math

from ..ergonomics import SEAT_DEPTH, SEAT_PULL, SEAT_WIDTH
from ..meshes import Placement
from ..palette import ACCENT_CHAIR, CHARCOAL, OAK, OAK_SHADE, PANEL, PANEL_LIGHT, UPHOLSTERY
from .shapes import CHAMFER, FINE_CHAMFER, SMALL_CHAMFER, box, cylinder
from .spec import ItemParts, ItemSpec

SEAT_CUSHION = 0.075
BACK_RISE = 0.09
"""A swivel chair's back starts this far above its seat."""
BACK_LEAN = -0.1
SPOKES = 5
SPOKE_LENGTH = 0.3
HUB_HEIGHT = 0.09
CASTER_RADIUS = 0.028
ARM_RISE = 0.19

WOODEN_SEAT = (0.44, 0.42)
WOODEN_LEG = 0.035
BOARD_THICKNESS = 0.03
PAD_THICKNESS = 0.025
RAIL_HEIGHT = 0.05

SOFA_END_INSET = 0.04
SOFA_FRONT = -0.42
SOFA_BACK = 0.46
SOFA_BACK_DEPTH = 0.2
SOFA_FEET = 0.08
SOFA_ARM_WIDTH = 0.14
SOFA_ARM_RISE = 0.2
SOFA_CUSHION = 0.14

BENCH_END_INSET = 0.12
BENCH_DEPTH = 0.42
BENCH_TOP = 0.07
BENCH_LEG = 0.04
SLATS = 3
SLAT_GAP = 0.02

STOOL_SEAT_RADIUS = 0.18
STOOL_CUSHION = 0.06
STOOL_BASE_RADIUS = 0.2
FOOTRING_HEIGHT = 0.18
FOOTRING_RADIUS = 0.15
COLUMN_RADIUS = 0.03


def build_task_chair(spec: ItemSpec, parts: ItemParts) -> None:
    """A swivel chair in cream upholstery on a charcoal five-spoke base, with armrests."""
    _swivel_chair(spec, parts, UPHOLSTERY, back_width=0.44)


def build_executive_chair(spec: ItemSpec, parts: ItemParts) -> None:
    """The swivel chair in the accent chair's red, its back wide and up to the head."""
    _swivel_chair(spec, parts, ACCENT_CHAIR, back_width=0.5)


def _swivel_chair(spec: ItemSpec, parts: ItemParts, upholstery: str, back_width: float) -> None:
    seat, _ = _seat_heights(spec)
    seat_y = -SEAT_PULL
    body = parts.body
    body.add_box((SEAT_WIDTH, SEAT_DEPTH, SEAT_CUSHION), upholstery, _at(0, seat_y, seat - SEAT_CUSHION / 2), CHAMFER, cuts=(2, 2, 0))
    back_bottom = seat + BACK_RISE
    back_y = seat_y + SEAT_DEPTH / 2 + 0.02
    body.add_frustum((back_width, 0.07), (back_width - 0.04, 0.06), spec.height - back_bottom, upholstery, _at(0, back_y, back_bottom, (BACK_LEAN, 0, 0)), CHAMFER)
    body.add_box((0.05, 0.04, BACK_RISE + 0.12), CHARCOAL, _at(0, back_y + 0.03, seat), SMALL_CHAMFER)
    body.add_box((0.05, 0.22, 0.03), CHARCOAL, _at(0, back_y - 0.08, seat - SEAT_CUSHION - 0.02))
    for side in (-1, 1):
        x = side * (SEAT_WIDTH / 2 + 0.02)
        pad_z = seat + ARM_RISE
        body.add_box((0.03, 0.03, ARM_RISE + 0.06), CHARCOAL, _at(x, seat_y + 0.06, (pad_z + seat - 0.06) / 2))
        body.add_box((0.055, 0.24, 0.03), CHARCOAL, _at(x, seat_y + 0.03, pad_z), SMALL_CHAMFER)
    seat_bottom = seat - SEAT_CUSHION
    cylinder(body, 0, seat_y, (HUB_HEIGHT, seat_bottom), COLUMN_RADIUS, CHARCOAL, sides=8)
    cylinder(body, 0, seat_y, (HUB_HEIGHT - 0.015, HUB_HEIGHT + 0.035), 0.05, CHARCOAL, sides=8)
    for index in range(SPOKES):
        angle = 2 * math.pi * index / SPOKES + math.pi / 2
        dx, dy = math.cos(angle), math.sin(angle)
        body.add_box((SPOKE_LENGTH, 0.045, 0.03), CHARCOAL, _at(dx * SPOKE_LENGTH / 2, seat_y + dy * SPOKE_LENGTH / 2, HUB_HEIGHT, (0, 0, angle)))
        body.add_ico(CASTER_RADIUS, CHARCOAL, _at(dx * SPOKE_LENGTH, seat_y + dy * SPOKE_LENGTH, CASTER_RADIUS))


def build_wooden_chair(spec: ItemSpec, parts: ItemParts) -> None:
    """Four oak legs, an oak seat with a cream pad and a railed back, drawn up to the table it faces."""
    seat, back_from = _seat_heights(spec)
    body = parts.body
    half_x, half_y = WOODEN_SEAT[0] / 2, WOODEN_SEAT[1] / 2
    y0 = -SEAT_PULL
    board_top = seat - PAD_THICKNESS
    for x in (-half_x, half_x - WOODEN_LEG):
        for y in (-half_y, half_y - WOODEN_LEG):
            top = spec.height if y > 0 else board_top - BOARD_THICKNESS
            box(body, (x, y0 + y, 0), (x + WOODEN_LEG, y0 + y + WOODEN_LEG, top), OAK_SHADE)
    box(body, (-half_x, y0 - half_y, board_top - BOARD_THICKNESS), (half_x, y0 + half_y, board_top), OAK, SMALL_CHAMFER)
    box(body, (-half_x + 0.03, y0 - half_y + 0.03, board_top), (half_x - 0.03, y0 + half_y - 0.05, seat), UPHOLSTERY, CHAMFER)
    rail_y = y0 + half_y - WOODEN_LEG
    for z in (back_from + (spec.height - back_from) * 0.45, spec.height - RAIL_HEIGHT):
        box(body, (-half_x + WOODEN_LEG, rail_y, z), (half_x - WOODEN_LEG, rail_y + WOODEN_LEG, z + RAIL_HEIGHT), OAK, FINE_CHAMFER)


def build_sofa(spec: ItemSpec, parts: ItemParts) -> None:
    """A grey sofa: a cushion over every seat tile, centred on the tile's
    seat point, a back cushion and two arms on a grey base and charcoal feet."""
    seat, back_from = _seat_heights(spec)
    body = parts.body
    half = spec.width / 2 - SOFA_END_INSET
    base_top = seat - SOFA_CUSHION
    for x in (-half + 0.05, half - 0.1):
        for y in (SOFA_FRONT + 0.05, SOFA_BACK - 0.1):
            box(body, (x, y, 0), (x + 0.05, y + 0.05, SOFA_FEET), CHARCOAL)
    tiles = round(spec.width)
    box(body, (-half, SOFA_FRONT, SOFA_FEET), (half, SOFA_BACK, base_top), PANEL, SMALL_CHAMFER, cuts=(tiles * 2 - 1, 1, 0))
    back_front = SOFA_BACK - SOFA_BACK_DEPTH
    box(body, (-half, back_front, base_top), (half, SOFA_BACK, spec.height), PANEL, CHAMFER, cuts=(tiles * 2 - 1, 0, 1))
    inner = half - SOFA_ARM_WIDTH
    cushion_width = 2 * inner / tiles
    for index in range(tiles):
        x0 = -inner + index * cushion_width
        box(body, (x0 + 0.01, SOFA_FRONT + 0.02, base_top), (x0 + cushion_width - 0.01, back_front, seat), PANEL_LIGHT, CHAMFER, cuts=(1, 1, 0))
    for x0 in (-half, half - SOFA_ARM_WIDTH):
        box(body, (x0, SOFA_FRONT, base_top), (x0 + SOFA_ARM_WIDTH, SOFA_BACK, back_from + SOFA_ARM_RISE), PANEL, CHAMFER)


def build_upholstered_bench(spec: ItemSpec, parts: ItemParts) -> None:
    """A red cushioned top the length of the footprint, on charcoal legs."""
    seat, _ = _seat_heights(spec)
    half_x, half_y = spec.width / 2 - BENCH_END_INSET, BENCH_DEPTH / 2
    body = parts.body
    box(body, (-half_x, -half_y, seat - BENCH_TOP), (half_x, half_y, seat), ACCENT_CHAIR, CHAMFER, cuts=(round(spec.width) * 2 - 1, 0, 0))
    for x in (-half_x + 0.04, half_x - 0.04 - BENCH_LEG):
        for y in (-half_y + 0.04, half_y - 0.04 - BENCH_LEG):
            box(body, (x, y, 0), (x + BENCH_LEG, y + BENCH_LEG, seat - BENCH_TOP), CHARCOAL)


def build_wooden_bench(spec: ItemSpec, parts: ItemParts) -> None:
    """Oak slats on two trestles."""
    seat, _ = _seat_heights(spec)
    half_x, half_y = spec.width / 2 - BENCH_END_INSET, BENCH_DEPTH / 2
    body = parts.body
    slat_depth = (BENCH_DEPTH - (SLATS - 1) * SLAT_GAP) / SLATS
    for index in range(SLATS):
        y0 = -half_y + index * (slat_depth + SLAT_GAP)
        box(body, (-half_x, y0, seat - BOARD_THICKNESS), (half_x, y0 + slat_depth, seat), OAK, SMALL_CHAMFER)
    for x in (-half_x + 0.12, half_x - 0.17):
        box(body, (x, -half_y + 0.03, 0), (x + 0.05, half_y - 0.03, seat - BOARD_THICKNESS), OAK_SHADE)


def build_stool(spec: ItemSpec, parts: ItemParts) -> None:
    """A round cream cushion on a charcoal column with a footring, over a charcoal base."""
    seat, _ = _seat_heights(spec)
    body = parts.body
    cylinder(body, 0, 0, (0, 0.03), STOOL_BASE_RADIUS, CHARCOAL, sides=16)
    cylinder(body, 0, 0, (0.03, seat - STOOL_CUSHION), COLUMN_RADIUS, CHARCOAL, sides=8)
    cylinder(body, 0, 0, (FOOTRING_HEIGHT, FOOTRING_HEIGHT + 0.02), FOOTRING_RADIUS, CHARCOAL, sides=16)
    cylinder(body, 0, 0, (seat - STOOL_CUSHION, seat - 0.015), STOOL_SEAT_RADIUS, OAK, sides=16)
    cylinder(body, 0, 0, (seat - 0.015, seat), STOOL_SEAT_RADIUS, UPHOLSTERY, sides=16, top_radius=STOOL_SEAT_RADIUS - 0.015)


def _seat_heights(spec: ItemSpec) -> tuple[float, float]:
    if spec.seat is None or spec.back_from is None:
        raise ValueError(f"{spec.item.id} is built as a seat but the manifest gives it no seat height")
    return spec.seat, spec.back_from


def _at(x: float, y: float, z: float, rotation: tuple[float, float, float] = (0.0, 0.0, 0.0)) -> Placement:
    return Placement((x, y, z), rotation)
