"""A low-poly office worker, about 6.5 heads tall, on a skeleton.

The palette is char_0's (spiky brown hair, teal shirt with collar and tie,
slate trousers, brown shoes), so the worker stays recognisable next to the
pixel-art cast. Every part is rigid and follows exactly one bone, so the
skin never stretches. The worker stands on the origin and faces -Y, which
glTF and Godot read as +Z: the office's +row, its `down` facing.
"""

from dataclasses import dataclass

import bpy
from mathutils import Matrix, Vector

from .materials import Palette
from .meshes import Bevel, MeshBuilder, Placement, Vec3

SKIN = "#f7c79c"
SHIRT = "#49b3a6"
COLLAR = "#ffffff"
TIE = "#2a4b45"
TROUSERS = "#4a5a78"
SHOES = "#55311c"
HAIR = "#8a5532"
EYES = "#2a1e1a"

BODY_SCALE = 0.95
HIP_HEIGHT = 0.84
HIP_SPREAD = 0.075
KNEE_HEIGHT = 0.45
SHOE_HEIGHT = 0.07
THIGH_DEPTH = 0.14
SHOULDER_HEIGHT = 1.36
SHOULDER_SPREAD = 0.235
ELBOW_HEIGHT = 1.07
WRIST_HEIGHT = 0.91
NECK_HEIGHT = 1.42
HEAD_BASE = 1.46
HEAD_SIZE = (0.24, 0.25, 0.28)

SOFT_EDGE = Bevel(0.012)
ROUND_EDGE = Bevel(0.05, 2)

LEFT = 1
RIGHT = -1
SIDES = {"L": LEFT, "R": RIGHT}
"""Facing -Y, the worker's left hand is on +X."""


@dataclass(frozen=True, slots=True)
class BoneSpec:
    name: str
    head: Vec3
    tail: Vec3
    parent: str | None


def bone_specs() -> list[BoneSpec]:
    specs = [
        BoneSpec("root", (0, 0, 0), (0, 0, 0.3), None),
        BoneSpec("hips", (0, 0, HIP_HEIGHT), (0, 0, HIP_HEIGHT + 0.15), "root"),
        BoneSpec("spine", (0, 0, HIP_HEIGHT + 0.08), (0, 0, NECK_HEIGHT), "hips"),
        BoneSpec("head", (0, 0, NECK_HEIGHT), (0, 0, HEAD_BASE + HEAD_SIZE[2]), "spine"),
    ]
    for suffix, side in SIDES.items():
        hip_x = side * HIP_SPREAD
        shoulder_x = side * SHOULDER_SPREAD
        specs += [
            BoneSpec(f"upper_arm.{suffix}", (shoulder_x, 0, SHOULDER_HEIGHT), (shoulder_x, 0, ELBOW_HEIGHT), "spine"),
            BoneSpec(f"forearm.{suffix}", (shoulder_x, 0, ELBOW_HEIGHT), (shoulder_x, 0, WRIST_HEIGHT), f"upper_arm.{suffix}"),
            BoneSpec(f"thigh.{suffix}", (hip_x, 0, HIP_HEIGHT), (hip_x, 0, KNEE_HEIGHT), "hips"),
            BoneSpec(f"shin.{suffix}", (hip_x, 0, KNEE_HEIGHT), (hip_x, 0, SHOE_HEIGHT), f"thigh.{suffix}"),
        ]
    return specs


def build_character(palette: Palette) -> tuple[bpy.types.Object, bpy.types.Object]:
    """The armature and the mesh skinned to it."""
    armature = _build_armature(bone_specs())
    builder = MeshBuilder()
    _add_legs(builder)
    _add_torso(builder)
    _add_head(builder)
    _add_arms(builder)
    body = builder.to_object("worker", palette)
    body.data.transform(Matrix.Scale(BODY_SCALE, 4))
    body.parent = armature
    modifier = body.modifiers.new("skeleton", "ARMATURE")
    modifier.object = armature
    return armature, body


