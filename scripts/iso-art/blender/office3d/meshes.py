"""Low-poly parts (bevelled boxes, prisms, pyramids, icospheres, flat quads
cut where baked occlusion should vary) gathered into one flat-shaded mesh,
each part with one flat colour and, for a skinned mesh, the one bone it follows."""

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
THIN_PART = 0.05 + 1e-6
"""Parts this thin or thinner across are never cut for the bake (`_cut`)."""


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

    def add_prism(
        self,
        radius: float,
        height: float,
        sides: int,
        color: str,
        placement: Placement = Placement(),
        bone: str | None = None,
        top_radius: float | None = None,
    ) -> None:
        """An upright prism, its base on the placement's location, tapered to
        `top_radius` at the top when given."""
        part = bmesh.new()
        top = radius if top_radius is None else top_radius
        bottom_ring = [part.verts.new((radius * math.cos(2 * math.pi * i / sides), radius * math.sin(2 * math.pi * i / sides), 0.0)) for i in range(sides)]
        top_ring = [part.verts.new((top * math.cos(2 * math.pi * i / sides), top * math.sin(2 * math.pi * i / sides), height)) for i in range(sides)]
        for i in range(sides):
            j = (i + 1) % sides
            part.faces.new((bottom_ring[i], bottom_ring[j], top_ring[j], top_ring[i]))
        part.faces.new(list(reversed(bottom_ring)))
        part.faces.new(top_ring)
        self._append(part, color, placement, bone)

    def add_ico(
        self,
        radius: float,
        color: str,
        placement: Placement = Placement(),
        scale: Vec3 = (1.0, 1.0, 1.0),
        bone: str | None = None,
        subdivisions: int = 1,
    ) -> None:
        """An icosphere, once subdivided unless told otherwise, centred on the placement's
        location, scaled along x, y and z: foliage, a lamp bulb, a cushion's puff, a joint."""
        part = bmesh.new()
        bmesh.ops.create_icosphere(part, subdivisions=subdivisions, radius=radius)
        bmesh.ops.scale(part, vec=Vector(scale), verts=part.verts)
        self._append(part, color, placement, bone)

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

    def add_frustum(
        self,
        bottom: tuple[float, float],
        top: tuple[float, float],
        height: float,
        color: str,
        placement: Placement = Placement(),
        bevel: Bevel = NO_BEVEL,
        bone: str | None = None,
    ) -> None:
        """A box tapered from a `bottom` rectangle (x, y) to a `top` one,
        `height` tall, its base centred on the placement's location: a torso,
        a limb, a pot."""
        part = bmesh.new()
        corners = ((-1, -1), (1, -1), (1, 1), (-1, 1))
        low = [part.verts.new((sx * bottom[0] / 2, sy * bottom[1] / 2, 0.0)) for sx, sy in corners]
        high = [part.verts.new((sx * top[0] / 2, sy * top[1] / 2, height)) for sx, sy in corners]
        part.faces.new(list(reversed(low)))
        part.faces.new(high)
        for i in range(4):
            j = (i + 1) % 4
            part.faces.new((low[i], low[j], high[j], high[i]))
        _bevel(part, bevel)
        self._append(part, color, placement, bone)

    def add_quad_grid(self, corners: Sequence[Vec3], color: str, cuts: int, cuts_v: int | None = None) -> None:
        """A flat quad (corners counter-clockwise seen from its front) split into
        (cuts + 1) cells from its first corner to its second and (cuts_v + 1),
        `cuts` unless given, from its first to its fourth."""
        part = bmesh.new()
        a, b, c, d = (Vector(co) for co in corners)
        steps_u = cuts + 1
        steps_v = (cuts if cuts_v is None else cuts_v) + 1
        grid = [
            [part.verts.new(a.lerp(b, u / steps_u).lerp(d.lerp(c, u / steps_u), v / steps_v)) for u in range(steps_u + 1)]
            for v in range(steps_v + 1)
        ]
        for v in range(steps_v):
            for u in range(steps_u):
                part.faces.new((grid[v][u], grid[v][u + 1], grid[v + 1][u + 1], grid[v + 1][u]))
        self._append(part, color, Placement(), None)

    def add_quad_strip(self, corners: Sequence[Vec3], color: str, cuts: Sequence[float]) -> None:
        """A flat quad (corners counter-clockwise seen from its front) cut
        across at each fraction of the way from its first corner to its
        second in `cuts`, ascending, between 0 and 1."""
        part = bmesh.new()
        a, b, c, d = (Vector(co) for co in corners)
        steps = [0.0, *cuts, 1.0]
        near = [part.verts.new(a.lerp(b, step)) for step in steps]
        far = [part.verts.new(d.lerp(c, step)) for step in steps]
        for index in range(len(steps) - 1):
            part.faces.new((near[index], near[index + 1], far[index + 1], far[index]))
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
    """Cuts along each axis, except along a rod: a part no thicker than
    THIN_PART across both other axes (a post, a rail) has faces too narrow
    for baked occlusion to vary across, so cutting it only adds triangles."""
    for axis, count in enumerate(cuts):
        across = [size[other] for other in range(3) if other != axis]
        if max(across) <= THIN_PART:
            continue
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
