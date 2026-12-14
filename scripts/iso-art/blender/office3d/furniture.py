"""The furniture library: every item of the office manifest built by its
archetype and sized by the manifest alone, one root per item for the scene
to copy wherever a layout places it, and the props a layout's seats call
for (`props`).

Each root is an empty named after the item, its glTF extras saying what the
item is (placement, footprint, height, seat and how far it is drawn up,
states), or which prop it is. Under it are the parts every state shares
and, for an item with states, one mesh per state that only that state
shows. Occlusion is baked per item, on a floor and, for a wall item,
against a wall, so it holds wherever the item stands and however it is
turned. The floor's contact shadows are the room's to bake.
"""

from collections.abc import Callable, Iterator
from dataclasses import dataclass

import bpy

from .archetypes import ARCHETYPES, ArchetypeError, ItemParts, ItemSpec, check_coverage, seat_pull_m
from .manifest import FurnitureItem, OfficeManifest
from .materials import Palette
from .meshes import MeshBuilder
from .occlusion import OcclusionBake, bake_occlusion
from .props import PROPS
from .units import height_m, rise_m

SURFACE_REFERENCE_ITEM = "DESK"
"""The 2D art draws every surface item standing on this item's top, so a
surface item's own height is its height above that top."""
WALL_PLACEMENT = "wall"
SURFACE_PLACEMENT = "surface"
BAKE_SPACING = 6.0
"""Items stand this far apart while their occlusion bakes, past one another's reach."""
GROUND_MARGIN = 3.0
BACKDROP_HEIGHT = 3.0
STATE_KEY = "state"


@dataclass(frozen=True, slots=True)
class LibraryItem:
    name: str
    """The manifest item's id, or the prop's."""
    spec: ItemSpec | None
    """None for a prop."""
    root: bpy.types.Object
    body: bpy.types.Object | None
    states: dict[str, bpy.types.Object]

    @property
    def meshes(self) -> list[bpy.types.Object]:
        return ([self.body] if self.body is not None else []) + list(self.states.values())

    def meshes_for(self, state: str | None) -> list[bpy.types.Object]:
        """The meshes the item shows in `state`: its body and that state's parts."""
        shown = [self.states[state]] if state in self.states else []
        return ([self.body] if self.body is not None else []) + shown


def item_spec(manifest: OfficeManifest, item: FurnitureItem) -> ItemSpec:
    if item.placement == SURFACE_PLACEMENT:
        height = rise_m(item.height_z_px - manifest.item(SURFACE_REFERENCE_ITEM).height_z_px)
    else:
        height = height_m(item.height_z_px)
    seat = height_m(item.seat_z_px) if item.seat_z_px is not None else None
    back_from = height_m(item.occlusion_split_z_px) if item.occlusion_split_z_px is not None else seat
    return ItemSpec(item=item, width=item.footprint_cols, depth=item.footprint_rows, height=height, seat=seat, back_from=back_from)


def build_library(manifest: OfficeManifest, palette: Palette) -> list[LibraryItem]:
    """Every manifest item in manifest order, then every prop, each at the origin."""
    check_coverage(manifest)
    items = [_build_item(item_spec(manifest, item), palette) for item in manifest.furniture.values()]
    return items + [_build_prop(name, build, palette) for name, build in PROPS.items()]


def bake_library(library: list[LibraryItem], bake: OcclusionBake, palette: Palette) -> float:
    """Bakes every item's occlusion, all at once, items spread out over one
    floor, and returns the seconds the bakes took."""
    for index, entry in enumerate(library):
        entry.root.location = (index * BAKE_SPACING, 0.0, 0.0)
    helpers = [_ground(len(library), palette)]
    helpers += [_backdrop(index, entry.spec.width, palette) for index, entry in enumerate(library) if entry.spec is not None and entry.spec.item.placement == WALL_PLACEMENT]
    bpy.context.view_layer.update()
    seconds = 0.0
    for state, targets in _bake_passes(library):
        for entry in library:
            for name, part in entry.states.items():
                part.hide_render = state is not None and name != state
        seconds += bake_occlusion(targets, bake)
    for entry in library:
        entry.root.location = (0.0, 0.0, 0.0)
        for part in entry.states.values():
            part.hide_render = False
    for helper in helpers:
        bpy.data.objects.remove(helper)
    return seconds


