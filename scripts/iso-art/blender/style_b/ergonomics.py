"""The numbers that put a seated worker's hands on the keyboard, shared by the
desk set that is modelled from them and the seated pose that is solved
against them, so moving one moves the other.

Everything is measured in the seat's frame: the origin is on the floor
under the seat point (the middle of the seat cushion), heights are above
the floor, the sitter faces -Y, +X is the sitter's left. The desk, the
chair and the keyboard are placed in the same frame by the desk set, and
the zone puts a sitter's root at the origin of its seat's frame.
"""

from dataclasses import dataclass

from office3d.units import height_m

DESK_DEPTH = 0.80
DESK_INSET = (1.0 - DESK_DEPTH) / 2
"""A desk one tile deep is centred on it: its front edge stands this far inside the tile."""
DESK_TOP_THICKNESS = 0.035
DESK_TOP = height_m(12)
"""The manifest's DESK height through the office's height line: 0.732 m."""

KEYBOARD_INSET = 0.10
"""Front edge of the keyboard behind the desk's front edge (the brief allows 0.08 to 0.12)."""
KEYBOARD_SIZE = (0.44, 0.14, 0.022)
HOME_ROW_FROM_FRONT = 0.055
"""The home row's line behind the keyboard's front edge."""
HOME_ROW_HALF_SPAN = 0.075
"""Each hand rests this far either side of the keyboard's middle: index fingers on F and J."""

SEAT_HEIGHT = height_m(6)
"""The manifest's chair seatZ through the height line: 0.463 m."""
SEAT_DEPTH = 0.46
SEAT_WIDTH = 0.48
SEAT_GAP = 0.15
"""The seat's front edge before the desk's front edge (the brief allows 0.12 to 0.18)."""

TILE = 1.0
SEAT_PULL = TILE / 2 + DESK_INSET - SEAT_GAP - SEAT_DEPTH / 2
"""How far the seat point stands from its tile's centre toward the desk: the
seat rule puts a seat at the centre of the chair's tile, a whole tile from
the desk's, and a chair at the tile's centre would leave its seat 0.37 m
short of the desk."""


@dataclass(frozen=True, slots=True)
class KeyboardTarget:
    """Where the hands go, in the seat's frame."""

    desk_edge_y: float
    keyboard_front_y: float
    home_row_y: float
    key_top_z: float
    half_span: float


def keyboard_target() -> KeyboardTarget:
    desk_edge_y = -(SEAT_GAP + SEAT_DEPTH / 2)
    keyboard_front_y = desk_edge_y - KEYBOARD_INSET
    return KeyboardTarget(
        desk_edge_y=desk_edge_y,
        keyboard_front_y=keyboard_front_y,
        home_row_y=keyboard_front_y - HOME_ROW_FROM_FRONT,
        key_top_z=DESK_TOP + KEYBOARD_SIZE[2],
        half_span=HOME_ROW_HALF_SPAN,
    )
