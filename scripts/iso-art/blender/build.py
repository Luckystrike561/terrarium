"""Builds the 3D office's models in direction B and exports them as glTF for
the Godot client.

    blender -b --factory-startup -P scripts/iso-art/blender/build.py -- [--stages furniture,character,cto_office,break_room,machine_room,landing,scale,catalogue]

`furniture` builds every item of the office manifest by its archetype and
the laptop a workstation with no PC calls for, bakes their occlusion one by
one, saves sources/furniture.blend and exports godot/models/furniture.glb.
`character` builds the 6.5-head figure, bakes it, keys `walk`, `idle` and
`raise_hand`, solves its seated pose against a desk keyboard, typing on it
(`type`) and reading with its hands on it (`read`), and its rest, hands on
its thighs (`sit`) or one raised (`sit_raise_hand`), names the agents'
outfits and the CTO's, saves sources/character.blend and exports
godot/models/character.glb. `cto_office`, `break_room`, `machine_room` and
`landing` each generate one module of the modular office
(`office3d/modules.py`) from the manifest: they build its shell with its
two doorways closed and open, refuse a shell whose parts overlap either
way, lay out where characters walk, seat a sitter on every seat and prove
its soles on its floor, its thighs on its seat's cushion and a
workstation's hands on its keys, on every frame of every seated clip the
seat plays, bake the shell with every item and laptop standing in it, and
export godot/models/<stage>.glb with the markers that place the furniture,
the seats, their laptops, the doorways and the walkways: the module's
layout is its source, so it has no .blend.
`scale` and `catalogue` do the same, with no one living in them, for the
scale check's and the catalogue's layouts into scale.glb and
catalogue.glb. Prints each stage's timings, counts, sizes and proofs as one
JSON line.
"""

import argparse
import json
import logging
import sys
import time
from collections.abc import Callable
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

# Blender runs this file as a script, so the package is importable only once its directory is on the path.
from office3d.clips import READ, SIT, SIT_RAISE_HAND, TYPE  # noqa: E402
from office3d.contact_proof import SeatContact, prove_contacts  # noqa: E402
from office3d.ergonomics import keyboard_target  # noqa: E402
from office3d.figure import CTO_OUTFIT, FAR, FIGURE_RIG, OFFICE_HEAD_RATIO, OFFICE_OUTFITS, build_body, build_figure, proportions  # noqa: E402
from office3d.figure_motion import WALK_CYCLE_SECONDS, bake_raised_hand, bake_walk_and_idle, walk_stride_m  # noqa: E402
from office3d.furniture import SURFACE_PLACEMENT, WALL_PLACEMENT, LibraryItem, bake_library, build_library  # noqa: E402
from office3d.gltf import export_glb  # noqa: E402
from office3d.layout import OfficeLayout  # noqa: E402
from office3d.manifest import OfficeManifest, load_manifest  # noqa: E402
from office3d.markers import add_plan_markers, add_seat_markers, placement_matrix  # noqa: E402
from office3d.materials import Palette  # noqa: E402
from office3d.meshes import MeshBuilder  # noqa: E402
from office3d.modules import break_room_layout, cto_office_layout, landing_layout, machine_room_layout  # noqa: E402
from office3d.occlusion import OcclusionBake, bake_occlusion  # noqa: E402
from office3d.overlaps import overlapping_parts  # noqa: E402
from office3d.placements import OfficePlan, plan_office  # noqa: E402
from office3d.seated_pose import CONTACT_TOLERANCE, VertexGroups, bake_reading_loop, bake_typing_loop, millimetres, solve_seated_pose, standing_sole_gap_mm  # noqa: E402
from office3d.seated_rest import RestLoop, bake_raising_loop, bake_sitting_loop, solve_resting_pose  # noqa: E402
from office3d.shell import CLOSED, OPEN, Shell, build_shell, doorway_frame  # noqa: E402
from office3d.showcase import catalogue_layout, scale_check_layout  # noqa: E402
from office3d.sitters import DESK_POSE, Sitter, plan_sitters  # noqa: E402
from office3d.walkways import Walkways, plan_walkways  # noqa: E402

logger = logging.getLogger("terrarium.blender")

REPO_ROOT = SCRIPT_DIR.parents[2]
ASSETS_DIR = REPO_ROOT / "webview-ui/public/assets"
MANIFEST_PATH = ASSETS_DIR / "office-manifest.json"
SOURCES_DIR = SCRIPT_DIR / "sources"
CHARACTER_SOURCE = SOURCES_DIR / "character.blend"
MODELS_DIR = REPO_ROOT / "godot/models"
STAGES = ("furniture", "character", "cto_office", "break_room", "machine_room", "landing", "scale", "catalogue")

