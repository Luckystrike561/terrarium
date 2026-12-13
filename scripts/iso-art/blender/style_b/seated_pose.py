"""The seated typing pose, solved against the keyboard rather than keyed by
eye, for any skeleton a RigMap describes.

The sitter's root stands on the seat point (`ergonomics`), facing -Y. The
pose is built joint by joint:

1. The pelvis drops until the hip joints are HIP_BACK_Y behind the seat
   point, then the skinned thighs are measured and the pelvis moved again
   until their undersides sink CUSHION_SINK into the cushion.
2. The upper body leans toward the desk by the smallest angle, from
   LEAN_MIN_DEG up, that brings the wrists within REACH_LIMIT of the arms'
   full length: an elbow left visibly bent, never a locked arm.
3. Each thigh runs forward from the hip, sloping down just enough for the
   shin, tilted a little forward, to put the ankle at its standing height.
4. Each arm is a two-bone limb from the shoulder to a wrist placed so the
   hand, lying flat and turned HAND_INWARD_DEG toward the middle, covers
   its half of the home row. The skinned hand is then measured and the
   wrist moved by what is left: the lowest point of the hand to REST_GAP
   above the key tops, the middle of its contact patch onto the home row.

The keyboard never moves: only the body does. `measure_contact` reads the
skinned mesh, the same vertices the export draws, which is the proof.
"""

import math
from dataclasses import dataclass, field

import bpy
import numpy as np
from mathutils import Vector

from .ergonomics import KEYBOARD_SIZE, SEAT_DEPTH, SEAT_HEIGHT, KeyboardTarget
from .rig import SIDES, ArmChain, LegChain, RigMap, aim, curl_fingers, move, posed_head, reset_pose, rest_head, solve_two_bone, turn_about_x

HIP_BACK_Y = 0.03
"""Hip joints sit this far behind the seat point, a little back of the cushion's middle."""
CUSHION_SINK = 0.008
FIRST_THIGH_HALF = 0.08
LEAN_MIN_DEG = 6.0
LEAN_MAX_DEG = 24.0
LEAN_STEP_DEG = 1.0
REACH_LIMIT = 0.9
HEAD_SHARE_OF_LEAN = 0.35
"""The head turns back up by this much of the lean, to look at the screen."""
HAND_INWARD_DEG = 12.0
REST_GAP = 0.001
CONTACT_PATCH = 0.006
"""Hand vertices this close to the hand's lowest point count as touching."""
CORRECTIONS = 3
ARM_POLE = (0.6, 0.45, -0.65)
"""Elbows bend out, back and down from the shoulder-wrist line, per side's X."""
THIGH_SLOPE_MIN_DEG = 2.0
THIGH_SLOPE_MAX_DEG = 5.0
"""Steeper, a thigh would sink into the cushion's front edge: a figure whose
shins are too short for the seat lets its feet hang instead."""
SEAT_REAR_REACH = 0.05
"""The thighs bear on the cushion from its back edge to this far in front of the seat point."""
SHIN_FORWARD_DEG = 6.0
"""Shins tilt this far forward from vertical, feet a little ahead of the knees."""
FINGER_CURL_DEG = 14.0
"""A Quaternius finger joint's curl, so the fingertips come down onto the keys."""

TYPE_CYCLE_SECONDS = 1.2
FRAMES_PER_SECOND = 40
TAP_LIFT = 0.006
"""A tapping hand rises at most this far off the keys, then comes back down onto them."""
TAP_DRIFT = 0.006
NOD_DEG = 1.5


@dataclass
class SeatedPose:
    lean_deg: float
    pelvis_offset: Vector
    wrist_targets: dict[str, Vector]
    hand_direction: dict[str, Vector]
    elbow_deg: dict[str, float] = field(default_factory=dict)
    knee_deg: dict[str, float] = field(default_factory=dict)
    foot_lift_m: dict[str, float] = field(default_factory=dict)
    """How far each foot hangs above the floor: 0 when it reaches it."""
    reach_ratio: dict[str, float] = field(default_factory=dict)
    shoulder: dict[str, Vector] = field(default_factory=dict)
    hip_joint_z: float = 0.0


@dataclass(frozen=True, slots=True)
class HandContact:
    gap_m: float
    """Lowest point of the hand above the key tops."""
    centre: Vector
    """Middle of the vertices touching."""
    on_keyboard: bool
    """The touching vertices' middle lies within the keyboard's top."""


