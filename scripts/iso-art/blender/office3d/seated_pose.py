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
   shin, tilted a little forward, to put the ankle at its standing height,
   the foot kept level. The skinned shoe is then measured and the ankle
   moved by what is left, so the lowest point of the sole is on the floor.
4. Each arm is a two-bone limb from the shoulder to a wrist placed so the
   hand, fingertips pitched REST_PITCH_DEG down and turned HAND_INWARD_DEG
   toward the middle, covers its half of the home row. The skinned hand is
   then measured and the wrist moved by what is left: the lowest point of
   the hand onto the key tops, the middle of its contact patch onto the
   home row.

The keyboard never moves: only the body does. `measure_contact` reads the
skinned mesh, the same vertices the export draws, which is the proof.

The pose types (`bake_typing_loop`) and reads (`bake_reading_loop`): the
reading sitter keeps both hands resting on the home row and scans the
screen with its head.
"""

import math
from collections.abc import Callable
from dataclasses import dataclass, field

import bpy
import numpy as np
from mathutils import Vector

from .ergonomics import KEYBOARD_SIZE, SEAT_DEPTH, SEAT_HEIGHT, KeyboardTarget
from .rig import SIDES, ArmChain, LegChain, RigMap, aim, curl_fingers, move, posed_head, reset_pose, rest_head, rest_tail, solve_two_bone, turn_about_x, turn_about_x_then_z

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
REST_PITCH_DEG = 6.0
"""Fingertips this far below the wrist at rest: the hand curves onto the keys."""
CONTACT_TOLERANCE = 0.00002
"""A hand or a sole is on its surface when its lowest point is within this of it."""
CONTACT_PATCH = 0.006
"""Hand vertices this close to the hand's lowest point count as touching."""
CORRECTIONS = 3
CONTACT_CORRECTIONS = 6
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
TAP_PITCH_DEG = 10.0
"""A tapping hand pitches its fingertips this much further down, the wrist
rising while the fingertips stay on the keys."""
TAP_DRIFT = 0.006
NOD_DEG = 1.5
READ_CYCLE_SECONDS = 2.4
READ_SCAN_DEG = 7.0
"""The reading head turns this far either way across the screen."""
READ_NOD_DEG = 2.0
"""And nods this far down and up it, twice a cycle."""


@dataclass
class SeatedPose:
    lean_deg: float
    pelvis_offset: Vector
    wrist_targets: dict[str, Vector]
    hand_direction: dict[str, Vector]
    elbow_deg: dict[str, float] = field(default_factory=dict)
    knee_deg: dict[str, float] = field(default_factory=dict)
    ankle_offset: dict[str, float] = field(default_factory=dict)
    """Height added to each ankle's standing height so the measured sole lands on the floor."""
    sole_gap_m: dict[str, float] = field(default_factory=dict)
    """Lowest point of each shoe above the floor, measured on the skinned mesh."""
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

    def triangles(self, bones: tuple[str, ...]) -> np.ndarray:
        """The deformed triangles every vertex of which the bones move most, n x 3 x 3 in world space."""
        depsgraph = bpy.context.evaluated_depsgraph_get()
        found = []
        for mesh, by_bone in zip(self._meshes, self._by_bone, strict=True):
            indices = [by_bone[bone] for bone in bones if bone in by_bone]
            if not indices:
                continue
            members = set(np.concatenate(indices).tolist())
            evaluated = mesh.evaluated_get(depsgraph)
            data = evaluated.to_mesh()
            data.calc_loop_triangles()
            coordinates = np.empty(len(data.vertices) * 3)
            data.vertices.foreach_get("co", coordinates)
            corners = [triangle.vertices[:] for triangle in data.loop_triangles if all(index in members for index in triangle.vertices)]
            evaluated.to_mesh_clear()
            matrix = np.array(mesh.matrix_world)
            world = coordinates.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
            found.append(world[np.array(corners)])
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
        pose.ankle_offset[side] = 0.0
    for _ in range(CORRECTIONS):
        apply_seated_pose(armature, rig, pose)
        pose.pelvis_offset.z += SEAT_HEIGHT - CUSHION_SINK - _thigh_underside(groups, rig)
    _put_soles_on_floor(armature, groups, rig, pose)
    while True:
        for _ in range(CORRECTIONS):
            apply_seated_pose(armature, rig, pose)
            for side in SIDES:
                _rest_hand_on_home_row(armature, groups, rig, side, target, pose)
        _settle_hands_on_keys(armature, groups, rig, target, pose)
        if max(pose.reach_ratio.values()) <= REACH_LIMIT or pose.lean_deg >= LEAN_MAX_DEG:
            return pose
        pose.lean_deg += LEAN_STEP_DEG


