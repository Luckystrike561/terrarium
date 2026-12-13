"""Whether a built model takes up exactly the room its manifest item has."""

import bpy

from modelling.items import WALL, ItemSpec
from modelling.units import units_from_iso_px

# Within a hundredth of an iso px.
EPSILON = 1e-3
# Half an iso px either way.
HEIGHT_TOLERANCE = units_from_iso_px(0.5)
# How far a wall item may reach into the room off its wall face: short of the
# line the characters walk along the next tile.
MAX_WALL_REACH = 0.4


def misfits(model: bpy.types.Object, spec: ItemSpec) -> list[str]:
    """Each way `model` strays outside its item's footprint or misses its height, empty when it fits."""
    xs = [v.co.x for v in model.data.vertices]
    ys = [v.co.y for v in model.data.vertices]
    zs = [v.co.z for v in model.data.vertices]
    if not xs:
        return [f"{spec.id} has no geometry"]
    half_width = spec.width / 2
    half_depth = spec.depth / 2
    if spec.placement == WALL:
        y_range = (-half_depth - MAX_WALL_REACH, -half_depth)
    else:
        y_range = (-half_depth, half_depth)
    problems = []
    if min(xs) < -half_width - EPSILON or max(xs) > half_width + EPSILON:
        problems.append(f"x {min(xs):.3f}..{max(xs):.3f} leaves the footprint ±{half_width}")
    if min(ys) < y_range[0] - EPSILON or max(ys) > y_range[1] + EPSILON:
        problems.append(f"y {min(ys):.3f}..{max(ys):.3f} leaves {y_range[0]:.3f}..{y_range[1]:.3f}")
    if min(zs) < -EPSILON:
        problems.append(f"z reaches {min(zs):.3f}, below its base")
    if abs(max(zs) - spec.height) > HEIGHT_TOLERANCE:
        problems.append(f"top at {max(zs):.3f}, the manifest's heightZ is {spec.height:.3f}")
    return [f"{spec.id}: {problem}" for problem in problems]