FURNITURE_BAKE = OcclusionBake(distance_units=0.35, strength=0.65)
"""Direction B's contact occlusion: soft, short, no sun's shadow, so nothing goes crisp or black."""
ROOM_BAKE = FURNITURE_BAKE
CHARACTER_BAKE = OcclusionBake(distance_units=0.15, strength=0.4)
GROUND_SIZE_UNITS = 6.0


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def triangle_count(obj: bpy.types.Object) -> int:
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def stage_furniture(manifest: OfficeManifest) -> dict[str, object]:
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


def stage_character(_manifest: OfficeManifest) -> dict[str, object]:
    reset_scene()
    palette = Palette()
    body = proportions(OFFICE_HEAD_RATIO)
    armature, mesh = build_figure(body, OFFICE_OUTFITS[0], palette, "character")
    far = build_body(armature, body, OFFICE_OUTFITS[0], palette, "character", FAR)
    ground = _add_ground(palette)
    bake_seconds = sum(_bake_alone(baked, [mesh, far]) for baked in (mesh, far))
    bpy.data.objects.remove(ground)
    bake_walk_and_idle(armature, body)
    bake_raised_hand(armature)
    groups = VertexGroups([mesh])
    standing = standing_sole_gap_mm(armature, groups, FIGURE_RIG)
    target = keyboard_target()
    seated = solve_seated_pose(armature, groups, FIGURE_RIG, target)
    on_keys = {clip: bake(armature, groups, FIGURE_RIG, seated, target, clip) for clip, bake in ((TYPE, bake_typing_loop), (READ, bake_reading_loop))}
    rest = solve_resting_pose(armature, groups, FIGURE_RIG, seated)
    resting = {clip: bake(armature, groups, FIGURE_RIG, rest, clip) for clip, bake in ((SIT, bake_sitting_loop), (SIT_RAISE_HAND, bake_raising_loop))}
    _require_hands_on_thighs(resting)
    bpy.context.view_layer.update()
    height = max((mesh.matrix_world @ Vector(corner)).z for corner in mesh.bound_box)
    armature["label"] = f"B figure, {OFFICE_HEAD_RATIO:g} heads"
    armature["walk_units_per_cycle"] = round(walk_stride_m(body), 4)
    armature["walk_cycle_s"] = WALK_CYCLE_SECONDS
    armature["outfits"] = [[outfit.shirt, outfit.hair, outfit.skin] for outfit in OFFICE_OUTFITS]
    armature["cto_outfit"] = [CTO_OUTFIT.shirt, CTO_OUTFIT.hair, CTO_OUTFIT.skin]
    metrics = {
        "triangles": triangle_count(mesh),
        "far_triangles": triangle_count(far),
        "bones": len(armature.data.bones),
        "height_m": round(height, 3),
        "actions": {action.name: [round(frame) for frame in action.frame_range] for action in bpy.data.actions},
        "standing_sole_gap_mm": standing,
        "seated": {
            "lean_deg": seated.lean_deg,
            "elbow_deg": {side: round(value, 1) for side, value in seated.elbow_deg.items()},
            "knee_deg": {side: round(value, 1) for side, value in seated.knee_deg.items()},
            "sole_gap_mm": {side: millimetres(value) for side, value in seated.sole_gap_m.items()},
            "key_top_m": round(target.key_top_z, 4),
        },
        "on_keys": {clip: {"hand_gap_mm": {side: [min(values), max(values)] for side, values in loop.gap_mm.items()}, "on_keyboard_whole_loop": loop.always_on_keyboard} for clip, loop in on_keys.items()},
        "resting": {
            "lean_deg": rest.lean_deg,
            "elbow_deg": {side: round(value, 1) for side, value in rest.elbow_deg.items()},
            "thigh_gap_mm": {clip: {side: [min(values), max(values)] for side, values in loop.thigh_gap_mm.items()} for clip, loop in resting.items()},
        },
        "occlusion_bake_s": round(bake_seconds, 2),
    }
    return _save_and_export("character", metrics)


def _bake_alone(baked: bpy.types.Object, bodies: list[bpy.types.Object]) -> float:
    """Bakes `baked`'s occlusion with the other bodies, which stand in the same place, hidden from the bake."""
    others = [body for body in bodies if body is not baked]
    for body in others:
        body.hide_render = True
    seconds = bake_occlusion([baked], CHARACTER_BAKE)
    for body in others:
        body.hide_render = False
    return seconds