def _put_soles_on_floor(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, pose: SeatedPose) -> None:
    """Moves each ankle by what its skinned shoe still misses of the floor. A
    leg too short for the seat stops at THIGH_SLOPE_MAX_DEG with the gap left."""
    for _ in range(CONTACT_CORRECTIONS):
        apply_seated_pose(armature, rig, pose)
        for side in SIDES:
            pose.sole_gap_m[side] = sole_gap(groups, rig, side)
            pose.ankle_offset[side] -= pose.sole_gap_m[side]
        if all(abs(gap) <= CONTACT_TOLERANCE for gap in pose.sole_gap_m.values()):
            return


def _settle_hands_on_keys(
    armature: bpy.types.Object,
    groups: VertexGroups,
    rig: RigMap,
    target: KeyboardTarget,
    pose: SeatedPose,
    offsets: dict[str, Vector] | None = None,
    pitches: dict[str, float] | None = None,
    nod_deg: float = 0.0,
    head_yaw_deg: float = 0.0,
) -> dict[str, HandContact]:
    """Moves each wrist up or down, `offsets` included, until the lowest point
    of the skinned hand is on the key tops, and returns the last contact.
    The hand's orientation is set by its aim, so moving the wrist moves the
    hand rigidly and a correction or two lands it."""
    wrists = {side: offsets[side].copy() if offsets else Vector() for side in SIDES}
    for _ in range(CONTACT_CORRECTIONS):
        apply_seated_pose(armature, rig, pose, nod_deg, wrists, pitches, head_yaw_deg)
        contacts = {side: measure_contact(groups, rig, side, target) for side in SIDES}
        if all(abs(contact.gap_m) <= CONTACT_TOLERANCE for contact in contacts.values()):
            break
        for side, contact in contacts.items():
            wrists[side].z -= contact.gap_m
    if offsets is None:
        for side in SIDES:
            pose.wrist_targets[side] += wrists[side]
    return contacts


def _rest_hand_on_home_row(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, side: str, target: KeyboardTarget, pose: SeatedPose) -> None:
    """Aims the wrist at where it is now plus what the skinned hand still
    misses: its lowest point onto the key tops, its contact patch onto the
    home row. Measured from where the wrist got to rather than where it was
    aimed, so a target out of reach does not run away."""
    contact = measure_contact(groups, rig, side, target)
    wrist = posed_head(armature, rig.arms[side].hand)
    pose.wrist_targets[side] = wrist + Vector((SIDES[side] * target.half_span - contact.centre.x, target.home_row_y - contact.centre.y, -contact.gap_m))


def _thigh_underside(groups: VertexGroups, rig: RigMap) -> float:
    """The lowest point of the thighs over the back of the cushion, under the hips, where they bear on it."""
    points = groups.positions(rig.thigh_bones)
    over_seat = points[(points[:, 1] >= -SEAT_REAR_REACH) & (points[:, 1] <= SEAT_DEPTH / 2)]
    return float(over_seat[:, 2].min())


def apply_seated_pose(
    armature: bpy.types.Object,
    rig: RigMap,
    pose: SeatedPose,
    nod_deg: float = 0.0,
    offsets: dict[str, Vector] | None = None,
    pitches: dict[str, float] | None = None,
    head_yaw_deg: float = 0.0,
) -> None:
    """Poses the armature: `offsets` move the wrists from their solved
    targets, `pitches` set each hand's fingertip pitch, REST_PITCH_DEG by
    default, and `head_yaw_deg` turns the head toward the sitter's left."""
    reset_pose(armature)
    move(armature, rig.pelvis, pose.pelvis_offset)
    turn_about_x(armature, rig.lean, pose.lean_deg)
    head_pitch_deg = pose.lean_deg * (1 - HEAD_SHARE_OF_LEAN) + nod_deg
    if head_yaw_deg:
        turn_about_x_then_z(armature, rig.head, head_pitch_deg, head_yaw_deg)
    else:
        turn_about_x(armature, rig.head, head_pitch_deg)
    pose.hip_joint_z = sum(posed_head(armature, leg.thigh).z for leg in rig.legs.values()) / len(rig.legs)
    for side, leg in rig.legs.items():
        _place_leg(armature, side, leg, pose)
    for side, arm in rig.arms.items():
        target = pose.wrist_targets[side] + (offsets[side] if offsets else Vector())
        pitch = pitches[side] if pitches else REST_PITCH_DEG
        _place_arm(armature, side, arm, target, pitched(pose.hand_direction[side], pitch), pose)


