"""Chairs, sofas, benches and a stool: the seat top at the item's seat height, the backrest at the back."""

import math

from modelling.items import ItemSpec
from modelling.model import Model

INSET = 0.04
# The seated worker's knees hang this far in front of the tile centre, so seats and sofa cushions stop about there.
SEAT_FRONT = -0.3
SWIVEL_SPOKES = 5
SPOKE_LENGTH = 0.34
SPOKE_HALF_WIDTH = 0.028
CASTER_RADIUS = 0.035


def _swivel_base(model: Model, seat: float, spoke_length: float, spoke_color: str) -> None:
    """A star of spokes with casters and a gas-lift column up to the underside of the seat."""
    for k in range(SWIVEL_SPOKES):
        angle = math.pi / 2 + k * 2 * math.pi / SWIVEL_SPOKES
        c, s = math.cos(angle), math.sin(angle)
        outline = [(c * u - s * v, s * u + c * v) for u, v in (
            (0.0, -SPOKE_HALF_WIDTH),
            (spoke_length, -SPOKE_HALF_WIDTH),
            (spoke_length, SPOKE_HALF_WIDTH),
            (0.0, SPOKE_HALF_WIDTH),
        )]
        model.prism(outline, CASTER_RADIUS * 1.6, CASTER_RADIUS * 1.6 + 0.035, spoke_color)
        model.cylinder((c * (spoke_length - 0.03), s * (spoke_length - 0.03)), 0.0, CASTER_RADIUS * 1.6, CASTER_RADIUS, "charcoal", 8)
    model.cylinder((0.0, 0.0), 0.1, seat - 0.07, 0.04, "metal_dark")
    model.frustum((0.0, 0.0), 0.08, 0.14, 0.07, 0.04, "metal", 10)


def cushioned_chair(model: Model, spec: ItemSpec) -> None:
    seat = spec.seat_height
    top = spec.height
    half = spec.width / 2 - INSET - 0.02
    _swivel_base(model, seat, SPOKE_LENGTH, "metal")
    model.box((-half + 0.03, -0.26, seat - 0.075), (half - 0.03, 0.22, seat - 0.04), "charcoal")
    model.box((-half, SEAT_FRONT, seat - 0.075), (half, 0.24, seat), "coral")
    model.box((-0.03, 0.22, seat - 0.06), (0.03, 0.3, seat + 0.2), "metal_dark")
    model.box((-half + 0.01, 0.24, seat + 0.1), (half - 0.01, 0.34, top), "coral")
    for side in (-1, 1):
        x = side * (half + 0.01)
        model.box((x - 0.025, 0.0, seat + 0.0), (x + 0.025, 0.06, seat + 0.2), "charcoal")
        model.box((x - 0.035, -0.12, seat + 0.2), (x + 0.035, 0.24, seat + 0.25), "charcoal")


def wooden_chair(model: Model, spec: ItemSpec) -> None:
    seat = spec.seat_height
    top = spec.height
    half = spec.width / 2 - INSET - 0.12
    front, back = SEAT_FRONT + 0.05, 0.31
    post = 0.055
    plank = 0.04
    for x in (-half, half):
        model.box((x - post / 2, front, 0.0), (x + post / 2, front + post, seat - plank), "wood_dark")
        model.box((x - post / 2, back - post, 0.0), (x + post / 2, back, top), "wood_dark")
    model.box((-half - 0.03, front, seat - plank - 0.02), (half + 0.03, back - post + 0.02, seat - 0.03), "wood")
    model.box((-half - 0.05, front - 0.04, seat - 0.04), (half + 0.05, back - post + 0.03, seat), "coral")
    for z0, z1 in ((seat + 0.1, seat + 0.17), (seat + 0.26, seat + 0.33)):
        model.box((-half + post / 2, back - 0.035, z0), (half - post / 2, back - 0.015, z1), "wood")
    model.box((-half + post / 2, back - post, top - 0.09), (half - post / 2, back, top), "wood")
    model.box((-half + post / 2, front + 0.02, 0.17), (half - post / 2, front + 0.05, 0.2), "wood_dark")


def sofa(model: Model, spec: ItemSpec) -> None:
    seat = spec.seat_height
    top = spec.height
    half_width = spec.width / 2 - INSET
    half_depth = spec.depth / 2 - INSET
    arm = 0.16
    inner = half_width - arm
    foot = 0.07
    for x in (-half_width + 0.04, half_width - 0.04):
        for y in (-half_depth + 0.1, half_depth - 0.06):
            model.box((x - 0.035, y - 0.035, 0.0), (x + 0.035, y + 0.035, foot), "wood_dark")
    model.box((-half_width, -0.28, foot), (half_width, half_depth, 0.16), "teal_dark")
    for center in (-0.5, 0.5):
        model.box((center - inner / 2 + 0.01, SEAT_FRONT - 0.04, 0.14), (center + inner / 2 - 0.01, 0.26, seat), "teal")
        model.box((center - inner / 2 + 0.02, 0.2, seat), (center + inner / 2 - 0.02, 0.34, seat + 0.38), "teal_light")
    model.box((-inner, 0.32, 0.14), (inner, half_depth, top - 0.09), "teal_dark")
    model.box((-half_width, 0.3, 0.14), (half_width, half_depth, top - 0.04), "teal_dark")
    model.box((-half_width, 0.3, top - 0.04), (half_width, half_depth, top), "teal")
    for side in (-1, 1):
        outer = side * half_width
        edge = side * (half_width - arm)
        low, high = sorted((outer, edge))
        model.box((low, -0.4, foot), (high, half_depth, 0.46), "teal_dark")
        model.box((low - 0.0, -0.4, 0.46), (high, half_depth - 0.12, 0.54), "teal")


