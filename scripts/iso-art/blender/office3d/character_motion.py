"""The worker's `walk`, `idle` and `sit` actions, keyed on every frame from
periodic functions of the cycle's phase, so the last frame equals the first
and each loops without a seam.

A walk cycle lasts the 2D walk's four frames of 0.15 s and covers two
strides. The game moves the character across the floor and turns it to one
of eight facings: no action moves or turns the root, so each plays the same
in every direction.

`sit` is seated at a desk, typing, its cycle the 2D typing's two frames of
0.3 s. The game puts its root on the seat surface: the hips drop until the
thighs rest on the root, and the shins hang toward the floor.
"""

import math
from collections.abc import Callable
from dataclasses import dataclass

import bpy
from mathutils import Quaternion, Vector

from .character import BODY_SCALE, HIP_HEIGHT, SHOE_HEIGHT, SIDES, THIGH_DEPTH

FRAMES_PER_SECOND = 40
WALK_CYCLE_SECONDS = 0.6
IDLE_CYCLE_SECONDS = 2.0
SIT_CYCLE_SECONDS = 0.6

WALK_THIGH_SWING_DEG = 26.0
WALK_KNEE_BEND_DEG = 38.0
WALK_ARM_SWING_DEG = 22.0
WALK_ELBOW_BEND_DEG = 18.0
WALK_LEAN_DEG = 4.0
WALK_TWIST_DEG = 6.0
ARM_SPREAD_DEG = 4.0

IDLE_BREATH_UNITS = 0.012
IDLE_ARM_SPREAD_DEG = 2.5
IDLE_ELBOW_BEND_DEG = 6.0
IDLE_NOD_DEG = 2.0

SIT_THIGH_DEG = 80.0
SIT_KNEE_DEG = 80.0
SIT_UPPER_ARM_DEG = 30.0
SIT_FOREARM_DEG = 60.0
SIT_LEAN_DEG = 5.0
SIT_TAP_DEG = 4.0
SIT_HIP_DROP = (HIP_HEIGHT - THIGH_DEPTH / 2) * BODY_SCALE
"""How far the hips drop from standing so the thighs' undersides rest on the root."""

LEG_LENGTH = (HIP_HEIGHT - SHOE_HEIGHT) * BODY_SCALE
WALK_STRIDE_UNITS = 2 * LEG_LENGTH * math.sin(math.radians(WALK_THIGH_SWING_DEG))
"""Ground covered by one step: heel to heel at the widest pose. A cycle is
two steps, so the game walks at 2 * WALK_STRIDE_UNITS per WALK_CYCLE_SECONDS
to keep the feet from sliding."""

X_AXIS = Vector((1, 0, 0))
Y_AXIS = Vector((0, 1, 0))
Z_AXIS = Vector((0, 0, 1))


@dataclass(frozen=True, slots=True)
class BonePose:
    """A rotation and an offset in the armature's rest space."""

    rotation: Quaternion
    offset: Vector


Pose = dict[str, BonePose]


def build_actions(armature: bpy.types.Object) -> dict[str, bpy.types.Action]:
    bpy.context.scene.render.fps = FRAMES_PER_SECOND
    armature.animation_data_create()
    actions = {
        "walk": _bake_action(armature, "walk", WALK_CYCLE_SECONDS, walk_pose),
        "idle": _bake_action(armature, "idle", IDLE_CYCLE_SECONDS, idle_pose),
        "sit": _bake_action(armature, "sit", SIT_CYCLE_SECONDS, sit_pose),
    }
    armature.animation_data.action = None
    for bone in armature.pose.bones:
        bone.rotation_quaternion = Quaternion()
        bone.location = Vector()
    return actions


