"""The furniture of the office manifest, as the size each model must be.

A model stands in its item's footprint in its front orientation: x across the
width (+col), -y towards the front (+row), the base at z = 0. A floor item
stands on the floor, a surface item on the desk or counter under it, and a
wall item hangs on the room-side face of its wall tile, y = -depth / 2, out
into the room.
"""

import json
from dataclasses import dataclass
from pathlib import Path

from modelling.units import DESK_SURFACE_ISO_PX, units_from_iso_px

FLOOR = "floor"
SURFACE = "surface"
WALL = "wall"


@dataclass(frozen=True, slots=True)
class ItemSpec:
    id: str
    name: str
    category: str
    placement: str
    width: int
    depth: int
    # Above the model's own base: a surface item's base is the desk top.
    height: float
    seat_height: float | None
    orientations: frozenset[str]
    states: frozenset[str]


def read_items(manifest_path: Path) -> list[ItemSpec]:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    return [_item(entry) for entry in manifest["furniture"]]


def read_animation_loops(manifest_path: Path) -> dict[str, float]:
    """Every character animation of the manifest and how many seconds one loop of it lasts."""
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    return {entry["name"]: len(entry["frames"]) * entry["frameDurationSec"] for entry in manifest["characters"]["animations"]}


def _item(entry: dict) -> ItemSpec:
    front = next((v for v in entry["variants"] if v["orientation"] in (None, "front")), entry["variants"][0])
    base_iso_px = DESK_SURFACE_ISO_PX if entry["placement"] == SURFACE else 0
    seat_z = entry["seatZ"]
    return ItemSpec(
        id=entry["id"],
        name=entry["name"],
        category=entry["category"],
        placement=entry["placement"],
        width=front["footprint"]["width"],
        depth=front["footprint"]["depth"],
        height=units_from_iso_px(entry["heightZ"] - base_iso_px),
        seat_height=units_from_iso_px(seat_z) if seat_z is not None else None,
        orientations=frozenset(v["orientation"] for v in entry["variants"] if v["orientation"]),
        states=frozenset(v["state"] for v in entry["variants"] if v["state"]),
    )
