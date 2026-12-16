"""Two small layouts built from the office manifest, for scenes that show
the models rather than the office:

- **Scale check.** A desk with a monitor on it and a task chair on a patch of
  office floor, room beside them for a worker to stand.
- **Catalogue.** Every item of the manifest once, in its first orientation
  and its last state (`on` where it has one): wall items along the two back
  walls, floor items packed on the floor a tile apart, in manifest order,
  and each surface item on the next free tile of a desk-category item.
"""

from .layout import CarpetTile, OfficeLayout, PlacedFurniture, TileColor
from .manifest import FurnitureItem, FurnitureVariant, OfficeManifest

WALL_TILE_COLOR = TileColor(40, 10, 75, 0)
FLOOR_TILE_COLOR = TileColor(35, 35, 25, -60)
"""The default office's wall and open-plan floor colours."""
FLOOR_TILE = 5

SCALE_CHECK_SIZE = (6, 3)
SCALE_CHECK_FURNITURE = (("DESK_FRONT", 0, 0), ("PC_FRONT_ON_1", 0, 0), ("CUSHIONED_CHAIR_FRONT", 2, 1))

CATALOGUE_SIZE = (16, 16)
FIRST_FLOOR_TILE = (2, 2)
FLOOR_GAP_TILES = 1
"""Floor items stand this far apart. Wall items, narrower than their footprints, hang side by side."""
WALL = "wall"
SURFACE = "surface"
DESKS = "desks"


class ShowcaseError(ValueError):
    pass


def scale_check_layout(manifest: OfficeManifest) -> OfficeLayout:
    cols, rows = SCALE_CHECK_SIZE
    furniture = [PlacedFurniture(f"scale-{index}", frame, col, row) for index, (frame, col, row) in enumerate(SCALE_CHECK_FURNITURE)]
    return grid_layout(manifest, cols, rows, furniture, with_walls=False)


def catalogue_layout(manifest: OfficeManifest) -> OfficeLayout:
    cols, rows = CATALOGUE_SIZE
    furniture: list[PlacedFurniture] = []
    front_col, right_row = 1, 1
    shelf_col, shelf_row, shelf_depth = FIRST_FLOOR_TILE[0], FIRST_FLOOR_TILE[1], 0
    surfaces: list[tuple[int, int]] = []
    for item in manifest.furniture.values():
        uid = f"catalogue-{len(furniture)}"
        if item.placement == WALL:
            frame, variant = _shown_variant(item, "front")
            if front_col + variant.footprint_cols <= cols:
                furniture.append(PlacedFurniture(uid, frame, front_col, 0))
                front_col += variant.footprint_cols
                continue
            frame, variant = _shown_variant(item, "right")
            if right_row + variant.footprint_rows > rows:
                raise ShowcaseError(f"the catalogue's walls have no room left for {item.id}")
            furniture.append(PlacedFurniture(uid, frame, 0, right_row))
            right_row += variant.footprint_rows
            continue
        frame, variant = _shown_variant(item, None)
        if item.placement == SURFACE:
            if not surfaces:
                raise ShowcaseError(f"no desk-category item in the catalogue has a free tile for {item.id}")
            col, row = surfaces.pop(0)
            furniture.append(PlacedFurniture(uid, frame, col, row))
            continue
        if shelf_col + variant.footprint_cols > cols - 1:
            shelf_col, shelf_row, shelf_depth = FIRST_FLOOR_TILE[0], shelf_row + shelf_depth, 0
        if shelf_row + variant.footprint_rows > rows - 1:
            raise ShowcaseError(f"the catalogue's floor has no room left for {item.id}")
        furniture.append(PlacedFurniture(uid, frame, shelf_col, shelf_row))
        if item.category == DESKS:
            surfaces += [(shelf_col + dc, shelf_row + dr) for dr in range(variant.footprint_rows) for dc in range(variant.footprint_cols)]
        shelf_col += variant.footprint_cols + FLOOR_GAP_TILES
        shelf_depth = max(shelf_depth, variant.footprint_rows + FLOOR_GAP_TILES)
    return grid_layout(manifest, cols, rows, furniture, with_walls=True)


def _shown_variant(item: FurnitureItem, orientation: str | None) -> tuple[str, FurnitureVariant]:
    """The item's frame in `orientation` (its first when None) and its last state."""
    frames = [(frame, variant) for frame, variant in item.variants.items() if orientation is None or variant.orientation == orientation]
    if not frames:
        raise ShowcaseError(f"{item.id} has no {orientation} variant")
    first_orientation = frames[0][1].orientation
    shown = [(frame, variant) for frame, variant in frames if variant.orientation == first_orientation]
    last_state = shown[-1][1].state
    return next((frame, variant) for frame, variant in shown if variant.state == last_state)


def grid_layout(manifest: OfficeManifest, cols: int, rows: int, furniture: list[PlacedFurniture], with_walls: bool) -> OfficeLayout:
    tiles, colors = [], []
    for row in range(rows):
        for col in range(cols):
            is_wall = with_walls and (row == 0 or col == 0)
            tiles.append(manifest.wall_tile if is_wall else FLOOR_TILE)
            colors.append(WALL_TILE_COLOR if is_wall else FLOOR_TILE_COLOR)
    carpets: list[CarpetTile | None] = [None] * len(tiles)
    return OfficeLayout(
        cols=cols,
        rows=rows,
        tiles=tiles,
        tile_colors=colors,
        carpets=carpets,
        furniture=furniture,
        void_tile=manifest.void_tile,
        wall_tile=manifest.wall_tile,
    )
