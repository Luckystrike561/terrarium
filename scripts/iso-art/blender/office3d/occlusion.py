"""Ambient occlusion and the sun's cast shadows, baked by Cycles into a
colour attribute, which the glTF exporter writes as COLOR_0 and Godot
multiplies into the base colour. The WebGL2 renderer has no screen-space
occlusion and the Godot sun casts no shadow, so this is the only depth the
office's static models get.

Cycles runs on the CPU with a fixed seed, so a bake repeats bit for bit on
the same machine. Every other visible object occludes the ones baked and
casts its shadow on them.
"""

import time
from collections.abc import Sequence
from dataclasses import dataclass

import bpy

from .lighting import add_sun_lamp

OCCLUSION_ATTRIBUTE = "occlusion"
SHADOW_ATTRIBUTE = "shadow"
SHADOW_STRENGTH = 0.5
"""How much a full shadow darkens: the share of a lit floor's light the sun
gives in the Godot scene (energy 0.6 at 64 degrees against ambient 0.5), so
a shadowed floor keeps only the ambient light. The Godot scene darkens a
character's projected shadow by the same share."""


@dataclass(frozen=True, slots=True)
class OcclusionBake:
    distance_units: float = 0.6
    samples: int = 256
    strength: float = 0.85
    """How much of the occlusion reaches the colour: 1 keeps the raw bake,
    0 none of it."""
    casts_shadows: bool = False
    """Bake the sun's shadows too, multiplied into the occlusion."""


@dataclass(frozen=True, slots=True)
class BakeTimes:
    occlusion_s: float
    shadow_s: float


def bake_occlusion(targets: Sequence[bpy.types.Object], bake: OcclusionBake) -> BakeTimes:
    """Bakes into each target's OCCLUSION_ATTRIBUTE, left active for export."""
    scene = bpy.context.scene
    _configure_cycles(scene, bake)
    occlusion_s = _bake_attribute(targets, OCCLUSION_ATTRIBUTE, "AO")
    for target in targets:
        _soften(target.data.color_attributes[OCCLUSION_ATTRIBUTE], bake.strength)
    shadow_s = 0.0
    if bake.casts_shadows:
        lamp = add_sun_lamp()
        shadow_s = _bake_attribute(targets, SHADOW_ATTRIBUTE, "SHADOW")
        bpy.data.objects.remove(lamp)
        for target in targets:
            attributes = target.data.color_attributes
            _darken(attributes[OCCLUSION_ATTRIBUTE], attributes[SHADOW_ATTRIBUTE], SHADOW_STRENGTH)
            attributes.remove(attributes[SHADOW_ATTRIBUTE])
    for target in targets:
        target.data.color_attributes.active_color = target.data.color_attributes[OCCLUSION_ATTRIBUTE]
    return BakeTimes(occlusion_s, shadow_s)


def _bake_attribute(targets: Sequence[bpy.types.Object], name: str, bake_type: str) -> float:
    bpy.ops.object.select_all(action="DESELECT")
    for target in targets:
        attribute = target.data.color_attributes.new(name, "BYTE_COLOR", "CORNER")
        target.data.color_attributes.active_color = attribute
        target.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    started = time.perf_counter()
    bpy.ops.object.bake(type=bake_type, target="VERTEX_COLORS")
    seconds = time.perf_counter() - started
    bpy.ops.object.select_all(action="DESELECT")
    return seconds


def _configure_cycles(scene: bpy.types.Scene, bake: OcclusionBake) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = bake.samples
    scene.cycles.seed = 0
    scene.cycles.use_animated_seed = False
    if scene.world is None:
        scene.world = bpy.data.worlds.new("occlusion")
    scene.world.light_settings.distance = bake.distance_units
    scene.render.bake.target = "VERTEX_COLORS"


def _soften(attribute: bpy.types.Attribute, strength: float) -> None:
    for corner in attribute.data:
        occlusion = corner.color[0]
        value = 1.0 - strength * (1.0 - occlusion)
        corner.color = (value, value, value, 1.0)


def _darken(occlusion: bpy.types.Attribute, shadow: bpy.types.Attribute, strength: float) -> None:
    for corner, lit in zip(occlusion.data, shadow.data, strict=True):
        value = corner.color[0] * (1.0 - strength * (1.0 - lit.color[0]))
        corner.color = (value, value, value, 1.0)
