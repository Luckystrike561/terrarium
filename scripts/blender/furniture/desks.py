"""Desks and tables: a top at the item's height on legs or panels, the knee side at the front."""

from modelling.items import ItemSpec
from modelling.model import Model

TOP_THICKNESS = 0.06
# Gap kept around a desk inside its footprint, so desks placed side by side read as two.
INSET = 0.04


def desk(model: Model, spec: ItemSpec) -> None:
    half_width = spec.width / 2 - INSET
    half_depth = spec.depth / 2 - INSET
    top = spec.height
    under = top - TOP_THICKNESS
    model.box((-half_width, -half_depth, under), (half_width, half_depth, top), "wood")
    panel = 0.06
    for side in (-1, 1):
        outer = side * (half_width - 0.02)
        inner = side * (half_width - 0.02 - panel)
        model.box((min(outer, inner), -half_depth + 0.04, 0.0), (max(outer, inner), half_depth - 0.04, under), "charcoal")
    model.box((-half_width + 0.08, half_depth - 0.1, 0.22), (half_width - 0.08, half_depth - 0.06, under), "charcoal")
    pedestal_left = half_width - 0.02 - panel - 0.38
    model.box((pedestal_left, -half_depth + 0.06, 0.0), (half_width - 0.08, half_depth - 0.12, under - 0.02), "cream")
    for drawer in range(3):
        z = 0.12 + drawer * 0.15
        model.box((pedestal_left + 0.12, -half_depth + 0.05, z), (half_width - 0.2, -half_depth + 0.06, z + 0.025), "coral")


def small_table(model: Model, spec: ItemSpec) -> None:
    radius = min(spec.width, spec.depth) / 2 - INSET
    top = spec.height
    model.cylinder((0.0, 0.0), top - TOP_THICKNESS, top, radius, "cream", sides=16)
    model.cylinder((0.0, 0.0), 0.0, 0.04, 0.2, "teal_dark")
    model.cylinder((0.0, 0.0), 0.04, top - TOP_THICKNESS, 0.04, "teal")


def meeting_table(model: Model, spec: ItemSpec) -> None:
    half_width = spec.width / 2 - INSET
    half_depth = spec.depth / 2 - INSET
    top = spec.height
    under = top - TOP_THICKNESS
    model.box((-half_width, -half_depth, under), (half_width, half_depth, top), "wood")
    model.box((-half_width + 0.04, -half_depth + 0.04, under - 0.04), (half_width - 0.04, half_depth - 0.04, under), "wood_dark")
    model.box((-0.03, -half_depth, top), (0.03, half_depth, top + 0.004), "wood_dark")
    for side in (-1, 1):
        x = side * (half_width - 0.3)
        model.box((x - 0.08, -half_depth + 0.2, 0.0), (x + 0.08, half_depth - 0.2, under - 0.04), "teal_dark")
        model.box((x - 0.14, -half_depth + 0.12, 0.0), (x + 0.14, half_depth - 0.12, 0.04), "charcoal")


def coffee_table(model: Model, spec: ItemSpec) -> None:
    half_width = spec.width / 2 - INSET
    half_depth = spec.depth / 2 - INSET
    top = spec.height
    thickness = 0.05
    model.box((-half_width, -half_depth, top - thickness), (half_width, half_depth, top), "wood")
    model.box((-half_width + 0.1, -half_depth + 0.1, 0.1), (half_width - 0.1, half_depth - 0.1, 0.13), "wood_dark")
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = sx * (half_width - 0.1)
            y = sy * (half_depth - 0.1)
            model.box((x - 0.03, y - 0.03, 0.0), (x + 0.03, y + 0.03, top - thickness), "teal_dark")


def exec_desk(model: Model, spec: ItemSpec) -> None:
    half_width = spec.width / 2 - INSET
    half_depth = spec.depth / 2 - INSET
    top = spec.height
    under = top - 0.07
    model.box((-half_width, -half_depth, under), (half_width, half_depth, top), "wood_dark")
    model.box((-half_width + 0.03, -half_depth + 0.03, top), (half_width - 0.03, half_depth - 0.03, top + 0.004), "wood")
    model.box((-half_width + 0.1, half_depth - 0.12, 0.08), (half_width - 0.1, half_depth - 0.06, under), "wood")
    pedestal = 0.62
    for side in (-1, 1):
        outer = side * (half_width - 0.06)
        inner = side * (half_width - 0.06 - pedestal)
        low, high = min(outer, inner), max(outer, inner)
        model.box((low, -half_depth + 0.08, 0.0), (high, half_depth - 0.1, under), "wood")
        for drawer in range(2):
            z = 0.12 + drawer * 0.22
            model.box((low + 0.05, -half_depth + 0.06, z), (high - 0.05, -half_depth + 0.08, z + 0.2), "wood_dark")
            middle = (low + high) / 2
            model.box((middle - 0.07, -half_depth + 0.04, z + 0.09), (middle + 0.07, -half_depth + 0.06, z + 0.11), "mustard")


def kitchen_counter(model: Model, spec: ItemSpec) -> None:
    half_width = spec.width / 2 - INSET
    half_depth = spec.depth / 2 - INSET
    top = spec.height
    worktop = 0.05
    base = top - worktop
    model.box((-half_width, -half_depth, base), (half_width, half_depth, top), "sand")
    model.box((-half_width + 0.02, -half_depth + 0.06, 0.0), (half_width - 0.02, half_depth - 0.02, 0.08), "charcoal")
    model.box((-half_width + 0.02, -half_depth + 0.08, 0.08), (half_width - 0.02, half_depth - 0.02, base), "teal")
    doors = 2
    door_width = (2 * half_width - 0.06) / doors
    for door in range(doors):
        x0 = -half_width + 0.03 + door * door_width
        model.box((x0 + 0.015, -half_depth + 0.04, 0.1), (x0 + door_width - 0.015, -half_depth + 0.08, base - 0.03), "teal_light")
        handle_x = x0 + door_width - 0.12 if door == 0 else x0 + 0.12
        model.box((handle_x - 0.02, -half_depth + 0.01, base - 0.2), (handle_x + 0.02, -half_depth + 0.04, base - 0.08), "metal")


BUILDERS = {
    "SMALL_TABLE": small_table,
    "MEETING_TABLE": meeting_table,
    "COFFEE_TABLE": coffee_table,
    "EXEC_DESK": exec_desk,
    "KITCHEN_COUNTER": kitchen_counter,
    "DESK": desk,
}
