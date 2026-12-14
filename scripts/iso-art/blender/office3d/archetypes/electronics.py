"""The monitor and keyboard, the coffee machine and the wall screen in
direction B. What differs between `on` and `off` (a lit screen, an LED,
steam) is a part of that state only."""

from ..ergonomics import DESK_INSET, KEYBOARD_INSET, KEYBOARD_SIZE
from ..materials import glowing
from ..meshes import Placement
from ..palette import ACCENT, ACCENT_CHAIR, BINDER_BLUE, BINDER_VIOLET, CHARCOAL, PANEL, PANEL_LIGHT, PAPER, SCREEN_DARK, SCREEN_OFF, SCREEN_ON, UPHOLSTERY
from .shapes import FINE_CHAMFER, SMALL_CHAMFER, blob, box, cylinder
from .spec import ItemParts, ItemSpec

ON = "on"
OFF = "off"

KEY_PLATE = 0.004
"""The key field's plate on top of the keyboard: what the hands rest on."""
STAND_Y = 0.13
SCREEN_SIZE = (0.58, 0.035, 0.34)
BEZEL = 0.02
MOUSE_SIZE = (0.06, 0.1, 0.03)
PAPER_SIZE = (0.21, 0.28, 0.003)
PAPER_AT = (0.39, 0.2, 0.12)
"""The sheet on the desk beside the keyboard: x, y behind the keyboard's front edge, turn."""

MACHINE_SIZE = (0.3, 0.3)
MACHINE_BACK_Y = 0.12
DRIP_TRAY_HEIGHT = 0.02
STEAM_PUFFS = ((0.0, 0.14), (0.02, 0.2), (-0.015, 0.26))

TV_END_MARGIN = 0.15
TV_ASPECT = 9 / 16
TV_DEPTH = 0.05
TV_STANDOFF = 0.02
TV_BEZEL = 0.025
TV_BARS = ((0.18, ACCENT_CHAIR), (0.32, ACCENT), (0.24, UPHOLSTERY), (0.4, BINDER_VIOLET))


def build_monitor(spec: ItemSpec, parts: ItemParts) -> None:
    """A monitor on a stand at the back of its tile, its top at the item's
    height, a keyboard KEYBOARD_INSET behind the front edge of the desk under
    it (DESK_INSET inside the tile), a mouse and a sheet of paper beside it."""
    body = parts.body
    keyboard_front = -(0.5 - DESK_INSET - KEYBOARD_INSET)
    width, depth, height = KEYBOARD_SIZE
    keyboard_y = keyboard_front + depth / 2
    body.add_box((width, depth, height - KEY_PLATE), CHARCOAL, Placement((0, keyboard_y, (height - KEY_PLATE) / 2)), FINE_CHAMFER)
    body.add_box((width - 0.03, depth - 0.03, KEY_PLATE), PANEL, Placement((0, keyboard_y, height - KEY_PLATE / 2)))
    paper_x, paper_y, paper_turn = PAPER_AT
    body.add_box(MOUSE_SIZE, CHARCOAL, Placement((-(width / 2 + 0.09), keyboard_front + 0.06, MOUSE_SIZE[2] / 2)), FINE_CHAMFER)
    body.add_box(PAPER_SIZE, PAPER, Placement((paper_x, keyboard_front + paper_y, PAPER_SIZE[2] / 2), (0, 0, paper_turn)))
    body.add_box((0.24, 0.17, 0.014), CHARCOAL, Placement((0, STAND_Y, 0.007)), FINE_CHAMFER)
    screen_width, screen_depth, screen_height = SCREEN_SIZE
    screen_bottom = spec.height - screen_height
    body.add_box((0.045, screen_depth, screen_bottom + 0.06), CHARCOAL, Placement((0, STAND_Y + 0.03, (screen_bottom + 0.06) / 2)))
    body.add_box(SCREEN_SIZE, CHARCOAL, Placement((0, STAND_Y, screen_bottom + screen_height / 2)), SMALL_CHAMFER)
    glass = (screen_width - 2 * BEZEL, 0.004, screen_height - 2 * BEZEL)
    glass_at = Placement((0, STAND_Y - screen_depth / 2 - 0.002, screen_bottom + screen_height / 2))
    parts.state(ON).add_box(glass, SCREEN_ON, glass_at)
    parts.state(OFF).add_box(glass, SCREEN_OFF, glass_at)


