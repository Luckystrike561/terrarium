"""Props no manifest item stands for, placed by rule rather than by hand:
a laptop for every sitter who has no PC to type on. Each is built in the
seat's frame (`ergonomics`), so the office places it at the seat it
belongs to and its keys land under that sitter's solved hands.

- LAPTOP: on the desk or table a drawn-up chair faces, its key field where
  a PC's keyboard would be, its keys as high.
- LAP_LAPTOP: on the thighs of a sitter with nothing of desk height before
  the seat (a sofa, a stool), its base on their highest point under it.
"""

import math
from collections.abc import Callable

from .archetypes.shapes import FINE_CHAMFER
from .ergonomics import DESK_TOP, LAP_BASE_BOTTOM, LAPTOP_KEY_FIELD, LAPTOP_PALM_REST, LAPTOP_SIZE, KeyboardTarget, keyboard_target, lap_keyboard_target
from .meshes import MeshBuilder, Placement
from .palette import PANEL, PANEL_LIGHT, SCREEN_ON

KEY_PLATE = 0.004
LID_SIZE = (LAPTOP_SIZE[0], 0.008, 0.2)
LID_OPEN_DEG = 15.0
"""The lid leans back this far past upright."""
SCREEN_INSET = 0.015

DESK_POSE = "desk"
LAP_POSE = "lap"
POSE_TARGETS: dict[str, Callable[[], KeyboardTarget]] = {DESK_POSE: keyboard_target, LAP_POSE: lap_keyboard_target}
"""Where the hands go in each seated pose."""
POSE_CLIPS = {DESK_POSE: "type", LAP_POSE: "type_lap"}
"""The character's typing clip for each pose."""
POSE_PROPS = {DESK_POSE: "LAPTOP", LAP_POSE: "LAP_LAPTOP"}
"""The laptop a sitter in each pose types on when nothing else gives them a keyboard."""


def build_laptop(builder: MeshBuilder, target: KeyboardTarget, base_bottom: float) -> None:
    """A light grey laptop whose key field's near edge is the target's
    keyboard front, its base on `base_bottom`, its lid open and lit."""
    width, depth, height = LAPTOP_SIZE
    near_y = target.keyboard_front_y + LAPTOP_PALM_REST
    far_y = near_y - depth
    builder.add_box((width, depth, height - KEY_PLATE), PANEL_LIGHT, Placement((0, (near_y + far_y) / 2, base_bottom + (height - KEY_PLATE) / 2)), FINE_CHAMFER)
    field_width, field_depth = LAPTOP_KEY_FIELD
    builder.add_box((field_width, field_depth, KEY_PLATE), PANEL, Placement((0, target.keyboard_front_y - field_depth / 2, base_bottom + height - KEY_PLATE / 2)))
    lean = math.radians(LID_OPEN_DEG)
    hinge = (far_y + LID_SIZE[1] / 2, base_bottom + height - KEY_PLATE)
    up = (-math.sin(lean), math.cos(lean))
    lid_centre = (hinge[0] + up[0] * LID_SIZE[2] / 2, hinge[1] + up[1] * LID_SIZE[2] / 2)
    builder.add_box(LID_SIZE, PANEL_LIGHT, Placement((0, lid_centre[0], lid_centre[1]), (lean, 0, 0)), FINE_CHAMFER)
    toward_sitter = (math.cos(lean), math.sin(lean))
    offset = LID_SIZE[1] / 2 + 0.001
    screen = (LID_SIZE[0] - 2 * SCREEN_INSET, 0.002, LID_SIZE[2] - 2 * SCREEN_INSET)
    builder.add_box(screen, SCREEN_ON, Placement((0, lid_centre[0] + toward_sitter[0] * offset, lid_centre[1] + toward_sitter[1] * offset), (lean, 0, 0)))


def build_desk_laptop(builder: MeshBuilder) -> None:
    build_laptop(builder, keyboard_target(), DESK_TOP)


def build_lap_laptop(builder: MeshBuilder) -> None:
    build_laptop(builder, lap_keyboard_target(), LAP_BASE_BOTTOM)


PROPS: dict[str, Callable[[MeshBuilder], None]] = {"LAPTOP": build_desk_laptop, "LAP_LAPTOP": build_lap_laptop}
