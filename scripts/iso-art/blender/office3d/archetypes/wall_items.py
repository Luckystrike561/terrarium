"""What hangs on or stands against a wall in direction B: bookshelves of
binders and books, the clock, paintings, the whiteboard, the kanban board,
the office sign and the wall shelf. Each reaches up to the item's height,
its back on the wall face at y = 0."""

import math

from ..meshes import MeshBuilder, Placement
from ..palette import ACCENT_CHAIR, BINDER_BLUE, BOOKS, CHARCOAL, LEAF, LEAF_LIGHT, NOTES, OAK, OAK_SHADE, PANEL_LIGHT, PAPER, POT
from .shapes import FINE_CHAMFER, SMALL_CHAMFER, blob, box, pick
from .spec import ItemParts, ItemSpec

SHELF_DEPTH = 0.32
SHELF_END_INSET = 0.08
SHELF_BOARD = 0.03
SHELF_SPACING = 0.38
BINDER_WIDTHS = (0.06, 0.07, 0.05, 0.06, 0.08, 0.05)
BINDER_HEIGHT_SHARES = (0.86, 0.86, 0.72, 0.9, 0.66, 0.86)
BINDERS_FILL = 0.72
"""Of a shelf's length, the share binders and books take. The rest stands empty."""

CLOCK_RADIUS = 0.18
CLOCK_DEPTH = 0.04
CLOCK_SIDES = 16

CANVAS_WIDTH_PER_TILE = 0.6
CANVAS_HEIGHT = 0.6
FRAME_WIDTH = 0.03
FRAME_DEPTH = 0.03

BOARD_END_MARGIN = 0.2
BOARD_HEIGHT = 0.9
BOARD_FRAME = 0.025
NOTE_SIZE = 0.12
NOTE_GAP = 0.05
NOTE_ROWS = 3
SCRIBBLES = ((0.12, 0.2, 0.55), (0.12, 0.35, 0.4), (0.12, 0.5, 0.62), (0.55, 0.62, 0.3))
"""Marker lines on the whiteboard: x and height of each line's start as shares of the board, and its length."""

SIGN_SIZE = (0.6, 0.26)
SIGN_LETTERS = 3

WALL_SHELF_LENGTH = 0.8
WALL_SHELF_DEPTH = 0.22
WALL_SHELF_BOARD = 0.03
WALL_SHELF_CLEARANCE = 0.26
"""How far below the item's top the shelf board sits: room for what stands on it."""


def build_bookshelf(spec: ItemSpec, parts: ItemParts) -> None:
    """An oak bookcase against the wall, as many shelves as its height holds,
    each about three-quarters full of binders and books."""
    half = spec.width / 2 - SHELF_END_INSET
    front = -SHELF_DEPTH
    body = parts.body
    box(body, (-half, front, 0), (half, -0.01, SHELF_BOARD), OAK_SHADE)
    box(body, (-half, -0.03, 0), (half, -0.01, spec.height), OAK_SHADE, cuts=(1, 0, 2))
    for x in (-half, half - SHELF_BOARD):
        box(body, (x, front, 0), (x + SHELF_BOARD, -0.01, spec.height), OAK, SMALL_CHAMFER, cuts=(0, 1, 2))
    shelves = max(1, math.floor((spec.height - SHELF_BOARD) / SHELF_SPACING))
    spacing = (spec.height - SHELF_BOARD) / shelves
    for shelf in range(shelves):
        floor_z = SHELF_BOARD + shelf * spacing
        box(body, (-half, front, floor_z + spacing - SHELF_BOARD), (half, -0.03, floor_z + spacing), OAK)
        _binders(body, spec.item.id, shelf, (-half + SHELF_BOARD + 0.02, -half + SHELF_BOARD + (2 * half - 2 * SHELF_BOARD) * BINDERS_FILL), (front + 0.04, -0.04), floor_z, spacing - SHELF_BOARD)


