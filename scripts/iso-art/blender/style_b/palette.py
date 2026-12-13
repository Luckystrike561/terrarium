"""Direction B's palette: flat, matte, untextured, after the clean cartoon
office the operator chose. Every colour a style B model uses is named here,
so the palette table in the docs and the models cannot drift apart."""

WALL = "#8fcf98"
WALL_SHADE = "#75b780"
"""The walls' cut tops and ends, where the cutaway slices them."""
BASEBOARD = "#a1a5cc"

FLOOR = "#8b5a36"
FLOOR_SEAM = "#6c4328"
FLOOR_HIGHLIGHT = "#b77d50"
SLAB_EDGE = FLOOR_SEAM

OAK = "#c98e5d"
OAK_SHADE = "#b77a49"

CHARCOAL = "#333537"
GLASS = "#a9c7c3"
GLASS_ALPHA = 0.28
GLASS_HIGHLIGHT = "#ffffff"
GLASS_HIGHLIGHT_ALPHA = 0.22
PAPER = "#f1f4f4"
UPHOLSTERY = "#e7dcc5"

PANEL = "#7f8d9e"
PANEL_LIGHT = "#96a2b3"
ACCENT = "#4dc5b3"
BINDER_BLUE = "#3e67a6"
BINDER_VIOLET = "#625ba8"
BINDER_NAVY = "#2d3b69"
LEAF = "#3d6b4a"
LEAF_LIGHT = "#4f8560"
"""The plant's sunlit blades: the leaf colour lifted, so the clump reads as more than one flat mass."""
POT = "#2c2d2d"
ACCENT_CHAIR = "#a23e39"

SKIN = "#e8b48e"
SKIN_DARK = "#b9825c"
HAIR_BROWN = "#4a3226"
HAIR_DARK = POT
"""Skin and hair are the palette's only additions: an office of people needs them."""

TROUSERS = BINDER_NAVY
SHOES = POT
EYES = POT

BACKDROP = "#eef6c5"
"""The pale cream behind the cutaway, sampled from the reference render."""


def translucent(color: str, alpha: float) -> str:
    """The colour as `#rrggbbaa`, which the materials draw blended."""
    return f"{color}{round(alpha * 255):02x}"