def _build_armature(specs: list[BoneSpec]) -> bpy.types.Object:
    data = bpy.data.armatures.new("worker_skeleton")
    armature = bpy.data.objects.new("worker_skeleton", data)
    bpy.context.scene.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    for spec in specs:
        bone = data.edit_bones.new(spec.name)
        bone.head = Vector(spec.head) * BODY_SCALE
        bone.tail = Vector(spec.tail) * BODY_SCALE
        bone.roll = 0.0
        if spec.parent is not None:
            bone.parent = data.edit_bones[spec.parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return armature


def _add_legs(builder: MeshBuilder) -> None:
    for suffix, side in SIDES.items():
        x = side * HIP_SPREAD
        thigh_top = HIP_HEIGHT + 0.02
        builder.add_box(
            (0.13, THIGH_DEPTH, thigh_top - KNEE_HEIGHT),
            TROUSERS,
            Placement((x, 0, (thigh_top + KNEE_HEIGHT) / 2)),
            SOFT_EDGE,
            f"thigh.{suffix}",
        )
        shin_top = KNEE_HEIGHT + 0.02
        builder.add_box(
            (0.125, 0.135, shin_top - SHOE_HEIGHT),
            TROUSERS,
            Placement((x, 0, (shin_top + SHOE_HEIGHT) / 2)),
            SOFT_EDGE,
            f"shin.{suffix}",
        )
        builder.add_box((0.14, 0.22, SHOE_HEIGHT), SHOES, Placement((x, -0.04, SHOE_HEIGHT / 2)), SOFT_EDGE, f"shin.{suffix}")


def _add_torso(builder: MeshBuilder) -> None:
    builder.add_box((0.3, 0.17, 0.12), TROUSERS, Placement((0, 0, HIP_HEIGHT + 0.02)), SOFT_EDGE, "hips")
    builder.add_box((0.36, 0.2, 0.56), SHIRT, Placement((0, 0, 1.13)), Bevel(0.03, 2), "spine")
    builder.add_box((0.2, 0.06, 0.06), COLLAR, Placement((0, -0.085, 1.39)), SOFT_EDGE, "spine")
    builder.add_box((0.05, 0.02, 0.34), TIE, Placement((0, -0.1, 1.2)), bone="spine")
    builder.add_prism(0.045, 0.09, 6, SKIN, Placement((0, 0, 1.39)), "spine")


def _add_head(builder: MeshBuilder) -> None:
    width, depth, height = HEAD_SIZE
    base = HEAD_BASE
    builder.add_box(HEAD_SIZE, SKIN, Placement((0, 0, base + height / 2)), ROUND_EDGE, "head")
    builder.add_box((width + 0.025, depth + 0.02, 0.15), HAIR, Placement((0, 0.02, base + height - 0.04)), Bevel(0.035, 2), "head")
    builder.add_box((width + 0.02, 0.06, 0.18), HAIR, Placement((0, depth / 2 - 0.01, base + height - 0.12)), SOFT_EDGE, "head")
    for x, y, tilt in ((-0.07, -0.05, -0.35), (0.0, -0.08, 0.0), (0.07, -0.04, 0.35), (0.02, 0.05, 0.2)):
        builder.add_pyramid(0.1, 0.09, HAIR, Placement((x, y, base + height + 0.01), (-0.35, tilt, 0)), "head")
    for side in SIDES.values():
        builder.add_box((0.032, 0.012, 0.045), EYES, Placement((side * 0.055, -depth / 2 - 0.004, base + 0.125)), bone="head")


def _add_arms(builder: MeshBuilder) -> None:
    for suffix, side in SIDES.items():
        x = side * SHOULDER_SPREAD
        sleeve_top = SHOULDER_HEIGHT + 0.03
        builder.add_box(
            (0.1, 0.11, sleeve_top - ELBOW_HEIGHT),
            SHIRT,
            Placement((x, 0, (sleeve_top + ELBOW_HEIGHT) / 2)),
            SOFT_EDGE,
            f"upper_arm.{suffix}",
        )
        builder.add_box((0.075, 0.08, ELBOW_HEIGHT - WRIST_HEIGHT), SKIN, Placement((x, 0, (ELBOW_HEIGHT + WRIST_HEIGHT) / 2)), bone=f"forearm.{suffix}")
        builder.add_box((0.095, 0.1, 0.11), SKIN, Placement((x, -0.005, WRIST_HEIGHT - 0.045)), Bevel(0.025, 2), f"forearm.{suffix}")
