"""Every furniture item of the office manifest and the archetype that builds
it. An item of the manifest missing here stops the build: an office with a
missing item is not built at all."""

from collections.abc import Callable

from ..ergonomics import SEAT_PULL
from ..manifest import OfficeManifest
from .electronics import build_coffee_machine, build_monitor, build_wall_screen
from .fixtures import build_bin, build_floor_lamp, build_fridge, build_mug, build_water_cooler
from .plants import build_cactus, build_grass, build_hanging_plant, build_planter, build_snake_plant, build_tree, build_vase
from .seating import (
    build_executive_chair,
    build_sofa,
    build_stool,
    build_task_chair,
    build_upholstered_bench,
    build_wooden_bench,
    build_wooden_chair,
)
from .spec import ItemParts, ItemSpec
from .tables import build_counter, build_desk, build_executive_desk, build_round_table, build_table
from .wall_items import build_bookshelf, build_clock, build_kanban_board, build_painting, build_sign, build_wall_shelf, build_whiteboard

Archetype = Callable[[ItemSpec, ItemParts], None]

ARCHETYPES: dict[str, Archetype] = {
    "DESK": build_desk,
    "SMALL_TABLE": build_round_table,
    "MEETING_TABLE": build_table,
    "COFFEE_TABLE": build_table,
    "EXEC_DESK": build_executive_desk,
    "PC": build_monitor,
    "CUSHIONED_CHAIR": build_task_chair,
    "WOODEN_CHAIR": build_wooden_chair,
    "SOFA": build_sofa,
    "CUSHIONED_BENCH": build_upholstered_bench,
    "WOODEN_BENCH": build_wooden_bench,
    "EXEC_CHAIR": build_executive_chair,
    "STOOL": build_stool,
    "PLANT": build_grass,
    "PLANT_2": build_snake_plant,
    "LARGE_PLANT": build_tree,
    "CACTUS": build_cactus,
    "POT": build_vase,
    "BIN": build_bin,
    "COFFEE": build_mug,
    "COFFEE_MACHINE": build_coffee_machine,
    "KITCHEN_COUNTER": build_counter,
    "FRIDGE": build_fridge,
    "WATER_COOLER": build_water_cooler,
    "FLOOR_LAMP": build_floor_lamp,
    "RUG_PLANT": build_planter,
    "BOOKSHELF": build_bookshelf,
    "DOUBLE_BOOKSHELF": build_bookshelf,
    "CLOCK": build_clock,
    "SMALL_PAINTING": build_painting,
    "SMALL_PAINTING_2": build_painting,
    "LARGE_PAINTING": build_painting,
    "WHITEBOARD": build_whiteboard,
    "KANBAN_BOARD": build_kanban_board,
    "HANGING_PLANT": build_hanging_plant,
    "WALL_TV": build_wall_screen,
    "CTO_SIGN": build_sign,
    "WALL_SHELF": build_wall_shelf,
}

DRAWN_UP_CHAIRS: frozenset[Archetype] = frozenset({build_task_chair, build_executive_chair, build_wooden_chair})
"""The chairs whose seats stand SEAT_PULL toward the desk they face."""


class ArchetypeError(ValueError):
    pass


def check_coverage(manifest: OfficeManifest) -> None:
    """Every manifest item has an archetype, and every archetype entry a manifest item."""
    missing = [item_id for item_id in manifest.furniture if item_id not in ARCHETYPES]
    stale = [item_id for item_id in ARCHETYPES if item_id not in manifest.furniture]
    if missing or stale:
        raise ArchetypeError(f"furniture items without an archetype: {missing}. Archetypes for items the manifest lacks: {stale}")


def seat_pull_m(item_id: str) -> float:
    """How far the item's seat stands from its tile's centre toward the way it faces."""
    return SEAT_PULL if ARCHETYPES[item_id] in DRAWN_UP_CHAIRS else 0.0
