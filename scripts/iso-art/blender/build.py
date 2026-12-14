"""Builds the 3D office's models in direction B and exports them as glTF for
the Godot client.

    blender -b --factory-startup -P scripts/iso-art/blender/build.py -- [--stages furniture,character,room,scale,catalogue] [--layout PATH]

`furniture` builds every item of the office manifest by its archetype and
the laptops the seats call for, bakes their occlusion one by one, saves
sources/furniture.blend and exports godot/models/furniture.glb.
`character` builds the 6.5-head figure, bakes it, keys `walk` and `idle`,
solves its seated pose against a desk keyboard (`type`) and a laptop on the
lap (`type_lap`), saves sources/character.blend and exports
godot/models/character.glb. `room` generates the shell from the manifest and
a layout (the bundled default layout unless --layout names another),
refuses a shell whose parts overlap, seats a sitter on every seat and
proves each one's hands on its keys and soles on its floor on every frame,
bakes the shell with every item and laptop standing in it, and exports
godot/models/room.glb with the markers that place the furniture, the
sitters, their laptops and the walker: the layout is its source, so it has
no .blend. `scale` and `catalogue` do the same, unseated, for the scale
check's and the catalogue's layouts into scale.glb and catalogue.glb.
Prints each stage's timings, counts, sizes and proofs as one JSON line.
"""

import argparse
import json
import logging
import re
import sys
import time
from collections.abc import Callable
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

# Blender runs this file as a script, so the package is importable only once its directory is on the path.
from office3d.contact_proof import SeatContact, prove_contacts  # noqa: E402
from office3d.ergonomics import LAP_BASE_BOTTOM, LAPTOP_SIZE, lap_keyboard_target  # noqa: E402
from office3d.figure import FIGURE_RIG, OFFICE_HEAD_RATIO, OFFICE_OUTFITS, build_figure, proportions  # noqa: E402
from office3d.figure_motion import WALK_CYCLE_SECONDS, bake_walk_and_idle, walk_stride_m  # noqa: E402
from office3d.furniture import SURFACE_PLACEMENT, WALL_PLACEMENT, LibraryItem, bake_library, build_library  # noqa: E402
from office3d.gltf import export_glb  # noqa: E402
from office3d.layout import OfficeLayout, load_layout  # noqa: E402
from office3d.manifest import OfficeManifest, load_manifest  # noqa: E402
from office3d.markers import add_plan_markers, placement_matrix  # noqa: E402
from office3d.materials import Palette  # noqa: E402
from office3d.meshes import MeshBuilder  # noqa: E402
from office3d.occlusion import OcclusionBake, bake_occlusion  # noqa: E402
from office3d.overlaps import overlapping_parts  # noqa: E402
from office3d.placements import OfficePlan, plan_office  # noqa: E402
from office3d.props import LAP_POSE, POSE_CLIPS, POSE_TARGETS  # noqa: E402
from office3d.seated_pose import VertexGroups, bake_typing_loop, millimetres, solve_seated_pose, standing_sole_gap_mm, surface_top  # noqa: E402
from office3d.shell import build_shell  # noqa: E402
from office3d.showcase import catalogue_layout, scale_check_layout  # noqa: E402
from office3d.sitters import Sitter, plan_sitters  # noqa: E402

logger = logging.getLogger("terrarium.blender")

REPO_ROOT = SCRIPT_DIR.parents[2]
ASSETS_DIR = REPO_ROOT / "webview-ui/public/assets"
MANIFEST_PATH = ASSETS_DIR / "office-manifest.json"
DEFAULT_LAYOUT_PATTERN = re.compile(r"^default-layout-(\d+)\.json$")
SOURCES_DIR = SCRIPT_DIR / "sources"
CHARACTER_SOURCE = SOURCES_DIR / "character.blend"
MODELS_DIR = REPO_ROOT / "godot/models"
STAGES = ("furniture", "character", "room", "scale", "catalogue")

FURNITURE_BAKE = OcclusionBake(distance_units=0.35, strength=0.65)
"""Direction B's contact occlusion: soft, short, no sun's shadow, so nothing goes crisp or black."""
ROOM_BAKE = FURNITURE_BAKE
CHARACTER_BAKE = OcclusionBake(distance_units=0.15, strength=0.4)
GROUND_SIZE_UNITS = 6.0
LAP_REST_STEP = 0.01
LAP_REST_TOLERANCE = 0.001
"""A laptop on the lap may stand at most this far above the thighs' highest point under it, and never below it."""


