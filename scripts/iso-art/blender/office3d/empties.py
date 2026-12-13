"""Empties: the named points a model carries for the Godot scene to read,
exported as glTF nodes."""

import math

import bpy

Vec3 = tuple[float, float, float]


def add_empty(name: str, location: Vec3 = (0.0, 0.0, 0.0), yaw_deg: float = 0.0) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.location = location
    empty.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    bpy.context.scene.collection.objects.link(empty)
    return empty
