"""The current client's floor and wall colouring, reduced to one flat colour
per tile: a floor tile is the mean of its texture colourised Photoshop-style
(each pixel's luminance, contrast and brightness, then the tile colour's hue
and saturation), a solid wall the colour a 50% grey takes. Rounding follows
the client's, so a flat texture gives exactly the client's colour."""

import math
from collections.abc import Sequence

from .layout import TileColor

Rgba8 = tuple[int, int, int, int]


def colorized_mean(pixels: Sequence[Rgba8], color: TileColor) -> str:
    """`#rrggbb` mean of the opaque pixels, colourised."""
    total = [0, 0, 0]
    count = 0
    for red, green, blue, alpha in pixels:
        if alpha == 0:
            continue
        lightness = _contrast_and_brightness((0.299 * red + 0.587 * green + 0.114 * blue) / 255, color)
        for channel, value in enumerate(_hsl_to_rgb8(color.hue, color.saturation / 100, lightness)):
            total[channel] += value
        count += 1
    if count == 0:
        raise ValueError("a floor texture with no opaque pixel")
    return _hex(tuple(round(value / count) for value in total))


def flat_color(color: TileColor) -> str:
    return _hex(_hsl_to_rgb8(color.hue, color.saturation / 100, _contrast_and_brightness(0.5, color)))


def _contrast_and_brightness(lightness: float, color: TileColor) -> float:
    if color.contrast != 0:
        lightness = 0.5 + (lightness - 0.5) * (100 + color.contrast) / 100
    if color.brightness != 0:
        lightness += color.brightness / 200
    return max(0.0, min(1.0, lightness))


def _hsl_to_rgb8(hue: float, saturation: float, lightness: float) -> tuple[int, int, int]:
    chroma = (1 - abs(2 * lightness - 1)) * saturation
    sector = hue / 60
    second = chroma * (1 - abs(sector % 2 - 1))
    red, green, blue = [
        (chroma, second, 0.0),
        (second, chroma, 0.0),
        (0.0, chroma, second),
        (0.0, second, chroma),
        (second, 0.0, chroma),
        (chroma, 0.0, second),
    ][min(int(sector), 5)]
    offset = lightness - chroma / 2
    return tuple(max(0, min(255, _round_half_up((value + offset) * 255))) for value in (red, green, blue))


def _round_half_up(value: float) -> int:
    """JavaScript's Math.round."""
    return math.floor(value + 0.5)


def _hex(rgb: Sequence[int]) -> str:
    return "#" + "".join(f"{value:02x}" for value in rgb)
