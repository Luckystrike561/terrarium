"""The B figure's `walk` and `idle` actions, keyed on every frame from
periodic functions of the cycle's phase like the office worker's, scaled
to the figure's own leg length so its stride and hip drop stay true at any
head ratio, and `raise_hand`, the idle with the right arm raised and its
hand swaying. Its seated actions are solved against the keyboard
(`seated_pose`) and the thighs (`seated_rest`)."""

import math
from collections.abc import Callable

import bpy
from mathutils import Quaternion, Vector

from .figure import ANKLE_HEIGHT, Proportions
from .rig import SIDES, reset_pose

FRAMES_PER_SECOND = 40
WALK_CYCLE_SECONDS = 0.8
IDLE_CYCLE_SECONDS = 2.0
THIGH_SWING_DEG = 24.0
KNEE_BEND_DEG = 40.0
ARM_SWING_DEG = 18.0
ELBOW_BEND_DEG = 14.0
ARM_SPREAD_DEG = 4.0
WALK_LEAN_DEG = 3.0
WALK_TWIST_DEG = 5.0
IDLE_BREATH_M = 0.008
IDLE_NOD_DEG = 1.5
RAISE_CYCLE_SECONDS = 1.2
RAISED_SIDE = "R"
RAISE_SWING_DEG = 165.0
"""The raised arm swings forward and up this far from hanging: over the head, a little in front."""
RAISE_OUT_DEG = 14.0
RAISE_WAVE_DEG = 10.0
"""The raised arm sways out and back in this far either way."""
RAISE_ELBOW_DEG = 12.0

X_AXIS = Vector((1, 0, 0))
Y_AXIS = Vector((0, 1, 0))
Z_AXIS = Vector((0, 0, 1))

Pose = dict[str, tuple[Quaternion, Vector]]


def walk_stride_m(body: Proportions) -> float:
    """Ground one cycle covers: two steps, heel to heel at the widest pose."""
    return 2 * 2 * (body.hip - ANKLE_HEIGHT) * math.sin(math.radians(THIGH_SWING_DEG))


def bake_walk_and_idle(armature: bpy.types.Object, body: Proportions) -> list[bpy.types.Action]:
    bpy.context.scene.render.fps = FRAMES_PER_SECOND
    armature.animation_data_create()
    leg = body.hip - ANKLE_HEIGHT
    actions = [
        _bake(armature, "walk", WALK_CYCLE_SECONDS, lambda phase: _walk_pose(phase, leg)),
        _bake(armature, "idle", IDLE_CYCLE_SECONDS, _idle_pose),
    ]
    armature.animation_data.action = None
    reset_pose(armature)
    return actions


def bake_raised_hand(armature: bpy.types.Object) -> bpy.types.Action:
    """`raise_hand`: the idle breathing with the right arm raised, swaying out and in."""
    bpy.context.scene.render.fps = FRAMES_PER_SECOND
    armature.animation_data_create()
    action = _bake(armature, "raise_hand", RAISE_CYCLE_SECONDS, _raised_hand_pose)
    armature.animation_data.action = None
    reset_pose(armature)
    return action


def _walk_pose(phase: float, leg: float) -> Pose:
    swing = math.sin(phase)
    drop = leg * (1 - math.cos(math.radians(THIGH_SWING_DEG))) * swing**2
    pose: Pose = {
        "hips": (_turn(Z_AXIS, WALK_TWIST_DEG * swing), Vector((0, 0, -drop))),
        "spine": (_turn(Z_AXIS, -2 * WALK_TWIST_DEG * swing) @ _turn(X_AXIS, WALK_LEAN_DEG), Vector()),
        "head": (_turn(Z_AXIS, WALK_TWIST_DEG * swing), Vector()),
    }
    for side, sign in SIDES.items():
        forward = swing if sign < 0 else -swing
        lifting = max(0.0, math.cos(phase) if sign < 0 else -math.cos(phase))
        pose[f"thigh.{side}"] = (_forward(THIGH_SWING_DEG * forward), Vector())
        pose[f"shin.{side}"] = (_forward(-KNEE_BEND_DEG * lifting), Vector())
        pose[f"upper_arm.{side}"] = (_out(sign, ARM_SPREAD_DEG) @ _forward(-ARM_SWING_DEG * forward), Vector())
        pose[f"forearm.{side}"] = (_forward(ELBOW_BEND_DEG), Vector())
    return pose


def _idle_pose(phase: float) -> Pose:
    breath = (1 - math.cos(phase)) / 2
    pose: Pose = {
        "spine": (Quaternion(), Vector((0, 0, IDLE_BREATH_M * breath))),
        "head": (_turn(X_AXIS, IDLE_NOD_DEG * breath), Vector()),
    }
    for side, sign in SIDES.items():
        pose[f"upper_arm.{side}"] = (_out(sign, ARM_SPREAD_DEG + 2 * breath), Vector())
        pose[f"forearm.{side}"] = (_forward(6.0), Vector())
    return pose


def _raised_hand_pose(phase: float) -> Pose:
    pose = _idle_pose(phase)
    sign = SIDES[RAISED_SIDE]
    pose[f"upper_arm.{RAISED_SIDE}"] = (_out(sign, RAISE_OUT_DEG + RAISE_WAVE_DEG * math.sin(phase)) @ _forward(RAISE_SWING_DEG), Vector())
    pose[f"forearm.{RAISED_SIDE}"] = (_forward(RAISE_ELBOW_DEG), Vector())
    return pose


def _bake(armature: bpy.types.Object, name: str, cycle_seconds: float, pose_at: Callable[[float], Pose]) -> bpy.types.Action:
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    armature.animation_data.action = action
    frames = round(cycle_seconds * FRAMES_PER_SECOND)
    for frame in range(frames + 1):
        pose = pose_at(2 * math.pi * frame / frames)
        for bone in armature.pose.bones:
            bone.rotation_mode = "QUATERNION"
            rotation, offset = pose.get(bone.name, (Quaternion(), Vector()))
            rest = bone.bone.matrix_local.to_3x3()
            to_local = rest.inverted()
            bone.rotation_quaternion = (to_local @ rotation.to_matrix() @ rest).to_quaternion()
            bone.location = to_local @ offset
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
            bone.keyframe_insert("location", frame=frame, group=bone.name)
    return action


def _turn(axis: Vector, degrees: float) -> Quaternion:
    return Quaternion(axis, math.radians(degrees))


def _forward(degrees: float) -> Quaternion:
    """Swings a hanging limb's far end forward (toward -Y)."""
    return _turn(X_AXIS, -degrees)


def _out(sign: int, degrees: float) -> Quaternion:
    """Raises a hanging limb sideways, away from the body."""
    return _turn(Y_AXIS, -sign * degrees)
