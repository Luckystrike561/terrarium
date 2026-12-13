"""The one set of glTF export settings every model goes out with: binary
.glb, +Y up, the baked occlusion as COLOR_0, lightmap UVs and their image
where a mesh has them, custom properties as extras, skins and every action
as its own animation, no cameras or lights, and nothing Godot would have to
convert at load."""

from pathlib import Path

import bpy

PNG_IMAGES = "AUTO"
JPEG_IMAGES = "JPEG"
"""For a room's lightmaps: opaque, smooth and a quarter of their PNG size."""
JPEG_QUALITY = 90


def export_glb(path: Path, image_format: str = PNG_IMAGES) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_extras=True,
        export_image_format=image_format,
        export_jpeg_quality=JPEG_QUALITY,
        export_skins=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_force_sampling=True,
        export_optimize_animation_size=False,
        export_reset_pose_bones=True,
        export_rest_position_armature=True,
        export_def_bones=False,
        export_leaf_bone=False,
        export_morph=False,
    )
