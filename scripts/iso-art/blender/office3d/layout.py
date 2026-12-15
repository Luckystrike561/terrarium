"""A saved office layout: its tile grid, tile colours, carpets, area labels
and furniture, read as the current client reads `layout.json`. Only the
current revision is read: the client's migrations of older layouts are not
ported."""

import json
from dataclasses import dataclass
from pathlib import Path

SUPPORTED_LAYOUT_VERSION = 1
SUPPORTED_LAYOUT_REVISION = 3


class LayoutError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class TileColor:
    hue: float
    saturation: float
    brightness: float
    contrast: float


NEUTRAL_COLOR = TileColor(0, 0, 0, 0)


@dataclass(frozen=True, slots=True)
class CarpetTile:
    variant: int
    color: TileColor
    accent_color: TileColor


@dataclass(frozen=True, slots=True)
class PlacedFurniture:
    uid: str
    type: str
    col: int
    row: int


@dataclass(frozen=True, slots=True)
class OfficeLayout:
    cols: int
    rows: int
    tiles: list[int]
    tile_colors: list[TileColor | None]
    carpets: list[CarpetTile | None]
    furniture: list[PlacedFurniture]
    void_tile: int
    wall_tile: int
    areas: tuple[str | None, ...] = ()
    """Per tile, as far as the layout labels tiles: an area label, or None."""

    def at(self, col: int, row: int) -> int:
        return self.tiles[row * self.cols + col]

    def contains(self, col: int, row: int) -> bool:
        return 0 <= col < self.cols and 0 <= row < self.rows

    def is_wall(self, col: int, row: int) -> bool:
        return self.contains(col, row) and self.at(col, row) == self.wall_tile

    def is_floor(self, col: int, row: int) -> bool:
        return self.contains(col, row) and self.at(col, row) not in (self.wall_tile, self.void_tile)

    def is_open(self, col: int, row: int) -> bool:
        """Void or off the grid: where the office floor ends."""
        return not self.contains(col, row) or self.at(col, row) == self.void_tile

    def is_solid_wall(self, col: int, row: int) -> bool:
        """A wall tile open behind it, at -row or -col: a solid wall."""
        return self.is_wall(col, row) and (self.is_open(col, row - 1) or self.is_open(col - 1, row))

    def is_glass(self, col: int, row: int) -> bool:
        """Any other wall tile: a glass partition."""
        return self.is_wall(col, row) and not self.is_solid_wall(col, row)

    def tile_color(self, col: int, row: int) -> TileColor | None:
        return self.tile_colors[row * self.cols + col]

    def carpet(self, col: int, row: int) -> CarpetTile | None:
        return self.carpets[row * self.cols + col] if self.contains(col, row) else None

    def area(self, col: int, row: int) -> str:
        """The area label of a tile, "" for a tile in no area."""
        index = row * self.cols + col
        label = self.areas[index] if self.contains(col, row) and index < len(self.areas) else None
        return label if isinstance(label, str) else ""


def load_layout(path: Path, void_tile: int, wall_tile: int) -> OfficeLayout:
    document = json.loads(path.read_text())
    version = document.get("version")
    revision = document.get("layoutRevision")
    if version != SUPPORTED_LAYOUT_VERSION or revision != SUPPORTED_LAYOUT_REVISION:
        raise LayoutError(
            f"{path}: layout version {version!r} revision {revision!r}, expected version {SUPPORTED_LAYOUT_VERSION} revision {SUPPORTED_LAYOUT_REVISION}"
        )
    cols, rows = document["cols"], document["rows"]
    tiles = document["tiles"]
    if len(tiles) != cols * rows:
        raise LayoutError(f"{path}: {len(tiles)} tiles for a {cols} x {rows} grid")
    colors = document.get("tileColors") or [None] * len(tiles)
    carpets = document.get("carpetTiles") or [None] * len(tiles)
    return OfficeLayout(
        cols=cols,
        rows=rows,
        tiles=tiles,
        tile_colors=[_tile_color(color) for color in colors],
        carpets=[_carpet(carpet) for carpet in carpets],
        furniture=[PlacedFurniture(item["uid"], item["type"], item["col"], item["row"]) for item in document["furniture"]],
        void_tile=void_tile,
        wall_tile=wall_tile,
        areas=tuple(document.get("areaTiles") or ()),
    )


def _tile_color(color: dict | None) -> TileColor | None:
    if color is None:
        return None
    return TileColor(color["h"], color["s"], color["b"], color["c"])


def _carpet(carpet: dict | None) -> CarpetTile | None:
    """A carpet as the current client colours it: an uncoloured one takes the neutral colour."""
    if carpet is None:
        return None
    return CarpetTile(carpet["variant"], _tile_color(carpet.get("color")) or NEUTRAL_COLOR, _tile_color(carpet.get("accentColor")) or NEUTRAL_COLOR)
