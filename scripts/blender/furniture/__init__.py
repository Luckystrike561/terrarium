"""Every furniture model, by the office manifest's item id."""

from collections.abc import Callable

from furniture import decor, desks, seating, surface, wall
from modelling.items import ItemSpec
from modelling.model import Model

Builder = Callable[[Model, ItemSpec], None]

BUILDERS: dict[str, Builder] = {
    **desks.BUILDERS,
    **seating.BUILDERS,
    **decor.BUILDERS,
    **surface.BUILDERS,
    **wall.BUILDERS,
}
