"""Desks, tables and the kitchen counter: a top at the item's height over
panels, legs, a pedestal or a cabinet."""

from ..meshes import Bevel
from ..palette import CHARCOAL, CHARCOAL_DARK, MUSTARD, OFF_WHITE, OFF_WHITE_SHADE, STEEL, WOOD, WOOD_DARK, WOOD_LIGHT
from .shapes import box, cylinder
from .spec import ItemParts, ItemSpec

TOP_THICKNESS = 0.04
TOP_BEVEL = Bevel(0.008)
DESK_END_CLEARANCE = 0.2
"""A desk leaves this much of its footprint clear at each end, so the
two-seat desk of two tiles is 1.6 m long."""
DESK_FRONT_INSET = 0.1
DESK_BACK_INSET = 0.03
PANEL_THICKNESS = 0.05
PANEL_INSET = 0.06
MODESTY_SHARE = 0.5
"""Of the leg room under a desk, the share its modesty panel covers from the top down."""
PEDESTAL_WIDTH = 0.42
DRAWER_COUNT = 3
DRAWER_GAP = 0.012
INLAY_WIDTH = 0.03

TABLE_INSET = 0.12
LEG_SIZE = 0.05
PANEL_LEGS_FROM_WIDTH = 2.5
"""A table at least this long stands on two panels, a shorter one on four legs."""

ROUND_TOP_MARGIN = 0.12
STEM_RADIUS = 0.035
BASE_RADIUS = 0.22
BASE_THICKNESS = 0.03

COUNTER_FRONT_INSET = 0.15
COUNTER_BACK_INSET = 0.02
COUNTER_END_INSET = 0.02
PLINTH_HEIGHT = 0.08
PLINTH_SETBACK = 0.05
DOOR_GAP = 0.01
HANDLE_SIZE = (0.012, 0.02, 0.14)


def build_desk(spec: ItemSpec, parts: ItemParts) -> None:
    """A wood top on charcoal side panels, a modesty panel on the back half."""
    half = spec.width / 2 - DESK_END_CLEARANCE
    front, back = -spec.depth / 2 + DESK_FRONT_INSET, spec.depth / 2 - DESK_BACK_INSET
    under = spec.height - TOP_THICKNESS
    body = parts.body
    box(body, (-half, front, under), (half, back, spec.height), WOOD, TOP_BEVEL)
    for x in (-half + PANEL_INSET, half - PANEL_INSET - PANEL_THICKNESS):
        box(body, (x, front + PANEL_INSET, 0), (x + PANEL_THICKNESS, back - PANEL_INSET, under), CHARCOAL, cuts=(0, 1, 2))
    inner = half - PANEL_INSET - PANEL_THICKNESS
    box(body, (-inner, back - PANEL_INSET - 0.02, under * (1 - MODESTY_SHARE)), (inner, back - PANEL_INSET, under), CHARCOAL)


def build_executive_desk(spec: ItemSpec, parts: ItemParts) -> None:
    """A walnut top with a mustard inlay along the sitter's edge, on two drawer pedestals."""
    half = spec.width / 2 - DESK_END_CLEARANCE
    front, back = -spec.depth / 2 + DESK_FRONT_INSET, spec.depth / 2 - DESK_BACK_INSET
    under = spec.height - TOP_THICKNESS
    body = parts.body
    box(body, (-half, front, under), (half, back, spec.height), WOOD_DARK, TOP_BEVEL)
    box(body, (-half + 0.08, front + 0.05, spec.height), (half - 0.08, front + 0.05 + INLAY_WIDTH, spec.height + 0.002), MUSTARD)
    for x in (-half + PANEL_INSET, half - PANEL_INSET - PEDESTAL_WIDTH):
        box(body, (x, front + PANEL_INSET, 0), (x + PEDESTAL_WIDTH, back - PANEL_INSET, under), CHARCOAL, cuts=(1, 1, 2))
        drawer_height = (under - 2 * DRAWER_GAP) / DRAWER_COUNT
        for index in range(DRAWER_COUNT):
            z = DRAWER_GAP + index * drawer_height
            box(
                body,
                (x + DRAWER_GAP, front + PANEL_INSET - 0.01, z + DRAWER_GAP),
                (x + PEDESTAL_WIDTH - DRAWER_GAP, front + PANEL_INSET, z + drawer_height - DRAWER_GAP),
                OFF_WHITE_SHADE,
            )
    inner = half - PANEL_INSET - PEDESTAL_WIDTH
    box(body, (-inner, back - PANEL_INSET - 0.02, under * (1 - MODESTY_SHARE)), (inner, back - PANEL_INSET, under), CHARCOAL)


