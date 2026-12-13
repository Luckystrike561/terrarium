"""Builds the 3D office's models and exports them as glTF for the Godot client.

    blender -b --factory-startup -P scripts/iso-art/blender/build.py -- [--stages character,furniture,room] [--layout PATH]

`character` is built in code, gets its ambient occlusion baked, is saved as
sources/character.blend and exported from that state to
godot/models/character.glb. `furniture` builds every furniture item of the
office manifest side by side, the showroom, and `room` the office a layout
describes (the bundled default layout unless --layout names another): its
shell and every item it places. Both are baked with ambient occlusion and
the sun's shadows and exported to godot/models/furniture.glb and room.glb:
the manifest and the layout are their sources, so they have no .blend.
Prints each stage's timings, triangle counts and the reference sizes the
models came out at as one JSON line.
"""

import argparse
import json
import logging
import re
import sys
import time
from collections.abc import Callable, Sequence
from pathlib import Path

import bpy

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

# Blender runs this file as a script, so the package is importable only once its directory is on the path.
from office3d.catalog import assemble_catalog  # noqa: E402
from office3d.character import build_character  # noqa: E402
from office3d.character_motion import WALK_CYCLE_SECONDS, WALK_STRIDE_UNITS, build_actions  # noqa: E402
from office3d.furniture import check_archetypes  # noqa: E402
from office3d.gltf import export_glb  # noqa: E402
from office3d.layout import load_layout  # noqa: E402
from office3d.manifest import OfficeManifest, load_manifest  # noqa: E402
from office3d.materials import Palette  # noqa: E402
from office3d.meshes import MeshBuilder  # noqa: E402
from office3d.occlusion import BakeTimes, OcclusionBake, bake_occlusion  # noqa: E402
from office3d.office import assemble_office  # noqa: E402

logger = logging.getLogger("terrarium.blender")

REPO_ROOT = SCRIPT_DIR.parents[2]
ASSETS_DIR = REPO_ROOT / "webview-ui/public/assets"
MANIFEST_PATH = ASSETS_DIR / "office-manifest.json"
DEFAULT_LAYOUT_PATTERN = re.compile(r"^default-layout-(\d+)\.json$")
SOURCES_DIR = SCRIPT_DIR / "sources"
MODELS_DIR = REPO_ROOT / "godot/models"
STAGES = ("character", "furniture", "room")

CHARACTER_BAKE = OcclusionBake(distance_units=0.25, strength=0.7)
OFFICE_BAKE = OcclusionBake(distance_units=0.5, casts_shadows=True)
GROUND_SIZE_UNITS = 6.0


def default_layout_path() -> Path:
    """The bundled default layout the server serves: the highest N."""
    numbered = [(int(match.group(1)), path) for path in ASSETS_DIR.iterdir() if (match := DEFAULT_LAYOUT_PATTERN.match(path.name))]
    if not numbered:
        raise FileNotFoundError(f"no default-layout-<N>.json in {ASSETS_DIR}")
    return max(numbered)[1]


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def triangle_count(objects: Sequence[bpy.types.Object]) -> int:
    total = 0
    for obj in objects:
        obj.data.calc_loop_triangles()
        total += len(obj.data.loop_triangles)
    return total


def stage_character(_manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    armature, body = build_character(palette)
    ground = _add_ground(palette)
    times = bake_occlusion([body], CHARACTER_BAKE)
    bpy.data.objects.remove(ground)
    actions = build_actions(armature)
    metrics = {
        "triangles": triangle_count([body]),
        "bones": len(armature.data.bones),
        "height_units": round(max((body.matrix_world @ vertex.co).z for vertex in body.data.vertices), 3),
        "actions": {name: [round(frame) for frame in action.frame_range] for name, action in actions.items()},
        "walk_units_per_cycle": round(2 * WALK_STRIDE_UNITS, 4),
        "walk_cycle_s": WALK_CYCLE_SECONDS,
        "occlusion_bake_s": round(times.occlusion_s, 2),
    }
    return _save_and_export("character", metrics)


def stage_furniture(manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    reset_scene()
    check_archetypes(manifest)
    catalog = assemble_catalog(manifest, Palette())
    times = bake_occlusion([catalog.ground, *catalog.items], OFFICE_BAKE)
    return {
        "items": len(catalog.items),
        "triangles": {obj.name: triangle_count([obj]) for obj in catalog.items},
        "reference_sizes_units": _reference_sizes({obj.name: obj for obj in catalog.items}),
        **_bake_metrics(times),
        **_export("furniture"),
    }


def stage_room(manifest: OfficeManifest, layout_path: Path) -> dict[str, object]:
    reset_scene()
    check_archetypes(manifest)
    layout = load_layout(layout_path, manifest.void_tile, manifest.wall_tile)
    office = assemble_office(manifest, layout, Palette())
    shell = [office.room.floor, office.room.walls, office.room.glass]
    times = bake_occlusion([*shell, *office.furniture], OFFICE_BAKE)
    return {
        "layout": str(layout_path.relative_to(REPO_ROOT)) if layout_path.is_relative_to(REPO_ROOT) else str(layout_path),
        "items": len(office.furniture),
        "seats": len(office.seats),
        "walk_start": office.walk_start,
        "triangles": {"shell": triangle_count(shell), "furniture": triangle_count(office.furniture)},
        **_bake_metrics(times),
        **_export("room"),
    }


def _reference_sizes(items: dict[str, bpy.types.Object]) -> dict[str, float]:
    """The sizes the scale is held to, measured on the built desk, chair and
    monitor: a desk 1.2 to 1.6 m wide and about 0.75 m high, a 0.45 m seat,
    a monitor's top about 1.4 m up when on a desk."""
    desk = _bounds(items["DESK"])
    monitor = _bounds(items["PC"])
    chair_seat = items["CUSHIONED_CHAIR"].children[0].matrix_world.translation.z
    return {
        "desk_width": round(desk[1][0] - desk[0][0], 3),
        "desk_height": round(desk[1][2], 3),
        "chair_seat": round(chair_seat, 3),
        "monitor_top_on_desk": round(monitor[1][2] - items["PC"].location.z + desk[1][2], 3),
    }


def _bounds(obj: bpy.types.Object) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
    points = [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
    return tuple(min(p[axis] for p in points) for axis in range(3)), tuple(max(p[axis] for p in points) for axis in range(3))


def _bake_metrics(times: BakeTimes) -> dict[str, float]:
    return {"occlusion_bake_s": round(times.occlusion_s, 2), "shadow_bake_s": round(times.shadow_s, 2)}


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
    return {**metrics, **_export(name)}


def _export(name: str) -> dict[str, object]:
    started = time.perf_counter()
    path = MODELS_DIR / f"{name}.glb"
    export_glb(path)
    return {"export_s": round(time.perf_counter() - started, 2), "bytes": path.stat().st_size}


STAGE_RUNNERS: dict[str, Callable[[OfficeManifest, Path], dict[str, object]]] = {
    "character": stage_character,
    "furniture": stage_furniture,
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
