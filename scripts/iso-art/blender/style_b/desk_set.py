"""Style B's desk, task chair, monitor with its keyboard, and potted plant:
low-poly hard surface in the B palette, chamfered only where an edge
catches the light, sized by the office manifest through the height line
and placed by the numbers in `ergonomics`.

Each builder fills a MeshBuilder in the item's own frame, the way the
furniture library does: the footprint centred on the origin, the front
(the side a sitter uses) toward -Y, a surface item standing on z = 0.
"""

import math

from office3d.meshes import Bevel, MeshBuilder, Placement

from . import palette
from .ergonomics import (
    DESK_DEPTH,
    DESK_INSET,
    DESK_TOP,
    DESK_TOP_THICKNESS,
    KEYBOARD_INSET,
    KEYBOARD_SIZE,
    SEAT_DEPTH,
    SEAT_HEIGHT,
    SEAT_PULL,
    SEAT_WIDTH,
)

CHAMFER = Bevel(0.025)
"""Style B's one chamfer, on the large edges that catch the key light: desk tops, cushions, pots."""
SMALL_CHAMFER = Bevel(0.012)
"""The same chamfer scaled down for parts too thin to carry 2.5 cm: drawer fronts, monitors."""
DESK_END_MARGIN = 0.02
"""Desks fill their footprints, so desks placed end to end read as one run and an L as an L."""
CHAIR_TOP = 1.001
"""The manifest's CUSHIONED_CHAIR height through the height line."""
MONITOR_RISE = 0.673
"""The manifest's PC top above the desk it stands on, through the height line."""


def build_desk(builder: MeshBuilder, footprint_width: float) -> None:
    """A two-seat desk: an oak top on two panel ends, a modesty panel at the
    back and a drawer pedestal in the middle, clear of both sitters' knees."""
    width = footprint_width - 2 * DESK_END_MARGIN
    half_w, half_d = width / 2, DESK_DEPTH / 2
    under_top = DESK_TOP - DESK_TOP_THICKNESS
    builder.add_box((width, DESK_DEPTH, DESK_TOP_THICKNESS), palette.OAK, Placement((0, 0, under_top + DESK_TOP_THICKNESS / 2)), CHAMFER, cuts=(4, 2, 0))
    end_thickness = 0.045
    for side in (-1, 1):
        x = side * (half_w - 0.06)
        builder.add_box((end_thickness, DESK_DEPTH - 0.06, under_top), palette.OAK_SHADE, Placement((x, 0, under_top / 2)), SMALL_CHAMFER, cuts=(0, 2, 2))
    builder.add_box((width - 0.2, 0.025, under_top - 0.28), palette.OAK_SHADE, Placement((0, half_d - 0.08, 0.28 + (under_top - 0.28) / 2)), cuts=(4, 0, 1))
    _add_pedestal(builder, under_top)


def _add_pedestal(builder: MeshBuilder, under_top: float) -> None:
    pedestal_width, pedestal_depth = 0.36, 0.56
    front_y = -DESK_DEPTH / 2 + 0.06
    centre_y = front_y + pedestal_depth / 2
    builder.add_box((pedestal_width, pedestal_depth, under_top - 0.02), palette.OAK_SHADE, Placement((0, centre_y, (under_top - 0.02) / 2)), SMALL_CHAMFER, cuts=(1, 2, 2))
    drawer_height = (under_top - 0.08) / 3
    for index in range(3):
        z = 0.05 + drawer_height * (index + 0.5)
        builder.add_box((pedestal_width - 0.04, 0.02, drawer_height - 0.025), palette.OAK, Placement((0, front_y - 0.01, z)), SMALL_CHAMFER)
        builder.add_box((0.12, 0.016, 0.014), palette.CHARCOAL, Placement((0, front_y - 0.026, z + drawer_height * 0.25)))


def build_task_chair(builder: MeshBuilder) -> None:
    """A swivel chair whose seat stands SEAT_PULL toward the desk from the
    footprint's centre, so its front edge stops SEAT_GAP short of the desk."""
    seat_y = -SEAT_PULL
    cushion = 0.075
    builder.add_box((SEAT_WIDTH, SEAT_DEPTH, cushion), palette.UPHOLSTERY, Placement((0, seat_y, SEAT_HEIGHT - cushion / 2)), Bevel(0.025, 2), cuts=(2, 2, 0))
    back_bottom = SEAT_HEIGHT + 0.09
    back_height = CHAIR_TOP - back_bottom
    back_y = seat_y + SEAT_DEPTH / 2 + 0.02
    builder.add_frustum((0.44, 0.07), (0.40, 0.06), back_height, palette.UPHOLSTERY, Placement((0, back_y, back_bottom), (-0.1, 0, 0)), Bevel(0.025, 2))
    builder.add_box((0.05, 0.04, back_bottom - SEAT_HEIGHT + 0.12), palette.CHARCOAL, Placement((0, back_y + 0.03, SEAT_HEIGHT + 0.0)), SMALL_CHAMFER)
    builder.add_box((0.05, 0.22, 0.03), palette.CHARCOAL, Placement((0, back_y - 0.08, SEAT_HEIGHT - cushion - 0.02)))
    _add_armrests(builder, seat_y)
    _add_swivel_base(builder, seat_y, SEAT_HEIGHT - cushion)


