"""The Quaternius cast tried against Style B's own figure: two characters of
the Ultimate Modular Men and Women packs (CC0 1.0), fetched when the
models are built, pinned by SHA-256 and cached under the repository's
.cache/, never committed as sources.

Each is imported, its stray helper meshes dropped, its scale applied and
then scaled to the figure's 1.74 m so both casts meet the same desk,
recoloured to the B palette, its occlusion baked like the figure's, and
left with three actions: its own `Idle` and `Walk` renamed `idle` and
`walk`, and `type`, which the packs lack, solved by `seated_pose`.
"""

import hashlib
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import bpy

from office3d.materials import Palette

from office3d import palette
from office3d.figure import FIGURE_HEIGHT_M
from office3d.rig import SIDES, ArmChain, LegChain, RigMap

FETCH_USER_AGENT = "terrarium-model-build"
"""poly.pizza's CDN answers Python's default user agent with 403."""
LICENCE = "CC0 1.0"
KEPT_ACTIONS = {"CharacterArmature|Idle": "idle", "CharacterArmature|Walk": "walk"}
FINGER_SEGMENTS = (2, 3, 4)
FINGERS = ("Index", "Middle", "Ring", "Pinky")

QUATERNIUS_RIG = RigMap(
    pelvis="Body",
    lean="Hips",
    head="Neck",
    arms={
        side: ArmChain(
            f"UpperArm.{side}",
            f"LowerArm.{side}",
            f"Wrist.{side}",
            tip=f"Middle2.{side}",
            fingers=tuple(f"{finger}{segment}.{side}" for finger in FINGERS for segment in FINGER_SEGMENTS),
        )
        for side in SIDES
    },
    legs={side: LegChain(f"UpperLeg.{side}", f"LowerLeg.{side}", foot=f"Foot.{side}") for side in SIDES},
    hand_bones={
        side: (f"Wrist.{side}", *(f"{finger}{segment}.{side}" for finger in (*FINGERS, "Thumb") for segment in (1, 2, 3, 4)))
        for side in SIDES
    },
    thigh_bones=("UpperLeg.L", "UpperLeg.R"),
    sole_bones={side: (f"Foot.{side}", f"LowerLeg.{side}") for side in SIDES},
)


@dataclass(frozen=True, slots=True)
class PinnedModel:
    name: str
    title: str
    pack: str
    page: str
    url: str
    sha256: str
    recolour: dict[str, str]
    """The pack's material names onto B palette colours."""


CAST = (
    PinnedModel(
        name="quaternius_man",
        title="Business Man",
        pack="Ultimate Modular Men Pack",
        page="https://poly.pizza/m/JFrLIKqvCH",
        url="https://static.poly.pizza/e599abbe-7d73-488c-9d7e-3ead281e705c.glb",
        sha256="82b81257c1e94cd9ee48cb1dcbe5ff506e81c9ce67cd0c5af542d8712dca546e",
        recolour={
            "Suit.001": palette.BINDER_BLUE,
            "Suit": palette.TROUSERS,
            "White": palette.PAPER,
            "Tie": palette.ACCENT,
            "Skin": palette.SKIN,
            "Hair": palette.HAIR_BROWN,
            "Eyebrows": palette.HAIR_BROWN,
            "Eye": palette.EYES,
            "Black": palette.SHOES,
        },
    ),
    PinnedModel(
        name="quaternius_woman",
        title="Suit",
        pack="Ultimate Modular Women Pack",
        page="https://poly.pizza/m/sOUciDsoVV",
        url="https://static.poly.pizza/1bd7759c-ab76-4178-8fe6-7706dffa7d5f.glb",
        sha256="12aece21fecd08fb079d2fa390faa40c705e26ea8f779b5005b8bf6cbe501837",
        recolour={
            "Black": palette.BINDER_VIOLET,
            "White": palette.PAPER,
            "Skin": palette.SKIN,
            "Hair_Blond": palette.HAIR_BROWN,
            "Hair_Brown": palette.HAIR_DARK,
            "Brown": palette.EYES,
        },
    ),
)


class PinnedModelError(RuntimeError):
    pass


def fetch(model: PinnedModel, cache_dir: Path) -> Path:
    """The model's .glb from the cache, downloaded first when missing, refused
    when its SHA-256 is not the pinned one."""
    path = cache_dir / f"{model.name}-{model.sha256[:12]}.glb"
    if not path.exists():
        cache_dir.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(model.url, headers={"User-Agent": FETCH_USER_AGENT})
        with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310  # the URL is a pinned https constant
            payload = response.read()
        path.write_bytes(payload)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != model.sha256:
        raise PinnedModelError(f"{model.name}: {model.url} has sha256 {digest}, pinned {model.sha256}")
    return path


def import_character(model: PinnedModel, path: Path, colors: Palette) -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    """The armature and its skinned meshes, in metres, 1.74 m tall, facing -Y, recoloured."""
    bpy.ops.import_scene.gltf(filepath=str(path))
    armature = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH" and obj.parent == armature]
    for obj in [obj for obj in bpy.data.objects if obj is not armature and obj not in meshes]:
        bpy.data.objects.remove(obj)
    armature.name = model.name
    _apply_scale(armature, meshes, 1.0)
    height = max((mesh.matrix_world @ vertex.co).z for mesh in meshes for vertex in mesh.data.vertices)
    _apply_scale(armature, meshes, FIGURE_HEIGHT_M / height)
    _keep_actions(armature)
    for mesh in meshes:
        _recolour(mesh, model.recolour, colors)
    armature["source"] = f"{model.title}, {model.pack}, Quaternius, {LICENCE}: {model.page}"
    return armature, meshes


def _apply_scale(armature: bpy.types.Object, meshes: list[bpy.types.Object], factor: float) -> None:
    """Scales the armature by `factor` and applies its whole rotation and
    scale to the skeleton and the meshes, scaling the actions' bone offsets
    to match: the packs ship Y-up, in centimetres, under a 100x object scale."""
    applied = armature.matrix_world.to_scale().x * factor
    world = armature.matrix_world.copy()
    armature.parent = None
    armature.matrix_world = world
    armature.scale = armature.scale * factor
    bpy.ops.object.select_all(action="DESELECT")
    for obj in [armature, *meshes]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for action in bpy.data.actions:
        for curve in _curves(action):
            if curve.data_path.endswith(".location"):
                for key in curve.keyframe_points:
                    key.co.y *= applied
                    key.handle_left.y *= applied
                    key.handle_right.y *= applied


def _curves(action: bpy.types.Action) -> list[bpy.types.FCurve]:
    """The action's F-curves, through its layered channelbags where Blender 4.4+ keeps them."""
    if hasattr(action, "layers") and action.layers:
        return [curve for layer in action.layers for strip in layer.strips for bag in strip.channelbags for curve in bag.fcurves]
    return list(action.fcurves)


def _keep_actions(armature: bpy.types.Object) -> None:
    if armature.animation_data is not None:
        armature.animation_data.action = None
    for action in list(bpy.data.actions):
        if action.name in KEPT_ACTIONS:
            action.name = KEPT_ACTIONS[action.name]
            action.use_fake_user = True
        else:
            bpy.data.actions.remove(action)


def _recolour(mesh: bpy.types.Object, recolour: dict[str, str], colors: Palette) -> None:
    for slot in mesh.material_slots:
        if slot.material.name not in recolour:
            raise PinnedModelError(f"{mesh.name}: no B colour for material {slot.material.name!r}")
        slot.material = colors.material(recolour[slot.material.name])
    for attribute in list(mesh.data.color_attributes):
        mesh.data.color_attributes.remove(attribute)
