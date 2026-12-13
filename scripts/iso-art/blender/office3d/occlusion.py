"""Ambient occlusion baked by Cycles into a colour attribute, which the glTF
exporter writes as COLOR_0 and Godot multiplies into the base colour. The
WebGL2 renderer has no screen-space occlusion, so this is the only kind the
office gets.

Cycles runs on the CPU with a fixed seed, so a bake repeats bit for bit on
the same machine. Every other visible object occludes the ones baked.
"""

import time
from collections.abc import Sequence
from dataclasses import dataclass

import bpy

OCCLUSION_ATTRIBUTE = "occlusion"


@dataclass(frozen=True, slots=True)
class OcclusionBake:
    distance_units: float = 0.6
    samples: int = 256
    strength: float = 0.85
    """How much of the occlusion reaches the colour: 1 keeps the raw bake,
    0 none of it."""


def bake_occlusion(targets: Sequence[bpy.types.Object], bake: OcclusionBake) -> float:
    """Bakes into each target's OCCLUSION_ATTRIBUTE and returns the seconds taken."""
    scene = bpy.context.scene
    _configure_cycles(scene, bake)
    bpy.ops.object.select_all(action="DESELECT")
    for target in targets:
        attribute = target.data.color_attributes.new(OCCLUSION_ATTRIBUTE, "BYTE_COLOR", "CORNER")
        target.data.color_attributes.active_color = attribute
        target.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    started = time.perf_counter()
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    seconds = time.perf_counter() - started
    for target in targets:
        _apply_strength(target.data.color_attributes[OCCLUSION_ATTRIBUTE], bake.strength)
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


def _apply_strength(attribute: bpy.types.Attribute, strength: float) -> None:
    for corner in attribute.data:
        occlusion = corner.color[0]
        value = 1.0 - strength * (1.0 - occlusion)
        corner.color = (value, value, value, 1.0)