def _add_armrests(builder: MeshBuilder, seat_y: float) -> None:
    pad_z = SEAT_HEIGHT + 0.19
    for side in (-1, 1):
        x = side * (SEAT_WIDTH / 2 + 0.02)
        builder.add_box((0.03, 0.03, pad_z - SEAT_HEIGHT + 0.06), palette.CHARCOAL, Placement((x, seat_y + 0.06, (pad_z + SEAT_HEIGHT - 0.06) / 2)))
        builder.add_box((0.055, 0.24, 0.03), palette.CHARCOAL, Placement((x, seat_y + 0.03, pad_z)), SMALL_CHAMFER)


def _add_swivel_base(builder: MeshBuilder, seat_y: float, seat_bottom: float) -> None:
    hub_z = 0.09
    builder.add_prism(0.03, seat_bottom - hub_z, 8, palette.CHARCOAL, Placement((0, seat_y, hub_z)))
    builder.add_prism(0.05, 0.05, 8, palette.CHARCOAL, Placement((0, seat_y, hub_z - 0.015)))
    spoke_length = 0.3
    for index in range(5):
        angle = 2 * math.pi * index / 5 + math.pi / 2
        dx, dy = math.cos(angle), math.sin(angle)
        centre = (dx * spoke_length / 2, seat_y + dy * spoke_length / 2, hub_z)
        builder.add_box((spoke_length, 0.045, 0.03), palette.CHARCOAL, Placement(centre, (0, 0, angle)))
        builder.add_ico(0.028, palette.CHARCOAL, Placement((dx * spoke_length, seat_y + dy * spoke_length, 0.028)))


def build_monitor_and_keyboard(builder: MeshBuilder, screen_on: bool) -> None:
    """A monitor on a stand and a keyboard and mouse before it. The keyboard's
    front edge is KEYBOARD_INSET behind the front edge of the desk under it,
    which stands DESK_INSET inside the tile."""
    keyboard_front = -(0.5 - DESK_INSET - KEYBOARD_INSET)
    width, depth, height = KEYBOARD_SIZE
    plate = 0.004
    keyboard_y = keyboard_front + depth / 2
    builder.add_box((width, depth, height - plate), palette.CHARCOAL, Placement((0, keyboard_y, (height - plate) / 2)), Bevel(0.006))
    builder.add_box((width - 0.03, depth - 0.03, plate), palette.PANEL, Placement((0, keyboard_y, height - plate / 2)))
    builder.add_box((0.06, 0.1, 0.03), palette.CHARCOAL, Placement((-(width / 2 + 0.09), keyboard_front + 0.06, 0.015)), Bevel(0.01))
    builder.add_box((0.21, 0.28, 0.003), palette.PAPER, Placement((width / 2 + 0.17, keyboard_front + 0.16, 0.0015), (0, 0, 0.12)))
    stand_y = 0.13
    builder.add_box((0.24, 0.17, 0.014), palette.CHARCOAL, Placement((0, stand_y, 0.007)), Bevel(0.006))
    screen_bottom = MONITOR_RISE - 0.34
    builder.add_box((0.045, 0.035, screen_bottom + 0.06), palette.CHARCOAL, Placement((0, stand_y + 0.03, (screen_bottom + 0.06) / 2)))
    builder.add_box((0.58, 0.035, 0.34), palette.CHARCOAL, Placement((0, stand_y, screen_bottom + 0.17)), SMALL_CHAMFER)
    screen = palette.PAPER if screen_on else palette.PANEL
    builder.add_box((0.54, 0.004, 0.30), screen, Placement((0, stand_y - 0.0195, screen_bottom + 0.17)))


def build_potted_plant(builder: MeshBuilder, height: float) -> None:
    """A square charcoal pot with a clump of long blades fanning out of it,
    the reference's spiky office grass."""
    pot_height = 0.38
    builder.add_frustum((0.28, 0.28), (0.36, 0.36), pot_height, palette.POT, Placement((0, 0, 0)), CHAMFER)
    builder.add_box((0.31, 0.31, 0.02), palette.FLOOR_SEAM, Placement((0, 0, pot_height - 0.03)))
    blades = 22
    golden_angle = math.pi * (3 - math.sqrt(5))
    for index in range(blades):
        turn = index * golden_angle
        lean = 0.12 + 0.42 * ((index * 7) % blades) / blades
        length = (height - pot_height) * (0.62 + 0.38 * ((index * 5) % blades) / blades) / math.cos(lean)
        color = palette.LEAF_LIGHT if index % 3 == 0 else palette.LEAF
        root = (0.05 * math.cos(turn), 0.05 * math.sin(turn), pot_height - 0.03)
        builder.add_frustum((0.05, 0.014), (0.004, 0.004), length, color, Placement(root, (lean, 0, turn + math.pi / 2)))
