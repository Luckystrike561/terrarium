"""Builds the 3D office's models and exports them as glTF for the Godot client.

    blender -b --factory-startup -P scripts/iso-art/blender/build.py -- [--stages furniture,character,room,scale,catalogue] [--layout PATH]

`furniture` builds every item of the office manifest by its archetype, bakes
their occlusion, saves sources/furniture.blend and exports
godot/models/furniture.glb. `character` builds the rigged worker and its
contact shadow, saves sources/character.blend and exports
godot/models/character.glb. `room` generates the shell from the manifest and
a layout (the bundled default layout unless --layout names another), bakes
its floor's lightmap and its walls with every item of the layout standing
in it, refuses a shell whose parts overlap, and exports godot/models/room.glb
with the markers that place the layout's furniture, seats and walker: the
layout is its source, so it has no .blend. `scale` and `catalogue` do the
same for the scale check's and the catalogue's layouts, built from the
manifest, into scale.glb and catalogue.glb. Prints each stage's timings,
counts and sizes as one JSON line.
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
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

# Blender runs this file as a script, so the package is importable only once its directory is on the path.
from office3d.character import build_character  # noqa: E402
from office3d.character_motion import WALK_CYCLE_SECONDS, WALK_STRIDE_UNITS, build_actions  # noqa: E402
from office3d.contact_shadow import build_contact_shadow  # noqa: E402
from office3d.furniture import LibraryItem, bake_library, build_library  # noqa: E402
from office3d.gltf import JPEG_IMAGES, export_glb  # noqa: E402
from office3d.layout import OfficeLayout, load_layout  # noqa: E402
from office3d.lighting import LightBake, add_sun, hidden_from_bakes  # noqa: E402
from office3d.manifest import OfficeManifest, load_manifest  # noqa: E402
from office3d.markers import add_plan_markers, placement_matrix  # noqa: E402
from office3d.materials import Palette  # noqa: E402
from office3d.meshes import MeshBuilder  # noqa: E402
from office3d.occlusion import OcclusionBake, bake_occlusion  # noqa: E402
from office3d.overlaps import overlapping_parts  # noqa: E402
from office3d.placements import OfficePlan, plan_office  # noqa: E402
from office3d.room import bake_lightmaps, build_room  # noqa: E402
from office3d.showcase import catalogue_layout, scale_check_layout  # noqa: E402

logger = logging.getLogger("terrarium.blender")

REPO_ROOT = SCRIPT_DIR.parents[2]
ASSETS_DIR = REPO_ROOT / "webview-ui/public/assets"
MANIFEST_PATH = ASSETS_DIR / "office-manifest.json"
DEFAULT_LAYOUT_PATTERN = re.compile(r"^default-layout-(\d+)\.json$")
SOURCES_DIR = SCRIPT_DIR / "sources"
MODELS_DIR = REPO_ROOT / "godot/models"
STAGES = ("furniture", "character", "room", "scale", "catalogue")

FURNITURE_BAKE = OcclusionBake(distance_units=0.35, strength=0.85)
CHARACTER_BAKE = OcclusionBake(distance_units=0.25, strength=0.7)
ROOM_OCCLUSION_DISTANCE = 0.6
ROOM_OCCLUSION_STRENGTH = 0.85
SHADOW_STRENGTH = 0.45
"""How much the sun's baked shadow darkens what it falls on."""
LIGHTMAP_BAKE = LightBake(ROOM_OCCLUSION_DISTANCE, ROOM_OCCLUSION_STRENGTH, SHADOW_STRENGTH)
"""The floor, the walls and a standing character's patch of ground: one recipe, so their light matches."""
TRIM_BAKE = OcclusionBake(distance_units=ROOM_OCCLUSION_DISTANCE, strength=ROOM_OCCLUSION_STRENGTH, shadow_strength=SHADOW_STRENGTH)
"""The slab, trims, skirting and glass frames, in vertex colours by the same recipe."""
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