def _require_hands_on_thighs(loops: dict[str, RestLoop]) -> None:
    """Stops the build when a resting hand misses its thigh on any frame by more than the contact tolerance."""
    limit = millimetres(CONTACT_TOLERANCE)
    for clip, loop in loops.items():
        for side, gaps in loop.thigh_gap_mm.items():
            worst = max(gaps, key=abs)
            if abs(worst) > limit:
                raise RuntimeError(f"{clip}: the {side} hand misses its thigh by {worst} mm")


def stage_cto_office(manifest: OfficeManifest) -> dict[str, object]:
    return _furnished_room(manifest, cto_office_layout(manifest), "cto_office", lived_in=True)


def stage_break_room(manifest: OfficeManifest) -> dict[str, object]:
    return _furnished_room(manifest, break_room_layout(manifest), "break_room", lived_in=True)


def stage_machine_room(manifest: OfficeManifest) -> dict[str, object]:
    return _furnished_room(manifest, machine_room_layout(manifest), "machine_room", lived_in=True)


def stage_landing(manifest: OfficeManifest) -> dict[str, object]:
    return _furnished_room(manifest, landing_layout(manifest), "landing", lived_in=True)


def stage_scale(manifest: OfficeManifest) -> dict[str, object]:
    return _furnished_room(manifest, scale_check_layout(manifest), "scale", lived_in=False)


def stage_catalogue(manifest: OfficeManifest) -> dict[str, object]:
    layout = catalogue_layout(manifest)
    items = {manifest.variant_of_type(placed.type)[0].id for placed in layout.furniture}
    if items != set(manifest.furniture):
        raise RuntimeError(f"the catalogue leaves out {sorted(set(manifest.furniture) - items)}")
    return {"items": len(items), **_furnished_room(manifest, layout, "catalogue", lived_in=False)}


def _furnished_room(manifest: OfficeManifest, layout: OfficeLayout, name: str, lived_in: bool) -> dict[str, object]:
    """Generates the shell of `layout`, checks it, bakes it with the layout's
    furniture (and, `lived_in`, its workstations' laptops) standing in it,
    and exports it with its markers as godot/models/<name>.glb. A room
    `lived_in` is a module of the office: it also has its walkways laid out
    and its two doorways cut, built closed and open, the shell checked and
    baked once with every doorway closed and once with every one open, and
    every sitter's contacts proved, and carries the markers of its seats,
    doorways and walkways."""
    reset_scene()
    palette = Palette()
    plan = plan_office(manifest, layout)
    sitters = plan_sitters(plan)
    walkways = plan_walkways(layout, plan) if lived_in else None
    shell = build_shell(layout, _occluder_rects(plan), palette, doorways=walkways.doorways if walkways is not None else ())
    overlaps = [pair for way in (CLOSED, OPEN) for pair in overlapping_parts([*shell.solids, *shell.standing(way)])]
    if overlaps:
        raise RuntimeError(f"{len(overlaps)} overlapping parts in the shell, first {overlaps[0]}")
    library = build_library(manifest, palette)
    placed = _stand_furniture(plan, library)
    props = _stand_props(sitters, library) if lived_in else {}
    contacts = prove_contacts(sitters, _chairs(sitters, placed), _keyboards(sitters, placed, props), CHARACTER_SOURCE) if lived_in else []
    for entry in library:
        for obj in [*entry.meshes, entry.root]:
            bpy.data.objects.remove(obj)
    bake_seconds = _bake_shell(shell)
    for obj in [copy for copies in [*placed.values(), *props.values()] for copy in copies]:
        bpy.data.objects.remove(obj)
    markers = add_plan_markers(plan)
    if walkways is not None:
        faces = {doorway.side: doorway_frame(layout, doorway).origin for doorway in walkways.doorways}
        names = {parts.doorway.side: (parts.closed.name, parts.opened.name) for parts in shell.doorways}
        markers += add_seat_markers(layout, sitters, walkways, faces, names)
    started = time.perf_counter()
    path = MODELS_DIR / f"{name}.glb"
    export_glb(path)
    triangles = {part.name: triangle_count(part) for part in [*shell.parts, *shell.standing(CLOSED), *shell.standing(OPEN)]}
    return {
        "placements": len(plan.items),
        "seats": len(plan.seats),
        "markers": len(markers),
        "overlapping_parts": len(overlaps),
        "triangles": sum(triangles.values()),
        "triangles_by_part": triangles,
        **({"walkways": _walkways_summary(sitters, walkways)} if walkways is not None else {}),
        **({"contacts": _contact_summary(contacts)} if contacts else {}),
        "occlusion_bake_s": round(bake_seconds, 2),
        "export_s": round(time.perf_counter() - started, 2),
        "bytes": path.stat().st_size,
    }


