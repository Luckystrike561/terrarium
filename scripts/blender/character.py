"""The worker: every agent's character, a low-poly office worker 6.5 heads tall.

One rigged mesh, its parts each moved by one bone, with one action per
character animation of the office manifest, named as the manifest names it
and lasting one loop of it. Standing actions put the feet on the origin,
seated ones the seat under the hips, so the Godot client stands a character
on the floor point and sits it on the seat point. Its palette materials
(skin, hair, top, bottom, shoes) are recoloured per agent by the client.
"""

import math
from collections.abc import Callable
from dataclasses import dataclass, replace

import bmesh
import bpy
from mathutils import Vector

from modelling.baking import OCCLUSION_ATTRIBUTE, SHADOW_NAME, bake_occlusion, floor_occluder
from modelling.model import Model, material
from modelling.palette import CONTACT_SHADOW

WORKER_FILE = "worker.glb"
HEIGHT = 1.5
FPS = 30
HIP_HEIGHT = 0.74
# How far the seated actions lower the hips: onto a seat at the origin.
SEAT_DROP = HIP_HEIGHT - 0.04
SHADOW_RADIUS = 0.2
SHADOW_DARKNESS = 0.45
SHADOW_SIDES = 16
SHADOW_HEIGHT = 0.004

# Bone → (head, tail, parent). Limbs hang straight down at rest, the feet point to the front (-y).
BONES: dict[str, tuple[tuple[float, float, float], tuple[float, float, float], str | None]] = {
    "hips": ((0, 0, HIP_HEIGHT), (0, 0, 0.86), None),
    "spine": ((0, 0, 0.86), (0, 0, 1.04), "hips"),
    "chest": ((0, 0, 1.04), (0, 0, 1.22), "spine"),
    "neck": ((0, 0, 1.22), (0, 0, 1.28), "chest"),
    "head": ((0, 0, 1.28), (0, 0, HEIGHT), "neck"),
    "upper_arm.L": ((0.205, 0, 1.19), (0.205, 0, 0.93), "chest"),
    "forearm.L": ((0.205, 0, 0.93), (0.205, 0, 0.66), "upper_arm.L"),
    "upper_arm.R": ((-0.205, 0, 1.19), (-0.205, 0, 0.93), "chest"),
    "forearm.R": ((-0.205, 0, 0.93), (-0.205, 0, 0.66), "upper_arm.R"),
    "paper": ((-0.205, -0.06, 0.66), (-0.205, -0.06, 0.46), "forearm.R"),
    "thigh.L": ((0.075, 0, HIP_HEIGHT), (0.075, 0, 0.41), "hips"),
    "shin.L": ((0.075, 0, 0.41), (0.075, 0, 0.08), "thigh.L"),
    "foot.L": ((0.075, 0, 0.08), (0.075, -0.12, 0.03), "shin.L"),
    "thigh.R": ((-0.075, 0, HIP_HEIGHT), (-0.075, 0, 0.41), "hips"),
    "shin.R": ((-0.075, 0, 0.41), (-0.075, 0, 0.08), "thigh.R"),
    "foot.R": ((-0.075, 0, 0.08), (-0.075, -0.12, 0.03), "shin.R"),
}

# Bone → Euler XYZ degrees in the bone's own axes. X runs along +x for every
# limb, so +X tips a bone that points up towards the front and swings one
# that hangs down towards the back.
Rotations = dict[str, tuple[float, float, float]]
SEATED_LEGS: Rotations = {"thigh.L": (-90, 0, 0), "thigh.R": (-90, 0, 0), "shin.L": (90, 0, 0), "shin.R": (90, 0, 0)}


@dataclass(frozen=True)
class Pose:
    rotations: Rotations
    # How far the hips rise over their rest height, before a seated pose lowers them onto the seat.
    rise: float = 0.0
    is_seated: bool = False
    shows_paper: bool = False


def build_worker(loops: dict[str, float]) -> list[bpy.types.Object]:
    """The worker's armature with its mesh, and its contact shadow, ready to export.

    `loops` holds every character animation of the office manifest and how
    long one loop of it lasts.
    """
    if loops.keys() != POSES.keys():
        raise ValueError(f"the manifest animates {sorted(loops)}, the worker {sorted(POSES)}")
    armature = _armature()
    body = _body()
    body.parent = armature
    body.modifiers.new("Armature", "ARMATURE").object = armature
    occluder = floor_occluder()
    armature.data.pose_position = "REST"
    bake_occlusion(body)
    bpy.data.objects.remove(occluder)
    armature.data.pose_position = "POSE"
    for name, seconds in loops.items():
        _action(armature, name, seconds, POSES[name])
    armature.animation_data.action = None
    return [armature, _contact_shadow()]


