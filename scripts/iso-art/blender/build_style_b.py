"""Builds direction B's zone and cast for the Godot client and exports them
as glTF under godot/style_b/models/.

    blender -b --factory-startup -P scripts/iso-art/blender/build_style_b.py
    blender -b --factory-startup -P scripts/iso-art/blender/build_style_b.py -- --stages cast

Stages:
- zone: the cutaway zone (`style_b.zone`): shell, furniture, the occlusion
  baked into vertex colours with everything standing in place, seat markers
  moved onto the chairs, the walker's route.
- desk_set: one desk, monitor and chair on a patch of floor, baked alike,
  for the cast sheet.
- cast: Style B's figure at each head ratio and the two Quaternius
  characters, each baked, its seated typing pose solved against the
  keyboard and measured, exported with `idle`, `walk` and `type`.

Prints one JSON object of measurements, which docs/architecture/style-b.md quotes.
"""

import argparse
import json
import logging
import sys
import time
from collections.abc import Callable
from dataclasses import asdict
from pathlib import Path

import bpy

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

# Blender runs this file as a script, so the packages are importable only once its directory is on the path.
from office3d.gltf import export_glb  # noqa: E402
from office3d.layout import OfficeLayout, PlacedFurniture  # noqa: E402
from office3d.manifest import OfficeManifest, load_manifest  # noqa: E402
from office3d.materials import Palette  # noqa: E402
from office3d.meshes import MeshBuilder  # noqa: E402
from office3d.occlusion import OcclusionBake, bake_occlusion  # noqa: E402
from office3d.placements import plan_office  # noqa: E402
from style_b import palette  # noqa: E402
from style_b.ergonomics import keyboard_target  # noqa: E402
from style_b.figure import FIGURE_RIG, HEAD_RATIOS, Outfit, build_figure, proportions  # noqa: E402
from style_b.figure_motion import WALK_CYCLE_SECONDS, bake_walk_and_idle, walk_stride_m  # noqa: E402
from style_b.quaternius import CAST, QUATERNIUS_RIG, fetch, import_character  # noqa: E402
from style_b.rig import RigMap, reset_pose  # noqa: E402
from style_b.seated_pose import VertexGroups, bake_typing_loop, millimetres, sole_gap, solve_seated_pose  # noqa: E402
from style_b.shell import build_shell  # noqa: E402
from style_b.zone import FLOOR_TILE, GLASS_RUNS, add_markers, build_item, seat_points, zone_layout, zone_plan  # noqa: E402

logger = logging.getLogger("terrarium.blender")

REPO_ROOT = SCRIPT_DIR.parents[2]
MANIFEST_PATH = REPO_ROOT / "webview-ui/public/assets/office-manifest.json"
MODELS_DIR = REPO_ROOT / "godot/style_b/models"
CACHE_DIR = REPO_ROOT / ".cache/quaternius"
STAGES = ("zone", "desk_set", "cast")

ZONE_BAKE = OcclusionBake(distance_units=0.35, strength=0.65)
"""Contact occlusion only: soft, short, no sun's shadow, so nothing goes crisp or black."""
CHARACTER_BAKE = OcclusionBake(distance_units=0.15, strength=0.4)
GROUND_SIZE_M = 6.0
DESK_SET = (("DESK_FRONT", 0, 0), ("PC_FRONT_ON_1", 1, 0), ("CUSHIONED_CHAIR_BACK", 1, 1))
"""The cast sheet's desk: its chair and monitor on the desk's right-hand tile."""
CHIN_FRONT_SHARE = 0.25
DESK_SET_GRID = 5
DESK_SET_ORIGIN = 2
FIGURE_OUTFITS = {
    5.5: Outfit(palette.ACCENT_CHAIR, palette.TROUSERS, palette.HAIR_DARK, palette.SKIN),
    6.5: Outfit(palette.ACCENT, palette.TROUSERS, palette.HAIR_BROWN, palette.SKIN),
    7.5: Outfit(palette.BINDER_VIOLET, palette.TROUSERS, palette.HAIR_BROWN, palette.SKIN_DARK),
}


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def triangle_count(objects: list[bpy.types.Object]) -> int:
    total = 0
    for obj in objects:
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    return total


