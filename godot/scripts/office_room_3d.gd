class_name OfficeRoom3D
extends Node3D

## A room Blender generated from a layout: its shell (floor, edge, walls,
## glass) with a copy of every furniture item the layout places, each set at
## its marker in the state the layout gives it. The markers' glTF extras say
## what goes where: `uid` marks a placed item (uid, frame, item, orientation,
## state, col, row), `seat` a seat (seat, col, row, facing), and the
## WalkStart marker the tile a walking worker starts its octagon from (col,
## row, leg_tiles, legs).

const PLACEMENT_KEY := "uid"
const SEAT_KEY := "seat"
const WALK_START := "WalkStart"

## Every placed item's marker extras, in layout order.
var placements: Array[Dictionary] = []
## The model standing for each placement, in the same order.
var models: Array[Node3D] = []
var seats: Array[Seat] = []
## The WalkStart marker's extras, empty when the room has none.
var walk_start: Dictionary = {}


class Seat:
	## The current client's name for the seat.
	var id: String
	var tile: Vector2i
	var facing: String
	## The seat point, turned to the sitter's facing.
	var transform: Transform3D


## Null, with the reason logged, when the room cannot be read or places an
## item the library lacks.
static func open(path: String, library: FurnitureLibrary3D) -> OfficeRoom3D:
	var shell := GltfModel.instantiate(path)
	if shell == null:
		return null
	var room := OfficeRoom3D.new()
	room.add_child(shell)
	if room._read_markers(shell, library):
		return room
	room.free()
	return null


func _read_markers(shell: Node3D, library: FurnitureLibrary3D) -> bool:
	for marker: Node3D in shell.get_children():
		var extras: Dictionary = marker.get_meta("extras", {})
		if extras.has(PLACEMENT_KEY):
			if not library.has_item(extras.item):
				push_error("[Godot] the room places %s, which the furniture library lacks" % extras.item)
				return false
			var model := library.instantiate(extras.item, extras.state)
			model.transform = marker.transform
			add_child(model)
			placements.append(extras)
			models.append(model)
		elif extras.has(SEAT_KEY):
			var seat := Seat.new()
			seat.id = extras.seat
			seat.tile = Vector2i(int(extras.col), int(extras.row))
			seat.facing = extras.facing
			seat.transform = marker.transform
			seats.append(seat)
		elif marker.name == WALK_START:
			walk_start = extras
	return true