def _bake_passes(library: list[LibraryItem]) -> Iterator[tuple[str | None, list[bpy.types.Object]]]:
    """One pass per state, so the parts two states put in one place never
    occlude each other. Bodies bake in the first."""
    states = list(dict.fromkeys(name for entry in library for name in entry.states))
    bodies = [entry.body for entry in library if entry.body is not None]
    if not states:
        yield None, bodies
        return
    for index, state in enumerate(states):
        parts = [entry.states[state] for entry in library if state in entry.states]
        yield state, (bodies if index == 0 else []) + parts


def _build_item(spec: ItemSpec, palette: Palette) -> LibraryItem:
    item = spec.item
    parts = ItemParts()
    ARCHETYPES[item.id](spec, parts)
    if set(parts.states) != set(item.states):
        raise ArchetypeError(f"{item.id} declares states {item.states} but its archetype built {sorted(parts.states)}")
    root = bpy.data.objects.new(item.id, None)
    bpy.context.scene.collection.objects.link(root)
    for key, value in _extras(spec).items():
        root[key] = value
    body = _child(parts.body, f"{item.id}-body", root, palette) if not parts.body.is_empty else None
    states = {}
    for state in item.states:
        states[state] = _child(parts.states[state], f"{item.id}-{state}", root, palette)
        states[state][STATE_KEY] = state
    return LibraryItem(name=item.id, spec=spec, root=root, body=body, states=states)


def _build_prop(name: str, build: Callable[[MeshBuilder], None], palette: Palette) -> LibraryItem:
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    root["prop"] = name
    builder = MeshBuilder()
    build(builder)
    return LibraryItem(name=name, spec=None, root=root, body=_child(builder, f"{name}-body", root, palette), states={})


def _child(builder: MeshBuilder, name: str, root: bpy.types.Object, palette: Palette) -> bpy.types.Object:
    obj = builder.to_object(name, palette)
    obj.parent = root
    return obj


def _extras(spec: ItemSpec) -> dict[str, object]:
    item = spec.item
    extras: dict[str, object] = {
        "item": item.id,
        "category": item.category,
        "placement": item.placement,
        "footprint": [item.footprint_cols, item.footprint_rows],
        "height_m": round(spec.height, 4),
        "states": list(item.states),
        "orientations": list(item.orientations),
    }
    if spec.seat is not None:
        extras["seat_m"] = round(spec.seat, 4)
        extras["seat_pull_m"] = round(seat_pull_m(item.id), 4)
    return extras


def _ground(count: int, palette: Palette) -> bpy.types.Object:
    builder = MeshBuilder()
    x0, x1 = -GROUND_MARGIN, (count - 1) * BAKE_SPACING + GROUND_MARGIN
    builder.add_quad_grid([(x0, -GROUND_MARGIN, 0), (x1, -GROUND_MARGIN, 0), (x1, GROUND_MARGIN, 0), (x0, GROUND_MARGIN, 0)], "#808080", 0)
    return builder.to_object("bake_ground", palette)


def _backdrop(index: int, width: float, palette: Palette) -> bpy.types.Object:
    """The wall a wall item hangs on while it bakes, its face at y = 0."""
    builder = MeshBuilder()
    x0, x1 = index * BAKE_SPACING - width / 2 - 1.0, index * BAKE_SPACING + width / 2 + 1.0
    builder.add_quad_grid([(x0, 0, 0), (x1, 0, 0), (x1, 0, BACKDROP_HEIGHT), (x0, 0, BACKDROP_HEIGHT)], "#808080", 0)
    return builder.to_object(f"bake_backdrop_{index}", palette)
