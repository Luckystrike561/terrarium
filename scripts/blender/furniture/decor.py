"""Decor and small floor furniture: potted plants, planters, a vase, a bin, a fridge, a water cooler and a floor lamp."""

import math

from modelling.items import ItemSpec
from modelling.model import Model

# Reach of foliage from the footprint centre, leaving a gap to the neighbouring tile.
FOLIAGE_REACH = 0.45
SOIL_INSET = 0.035
POT_LIP = 0.06
BLADE_HALF_THICKNESS = 0.018


def _pot(model: Model, top: float, bottom_radius: float, top_radius: float, color: str, sides: int = 12) -> None:
    """A tapered flower pot with a lip, its soil filling the opening."""
    model.frustum((0, 0), 0.0, top - POT_LIP, bottom_radius, top_radius - 0.015, color, sides)
    model.frustum((0, 0), top - POT_LIP, top, top_radius, top_radius, color, sides)
    model.disc((0, 0), top + 0.004, top_radius - SOIL_INSET, "soil", sides)


def _ball(model: Model, x: float, y: float, top: float, radius: float, color: str, squash: float = 1.0) -> None:
    """A foliage ball whose highest point is `top`."""
    model.sphere((x, y, top - radius * squash), radius, color, squash=squash)


def _blade(
    model: Model,
    base: tuple[float, float],
    z0: float,
    tip: tuple[float, float, float],
    half_width: float,
    turn: float,
    color: str,
) -> None:
    """A flat pointed leaf rising from `base` at z0 to `tip`, its broad side turned by `turn` radians."""
    cos, sin = math.cos(turn), math.sin(turn)
    corners = [
        (base[0] + cos * dx - sin * dy, base[1] + sin * dx + cos * dy, z0)
        for dx, dy in (
            (half_width, -BLADE_HALF_THICKNESS),
            (half_width, BLADE_HALF_THICKNESS),
            (-half_width, BLADE_HALF_THICKNESS),
            (-half_width, -BLADE_HALF_THICKNESS),
        )
    ]
    for k in range(4):
        model.triangle((corners[k], corners[(k + 1) % 4], tip), color)


def plant(model: Model, spec: ItemSpec) -> None:
    _pot(model, 0.4, 0.2, 0.27, "cream")
    model.cylinder((0, 0), 0.4, 0.58, 0.04, "wood_dark", 6)
    _ball(model, 0.0, 0.0, 1.14, 0.38, "leaf")
    _ball(model, 0.02, 0.0, spec.height, 0.2, "leaf")
    for x, y, color in ((-0.19, -0.12, "leaf_dark"), (0.19, -0.12, "leaf"), (-0.19, 0.13, "leaf"), (0.19, 0.13, "leaf_dark")):
        _ball(model, x, y, 0.93, 0.26, color)


def plant_2(model: Model, spec: ItemSpec) -> None:
    _pot(model, 0.34, 0.19, 0.26, "teal")
    blades = [
        (0.0, 0.0, 0.0, 0.0, spec.height, 0.0, 0.07, "leaf_dark"),
        (-0.1, 0.04, -0.07, 0.03, 1.32, 0.5, 0.065, "leaf"),
        (0.1, -0.02, 0.08, -0.02, 1.4, -0.4, 0.065, "leaf"),
        (-0.04, -0.1, -0.05, -0.1, 1.18, 1.2, 0.06, "leaf_dark"),
        (0.06, 0.1, 0.08, 0.09, 1.12, 2.0, 0.06, "leaf"),
        (-0.15, -0.06, -0.2, -0.08, 0.92, 0.3, 0.055, "leaf_dark"),
        (0.16, 0.06, 0.2, 0.08, 0.96, -0.2, 0.055, "leaf_dark"),
    ]
    for x, y, tip_dx, tip_dy, tip_z, turn, half_width, color in blades:
        _blade(model, (x, y), 0.34, (x + tip_dx, y + tip_dy, tip_z), half_width, turn, color)


