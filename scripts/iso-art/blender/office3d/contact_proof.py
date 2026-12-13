"""The seated-pose proof at full-office scale: for every sitter, both hands
against the keys it types on, on every frame of its typing clip, and both
soles against the floor under it, measured on the skinned mesh the export
carries and on the keyboards as the room places them.

The character comes from the source the character stage saved, its clips
sampled frame by frame in the seat's frame. Each sitter's keyboard is read
from the placed meshes, not from the numbers it was modelled from: the
up-facing faces of the key field's colour on the PC or laptop it types on,
their highest point being the key tops and their extent the field."""

from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np

from .figure import FIGURE_RIG
from .palette import PANEL
from .props import POSE_CLIPS
from .seated_pose import CONTACT_PATCH, CONTACT_TOLERANCE, VertexGroups, millimetres
from .sitters import Sitter

UP_NORMAL = 0.99
"""A face whose normal's z is above this faces up."""
KEY_FIELD_MIN_AREA = 0.01
"""A key field's top is one face of at least this many square metres: a screen
that is off shares its colour, but its top edge is a sliver."""


class ContactError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class ClipSamples:
    """Every frame of a clip in the seat's frame: each side's hand and sole vertices."""

    hands: list[dict[str, np.ndarray]]
    soles: list[dict[str, np.ndarray]]


@dataclass(frozen=True, slots=True)
class Keyboard:
    top: float
    low: np.ndarray
    high: np.ndarray


@dataclass(frozen=True, slots=True)
class SeatContact:
    seat: str
    pose: str
    hand_gap_mm: tuple[float, float]
    sole_gap_mm: tuple[float, float]
    on_keyboard: bool
    frames: int


def sample_clips(character_blend: Path) -> dict[str, ClipSamples]:
    """Appends the character from its source, samples each typing clip and removes it again."""
    with bpy.data.libraries.load(str(character_blend), link=False) as (source, target):
        target.objects = list(source.objects)
        target.actions = [name for name in source.actions if name in POSE_CLIPS.values()]
    for obj in target.objects:
        bpy.context.scene.collection.objects.link(obj)
    armature = next(obj for obj in target.objects if obj.type == "ARMATURE")
    meshes = [obj for obj in target.objects if obj.type == "MESH"]
    groups = VertexGroups(meshes)
    armature.animation_data_create()
    samples = {}
    for action in target.actions:
        armature.animation_data.action = action
        first, last = (round(frame) for frame in action.frame_range)
        hands, soles = [], []
        for frame in range(first, last + 1):
            bpy.context.scene.frame_set(frame)
            hands.append({side: groups.positions(bones) for side, bones in FIGURE_RIG.hand_bones.items()})
            soles.append({side: groups.positions(bones) for side, bones in FIGURE_RIG.sole_bones.items()})
        samples[action.name] = ClipSamples(hands, soles)
    for obj in [*meshes, armature]:
        bpy.data.objects.remove(obj)
    for action in target.actions:
        bpy.data.actions.remove(action)
    return samples


def keyboard_of(objects: list[bpy.types.Object]) -> Keyboard:
    """The key field among `objects`: their up-facing faces of the key field's colour."""
    points = []
    for obj in objects:
        slots = {index for index, slot in enumerate(obj.material_slots) if slot.material is not None and slot.material.name == PANEL}
        matrix = np.array(obj.matrix_world)
        rotation, translation = matrix[:3, :3], matrix[:3, 3]
        for polygon in obj.data.polygons:
            if polygon.material_index not in slots or polygon.area < KEY_FIELD_MIN_AREA or (rotation @ np.array(polygon.normal))[2] < UP_NORMAL:
                continue
            points += [rotation @ np.array(obj.data.vertices[index].co) + translation for index in polygon.vertices]
    if not points:
        raise ContactError(f"no key field among {[obj.name for obj in objects]}")
    field = np.array(points)
    return Keyboard(float(field[:, 2].max()), field[:, :2].min(axis=0), field[:, :2].max(axis=0))


def measure(sitter: Sitter, keyboard: Keyboard, clip: ClipSamples) -> SeatContact:
    matrix = np.array(sitter.matrix)
    rotation, translation = matrix[:3, :3], matrix[:3, 3]
    hand_gaps, sole_gaps = [], []
    on_keyboard = True
    for hands, soles in zip(clip.hands, clip.soles, strict=True):
        for points in hands.values():
            placed = points @ rotation.T + translation
            lowest = placed[:, 2].min()
            hand_gaps.append(lowest - keyboard.top)
            centre = placed[placed[:, 2] <= lowest + CONTACT_PATCH][:, :2].mean(axis=0)
            on_keyboard = on_keyboard and bool(np.all(centre >= keyboard.low) and np.all(centre <= keyboard.high))
        for points in soles.values():
            sole_gaps.append((points @ rotation.T + translation)[:, 2].min() - sitter.seat.floor_z)
    return SeatContact(
        seat=sitter.seat.id,
        pose=sitter.pose,
        hand_gap_mm=(millimetres(min(hand_gaps)), millimetres(max(hand_gaps))),
        sole_gap_mm=(millimetres(min(sole_gaps)), millimetres(max(sole_gaps))),
        on_keyboard=on_keyboard,
        frames=len(clip.hands),
    )


def prove_contacts(sitters: list[Sitter], keyboards: dict[str, list[bpy.types.Object]], character_blend: Path) -> list[SeatContact]:
    """Measures every sitter and raises when a hand or a sole misses its surface by more than CONTACT_TOLERANCE."""
    samples = sample_clips(character_blend)
    contacts = [measure(sitter, keyboard_of(keyboards[sitter.seat.id]), samples[POSE_CLIPS[sitter.pose]]) for sitter in sitters]
    limit = millimetres(CONTACT_TOLERANCE)
    failed = [contact for contact in contacts if not contact.on_keyboard or max(abs(value) for value in (*contact.hand_gap_mm, *contact.sole_gap_mm)) > limit]
    if failed:
        raise ContactError(f"{len(failed)} sitters miss their keys or the floor, first {failed[0]}")
    return contacts
