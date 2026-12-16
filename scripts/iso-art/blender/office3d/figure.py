"""Style B's own office worker, built at any head ratio on one 16-bone rig:
root, hips, spine, head, and each side's upper arm, forearm, hand, thigh,
shin and foot. Clean low-poly hard surface in the B palette: tapered boxes chamfered
a little, a rounded head with a hair cap, mitten hands, flat shaded, every
part on exactly one bone so nothing stretches, and a ball at every joint so
a bent elbow or knee shows no gap.

Every figure stands FIGURE_HEIGHT_M to the top of its hair. The head ratio
sets the head's height (FIGURE_HEIGHT_M / ratio), and the joints follow
from it: a bigger head pushes the chin, the shoulders and the hips down, as
a cartoon figure is drawn, while the arms keep reaching to the top of the
thigh. The figure faces -Y, its left on +X.
"""

from dataclasses import dataclass

import bpy
from mathutils import Vector

from .materials import Palette
from .meshes import NO_BEVEL, Bevel, MeshBuilder, Placement

from . import palette
from .rig import SIDES, ArmChain, LegChain, RigMap

FIGURE_HEIGHT_M = 1.74
ANKLE_HEIGHT = 0.075
HAND_LENGTH_AT_7_5 = 0.15
SLIM_RATIO = 7.5
CHUNKY_RATIO = 5.5
HEAD_RATIOS = (5.5, 6.5, 7.5)
THIGH_SHARE = 0.40
"""The thigh's share of the leg from hip joint to ankle; the shin takes the
rest. A bigger head lowers the hips, and the shortening goes to the thigh,
hidden in the lap when seated, while the shin keeps close to a real 1.74 m
person's (about 0.43 m knee to ankle) so the feet reach the floor from the
office's 0.463 m seat."""
FOOT_LENGTH_SHARE = 0.6
"""A foot bone reaches this far along the shoe, toward the toe."""

FIGURE_RIG = RigMap(
    pelvis="hips",
    lean="spine",
    head="head",
    arms={side: ArmChain(f"upper_arm.{side}", f"forearm.{side}", f"hand.{side}") for side in SIDES},
    legs={side: LegChain(f"thigh.{side}", f"shin.{side}", level_foot=f"foot.{side}") for side in SIDES},
    hand_bones={side: (f"hand.{side}",) for side in SIDES},
    thigh_bones=("thigh.L", "thigh.R"),
    sole_bones={side: (f"foot.{side}",) for side in SIDES},
)


@dataclass(frozen=True, slots=True)
class Proportions:
    """Joint heights standing, and the body's widths, for one head ratio."""

    head_ratio: float
    head: float
    chin: float
    shoulder: float
    elbow: float
    wrist: float
    hip: float
    knee: float
    shoulder_spread: float
    hip_spread: float
    torso: tuple[float, float]
    """Width and depth at the chest."""
    limb: float
    """Thickness of the upper arm; the rest of the limbs scale from it."""
    hand: tuple[float, float, float]
    """Width, thickness and length of a mitten hand."""


def proportions(head_ratio: float) -> Proportions:
    head = FIGURE_HEIGHT_M / head_ratio
    chin = FIGURE_HEIGHT_M - head
    shoulder = chin - 0.56 * head
    chunkiness = (SLIM_RATIO - head_ratio) / (SLIM_RATIO - CHUNKY_RATIO)
    hip = FIGURE_HEIGHT_M * (0.506 - 0.071 * chunkiness)
    wrist = hip - 0.07
    knee = hip - THIGH_SHARE * (hip - ANKLE_HEIGHT)
    hand_scale = (head / (FIGURE_HEIGHT_M / SLIM_RATIO)) ** 0.5
    return Proportions(
        head_ratio=head_ratio,
        head=head,
        chin=chin,
        shoulder=shoulder,
        elbow=shoulder - 0.54 * (shoulder - wrist),
        wrist=wrist,
        hip=hip,
        knee=knee,
        shoulder_spread=0.175 + 0.02 * chunkiness,
        hip_spread=0.085 + 0.01 * chunkiness,
        torso=(0.34 + 0.07 * chunkiness, 0.21 + 0.035 * chunkiness),
        limb=0.092 + 0.022 * chunkiness,
        hand=(0.08 * hand_scale, 0.03 * hand_scale, HAND_LENGTH_AT_7_5 * hand_scale),
    )