def build_clock(spec: ItemSpec, parts: ItemParts) -> None:
    """A round wall clock, its top at the item's height, at ten past ten."""
    centre_z = spec.height - CLOCK_RADIUS
    body = parts.body
    _disc(body, centre_z, CLOCK_RADIUS, (0, CLOCK_DEPTH), CHARCOAL)
    _disc(body, centre_z, CLOCK_RADIUS * 0.88, (CLOCK_DEPTH, CLOCK_DEPTH + 0.004), PAPER)
    for angle, length in ((math.radians(60), 0.12), (math.radians(-60), 0.09)):
        body.add_box((0.012, 0.006, length), CHARCOAL, _hand(angle, length, centre_z))


def build_painting(spec: ItemSpec, parts: ItemParts) -> None:
    """A canvas in a thin charcoal frame, its top at the item's height,
    painted with blocks of colour that differ from painting to painting."""
    width = spec.width * CANVAS_WIDTH_PER_TILE
    top = spec.height
    bottom = top - CANVAS_HEIGHT
    body = parts.body
    box(body, (-width / 2 - FRAME_WIDTH, -FRAME_DEPTH, bottom - FRAME_WIDTH), (width / 2 + FRAME_WIDTH, 0, top + FRAME_WIDTH), CHARCOAL, FINE_CHAMFER)
    box(body, (-width / 2, -FRAME_DEPTH - 0.004, bottom), (width / 2, -FRAME_DEPTH, top), PAPER)
    blocks = round(spec.width) + 2
    for index in range(blocks):
        x0 = -width / 2 + 0.06 + (width - 0.12) * index / blocks
        x1 = x0 + (width - 0.12) / blocks * 0.8
        share = (0.35, 0.7, 0.5, 0.85)[(index + len(spec.item.id)) % 4]
        box(body, (x0, -FRAME_DEPTH - 0.008, bottom + 0.06), (x1, -FRAME_DEPTH - 0.004, bottom + 0.06 + (CANVAS_HEIGHT - 0.12) * share), pick(NOTES, spec.item.id, index))


def build_whiteboard(spec: ItemSpec, parts: ItemParts) -> None:
    """A whiteboard in a light grey frame, its top at the item's height,
    marker lines and two notes on it and a marker tray under it."""
    width, bottom, body = _board(spec, parts)
    for index, (x_share, z_share, length_share) in enumerate(SCRIBBLES):
        x0 = -width / 2 + width * x_share
        z = bottom + BOARD_HEIGHT * (1 - z_share)
        box(body, (x0, -0.036, z - 0.008), (x0 + width * length_share * 0.6, -0.034, z + 0.008), BINDER_BLUE if index % 2 == 0 else ACCENT_CHAIR)
    for slot in range(2):
        x0 = width / 2 - BOARD_FRAME - NOTE_GAP - (slot + 1) * NOTE_SIZE - slot * NOTE_GAP
        z1 = spec.height - BOARD_FRAME - NOTE_GAP
        box(body, (x0, -0.04, z1 - NOTE_SIZE), (x0 + NOTE_SIZE, -0.034, z1), pick(NOTES, spec.item.id, slot))


def build_kanban_board(spec: ItemSpec, parts: ItemParts) -> None:
    """A whiteboard ruled into a column of sticky notes for every tile of its length."""
    width, bottom, body = _board(spec, parts)
    columns = round(spec.width)
    column_width = (width - 2 * BOARD_FRAME) / columns
    for column in range(columns):
        x_left = -width / 2 + BOARD_FRAME + column * column_width
        if column > 0:
            box(body, (x_left - 0.004, -0.038, bottom + 0.06), (x_left + 0.004, -0.034, spec.height - 0.06), CHARCOAL)
        for row in range(NOTE_ROWS - column % 2):
            for slot in range(2):
                x0 = x_left + NOTE_GAP + slot * (NOTE_SIZE + NOTE_GAP)
                z1 = spec.height - BOARD_FRAME - NOTE_GAP - row * (NOTE_SIZE + NOTE_GAP)
                box(body, (x0, -0.04, z1 - NOTE_SIZE), (x0 + NOTE_SIZE, -0.034, z1), pick(NOTES, spec.item.id, column * 7 + row * 2 + slot))


