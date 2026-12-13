"""One model being built: low-poly solids in flat colours, gathered in one mesh.

Every face is cut into cells no wider than AO_CELL, so the ambient occlusion
baked into its vertex colours shades it smoothly. A furniture model leaves
its solids' bottom faces out, since the camera looks down at 30° and never
sees one. A figure keeps them, as its limbs turn every face to the camera.
"""

import math
from collections.abc import Iterator, Sequence
from contextlib import contextmanager

import bmesh
import bpy
from mathutils import Matrix, Vector

from modelling.palette import COLORS, CONTACT_SHADOW, SCREEN, SCREEN_COLOR, linear_rgb

AO_CELL = 1 / 12
# Vertices closer than this are one, unless the model keeps its parts apart.
WELD_DISTANCE = 1e-6
BONE_LAYER = "bone"

Point = tuple[float, float, float]


class Model:
    """Solids added in model units, each in one palette colour, front facing -Y."""

    def __init__(self, name: str, *, is_figure: bool = False) -> None:
        self.name = name
        self.materials: list[str] = []
        self.bones: list[str] = []
        self._is_figure = is_figure
        self._mesh = bmesh.new()
        self._bone_layer = self._mesh.verts.layers.int.new(BONE_LAYER)
        self._bone = -1

    @contextmanager
    def bound_to(self, bone: str) -> Iterator[None]:
        """Solids added inside move with `bone` of the figure's armature."""
        if bone not in self.bones:
            self.bones.append(bone)
        self._bone = self.bones.index(bone)
        try:
            yield
        finally:
            self._bone = -1

    def box(self, low: Point, high: Point, color: str) -> None:
        """An axis-aligned box between two opposite corners."""
        (x0, y0, z0), (x1, y1, z1) = low, high
        faces = [
            ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)),
            ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)),
            ((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)),
            ((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)),
            ((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)),
        ]
        if self._is_figure:
            faces.append(((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)))
        for corners in faces:
            self.quad(corners, color)

    def quad(self, corners: Sequence[Point], color: str) -> None:
        """A flat four-sided face, counter-clockwise seen from its front, cut into cells."""
        a, b, c, d = (Vector(p) for p in corners)
        columns = _cells(max((b - a).length, (c - d).length))
        rows = _cells(max((d - a).length, (c - b).length))
        grid = [[self._vert(_bilinear(a, b, c, d, i / columns, j / rows)) for i in range(columns + 1)] for j in range(rows + 1)]
        index = self._material(color)
        for j in range(rows):
            for i in range(columns):
                face = self._mesh.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
                face.material_index = index

    def triangle(self, corners: Sequence[Point], color: str) -> None:
        face = self._mesh.faces.new([self._vert(Vector(p)) for p in corners])
        face.material_index = self._material(color)

    def cylinder(self, center: tuple[float, float], z0: float, z1: float, radius: float, color: str, sides: int = 12) -> None:
        self.frustum(center, z0, z1, radius, radius, color, sides)

    def frustum(
        self,
        center: tuple[float, float],
        z0: float,
        z1: float,
        bottom_radius: float,
        top_radius: float,
        color: str,
        sides: int = 12,
    ) -> None:
        """A cone cut flat at both ends, standing on z0, capped at z1 unless it comes to a point."""
        cx, cy = center
        bottom = [_on_circle(cx, cy, bottom_radius, z0, k, sides) for k in range(sides)]
        top = [_on_circle(cx, cy, top_radius, z1, k, sides) for k in range(sides)]
        for k in range(sides):
            n = (k + 1) % sides
            if top_radius == 0:
                self.triangle((bottom[k], bottom[n], top[k]), color)
            else:
                self.quad((bottom[k], bottom[n], top[n], top[k]), color)
        if top_radius > 0:
            self.disc((cx, cy), z1, top_radius, color, sides)

    def disc(self, center: tuple[float, float], z: float, radius: float, color: str, sides: int = 12) -> None:
        """A flat round face looking up, in rings no wider than AO_CELL."""
        cx, cy = center
        rings = _cells(radius)
        index = self._material(color)
        hub = self._vert(Vector((cx, cy, z)))
        previous: list[bmesh.types.BMVert] = []
        for ring in range(1, rings + 1):
            r = radius * ring / rings
            current = [self._vert(Vector(_on_circle(cx, cy, r, z, k, sides))) for k in range(sides)]
            for k in range(sides):
                n = (k + 1) % sides
                inner = (hub,) if ring == 1 else (previous[n], previous[k])
                face = self._mesh.faces.new((current[k], current[n], *inner))
                face.material_index = index
            previous = current

    def sphere(self, center: Point, radius: float, color: str, subdivisions: int = 1, squash: float = 1.0) -> None:
        """A faceted ball, its height squashed by `squash`."""
        matrix = Matrix.Translation(center) @ Matrix.Diagonal((radius, radius, radius * squash, 1))
        created = bmesh.ops.create_icosphere(self._mesh, subdivisions=subdivisions, radius=1.0, matrix=matrix)
        index = self._material(color)
        for vert in created["verts"]:
            vert[self._bone_layer] = self._bone
        for face in {f for v in created["verts"] for f in v.link_faces}:
            face.material_index = index

    def prism(self, outline: Sequence[tuple[float, float]], z0: float, z1: float, color: str) -> None:
        """A convex outline, counter-clockwise seen from above, extruded from z0 to z1."""
        for k, (x, y) in enumerate(outline):
            nx, ny = outline[(k + 1) % len(outline)]
            self.quad(((x, y, z0), (nx, ny, z0), (nx, ny, z1), (x, y, z1)), color)
        cx = sum(x for x, _ in outline) / len(outline)
        cy = sum(y for _, y in outline) / len(outline)
        for k, (x, y) in enumerate(outline):
            nx, ny = outline[(k + 1) % len(outline)]
            self.triangle(((cx, cy, z1), (x, y, z1), (nx, ny, z1)), color)

    def to_object(self) -> bpy.types.Object:
        """The finished mesh in the scene, one material slot per colour and one vertex group per bone."""
        if not self._is_figure:
            bmesh.ops.remove_doubles(self._mesh, verts=self._mesh.verts[:], dist=WELD_DISTANCE)
        mesh = bpy.data.meshes.new(self.name)
        bone_of_vertex = [vert[self._bone_layer] for vert in self._mesh.verts]
        self._mesh.to_mesh(mesh)
        self._mesh.free()
        for color in self.materials:
            mesh.materials.append(material(color))
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        groups = [obj.vertex_groups.new(name=bone) for bone in self.bones]
        for index, bone in enumerate(bone_of_vertex):
            if bone >= 0:
                groups[bone].add([index], 1.0, "REPLACE")
        return obj

    def _vert(self, co: Vector) -> bmesh.types.BMVert:
        vert = self._mesh.verts.new(co)
        vert[self._bone_layer] = self._bone
        return vert

    def _material(self, color: str) -> int:
        if color not in self.materials:
            self.materials.append(color)
        return self.materials.index(color)


def material(color: str) -> bpy.types.Material:
    """The palette material `color`, created once per file."""
    existing = bpy.data.materials.get(color)
    if existing is not None:
        return existing
    hex_color = {SCREEN: SCREEN_COLOR, CONTACT_SHADOW: "#000000"}.get(color) or COLORS[color]
    created = bpy.data.materials.new(color)
    created.use_nodes = True
    shader = created.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*linear_rgb(hex_color), 1.0)
    shader.inputs["Roughness"].default_value = 1.0
    return created


def _cells(length: float) -> int:
    return max(1, math.ceil(length / AO_CELL - 1e-6))


def _bilinear(a: Vector, b: Vector, c: Vector, d: Vector, u: float, v: float) -> Vector:
    return a.lerp(b, u).lerp(d.lerp(c, u), v)


def _on_circle(cx: float, cy: float, radius: float, z: float, k: int, sides: int) -> Point:
    angle = 2 * math.pi * k / sides
    return (cx + radius * math.cos(angle), cy + radius * math.sin(angle), z)
