"""Things that stand on a desk or counter top: the computer, the mug and the espresso machine."""

from modelling.items import ItemSpec
from modelling.model import Model
from modelling.palette import SCREEN

INSET = 0.04


def pc(model: Model, spec: ItemSpec) -> None:
    top = spec.height
    half_width = 0.3
    bottom = 0.2
    model.box((-0.12, 0.08, 0.0), (0.12, 0.2, 0.03), "charcoal")
    model.box((-0.04, 0.12, 0.03), (0.04, 0.18, bottom), "metal_dark")
    model.box((-half_width, 0.14, bottom - 0.02), (half_width, 0.26, top), "metal_dark")
    model.box((-half_width + 0.03, 0.12, bottom + 0.03), (half_width - 0.03, 0.14, top - 0.03), SCREEN)
    model.box((-0.28, -0.3, 0.0), (0.28, -0.12, 0.025), "light_grey")
    model.box((-0.26, -0.28, 0.025), (0.26, -0.14, 0.032), "metal_dark")


def coffee(model: Model, spec: ItemSpec) -> None:
    model.frustum((0.0, 0.0), 0.0, 0.2, 0.1, 0.12, "coral")
    model.disc((0.0, 0.0), 0.2, 0.1, "soil")
    model.box((0.1, -0.025, 0.06), (0.17, 0.025, 0.16), "coral_dark")
    for puff, (x, y, z, radius) in enumerate([(0.0, 0.0, 0.3, 0.05), (0.02, 0.0, 0.4, 0.06), (-0.02, 0.0, 0.52, 0.07)]):
        model.sphere((x, y, z), radius, "white" if puff else "light_grey", squash=0.8)
    model.sphere((0.0, 0.0, spec.height - 0.04), 0.04, "white", squash=0.8)


def coffee_machine(model: Model, spec: ItemSpec) -> None:
    top = spec.height
    half_width = 0.34
    head_bottom = top - 0.24
    model.box((-half_width, -0.34, 0.0), (half_width, 0.34, 0.04), "metal_dark")
    model.box((-half_width, 0.08, 0.04), (half_width, 0.34, head_bottom), "charcoal")
    model.box((-half_width, -0.2, head_bottom), (half_width, 0.34, top), "teal_dark")
    model.box((-half_width + 0.03, -0.23, head_bottom + 0.03), (half_width - 0.03, -0.2, top - 0.03), "teal")
    model.box((-0.27, -0.235, top - 0.12), (-0.05, -0.2, top - 0.06), SCREEN)
    model.box((0.1, -0.235, top - 0.12), (0.18, -0.2, top - 0.06), "coral")
    model.box((0.22, -0.235, top - 0.12), (0.28, -0.2, top - 0.06), "cream")
    model.cylinder((0.0, -0.12), head_bottom - 0.04, head_bottom, 0.05, "metal")
    model.box((-0.28, -0.34, 0.04), (0.28, -0.22, 0.07), "metal")
    model.cylinder((0.0, -0.12), 0.07, 0.19, 0.06, "cream")
    model.disc((0.0, -0.12), 0.19, 0.05, "soil")

BUILDERS = {
    "PC": pc,
    "COFFEE": coffee,
    "COFFEE_MACHINE": coffee_machine,
}
