"""The office's one sun, which Blender casts the baked shadows from and the
Godot scene lights the models with: from the viewer's left, high, so tops
are brightest (100%), faces turned to +row next (70%) and faces turned to
+col, which it does not reach, darkest (48%), as the 2D art shades them,
and shadows fall to the right of what casts them, where the camera sees
them. Every model carries it as the `Sun` empty, at the unit vector
pointing to the sun, so the scene reads the direction from the model it
lights rather than keeping its own copy."""

import math

import bpy
from mathutils import Vector

from .units import grid_to_world

SUN_ELEVATION_DEG = 64.0
SUN_FROM_GRID = (-0.5, 0.87)
"""Horizontal direction to the sun, toward -col and +row."""
SUN_ANGLE_DEG = 8.0
"""The sun's apparent size: a wider sun softens the baked shadows' edges."""
SUN_MARKER = "Sun"


def toward_sun() -> Vector:
    """The unit vector from the office to the sun, in Blender coordinates."""
    elevation = math.radians(SUN_ELEVATION_DEG)
    horizontal = grid_to_world(*SUN_FROM_GRID).normalized()
    return (horizontal * math.cos(elevation) + Vector((0, 0, math.sin(elevation)))).normalized()


def add_sun_marker() -> bpy.types.Object:
    marker = bpy.data.objects.new(SUN_MARKER, None)
    marker.location = toward_sun()
    bpy.context.scene.collection.objects.link(marker)
    return marker


def add_sun_lamp() -> bpy.types.Object:
    """A sun lamp for a shadow bake, shining from toward_sun."""
    light = bpy.data.lights.new("bake_sun", "SUN")
    light.angle = math.radians(SUN_ANGLE_DEG)
    lamp = bpy.data.objects.new("bake_sun", light)
    lamp.rotation_euler = toward_sun().to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(lamp)
    return lamp