def stage_zone(manifest: OfficeManifest) -> dict[str, object]:
    reset_scene()
    colors = Palette()
    plan = zone_plan(manifest)
    shell = build_shell(zone_layout(manifest), list(GLASS_RUNS), colors)
    items = [build_item(placed, colors) for placed in plan.items]
    shell.panes.hide_render = True
    bake_seconds = bake_occlusion([*shell.baked, *items], ZONE_BAKE)
    shell.panes.hide_render = False
    points = seat_points(plan)
    add_markers(points)
    triangles_by_item = {obj.name: triangle_count([obj]) for obj in items}
    path = _export("zone")
    return {
        "triangles_shell": triangle_count([*shell.baked, shell.panes]),
        "triangles_items": triangles_by_item,
        "triangles": triangle_count([*shell.baked, shell.panes, *items]),
        "seats": [{"seat": p.seat.id, "col": p.seat.col, "row": p.seat.row, "facing": p.seat.facing, "occupied": p.occupied, "at": [round(v, 3) for v in p.location]} for p in points],
        "occlusion_bake_s": round(bake_seconds, 2),
        "bytes": path.stat().st_size,
    }


def stage_desk_set(manifest: OfficeManifest) -> dict[str, object]:
    reset_scene()
    colors = Palette()
    furniture = [PlacedFurniture(f"desk-set-{index}", frame, col + DESK_SET_ORIGIN, row + DESK_SET_ORIGIN) for index, (frame, col, row) in enumerate(DESK_SET)]
    cells = DESK_SET_GRID * DESK_SET_GRID
    layout = OfficeLayout(DESK_SET_GRID, DESK_SET_GRID, [FLOOR_TILE] * cells, [None] * cells, [None] * cells, furniture, manifest.void_tile, manifest.wall_tile)
    plan = plan_office(manifest, layout)
    items = [build_item(placed, colors) for placed in plan.items]
    floor = _floor_patch(colors, (2.0, 2.0), (4.0, 4.0))
    bake_seconds = bake_occlusion([*items, floor], ZONE_BAKE)
    add_markers(seat_points(plan))
    path = _export("desk_set")
    return {"triangles": triangle_count([*items, floor]), "occlusion_bake_s": round(bake_seconds, 2), "bytes": path.stat().st_size}


def stage_cast(_manifest: OfficeManifest) -> dict[str, object]:
    target = keyboard_target()
    metrics: dict[str, object] = {"keyboard_m": {key: round(value, 4) for key, value in asdict(target).items()}}
    for ratio in HEAD_RATIOS:
        reset_scene()
        colors = Palette()
        body = proportions(ratio)
        name = f"figure_{str(ratio).replace('.', '_')}"
        armature, mesh = build_figure(body, FIGURE_OUTFITS[ratio], colors, name)
        stride = walk_stride_m(body)
        armature["walk_units_per_cycle"] = round(stride, 4)
        armature["walk_cycle_s"] = WALK_CYCLE_SECONDS
        armature["label"] = f"B figure, {ratio:g} heads"
        metrics[name] = _seat_and_export(armature, [mesh], FIGURE_RIG, colors, name, {"head_ratio": ratio, "joints_m": _joints(body)}, lambda arm=armature, b=body: bake_walk_and_idle(arm, b))
    for model in CAST:
        reset_scene()
        colors = Palette()
        armature, meshes = import_character(model, fetch(model, CACHE_DIR), colors)
        head_ratio = _head_ratio(meshes)
        armature["head_ratio"] = round(head_ratio, 2)
        armature["label"] = f"Quaternius {model.title}"
        metrics[model.name] = _seat_and_export(armature, meshes, QUATERNIUS_RIG, colors, model.name, {"head_ratio": round(head_ratio, 2), "source": model.page}, None)
    return metrics


def _joints(body: object) -> dict[str, float]:
    return {name: round(getattr(body, name), 3) for name in ("head", "chin", "shoulder", "elbow", "wrist", "hip", "knee")}


def _head_ratio(meshes: list[bpy.types.Object]) -> float:
    """Height over the head's height, crown to chin: the chin being the lowest
    skin of the head mesh in its front quarter, clear of the neck behind it."""
    head = next(mesh for mesh in meshes if mesh.name.endswith("_Head"))
    skin = {index for index, slot in enumerate(head.material_slots) if slot.material.name == palette.SKIN}
    skin_points = [head.matrix_world @ head.data.vertices[index].co for face in head.data.polygons if face.material_index in skin for index in face.vertices]
    front_y = min(point.y for point in skin_points)
    depth = max(point.y for point in skin_points) - front_y
    chin = min(point.z for point in skin_points if point.y <= front_y + depth * CHIN_FRONT_SHARE)
    top = max((mesh.matrix_world @ vertex.co).z for mesh in meshes for vertex in mesh.data.vertices)
    return top / (top - chin)


