"""The seated rest, for a sitter with nothing to type on or nothing to do:
the typing pose's legs, its pelvis on the cushion and its soles on the
floor, the upper body upright and breathing, each hand resting on its thigh
(`sit`), and the same sitter raising its right hand to the human
(`sit_raise_hand`).

A resting hand lies along its thigh, turned a little inward and its
fingertips pitched a little down, and is settled until its lowest point over
the thigh touches the thigh's top under it, measured on the skinned mesh as
the hands on the keys are. No keyboard is involved, so the contact is the
figure's own and holds at every seat, and only the soles are measured
seat by seat (`contact_proof`).
"""

import math
from collections.abc import Callable
from dataclasses import dataclass, replace

import bpy
import numpy as np
from mathutils import Vector

from .rig import SIDES, RigMap, posed_head, reset_pose, rest_head
from .seated_pose import CONTACT_CORRECTIONS, CONTACT_TOLERANCE, FRAMES_PER_SECOND, SeatedPose, VertexGroups, apply_seated_pose, millimetres, pitched

REST_LEAN_DEG = 0.0
BREATH_LEAN_DEG = 1.5
"""The upper body sways this far forward with each breath and back."""
BREATH_NOD_DEG = 1.0
SIT_CYCLE_SECONDS = 2.4
HAND_ALONG_THIGH = 0.6
"""A resting hand's middle lies this share of the way from the hip joint to the knee."""
REST_HAND_PITCH_DEG = 12.0
REST_HAND_INWARD_DEG = 8.0
SETTLE_LIFT = 0.1
"""A resting wrist starts this far above where its hand would touch, and is settled down."""
RAISED_SIDE = "R"
RAISE_CYCLE_SECONDS = 1.2
RAISE_REACH = 0.96
"""The raised wrist stands this share of the arm's length from the shoulder: the elbow just bent."""
RAISE_DIRECTION = (0.18, -0.12, 1.0)
"""From the shoulder to the raised wrist, per side's X: up, a little out and forward."""
RAISED_HAND_PITCH_DEG = -75.0
"""The raised hand's fingertips point up, tipped a little forward."""
WAVE_DEG = 30.0
"""The raised hand sways this far either way."""


class RestError(RuntimeError):
    pass


@dataclass
class RestLoop:
    action: bpy.types.Action
    thigh_gap_mm: dict[str, list[float]]
    """Gap between each resting hand's lowest point and its thigh's top under it, on every frame."""


def solve_resting_pose(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, seated: SeatedPose) -> SeatedPose:
    """`seated`'s legs and pelvis with the upper body upright and each hand settled on its thigh."""
    pose = _copy(seated, lean_deg=REST_LEAN_DEG)
    for side, sign in SIDES.items():
        inward = math.radians(REST_HAND_INWARD_DEG)
        pose.hand_direction[side] = Vector((-sign * math.sin(inward), -math.cos(inward), 0.0))
    pitches = dict.fromkeys(SIDES, REST_HAND_PITCH_DEG)
    apply_seated_pose(armature, rig, pose, pitches=pitches)
    for side in SIDES:
        leg, arm = rig.legs[side], rig.arms[side]
        middle = posed_head(armature, leg.thigh).lerp(posed_head(armature, leg.shin), HAND_ALONG_THIGH)
        hand_length = (arm.hand_end(armature) - rest_head(armature, arm.hand)).length
        pose.wrist_targets[side] = middle - pitched(pose.hand_direction[side], REST_HAND_PITCH_DEG) * hand_length / 2 + Vector((0.0, 0.0, SETTLE_LIFT))
    _settle_hands_on_thighs(armature, groups, rig, pose, tuple(SIDES), pitches)
    return pose


def bake_sitting_loop(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, rest: SeatedPose, name: str) -> RestLoop:
    """The action `name`: the resting pose breathing, the upper body swaying
    a little forward and back, both hands on the thighs on every frame."""

    def settle(phase: float) -> dict[str, float]:
        breath = (1 - math.cos(phase)) / 2
        pose = _copy(rest, lean_deg=REST_LEAN_DEG + BREATH_LEAN_DEG * breath)
        return _settle_hands_on_thighs(armature, groups, rig, pose, tuple(SIDES), dict.fromkeys(SIDES, REST_HAND_PITCH_DEG), BREATH_NOD_DEG * breath)

    return _bake(armature, name, SIT_CYCLE_SECONDS, settle)


