"""Ambient occlusion, and the sun's shadow where a model never turns, baked by
Cycles into a colour attribute, which the glTF exporter writes as COLOR_0
and Godot multiplies into the base colour. The WebGL2 renderer has no
screen-space occlusion and its sun casts no shadow, so this is all the
office gets.

Cycles runs on the CPU with a fixed seed, so a bake repeats bit for bit on
the same machine. Every other visible object occludes the ones baked.
"""

import time
from collections.abc import Sequence
from dataclasses import dataclass

import bpy

OCCLUSION_ATTRIBUTE = "occlusion"
SHADOW_ATTRIBUTE = "sun_shadow"


@dataclass(frozen=True, slots=True)
class OcclusionBake:
    distance_units: float = 0.6
    samples: int = 256
    strength: float = 0.85
    """How much of the occlusion reaches the colour: 1 keeps the raw bake,
    0 none of it."""
    shadow_strength: float = 0.0
    """How much darker the sun's shadow makes a corner, 0 to bake none: only
    for a model that never turns, the sun being fixed to the office."""


def configure_cycles(scene: bpy.types.Scene, distance_units: float, samples: int) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.seed = 0
    scene.cycles.use_animated_seed = False
    if scene.world is None:
        scene.world = bpy.data.worlds.new("occlusion")
    scene.world.light_settings.distance = distance_units


def bake_occlusion(targets: Sequence[bpy.types.Object], bake: OcclusionBake) -> float:
    """Bakes into each target's OCCLUSION_ATTRIBUTE and returns the seconds taken."""
    configure_cycles(bpy.context.scene, bake.distance_units, bake.samples)
    started = time.perf_counter()
    _bake_attribute(targets, OCCLUSION_ATTRIBUTE, "AO")
    for target in targets:
        _apply_strength(target.data.color_attributes[OCCLUSION_ATTRIBUTE], bake.strength)
    if bake.shadow_strength > 0:
        _bake_attribute(targets, SHADOW_ATTRIBUTE, "SHADOW")
        for target in targets:
            attributes = target.data.color_attributes
            _multiply_shadow(attributes[OCCLUSION_ATTRIBUTE], attributes[SHADOW_ATTRIBUTE], bake.shadow_strength)
            attributes.remove(attributes[SHADOW_ATTRIBUTE])
            attributes.active_color = attributes[OCCLUSION_ATTRIBUTE]
    return time.perf_counter() - started


def _bake_attribute(targets: Sequence[bpy.types.Object], name: str, kind: str) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for target in targets:
        attribute = target.data.color_attributes.new(name, "BYTE_COLOR", "CORNER")
        target.data.color_attributes.active_color = attribute
        target.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    bpy.ops.object.bake(type=kind, target="VERTEX_COLORS")
    bpy.ops.object.select_all(action="DESELECT")


def _apply_strength(attribute: bpy.types.Attribute, strength: float) -> None:
    for corner in attribute.data:
        occlusion = corner.color[0]
        value = 1.0 - strength * (1.0 - occlusion)
        corner.color = (value, value, value, 1.0)


def _multiply_shadow(occlusion: bpy.types.Attribute, shadow: bpy.types.Attribute, strength: float) -> None:
    for corner, lit in zip(occlusion.data, shadow.data, strict=True):
        value = corner.color[0] * (1.0 - strength * (1.0 - min(1.0, lit.color[0])))
        corner.color = (value, value, value, 1.0)
