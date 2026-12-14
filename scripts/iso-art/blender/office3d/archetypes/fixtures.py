"""The bin, the mug, the fridge, the water cooler and the floor lamp in direction B."""

from ..materials import glowing
from ..palette import ACCENT_CHAIR, BINDER_BLUE, CHARCOAL, COFFEE, LAMP_GLOW, PANEL, PANEL_LIGHT, PAPER, WATER
from .shapes import FINE_CHAMFER, SMALL_CHAMFER, blob, box, cylinder
from .spec import ItemParts, ItemSpec

BIN_RADIUS = (0.15, 0.17)
"""Bottom and top radius of the bin."""
LID_THICKNESS = 0.03

MUG_SPOT = (0.3, -0.31)
"""Where the mug stands on its tile: the corner toward +col and +row, in
front of a monitor's sheet of paper and clear of its keyboard."""
MUG_RADIUS = 0.04
MUG_HEIGHT = 0.1
STEAM_SHARES = (0.3, 0.6, 0.88)

FRIDGE_INSET = 0.1
FRIDGE_BACK_INSET = 0.04
FREEZER_SHARE = 0.32
"""Of the fridge's height, the share its freezer door takes at the top."""
FRIDGE_PLINTH = 0.06

COOLER_SIZE = (0.34, 0.34)
COOLER_CABINET_SHARE = 0.62
"""Of the cooler's height, the share its cabinet takes. The bottle stands on it."""
BOTTLE_RADIUS = 0.14

LAMP_BASE_RADIUS = 0.16
LAMP_POLE_RADIUS = 0.03
"""Thicker than a real pole: at the fitted view a 3 cm pole is under a pixel wide and vanishes."""
SHADE = (0.22, 0.14, 0.3)
"""Bottom radius, top radius and height of the lamp shade."""


def build_bin(spec: ItemSpec, parts: ItemParts) -> None:
    """A tall grey bin under a charcoal lid."""
    bottom, top = BIN_RADIUS
    body = parts.body
    cylinder(body, 0, 0, (0, spec.height - LID_THICKNESS), bottom, PANEL, sides=12, top_radius=top)
    cylinder(body, 0, 0, (spec.height - LID_THICKNESS, spec.height), top + 0.01, CHARCOAL, sides=12)


def build_mug(spec: ItemSpec, parts: ItemParts) -> None:
    """A white mug of coffee in a corner of its tile, steam rising to the item's height."""
    x, y = MUG_SPOT
    body = parts.body
    cylinder(body, x, y, (0, MUG_HEIGHT), MUG_RADIUS, PAPER, sides=10)
    cylinder(body, x, y, (MUG_HEIGHT, MUG_HEIGHT + 0.002), MUG_RADIUS * 0.82, COFFEE, sides=10)
    box(body, (x + MUG_RADIUS - 0.005, y - 0.008, MUG_HEIGHT * 0.25), (x + MUG_RADIUS + 0.03, y + 0.008, MUG_HEIGHT * 0.8), PAPER)
    rise = spec.height - MUG_HEIGHT
    for index, share in enumerate(STEAM_SHARES):
        blob(body, (x + 0.012 * (index - 1), y, MUG_HEIGHT + rise * share), 0.022 + 0.006 * index, PAPER)


def build_fridge(spec: ItemSpec, parts: ItemParts) -> None:
    """A tall white fridge with a freezer door on top and charcoal handles."""
    half = spec.width / 2 - FRIDGE_INSET
    front, back = -spec.depth / 2 + FRIDGE_INSET, spec.depth / 2 - FRIDGE_BACK_INSET
    body = parts.body
    box(body, (-half, front + 0.03, 0), (half, back, FRIDGE_PLINTH), CHARCOAL)
    box(body, (-half, front, FRIDGE_PLINTH), (half, back, spec.height), PAPER, SMALL_CHAMFER, cuts=(1, 1, 3))
    split = spec.height * (1 - FREEZER_SHARE)
    box(body, (-half, front - 0.004, split - 0.006), (half, front, split + 0.006), PANEL_LIGHT)
    for low, high in ((split - 0.5, split - 0.1), (split + 0.08, split + 0.3)):
        box(body, (half - 0.09, front - 0.035, low), (half - 0.06, front - 0.004, high), CHARCOAL)


def build_water_cooler(spec: ItemSpec, parts: ItemParts) -> None:
    """A white cabinet with a hot and a cold tap, a water bottle on top."""
    half_x, half_y = COOLER_SIZE[0] / 2, COOLER_SIZE[1] / 2
    cabinet = spec.height * COOLER_CABINET_SHARE
    body = parts.body
    box(body, (-half_x, -half_y, 0), (half_x, half_y, cabinet), PAPER, SMALL_CHAMFER, cuts=(0, 0, 2))
    box(body, (-half_x + 0.04, -half_y - 0.02, cabinet * 0.45), (half_x - 0.04, -half_y, cabinet * 0.48), CHARCOAL)
    for x, color in ((-0.06, ACCENT_CHAIR), (0.06, BINDER_BLUE)):
        box(body, (x - 0.02, -half_y - 0.03, cabinet * 0.72), (x + 0.02, -half_y, cabinet * 0.78), color, FINE_CHAMFER)
    neck = cabinet + (spec.height - cabinet) * 0.18
    cylinder(body, 0, 0, (cabinet, neck), 0.05, WATER, sides=10, top_radius=BOTTLE_RADIUS)
    cylinder(body, 0, 0, (neck, spec.height - 0.04), BOTTLE_RADIUS, WATER, sides=12)
    cylinder(body, 0, 0, (spec.height - 0.04, spec.height), BOTTLE_RADIUS, WATER, sides=12, top_radius=BOTTLE_RADIUS * 0.7)


def build_floor_lamp(spec: ItemSpec, parts: ItemParts) -> None:
    """A white paper shade on a charcoal pole and base, a warm bulb inside."""
    bottom, top, height = SHADE
    body = parts.body
    cylinder(body, 0, 0, (0, 0.03), LAMP_BASE_RADIUS, CHARCOAL, sides=16)
    cylinder(body, 0, 0, (0.03, spec.height - height * 0.4), LAMP_POLE_RADIUS, CHARCOAL, sides=6)
    cylinder(body, 0, 0, (spec.height - height, spec.height), bottom, PAPER, sides=12, top_radius=top)
    blob(body, (0, 0, spec.height - height * 0.95), 0.05, glowing(LAMP_GLOW))
