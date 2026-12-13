"""Archetypes for the items on a wall tile: pictures, boards, the clock, the
television, the sign and the shelves. Each hangs on the wall face along its
footprint's front edge (y = -depth / 2) and stands out of it toward -Y, its
top at the item's height. A bookshelf stands on the floor against that face."""

import math

from . import office_palette as colors
from .furniture_shape import ItemShape
from .meshes import Bevel, MeshBuilder, Placement

FRAME_DEPTH = 0.03
FACE_TURN = (math.pi / 2, 0.0, 0.0)
"""Turns an upright prism's axis to -Y, out of the wall."""
BOOK_SHELF_PITCH = 0.4


def _wall_y(shape: ItemShape) -> float:
    return -shape.depth / 2


def _panel(builder: MeshBuilder, shape: ItemShape, width: float, height: float, depth: float, color: str, inset: float = 0.0, bevel: Bevel | None = None) -> float:
    """A flat panel against the wall, `inset` below the item's top; returns its front face's y."""
    y = _wall_y(shape) - depth / 2
    z = shape.height - inset - height / 2
    builder.add_box((width, depth, height), color, Placement((0, y, z)), bevel or Bevel(0.0))
    return _wall_y(shape) - depth


def picture(shape: ItemShape, builder: MeshBuilder, canvas: str, bands: tuple[str, ...]) -> None:
    """A charcoal frame round a canvas painted in diagonal bands."""
    width = shape.width * 0.6 - 0.05
    height = min(width * 0.75, 0.6)
    front = _panel(builder, shape, width, height, FRAME_DEPTH, colors.CHARCOAL)
    inner_w, inner_h = width - 0.06, height - 0.06
    _panel(builder, shape, inner_w, inner_h, FRAME_DEPTH + 0.004, canvas, inset=0.03)
    centre_z = shape.height - height / 2
    for index, color in enumerate(bands):
        offset = (index + 1) / (len(bands) + 1) - 0.5
        builder.add_box(
            (inner_w * 0.28, 0.004, inner_h * 0.9),
            color,
            Placement((offset * inner_w * 0.9, front - 0.006, centre_z), (0, math.radians(35), 0)),
        )
    _clip_overhang(builder, shape, width, height, front)


def _clip_overhang(builder: MeshBuilder, shape: ItemShape, width: float, height: float, front: float) -> None:
    """Re-draws the frame's border over the canvas bands, so a tilted band
    never shows past the canvas."""
    border = 0.03
    for z in (shape.height - border / 2, shape.height - height + border / 2):
        builder.add_box((width, 0.012, border), colors.CHARCOAL, Placement((0, front - 0.008, z)))
    for x in (-width / 2 + border / 2, width / 2 - border / 2):
        builder.add_box((border, 0.012, height), colors.CHARCOAL, Placement((x, front - 0.008, shape.height - height / 2)))


def whiteboard(shape: ItemShape, builder: MeshBuilder) -> None:
    """An off-white board in a charcoal frame, a marker tray and two scribbles."""
    width, height = shape.width * 0.8, 0.9
    front = _panel(builder, shape, width, height, FRAME_DEPTH, colors.CHARCOAL_LIGHT)
    _panel(builder, shape, width - 0.05, height - 0.05, FRAME_DEPTH + 0.004, colors.PAPER, inset=0.025)
    builder.add_box((width * 0.6, 0.06, 0.02), colors.CHARCOAL_LIGHT, Placement((0, _wall_y(shape) - 0.04, shape.height - height)))
    for index, (color, length, z) in enumerate(((colors.TEAL, 0.5, 0.25), (colors.CORAL, 0.35, 0.45))):
        builder.add_box((width * length, 0.004, 0.025), color, Placement((-width * 0.1 + index * 0.1, front - 0.006, shape.height - height * z)))