def pitched(direction: Vector, degrees: float) -> Vector:
    """A level direction tipped `degrees` toward the floor."""
    pitch = math.radians(degrees)
    level = Vector((direction.x, direction.y, 0.0)).normalized()
    return level * math.cos(pitch) + Vector((0.0, 0.0, -math.sin(pitch)))


def _place_leg(armature: bpy.types.Object, side: str, leg: LegChain, pose: SeatedPose) -> None:
    """The thigh slopes down from the hip just enough for the shin, tilted
    SHIN_FORWARD_DEG, to bring the ankle to its standing height; a leg too
    short for the seat stops at THIGH_SLOPE_MAX_DEG and lets the foot hang."""
    hip = posed_head(armature, leg.thigh)
    knee_rest = rest_head(armature, leg.shin)
    ankle_rest = leg.leg_end(armature)
    ankle_z = ankle_rest.z + pose.ankle_offset.get(side, 0.0)
    thigh_rest = knee_rest - rest_head(armature, leg.thigh)
    shin_rest = ankle_rest - knee_rest
    thigh, shin = thigh_rest.length, shin_rest.length
    drop = hip.z - ankle_z - shin * math.cos(math.radians(SHIN_FORWARD_DEG))
    slope = math.degrees(math.asin(max(-1.0, min(1.0, drop / thigh))))
    slope = math.radians(max(THIGH_SLOPE_MIN_DEG, min(THIGH_SLOPE_MAX_DEG, slope)))
    knee = hip + Vector((0.0, -math.cos(slope), -math.sin(slope))) * thigh
    shin_tilt = math.acos(max(-1.0, min(1.0, (knee.z - ankle_z) / shin)))
    ankle = knee + Vector((0.0, -math.sin(shin_tilt), -math.cos(shin_tilt))) * shin
    aim(armature, leg.thigh, thigh_rest, knee - hip)
    aim(armature, leg.shin, shin_rest, ankle - knee)
    if leg.foot is not None:
        move(armature, leg.foot, ankle - ankle_rest)
    if leg.level_foot is not None:
        foot_rest = rest_tail(armature, leg.level_foot) - rest_head(armature, leg.level_foot)
        aim(armature, leg.level_foot, foot_rest, foot_rest)
    pose.knee_deg[side] = 180.0 - math.degrees((knee - hip).angle(ankle - knee))


def _place_arm(armature: bpy.types.Object, side: str, arm: ArmChain, wrist: Vector, hand_direction: Vector, pose: SeatedPose) -> None:
    shoulder = posed_head(armature, arm.upper)
    upper_rest = rest_head(armature, arm.fore) - rest_head(armature, arm.upper)
    fore_rest = rest_head(armature, arm.hand) - rest_head(armature, arm.fore)
    hand_rest = arm.hand_end(armature) - rest_head(armature, arm.hand)
    pole = Vector((SIDES[side] * ARM_POLE[0], ARM_POLE[1], ARM_POLE[2]))
    limb = solve_two_bone(shoulder, wrist, upper_rest.length, fore_rest.length, pole)
    aim(armature, arm.upper, upper_rest, limb.middle - shoulder)
    aim(armature, arm.fore, fore_rest, limb.end - limb.middle)
    aim(armature, arm.hand, hand_rest, hand_direction)
    if arm.fingers:
        curl_fingers(armature, arm.fingers, FINGER_CURL_DEG)
    pose.elbow_deg[side] = limb.bend_deg
    pose.reach_ratio[side] = limb.reach_ratio
    pose.shoulder[side] = shoulder


def millimetres(metres: float) -> float:
    """Metres as millimetres to the micrometre, a negative zero printed as zero."""
    return round(metres * 1000, 3) + 0.0


def sole_gap(groups: VertexGroups, rig: RigMap, side: str) -> float:
    """Lowest point of the skinned shoe above the floor."""
    return float(groups.positions(rig.sole_bones[side])[:, 2].min())


