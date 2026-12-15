"""What the seated pose needs to know about a skeleton, whichever character
it belongs to, and the two operations it poses with: aiming a bone along a
direction and solving a two-bone limb for its middle joint.

Bones are aimed from their rest orientation by the shortest rotation that
turns their rest direction onto the new one, set as the pose bone's matrix
in armature space, so the same code poses Style B's own 14-bone figure and
the Quaternius rig, whose arms rest straight out in a T rather than down.
"""

import math
from dataclasses import dataclass

import bpy
from mathutils import Matrix, Quaternion, Vector

SIDES = {"L": 1, "R": -1}
"""Facing -Y, a character's left is +X."""


@dataclass(frozen=True, slots=True)
class ArmChain:
    upper: str
    fore: str
    hand: str
    tip: str | None = None
    """A bone whose head marks the far end of the hand, when the hand bone's
    own tail does not (a glTF import's bones are stubs, their tails nowhere)."""
    fingers: tuple[str, ...] = ()

    def hand_end(self, armature: bpy.types.Object) -> Vector:
        return rest_head(armature, self.tip) if self.tip is not None else rest_tail(armature, self.hand)


@dataclass(frozen=True, slots=True)
class LegChain:
    thigh: str
    shin: str
    foot: str | None = None
    """A foot bone that does not hang from the shin (an IK foot): its head is
    the leg's end, and it is moved there with the shin."""
    level_foot: str | None = None
    """A foot bone that hangs from the shin, kept at its rest orientation so
    the sole stays flat on the floor whatever the shin's tilt."""

    def leg_end(self, armature: bpy.types.Object) -> Vector:
        return rest_head(armature, self.foot) if self.foot is not None else rest_tail(armature, self.shin)


@dataclass(frozen=True, slots=True)
class RigMap:
    pelvis: str
    """The bone moved to lower the hips onto the seat."""
    lean: str
    """The bone whose turn leans the whole upper body toward the desk."""
    head: str
    arms: dict[str, ArmChain]
    legs: dict[str, LegChain]
    hand_bones: dict[str, tuple[str, ...]]
    """The bones whose vertices are the hand, per side, for measuring contact."""
    thigh_bones: tuple[str, ...]
    sole_bones: dict[str, tuple[str, ...]]
    """The bones whose vertices are the shoe, per side, for measuring floor contact."""


def update(armature: bpy.types.Object) -> None:
    armature.update_tag()
    bpy.context.view_layer.update()


def reset_pose(armature: bpy.types.Object) -> None:
    for bone in armature.pose.bones:
        bone.rotation_mode = "QUATERNION"
        bone.rotation_quaternion = Quaternion()
        bone.location = Vector()
        bone.scale = Vector((1.0, 1.0, 1.0))
    update(armature)


def rest_head(armature: bpy.types.Object, name: str) -> Vector:
    return armature.data.bones[name].head_local.copy()


def rest_tail(armature: bpy.types.Object, name: str) -> Vector:
    return armature.data.bones[name].tail_local.copy()


def posed_head(armature: bpy.types.Object, name: str) -> Vector:
    return armature.pose.bones[name].head.copy()


def aim(armature: bpy.types.Object, name: str, rest_vector: Vector, direction: Vector) -> None:
    """Turns a bone from its rest orientation by the shortest rotation that
    takes `rest_vector` (the limb segment it moves, at rest) onto
    `direction`, its head staying where its parent puts it."""
    bone = armature.pose.bones[name]
    rest = bone.bone.matrix_local.to_3x3()
    turn = rest_vector.normalized().rotation_difference(direction.normalized())
    bone.matrix = Matrix.Translation(bone.head) @ (turn.to_matrix() @ rest).to_4x4()
    update(armature)


def turn_about_x(armature: bpy.types.Object, name: str, degrees: float) -> None:
    """Turns a bone from its rest orientation about the armature's X axis
    through its head: positive tips its tail toward -Y, the way the character faces."""
    bone = armature.pose.bones[name]
    rest = bone.bone.matrix_local.to_3x3()
    turn = Matrix.Rotation(math.radians(degrees), 3, "X")
    bone.matrix = Matrix.Translation(bone.head) @ (turn @ rest).to_4x4()
    update(armature)


def turn_about_x_then_z(armature: bpy.types.Object, name: str, pitch_deg: float, yaw_deg: float) -> None:
    """Turns a bone as `turn_about_x` does, then about the armature's up axis
    through its head: positive turns its tail toward the character's left."""
    bone = armature.pose.bones[name]
    rest = bone.bone.matrix_local.to_3x3()
    turn = Matrix.Rotation(math.radians(yaw_deg), 3, "Z") @ Matrix.Rotation(math.radians(pitch_deg), 3, "X")
    bone.matrix = Matrix.Translation(bone.head) @ (turn @ rest).to_4x4()
    update(armature)


def move(armature: bpy.types.Object, name: str, offset: Vector) -> None:
    """Moves a bone by `offset` in armature space from its rest place, unturned."""
    bone = armature.pose.bones[name]
    bone.matrix = Matrix.Translation(offset) @ bone.bone.matrix_local
    update(armature)


def curl_fingers(armature: bpy.types.Object, names: tuple[str, ...], degrees: float) -> None:
    """Curls each finger bone, parents first, `degrees` further toward the
    floor about the axis across its current direction, so the curls add up
    along a finger whatever its bones' own axes are."""
    down = Vector((0.0, 0.0, -1.0))
    for name in names:
        bone = armature.pose.bones[name]
        current = bone.matrix.to_3x3()
        axis = current.col[1].normalized().cross(down)
        if axis.length < 1e-6:
            continue
        turn = Matrix.Rotation(math.radians(degrees), 3, axis.normalized())
        bone.matrix = Matrix.Translation(bone.head) @ (turn @ current).to_4x4()
        update(armature)


@dataclass(frozen=True, slots=True)
class LimbSolution:
    middle: Vector
    """Where the elbow or knee lands."""
    end: Vector
    """Where the wrist or ankle lands: the target, or as near as the limb reaches."""
    bend_deg: float
    """The angle inside the middle joint: 180 straight."""
    reach_ratio: float
    """Target distance over the limb's length: past 1 the limb could not reach."""


def solve_two_bone(start: Vector, target: Vector, upper: float, lower: float, pole: Vector) -> LimbSolution:
    """The middle joint of a two-bone limb from `start` toward `target`, bent
    toward `pole`. A target out of reach is approached along the same line."""
    span = target - start
    full = upper + lower
    reach_ratio = span.length / full
    distance = min(span.length, full * 0.9999)
    direction = span.normalized()
    cos_start = (upper * upper + distance * distance - lower * lower) / (2 * upper * distance)
    sin_start = math.sqrt(max(0.0, 1.0 - cos_start * cos_start))
    bend_axis = (pole - direction * pole.dot(direction)).normalized()
    middle = start + direction * (upper * cos_start) + bend_axis * (upper * sin_start)
    end = start + direction * distance
    cos_middle = (upper * upper + lower * lower - distance * distance) / (2 * upper * lower)
    return LimbSolution(middle, end, math.degrees(math.acos(max(-1.0, min(1.0, cos_middle)))), reach_ratio)