def stage_furniture(manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    library = build_library(manifest, palette)
    bake_seconds = bake_library(library, FURNITURE_BAKE, palette)
    triangles = {entry.spec.item.id: sum(triangle_count(mesh) for mesh in entry.meshes) for entry in library}
    metrics = {
        "items": len(library),
        "triangles": sum(triangles.values()),
        "triangles_by_item": triangles,
        "occlusion_bake_s": round(bake_seconds, 2),
    }
    return _save_and_export("furniture", metrics)


def stage_character(_manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    armature, body = build_character(palette)
    ground = _add_ground(palette)
    bake_seconds = bake_occlusion([body], CHARACTER_BAKE)
    bpy.data.objects.remove(ground)
    bpy.context.view_layer.update()
    figure_height = max((body.matrix_world @ Vector(corner)).z for corner in body.bound_box)
    sun = add_sun()
    patch, patch_seconds = build_contact_shadow(figure_height, LIGHTMAP_BAKE, palette)
    bpy.data.objects.remove(sun)
    actions = build_actions(armature)
    metrics = {
        "triangles": triangle_count(body) + triangle_count(patch),
        "bones": len(armature.data.bones),
        "height_m": round(figure_height, 3),
        "actions": {name: [round(frame) for frame in action.frame_range] for name, action in actions.items()},
        "walk_units_per_cycle": round(2 * WALK_STRIDE_UNITS, 4),
        "walk_cycle_s": WALK_CYCLE_SECONDS,
        "occlusion_bake_s": round(bake_seconds, 2),
        "contact_shadow_bake_s": round(patch_seconds, 2),
    }
    return _save_and_export("character", metrics)


def stage_room(manifest: OfficeManifest, layout_path: Path) -> dict[str, object]:
    layout = load_layout(layout_path, manifest.void_tile, manifest.wall_tile)
    source = str(layout_path.relative_to(REPO_ROOT)) if layout_path.is_relative_to(REPO_ROOT) else str(layout_path)
    metrics = _furnished_room(manifest, layout, "room")
    if metrics["walk_start"] is None:
        raise RuntimeError(f"{source} has no octagon of free floor for the walking worker")
    return {"layout": source, **metrics}


def stage_scale(manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    return _furnished_room(manifest, scale_check_layout(manifest), "scale")


def stage_catalogue(manifest: OfficeManifest, _layout: Path) -> dict[str, object]:
    layout = catalogue_layout(manifest)
    items = {manifest.variant_of_type(placed.type)[0].id for placed in layout.furniture}
    if items != set(manifest.furniture):
        raise RuntimeError(f"the catalogue leaves out {sorted(set(manifest.furniture) - items)}")
    return {"items": len(items), **_furnished_room(manifest, layout, "catalogue")}


def _furnished_room(manifest: OfficeManifest, layout: OfficeLayout, name: str) -> dict[str, object]:
    """Generates the shell of `layout`, bakes it with the layout's furniture
    standing in it, and exports it with its markers as godot/models/<name>.glb."""
    reset_scene()
    palette = Palette()
    plan = plan_office(manifest, layout)
    room = build_room(manifest, layout, palette)
    overlaps = overlapping_parts([room.edge, room.skirting, room.glass_frames, room.glass_panes])
    if overlaps:
        raise RuntimeError(f"{len(overlaps)} overlapping parts in the shell, first {overlaps[0]}")
    library = build_library(manifest, palette)
    occluders = _stand_furniture(plan, library)
    for entry in library:
        for obj in [*entry.meshes, entry.root]:
            bpy.data.objects.remove(obj)
    sun = add_sun()
    hidden_from_bakes([room.glass_panes])
    lightmap_seconds = bake_lightmaps(room, layout, LIGHTMAP_BAKE)
    vertex_seconds = bake_occlusion(room.baked_by_vertex, TRIM_BAKE)
    room.glass_panes.hide_render = False
    for obj in [*occluders, sun]:
        bpy.data.objects.remove(obj)
    markers = add_plan_markers(plan)
    started = time.perf_counter()
    path = MODELS_DIR / f"{name}.glb"
    export_glb(path, JPEG_IMAGES)
    shell = [part for part in room.parts if part.data.polygons]
    return {
        "placements": len(plan.items),
        "seats": len(plan.seats),
        "walk_start": [plan.walk_start.col, plan.walk_start.row, plan.walk_start.leg_tiles] if plan.walk_start is not None else None,
        "markers": len(markers),
        "overlapping_parts": len(overlaps),
        "triangles": sum(triangle_count(obj) for obj in shell),
        "lightmap_bake_s": round(lightmap_seconds, 2),
        "vertex_bake_s": round(vertex_seconds, 2),
        "export_s": round(time.perf_counter() - started, 2),
        "bytes": path.stat().st_size,
    }


def _stand_furniture(plan: OfficePlan, library: list[LibraryItem]) -> list[bpy.types.Object]:
    """A copy of every placed item's meshes, sharing the library's mesh data,
    where the layout puts it, in the state it is placed in: the room's bakes
    see the furnished office."""
    by_item = {entry.spec.item.id: entry for entry in library}
    copies = []
    for placed in plan.items:
        matrix = placement_matrix(placed)
        for mesh in by_item[placed.item.id].meshes_for(placed.variant.state):
            copy = bpy.data.objects.new(f"occluder-{placed.uid}-{mesh.name}", mesh.data)
            copy.matrix_world = matrix
            bpy.context.scene.collection.objects.link(copy)
            copies.append(copy)
    return copies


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
