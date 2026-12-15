"""The seated-pose proof at full-office scale: for every sitter, every
seated clip its seat plays, on every frame: both soles against the floor
under it, and at a workstation both hands against the keys it types on in
the clips that type or read, measured on the skinned mesh the export
carries and on the keyboards as the room places them.

The character comes from the source the character stage saved, its clips
sampled frame by frame in the seat's frame. Each workstation's keyboard is
read from the placed meshes, not from the numbers it was modelled from: the
up-facing faces of the key field's colour on the PC or laptop it types on,
their highest point being the key tops and their extent the field. The
resting clips' hands lie on the figure's own thighs, which the character
stage proves once (`seated_rest`)."""

from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np

from .clips import KEYBOARD_CLIPS, POSE_CLIPS, SEATED_CLIPS
from .figure import FIGURE_RIG, NEAR
from .palette import PANEL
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
    clip: str
    hand_gap_mm: tuple[float, float] | None
    """None for a clip whose hands are off the keys."""
    sole_gap_mm: tuple[float, float]
    on_keyboard: bool
    frames: int


def sample_clips(character_blend: Path) -> dict[str, ClipSamples]:
    """Appends the character from its source, samples each seated clip on
    its near body and removes it again. The far body, drawn only where a
    centimetre is a fifth of a pixel, keeps the near body's part extents."""
    with bpy.data.libraries.load(str(character_blend), link=False) as (source, target):
        target.objects = list(source.objects)
        target.actions = [name for name in source.actions if name in SEATED_CLIPS]
    for obj in target.objects:
        bpy.context.scene.collection.objects.link(obj)
    armature = next(obj for obj in target.objects if obj.type == "ARMATURE")
    meshes = [obj for obj in target.objects if obj.type == "MESH" and obj.name.endswith(NEAR.suffix)]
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
    for obj in target.objects:
        bpy.data.objects.remove(obj)
    for action in target.actions:
        bpy.data.actions.remove(action)
    missing = set(SEATED_CLIPS) - set(samples)
    if missing:
        raise ContactError(f"{character_blend.name} lacks the seated clips {sorted(missing)}")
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


def measure(sitter: Sitter, keyboard: Keyboard | None, clip: str, samples: ClipSamples) -> SeatContact:
    """The soles against the floor under the seat, and the hands against `keyboard` unless it is None."""
    matrix = np.array(sitter.matrix)
    rotation, translation = matrix[:3, :3], matrix[:3, 3]
    hand_gaps, sole_gaps = [], []
    on_keyboard = keyboard is not None
    for hands, soles in zip(samples.hands, samples.soles, strict=True):
        for points in soles.values():
            sole_gaps.append((points @ rotation.T + translation)[:, 2].min() - sitter.seat.floor_z)
        if keyboard is None:
            continue
        for points in hands.values():
            placed = points @ rotation.T + translation
            lowest = placed[:, 2].min()
            hand_gaps.append(lowest - keyboard.top)
            centre = placed[placed[:, 2] <= lowest + CONTACT_PATCH][:, :2].mean(axis=0)
            on_keyboard = on_keyboard and bool(np.all(centre >= keyboard.low) and np.all(centre <= keyboard.high))
    return SeatContact(
        seat=sitter.seat.id,
        pose=sitter.pose,
        clip=clip,
        hand_gap_mm=(millimetres(min(hand_gaps)), millimetres(max(hand_gaps))) if hand_gaps else None,
        sole_gap_mm=(millimetres(min(sole_gaps)), millimetres(max(sole_gaps))),
        on_keyboard=on_keyboard,
        frames=len(samples.hands),
    )


def prove_contacts(sitters: list[Sitter], keyboards: dict[str, list[bpy.types.Object]], character_blend: Path) -> list[SeatContact]:
    """Measures every sitter in every seated clip its seat plays, and raises
    when a sole misses its floor, or a typing or reading hand its keys, by
    more than CONTACT_TOLERANCE."""
    samples = sample_clips(character_blend)
    contacts = []
    for sitter in sitters:
        keyboard = keyboard_of(keyboards[sitter.seat.id]) if sitter.is_workstation else None
        for clip in POSE_CLIPS[sitter.pose]:
            contacts.append(measure(sitter, keyboard if clip in KEYBOARD_CLIPS else None, clip, samples[clip]))
    limit = millimetres(CONTACT_TOLERANCE)
    failed = [contact for contact in contacts if not _holds(contact, limit)]
    if failed:
        raise ContactError(f"{len(failed)} sitter clips miss their keys or the floor, first {failed[0]}")
    return contacts


def _holds(contact: SeatContact, limit: float) -> bool:
    gaps = [*contact.sole_gap_mm, *(contact.hand_gap_mm or ())]
    on_keys = contact.on_keyboard if contact.clip in KEYBOARD_CLIPS else True
    return on_keys and max(abs(value) for value in gaps) <= limit
