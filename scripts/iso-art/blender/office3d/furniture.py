"""Every furniture item of the office manifest, built from its archetype.

ARCHETYPES gives each manifest item the archetype that models it: shared
by items of one kind (two desks, three pictures, two benches) and sized by
each item's own footprint and heights, so a manifest change rebuilds the
geometry. An item the table does not name fails the build.
"""

from collections.abc import Callable
from functools import partial

import bpy

from . import furniture_fixtures as fixtures
from . import furniture_plants as plants
from . import furniture_seating as seating
from . import furniture_tables as tables
from . import furniture_wall as wall
from . import office_palette as colors
from .furniture_shape import ItemShape, item_shape
from .manifest import FurnitureItem, FurnitureVariant, OfficeManifest
from .materials import Palette
from .meshes import MeshBuilder

Archetype = Callable[[ItemShape, MeshBuilder], None]

EXECUTIVE_SEAT_SHARE = 0.58

ARCHETYPES: dict[str, Archetype] = {
    "DESK": tables.desk,
    "SMALL_TABLE": tables.round_table,
    "MEETING_TABLE": tables.meeting_table,
    "COFFEE_TABLE": tables.coffee_table,
    "EXEC_DESK": tables.executive_desk,
    "KITCHEN_COUNTER": tables.kitchen_counter,
    "PC": fixtures.monitor,
    "CUSHIONED_CHAIR": partial(seating.office_chair, upholstery=colors.TEAL),
    "WOODEN_CHAIR": seating.side_chair,
    "SOFA": seating.sofa,
    "CUSHIONED_BENCH": partial(seating.bench, cushion=colors.CORAL),
    "WOODEN_BENCH": partial(seating.bench, cushion=None),
    "EXEC_CHAIR": partial(seating.office_chair, upholstery=colors.LEATHER, size=EXECUTIVE_SEAT_SHARE),
    "STOOL": seating.stool,
    "PLANT": plants.bush_plant,
    "PLANT_2": plants.snake_plant,
    "LARGE_PLANT": plants.tree_plant,
    "CACTUS": plants.cactus,
    "POT": plants.empty_pot,
    "BIN": fixtures.bin_can,
    "COFFEE": fixtures.mug,
    "COFFEE_MACHINE": fixtures.coffee_machine,
    "FRIDGE": fixtures.fridge,
    "WATER_COOLER": fixtures.water_cooler,
    "FLOOR_LAMP": fixtures.floor_lamp,
    "RUG_PLANT": plants.planter_box,
    "BOOKSHELF": wall.bookshelf,
    "DOUBLE_BOOKSHELF": wall.bookshelf,
    "CLOCK": wall.clock,
    "SMALL_PAINTING": partial(wall.picture, canvas=colors.OFF_WHITE, bands=(colors.TEAL, colors.CORAL)),
    "SMALL_PAINTING_2": partial(wall.picture, canvas=colors.PAPER, bands=(colors.CORAL, colors.LEAF, colors.MUSTARD)),
    "LARGE_PAINTING": partial(wall.picture, canvas=colors.TEAL_DARK, bands=(colors.CORAL, colors.MUSTARD, colors.OFF_WHITE)),
    "WHITEBOARD": wall.whiteboard,
    "KANBAN_BOARD": wall.kanban_board,
    "HANGING_PLANT": plants.hanging_plant,
    "WALL_TV": wall.television,
    "CTO_SIGN": wall.sign,
    "WALL_SHELF": wall.wall_shelf,
}


class FurnitureError(ValueError):
    pass


def check_archetypes(manifest: OfficeManifest) -> None:
    """Fails unless every manifest item has an archetype and every archetype an item."""
    missing = [item_id for item_id in manifest.furniture if item_id not in ARCHETYPES]
    unknown = [item_id for item_id in ARCHETYPES if item_id not in manifest.furniture]
    if missing or unknown:
        raise FurnitureError(f"furniture items without an archetype: {missing}, archetypes for no manifest item: {unknown}")


def build_item(item: FurnitureItem, variant: FurnitureVariant, palette: Palette, name: str) -> bpy.types.Object:
    """One item as its own object, around its origin as furniture_shape lays it out."""
    if item.id not in ARCHETYPES:
        raise FurnitureError(f"the furniture item {item.id!r} has no archetype")
    builder = MeshBuilder()
    ARCHETYPES[item.id](item_shape(item, variant), builder)
    return builder.to_object(name, palette)
