"""Renders the scene as the office camera sees it, for checking a model by eye.

An approximation of the Godot client's look: the same orthographic view down
30° from the +col +row corner, one sun and a flat sky, every colour
multiplied by its baked occlusion and the contact shadow laid over the floor.
"""

import math
from pathlib import Path

import bpy
from mathutils import Vector

from modelling.baking import OCCLUSION_ATTRIBUTE
from modelling.palette import COLORS, CONTACT_SHADOW, linear_rgb

ELEVATION = math.radians(30)
# From the +col (+x) +row (-y) corner, the way the office is drawn.
VIEW_FROM = Vector((math.cos(ELEVATION) / math.sqrt(2), -math.cos(ELEVATION) / math.sqrt(2), math.sin(ELEVATION)))
# Towards the sun: high, ahead of the +row faces, a little towards +col.
SUN_DIRECTION = Vector((0.15, -0.6, 1.0)).normalized()
SKY_STRENGTH = 0.55
SUN_STRENGTH = 2.2
RESOLUTION_PX = 384
MARGIN = 1.15
PREVIEW_SAMPLES = 32


def render_preview(path: Path) -> None:
    scene = bpy.context.scene
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    if not meshes:
        return
    for obj in meshes:
        for slot in obj.material_slots:
            if slot.material is not None:
                _shade_with_occlusion(slot.material)
    corners = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    center = sum(corners, Vector()) / len(corners)
    camera = bpy.data.objects.new("PreviewCamera", bpy.data.cameras.new("PreviewCamera"))
    scene.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.location = center + VIEW_FROM * 20
    camera.rotation_euler = (-VIEW_FROM).to_track_quat("-Z", "Y").to_euler()
    right = Vector((1, 1, 0)).normalized()
    up = VIEW_FROM.cross(right).normalized()
    extent = max(max(abs((c - center).dot(right)), abs((c - center).dot(up))) for c in corners)
    camera.data.ortho_scale = 2 * extent * MARGIN
    scene.camera = camera
    scene.collection.objects.link(_preview_floor(corners))
    sun = bpy.data.objects.new("PreviewSun", bpy.data.lights.new("PreviewSun", "SUN"))
    sun.data.energy = SUN_STRENGTH
    sun.rotation_euler = SUN_DIRECTION.to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = SKY_STRENGTH
    scene.render.resolution_x = RESOLUTION_PX
    scene.render.resolution_y = RESOLUTION_PX
    scene.render.film_transparent = True
    scene.cycles.samples = PREVIEW_SAMPLES
    scene.render.filepath = str(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.render.render(write_still=True)


def _shade_with_occlusion(material: bpy.types.Material) -> None:
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = nodes["Principled BSDF"]
    occlusion = nodes.new("ShaderNodeVertexColor")
    occlusion.layer_name = OCCLUSION_ATTRIBUTE
    if material.name == CONTACT_SHADOW:
        links.new(occlusion.outputs["Alpha"], shader.inputs["Alpha"])
        return
    tint = nodes.new("ShaderNodeMixRGB")
    tint.blend_type = "MULTIPLY"
    tint.inputs["Fac"].default_value = 1.0
    tint.inputs["Color1"].default_value = shader.inputs["Base Color"].default_value
    links.new(occlusion.outputs["Color"], tint.inputs["Color2"])
    links.new(tint.outputs["Color"], shader.inputs["Base Color"])


def _preview_floor(corners: list[Vector]) -> bpy.types.Object:
    """A plain floor under the model, so its contact shadow shows."""
    reach = max(max(abs(c.x), abs(c.y)) for c in corners) + 1
    mesh = bpy.data.meshes.new("PreviewFloor")
    mesh.from_pydata([(-reach, -reach, 0), (reach, -reach, 0), (reach, reach, 0), (-reach, reach, 0)], [], [(0, 1, 2, 3)])
    floor = bpy.data.materials.new("PreviewFloor")
    floor.diffuse_color = (*linear_rgb(COLORS["cream"]), 1.0)
    floor.use_nodes = True
    floor.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = floor.diffuse_color
    mesh.materials.append(floor)
    return bpy.data.objects.new("PreviewFloor", mesh)