def cushioned_bench(model: Model, spec: ItemSpec) -> None:
    seat = spec.seat_height
    half_width = spec.width / 2 - INSET
    front, back = -0.3, 0.3
    leg = 0.06
    for x in (-half_width + 0.07, half_width - 0.07):
        for y in (front + 0.08, back - 0.08):
            model.box((x - leg / 2, y - leg / 2, 0.0), (x + leg / 2, y + leg / 2, seat - 0.13), "metal_dark")
    model.box((-half_width + 0.04, front + 0.03, seat - 0.13), (half_width - 0.04, back - 0.03, seat - 0.1), "wood_dark")
    for center in (-0.5, 0.5):
        model.box((center - 0.49, front, seat - 0.1), (center + 0.49, back, seat), "mustard")


def wooden_bench(model: Model, spec: ItemSpec) -> None:
    seat = spec.seat_height
    half_width = spec.width / 2 - INSET
    front, back = -0.3, 0.3
    plank = 0.05
    slats = 3
    gap = 0.035
    slat_depth = (back - front - gap * (slats - 1)) / slats
    for k in range(slats):
        y0 = front + k * (slat_depth + gap)
        model.box((-half_width, y0, seat - plank), (half_width, y0 + slat_depth, seat), "wood")
    leg = 0.07
    for side in (-1, 1):
        x = side * (half_width - 0.12)
        for y in (front + 0.07, back - 0.07):
            model.box((x - leg / 2, y - leg / 2, 0.0), (x + leg / 2, y + leg / 2, seat - plank), "wood_dark")
        model.box((x - 0.025, front + 0.07, 0.1), (x + 0.025, back - 0.07, 0.15), "wood_dark")
    model.box((-half_width + 0.12, -0.02, seat - plank - 0.06), (half_width - 0.12, 0.02, seat - plank), "wood_dark")
    model.box((-half_width + 0.12, -0.02, 0.1), (half_width - 0.12, 0.02, 0.14), "wood_dark")


def exec_chair(model: Model, spec: ItemSpec) -> None:
    seat = spec.seat_height
    top = spec.height
    half = spec.width / 2 - INSET - 0.04
    _swivel_base(model, seat, SPOKE_LENGTH + 0.04, "metal_dark")
    model.box((-half + 0.04, -0.26, seat - 0.085), (half - 0.04, 0.24, seat - 0.045), "metal_dark")
    model.box((-half, SEAT_FRONT, seat - 0.09), (half, 0.26, seat), "charcoal")
    model.box((-0.04, 0.22, seat - 0.06), (0.04, 0.3, seat + 0.25), "metal_dark")
    model.box((-half, 0.22, seat + 0.1), (half, 0.34, seat + 0.5), "charcoal")
    model.box((-half - 0.015, 0.2, seat + 0.5), (half + 0.015, 0.36, seat + 0.62), "black")
    model.box((-half + 0.04, 0.22, seat + 0.62), (half - 0.04, 0.34, top - 0.03), "charcoal")
    model.box((-half + 0.04, 0.2, top - 0.03), (half - 0.04, 0.36, top), "wood")
    for side in (-1, 1):
        x = side * (half + 0.03)
        model.box((x - 0.025, 0.02, seat), (x + 0.025, 0.08, seat + 0.2), "metal_dark")
        model.box((x - 0.04, -0.14, seat + 0.2), (x + 0.04, 0.26, seat + 0.25), "wood")


def stool(model: Model, spec: ItemSpec) -> None:
    seat = spec.seat_height
    radius = 0.22
    leg_offset = 0.15
    reach = leg_offset - 0.03
    for sx in (-1, 1):
        for sy in (-1, 1):
            model.cylinder((sx * leg_offset, sy * leg_offset), 0.0, seat - 0.07, 0.025, "metal", 8)
    for z in (0.11,):
        for s in (-1, 1):
            model.box((-reach, s * leg_offset - 0.015, z), (reach, s * leg_offset + 0.015, z + 0.03), "metal")
            model.box((s * leg_offset - 0.015, -reach, z), (s * leg_offset + 0.015, reach, z + 0.03), "metal")
    model.cylinder((0.0, 0.0), seat - 0.07, seat - 0.04, radius - 0.03, "wood_dark")
    model.cylinder((0.0, 0.0), seat - 0.04, seat, radius, "teal")


BUILDERS = {
    "CUSHIONED_CHAIR": cushioned_chair,
    "WOODEN_CHAIR": wooden_chair,
    "SOFA": sofa,
    "CUSHIONED_BENCH": cushioned_bench,
    "WOODEN_BENCH": wooden_bench,
    "EXEC_CHAIR": exec_chair,
    "STOOL": stool,
}
