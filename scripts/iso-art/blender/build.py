"""Builds the 3D office's models and exports them as glTF for the Godot client.

    blender -b --factory-startup -P scripts/iso-art/blender/build.py -- [--stages character,desk,room] [--layout PATH]

`character` and `desk` are built in code, get their ambient occlusion baked,
are saved as sources/<name>.blend and exported from that state to
godot/models/<name>.glb. `room` is generated from the office manifest and a
layout (the bundled default layout unless --layout names another), baked
with the first desk standing in it, and exported to godot/models/room.glb:
the layout is its source, so it has no .blend. Prints each stage's timings
and triangle counts as one JSON line.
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

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

# Blender runs this file as a script, so the package is importable only once its directory is on the path.
from office3d.character import build_character  # noqa: E402
from office3d.character_motion import WALK_CYCLE_SECONDS, WALK_STRIDE_UNITS, build_actions  # noqa: E402
from office3d.desk import build_desk  # noqa: E402
from office3d.gltf import export_glb  # noqa: E402
from office3d.layout import load_layout  # noqa: E402
from office3d.manifest import OfficeManifest, load_manifest  # noqa: E402
from office3d.materials import Palette  # noqa: E402
from office3d.meshes import MeshBuilder  # noqa: E402
from office3d.occlusion import OcclusionBake, bake_occlusion  # noqa: E402
from office3d.room import DESK_ITEM, DESK_SPOT_MARKER, build_room  # noqa: E402

logger = logging.getLogger("terrarium.blender")

REPO_ROOT = SCRIPT_DIR.parents[2]
ASSETS_DIR = REPO_ROOT / "webview-ui/public/assets"
MANIFEST_PATH = ASSETS_DIR / "office-manifest.json"
DEFAULT_LAYOUT_PATTERN = re.compile(r"^default-layout-(\d+)\.json$")
SOURCES_DIR = SCRIPT_DIR / "sources"
MODELS_DIR = REPO_ROOT / "godot/models"
STAGES = ("desk", "character", "room")

CHARACTER_BAKE = OcclusionBake(distance_units=0.25, strength=0.7)
DESK_BAKE = OcclusionBake(distance_units=0.4)
ROOM_BAKE = OcclusionBake(distance_units=0.8)
GROUND_SIZE_UNITS = 6.0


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


def stage_desk(manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    desk = build_desk(manifest.item(DESK_ITEM), palette)
    ground = _add_ground(palette)
    bake_seconds = bake_occlusion([desk], DESK_BAKE)
    bpy.data.objects.remove(ground)
    return _save_and_export("desk", {"triangles": triangle_count(desk), "occlusion_bake_s": round(bake_seconds, 2)})


def stage_character(_manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    armature, body = build_character(palette)
    ground = _add_ground(palette)
    bake_seconds = bake_occlusion([body], CHARACTER_BAKE)
    bpy.data.objects.remove(ground)
    actions = build_actions(armature)
    metrics = {
        "triangles": triangle_count(body),
        "bones": len(armature.data.bones),
        "actions": {name: [round(frame) for frame in action.frame_range] for name, action in actions.items()},
        "walk_units_per_cycle": round(2 * WALK_STRIDE_UNITS, 4),
        "walk_cycle_s": WALK_CYCLE_SECONDS,
        "occlusion_bake_s": round(bake_seconds, 2),
    }
    return _save_and_export("character", metrics)


def stage_room(manifest: OfficeManifest, layout_path: Path) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    layout = load_layout(layout_path, manifest.void_tile, manifest.wall_tile)
    room = build_room(manifest, layout, palette)
    desk = build_desk(room.desk.item, palette, name="desk_occluder")
    desk_spot = bpy.data.objects[DESK_SPOT_MARKER]
    desk.matrix_world = desk_spot.matrix_world
    bake_seconds = bake_occlusion([room.floor, room.walls], ROOM_BAKE)
    bpy.data.objects.remove(desk)
    started = time.perf_counter()
    path = MODELS_DIR / "room.glb"
    export_glb(path)
    return {
        "layout": str(layout_path.relative_to(REPO_ROOT)) if layout_path.is_relative_to(REPO_ROOT) else str(layout_path),
        "desk": {"uid": room.desk.uid, "col": room.desk.col, "row": room.desk.row, "orientation": room.desk.orientation},
        "triangles": sum(triangle_count(obj) for obj in (room.floor, room.walls, room.glass)),
        "occlusion_bake_s": round(bake_seconds, 2),
        "export_s": round(time.perf_counter() - started, 2),
        "bytes": path.stat().st_size,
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
    "desk": stage_desk,
    "character": stage_character,
    "room": stage_room,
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
