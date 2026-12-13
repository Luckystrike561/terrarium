"""The parts of the office manifest the 3D models are built from: the tile
values, the wall heights, the floor textures and each furniture item's
category, placement, footprint, heights and variants. A manifest of another
schema version is refused, as the Godot client refuses it."""

import json
from dataclasses import dataclass
from pathlib import Path

SUPPORTED_SCHEMA_VERSION = 1
ON_STATE = "on"


class ManifestError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class FurnitureVariant:
    """What one layout type (a variant's frame id) places."""

    orientation: str | None
    """front, right, back or left, None for an item with one variant that faces no way."""
    is_on: bool


@dataclass(frozen=True, slots=True)
class FurnitureItem:
    id: str
    category: str
    placement: str
    """floor, surface (stands on another item) or wall (hangs on a wall tile's face)."""
    footprint_cols: int
    footprint_rows: int
    height_z_px: float
    seat_z_px: float | None
    occlusion_split_z_px: float | None
    variants: dict[str, FurnitureVariant]
    """Layout type to the variant it places, in manifest order."""

    @property
    def first_variant(self) -> FurnitureVariant:
        return next(iter(self.variants.values()))


@dataclass(frozen=True, slots=True)
class OfficeManifest:
    assets_dir: Path
    void_tile: int
    wall_tile: int
    wall_solid_height_px: float
    wall_glass_height_px: float
    floor_files: dict[int, Path]
    furniture: dict[str, FurnitureItem]
    """By id, in manifest order."""

    def item(self, item_id: str) -> FurnitureItem:
        if item_id not in self.furniture:
            raise ManifestError(f"the office manifest has no furniture item {item_id!r}")
        return self.furniture[item_id]

    def item_of_type(self, layout_type: str) -> tuple[FurnitureItem, FurnitureVariant]:
        for item in self.furniture.values():
            if layout_type in item.variants:
                return item, item.variants[layout_type]
        raise ManifestError(f"the office manifest has no furniture variant {layout_type!r}")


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
        for frame in variant["frames"]:
            variants[frame["id"]] = FurnitureVariant(variant["orientation"], variant["state"] == ON_STATE)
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
