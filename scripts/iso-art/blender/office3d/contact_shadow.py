"""A standing character's contact shadow, baked as the room's floor is: its
occlusion of the ground and the sun's shadow, into a patch of ground under
it, drawn as black whose alpha is the light the bake took away. Over any
floor that darkens it exactly as the floor's own lightmap would have.

The patch stays put when the character turns, the sun being fixed to the
office. A figure's shadow is near enough the same from every side.
"""

import math

import bpy
import numpy as np

from .lighting import SUN_ELEVATION_DEG, SUN_FROM_GRID, LightBake, bake_light_factor, image_from_pixels
from .materials import Palette, lightmapped_material
from .meshes import MeshBuilder

CONTACT_SHADOW = "contact_shadow"
PATCH_SIZE = 1.8
PATCH_TEXELS = 64
PATCH_LIFT = 0.005
"""Over the floor by this much, so the patch never fights the floor for depth."""
SHADOW_REACH_SHARE = 0.4
"""How far the patch's centre moves toward where the shadow falls, as a share of the shadow's length."""
SLOT_COLOR = "#000000"


def build_contact_shadow(figure_height: float, bake: LightBake, palette: Palette) -> tuple[bpy.types.Object, float]:
    """The patch, baked against everything visible, and the seconds the bakes took."""
    shadow_length = figure_height / math.tan(math.radians(SUN_ELEVATION_DEG))
    away = np.array((-SUN_FROM_GRID[0], SUN_FROM_GRID[1])) / math.hypot(*SUN_FROM_GRID)
    centre_x, centre_y = away * shadow_length * SHADOW_REACH_SHARE
    half = PATCH_SIZE / 2
    corners = [(centre_x + dx * half, centre_y + dy * half, PATCH_LIFT) for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    builder = MeshBuilder()
    builder.add_uv_quad(corners, [(0, 0), (1, 0), (1, 1), (0, 1)], SLOT_COLOR)
    patch = builder.to_object(CONTACT_SHADOW, palette)
    patch.data.materials[0] = lightmapped_material(CONTACT_SHADOW, bpy.data.images.new("contact_bake_target", 1, 1), blended=True)
    factor, seconds = bake_light_factor(patch, (PATCH_TEXELS, PATCH_TEXELS), bake)
    pixels = np.zeros((PATCH_TEXELS, PATCH_TEXELS, 4), dtype=np.float32)
    pixels[:, :, 3] = 1.0 - factor
    patch.active_material.node_tree.nodes.active.image = image_from_pixels(CONTACT_SHADOW, pixels)
    return patch, seconds
