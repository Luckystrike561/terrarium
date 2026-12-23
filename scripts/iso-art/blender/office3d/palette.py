"""Direction B's palette: flat, matte, untextured, after the clean cartoon
office the operator chose. Every colour a model of the office uses is
named here, so the palette table in the docs and the models cannot drift
apart."""

WALL = "#8fcf98"
WALL_SHADE = "#75b780"
"""The walls' cut tops and ends, where the cutaway slices them."""
BASEBOARD = "#a1a5cc"

FLOOR = "#7a4f2e"
FLOOR_LIGHT = "#825535"
FLOOR_DARK = "#73492a"
"""The planks' only variation: a lighter and a darker board, each within 3 L* of the walnut."""
FLOOR_SEAM = "#664226"
"""The slab's top, showing through the seams between planks, and its cut edge."""
SLAB_EDGE = FLOOR_SEAM

OAK = "#c98e5d"
OAK_SHADE = "#b77a49"
DOOR = FLOOR
DOOR_SHADE = FLOOR_SEAM
"""The doorways' leaves: walnut, as the floor, grooved in its seams' brown, in their charcoal casings."""

CHARCOAL = "#333537"
GLASS = "#a9c7c3"
GLASS_ALPHA = 0.28
GLASS_HIGHLIGHT = "#ffffff"
GLASS_HIGHLIGHT_ALPHA = 0.22
PAPER = "#f1f4f4"
UPHOLSTERY = "#e7dcc5"

PANEL = "#7f8d9e"
"""Cubicle grey: a keyboard's key field, a screen that is off, a bin."""
PANEL_LIGHT = "#96a2b3"
ACCENT = "#4dc5b3"
"""The reception accent: the rugs' borders and the counter's edge, an LED that is on."""
BINDER_BLUE = "#3e67a6"
BINDER_VIOLET = "#625ba8"
BINDER_NAVY = "#2d3b69"
LEAF = "#3d6b4a"
LEAF_LIGHT = "#4f8560"
"""The plants' sunlit blades: the leaf colour lifted, so a clump reads as more than one flat mass."""
POT = "#2c2d2d"
ACCENT_CHAIR = "#a23e39"

LAMP_GLOW = "#ffe2a8"
"""A lit bulb, the one warm light in the office."""
WATER = GLASS
"""The water cooler's bottle: the glass colour, opaque, so the web renderer compiles no second translucent shader."""
COFFEE = FLOOR_SEAM
SCREEN_ON = PAPER
SCREEN_OFF = PANEL
SCREEN_DARK = BINDER_NAVY
"""The wall screen's lit background, under its bar chart."""

SKIN = "#e8b48e"
SKIN_DARK = "#b9825c"
HAIR_BROWN = "#4a3226"
HAIR_DARK = POT
"""Skin and hair are the palette's only additions for people: an office of people needs them."""

TROUSERS = BINDER_NAVY
SHOES = POT
EYES = POT

BACKDROP = "#eef6c5"
"""The pale cream behind the cutaway, sampled from the reference render."""

BOOKS = (BINDER_BLUE, BINDER_VIOLET, BINDER_NAVY, UPHOLSTERY, ACCENT_CHAIR, PAPER)
"""Book spines and binders draw from these in turn."""
NOTES = (UPHOLSTERY, PAPER, BINDER_BLUE, ACCENT_CHAIR, LEAF_LIGHT)
"""Sticky notes and painted canvases draw from these in turn."""


def translucent(color: str, alpha: float) -> str:
    """The colour as `#rrggbbaa`, which the materials draw blended."""
    return f"{color}{round(alpha * 255):02x}"
