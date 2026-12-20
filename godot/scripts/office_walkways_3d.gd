class_name OfficeWalkways3D
extends RefCounted

## Where a room's characters walk, as its Walkways and Door markers say: the
## tiles nothing stands on, the entrance door and the tile in front of it,
## which tiles are the CTO's office and which the break room, and the
## standing spots, nearest the door first. A route steps to any of the
## eight neighbouring tiles, a diagonal step only past two walkable tiles,
## so no step cuts a corner of furniture: the steps Blender checked every
## seat's approach along. A route that neither starts nor ends in the CTO's
## office keeps out of it. Tiles are the office's, the room's origin added.

enum Zone { NONE, CTO_OFFICE, BREAK_ROOM }

const WALKABLE := "1"
const ZONE_CODES := {"C": Zone.CTO_OFFICE, "B": Zone.BREAK_ROOM}
## A character comes in, and leaves, this far in front of the door's face.
const DOOR_STEP_UNITS := 0.3

## The floor tile in front of the door, where every walk in starts and every walk out ends.
var entry: Vector2i
## The wall tile the door stands on.
var wall: Vector2i
## Where a character stands as it comes in at the door, facing into the room.
var threshold: Transform3D
## Every standing spot, nearest the door first.
var standing: Array[Vector2i] = []
## The room's tiles, walls included.
var region: Rect2i
## The CTO's own seat's id, "" when the room has no CTO's office.
var cto_seat_id := ""
var _zones := PackedStringArray()
var _grid := AStarGrid2D.new()
## The same floor with the CTO's office closed.
var _grid_outside_cto_office := AStarGrid2D.new()


## Null, with the reason logged, when the room has no door or no walkways.
static func of(room: OfficeRoom3D) -> OfficeWalkways3D:
	if room.door.is_empty() or room.walkways.is_empty():
		push_error("[Godot] the room has no Door or Walkways marker")
		return null
	var walkways := OfficeWalkways3D.new()
	walkways._read(room)
	return walkways


func _read(room: OfficeRoom3D) -> void:
	region = Rect2i(room.origin, Vector2i(int(room.walkways.cols), int(room.walkways.rows)))
	_zones = PackedStringArray(room.walkways.get("zones", []))
	var cto_seat: String = room.walkways.get("cto_seat", "")
	cto_seat_id = room.key_prefix + cto_seat if not cto_seat.is_empty() else ""
	var walkable: Array = room.walkways.walkable
	for grid in [_grid, _grid_outside_cto_office]:
		grid.region = region
		grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
		grid.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
		grid.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
		grid.update()
	for row in region.size.y:
		for col in region.size.x:
			var tile := region.position + Vector2i(col, row)
			var is_blocked := str(walkable[row])[col] != WALKABLE
			_grid.set_point_solid(tile, is_blocked)
			_grid_outside_cto_office.set_point_solid(tile, is_blocked or zone_of(tile) == Zone.CTO_OFFICE)
	if not room.door.is_empty():
		entry = room.origin + _tile(room.door.entry)
		wall = room.origin + _tile(room.door.wall)
	for spot: Array in room.walkways.standing:
		standing.append(room.origin + _tile(spot))
	threshold = room.door_transform.translated_local(Vector3(0, 0, DOOR_STEP_UNITS))


func is_walkable(tile: Vector2i) -> bool:
	return _grid.is_in_boundsv(tile) and not _grid.is_point_solid(tile)


func contains(tile: Vector2i) -> bool:
	return region.has_point(tile)


## Which zone `tile` is in: the CTO's office, the break room or neither.
func zone_of(tile: Vector2i) -> Zone:
	if not contains(tile) or _zones.is_empty():
		return Zone.NONE
	var local := tile - region.position
	return ZONE_CODES.get(_zones[local.y][local.x], Zone.NONE)


func has_zone(zone: Zone) -> bool:
	for row in _zones:
		for code in row:
			if ZONE_CODES.get(code, Zone.NONE) == zone:
				return true
	return false


## The standing spots in `zone`, nearest the door first.
func spots_in(zone: Zone) -> Array[Vector2i]:
	return standing.filter(func(spot: Vector2i) -> bool: return zone_of(spot) == zone)


## The tiles from `from` to `to`, `from` left out, each a step from the one
## before, kept out of the CTO's office unless one of them is in it. Empty
## when `to` is `from` or out of reach.
func route(from: Vector2i, to: Vector2i) -> Array[Vector2i]:
	var steps: Array[Vector2i] = []
	if from == to or not is_walkable(from) or not is_walkable(to):
		return steps
	var passes_by := zone_of(from) != Zone.CTO_OFFICE and zone_of(to) != Zone.CTO_OFFICE
	var path: Array[Vector2i] = []
	if passes_by:
		path = _grid_outside_cto_office.get_id_path(from, to)
	if path.is_empty():
		path = _grid.get_id_path(from, to)
	for step in range(1, path.size()):
		steps.append(path[step])
	return steps


static func _tile(value: Variant) -> Vector2i:
	return Vector2i(int(value[0]), int(value[1]))