@dataclass(frozen=True, slots=True)
class Outfit:
    shirt: str
    trousers: str
    hair: str
    skin: str


OFFICE_HEAD_RATIO = 6.5
"""The cast the operator validated in the zone."""
OFFICE_OUTFITS = (
    Outfit(palette.ACCENT, palette.TROUSERS, palette.HAIR_BROWN, palette.SKIN),
    Outfit(palette.BINDER_BLUE, palette.TROUSERS, palette.HAIR_DARK, palette.SKIN),
    Outfit(palette.ACCENT_CHAIR, palette.TROUSERS, palette.HAIR_BROWN, palette.SKIN_DARK),
    Outfit(palette.UPHOLSTERY, palette.TROUSERS, palette.HAIR_DARK, palette.SKIN_DARK),
    Outfit(palette.BINDER_VIOLET, palette.TROUSERS, palette.HAIR_BROWN, palette.SKIN),
    Outfit(palette.LEAF_LIGHT, palette.TROUSERS, palette.HAIR_DARK, palette.SKIN),
    Outfit(palette.PANEL_LIGHT, palette.TROUSERS, palette.HAIR_BROWN, palette.SKIN_DARK),
    Outfit(palette.OAK, palette.TROUSERS, palette.HAIR_DARK, palette.SKIN),
)
"""The office's one figure wears the first. The scene recolours its shirt,
hair and skin into the others, so a full office is not one worker cloned
while every worker draws the same mesh."""

CTO_OUTFIT = Outfit(palette.CHARCOAL, palette.TROUSERS, palette.PANEL_LIGHT, palette.SKIN)
"""The CTO's dark suit and grey hair, which no agent's outfit wears, so no
agent ever looks like the CTO."""


@dataclass(frozen=True, slots=True)
class Detail:
    """How finely a figure's body is built."""

    suffix: str
    """The body's name is the figure's with this added."""
    min_chamfer: float
    """Chamfers narrower than this are left out, the part keeping its extent."""
    max_segments: int | None
    """Chamfers keep at most this many segments, or all they are modelled with when None."""
    joint_subdivisions: int
    """The joint balls' icosphere subdivisions."""

    def chamfer(self, bevel: Bevel) -> Bevel:
        """`bevel` as this detail builds it."""
        if bevel.width < self.min_chamfer:
            return NO_BEVEL
        if self.max_segments is None:
            return bevel
        return Bevel(bevel.width, min(bevel.segments, self.max_segments))


NEAR = Detail("_body", min_chamfer=0.0, max_segments=None, joint_subdivisions=1)
"""The body as modelled, every chamfer and round joint."""
FAR = Detail("_body_far", min_chamfer=0.03, max_segments=1, joint_subdivisions=0)
"""The body the game camera draws below zoom 2, where the figure stands
about 34 px tall and 1 cm is a fifth of a pixel: the chamfers under 3 cm
are left out, the head's, the hair's and the chest's kept in one segment
so the silhouette keeps its rounding, and the joint balls are plain
icosahedrons. Every part keeps its extent, so hands and soles stand where
the near body's do."""


def build_figure(body: Proportions, outfit: Outfit, colors: Palette, name: str) -> tuple[bpy.types.Object, bpy.types.Object]:
    """The armature and the near body skinned to it, standing at the origin."""
    armature = _build_armature(body, name)
    mesh = build_body(armature, body, outfit, colors, name, NEAR)
    armature["head_ratio"] = body.head_ratio
    return armature, mesh


def build_body(armature: bpy.types.Object, body: Proportions, outfit: Outfit, colors: Palette, name: str, detail: Detail) -> bpy.types.Object:
    """The figure `name`'s body at `detail`, skinned to `armature`."""
    builder = MeshBuilder()
    _add_legs(builder, body, outfit, detail)
    _add_torso(builder, body, outfit, detail)
    _add_head(builder, body, outfit, detail)
    _add_arms(builder, body, outfit, detail)
    mesh = builder.to_object(f"{name}{detail.suffix}", colors)
    mesh.parent = armature
    modifier = mesh.modifiers.new("skeleton", "ARMATURE")
    modifier.object = armature
    return mesh