def _armature() -> bpy.types.Object:
    data = bpy.data.armatures.new("Worker")
    armature = bpy.data.objects.new("Worker", data)
    bpy.context.scene.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (head, tail, parent) in BONES.items():
        bone = data.edit_bones.new(name)
        bone.head = head
        bone.tail = tail
        bone.align_roll(Vector((0, 1, 0)) if tail[2] < head[2] else Vector((0, -1, 0)))
        if parent is not None:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for bone in armature.pose.bones:
        bone.rotation_mode = "XYZ"
    return armature


def _body() -> bpy.types.Object:
    model = Model("WorkerBody", is_figure=True)
    with model.bound_to("hips"):
        model.box((-0.135, -0.09, 0.70), (0.135, 0.09, 0.86), "bottom")
    with model.bound_to("spine"):
        model.box((-0.145, -0.085, 0.86), (0.145, 0.085, 1.04), "top")
    with model.bound_to("chest"):
        model.box((-0.17, -0.095, 1.04), (0.17, 0.095, 1.22), "top")
    with model.bound_to("neck"):
        model.box((-0.04, -0.04, 1.21), (0.04, 0.04, 1.29), "skin")
    with model.bound_to("head"):
        model.box((-0.085, -0.095, 1.27), (0.085, 0.095, 1.46), "skin")
        model.box((-0.093, -0.103, 1.41), (0.093, 0.103, HEIGHT), "hair")
        model.box((-0.093, 0.02, 1.30), (0.093, 0.103, 1.41), "hair")
        for side in (-1, 1):
            model.box((side * 0.03 - 0.013, -0.099, 1.355), (side * 0.03 + 0.013, -0.095, 1.385), "eyes")
    for side, suffix in ((1, "L"), (-1, "R")):
        arm = side * 0.205
        with model.bound_to(f"upper_arm.{suffix}"):
            model.box((arm - 0.045, -0.045, 0.92), (arm + 0.045, 0.045, 1.215), "top")
        with model.bound_to(f"forearm.{suffix}"):
            model.box((arm - 0.036, -0.038, 0.70), (arm + 0.036, 0.038, 0.92), "skin")
            model.box((arm - 0.034, -0.03, 0.63), (arm + 0.034, 0.03, 0.70), "skin")
        leg = side * 0.075
        with model.bound_to(f"thigh.{suffix}"):
            model.box((leg - 0.062, -0.068, 0.41), (leg + 0.062, 0.068, 0.74), "bottom")
        with model.bound_to(f"shin.{suffix}"):
            model.box((leg - 0.052, -0.057, 0.08), (leg + 0.052, 0.057, 0.41), "bottom")
        with model.bound_to(f"foot.{suffix}"):
            model.box((leg - 0.052, -0.16, 0.0), (leg + 0.052, 0.055, 0.08), "shoes")
    with model.bound_to("paper"):
        model.box((-0.29, -0.075, 0.43), (-0.12, -0.065, 0.64), "paper")
    return model.to_object()


