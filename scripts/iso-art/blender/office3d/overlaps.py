"""Finds parts of the room that overlap one another. The shell is built of
axis-aligned boxes and flat quads, each part its own island of vertices,
so two parts overlap exactly when their bounds share some volume. Parts that
only touch, face to face, do not count."""

from dataclasses import dataclass

import bpy
import numpy as np

TOUCH_TOLERANCE = 1e-5


@dataclass(frozen=True, slots=True)
class PartBounds:
    owner: str
    low: np.ndarray
    high: np.ndarray


def overlapping_parts(objects: list[bpy.types.Object]) -> list[tuple[str, str]]:
    """Every pair of overlapping parts, each named by its object and its bounds."""
    parts = sorted((bounds for obj in objects for bounds in _part_bounds(obj)), key=lambda part: part.low[0])
    overlaps = []
    for index, part in enumerate(parts):
        for other in parts[index + 1 :]:
            if other.low[0] >= part.high[0] - TOUCH_TOLERANCE:
                break
            if np.all(np.minimum(part.high, other.high) - np.maximum(part.low, other.low) > TOUCH_TOLERANCE):
                overlaps.append((_describe(part), _describe(other)))
    return overlaps


def _part_bounds(obj: bpy.types.Object) -> list[PartBounds]:
    mesh = obj.data
    positions = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", positions)
    positions = positions.reshape(-1, 3) @ np.array(obj.matrix_world.to_3x3()).T + np.array(obj.matrix_world.translation)
    parent = list(range(len(mesh.vertices)))

    def root(vertex: int) -> int:
        while parent[vertex] != vertex:
            parent[vertex] = parent[parent[vertex]]
            vertex = parent[vertex]
        return vertex

    for polygon in mesh.polygons:
        first = root(polygon.vertices[0])
        for vertex in polygon.vertices[1:]:
            parent[root(vertex)] = first
    islands: dict[int, list[int]] = {}
    for vertex in range(len(mesh.vertices)):
        islands.setdefault(root(vertex), []).append(vertex)
    return [PartBounds(obj.name, positions[members].min(axis=0), positions[members].max(axis=0)) for members in islands.values()]


def _describe(part: PartBounds) -> str:
    low = ", ".join(f"{value:.3f}" for value in part.low)
    high = ", ".join(f"{value:.3f}" for value in part.high)
    return f"{part.owner} [{low}] to [{high}]"