def kanban_board(shape: ItemShape, builder: MeshBuilder) -> None:
    """A paper board split into columns of sticky notes."""
    width, height = shape.width * 0.85, 0.9
    front = _panel(builder, shape, width, height, FRAME_DEPTH, colors.CHARCOAL_LIGHT)
    _panel(builder, shape, width - 0.04, height - 0.04, FRAME_DEPTH + 0.004, colors.PAPER, inset=0.02)
    columns = round(shape.width)
    note_colors = (colors.MUSTARD, colors.CORAL, colors.TEAL, colors.LEAF_LIGHT)
    column_width = (width - 0.04) / columns
    for column in range(columns):
        x = -width / 2 + 0.02 + column_width * (column + 0.5)
        if column > 0:
            builder.add_box((0.01, 0.004, height - 0.08), colors.CHARCOAL_LIGHT, Placement((x - column_width / 2, front - 0.006, shape.height - height / 2)))
        for note in range(4 - column % 2):
            nx = x + (-0.12 if note % 2 == 0 else 0.12) * column_width
            nz = shape.height - 0.16 - (note // 2) * 0.22 - (note % 2) * 0.05
            builder.add_box((column_width * 0.32, 0.006, 0.14), note_colors[(column + note) % len(note_colors)], Placement((nx, front - 0.007, nz)))


def clock(shape: ItemShape, builder: MeshBuilder) -> None:
    """A round off-white face in a charcoal rim, its hands at ten past ten."""
    radius = min(shape.width, shape.depth) * 0.17
    centre = (0.0, _wall_y(shape), shape.height - radius)
    builder.add_prism(radius, 0.04, 16, colors.CHARCOAL, Placement(centre, FACE_TURN))
    builder.add_prism(radius * 0.86, 0.045, 16, colors.OFF_WHITE, Placement(centre, FACE_TURN))
    front = _wall_y(shape) - 0.05
    for angle, length in ((math.radians(-60), 0.55), (math.radians(60), 0.8)):
        hand = radius * length
        builder.add_box(
            (0.012, 0.004, hand),
            colors.CHARCOAL,
            Placement((math.sin(angle) * hand / 2, front, centre[2] + math.cos(angle) * hand / 2), (0, angle, 0)),
        )


def television(shape: ItemShape, builder: MeshBuilder) -> None:
    """A slim charcoal screen, glowing when on."""
    width = shape.width * 0.7
    height = width * 0.5625
    front = _panel(builder, shape, width, height, 0.05, colors.CHARCOAL, bevel=Bevel(0.006))
    screen = colors.SCREEN_ON if shape.is_on else colors.SCREEN_OFF
    builder.add_box((width - 0.04, 0.004, height - 0.04), screen, Placement((0, front - 0.002, shape.height - height / 2)))


def sign(shape: ItemShape, builder: MeshBuilder) -> None:
    """A charcoal plaque lettered CTO in off-white."""
    width, height = shape.width * 0.55, 0.3
    front = _panel(builder, shape, width, height, FRAME_DEPTH, colors.CHARCOAL, bevel=Bevel(0.006))
    letter_w, letter_h = width * 0.22, height * 0.5
    z = shape.height - height / 2
    for index, strokes in enumerate(_LETTERS):
        x0 = (index - 1) * letter_w * 1.3
        for sx, sz, sw, sh in strokes:
            builder.add_box(
                (sw * letter_w, 0.006, sh * letter_h),
                colors.OFF_WHITE,
                Placement((x0 + (sx - 0.5) * letter_w, front - 0.003, z + (sz - 0.5) * letter_h)),
            )


_STROKE = 0.25
_LETTERS = (
    ((0.125, 0.5, _STROKE, 1.0), (0.5, 0.875, 1.0, _STROKE), (0.5, 0.125, 1.0, _STROKE)),
    ((0.5, 0.875, 1.0, _STROKE), (0.5, 0.5, _STROKE, 1.0)),
    ((0.125, 0.5, _STROKE, 1.0), (0.875, 0.5, _STROKE, 1.0), (0.5, 0.875, 1.0, _STROKE), (0.5, 0.125, 1.0, _STROKE)),
)
"""C, T and O as strokes: (x, z) centre, width and height, in shares of a letter's box."""


def wall_shelf(shape: ItemShape, builder: MeshBuilder) -> None:
    """A wooden plank on two charcoal brackets, books and a plant on it."""
    width, depth = shape.width * 0.8, 0.22
    plank_z = shape.height - 0.3
    y = _wall_y(shape) - depth / 2
    builder.add_box((width, depth, 0.03), colors.WOOD, Placement((0, y, plank_z)), cuts=(2, 0, 0))
    for x in (-width / 3, width / 3):
        builder.add_box((0.02, depth * 0.8, 0.12), colors.CHARCOAL, Placement((x, _wall_y(shape) - depth * 0.4, plank_z - 0.075)))
    _books(builder, -width / 2 + 0.04, width * 0.5, y, plank_z + 0.015, 0.26, depth * 0.8)
    builder.add_frustum(0.04, 0.05, 0.08, 8, colors.TERRACOTTA, Placement((width / 2 - 0.1, y, plank_z + 0.015)))
    builder.add_blob((0.07, 0.07, 0.06), colors.LEAF, Placement((width / 2 - 0.1, y, plank_z + 0.14)))


def bookshelf(shape: ItemShape, builder: MeshBuilder) -> None:
    """A wooden bookcase from the floor to the item's height, a shelf of books every BOOK_SHELF_PITCH."""
    width, depth = shape.width * 0.85, 0.32
    y = _wall_y(shape) - depth / 2
    side = 0.03
    builder.add_box((width, 0.02, shape.height), colors.WOOD_DARK, Placement((0, _wall_y(shape) - 0.01, shape.height / 2)))
    for x in (-width / 2 + side / 2, width / 2 - side / 2):
        builder.add_box((side, depth, shape.height), colors.WOOD, Placement((x, y, shape.height / 2)), cuts=(0, 0, 3))
    shelves = max(1, round(shape.height / BOOK_SHELF_PITCH))
    pitch = shape.height / shelves
    for shelf in range(shelves + 1):
        bottom = min(shelf * pitch, shape.height - side)
        builder.add_box((width - 2 * side, depth, side), colors.WOOD, Placement((0, y, bottom + side / 2)))
        if shelf < shelves:
            _books(builder, -width / 2 + side + 0.02, width - 2 * side - 0.04, y, bottom + side, pitch * 0.75, depth * 0.85, seed=shelf)


def _books(builder: MeshBuilder, left: float, span: float, y: float, base: float, tallest: float, depth: float, seed: int = 0) -> None:
    """A row of upright books of varied widths and heights from `left` across `span`."""
    x = left
    index = seed
    while True:
        width = 0.035 + 0.015 * (index % 3)
        if x + width > left + span:
            return
        height = tallest * (0.7 + 0.1 * ((index * 7) % 4))
        builder.add_box((width - 0.004, depth, height), colors.BOOKS[index % len(colors.BOOKS)], Placement((x + width / 2, y, base + height / 2)))
        x += width
        index += 1