class VertexGroups:
    """The skinned mesh's vertices by the bone that moves them most, read back deformed."""

    def __init__(self, meshes: list[bpy.types.Object]) -> None:
        self._meshes = meshes
        self._by_bone: list[dict[str, np.ndarray]] = []
        for mesh in meshes:
            names = {group.index: group.name for group in mesh.vertex_groups}
            heaviest: dict[str, list[int]] = {}
            for vertex in mesh.data.vertices:
                if not vertex.groups:
                    continue
                best = max(vertex.groups, key=lambda membership: membership.weight)
                heaviest.setdefault(names[best.group], []).append(vertex.index)
            self._by_bone.append({name: np.array(indices) for name, indices in heaviest.items()})

    def positions(self, bones: tuple[str, ...]) -> np.ndarray:
        depsgraph = bpy.context.evaluated_depsgraph_get()
        found = []
        for mesh, by_bone in zip(self._meshes, self._by_bone, strict=True):
            indices = [by_bone[bone] for bone in bones if bone in by_bone]
            if not indices:
                continue
            evaluated = mesh.evaluated_get(depsgraph)
            data = evaluated.to_mesh()
            coordinates = np.empty(len(data.vertices) * 3)
            data.vertices.foreach_get("co", coordinates)
            evaluated.to_mesh_clear()
            matrix = np.array(mesh.matrix_world)
            local = coordinates.reshape(-1, 3)[np.concatenate(indices)]
            found.append(local @ matrix[:3, :3].T + matrix[:3, 3])
        return np.concatenate(found)


def solve_seated_pose(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, target: KeyboardTarget) -> SeatedPose:
    reset_pose(armature)
    hip_rest = sum((rest_head(armature, leg.thigh) for leg in rig.legs.values()), Vector()) / len(rig.legs)
    pelvis_offset = Vector((0.0, HIP_BACK_Y, SEAT_HEIGHT + FIRST_THIGH_HALF)) - hip_rest
    pose = SeatedPose(LEAN_MIN_DEG, pelvis_offset, {}, {})
    for side, sign in SIDES.items():
        inward = math.radians(HAND_INWARD_DEG)
        pose.hand_direction[side] = Vector((-sign * math.sin(inward), -math.cos(inward), 0.0))
        pose.wrist_targets[side] = Vector((sign * target.half_span, target.home_row_y, target.key_top_z)) + Vector((sign * math.sin(inward), math.cos(inward), 0.0)) * 0.08
    for _ in range(CORRECTIONS):
        apply_seated_pose(armature, rig, pose)
        pose.pelvis_offset.z += SEAT_HEIGHT - CUSHION_SINK - _thigh_underside(groups, rig)
    while True:
        for _ in range(CORRECTIONS):
            apply_seated_pose(armature, rig, pose)
            for side in SIDES:
                _rest_hand_on_home_row(armature, groups, rig, side, target, pose)
        apply_seated_pose(armature, rig, pose)
        if max(pose.reach_ratio.values()) <= REACH_LIMIT or pose.lean_deg >= LEAN_MAX_DEG:
            return pose
        pose.lean_deg += LEAN_STEP_DEG


def _rest_hand_on_home_row(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, side: str, target: KeyboardTarget, pose: SeatedPose) -> None:
    """Aims the wrist at where it is now plus what the skinned hand still
    misses: its lowest point onto REST_GAP above the key tops, its contact
    patch onto the home row. Measured from where the wrist got to rather
    than where it was aimed, so a target out of reach does not run away."""
    contact = measure_contact(groups, rig, side, target)
    wrist = posed_head(armature, rig.arms[side].hand)
    pose.wrist_targets[side] = wrist + Vector((SIDES[side] * target.half_span - contact.centre.x, target.home_row_y - contact.centre.y, REST_GAP - contact.gap_m))


def _thigh_underside(groups: VertexGroups, rig: RigMap) -> float:
    """The lowest point of the thighs over the back of the cushion, under the hips, where they bear on it."""
    points = groups.positions(rig.thigh_bones)
    over_seat = points[(points[:, 1] >= -SEAT_REAR_REACH) & (points[:, 1] <= SEAT_DEPTH / 2)]
    return float(over_seat[:, 2].min())


def apply_seated_pose(armature: bpy.types.Object, rig: RigMap, pose: SeatedPose, nod_deg: float = 0.0, offsets: dict[str, Vector] | None = None) -> None:
    reset_pose(armature)
    move(armature, rig.pelvis, pose.pelvis_offset)
    turn_about_x(armature, rig.lean, pose.lean_deg)
    turn_about_x(armature, rig.head, pose.lean_deg * (1 - HEAD_SHARE_OF_LEAN) + nod_deg)
    pose.hip_joint_z = sum(posed_head(armature, leg.thigh).z for leg in rig.legs.values()) / len(rig.legs)
    for side, leg in rig.legs.items():
        _place_leg(armature, side, leg, pose)
    for side, arm in rig.arms.items():
        target = pose.wrist_targets[side] + (offsets[side] if offsets else Vector())
        _place_arm(armature, side, arm, target, pose)


