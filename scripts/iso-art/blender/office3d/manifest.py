"""The parts of the office manifest the 3D models are built from: the tile
values, the wall heights, the floor textures and each furniture item's
footprint and height. A manifest of another schema version is refused, as
the Godot client refuses it."""

import json
from dataclasses import dataclass
from pathlib import Path

SUPPORTED_SCHEMA_VERSION = 1


class ManifestError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class FurnitureItem:
    id: str
    footprint_cols: int
    footprint_rows: int
    height_z_px: float
    variant_orientations: dict[str, str]
    """Layout type (a variant's frame id) to its orientation."""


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

    def item_of_type(self, layout_type: str) -> tuple[FurnitureItem, str] | None:
        """The item a layout type places and its orientation, None for a type
        the manifest lacks."""
        for item in self.furniture.values():
            if layout_type in item.variant_orientations:
                return item, item.variant_orientations[layout_type]
        return None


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
    orientations = {}
    for variant in item["variants"]:
        for frame in variant["frames"]:
            orientations[frame["id"]] = variant["orientation"] or "front"
    return FurnitureItem(
        id=item["id"],
        footprint_cols=item["footprint"]["width"],
        footprint_rows=item["footprint"]["depth"],
        height_z_px=item["heightZ"],
        variant_orientations=orientations,
    )