def build_sign(spec: ItemSpec, parts: ItemParts) -> None:
    """A charcoal name plate with a red bar and three white letters, its top at the item's height."""
    width, height = SIGN_SIZE
    bottom = spec.height - height
    body = parts.body
    box(body, (-width / 2, -0.03, bottom), (width / 2, 0, spec.height), CHARCOAL, FINE_CHAMFER)
    box(body, (-width / 2, -0.034, bottom), (-width / 2 + 0.05, -0.03, spec.height), ACCENT_CHAIR)
    letter = (width - 0.16) / SIGN_LETTERS
    for index in range(SIGN_LETTERS):
        x0 = -width / 2 + 0.1 + index * letter
        box(body, (x0, -0.036, bottom + 0.07), (x0 + letter * 0.7, -0.03, spec.height - 0.07), PAPER)


def build_wall_shelf(spec: ItemSpec, parts: ItemParts) -> None:
    """A floating oak shelf with binders and a small potted plant on it, up to the item's height."""
    board_top = spec.height - WALL_SHELF_CLEARANCE
    half = WALL_SHELF_LENGTH / 2
    body = parts.body
    box(body, (-half, -WALL_SHELF_DEPTH, board_top - WALL_SHELF_BOARD), (half, 0, board_top), OAK, SMALL_CHAMFER)
    for x in (-half + 0.1, half - 0.13):
        box(body, (x, -WALL_SHELF_DEPTH * 0.7, board_top - 0.12), (x + 0.03, 0, board_top - WALL_SHELF_BOARD), CHARCOAL)
    _binders(body, spec.item.id, 0, (-half + 0.05, -half + 0.3), (-WALL_SHELF_DEPTH + 0.04, -0.03), board_top, 0.24)
    pot_x = half - 0.14
    body.add_frustum((0.09, 0.09), (0.12, 0.12), 0.1, POT, Placement((pot_x, -WALL_SHELF_DEPTH / 2, board_top)), FINE_CHAMFER)
    blob(body, (pot_x, -WALL_SHELF_DEPTH / 2, spec.height - 0.08), 0.08, LEAF)
    blob(body, (pot_x + 0.03, -WALL_SHELF_DEPTH / 2 - 0.02, spec.height - 0.05), 0.05, LEAF_LIGHT)


def _board(spec: ItemSpec, parts: ItemParts) -> tuple[float, float, MeshBuilder]:
    """The board both whiteboards share: its width, its bottom and the builder it is in."""
    width = spec.width - 2 * BOARD_END_MARGIN
    bottom = spec.height - BOARD_HEIGHT
    body = parts.body
    box(body, (-width / 2, -0.03, bottom), (width / 2, 0, spec.height), PANEL_LIGHT, FINE_CHAMFER)
    box(body, (-width / 2 + BOARD_FRAME, -0.034, bottom + BOARD_FRAME), (width / 2 - BOARD_FRAME, -0.03, spec.height - BOARD_FRAME), PAPER)
    box(body, (-width / 2 + 0.1, -0.08, bottom - 0.02), (width / 2 - 0.1, -0.03, bottom + 0.01), PANEL_LIGHT)
    return width, bottom, body


def _binders(builder: MeshBuilder, key: str, shelf: int, x_range: tuple[float, float], y_range: tuple[float, float], floor_z: float, clearance: float) -> None:
    """Binders and books standing side by side from x_range's start until the next would pass its end."""
    x, end = x_range
    index = 0
    while x + (width := BINDER_WIDTHS[(index + shelf) % len(BINDER_WIDTHS)]) < end:
        height = clearance * BINDER_HEIGHT_SHARES[(index + 2 * shelf) % len(BINDER_HEIGHT_SHARES)]
        box(builder, (x, y_range[0], floor_z), (x + width, y_range[1], floor_z + height), pick(BOOKS, key, index + 3 * shelf))
        x += width + 0.004
        index += 1


def _disc(builder: MeshBuilder, centre_z: float, radius: float, y_range: tuple[float, float], color: str) -> None:
    """A disc standing against the wall, between two distances from it."""
    near, far = y_range
    builder.add_prism(radius, far - near, CLOCK_SIDES, color, Placement((0, -near, centre_z), (math.pi / 2, 0, 0)))


def _hand(angle: float, length: float, centre_z: float) -> Placement:
    """A clock hand pointing `angle` clockwise from twelve."""
    return Placement((math.sin(angle) * length / 2, -CLOCK_DEPTH - 0.008, centre_z + math.cos(angle) * length / 2), (0, angle, 0))
