"""Ambient occlusion baked into vertex colours, and the contact shadow it casts.

The web export renders through WebGL2 with no screen-space occlusion, so the
depth the diorama gets from occlusion is baked here, by Cycles, once: into
the model's own vertex colours, with the floor and wall it stands against as
occluders, and into the alpha of a patch of floor under it.
"""

import math

import bmesh
import bpy

from modelling.model import AO_CELL, material
from modelling.palette import CONTACT_SHADOW

AO_DISTANCE = 0.5
AO_SAMPLES = 256
OCCLUSION_ATTRIBUTE = "Occlusion"
SHADOW_NAME = "ContactShadow"
# How far the contact shadow patch reaches past the model's outline.
SHADOW_MARGIN = 0.25
SHADOW_HEIGHT = 0.004
# The alpha of floor the model blocks all light from.
SHADOW_DARKNESS = 0.6
# Patch cells lighter than this are dropped.
SHADOW_MIN_ALPHA = 0.01
# Wide enough to stand in for an endless floor or wall within AO_DISTANCE.
OCCLUDER_SIZE = 40.0


def set_up_cycles() -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = AO_SAMPLES
    scene.cycles.seed = 0
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = AO_DISTANCE


def floor_occluder(z: float = 0.0) -> bpy.types.Object:
    """An endless floor at height z."""
    return _plane("FloorOccluder", (0.0, 0.0, z), rotation=(0.0, 0.0, 0.0))


def wall_occluder(y: float) -> bpy.types.Object:
    """An endless wall whose room-side face is the plane y, the room towards -y."""
    return _plane("WallOccluder", (0.0, y, 0.0), rotation=(math.pi / 2, 0.0, 0.0))


def bake_occlusion(target: bpy.types.Object) -> None:
    """Bakes how much of the sky each face corner of `target` sees into its active colour attribute."""
    mesh = target.data
    attribute = mesh.color_attributes.new(OCCLUSION_ATTRIBUTE, "FLOAT_COLOR", "CORNER")
    mesh.color_attributes.active_color = attribute
    mesh.color_attributes.render_color_index = mesh.color_attributes.active_color_index
    for obj in bpy.context.scene.objects:
        obj.select_set(obj == target)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")


def contact_shadow(model: bpy.types.Object) -> bpy.types.Object | None:
    """A patch of floor under `model` darkened where the model hides the sky, or None when it casts none."""
    xs = [v.co.x for v in model.data.vertices]
    ys = [v.co.y for v in model.data.vertices]
    low = (min(xs) - SHADOW_MARGIN, min(ys) - SHADOW_MARGIN)
    high = (max(xs) + SHADOW_MARGIN, max(ys) + SHADOW_MARGIN)
    patch = _grid(SHADOW_NAME, low, high, SHADOW_HEIGHT)
    bake_occlusion(patch)
    _occlusion_to_alpha(patch)
    if len(patch.data.polygons) == 0:
        bpy.data.objects.remove(patch)
        return None
    patch.data.materials.append(material(CONTACT_SHADOW))
    return patch


def _occlusion_to_alpha(patch: bpy.types.Object) -> None:
    """Black, the occlusion turned to alpha, with the cells no darker than SHADOW_MIN_ALPHA removed."""
    mesh = patch.data
    attribute = mesh.color_attributes[OCCLUSION_ATTRIBUTE]
    for corner in attribute.data:
        sky = corner.color[0]
        corner.color = (0.0, 0.0, 0.0, SHADOW_DARKNESS * (1.0 - sky))
    faint = [
        polygon.index
        for polygon in mesh.polygons
        if all(attribute.data[i].color[3] < SHADOW_MIN_ALPHA for i in polygon.loop_indices)
    ]
    shadow = bmesh.new()
    shadow.from_mesh(mesh)
    shadow.faces.ensure_lookup_table()
    bmesh.ops.delete(shadow, geom=[shadow.faces[i] for i in faint], context="FACES")
    shadow.to_mesh(mesh)
    shadow.free()


def _grid(name: str, low: tuple[float, float], high: tuple[float, float], z: float) -> bpy.types.Object:
    columns = max(1, round((high[0] - low[0]) / AO_CELL))
    rows = max(1, round((high[1] - low[1]) / AO_CELL))
    grid = bmesh.new()
    verts = [
        [
            grid.verts.new((low[0] + (high[0] - low[0]) * i / columns, low[1] + (high[1] - low[1]) * j / rows, z))
            for i in range(columns + 1)
        ]
        for j in range(rows + 1)
    ]
    for j in range(rows):
        for i in range(columns):
            grid.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
    mesh = bpy.data.meshes.new(name)
    grid.to_mesh(mesh)
    grid.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _plane(name: str, location: tuple[float, float, float], rotation: tuple[float, float, float]) -> bpy.types.Object:
    plane = bmesh.new()
    bmesh.ops.create_grid(plane, x_segments=1, y_segments=1, size=OCCLUDER_SIZE / 2)
    mesh = bpy.data.meshes.new(name)
    plane.to_mesh(mesh)
    plane.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = rotation
    bpy.context.scene.collection.objects.link(obj)
    return obj