def build_table(spec: ItemSpec, parts: ItemParts) -> None:
    """A light wood top inset from its footprint, on four legs or, when long, two panels."""
    half_x, half_y = spec.width / 2 - TABLE_INSET, spec.depth / 2 - TABLE_INSET
    under = spec.height - TOP_THICKNESS
    body = parts.body
    box(body, (-half_x, -half_y, under), (half_x, half_y, spec.height), WOOD_LIGHT, TOP_BEVEL)
    if spec.width >= PANEL_LEGS_FROM_WIDTH:
        for x in (-half_x + 0.25, half_x - 0.25 - PANEL_THICKNESS):
            box(body, (x, -half_y + 0.12, 0), (x + PANEL_THICKNESS, half_y - 0.12, under), CHARCOAL, cuts=(0, 1, 1))
        return
    for x in (-half_x + 0.06, half_x - 0.06 - LEG_SIZE):
        for y in (-half_y + 0.06, half_y - 0.06 - LEG_SIZE):
            box(body, (x, y, 0), (x + LEG_SIZE, y + LEG_SIZE, under), CHARCOAL)


def build_round_table(spec: ItemSpec, parts: ItemParts) -> None:
    """A round off-white top on a charcoal stem and base: a café table."""
    radius = min(spec.width, spec.depth) / 2 - ROUND_TOP_MARGIN
    under = spec.height - TOP_THICKNESS
    body = parts.body
    cylinder(body, 0, 0, (under, spec.height), radius, OFF_WHITE, sides=16)
    cylinder(body, 0, 0, (BASE_THICKNESS, under), STEM_RADIUS, CHARCOAL, sides=8)
    cylinder(body, 0, 0, (0, BASE_THICKNESS), BASE_RADIUS, CHARCOAL, sides=16)


def build_counter(spec: ItemSpec, parts: ItemParts) -> None:
    """Off-white cabinets with a wood worktop over a set-back charcoal plinth,
    two doors to every tile of its length."""
    half = spec.width / 2 - COUNTER_END_INSET
    front, back = -spec.depth / 2 + COUNTER_FRONT_INSET, spec.depth / 2 - COUNTER_BACK_INSET
    under = spec.height - TOP_THICKNESS
    body = parts.body
    box(body, (-half - 0.01, front - 0.02, under), (half + 0.01, back, spec.height), WOOD_LIGHT, TOP_BEVEL)
    box(body, (-half, front + PLINTH_SETBACK, 0), (half, back, PLINTH_HEIGHT), CHARCOAL_DARK)
    box(body, (-half, front, PLINTH_HEIGHT), (half, back, under), OFF_WHITE, cuts=(int(spec.width) * 2 - 1, 1, 2))
    doors = round(spec.width) * 2
    door_width = 2 * half / doors
    for index in range(doors):
        x0 = -half + index * door_width
        box(body, (x0 + DOOR_GAP, front - 0.008, PLINTH_HEIGHT + DOOR_GAP), (x0 + door_width - DOOR_GAP, front, under - DOOR_GAP), OFF_WHITE_SHADE)
        handle_x = x0 + door_width - 0.06 if index % 2 == 0 else x0 + 0.06
        handle_z = under - 0.06 - HANDLE_SIZE[2]
        box(body, (handle_x - HANDLE_SIZE[0] / 2, front - 0.008 - HANDLE_SIZE[1], handle_z), (handle_x + HANDLE_SIZE[0] / 2, front - 0.008, handle_z + HANDLE_SIZE[2]), STEEL)