def build_coffee_machine(spec: ItemSpec, parts: ItemParts) -> None:
    """An espresso machine at the back of its tile: a charcoal body under a
    light grey top, a spout over a cup on a drip tray, a teal LED and rising
    steam when it is on."""
    body = parts.body
    half_x = MACHINE_SIZE[0] / 2
    back = MACHINE_BACK_Y + MACHINE_SIZE[1] / 2
    front = back - MACHINE_SIZE[1]
    top = spec.height - 0.02
    box(body, (-half_x, front + 0.12, 0), (half_x, back, top), CHARCOAL, SMALL_CHAMFER, cuts=(0, 0, 2))
    box(body, (-half_x, front, top * 0.62), (half_x, front + 0.12, top), CHARCOAL, SMALL_CHAMFER)
    box(body, (-half_x, front, top), (half_x, back, spec.height), PANEL_LIGHT, FINE_CHAMFER)
    box(body, (-0.1, front - 0.02, 0), (0.1, front + 0.12, DRIP_TRAY_HEIGHT), PANEL_LIGHT)
    cylinder(body, 0, front + 0.05, (top * 0.62 - 0.06, top * 0.62), 0.025, PANEL_LIGHT, sides=8)
    cylinder(body, 0, front + 0.05, (DRIP_TRAY_HEIGHT, DRIP_TRAY_HEIGHT + 0.07), 0.035, PAPER, sides=10)
    led_low, led_high = (half_x - 0.06, front - 0.004, top * 0.8), (half_x - 0.03, front, top * 0.8 + 0.025)
    box(parts.state(ON), led_low, led_high, glowing(ACCENT))
    box(parts.state(OFF), led_low, led_high, PANEL)
    on = parts.state(ON)
    for index, (dx, dz) in enumerate(STEAM_PUFFS):
        blob(on, (dx, front + 0.05, top * 0.62 - 0.18 + dz), 0.02 + 0.006 * index, PAPER)


def build_wall_screen(spec: ItemSpec, parts: ItemParts) -> None:
    """A wall screen, its top at the item's height, that shows a bar chart when on."""
    width = spec.width - 2 * TV_END_MARGIN
    height = width * TV_ASPECT
    bottom = spec.height - height
    front = -TV_STANDOFF - TV_DEPTH
    body = parts.body
    box(body, (-0.15, -TV_STANDOFF, bottom + height * 0.3), (0.15, 0, bottom + height * 0.7), CHARCOAL)
    box(body, (-width / 2, front, bottom), (width / 2, -TV_STANDOFF, spec.height), CHARCOAL, SMALL_CHAMFER)
    screen_low = (-width / 2 + TV_BEZEL, front - 0.003, bottom + TV_BEZEL)
    screen_high = (width / 2 - TV_BEZEL, front, spec.height - TV_BEZEL)
    box(parts.state(OFF), screen_low, screen_high, SCREEN_OFF)
    on = parts.state(ON)
    box(on, screen_low, screen_high, glowing(SCREEN_DARK))
    plot_width = screen_high[0] - screen_low[0] - 0.2
    bar_width = plot_width / (2 * len(TV_BARS))
    for index, (share, color) in enumerate(TV_BARS):
        x0 = screen_low[0] + 0.1 + (2 * index + 0.5) * bar_width
        z0 = screen_low[2] + 0.08
        box(on, (x0, front - 0.006, z0), (x0 + bar_width, front - 0.003, z0 + share * (screen_high[2] - screen_low[2])), glowing(color))
    box(on, (screen_low[0] + 0.08, front - 0.006, screen_low[2] + 0.07), (screen_high[0] - 0.08, front - 0.003, screen_low[2] + 0.08), glowing(BINDER_BLUE))
