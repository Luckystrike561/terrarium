"""Desks, tables and the kitchen counter in direction B: a chamfered oak top
at the item's height over panel ends, pedestals, trestles or legs.

A top a sitter types at (a desk's, a meeting table's) keeps DESK_INSET
clear of every footprint edge a seat faces, so the seat pulled toward it
(`ergonomics.SEAT_PULL`) stops SEAT_GAP short of its edge and the keyboard
on it lands under the solved hands. Its supports keep clear of the knees
under every tile a seat can face."""

from ..ergonomics import DESK_INSET
from ..meshes import MeshBuilder, Placement
from ..palette import ACCENT, CHARCOAL, OAK, OAK_SHADE, PAPER
from .shapes import CHAMFER, SMALL_CHAMFER, box, cylinder
from .spec import ItemParts, ItemSpec

TOP_THICKNESS = 0.035
DESK_END_MARGIN = 0.02
"""Desks fill their footprints, so desks placed end to end read as one run."""
PANEL_THICKNESS = 0.045
PANEL_INSET = 0.06
MODESTY_FROM = 0.28
"""A modesty panel hangs from the top down to this height, clear of the feet."""
PEDESTAL_SIZE = (0.36, 0.56)
DRAWERS = 3
PULL_SIZE = (0.12, 0.016, 0.014)
TOP_CELL = 0.4
"""Tops are cut about this often, so their baked occlusion has vertices to vary across."""

KNEE_REACH = 0.45
"""How far under a top a sitter's knees reach from its edge: trestles stay further in."""
TRESTLE_THICKNESS = 0.05
LOW_TABLE_INSET = 0.12
LEG_SIZE = 0.05
ROUND_SIDES = 16
STEM_RADIUS = 0.035
BASE_RADIUS = 0.22
BASE_THICKNESS = 0.03
ROUND_EDGE = 0.02
"""The round top's lower edge, stepped in to read as its chamfer."""
SAT_AT_FROM = 0.7
"""A table at least this high is sat at with a keyboard: its top keeps DESK_INSET from its edges."""
MAGAZINES = ((-0.25, 0.04, 0.3), (0.22, -0.06, -0.2))
"""Paper on a low table: x, y and turn of each sheet."""

COUNTER_FRONT_INSET = 0.15
COUNTER_BACK_INSET = 0.02
COUNTER_END_INSET = 0.02
PLINTH_HEIGHT = 0.08
PLINTH_SETBACK = 0.05
DOOR_GAP = 0.01
HANDLE_SIZE = (0.014, 0.02, 0.14)
EDGE_BAND = 0.03
"""The teal band on the counter's front edge, under the worktop's chamfer."""


def build_desk(spec: ItemSpec, parts: ItemParts) -> None:
    """An oak top on two panel ends, a modesty panel at the back and a drawer
    pedestal between every two seats, clear of their knees."""
    width = spec.width - 2 * DESK_END_MARGIN
    depth = spec.depth - 2 * DESK_INSET
    under = spec.height - TOP_THICKNESS
    body = parts.body
    _top(body, width, depth, spec.height)
    _panel_ends(body, width, depth, under)
    box(body, (-width / 2 + 0.1, depth / 2 - 0.1, MODESTY_FROM), (width / 2 - 0.1, depth / 2 - 0.075, under), OAK_SHADE, cuts=(round(width / TOP_CELL), 0, 1))
    for boundary in range(1, round(spec.width)):
        _pedestal(body, -spec.width / 2 + boundary, -depth / 2 + PANEL_INSET, under)


def build_executive_desk(spec: ItemSpec, parts: ItemParts) -> None:
    """A deep oak top on panel ends, a drawer pedestal at each end on the
    sitter's side and a modesty panel down the middle, knee room for the
    sitter behind it and for visitors before it."""
    width = spec.width - 2 * DESK_END_MARGIN
    depth = spec.depth - 2 * DESK_INSET
    under = spec.height - TOP_THICKNESS
    body = parts.body
    _top(body, width, depth, spec.height)
    _panel_ends(body, width, depth, under)
    box(body, (-width / 2 + 0.1, -0.0125, MODESTY_FROM), (width / 2 - 0.1, 0.0125, under), OAK_SHADE, cuts=(round(width / TOP_CELL), 0, 1))
    reach = width / 2 - PANEL_INSET - PANEL_THICKNESS - PEDESTAL_SIZE[0] / 2
    for x in (-reach, reach):
        _pedestal(body, x, -depth / 2 + PANEL_INSET, under)


def build_table(spec: ItemSpec, parts: ItemParts) -> None:
    """An oak top. Sat at, it keeps DESK_INSET from its long edges and stands
    on trestles at the tile boundaries, between the seats and back from their
    knees; a low table is inset all round on four legs, two sheets of paper on it."""
    under = spec.height - TOP_THICKNESS
    body = parts.body
    if spec.height < SAT_AT_FROM:
        half_x, half_y = spec.width / 2 - LOW_TABLE_INSET, spec.depth / 2 - LOW_TABLE_INSET
        _top(body, 2 * half_x, 2 * half_y, spec.height)
        for x in (-half_x + 0.06, half_x - 0.06 - LEG_SIZE):
            for y in (-half_y + 0.06, half_y - 0.06 - LEG_SIZE):
                box(body, (x, y, 0), (x + LEG_SIZE, y + LEG_SIZE, under), CHARCOAL)
        for x, y, turn in MAGAZINES:
            body.add_box((0.21, 0.28, 0.004), PAPER, _flat_on(x, y, spec.height, turn))
        return
    width, depth = spec.width - 2 * DESK_END_MARGIN - 0.08, spec.depth - 2 * DESK_INSET
    _top(body, width, depth, spec.height)
    trestle_half = max(depth / 2 - KNEE_REACH, 0.1)
    boundaries = [-spec.width / 2 + boundary for boundary in range(1, round(spec.width))] or [0.0]
    for x in boundaries:
        box(body, (x - TRESTLE_THICKNESS / 2, -trestle_half, 0), (x + TRESTLE_THICKNESS / 2, trestle_half, under), OAK_SHADE, SMALL_CHAMFER, cuts=(0, 1, 2))
        box(body, (x - 0.04, -trestle_half - 0.05, 0), (x + 0.04, trestle_half + 0.05, 0.03), CHARCOAL)