def _place_leg(armature: bpy.types.Object, side: str, leg: LegChain, pose: SeatedPose) -> None:
    """The thigh slopes down from the hip just enough for the shin, tilted
    SHIN_FORWARD_DEG, to bring the ankle to its standing height; a leg too
    short for the seat stops at THIGH_SLOPE_MAX_DEG and lets the foot hang."""
    hip = posed_head(armature, leg.thigh)
    knee_rest = rest_head(armature, leg.shin)
    ankle_rest = leg.leg_end(armature)
    thigh_rest = knee_rest - rest_head(armature, leg.thigh)
    shin_rest = ankle_rest - knee_rest
    thigh, shin = thigh_rest.length, shin_rest.length
    drop = hip.z - ankle_rest.z - shin * math.cos(math.radians(SHIN_FORWARD_DEG))
    slope = math.degrees(math.asin(max(-1.0, min(1.0, drop / thigh))))
    slope = math.radians(max(THIGH_SLOPE_MIN_DEG, min(THIGH_SLOPE_MAX_DEG, slope)))
    knee = hip + Vector((0.0, -math.cos(slope), -math.sin(slope))) * thigh
    shin_tilt = math.acos(max(-1.0, min(1.0, (knee.z - ankle_rest.z) / shin)))
    ankle = knee + Vector((0.0, -math.sin(shin_tilt), -math.cos(shin_tilt))) * shin
    aim(armature, leg.thigh, thigh_rest, knee - hip)
    aim(armature, leg.shin, shin_rest, ankle - knee)
    if leg.foot is not None:
        move(armature, leg.foot, ankle - ankle_rest)
    pose.knee_deg[side] = 180.0 - math.degrees((knee - hip).angle(ankle - knee))
    pose.foot_lift_m[side] = ankle.z - ankle_rest.z


def _place_arm(armature: bpy.types.Object, side: str, arm: ArmChain, wrist: Vector, pose: SeatedPose) -> None:
    shoulder = posed_head(armature, arm.upper)
    upper_rest = rest_head(armature, arm.fore) - rest_head(armature, arm.upper)
    fore_rest = rest_head(armature, arm.hand) - rest_head(armature, arm.fore)
    hand_rest = arm.hand_end(armature) - rest_head(armature, arm.hand)
    pole = Vector((SIDES[side] * ARM_POLE[0], ARM_POLE[1], ARM_POLE[2]))
    limb = solve_two_bone(shoulder, wrist, upper_rest.length, fore_rest.length, pole)
    aim(armature, arm.upper, upper_rest, limb.middle - shoulder)
    aim(armature, arm.fore, fore_rest, limb.end - limb.middle)
    aim(armature, arm.hand, hand_rest, pose.hand_direction[side])
    if arm.fingers:
        curl_fingers(armature, arm.fingers, FINGER_CURL_DEG)
    pose.elbow_deg[side] = limb.bend_deg
    pose.reach_ratio[side] = limb.reach_ratio
    pose.shoulder[side] = shoulder


def measure_contact(groups: VertexGroups, rig: RigMap, side: str, target: KeyboardTarget) -> HandContact:
    points = groups.positions(rig.hand_bones[side])
    lowest = points[:, 2].min()
    touching = points[points[:, 2] <= lowest + CONTACT_PATCH]
    centre = Vector(touching.mean(axis=0))
    width, depth, _ = KEYBOARD_SIZE
    on_keyboard = abs(centre.x) <= width / 2 and target.keyboard_front_y - depth <= centre.y <= target.keyboard_front_y
    return HandContact(float(lowest - target.key_top_z), centre, on_keyboard)


@dataclass
class TypingLoop:
    action: bpy.types.Action
    gap_mm: dict[str, tuple[float, float]]
    """Lowest and highest gap between each hand and the key tops over the loop."""
    always_on_keyboard: bool


def bake_typing_loop(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, pose: SeatedPose, target: KeyboardTarget) -> TypingLoop:
    """The `type` action: the solved pose, each hand in turn lifting off the
    keys and tapping back down, both drifting along the row, a small nod.
    Keyed on every frame, the last equal to the first."""
    bpy.context.scene.render.fps = FRAMES_PER_SECOND
    armature.animation_data_create()
    action = bpy.data.actions.new("type")
    action.use_fake_user = True
    armature.animation_data.action = action
    frames = round(TYPE_CYCLE_SECONDS * FRAMES_PER_SECOND)
    gaps: dict[str, list[float]] = {side: [] for side in SIDES}
    always_on = True
    for frame in range(frames + 1):
        phase = 2 * math.pi * frame / frames
        offsets = {side: _tap_offset(phase, sign) for side, sign in SIDES.items()}
        apply_seated_pose(armature, rig, pose, NOD_DEG * math.sin(phase), offsets)
        for bone in armature.pose.bones:
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
            bone.keyframe_insert("location", frame=frame, group=bone.name)
        for side in SIDES:
            contact = measure_contact(groups, rig, side, target)
            gaps[side].append(contact.gap_m * 1000)
            always_on = always_on and contact.on_keyboard
    armature.animation_data.action = None
    # The glTF exporter evaluates the skinned mesh in the armature's current
    # pose: left seated, the mesh would ship seated and be posed again by the skin.
    reset_pose(armature)
    return TypingLoop(action, {side: (round(min(values), 1), round(max(values), 1)) for side, values in gaps.items()}, always_on)


def _tap_offset(phase: float, sign: int) -> Vector:
    """Left taps in the first half of the cycle, right in the second, twice each."""
    tap = math.sin(2 * phase) * sign
    lift = TAP_LIFT * max(0.0, tap) ** 2
    return Vector((TAP_DRIFT * math.sin(phase), 0.0, lift))
