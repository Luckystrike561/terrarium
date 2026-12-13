"""Writes models as binary glTF, the format the Godot project imports."""

from pathlib import Path

import bpy


def export_glb(objects: list[bpy.types.Object], path: Path, *, with_animations: bool = False) -> None:
    """Writes `objects` and their children to `path`, Y up, the active colour attribute as COLOR_0."""
    path.parent.mkdir(parents=True, exist_ok=True)
    selected = set(objects)
    for obj in objects:
        selected.update(obj.children_recursive)
    for obj in bpy.context.scene.objects:
        obj.select_set(obj in selected)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=not with_animations,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_texcoords=False,
        export_tangents=False,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_animations=with_animations,
        export_animation_mode="ACTIONS",
        export_force_sampling=True,
        export_optimize_animation_size=False,
        export_def_bones=True,
        export_leaf_bone=False,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
    )
