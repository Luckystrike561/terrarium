"""Chairs, the sofa, benches and the stool. Every seat's top surface is the
item's seat height, centred on its footprint tile, where the scene seats a
sitter, and backs rise from the back-from height at the +Y side."""

import math

from ..meshes import Bevel
from ..palette import CHARCOAL, CHARCOAL_DARK, CORAL, STEEL, TEAL, TEAL_DARK, WOOD, WOOD_DARK
from .shapes import box, cylinder, turned_box
from .spec import ItemParts, ItemSpec

CUSHION = Bevel(0.02, 2)
SOFT = Bevel(0.01)

SPOKES = 5
SPOKE_LENGTH = 0.3
SPOKE_SIZE = (0.04, 0.03)
COLUMN_RADIUS = 0.025
SEAT_SIZE = (0.48, 0.46)
SEAT_THICKNESS = 0.08
SEAT_SETBACK = 0.02
BACK_THICKNESS = 0.06
BACK_GAP = 0.12
ARM_HEIGHT = 0.2
ARM_SIZE = (0.04, 0.26)

WOODEN_SEAT_SIZE = (0.44, 0.42)
WOODEN_LEG = 0.035
BOARD_THICKNESS = 0.035
PAD_THICKNESS = 0.025
RAIL_HEIGHT = 0.06

SOFA_END_INSET = 0.04
SOFA_FRONT_INSET = 0.08
SOFA_BACK_INSET = 0.04
SOFA_FEET = 0.08
SOFA_ARM_WIDTH = 0.14
SOFA_BACK_DEPTH = 0.2
SEAT_CUSHION_THICKNESS = 0.14

BENCH_END_INSET = 0.12
BENCH_DEPTH = 0.42
BENCH_TOP_THICKNESS = 0.07
BENCH_LEG = 0.04
SLATS = 3
SLAT_GAP = 0.02

STOOL_SEAT_RADIUS = 0.18
STOOL_SEAT_THICKNESS = 0.06
STOOL_BASE_RADIUS = 0.2
FOOTRING_HEIGHT = 0.18
FOOTRING_RADIUS = 0.15


def build_task_chair(spec: ItemSpec, parts: ItemParts) -> None:
    """A swivel chair in teal on a five-spoke charcoal base, with armrests."""
    _swivel_chair(spec, parts, upholstery=TEAL, back_width=0.44)


def build_executive_chair(spec: ItemSpec, parts: ItemParts) -> None:
    """The swivel chair in charcoal leather, its back wide and up to the head."""
    _swivel_chair(spec, parts, upholstery=CHARCOAL_DARK, back_width=0.5)


def _swivel_chair(spec: ItemSpec, parts: ItemParts, upholstery: str, back_width: float) -> None:
    seat, back_from = _seat_heights(spec)
    body = parts.body
    for index in range(SPOKES):
        angle = 2 * math.pi * index / SPOKES + math.pi / 2
        reach = SPOKE_LENGTH / 2
        turned_box(body, (SPOKE_LENGTH, *SPOKE_SIZE), (reach * math.cos(angle), reach * math.sin(angle), 0.04), (0, 0, angle), CHARCOAL)
    cylinder(body, 0, 0, (0.03, seat - SEAT_THICKNESS), COLUMN_RADIUS, STEEL, sides=8)
    half_x, half_y = SEAT_SIZE[0] / 2, SEAT_SIZE[1] / 2
    box(body, (-half_x, -half_y + SEAT_SETBACK, seat - SEAT_THICKNESS), (half_x, half_y + SEAT_SETBACK, seat), upholstery, CUSHION)
    back_y = half_y + SEAT_SETBACK
    box(body, (-back_width / 2, back_y - BACK_THICKNESS, back_from + BACK_GAP), (back_width / 2, back_y, spec.height), upholstery, CUSHION)
    box(body, (-0.03, back_y - 0.03, seat - SEAT_THICKNESS), (0.03, back_y, back_from + BACK_GAP + 0.05), CHARCOAL)
    for side in (-1, 1):
        x = side * (half_x + ARM_SIZE[0] / 2)
        box(body, (x - 0.015, 0.02, seat - 0.02), (x + 0.015, 0.06, seat + ARM_HEIGHT), CHARCOAL)
        box(body, (x - ARM_SIZE[0] / 2, -ARM_SIZE[1] / 2 + 0.04, seat + ARM_HEIGHT), (x + ARM_SIZE[0] / 2, ARM_SIZE[1] / 2 + 0.04, seat + ARM_HEIGHT + 0.03), CHARCOAL)


def build_wooden_chair(spec: ItemSpec, parts: ItemParts) -> None:
    """Four wooden legs, a board seat with a coral pad, a railed back."""
    seat, back_from = _seat_heights(spec)
    body = parts.body
    half_x, half_y = WOODEN_SEAT_SIZE[0] / 2, WOODEN_SEAT_SIZE[1] / 2
    board_top = seat - PAD_THICKNESS
    for x in (-half_x, half_x - WOODEN_LEG):
        for y in (-half_y, half_y - WOODEN_LEG):
            top = spec.height if y > 0 else board_top - BOARD_THICKNESS
            box(body, (x, y, 0), (x + WOODEN_LEG, y + WOODEN_LEG, top), WOOD_DARK)
    box(body, (-half_x, -half_y, board_top - BOARD_THICKNESS), (half_x, half_y, board_top), WOOD, SOFT)
    box(body, (-half_x + 0.03, -half_y + 0.03, board_top), (half_x - 0.03, half_y - 0.05, seat), CORAL, SOFT)
    rail_y = half_y - WOODEN_LEG
    for z in (back_from + (spec.height - back_from) * 0.45, spec.height - RAIL_HEIGHT):
        box(body, (-half_x + WOODEN_LEG, rail_y, z), (half_x - WOODEN_LEG, rail_y + WOODEN_LEG, z + RAIL_HEIGHT), WOOD)