def _bone_specs(body: Proportions) -> list[tuple[str, Vector, Vector, str | None]]:
    neck = body.chin - 0.12 * body.head
    specs = [
        ("root", Vector((0, 0, 0)), Vector((0, 0, 0.2)), None),
        ("hips", Vector((0, 0, body.hip)), Vector((0, 0, body.hip + 0.12)), "root"),
        ("spine", Vector((0, 0, body.hip + 0.06)), Vector((0, 0, neck)), "hips"),
        ("head", Vector((0, 0, neck)), Vector((0, 0, FIGURE_HEIGHT_M)), "spine"),
    ]
    for side, sign in SIDES.items():
        x = sign * body.shoulder_spread
        hip_x = sign * body.hip_spread
        specs += [
            (f"upper_arm.{side}", Vector((x, 0, body.shoulder)), Vector((x, 0, body.elbow)), "spine"),
            (f"forearm.{side}", Vector((x, 0, body.elbow)), Vector((x, 0, body.wrist)), f"upper_arm.{side}"),
            (f"hand.{side}", Vector((x, 0, body.wrist)), Vector((x, 0, body.wrist - body.hand[2])), f"forearm.{side}"),
            (f"thigh.{side}", Vector((hip_x, 0, body.hip)), Vector((hip_x, 0, body.knee)), "hips"),
            (f"shin.{side}", Vector((hip_x, 0, body.knee)), Vector((hip_x, 0, ANKLE_HEIGHT)), f"thigh.{side}"),
            (f"foot.{side}", Vector((hip_x, 0, ANKLE_HEIGHT)), Vector((hip_x, -_shoe_size(body)[1] * FOOT_LENGTH_SHARE, ANKLE_HEIGHT)), f"shin.{side}"),
        ]
    return specs


def _build_armature(body: Proportions, name: str) -> bpy.types.Object:
    data = bpy.data.armatures.new(f"{name}_skeleton")
    armature = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    for bone_name, head, tail, parent in _bone_specs(body):
        bone = data.edit_bones.new(bone_name)
        bone.head, bone.tail, bone.roll = head, tail, 0.0
        if parent is not None:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return armature


def _add_legs(builder: MeshBuilder, body: Proportions, outfit: Outfit, detail: Detail) -> None:
    thigh_top = (body.limb * 1.6, body.limb * 1.7)
    thigh_bottom = (body.limb * 1.2, body.limb * 1.3)
    shin_top = (body.limb * 1.15, body.limb * 1.25)
    shin_bottom = (body.limb * 0.95, body.limb * 1.0)
    for side, sign in SIDES.items():
        x = sign * body.hip_spread
        builder.add_frustum(thigh_bottom, thigh_top, body.hip + 0.04 - body.knee, outfit.trousers, Placement((x, 0, body.knee)), detail.chamfer(Bevel(0.02)), f"thigh.{side}")
        builder.add_ico(shin_top[0] * 0.55, outfit.trousers, Placement((x, 0, body.knee)), (1.0, 1.05, 1.0), bone=f"shin.{side}", subdivisions=detail.joint_subdivisions)
        builder.add_frustum(shin_bottom, shin_top, body.knee - ANKLE_HEIGHT, outfit.trousers, Placement((x, 0, ANKLE_HEIGHT)), detail.chamfer(Bevel(0.015)), f"shin.{side}")
        shoe = _shoe_size(body)
        builder.add_box(shoe, palette.SHOES, Placement((x, -shoe[1] * 0.22, shoe[2] / 2)), detail.chamfer(Bevel(0.02, 2)), f"foot.{side}")


def _shoe_size(body: Proportions) -> tuple[float, float, float]:
    """Width, length and height of a shoe, its sole on the floor."""
    return (body.limb * 1.15, body.limb * 2.6, ANKLE_HEIGHT + 0.01)