def standing_sole_gap_mm(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap) -> dict[str, object]:
    """The lowest point of either shoe above the floor in the rest pose and on every frame of `idle`."""
    reset_pose(armature)
    rest = min(sole_gap(groups, rig, side) for side in rig.sole_bones)
    idle = bpy.data.actions["idle"]
    armature.animation_data.action = idle
    first, last = (round(frame) for frame in idle.frame_range)
    frames = []
    for frame in range(first, last + 1):
        bpy.context.scene.frame_set(frame)
        frames.append(min(sole_gap(groups, rig, side) for side in rig.sole_bones))
    armature.animation_data.action = None
    reset_pose(armature)
    return {"rest": millimetres(rest), "idle": [millimetres(min(frames)), millimetres(max(frames))]}


def surface_top(triangles: np.ndarray, x_range: tuple[float, float], y_range: tuple[float, float], step: float) -> float:
    """The highest point of the triangles (n x 3 x 3) over a grid of points
    `step` apart across the rectangle, where a plumb line through each first meets them."""
    top = -math.inf
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    denominator = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    usable = np.abs(denominator) > 1e-12
    for x in np.arange(x_range[0], x_range[1] + step / 2, step):
        for y in np.arange(y_range[0], y_range[1] + step / 2, step):
            u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / np.where(usable, denominator, 1.0)
            v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / np.where(usable, denominator, 1.0)
            inside = usable & (u >= 0) & (v >= 0) & (u + v <= 1)
            if inside.any():
                heights = u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2]
                top = max(top, float(heights[inside].max()))
    return top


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
    gap_mm: dict[str, list[float]]
    """Gap between each hand's lowest point and the key tops on every frame."""
    always_on_keyboard: bool


def bake_typing_loop(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, pose: SeatedPose, target: KeyboardTarget, name: str) -> TypingLoop:
    """The typing action named `name`: the solved pose, each hand in turn
    pressing, its wrist rising as its fingertips pitch down onto the keys,
    both drifting along the row, a small nod. Every frame the wrists are
    settled so the hands' lowest points are on the key tops. Keyed on every
    frame, the last equal to the first."""

    def settle(phase: float) -> dict[str, HandContact]:
        drift = {side: Vector((TAP_DRIFT * math.sin(phase), 0.0, 0.0)) for side in SIDES}
        pitches = {side: REST_PITCH_DEG + TAP_PITCH_DEG * _press(phase, sign) for side, sign in SIDES.items()}
        return _settle_hands_on_keys(armature, groups, rig, target, pose, drift, pitches, NOD_DEG * math.sin(phase))

    return _bake_on_keys(armature, name, TYPE_CYCLE_SECONDS, settle)


def bake_reading_loop(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap, pose: SeatedPose, target: KeyboardTarget, name: str) -> TypingLoop:
    """The reading action named `name`: the solved pose, both hands resting
    on the home row without pressing, the head scanning across the screen
    and down it. Every frame the wrists are settled so the hands' lowest
    points are on the key tops, as when typing."""

    def settle(phase: float) -> dict[str, HandContact]:
        return _settle_hands_on_keys(armature, groups, rig, target, pose, nod_deg=READ_NOD_DEG * math.sin(2 * phase), head_yaw_deg=READ_SCAN_DEG * math.sin(phase))

    return _bake_on_keys(armature, name, READ_CYCLE_SECONDS, settle)


def _bake_on_keys(armature: bpy.types.Object, name: str, cycle_seconds: float, settle: Callable[[float], dict[str, HandContact]]) -> TypingLoop:
    """Keys `settle` at the phase of every frame of one cycle, the last frame equal to the first."""
    bpy.context.scene.render.fps = FRAMES_PER_SECOND
    armature.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    armature.animation_data.action = action
    frames = round(cycle_seconds * FRAMES_PER_SECOND)
    gaps: dict[str, list[float]] = {side: [] for side in SIDES}
    always_on = True
    for frame in range(frames + 1):
        contacts = settle(2 * math.pi * frame / frames)
        for bone in armature.pose.bones:
            bone.keyframe_insert("rotation_quaternion", frame=frame, group=bone.name)
            bone.keyframe_insert("location", frame=frame, group=bone.name)
        for side, contact in contacts.items():
            gaps[side].append(millimetres(contact.gap_m))
            always_on = always_on and contact.on_keyboard
    armature.animation_data.action = None
    # The glTF exporter evaluates the skinned mesh in the armature's current
    # pose: left seated, the mesh would ship seated and be posed again by the skin.
    reset_pose(armature)
    return TypingLoop(action, gaps, always_on)


def _press(phase: float, sign: int) -> float:
    """How far into a press each hand is, 0 to 1: left presses in the first
    half of the cycle, right in the second, twice each."""
    return max(0.0, math.sin(2 * phase) * sign) ** 2
