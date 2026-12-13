"""The sun the bakes cast shadows from, and lightmaps: a model's occlusion
and the sun's shadow baked by Cycles into an image, for a surface too large
or too finely shadowed for vertex colours (the floor, a character's patch of
ground).

The sun is the one the Godot scene lights the office with (OfficeLight3D's
SUN_ELEVATION_DEG and SUN_FROM): Godot's own sun casts no shadow in the web
renderer, so the shadow it would cast is baked here instead.
"""

import math
import time
from collections.abc import Sequence
from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Vector

from .occlusion import configure_cycles

SUN_ELEVATION_DEG = 64.0
SUN_FROM_GRID = (0.5, 0.87)
"""The horizontal direction toward the sun in grid (col, row)."""
SUN_ANGLE_DEG = 6.0
"""The sun's apparent size: how soft its shadows' edges are."""
BAKE_MARGIN_PX = 4


@dataclass(frozen=True, slots=True)
class LightBake:
    occlusion_distance: float
    occlusion_strength: float
    shadow_strength: float
    """How much darker the sun's shadow makes a surface: 0 none, 1 black."""
    samples: int = 256


def add_sun() -> bpy.types.Object:
    elevation = math.radians(SUN_ELEVATION_DEG)
    horizontal = Vector((SUN_FROM_GRID[0], -SUN_FROM_GRID[1], 0.0)).normalized()
    toward_sun = horizontal * math.cos(elevation) + Vector((0.0, 0.0, math.sin(elevation)))
    light = bpy.data.lights.new("bake_sun", "SUN")
    light.angle = math.radians(SUN_ANGLE_DEG)
    sun = bpy.data.objects.new("bake_sun", light)
    sun.rotation_mode = "QUATERNION"
    sun.rotation_quaternion = toward_sun.to_track_quat("Z", "Y")
    bpy.context.scene.collection.objects.link(sun)
    return sun


def bake_light_factor(target: bpy.types.Object, size: tuple[int, int], bake: LightBake) -> tuple[np.ndarray, float]:
    """How much light reaches every texel of the target's UVs, 0 to 1 (rows
    bottom up, as Blender stores images), from its occlusion and the sun's
    shadow, and the seconds the bakes took. The target's material must hold
    an image node the bake can write into."""
    configure_cycles(bpy.context.scene, bake.occlusion_distance, bake.samples)
    tree = target.active_material.node_tree
    node = tree.nodes.active
    # Blender 4.5's Cycles bakes no shadow at all onto a surface whose colour
    # comes from the image being baked (every texel reads fully lit), so the
    # image is unlinked while the bakes run.
    restored = [(link.to_socket, link.from_socket) for link in tree.links if link.from_node == node]
    for link in [link for link in tree.links if link.from_node == node]:
        tree.links.remove(link)
    started = time.perf_counter()
    occlusion = _bake_into_image(target, node, size, "AO")
    shadow = _bake_into_image(target, node, size, "SHADOW")
    seconds = time.perf_counter() - started
    for to_socket, from_socket in restored:
        tree.links.new(from_socket, to_socket)
    factor = (1.0 - bake.occlusion_strength * (1.0 - occlusion)) * (1.0 - bake.shadow_strength * (1.0 - shadow))
    return factor, seconds


def image_from_pixels(name: str, pixels: np.ndarray) -> bpy.types.Image:
    """A packed 8-bit image of `pixels` (height x width x 4, linear RGB and
    alpha, rows bottom up). An 8-bit image holds sRGB, as glTF reads a base
    colour texture, so its colour channels are encoded on the way in."""
    height, width, _ = pixels.shape
    encoded = pixels.astype(np.float32).copy()
    linear = np.clip(encoded[:, :, :3], 0.0, 1.0)
    encoded[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
    image = bpy.data.images.new(name, width, height, alpha=True)
    image.pixels.foreach_set(encoded.ravel())
    image.pack()
    return image


def _bake_into_image(target: bpy.types.Object, node: bpy.types.Node, size: tuple[int, int], kind: str) -> np.ndarray:
    width, height = size
    image = bpy.data.images.new(f"bake_{kind.lower()}", width, height, alpha=False, float_buffer=True)
    node.image = image
    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.bake(type=kind, target="IMAGE_TEXTURES", margin=BAKE_MARGIN_PX, use_clear=True)
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    return np.clip(pixels.reshape(height, width, 4)[:, :, 0], 0.0, 1.0)


def hidden_from_bakes(objects: Sequence[bpy.types.Object]) -> None:
    """Keeps objects out of every bake: they neither occlude nor shadow."""
    for obj in objects:
        obj.hide_render = True
