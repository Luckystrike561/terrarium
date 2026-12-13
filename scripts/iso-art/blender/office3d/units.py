"""World units of the 3D office and how the manifest's heights become metres.

One Blender unit is one grid tile, and the office takes it as one metre: the
2D worker, 32 px tall, then stands 1.63 m at the camera's 19.6 px per unit
of height, and its 40 px walls 2.04 m. Grid (col, row) at a height maps to
Blender (col, -row, height), which the glTF exporter turns into Godot's
(col, height, row).

The manifest's heights are the 2D art's, in screen px, and the art is a
cartoon: its seat sits at half its desk's height, which no office does. No
single factor turns 6 px into a 0.45 m seat and 12 px into a 0.75 m desk, so
every height the manifest gives goes through one straight line instead, the
one closest (least squares) to three ergonomic anchors at the heights the
manifest gives those items. Every item keeps its manifest height's order and
spacing, and a changed height moves its model.
"""

from typing import NamedTuple

from mathutils import Vector


class HeightAnchor(NamedTuple):
    manifest_px: float
    metres: float


HEIGHT_ANCHORS = (
    HeightAnchor(6, 0.45),
    HeightAnchor(12, 0.75),
    HeightAnchor(27, 1.40),
)
"""A chair seat (`seatZ` 6), a desk top (`DESK` heightZ 12) and the top of a
monitor standing on it (`PC` heightZ 27)."""


def _fit(anchors: tuple[HeightAnchor, ...]) -> tuple[float, float]:
    mean_px = sum(anchor.manifest_px for anchor in anchors) / len(anchors)
    mean_m = sum(anchor.metres for anchor in anchors) / len(anchors)
    spread = sum((anchor.manifest_px - mean_px) ** 2 for anchor in anchors)
    slope = sum((anchor.manifest_px - mean_px) * (anchor.metres - mean_m) for anchor in anchors) / spread
    return mean_m - slope * mean_px, slope


HEIGHT_INTERCEPT_M, METRES_PER_MANIFEST_PX = _fit(HEIGHT_ANCHORS)


def height_m(manifest_px: float) -> float:
    """How high above the floor a manifest height stands."""
    return HEIGHT_INTERCEPT_M + METRES_PER_MANIFEST_PX * manifest_px


def rise_m(manifest_px: float) -> float:
    """How tall a part `manifest_px` tall in the 2D art stands, measured from
    another manifest height rather than the floor."""
    return METRES_PER_MANIFEST_PX * manifest_px


def grid_to_world(col: float, row: float, height: float = 0.0) -> Vector:
    return Vector((col, -row, height))