def default_layout_path() -> Path:
    """The bundled default layout the server serves: the highest N."""
    numbered = [(int(match.group(1)), path) for path in ASSETS_DIR.iterdir() if (match := DEFAULT_LAYOUT_PATTERN.match(path.name))]
    if not numbered:
        raise FileNotFoundError(f"no default-layout-<N>.json in {ASSETS_DIR}")
    return max(numbered)[1]


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def triangle_count(obj: bpy.types.Object) -> int:
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def stage_furniture(manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    library = build_library(manifest, palette)
    bake_seconds = bake_library(library, FURNITURE_BAKE, palette)
    triangles = {entry.name: sum(triangle_count(mesh) for mesh in entry.meshes) for entry in library}
    metrics = {
        "items": sum(1 for entry in library if entry.spec is not None),
        "props": sum(1 for entry in library if entry.spec is None),
        "triangles": sum(triangles.values()),
        "triangles_by_item": triangles,
        "occlusion_bake_s": round(bake_seconds, 2),
    }
    return _save_and_export("furniture", metrics)


def stage_character(_manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    body = proportions(OFFICE_HEAD_RATIO)
    armature, mesh = build_figure(body, OFFICE_OUTFITS[0], palette, "character")
    ground = _add_ground(palette)
    bake_seconds = bake_occlusion([mesh], CHARACTER_BAKE)
    bpy.data.objects.remove(ground)
    bake_walk_and_idle(armature, body)
    groups = VertexGroups([mesh])
    standing = standing_sole_gap_mm(armature, groups, FIGURE_RIG)
    poses: dict[str, object] = {}
    for pose_name, target_of in POSE_TARGETS.items():
        target = target_of()
        pose = solve_seated_pose(armature, groups, FIGURE_RIG, target)
        lap_rest = _lap_rest_gap_mm(groups) if pose_name == LAP_POSE else None
        loop = bake_typing_loop(armature, groups, FIGURE_RIG, pose, target, POSE_CLIPS[pose_name])
        poses[pose_name] = {
            "clip": POSE_CLIPS[pose_name],
            "lean_deg": pose.lean_deg,
            "elbow_deg": {side: round(value, 1) for side, value in pose.elbow_deg.items()},
            "knee_deg": {side: round(value, 1) for side, value in pose.knee_deg.items()},
            "seated_sole_gap_mm": {side: millimetres(value) for side, value in pose.sole_gap_m.items()},
            "hand_gap_mm": {side: [min(values), max(values)] for side, values in loop.gap_mm.items()},
            "hands_on_keyboard_whole_loop": loop.always_on_keyboard,
            "key_top_m": round(target.key_top_z, 4),
            **({"lap_rest_gap_mm": lap_rest} if lap_rest is not None else {}),
        }
    bpy.context.view_layer.update()
    height = max((mesh.matrix_world @ Vector(corner)).z for corner in mesh.bound_box)
    armature["label"] = f"B figure, {OFFICE_HEAD_RATIO:g} heads"
    armature["walk_units_per_cycle"] = round(walk_stride_m(body), 4)
    armature["walk_cycle_s"] = WALK_CYCLE_SECONDS
    armature["outfits"] = [[outfit.shirt, outfit.hair, outfit.skin] for outfit in OFFICE_OUTFITS]
    metrics = {
        "triangles": triangle_count(mesh),
        "bones": len(armature.data.bones),
        "height_m": round(height, 3),
        "actions": {action.name: [round(frame) for frame in action.frame_range] for action in bpy.data.actions},
        "standing_sole_gap_mm": standing,
        "poses": poses,
        "occlusion_bake_s": round(bake_seconds, 2),
    }
    return _save_and_export("character", metrics)


def _lap_rest_gap_mm(groups: VertexGroups) -> float:
    """How far the laptop on the lap stands above the thighs' highest point under its base, in the solved pose."""
    target = lap_keyboard_target()
    width, depth, _ = LAPTOP_SIZE
    top = surface_top(groups.triangles(FIGURE_RIG.thigh_bones), (-width / 2, width / 2), (target.near_edge_y - depth, target.near_edge_y), LAP_REST_STEP)
    gap = LAP_BASE_BOTTOM - top
    if not 0.0 <= gap <= LAP_REST_TOLERANCE:
        raise RuntimeError(f"the laptop on the lap stands {millimetres(gap)} mm above the thighs (top {top:.5f} m): set LAP_BASE_BOTTOM to rest it on them")
    return millimetres(gap)


def stage_room(manifest: OfficeManifest, layout_path: Path) -> dict[str, object]:
    layout = load_layout(layout_path, manifest.void_tile, manifest.wall_tile)
    source = str(layout_path.relative_to(REPO_ROOT)) if layout_path.is_relative_to(REPO_ROOT) else str(layout_path)
    metrics = _furnished_room(manifest, layout, "room", seated=True)
    if metrics["walk_start"] is None:
        raise RuntimeError(f"{source} has no octagon of free floor for the walking worker")
    return {"layout": source, **metrics}


def stage_scale(manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    return _furnished_room(manifest, scale_check_layout(manifest), "scale", seated=False)


def stage_catalogue(manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    layout = catalogue_layout(manifest)
    items = {manifest.variant_of_type(placed.type)[0].id for placed in layout.furniture}
    if items != set(manifest.furniture):
        raise RuntimeError(f"the catalogue leaves out {sorted(set(manifest.furniture) - items)}")
    return {"items": len(items), **_furnished_room(manifest, layout, "catalogue", seated=False)}


def _furnished_room(manifest: OfficeManifest, layout: OfficeLayout, name: str, seated: bool) -> dict[str, object]:
    """Generates the shell of `layout`, checks it, bakes it with the layout's
    furniture (and, `seated`, its sitters' laptops) standing in it, proves
    every sitter's contacts when `seated`, and exports it with its markers as
    godot/models/<name>.glb."""
    reset_scene()
    palette = Palette()
    plan = plan_office(manifest, layout)
    sitters = plan_sitters(plan)
    shell = build_shell(layout, _occluder_rects(plan), palette)
    overlaps = overlapping_parts(shell.solids)
    if overlaps:
        raise RuntimeError(f"{len(overlaps)} overlapping parts in the shell, first {overlaps[0]}")
    library = build_library(manifest, palette)
    placed = _stand_furniture(plan, library)
    props = _stand_props(sitters, library) if seated else {}
    contacts = prove_contacts(sitters, _keyboards(sitters, placed, props), CHARACTER_SOURCE) if seated else []
    for entry in library:
        for obj in [*entry.meshes, entry.root]:
            bpy.data.objects.remove(obj)
    for glass in shell.glass:
        glass.hide_render = True
    bake_seconds = bake_occlusion(shell.baked, ROOM_BAKE)
    for glass in shell.glass:
        glass.hide_render = False
    for obj in [copy for copies in [*placed.values(), *props.values()] for copy in copies]:
        bpy.data.objects.remove(obj)
    markers = add_plan_markers(plan, sitters, with_props=seated)
    started = time.perf_counter()
    path = MODELS_DIR / f"{name}.glb"
    export_glb(path)
    triangles = {part.name: triangle_count(part) for part in shell.parts}
    return {
        "placements": len(plan.items),
        "seats": len(plan.seats),
        "props": sum(1 for sitter in sitters if sitter.prop is not None) if seated else 0,
        "walk_start": [plan.walk_start.col, plan.walk_start.row, plan.walk_start.leg_tiles] if plan.walk_start is not None else None,
        "markers": len(markers),
        "overlapping_parts": len(overlaps),
        "triangles": sum(triangles.values()),
        "triangles_by_part": triangles,
        "contacts": _contact_summary(contacts) if seated else None,
        "occlusion_bake_s": round(bake_seconds, 2),
        "export_s": round(time.perf_counter() - started, 2),
        "bytes": path.stat().st_size,
    }


def _occluder_rects(plan: OfficePlan) -> list[tuple[float, float, float, float]]:
    """The floor every item standing on it covers, in grid (col, row) from and to."""
    rects = []
    for placed in plan.items:
        if placed.item.placement in (WALL_PLACEMENT, SURFACE_PLACEMENT):
            continue
        cols, rows = placed.footprint
        rects.append((placed.col, placed.row, placed.col + cols, placed.row + rows))
    return rects


def _stand_furniture(plan: OfficePlan, library: list[LibraryItem]) -> dict[str, list[bpy.types.Object]]:
    """A copy of every placed item's meshes, sharing the library's mesh data,
    where the layout puts it, in the state it is placed in, by placement uid."""
    by_name = {entry.name: entry for entry in library}
    return {placed.uid: _copies(by_name[placed.item.id].meshes_for(placed.variant.state), placement_matrix(placed), placed.uid) for placed in plan.items}


def _stand_props(sitters: list[Sitter], library: list[LibraryItem]) -> dict[str, list[bpy.types.Object]]:
    """A copy of the laptop each sitter without a PC types on, at its seat, by seat id."""
    by_name = {entry.name: entry for entry in library}
    return {sitter.seat.id: _copies(by_name[sitter.prop].meshes, sitter.matrix, sitter.seat.id) for sitter in sitters if sitter.prop is not None}


def _copies(meshes: list[bpy.types.Object], matrix: Matrix, owner: str) -> list[bpy.types.Object]:
    copies = []
    for mesh in meshes:
        copy = bpy.data.objects.new(f"occluder-{owner}-{mesh.name}", mesh.data)
        copy.matrix_world = matrix
        bpy.context.scene.collection.objects.link(copy)
        copies.append(copy)
    return copies


def _keyboards(sitters: list[Sitter], placed: dict[str, list[bpy.types.Object]], props: dict[str, list[bpy.types.Object]]) -> dict[str, list[bpy.types.Object]]:
    """The meshes each sitter's keyboard is part of: its PC's, or its laptop's."""
    return {sitter.seat.id: placed[sitter.keyboard_uid] if sitter.keyboard_uid is not None else props[sitter.seat.id] for sitter in sitters}


def _contact_summary(contacts: list[SeatContact]) -> dict[str, object]:
    return {
        "sitters": len(contacts),
        "by_pose": {pose: sum(1 for contact in contacts if contact.pose == pose) for pose in sorted({contact.pose for contact in contacts})},
        "frames_each": sorted({contact.frames for contact in contacts}),
        "hand_gap_mm": [min(contact.hand_gap_mm[0] for contact in contacts), max(contact.hand_gap_mm[1] for contact in contacts)],
        "sole_gap_mm": [min(contact.sole_gap_mm[0] for contact in contacts), max(contact.sole_gap_mm[1] for contact in contacts)],
        "all_on_keyboard": all(contact.on_keyboard for contact in contacts),
        "per_seat": {contact.seat: [contact.pose, *contact.hand_gap_mm, *contact.sole_gap_mm] for contact in contacts},
    }


def _add_ground(palette: Palette) -> bpy.types.Object:
    """A floor under a model while its occlusion bakes, so its feet darken."""
    half = GROUND_SIZE_UNITS / 2
    builder = MeshBuilder()
    builder.add_quad_grid([(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0)], "#808080", 0)
    return builder.to_object("ground", palette)


def _save_and_export(name: str, metrics: dict[str, object]) -> dict[str, object]:
    SOURCES_DIR.mkdir(parents=True, exist_ok=True)
    blend = SOURCES_DIR / f"{name}.blend"
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True, relative_remap=True)
    started = time.perf_counter()
    path = MODELS_DIR / f"{name}.glb"
    export_glb(path)
    return {**metrics, "export_s": round(time.perf_counter() - started, 2), "bytes": path.stat().st_size}


STAGE_RUNNERS: dict[str, Callable[[OfficeManifest, Path], dict[str, object]]] = {
    "furniture": stage_furniture,
    "character": stage_character,
    "room": stage_room,
    "scale": stage_scale,
    "catalogue": stage_catalogue,
}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="build.py")
    parser.add_argument("--stages", default=",".join(STAGES))
    parser.add_argument("--layout", type=Path, default=None, help="layout.json the room is generated from (default: the bundled default layout)")
    args = parser.parse_args(argv)
    unknown = set(args.stages.split(",")) - set(STAGES)
    if unknown:
        parser.error(f"unknown stages {sorted(unknown)}, expected some of {STAGES}")
    return args


def main() -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("[Terrarium] %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    args = parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    manifest = load_manifest(MANIFEST_PATH)
    layout_path = (args.layout or default_layout_path()).resolve()
    requested = args.stages.split(",")
    metrics: dict[str, object] = {"blender": bpy.app.version_string}
    for stage in (name for name in STAGES if name in requested):
        started = time.perf_counter()
        metrics[stage] = {**STAGE_RUNNERS[stage](manifest, layout_path), "stage_s": round(time.perf_counter() - started, 2)}
        logger.info("stage %s done in %.1f s", stage, metrics[stage]["stage_s"])
    print(json.dumps(metrics))


main()