def walk_pose(phase: float) -> Pose:
    """phase 0 passes the left foot under the hips with the right leg
    swinging forward, pi / 2 lands the right heel ahead."""
    swing = math.sin(phase)
    drop = LEG_LENGTH * (1 - math.cos(math.radians(WALK_THIGH_SWING_DEG))) * swing**2
    pose: Pose = {
        "hips": BonePose(_turn(Z_AXIS, WALK_TWIST_DEG * swing), Vector((0, 0, -drop))),
        "spine": BonePose(_turn(Z_AXIS, -2 * WALK_TWIST_DEG * swing) @ _turn(X_AXIS, WALK_LEAN_DEG), Vector()),
        "head": BonePose(_turn(Z_AXIS, WALK_TWIST_DEG * swing), Vector()),
    }
    for suffix, side in SIDES.items():
        forward = swing if side < 0 else -swing
        swinging = max(0.0, math.cos(phase) if side < 0 else -math.cos(phase))
        pose[f"thigh.{suffix}"] = BonePose(_limb_forward(WALK_THIGH_SWING_DEG * forward), Vector())
        pose[f"shin.{suffix}"] = BonePose(_limb_forward(-WALK_KNEE_BEND_DEG * swinging), Vector())
        pose[f"upper_arm.{suffix}"] = BonePose(_limb_out(side, ARM_SPREAD_DEG) @ _limb_forward(-WALK_ARM_SWING_DEG * forward), Vector())
        pose[f"forearm.{suffix}"] = BonePose(_limb_forward(WALK_ELBOW_BEND_DEG), Vector())
    return pose


def idle_pose(phase: float) -> Pose:
    breath = (1 - math.cos(phase)) / 2
    pose: Pose = {
        "spine": BonePose(Quaternion(), Vector((0, 0, IDLE_BREATH_UNITS * breath))),
        "head": BonePose(_turn(X_AXIS, IDLE_NOD_DEG * breath), Vector()),
    }
    for suffix, side in SIDES.items():
        pose[f"upper_arm.{suffix}"] = BonePose(_limb_out(side, ARM_SPREAD_DEG + IDLE_ARM_SPREAD_DEG * breath), Vector())
        pose[f"forearm.{suffix}"] = BonePose(_limb_forward(IDLE_ELBOW_BEND_DEG), Vector())
    return pose


def sit_pose(phase: float) -> Pose:
    """Seated, leaning a little toward the desk, the hands tapping in turn."""
    tap = math.sin(phase)
    pose: Pose = {
        "hips": BonePose(Quaternion(), Vector((0, 0, -SIT_HIP_DROP))),
        "spine": BonePose(_turn(X_AXIS, SIT_LEAN_DEG), Vector()),
        "head": BonePose(_turn(X_AXIS, IDLE_NOD_DEG * (1 + tap) / 2), Vector()),
    }
    for suffix, side in SIDES.items():
        pose[f"thigh.{suffix}"] = BonePose(_limb_forward(SIT_THIGH_DEG), Vector())
        pose[f"shin.{suffix}"] = BonePose(_limb_forward(-SIT_KNEE_DEG), Vector())
        pose[f"upper_arm.{suffix}"] = BonePose(_limb_out(side, ARM_SPREAD_DEG) @ _limb_forward(SIT_UPPER_ARM_DEG), Vector())
        pose[f"forearm.{suffix}"] = BonePose(_limb_forward(SIT_FOREARM_DEG + SIT_TAP_DEG * tap * side), Vector())
    return pose


def _bake_action(armature: bpy.types.Object, name: str, cycle_seconds: float, pose_at: Callable[[float], Pose]) -> bpy.types.Action:
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    armature.animation_data.action = action
    frames = round(cycle_seconds * FRAMES_PER_SECOND)
    for frame in range(frames + 1):
        _apply(armature, pose_at(2 * math.pi * frame / frames))
        for bone in armature.pose.bones:
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
            bone.keyframe_insert("location", frame=frame, group=bone.name)
    return action


def _apply(armature: bpy.types.Object, pose: Pose) -> None:
    for bone in armature.pose.bones:
        bone.rotation_mode = "QUATERNION"
        target = pose.get(bone.name, BonePose(Quaternion(), Vector()))
        rest = bone.bone.matrix_local.to_3x3()
        to_local = rest.inverted()
        bone.rotation_quaternion = (to_local @ target.rotation.to_matrix() @ rest).to_quaternion()
        bone.location = to_local @ target.offset


def _turn(axis: Vector, degrees: float) -> Quaternion:
    return Quaternion(axis, math.radians(degrees))


def _limb_forward(degrees: float) -> Quaternion:
    """Swings a hanging limb's far end forward (toward -Y) by `degrees`."""
    return _turn(X_AXIS, -degrees)


def _limb_out(side: int, degrees: float) -> Quaternion:
    """Raises a hanging limb sideways, away from the body, by `degrees`."""
    return _turn(Y_AXIS, -side * degrees)