def large_plant(model: Model, spec: ItemSpec) -> None:
    _pot(model, 0.46, 0.26, 0.37, "terracotta", 14)
    model.cylinder((0, 0), 0.46, 1.65, 0.05, "wood_dark", 8)
    model.cylinder((-0.1, 0.02), 1.2, 1.55, 0.03, "wood_dark", 6)
    model.cylinder((0.11, -0.02), 1.15, 1.5, 0.03, "wood_dark", 6)
    _ball(model, 0.0, 0.0, spec.height, 0.3, "leaf", 0.9)
    _ball(model, 0.0, 0.0, 1.95, 0.36, "leaf_dark", 0.9)
    for x, y, color in ((-0.15, -0.1, "leaf"), (0.15, -0.1, "leaf_dark"), (-0.15, 0.12, "leaf_dark"), (0.15, 0.12, "leaf")):
        _ball(model, x, y, 1.84, 0.3, color, 0.9)
    _ball(model, 0.0, -0.12, 1.62, 0.25, "leaf", 0.9)
    _ball(model, 0.0, 0.14, 1.6, 0.25, "leaf_dark", 0.9)


def cactus(model: Model, spec: ItemSpec) -> None:
    model.box((-0.3, -0.3, 0.0), (0.3, 0.3, 0.28), "cream")
    model.box((-0.3, -0.3, 0.28), (0.3, -0.26, 0.31), "cream")
    model.box((-0.3, 0.26, 0.28), (0.3, 0.3, 0.31), "cream")
    model.box((-0.3, -0.26, 0.28), (-0.26, 0.26, 0.31), "cream")
    model.box((0.26, -0.26, 0.28), (0.3, 0.26, 0.31), "cream")
    model.box((-0.26, -0.26, 0.28), (0.26, 0.26, 0.295), "soil")
    model.cylinder((0, 0), 0.28, 0.82, 0.14, "leaf", 8)
    model.sphere((0, 0, 0.82), 0.14, "leaf", squash=0.9)
    model.box((-0.3, -0.05, 0.5), (-0.1, 0.05, 0.6), "leaf")
    model.box((-0.3, -0.05, 0.6), (-0.2, 0.05, 0.78), "leaf")
    model.box((0.1, -0.05, 0.42), (0.3, 0.05, 0.52), "leaf_dark")
    model.box((0.2, -0.05, 0.52), (0.3, 0.05, 0.68), "leaf_dark")
    _ball(model, 0.0, 0.0, spec.height, 0.07, "pink")


def pot(model: Model, spec: ItemSpec) -> None:
    top = spec.height
    sides = 16
    model.frustum((0, 0), 0.0, 0.26, 0.2, 0.34, "teal", sides)
    model.frustum((0, 0), 0.26, 0.46, 0.34, 0.22, "teal", sides)
    model.frustum((0, 0), 0.36, 0.4, 0.285, 0.26, "coral", sides)
    model.frustum((0, 0), 0.46, top - 0.05, 0.22, 0.17, "teal_dark", sides)
    model.frustum((0, 0), top - 0.05, top, 0.25, 0.25, "teal", sides)
    model.disc((0, 0), top + 0.004, 0.19, "charcoal", sides)
    model.disc((0, 0), top - 0.02, 0.0, "charcoal", sides)


def bin_(model: Model, spec: ItemSpec) -> None:
    top = spec.height
    sides = 14
    model.frustum((0, 0), 0.0, top - 0.1, 0.24, 0.3, "charcoal", sides)
    model.frustum((0, 0), 0.5, 0.55, 0.275, 0.28, "teal", sides)
    model.frustum((0, 0), top - 0.1, top - 0.004, 0.32, 0.32, "metal", sides)
    model.disc((0, 0), top, 0.26, "black", sides)


def fridge(model: Model, spec: ItemSpec) -> None:
    top = spec.height
    model.box((-0.4, -0.38, 0.0), (0.4, 0.4, 0.05), "charcoal")
    model.box((-0.42, -0.4, 0.05), (0.42, 0.44, top), "white")
    model.box((-0.42, -0.44, 0.05), (0.42, -0.4, 1.17), "light_grey")
    model.box((-0.42, -0.44, 1.21), (0.42, -0.4, top), "light_grey")
    model.box((-0.42, -0.42, 1.17), (0.42, -0.4, 1.21), "charcoal")
    for z0, z1 in ((0.95, 1.12), (1.26, 1.43)):
        model.box((0.29, -0.49, z0), (0.34, -0.44, z1), "metal_dark")
        model.box((0.29, -0.49, z0), (0.34, -0.46, z0 + 0.02), "metal_dark")
    model.box((-0.3, -0.45, 1.5), (-0.14, -0.44, 1.64), "coral")
    model.box((-0.1, -0.45, 1.38), (0.02, -0.44, 1.46), "teal")