def _seat_and_export(
    armature: bpy.types.Object,
    meshes: list[bpy.types.Object],
    rig: RigMap,
    colors: Palette,
    name: str,
    extra: dict[str, object],
    bake_motion: Callable[[], object] | None,
) -> dict[str, object]:
    ground = _floor_patch(colors, (-GROUND_SIZE_M / 2, -GROUND_SIZE_M / 2), (GROUND_SIZE_M / 2, GROUND_SIZE_M / 2))
    bake_seconds = bake_occlusion(meshes, CHARACTER_BAKE)
    bpy.data.objects.remove(ground)
    if bake_motion is not None:
        bake_motion()
    target = keyboard_target()
    groups = VertexGroups(meshes)
    standing = _standing_sole_gap_mm(armature, groups, rig)
    pose = solve_seated_pose(armature, groups, rig, target)
    loop = bake_typing_loop(armature, groups, rig, pose, target)
    triangles = triangle_count(meshes)
    numbers = {
        "triangles": triangles,
        "bones": len(armature.data.bones),
        "lean_deg": pose.lean_deg,
        "elbow_deg": {side: round(value, 1) for side, value in pose.elbow_deg.items()},
        "knee_deg": {side: round(value, 1) for side, value in pose.knee_deg.items()},
        "seated_sole_gap_mm": {side: millimetres(value) for side, value in pose.sole_gap_m.items()},
        "standing_sole_gap_mm": standing,
        "reach_ratio": {side: round(value, 3) for side, value in pose.reach_ratio.items()},
        "shoulder_m": {side: [round(v, 3) for v in value] for side, value in pose.shoulder.items()},
        "hip_joint_z_m": round(pose.hip_joint_z, 3),
        "wrist_target_m": {side: [round(v, 3) for v in value] for side, value in pose.wrist_targets.items()},
        "hand_gap_mm": {side: [min(values), max(values)] for side, values in loop.gap_mm.items()},
        "hand_gap_mm_per_frame": loop.gap_mm,
        "hands_on_keyboard_whole_loop": loop.always_on_keyboard,
        "occlusion_bake_s": round(bake_seconds, 2),
        **extra,
    }
    armature["triangles"] = triangles
    armature["lean_deg"] = pose.lean_deg
    armature["elbow_deg"] = round(sum(pose.elbow_deg.values()) / len(pose.elbow_deg), 1)
    armature["hand_gap_mm"] = [min(min(values) for values in loop.gap_mm.values()), max(max(values) for values in loop.gap_mm.values())]
    armature["seated_sole_gap_mm"] = millimetres(max(abs(value) for value in pose.sole_gap_m.values()))
    armature["hands_on_keyboard"] = loop.always_on_keyboard
    path = _export(name)
    return {**numbers, "bytes": path.stat().st_size}


def _standing_sole_gap_mm(armature: bpy.types.Object, groups: VertexGroups, rig: RigMap) -> dict[str, object]:
    """The lowest point of either shoe above the floor in the rest pose and
    on every frame of `idle`."""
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


def _floor_patch(colors: Palette, low: tuple[float, float], high: tuple[float, float]) -> bpy.types.Object:
    """Walnut floor under a model, in grid (col, row), cut every 20 cm so its occlusion has vertices to vary across."""
    builder = MeshBuilder()
    (col0, row0), (col1, row1) = low, high
    cuts = round((col1 - col0) / 0.2) - 1
    builder.add_quad_grid([(col0, -row1, 0.0), (col1, -row1, 0.0), (col1, -row0, 0.0), (col0, -row0, 0.0)], palette.FLOOR, cuts)
    return builder.to_object("floor_patch", colors)


def _export(name: str) -> Path:
    path = MODELS_DIR / f"{name}.glb"
    export_glb(path)
    return path


STAGE_RUNNERS: dict[str, Callable[[OfficeManifest], dict[str, object]]] = {
    "zone": stage_zone,
    "desk_set": stage_desk_set,
    "cast": stage_cast,
}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="build_style_b.py")
    parser.add_argument("--stages", default=",".join(STAGES))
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
    requested = args.stages.split(",")
    metrics: dict[str, object] = {"blender": bpy.app.version_string}
    for stage in (name for name in STAGES if name in requested):
        started = time.perf_counter()
        metrics[stage] = {**STAGE_RUNNERS[stage](manifest), "stage_s": round(time.perf_counter() - started, 2)}
        logger.info("stage %s done in %.1f s", stage, metrics[stage]["stage_s"])
    print(json.dumps(metrics))


main()
