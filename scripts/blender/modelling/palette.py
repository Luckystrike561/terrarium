"""The diorama's flat colours: teal, coral and wood over warm neutrals.

A model names its materials after these keys, and the Godot client finds the
screen and contact shadow materials by name, so a key is part of what a
model exports. Colours are sRGB hex, as a designer picks them.
"""

COLORS: dict[str, str] = {
    "wood": "#c9965f",
    "wood_dark": "#8b5a36",
    "teal": "#2f9e96",
    "teal_dark": "#1e6f69",
    "teal_light": "#7cc9bf",
    "coral": "#f07a68",
    "coral_dark": "#c95a4b",
    "cream": "#f2ebdd",
    "white": "#fbf9f4",
    "paper": "#f6f1e2",
    "charcoal": "#3b3e47",
    "black": "#23252b",
    "metal": "#b7bcc5",
    "metal_dark": "#6c717b",
    "leaf": "#4dab68",
    "leaf_dark": "#2e8550",
    "soil": "#5a3b26",
    "terracotta": "#c76f4a",
    "yellow": "#f2c94c",
    "blue": "#5a80d6",
    "purple": "#9a70d6",
    "glass": "#bfe3f0",
    "sage": "#8fb39a",
    "mustard": "#e0a93b",
    "navy": "#2c3e66",
    "red": "#d9534f",
    "orange": "#f29b3c",
    "pink": "#e88fb0",
    "grey": "#9aa0a8",
    "light_grey": "#d9dcdf",
    "sand": "#e3cfa6",
    "skin": "#f2c6a0",
    "hair": "#5a3b26",
    "top": "#2f9e96",
    "bottom": "#3b4a66",
    "shoes": "#3b2a20",
    "eyes": "#23252b",
}
# Drawn dark while the item is off and glowing while it is on, by the Godot client.
SCREEN = "screen"
SCREEN_COLOR = "#1d2430"
# The soft shadow an item casts on what it stands on: black, its baked darkness in the vertex alpha.
CONTACT_SHADOW = "contact_shadow"


def linear_rgb(hex_color: str) -> tuple[float, float, float]:
    """The linear RGB Blender and glTF store for an sRGB hex colour."""
    red, green, blue = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    return _linear(red), _linear(green), _linear(blue)


def _linear(srgb: float) -> float:
    if srgb <= 0.04045:
        return srgb / 12.92
    return ((srgb + 0.055) / 1.055) ** 2.4
