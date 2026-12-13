"""Builds the 3D office's models and writes them as .glb into DIR.

Run by `npm run models:build` as
  blender --background --factory-startup --python office_models.py -- --manifest M --out DIR [--only ID,...] [--preview DIR]
Every furniture item of the office manifest gets a model sized to its
footprint and heightZ, its ambient occlusion baked into its vertex colours,
and the worker gets its rig and animations.
"""

import argparse
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))

from character import WORKER_FILE, build_worker  # noqa: E402  # imports resolve once the path is set
from furniture import BUILDERS  # noqa: E402
from modelling.baking import bake_occlusion, contact_shadow, floor_occluder, set_up_cycles, wall_occluder  # noqa: E402
from modelling.fitting import misfits  # noqa: E402
from modelling.gltf_export import export_glb  # noqa: E402
from modelling.items import WALL, ItemSpec, read_animation_loops, read_items  # noqa: E402
from modelling.model import Model  # noqa: E402
from modelling.preview import render_preview  # noqa: E402

FURNITURE_DIR = "furniture"
CHARACTERS_DIR = "characters"
WORKER_ID = "worker"


def main(argv: list[str]) -> None:
    options = _parse(argv)
    wanted = set(options.only.split(",")) if options.only else None
    items = [item for item in read_items(options.manifest) if wanted is None or item.id in wanted]
    unbuilt = sorted(item.id for item in items if item.id not in BUILDERS)
    if unbuilt:
        raise SystemExit(f"no model for {', '.join(unbuilt)}")
    problems = []
    for item in items:
        problems += _build_furniture(item, options.out / FURNITURE_DIR, options.preview)
    if wanted is None or WORKER_ID in wanted:
        _reset_scene()
        objects = build_worker(read_animation_loops(options.manifest))
        export_glb(objects, options.out / CHARACTERS_DIR / WORKER_FILE, with_animations=True)
        if options.preview:
            render_preview(options.preview / f"{WORKER_ID}.png")
    if problems:
        raise SystemExit("models that do not fit their item:\n" + "\n".join(problems))


def _build_furniture(item: ItemSpec, out: Path, preview: Path | None) -> list[str]:
    _reset_scene()
    model = Model(item.id)
    BUILDERS[item.id](model, item)
    obj = model.to_object()
    problems = misfits(obj, item)
    occluders = [floor_occluder()]
    if item.placement == WALL:
        occluders.append(wall_occluder(-item.depth / 2))
    bake_occlusion(obj)
    for occluder in occluders:
        bpy.data.objects.remove(occluder)
    shadow = contact_shadow(obj)
    export_glb([obj] if shadow is None else [obj, shadow], out / f"{item.id}.glb")
    if preview:
        render_preview(preview / f"{item.id}.png")
    print(f"[models] {item.id}: {len(obj.data.vertices)} vertices")
    return problems


def _reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    set_up_cycles()


def _parse(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="office_models.py")
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--only", help="comma-separated item ids, or worker")
    parser.add_argument("--preview", type=Path, help="also render each model from the office camera into this directory")
    return parser.parse_args(argv[argv.index("--") + 1 :] if "--" in argv else [])


if __name__ == "__main__":
    main(sys.argv)