def bake_raising_loop(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, rest: SeatedPose, name: str) -> RestLoop:
    """The action `name`: the resting pose with the right arm raised over the
    head, its hand swaying side to side, the left hand on its thigh."""
    apply_seated_pose(armature, rig, rest, pitches=dict.fromkeys(SIDES, REST_HAND_PITCH_DEG))
    arm = rig.arms[RAISED_SIDE]
    shoulder = posed_head(armature, arm.upper)
    length = (rest_head(armature, arm.fore) - rest_head(armature, arm.upper)).length + (rest_head(armature, arm.hand) - rest_head(armature, arm.fore)).length
    out, forward, up = RAISE_DIRECTION
    raised = shoulder + Vector((SIDES[RAISED_SIDE] * out, forward, up)).normalized() * length * RAISE_REACH
    resting = tuple(side for side in SIDES if side != RAISED_SIDE)
    pitches = {side: RAISED_HAND_PITCH_DEG if side == RAISED_SIDE else REST_HAND_PITCH_DEG for side in SIDES}

    def settle(phase: float) -> dict[str, float]:
        wave = math.radians(WAVE_DEG * math.sin(phase))
        pose = _copy(rest)
        pose.wrist_targets[RAISED_SIDE] = raised.copy()
        pose.hand_direction[RAISED_SIDE] = Vector((math.sin(wave), -math.cos(wave), 0.0))
        return _settle_hands_on_thighs(armature, groups, rig, pose, resting, pitches)

    return _bake(armature, name, RAISE_CYCLE_SECONDS, settle)


def _copy(pose: SeatedPose, **changes: object) -> SeatedPose:
    """`pose` with `changes`, sharing none of its vectors or tables, which posing writes to."""
    copied = replace(
        pose,
        pelvis_offset=pose.pelvis_offset.copy(),
        wrist_targets={side: target.copy() for side, target in pose.wrist_targets.items()},
        hand_direction={side: direction.copy() for side, direction in pose.hand_direction.items()},
        elbow_deg={},
        knee_deg={},
        ankle_offset=dict(pose.ankle_offset),
        sole_gap_m=dict(pose.sole_gap_m),
        reach_ratio={},
        shoulder={},
    )
    return replace(copied, **changes)


def heights_under(triangles: np.ndarray, points: np.ndarray) -> np.ndarray:
    """For each point (x, y), the highest point of the triangles (n x 3 x 3) a
    plumb line through it meets, -inf where it meets none."""
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    denominator = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    usable = np.abs(denominator) > 1e-12
    safe = np.where(usable, denominator, 1.0)
    x, y = points[:, 0:1], points[:, 1:2]
    u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / safe
    v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / safe
    inside = usable & (u >= 0) & (v >= 0) & (u + v <= 1)
    heights = u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2]
    return np.where(inside, heights, -np.inf).max(axis=1)


def thigh_gap(groups: VertexGroups, rig: RigMap, side: str) -> float:
    """How far the lowest point of the hand over its thigh stands above the thigh's top under it."""
    hand = groups.positions(rig.hand_bones[side])
    tops = heights_under(groups.triangles((rig.legs[side].thigh,)), hand[:, :2])
    over = np.isfinite(tops)
    if not over.any():
        raise RestError(f"the {side} hand rests nowhere over its thigh")
    return float((hand[over, 2] - tops[over]).min())


def _settle_hands_on_thighs(
    armature: bpy.types.Object,
    groups: VertexGroups,
    rig: RigMap,
    pose: SeatedPose,
    sides: tuple[str, ...],
    pitches: dict[str, float],
    nod_deg: float = 0.0,
) -> dict[str, float]:
    """Moves each of `sides`' wrists in `pose` up or down until its hand
    touches its thigh, and returns each one's last gap."""
    gaps: dict[str, float] = {}
    for _ in range(CONTACT_CORRECTIONS):
        apply_seated_pose(armature, rig, pose, nod_deg, pitches=pitches)
        gaps = {side: thigh_gap(groups, rig, side) for side in sides}
        if all(abs(gap) <= CONTACT_TOLERANCE for gap in gaps.values()):
            break
        for side, gap in gaps.items():
            pose.wrist_targets[side] = pose.wrist_targets[side] - Vector((0.0, 0.0, gap))
    return gaps


def _bake(armature: bpy.types.Object, name: str, cycle_seconds: float, settle: Callable[[float], dict[str, float]]) -> RestLoop:
    """Keys `settle` at the phase of every frame of one cycle, the last frame equal to the first."""
    bpy.context.scene.render.fps = FRAMES_PER_SECOND
    armature.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    armature.animation_data.action = action
    frames = round(cycle_seconds * FRAMES_PER_SECOND)
    gaps: dict[str, list[float]] = {}
    for frame in range(frames + 1):
        for side, gap in settle(2 * math.pi * frame / frames).items():
            gaps.setdefault(side, []).append(millimetres(gap))
        for bone in armature.pose.bones:
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
            bone.keyframe_insert("location", frame=frame, group=bone.name)
    armature.animation_data.action = None
    reset_pose(armature)
    return RestLoop(action, gaps)