def _add_torso(builder: MeshBuilder, body: Proportions, outfit: Outfit, detail: Detail) -> None:
    width, depth = body.torso
    pelvis_bottom = body.hip - 0.09
    builder.add_frustum((width * 0.86, depth * 0.95), (width * 0.88, depth * 0.95), 0.2, outfit.trousers, Placement((0, 0, pelvis_bottom)), detail.chamfer(Bevel(0.025)), "hips")
    chest_bottom = body.hip + 0.05
    chest_top = body.shoulder + 0.07
    builder.add_frustum((width * 0.84, depth * 0.92), (width, depth), chest_top - chest_bottom, outfit.shirt, Placement((0, 0, chest_bottom)), detail.chamfer(Bevel(0.045, 3)), "spine")
    builder.add_frustum((width * 0.36, depth * 0.08), (width * 0.42, depth * 0.08), 0.05, palette.PAPER, Placement((0, -depth / 2 + 0.01, chest_top - 0.045)), bone="spine")


def _add_head(builder: MeshBuilder, body: Proportions, outfit: Outfit, detail: Detail) -> None:
    head = body.head
    neck = body.chin - 0.12 * head
    builder.add_prism(0.055 + 0.01 * (head / 0.3), 0.12 * head + 0.03, 6, outfit.skin, Placement((0, 0, neck - 0.02)), "head")
    face = (head * 0.74, head * 0.80, head * 0.86)
    face_centre = body.chin + face[2] / 2
    builder.add_box(face, outfit.skin, Placement((0, 0, face_centre)), detail.chamfer(Bevel(head * 0.2, 3)), "head")
    cap = (face[0] + 0.03, face[1] + 0.03, head * 0.36)
    builder.add_box(cap, outfit.hair, Placement((0, 0.012, FIGURE_HEIGHT_M - cap[2] / 2)), detail.chamfer(Bevel(head * 0.16, 3)), "head")
    builder.add_box((face[0] + 0.02, head * 0.3, head * 0.55), outfit.hair, Placement((0, face[1] / 2 - head * 0.1, FIGURE_HEIGHT_M - head * 0.4)), detail.chamfer(Bevel(head * 0.1, 2)), "head")
    eye_z = body.chin + face[2] * 0.47
    for sign in SIDES.values():
        builder.add_box((head * 0.075, 0.012, head * 0.13), palette.EYES, Placement((sign * face[0] * 0.2, -face[1] / 2 - 0.002, eye_z)), bone="head")
        builder.add_box((0.03, head * 0.16, head * 0.2), outfit.skin, Placement((sign * (face[0] / 2 + 0.008), 0.0, eye_z - head * 0.04)), detail.chamfer(Bevel(0.008)), "head")
    builder.add_box((head * 0.1, 0.03, head * 0.1), outfit.skin, Placement((0, -face[1] / 2 - 0.006, eye_z - head * 0.13)), detail.chamfer(Bevel(0.008)), "head")


def _add_arms(builder: MeshBuilder, body: Proportions, outfit: Outfit, detail: Detail) -> None:
    limb = body.limb
    width, thickness, length = body.hand
    for side, sign in SIDES.items():
        x = sign * body.shoulder_spread
        builder.add_ico(limb * 0.68, outfit.shirt, Placement((x, 0, body.shoulder)), bone=f"upper_arm.{side}", subdivisions=detail.joint_subdivisions)
        builder.add_frustum((limb * 0.9, limb * 0.9), (limb, limb * 1.05), body.shoulder - body.elbow, outfit.shirt, Placement((x, 0, body.elbow)), detail.chamfer(Bevel(0.015)), f"upper_arm.{side}")
        builder.add_ico(limb * 0.48, outfit.shirt, Placement((x, 0, body.elbow)), bone=f"forearm.{side}", subdivisions=detail.joint_subdivisions)
        builder.add_frustum((limb * 0.72, limb * 0.75), (limb * 0.88, limb * 0.9), body.elbow - body.wrist, outfit.shirt, Placement((x, 0, body.wrist)), detail.chamfer(Bevel(0.012)), f"forearm.{side}")
        builder.add_box((width, thickness, length), outfit.skin, Placement((x, 0, body.wrist - length / 2 + 0.01)), detail.chamfer(Bevel(0.01, 2)), f"hand.{side}")
        thumb_x = x - sign * (width / 2 + 0.008)
        builder.add_box((0.022, thickness * 0.9, length * 0.45), outfit.skin, Placement((thumb_x, -0.004, body.wrist - length * 0.3), (0.0, sign * 0.35, 0.0)), detail.chamfer(Bevel(0.006)), f"hand.{side}")
