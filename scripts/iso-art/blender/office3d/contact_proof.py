"""The seated-pose proof at full-office scale: for every sitter, every
seated clip its seat plays, on every frame: both soles against the floor
under it, the thighs bearing on the seat's cushion, and at a workstation
both hands against the keys it types on in the clips that type or read,
measured on the skinned mesh the export carries and on the furniture as the
room places it.

The character comes from the source the character stage saved, its clips
sampled frame by frame in the seat's frame. Each workstation's keyboard is
read from the placed meshes, not from the numbers it was modelled from: the
up-facing faces of the key field's colour on the PC or laptop it types on,
their highest point being the key tops and their extent the field. The
cushion's top is read the same way, by a plumb line dropped onto the placed
chair under each vertex of the thighs over it: the thighs sink CUSHION_SINK
into it, as the seated pose was solved, so a sitter never hovers over its
seat. The resting clips' hands lie on the figure's own thighs, which the
character stage proves once (`seated_rest`)."""

from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from .clips import KEYBOARD_CLIPS, POSE_CLIPS, SEATED_CLIPS
from .ergonomics import SEAT_DEPTH
from .figure import FIGURE_RIG, NEAR
from .palette import PANEL
from .seated_pose import CONTACT_PATCH, CONTACT_TOLERANCE, CUSHION_SINK, SEAT_REAR_REACH, VertexGroups, millimetres
from .sitters import Sitter

UP_NORMAL = 0.99
"""A face whose normal's z is above this faces up."""
KEY_FIELD_MIN_AREA = 0.01
"""A key field's top is one face of at least this many square metres: a screen
that is off shares its colour, but its top edge is a sliver."""
PLUMB_FROM_Z = 10.0
"""Plumb lines onto a seat are dropped from this high, over anything the office holds."""
DOWN = Vector((0.0, 0.0, -1.0))


class ContactError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class ClipSamples:
    """Every frame of a clip in the seat's frame: each side's hand and sole vertices, and both thighs' vertices."""

    hands: list[dict[str, np.ndarray]]
    soles: list[dict[str, np.ndarray]]
    thighs: list[np.ndarray]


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
    seat_gap_mm: tuple[float, float]
    """The thighs' underside over the cushion above its top: below it by CUSHION_SINK."""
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
        hands, soles, thighs = [], [], []
        for frame in range(first, last + 1):
            bpy.context.scene.frame_set(frame)
            hands.append({side: groups.positions(bones) for side, bones in FIGURE_RIG.hand_bones.items()})
            soles.append({side: groups.positions(bones) for side, bones in FIGURE_RIG.sole_bones.items()})
            thighs.append(groups.positions(FIGURE_RIG.thigh_bones))
        samples[action.name] = ClipSamples(hands, soles, thighs)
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


def chair_of(objects: list[bpy.types.Object]) -> BVHTree:
    """A chair's placed meshes, for plumb lines onto its cushion."""
    vertices: list[Vector] = []
    polygons: list[list[int]] = []
    for obj in objects:
        first = len(vertices)
        vertices += [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
        polygons += [[first + index for index in polygon.vertices] for polygon in obj.data.polygons]
    return BVHTree.FromPolygons(vertices, polygons)


def measure(sitter: Sitter, chair: BVHTree, keyboard: Keyboard | None, clip: str, samples: ClipSamples) -> SeatContact:
    """The soles against the floor under the seat, the thighs against the
    chair's cushion, and the hands against `keyboard` unless it is None."""
    matrix = np.array(sitter.matrix)
    rotation, translation = matrix[:3, :3], matrix[:3, 3]
    hand_gaps, sole_gaps, seat_gaps = [], [], []
    on_keyboard = keyboard is not None
    for hands, soles, thighs in zip(samples.hands, samples.soles, samples.thighs, strict=True):
        for points in soles.values():
            sole_gaps.append((points @ rotation.T + translation)[:, 2].min() - sitter.seat.floor_z)
        seat_gaps.append(_thigh_underside_gap(thighs, rotation, translation, chair))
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
        seat_gap_mm=(millimetres(min(seat_gaps)), millimetres(max(seat_gaps))),
        on_keyboard=on_keyboard,
        frames=len(samples.hands),
    )


def _thigh_underside_gap(thighs: np.ndarray, rotation: np.ndarray, translation: np.ndarray, chair: BVHTree) -> float:
    """How far the thighs over the cushion, from SEAT_REAR_REACH before the
    seat point to its back edge, reach above the cushion's top under them:
    negative where they sink into it, infinite where no chair is under them."""
    over_cushion = thighs[(thighs[:, 1] >= -SEAT_REAR_REACH) & (thighs[:, 1] <= SEAT_DEPTH / 2)]
    gaps = []
    for point in over_cushion @ rotation.T + translation:
        top, _normal, _index, _distance = chair.ray_cast(Vector((point[0], point[1], PLUMB_FROM_Z)), DOWN)
        gaps.append(point[2] - top.z if top is not None else float("inf"))
    return min(gaps, default=float("inf"))


def prove_contacts(
    sitters: list[Sitter],
    chairs: dict[str, list[bpy.types.Object]],
    keyboards: dict[str, list[bpy.types.Object]],
    character_blend: Path,
) -> list[SeatContact]:
    """Measures every sitter in every seated clip its seat plays, and raises
    when a sole misses its floor, the thighs their cushion, or a typing or
    reading hand its keys, by more than CONTACT_TOLERANCE."""
    samples = sample_clips(character_blend)
    contacts = []
    for sitter in sitters:
        chair = chair_of(chairs[sitter.seat.id])
        keyboard = keyboard_of(keyboards[sitter.seat.id]) if sitter.is_workstation else None
        for clip in POSE_CLIPS[sitter.pose]:
            contacts.append(measure(sitter, chair, keyboard if clip in KEYBOARD_CLIPS else None, clip, samples[clip]))
    limit = millimetres(CONTACT_TOLERANCE)
    failed = [contact for contact in contacts if not _holds(contact, limit)]
    if failed:
        raise ContactError(f"{len(failed)} sitter clips miss their keys, their seat or the floor, first {failed[0]}")
    return contacts


def _holds(contact: SeatContact, limit: float) -> bool:
    sink = millimetres(CUSHION_SINK)
    gaps = [*contact.sole_gap_mm, *(contact.hand_gap_mm or ()), *(gap + sink for gap in contact.seat_gap_mm)]
    on_keys = contact.on_keyboard if contact.clip in KEYBOARD_CLIPS else True
    return on_keys and max(abs(value) for value in gaps) <= limit