def build_round_table(spec: ItemSpec, parts: ItemParts) -> None:
    """A round oak café table, its edge DESK_INSET inside its tile, on a charcoal stem and base."""
    radius = min(spec.width, spec.depth) / 2 - DESK_INSET
    under = spec.height - TOP_THICKNESS
    body = parts.body
    cylinder(body, 0, 0, (under + ROUND_EDGE, spec.height), radius, OAK, sides=ROUND_SIDES)
    cylinder(body, 0, 0, (under, under + ROUND_EDGE), radius - ROUND_EDGE, OAK_SHADE, sides=ROUND_SIDES, top_radius=radius)
    cylinder(body, 0, 0, (BASE_THICKNESS, under), STEM_RADIUS, CHARCOAL, sides=8)
    cylinder(body, 0, 0, (0, BASE_THICKNESS), BASE_RADIUS, CHARCOAL, sides=ROUND_SIDES)


def build_counter(spec: ItemSpec, parts: ItemParts) -> None:
    """White cabinets under a chamfered oak worktop with a teal band along its
    front edge, over a set-back charcoal plinth, two doors to every tile."""
    half = spec.width / 2 - COUNTER_END_INSET
    front, back = -spec.depth / 2 + COUNTER_FRONT_INSET, spec.depth / 2 - COUNTER_BACK_INSET
    under = spec.height - TOP_THICKNESS
    body = parts.body
    box(body, (-half - 0.01, front - 0.03, under), (half + 0.01, back, spec.height), OAK, CHAMFER, cuts=(round(spec.width / TOP_CELL), 1, 0))
    box(body, (-half, front - 0.012, under - EDGE_BAND), (half, front + 0.02, under), ACCENT)
    box(body, (-half, front + PLINTH_SETBACK, 0), (half, back, PLINTH_HEIGHT), CHARCOAL)
    box(body, (-half, front, PLINTH_HEIGHT), (half, back, under - EDGE_BAND), PAPER, cuts=(round(spec.width) * 2 - 1, 1, 2))
    doors = round(spec.width) * 2
    door_width = 2 * half / doors
    for index in range(doors):
        x0 = -half + index * door_width
        box(body, (x0 + DOOR_GAP, front - 0.01, PLINTH_HEIGHT + DOOR_GAP), (x0 + door_width - DOOR_GAP, front, under - EDGE_BAND - DOOR_GAP), PAPER, SMALL_CHAMFER)
        handle_x = x0 + door_width - 0.06 if index % 2 == 0 else x0 + 0.06
        handle_z = under - EDGE_BAND - 0.06 - HANDLE_SIZE[2]
        box(body, (handle_x - HANDLE_SIZE[0] / 2, front - 0.01 - HANDLE_SIZE[1], handle_z), (handle_x + HANDLE_SIZE[0] / 2, front - 0.01, handle_z + HANDLE_SIZE[2]), CHARCOAL)


def _top(builder: MeshBuilder, width: float, depth: float, height: float) -> None:
    box(builder, (-width / 2, -depth / 2, height - TOP_THICKNESS), (width / 2, depth / 2, height), OAK, CHAMFER, cuts=(round(width / TOP_CELL), round(depth / TOP_CELL), 0))


def _panel_ends(builder: MeshBuilder, width: float, depth: float, under: float) -> None:
    for side in (-1, 1):
        x = side * (width / 2 - PANEL_INSET)
        box(builder, (x - PANEL_THICKNESS / 2, -depth / 2 + 0.03, 0), (x + PANEL_THICKNESS / 2, depth / 2 - 0.03, under), OAK_SHADE, SMALL_CHAMFER, cuts=(0, 2, 2))


def _pedestal(builder: MeshBuilder, x: float, front_y: float, under: float) -> None:
    """A drawer pedestal centred on x, its drawer fronts on the sitter's side at `front_y`."""
    width, depth = PEDESTAL_SIZE
    box(builder, (x - width / 2, front_y, 0), (x + width / 2, front_y + depth, under - 0.02), OAK_SHADE, SMALL_CHAMFER, cuts=(1, 2, 2))
    drawer_height = (under - 0.08) / DRAWERS
    for index in range(DRAWERS):
        z = 0.05 + drawer_height * (index + 0.5)
        box(builder, (x - width / 2 + 0.02, front_y - 0.02, z - drawer_height / 2 + 0.0125), (x + width / 2 - 0.02, front_y, z + drawer_height / 2 - 0.0125), OAK, SMALL_CHAMFER)
        pull_x, pull_y, pull_z = PULL_SIZE
        pull_centre_z = z + drawer_height * 0.25
        box(builder, (x - pull_x / 2, front_y - 0.02 - pull_y, pull_centre_z - pull_z / 2), (x + pull_x / 2, front_y - 0.02, pull_centre_z + pull_z / 2), CHARCOAL)


def _flat_on(x: float, y: float, height: float, turn: float) -> Placement:
    return Placement((x, y, height + 0.002), (0, 0, turn))