def _contact_shadow() -> bpy.types.Object:
    """A soft dark disc under the feet, its darkness falling off to the rim."""
    shadow = bmesh.new()
    hub = shadow.verts.new((0, 0, SHADOW_HEIGHT))
    rim = [shadow.verts.new((*_on_circle(SHADOW_RADIUS, k, SHADOW_SIDES), SHADOW_HEIGHT)) for k in range(SHADOW_SIDES)]
    for k in range(SHADOW_SIDES):
        shadow.faces.new((hub, rim[k], rim[(k + 1) % SHADOW_SIDES]))
    shadow.verts.index_update()
    hub_index = hub.index
    mesh = bpy.data.meshes.new(SHADOW_NAME)
    shadow.to_mesh(mesh)
    shadow.free()
    attribute = mesh.color_attributes.new(OCCLUSION_ATTRIBUTE, "FLOAT_COLOR", "CORNER")
    mesh.color_attributes.active_color = attribute
    for loop in mesh.loops:
        alpha = SHADOW_DARKNESS if loop.vertex_index == hub_index else 0.0
        attribute.data[loop.index].color = (0.0, 0.0, 0.0, alpha)
    mesh.materials.append(material(CONTACT_SHADOW))
    obj = bpy.data.objects.new(SHADOW_NAME, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _action(armature: bpy.types.Object, name: str, seconds: float, pose_at: Callable[[float], Pose]) -> None:
    """Keys `name` from the pose at each frame of one loop, the last frame equal to the first."""
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    armature.animation_data_create().action = action
    frames = round(seconds * FPS)
    for frame in range(frames + 1):
        pose = pose_at((frame % frames) / FPS)
        for bone in armature.pose.bones:
            bone.rotation_euler = [math.radians(a) for a in pose.rotations.get(bone.name, (0, 0, 0))]
            bone.keyframe_insert("rotation_euler", frame=frame)
        hips = armature.pose.bones["hips"]
        # The hips bone points up: its own y is the world's z.
        hips.location = (0.0, pose.rise - (SEAT_DROP if pose.is_seated else 0.0), 0.0)
        hips.keyframe_insert("location", frame=frame)
        paper = armature.pose.bones["paper"]
        paper.scale = (1, 1, 1) if pose.shows_paper else (0, 0, 0)
        paper.keyframe_insert("scale", frame=frame)
    action.use_frame_range = True
    action.frame_start = 0
    action.frame_end = frames


def _on_circle(radius: float, k: int, sides: int) -> tuple[float, float]:
    angle = 2 * math.pi * k / sides
    return radius * math.cos(angle), radius * math.sin(angle)


def _wave(seconds: float, period: float, amplitude: float, phase: float = 0.0) -> float:
    return amplitude * math.sin(2 * math.pi * (seconds / period + phase))


def _seated(pose: Pose) -> Pose:
    return replace(pose, is_seated=True, rotations={**SEATED_LEGS, **pose.rotations})


def _walk(seconds: float) -> Pose:
    period = 0.6
    swing = _wave(seconds, period, 28)
    return Pose(
        {
            "thigh.L": (-swing, 0, 0),
            "thigh.R": (swing, 0, 0),
            "shin.L": (max(0.0, _wave(seconds, period, 40, 0.5)), 0, 0),
            "shin.R": (max(0.0, _wave(seconds, period, 40)), 0, 0),
            "upper_arm.L": (swing * 0.8, 0, 0),
            "upper_arm.R": (-swing * 0.8, 0, 0),
            "forearm.L": (-12, 0, 0),
            "forearm.R": (-12, 0, 0),
            "spine": (4, 0, 0),
        },
        rise=abs(_wave(seconds, period, 0.025, 0.25)),
    )


def _idle(seconds: float) -> Pose:
    breath = _wave(seconds, 2.0, 1.5)
    return Pose(
        {
            "chest": (breath, 0, 0),
            "head": (-breath, _wave(seconds, 2.0, 5, 0.25), 0),
            "upper_arm.L": (2 + breath, 0, 4),
            "upper_arm.R": (2 + breath, 0, -4),
            "forearm.L": (-8, 0, 0),
            "forearm.R": (-8, 0, 0),
        }
    )


def _typing(seconds: float) -> Pose:
    tap = _wave(seconds, 0.3, 5)
    return _seated(
        Pose(
            {
                "spine": (6, 0, 0),
                "head": (6, 0, 0),
                "upper_arm.L": (-32, 0, 6),
                "upper_arm.R": (-32, 0, -6),
                "forearm.L": (-68 + tap, 0, 0),
                "forearm.R": (-68 - tap, 0, 0),
            }
        )
    )


def _reading(seconds: float) -> Pose:
    nod = _wave(seconds, 0.6, 3)
    return _seated(
        Pose(
            {
                "head": (14 + nod, 0, 0),
                "upper_arm.L": (-24, 0, 10),
                "upper_arm.R": (-24, 0, -10),
                "forearm.L": (-80 + nod, 0, 0),
                "forearm.R": (-80 + nod, 0, 0),
                "paper": (80, 0, 0),
            },
            shows_paper=True,
        )
    )


def _rest(seconds: float) -> Pose:
    breath = _wave(seconds, 2.8, 2)
    return _seated(
        Pose(
            {
                "spine": (-10, 0, 0),
                "chest": (-4 + breath, 0, 0),
                "head": (-6, _wave(seconds, 2.8, 4, 0.25), 0),
                "upper_arm.L": (-18, 0, 8),
                "upper_arm.R": (-18, 0, -8),
                "forearm.L": (-55, 0, 0),
                "forearm.R": (-55, 0, 0),
            }
        )
    )


def _raise_hand(seconds: float) -> Pose:
    return Pose(
        {
            "upper_arm.R": (-168, 0, -6),
            "forearm.R": (_wave(seconds, 0.8, 14), 0, 0),
            "upper_arm.L": (4, 0, 4),
            "forearm.L": (-8, 0, 0),
            "head": (-6, 0, 0),
        }
    )


def _hold_form(seconds: float) -> Pose:
    lift = _wave(seconds, 1.2, 4)
    return Pose(
        {
            "upper_arm.R": (-118 + lift, 0, 4),
            "forearm.R": (-24, 0, 0),
            "upper_arm.L": (-104 + lift, 0, -14),
            "forearm.L": (-36, 0, 0),
            "paper": (50, 0, 0),
            "head": (-4, 0, 0),
        },
        shows_paper=True,
    )


# Manifest animation → the pose at a time into one loop of it.
POSES: dict[str, Callable[[float], Pose]] = {
    "walk": _walk,
    "idle": _idle,
    "typing": _typing,
    "reading": _reading,
    "rest": _rest,
    "raiseHand": _raise_hand,
    "raiseHandSeated": lambda seconds: _seated(_raise_hand(seconds)),
    "holdForm": _hold_form,
    "holdFormSeated": lambda seconds: _seated(_hold_form(seconds)),
}
