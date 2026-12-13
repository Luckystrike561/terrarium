"""What an archetype builds a furniture item from, and what it builds into.

An archetype is a hand-modelled family (a desk, a swivel chair, a potted
bush). The item it builds is sized by the manifest alone. Every model faces
-Y, the office's +row, the way its `front` variant faces, and the scene
turns it to the variant's orientation about its origin:

- a floor item stands with its footprint centred on the origin,
- a surface item does the same on the top of whatever is under it,
- a wall item hangs on a wall face through the origin, the face along x at
  y = 0, the item reaching toward -Y and up from the floor at z = 0.
"""

from dataclasses import dataclass, field

from ..manifest import FurnitureItem
from ..meshes import MeshBuilder


@dataclass(frozen=True, slots=True)
class ItemSpec:
    item: FurnitureItem
    width: float
    """Along x: the front footprint's columns, in metres."""
    depth: float
    """Along y: the front footprint's rows, in metres."""
    height: float
    """The item's top: above the floor for floor and wall items, above the surface it stands on for surface items."""
    seat: float | None
    """The seat surface above the floor, for an item people sit on."""
    back_from: float | None
    """Where a seat's back and arms rise from: the manifest's occlusion split, else the seat."""


@dataclass
class ItemParts:
    """The parts every state shares, and the parts only one state shows."""

    body: MeshBuilder = field(default_factory=MeshBuilder)
    states: dict[str, MeshBuilder] = field(default_factory=dict)

    def state(self, name: str) -> MeshBuilder:
        return self.states.setdefault(name, MeshBuilder())
