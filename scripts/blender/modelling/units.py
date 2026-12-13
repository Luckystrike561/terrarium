"""World units of the 3D office: one tile per unit, the floor at z = 0.

The office manifest measures heights in iso px, the screen px a vertical
edge spans in its 2:1 projection. The Godot camera looks down at 30°, so a
vertical unit spans cos(30°) of the 16 √2 px a unit spans across the screen:
8 √6 iso px.
"""

import math

ISO_PX_PER_UNIT = 8 * math.sqrt(6)
# The sprite generator stands every surface item on a desk this high, so the
# heightZ the manifest gives a surface item includes it.
DESK_SURFACE_ISO_PX = 12


def units_from_iso_px(iso_px: float) -> float:
    return iso_px / ISO_PX_PER_UNIT