def water_cooler(model: Model, spec: ItemSpec) -> None:
    top = spec.height
    model.box((-0.3, -0.3, 0.0), (0.3, 0.3, 0.06), "charcoal")
    model.box((-0.27, -0.27, 0.06), (0.27, 0.27, 1.02), "white")
    model.box((-0.27, -0.3, 0.46), (0.27, -0.27, 0.98), "light_grey")
    model.box((-0.2, -0.33, 0.6), (0.2, -0.3, 0.74), "charcoal")
    model.box((-0.14, -0.36, 0.64), (-0.06, -0.3, 0.7), "blue")
    model.box((0.06, -0.36, 0.64), (0.14, -0.3, 0.7), "coral")
    model.box((-0.2, -0.34, 0.5), (0.2, -0.26, 0.54), "metal_dark")
    model.box((-0.29, -0.29, 1.02), (0.29, 0.29, 1.08), "teal")
    model.cylinder((0, 0.02), 1.08, 1.44, 0.2, "blue", 12)
    model.frustum((0, 0.02), 1.44, 1.56, 0.2, 0.09, "blue", 12)
    model.cylinder((0, 0.02), 1.56, top - 0.04, 0.09, "blue", 12)
    model.cylinder((0, 0.02), top - 0.04, top, 0.1, "white", 12)


def floor_lamp(model: Model, spec: ItemSpec) -> None:
    top = spec.height
    model.frustum((0, 0), 0.0, 0.05, 0.24, 0.2, "charcoal", 14)
    model.cylinder((0, 0), 0.05, 1.52, 0.03, "metal_dark", 8)
    model.cylinder((0, 0), 0.5, 0.56, 0.045, "metal", 8)
    model.frustum((0, 0), 1.46, top, 0.3, 0.17, "cream", 14)
    model.frustum((0, 0), 1.46, 1.5, 0.3, 0.295, "mustard", 14)


def planter_box(model: Model, spec: ItemSpec) -> None:
    half_width = spec.width / 2 - 0.05
    half_depth = spec.depth / 2 - 0.05
    wall = 0.06
    rim = 0.5
    model.box((-half_width, -half_depth, 0.0), (half_width, -half_depth + wall, rim), "teal_dark")
    model.box((-half_width, half_depth - wall, 0.0), (half_width, half_depth, rim), "teal_dark")
    model.box((-half_width, -half_depth + wall, 0.0), (-half_width + wall, half_depth - wall, rim), "teal_dark")
    model.box((half_width - wall, -half_depth + wall, 0.0), (half_width, half_depth - wall, rim), "teal_dark")
    model.box((-half_width, -half_depth - 0.0, rim), (half_width, -half_depth + 0.02, rim + 0.02), "teal")
    model.box(
        (-half_width + wall, -half_depth + wall, 0.0),
        (half_width - wall, half_depth - wall, rim - 0.05),
        "soil",
    )
    for x, y, top, radius, color in (
        (-0.62, -0.12, 0.8, 0.2, "leaf_dark"),
        (-0.2, -0.14, 0.76, 0.2, "leaf"),
        (0.22, -0.12, 0.8, 0.2, "leaf_dark"),
        (0.64, -0.14, 0.76, 0.2, "leaf"),
    ):
        _ball(model, x, y, top, radius, color)
    blades = [
        (-0.7, 0.14, -0.1, 0.0, 1.25, 0.3, 0.09, "leaf"),
        (-0.4, 0.16, 0.05, 0.02, 1.0, -0.3, 0.085, "leaf_dark"),
        (-0.05, 0.18, -0.05, 0.0, 1.18, 0.1, 0.09, "leaf_dark"),
        (0.28, 0.14, 0.05, 0.0, 1.02, -0.2, 0.085, "leaf"),
        (0.56, 0.16, 0.0, 0.0, spec.height, -0.2, 0.095, "leaf"),
        (0.76, 0.12, 0.08, 0.0, 1.1, 0.5, 0.085, "leaf_dark"),
    ]
    for x, y, tip_dx, tip_dy, tip_z, turn, half_width, color in blades:
        _blade(model, (x, y), rim - 0.1, (x + tip_dx, y + tip_dy, tip_z), half_width, turn, color)


BUILDERS = {
    "PLANT": plant,
    "PLANT_2": plant_2,
    "LARGE_PLANT": large_plant,
    "CACTUS": cactus,
    "POT": pot,
    "BIN": bin_,
    "FRIDGE": fridge,
    "WATER_COOLER": water_cooler,
    "FLOOR_LAMP": floor_lamp,
    "RUG_PLANT": planter_box,
}
