"""The numbers that put a seated worker's hands on a keyboard, shared by the
furniture and laptops modelled from them and the seated poses solved
against them, so moving one moves the other.

Everything is measured in the seat's frame: the origin is on the floor
under the seat point (the middle of the seat cushion), heights are above
the floor, the sitter faces -Y, +X is the sitter's left. A chair at a desk
stands SEAT_PULL toward it, and the office puts a sitter's root at the
origin of its seat's frame.

Two keyboards are typed on: the one on a desk, a PC's or a laptop's at the
same place, and a laptop resting on the sitter's thighs where nothing of
desk height stands before the seat.
"""

from dataclasses import dataclass

from .units import height_m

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


LAPTOP_SIZE = (0.30, 0.22, KEYBOARD_SIZE[2])
"""A laptop's base: width, depth and height, the height a desk keyboard's so its keys stand where a PC's do."""
LAPTOP_PALM_REST = 0.08
"""The base's near edge stands this far in front of its key field."""
LAPTOP_KEY_FIELD = (0.27, 0.12)
LAP_KEY_FIELD_FRONT_Y = -0.16
"""On a lap, the key field's near edge: the base reaches from just before the belly to the knees."""
LAP_BASE_BOTTOM = 0.6108
"""A laptop on the lap rests on the thighs' highest point under it, measured
on the seated figure when the character is built."""


@dataclass(frozen=True, slots=True)
class KeyboardTarget:
    """Where the hands go, in the seat's frame."""

    near_edge_y: float
    """The front edge of what the keyboard stands on: the desk's, or the laptop's on a lap."""
    keyboard_front_y: float
    home_row_y: float
    key_top_z: float
    half_span: float


def keyboard_target() -> KeyboardTarget:
    """A keyboard on a desk, a PC's or a laptop's."""
    desk_edge_y = -(SEAT_GAP + SEAT_DEPTH / 2)
    keyboard_front_y = desk_edge_y - KEYBOARD_INSET
    return KeyboardTarget(
        near_edge_y=desk_edge_y,
        keyboard_front_y=keyboard_front_y,
        home_row_y=keyboard_front_y - HOME_ROW_FROM_FRONT,
        key_top_z=DESK_TOP + KEYBOARD_SIZE[2],
        half_span=HOME_ROW_HALF_SPAN,
    )


def lap_keyboard_target() -> KeyboardTarget:
    """A laptop resting on the thighs."""
    return KeyboardTarget(
        near_edge_y=LAP_KEY_FIELD_FRONT_Y + LAPTOP_PALM_REST,
        keyboard_front_y=LAP_KEY_FIELD_FRONT_Y,
        home_row_y=LAP_KEY_FIELD_FRONT_Y - HOME_ROW_FROM_FRONT,
        key_top_z=LAP_BASE_BOTTOM + LAPTOP_SIZE[2],
        half_span=HOME_ROW_HALF_SPAN,
    )