def build_sofa(spec: ItemSpec, parts: ItemParts) -> None:
    """A teal sofa: a cushion over every seat tile, a back cushion and two arms on charcoal feet."""
    seat, back_from = _seat_heights(spec)
    body = parts.body
    half = spec.width / 2 - SOFA_END_INSET
    front, back = -spec.depth / 2 + SOFA_FRONT_INSET, spec.depth / 2 - SOFA_BACK_INSET
    base_top = seat - SEAT_CUSHION_THICKNESS
    for x in (-half + 0.05, half - 0.1):
        for y in (front + 0.05, back - 0.1):
            box(body, (x, y, 0), (x + 0.05, y + 0.05, SOFA_FEET), CHARCOAL)
    box(body, (-half, front, SOFA_FEET), (half, back, base_top), TEAL_DARK, SOFT, cuts=(round(spec.width) * 2 - 1, 1, 0))
    box(body, (-half, back - SOFA_BACK_DEPTH, base_top), (half, back, spec.height), TEAL_DARK, CUSHION, cuts=(round(spec.width) * 2 - 1, 0, 1))
    inner = half - SOFA_ARM_WIDTH
    seats = round(spec.width)
    cushion_width = 2 * inner / seats
    for index in range(seats):
        x0 = -inner + index * cushion_width
        box(body, (x0 + 0.01, front + 0.02, base_top), (x0 + cushion_width - 0.01, back - SOFA_BACK_DEPTH, seat), TEAL, CUSHION)
    for x0 in (-half, half - SOFA_ARM_WIDTH):
        box(body, (x0, front, base_top), (x0 + SOFA_ARM_WIDTH, back, back_from + ARM_HEIGHT), TEAL_DARK, CUSHION)


def build_upholstered_bench(spec: ItemSpec, parts: ItemParts) -> None:
    """A coral cushioned top the whole length of the footprint, on charcoal legs."""
    seat, _ = _seat_heights(spec)
    half_x, half_y = spec.width / 2 - BENCH_END_INSET, BENCH_DEPTH / 2
    body = parts.body
    box(body, (-half_x, -half_y, seat - BENCH_TOP_THICKNESS), (half_x, half_y, seat), CORAL, CUSHION, cuts=(round(spec.width) * 2 - 1, 0, 0))
    for x in (-half_x + 0.04, half_x - 0.04 - BENCH_LEG):
        for y in (-half_y + 0.04, half_y - 0.04 - BENCH_LEG):
            box(body, (x, y, 0), (x + BENCH_LEG, y + BENCH_LEG, seat - BENCH_TOP_THICKNESS), CHARCOAL)



def build_wooden_bench(spec: ItemSpec, parts: ItemParts) -> None:
    """Wooden slats on two trestles."""
    seat, _ = _seat_heights(spec)
    half_x, half_y = spec.width / 2 - BENCH_END_INSET, BENCH_DEPTH / 2
    body = parts.body
    slat_depth = (BENCH_DEPTH - (SLATS - 1) * SLAT_GAP) / SLATS
    for index in range(SLATS):
        y0 = -half_y + index * (slat_depth + SLAT_GAP)
        box(body, (-half_x, y0, seat - BOARD_THICKNESS), (half_x, y0 + slat_depth, seat), WOOD, SOFT)
    for x in (-half_x + 0.12, half_x - 0.12 - 0.05):
        box(body, (x, -half_y + 0.03, 0), (x + 0.05, half_y - 0.03, seat - BOARD_THICKNESS), WOOD_DARK)


def build_stool(spec: ItemSpec, parts: ItemParts) -> None:
    """A round coral seat on a steel column, with a footring, over a charcoal base."""
    seat, _ = _seat_heights(spec)
    body = parts.body
    cylinder(body, 0, 0, (0, 0.03), STOOL_BASE_RADIUS, CHARCOAL, sides=16)
    cylinder(body, 0, 0, (0.03, seat - STOOL_SEAT_THICKNESS), COLUMN_RADIUS, STEEL, sides=8)
    cylinder(body, 0, 0, (FOOTRING_HEIGHT, FOOTRING_HEIGHT + 0.02), FOOTRING_RADIUS, STEEL, sides=16)
    cylinder(body, 0, 0, (seat - STOOL_SEAT_THICKNESS, seat), STOOL_SEAT_RADIUS, CORAL, sides=16)


def _seat_heights(spec: ItemSpec) -> tuple[float, float]:
    if spec.seat is None or spec.back_from is None:
        raise ValueError(f"{spec.item.id} is built as a seat but the manifest gives it no seat height")
    return spec.seat, spec.back_from
