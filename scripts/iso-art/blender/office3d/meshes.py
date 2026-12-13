"""Low-poly parts (bevelled boxes, prisms, pyramids) gathered into one flat-shaded
mesh, each part with one flat colour and, for a skinned mesh, the one bone it
follows."""

import math
from collections.abc import Sequence
from dataclasses import dataclass

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from .materials import Palette

Vec3 = tuple[float, float, float]


@dataclass(frozen=True, slots=True)
class Bevel:
    width: float
    segments: int = 1


NO_BEVEL = Bevel(0.0)
POSITION_DECIMALS = 6


@dataclass(frozen=True, slots=True)
class Placement:
    """Where a part lands: rotated about its own origin, then moved to `location`."""

    location: Vec3 = (0.0, 0.0, 0.0)
    rotation: Vec3 = (0.0, 0.0, 0.0)


class MeshBuilder:
    def __init__(self) -> None:
        self._bm = bmesh.new()
        self._deform = self._bm.verts.layers.deform.verify()
        self._colors: list[str] = []
        self._bones: list[str] = []

    def add_box(
        self,
        size: Vec3,
        color: str,
        placement: Placement = Placement(),
        bevel: Bevel = NO_BEVEL,
        bone: str | None = None,
        cuts: tuple[int, int, int] = (0, 0, 0),
    ) -> None:
        """A box centred on the placement's location. `cuts` splits its faces
        along x, y and z, so baked occlusion has vertices to vary across."""
        part = bmesh.new()
        bmesh.ops.create_cube(part, size=1.0)
        bmesh.ops.scale(part, vec=Vector(size), verts=part.verts)
        _bevel(part, bevel)
        _cut(part, size, cuts)
        self._append(part, color, placement, bone)

    def add_prism(self, radius: float, height: float, sides: int, color: str, placement: Placement = Placement(), bone: str | None = None) -> None:
        """An upright prism, its base on the placement's location."""
        self.add_frustum(radius, radius, height, sides, color, placement, bone)

    def add_frustum(
        self,
        bottom_radius: float,
        top_radius: float,
        height: float,
        sides: int,
        color: str,
        placement: Placement = Placement(),
        bone: str | None = None,
    ) -> None:
        """An upright prism narrowing (or widening) toward its top, its base on
        the placement's location."""
        part = bmesh.new()
        angles = [2 * math.pi * i / sides for i in range(sides)]
        bottom = [part.verts.new((bottom_radius * math.cos(a), bottom_radius * math.sin(a), 0.0)) for a in angles]
        top = [part.verts.new((top_radius * math.cos(a), top_radius * math.sin(a), height)) for a in angles]
        for i in range(sides):
            j = (i + 1) % sides
            part.faces.new((bottom[i], bottom[j], top[j], top[i]))
        part.faces.new(list(reversed(bottom)))
        part.faces.new(top)
        self._append(part, color, placement, bone)

    def add_blob(self, radii: Vec3, color: str, placement: Placement = Placement()) -> None:
        """A faceted ellipsoid (an icosahedron scaled to `radii`) centred on the
        placement's location: foliage, a lamp bulb, a dome."""
        part = bmesh.new()
        bmesh.ops.create_icosphere(part, subdivisions=1, radius=1.0)
        bmesh.ops.scale(part, vec=Vector(radii), verts=part.verts)
        self._append(part, color, placement, None)

    def add_pyramid(self, base: float, height: float, color: str, placement: Placement = Placement(), bone: str | None = None) -> None:
        """A square pyramid, its base centred on the placement's location."""
        part = bmesh.new()
        half = base / 2
        corners = [part.verts.new(co) for co in ((-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0))]
        apex = part.verts.new((0, 0, height))
        part.faces.new(list(reversed(corners)))
        for i in range(4):
            part.faces.new((corners[i], corners[(i + 1) % 4], apex))
        self._append(part, color, placement, bone)

    def add_quad_grid(self, corners: Sequence[Vec3], color: str, cuts: int) -> None:
        """A flat quad (corners counter-clockwise seen from its front) split into
        (cuts + 1)^2 cells."""
        part = bmesh.new()
        a, b, c, d = (Vector(co) for co in corners)
        steps = cuts + 1
        grid = [
            [part.verts.new(a.lerp(b, u / steps).lerp(d.lerp(c, u / steps), v / steps)) for u in range(steps + 1)]
            for v in range(steps + 1)
        ]
        for v in range(steps):
            for u in range(steps):
                part.faces.new((grid[v][u], grid[v][u + 1], grid[v + 1][u + 1], grid[v + 1][u]))
        self._append(part, color, Placement(), None)

    @property
    def is_empty(self) -> bool:
        return not self._bm.verts

    def to_object(self, name: str, palette: Palette) -> bpy.types.Object:
        mesh = bpy.data.meshes.new(name)
        self._bm.to_mesh(mesh)
        self._bm.free()
        for color in self._colors:
            mesh.materials.append(palette.material(color))
        mesh.validate()
        obj = bpy.data.objects.new(name, mesh)
        for bone in self._bones:
            obj.vertex_groups.new(name=bone)
        bpy.context.scene.collection.objects.link(obj)
        return obj

    def _append(self, part: bmesh.types.BMesh, color: str, placement: Placement, bone: str | None) -> None:
        """Copies the part in a canonical order, vertices by position and faces
        by their vertices: bmesh's bevel orders what it creates by memory
        address, which would give every export a different triangle order."""
        transform = Matrix.Translation(placement.location) @ Euler(placement.rotation, "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(part, matrix=transform, verts=part.verts)
        material_index = self._slot(self._colors, color)
        bone_index = self._slot(self._bones, bone) if bone is not None else None
        copies = {}
        for vert in sorted(part.verts, key=lambda vert: _position_key(vert.co)):
            copy = self._bm.verts.new(vert.co)
            if bone_index is not None:
                copy[self._deform][bone_index] = 1.0
            copies[vert] = copy
        for ring in sorted((_canonical_ring(face) for face in part.faces), key=lambda ring: [_position_key(vert.co) for vert in ring]):
            copy = self._bm.faces.new([copies[vert] for vert in ring])
            copy.material_index = material_index
            copy.smooth = False
        part.free()

    @staticmethod
    def _slot(names: list[str], name: str) -> int:
        if name not in names:
            names.append(name)
        return names.index(name)


def _bevel(part: bmesh.types.BMesh, bevel: Bevel) -> None:
    if bevel.width <= 0:
        return
    bmesh.ops.bevel(
        part,
        geom=list(part.edges),
        offset=bevel.width,
        segments=bevel.segments,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
    )


def _cut(part: bmesh.types.BMesh, size: Vec3, cuts: tuple[int, int, int]) -> None:
    for axis, count in enumerate(cuts):
        for step in range(1, count + 1):
            offset = -size[axis] / 2 + size[axis] * step / (count + 1)
            normal = Vector((0, 0, 0))
            normal[axis] = 1.0
            co = Vector((0, 0, 0))
            co[axis] = offset
            bmesh.ops.bisect_plane(part, geom=list(part.verts) + list(part.edges) + list(part.faces), plane_co=co, plane_no=normal)


def _position_key(co: Vector) -> tuple[float, float, float]:
    return round(co.x, POSITION_DECIMALS), round(co.y, POSITION_DECIMALS), round(co.z, POSITION_DECIMALS)


def _canonical_ring(face: bmesh.types.BMFace) -> list[bmesh.types.BMVert]:
    """The face's vertices in winding order, starting from the lowest position."""
    ring = list(face.verts)
    start = min(range(len(ring)), key=lambda index: _position_key(ring[index].co))
    return ring[start:] + ring[:start]
