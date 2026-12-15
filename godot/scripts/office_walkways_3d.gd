class_name OfficeWalkways3D
extends RefCounted

## Where the 3D office's characters walk, as the room's Walkways and Door
## markers say: the tiles nothing stands on, the entrance door and the tile
## in front of it, and the standing spots, nearest the door first. A route
## steps to any of the eight neighbouring tiles, a diagonal step only past
## two walkable tiles, so no step cuts a corner of furniture: the steps
## Blender checked every seat's approach along.

const WALKABLE := "1"
## A character comes in, and leaves, this far in front of the door's face.
const DOOR_STEP_UNITS := 0.3

## The floor tile in front of the door, where every walk in starts and every walk out ends.
var entry: Vector2i
## The wall tile the door stands on.
var wall: Vector2i
## Where a character stands as it comes in at the door, facing into the room.
var threshold: Transform3D
## Where agents stand once every seat is taken, nearest the door first.
var standing: Array[Vector2i] = []
var _grid := AStarGrid2D.new()


## Null, with the reason logged, when the room has no door or no walkways.
static func of(room: OfficeRoom3D) -> OfficeWalkways3D:
	if room.door.is_empty() or room.walkways.is_empty():
		push_error("[Godot] the room has no Door or Walkways marker")
		return null
	var walkways := OfficeWalkways3D.new()
	walkways._read(room)
	return walkways


func _read(room: OfficeRoom3D) -> void:
	var cols := int(room.walkways.cols)
	var rows := int(room.walkways.rows)
	_grid.region = Rect2i(0, 0, cols, rows)
	_grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	_grid.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	_grid.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	_grid.update()
	var walkable: Array = room.walkways.walkable
	for row in rows:
		for col in cols:
			_grid.set_point_solid(Vector2i(col, row), str(walkable[row])[col] != WALKABLE)
	for spot: Array in room.walkways.standing:
		standing.append(Vector2i(int(spot[0]), int(spot[1])))
	entry = _tile(room.door.entry)
	wall = _tile(room.door.wall)
	threshold = room.door_transform.translated_local(Vector3(0, 0, DOOR_STEP_UNITS))


func is_walkable(tile: Vector2i) -> bool:
	return _grid.is_in_boundsv(tile) and not _grid.is_point_solid(tile)


## The tiles from `from` to `to`, `from` left out, each a step from the one
## before. Empty when `to` is `from` or out of reach.
func route(from: Vector2i, to: Vector2i) -> Array[Vector2i]:
	var steps: Array[Vector2i] = []
	if from == to or not is_walkable(from) or not is_walkable(to):
		return steps
	var path := _grid.get_id_path(from, to)
	for index in range(1, path.size()):
		steps.append(path[index])
	return steps


static func _tile(value: Variant) -> Vector2i:
	return Vector2i(int(value[0]), int(value[1]))
