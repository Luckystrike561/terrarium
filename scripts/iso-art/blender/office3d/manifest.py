"""The parts of the office manifest the 3D models are built from: the tile
values, the wall heights, the floor and carpet textures and each furniture
item's category, placement, footprint, heights and variants. A manifest of
another schema version is refused, as the Godot client refuses it."""

import json
from dataclasses import dataclass
from pathlib import Path

SUPPORTED_SCHEMA_VERSION = 1
FRONT = "front"
"""The orientation the models are built in, and how a variant that declares none is turned."""


class ManifestError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class FurnitureVariant:
    orientation: str | None
    """As declared: None for an item drawn the same from every side, which faces no way."""
    state: str | None
    footprint_cols: int
    footprint_rows: int


@dataclass(frozen=True, slots=True)
class FurnitureItem:
    id: str
    category: str
    placement: str
    """`floor`, `surface` (stands on whatever item is under it) or `wall`."""
    footprint_cols: int
    footprint_rows: int
    """The footprint in the `front` orientation, the one the model is built in."""
    height_z_px: float
    seat_z_px: float | None
    occlusion_split_z_px: float | None
    variants: dict[str, FurnitureVariant]
    """Layout type (a variant's frame id) to its variant."""

    @property
    def states(self) -> tuple[str, ...]:
        """The states the variants declare, in manifest order, empty for an item without states."""
        return tuple(dict.fromkeys(variant.state for variant in self.variants.values() if variant.state is not None))

    @property
    def orientations(self) -> tuple[str, ...]:
        return tuple(dict.fromkeys(variant.orientation or FRONT for variant in self.variants.values()))


@dataclass(frozen=True, slots=True)
class OfficeManifest:
    assets_dir: Path
    void_tile: int
    wall_tile: int
    wall_solid_height_px: float
    wall_glass_height_px: float
    floor_files: dict[int, Path]
    furniture: dict[str, FurnitureItem]

    def item(self, item_id: str) -> FurnitureItem:
        if item_id not in self.furniture:
            raise ManifestError(f"the office manifest has no furniture item {item_id!r}")
        return self.furniture[item_id]

    def variant_of_type(self, layout_type: str) -> tuple[FurnitureItem, FurnitureVariant]:
        """The item a layout type places and its variant."""
        for item in self.furniture.values():
            if layout_type in item.variants:
                return item, item.variants[layout_type]
        raise ManifestError(f"the office manifest has no furniture frame {layout_type!r}")


def load_manifest(path: Path) -> OfficeManifest:
    document = json.loads(path.read_text())
    if document.get("schemaVersion") != SUPPORTED_SCHEMA_VERSION:
        raise ManifestError(f"{path}: schema version {document.get('schemaVersion')!r}, expected {SUPPORTED_SCHEMA_VERSION}")
    tiles = document["tiles"]
    return OfficeManifest(
        assets_dir=path.parent,
        void_tile=tiles["voidTile"],
        wall_tile=tiles["wall"]["tile"],
        wall_solid_height_px=tiles["wall"]["solidHeight"],
        wall_glass_height_px=tiles["wall"]["glassHeight"],
        floor_files={entry["tile"]: path.parent / entry["file"] for entry in tiles["floor"]["textures"]},
        furniture={item["id"]: _furniture_item(item) for item in document["furniture"]},
    )


def _furniture_item(item: dict) -> FurnitureItem:
    variants = {}
    for variant in item["variants"]:
        entry = FurnitureVariant(
            orientation=variant["orientation"],
            state=variant["state"],
            footprint_cols=variant["footprint"]["width"],
            footprint_rows=variant["footprint"]["depth"],
        )
        for frame in variant["frames"]:
            variants[frame["id"]] = entry
    return FurnitureItem(
        id=item["id"],
        category=item["category"],
        placement=item["placement"],
        footprint_cols=item["footprint"]["width"],
        footprint_rows=item["footprint"]["depth"],
        height_z_px=item["heightZ"],
        seat_z_px=item["seatZ"],
        occlusion_split_z_px=item["occlusionSplitZ"],
        variants=variants,
    )