def _bake_shell(shell: Shell) -> float:
    """Bakes the shell's occlusion with every doorway closed, then the open
    doorways' parts with every one open, the glass out of both, and returns
    the seconds taken: a doorway's two ways fill the same space, so only one
    of them stands while a bake sees it."""
    for part in [*shell.glass, *shell.standing(OPEN)]:
        part.hide_render = True
    seconds = bake_occlusion([*shell.baked, *shell.standing(CLOSED)], ROOM_BAKE)
    opened = shell.standing(OPEN)
    if opened:
        for part in shell.standing(CLOSED):
            part.hide_render = True
        for part in opened:
            part.hide_render = False
        seconds += bake_occlusion(opened, ROOM_BAKE)
        for part in shell.standing(CLOSED):
            part.hide_render = False
    for part in shell.glass:
        part.hide_render = False
    return seconds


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


def _chairs(sitters: list[Sitter], placed: dict[str, list[bpy.types.Object]]) -> dict[str, list[bpy.types.Object]]:
    """The meshes of the chair each sitter sits on, its seat id's uid before any `:`."""
    return {sitter.seat.id: placed[sitter.seat.id.split(":")[0]] for sitter in sitters}


def _keyboards(sitters: list[Sitter], placed: dict[str, list[bpy.types.Object]], props: dict[str, list[bpy.types.Object]]) -> dict[str, list[bpy.types.Object]]:
    """The meshes each workstation's keyboard is part of: its PC's, or its laptop's."""
    return {sitter.seat.id: placed[sitter.keyboard_uid] if sitter.keyboard_uid is not None else props[sitter.seat.id] for sitter in sitters if sitter.is_workstation}


def _walkways_summary(sitters: list[Sitter], walkways: Walkways) -> dict[str, object]:
    agent_seats = [sitter for sitter in sitters if sitter.seat.id not in walkways.reserved_seats]
    return {
        "doorways": {doorway.side: {"wall": list(doorway.wall), "front": list(doorway.front)} for doorway in walkways.doorways},
        "doorway_meets": [list(tile) for tile in walkways.meets],
        "walkable_tiles": len(walkways.walkable),
        "standing_spots": len(walkways.standing),
        "reserved_seats": sorted(walkways.reserved_seats),
        "cto_seat": walkways.cto_seat,
        "cto_office_tiles": len(walkways.cto_office),
        "break_room_tiles": len(walkways.break_room),
        "agent_seats": {pose: sum(1 for sitter in agent_seats if sitter.pose == pose) for pose in sorted({sitter.pose for sitter in sitters})},
        "agent_seats_unreached": sorted(sitter.seat.id for sitter in agent_seats if sitter.seat.id not in walkways.approaches),
        "workstations_by_keyboard": {"pc": sum(1 for sitter in agent_seats if sitter.keyboard_uid), "laptop": sum(1 for sitter in agent_seats if sitter.pose == DESK_POSE and not sitter.keyboard_uid)},
    }


def _contact_summary(contacts: list[SeatContact]) -> dict[str, object]:
    on_keys = [contact for contact in contacts if contact.hand_gap_mm is not None]
    return {
        "seat_clips": len(contacts),
        "by_pose_and_clip": {f"{pose}/{clip}": sum(1 for contact in contacts if (contact.pose, contact.clip) == (pose, clip)) for pose, clip in sorted({(contact.pose, contact.clip) for contact in contacts})},
        "frames_each": sorted({contact.frames for contact in contacts}),
        "hand_gap_mm": [min(contact.hand_gap_mm[0] for contact in on_keys), max(contact.hand_gap_mm[1] for contact in on_keys)] if on_keys else None,
        "sole_gap_mm": [min(contact.sole_gap_mm[0] for contact in contacts), max(contact.sole_gap_mm[1] for contact in contacts)],
        "seat_gap_mm": [min(contact.seat_gap_mm[0] for contact in contacts), max(contact.seat_gap_mm[1] for contact in contacts)],
        "all_on_keyboard": all(contact.on_keyboard for contact in on_keys),
        "per_seat": {seat: {contact.clip: [*(contact.hand_gap_mm or ()), *contact.sole_gap_mm, *contact.seat_gap_mm] for contact in contacts if contact.seat == seat} for seat in dict.fromkeys(contact.seat for contact in contacts)},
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


STAGE_RUNNERS: dict[str, Callable[[OfficeManifest], dict[str, object]]] = {
    "furniture": stage_furniture,
    "character": stage_character,
    "cto_office": stage_cto_office,
    "break_room": stage_break_room,
    "machine_room": stage_machine_room,
    "landing": stage_landing,
    "scale": stage_scale,
    "catalogue": stage_catalogue,
}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="build.py")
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
