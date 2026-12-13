"""The monitor and keyboard, the coffee machine and the wall screen. What
differs between `on` and `off` (a lit screen, an LED, steam) is a part of
that state only."""

from ..materials import glowing
from ..meshes import Bevel
from ..palette import CHARCOAL, CHARCOAL_DARK, CORAL, LED_ON, MUSTARD, OFF_WHITE, OFF_WHITE_SHADE, SCREEN_OFF, SCREEN_ON, SKY, STEAM, STEEL, TEAL_LIGHT
from .shapes import blob, box, cylinder
from .spec import ItemParts, ItemSpec

ON = "on"
OFF = "off"

MONITOR_WIDTH = 0.56
MONITOR_DEPTH = 0.035
MONITOR_Y = 0.17
MONITOR_LIFT = 0.16
SCREEN_MARGIN = 0.02
FOOT_SIZE = (0.22, 0.14, 0.015)
NECK_SIZE = (0.05, 0.03)
KEYBOARD_SIZE = (0.42, 0.14, 0.018)
KEYBOARD_Y = -0.17

MACHINE_SIZE = (0.3, 0.3)
MACHINE_BACK_Y = 0.12
DRIP_TRAY_HEIGHT = 0.02

TV_END_MARGIN = 0.15
TV_ASPECT = 9 / 16
TV_DEPTH = 0.05
TV_STANDOFF = 0.02
TV_BEZEL = 0.025
TV_BARS = ((0.18, CORAL), (0.32, TEAL_LIGHT), (0.24, MUSTARD), (0.4, TEAL_LIGHT))


def build_monitor(spec: ItemSpec, parts: ItemParts) -> None:
    """A monitor on a stand at the back of its tile, its screen up to the
    item's height, and a keyboard in front of it."""
    body = parts.body
    foot_x, foot_y, foot_z = FOOT_SIZE
    box(body, (-foot_x / 2, MONITOR_Y - foot_y / 2, 0), (foot_x / 2, MONITOR_Y + foot_y / 2, foot_z), CHARCOAL)
    box(body, (-NECK_SIZE[0] / 2, MONITOR_Y + 0.01, foot_z), (NECK_SIZE[0] / 2, MONITOR_Y + 0.01 + NECK_SIZE[1], MONITOR_LIFT + 0.05), CHARCOAL)
    front = MONITOR_Y - MONITOR_DEPTH / 2
    box(body, (-MONITOR_WIDTH / 2, front, MONITOR_LIFT), (MONITOR_WIDTH / 2, front + MONITOR_DEPTH, spec.height), CHARCOAL_DARK, Bevel(0.006))
    screen_low = (-MONITOR_WIDTH / 2 + SCREEN_MARGIN, front - 0.003, MONITOR_LIFT + SCREEN_MARGIN)
    screen_high = (MONITOR_WIDTH / 2 - SCREEN_MARGIN, front, spec.height - SCREEN_MARGIN)
    box(parts.state(ON), screen_low, screen_high, glowing(SCREEN_ON))
    box(parts.state(OFF), screen_low, screen_high, SCREEN_OFF)
    key_x, key_y, key_z = KEYBOARD_SIZE
    box(body, (-key_x / 2, KEYBOARD_Y - key_y / 2, 0), (key_x / 2, KEYBOARD_Y + key_y / 2, key_z), OFF_WHITE_SHADE, Bevel(0.004))


def build_coffee_machine(spec: ItemSpec, parts: ItemParts) -> None:
    """An espresso machine at the back of its tile: a charcoal body under a
    steel top, a spout over a cup on a drip tray, an LED that is lit and
    steam that rises when it is on."""
    body = parts.body
    half_x = MACHINE_SIZE[0] / 2
    back = MACHINE_BACK_Y + MACHINE_SIZE[1] / 2
    front = back - MACHINE_SIZE[1]
    top = spec.height - 0.02
    box(body, (-half_x, front + 0.12, 0), (half_x, back, top), CHARCOAL_DARK, Bevel(0.01), cuts=(0, 0, 2))
    box(body, (-half_x, front, top * 0.62), (half_x, front + 0.12, top), CHARCOAL_DARK, Bevel(0.01))
    box(body, (-half_x, front, top), (half_x, back, spec.height), STEEL)
    box(body, (-0.1, front - 0.02, 0), (0.1, front + 0.12, DRIP_TRAY_HEIGHT), STEEL)
    cylinder(body, 0, front + 0.05, (top * 0.62 - 0.06, top * 0.62), 0.025, STEEL, sides=8)
    cylinder(body, 0, front + 0.05, (DRIP_TRAY_HEIGHT, DRIP_TRAY_HEIGHT + 0.07), 0.035, OFF_WHITE, sides=10)
    led_low, led_high = (half_x - 0.06, front - 0.004, top * 0.8), (half_x - 0.03, front, top * 0.8 + 0.025)
    box(parts.state(ON), led_low, led_high, glowing(LED_ON))
    box(parts.state(OFF), led_low, led_high, CHARCOAL)
    on = parts.state(ON)
    for index, (dx, dz) in enumerate(((0.0, 0.14), (0.02, 0.2), (-0.015, 0.26))):
        blob(on, (dx, front + 0.05, top * 0.62 - 0.18 + dz), 0.02 + 0.006 * index, STEAM)


def build_wall_screen(spec: ItemSpec, parts: ItemParts) -> None:
    """A wall screen, top at the item's height, that shows a bar chart when on."""
    width = spec.width - 2 * TV_END_MARGIN
    height = width * TV_ASPECT
    bottom = spec.height - height
    front = -TV_STANDOFF - TV_DEPTH
    body = parts.body
    box(body, (-0.15, -TV_STANDOFF, bottom + height * 0.3), (0.15, 0, bottom + height * 0.7), CHARCOAL)
    box(body, (-width / 2, front, bottom), (width / 2, -TV_STANDOFF, spec.height), CHARCOAL_DARK, Bevel(0.008))
    screen_low = (-width / 2 + TV_BEZEL, front - 0.003, bottom + TV_BEZEL)
    screen_high = (width / 2 - TV_BEZEL, front, spec.height - TV_BEZEL)
    box(parts.state(OFF), screen_low, screen_high, SCREEN_OFF)
    on = parts.state(ON)
    box(on, screen_low, screen_high, glowing("#24476b"))
    plot_width = screen_high[0] - screen_low[0] - 0.2
    bar_width = plot_width / (2 * len(TV_BARS))
    for index, (share, color) in enumerate(TV_BARS):
        x0 = screen_low[0] + 0.1 + (2 * index + 0.5) * bar_width
        z0 = screen_low[2] + 0.08
        box(on, (x0, front - 0.006, z0), (x0 + bar_width, front - 0.003, z0 + share * (screen_high[2] - screen_low[2])), glowing(color))
    box(on, (screen_low[0] + 0.08, front - 0.006, screen_low[2] + 0.07), (screen_high[0] - 0.08, front - 0.003, screen_low[2] + 0.08), glowing(SKY))
