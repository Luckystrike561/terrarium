class_name OfficeRoom3D
extends Node3D

## A room Blender generated from a layout: its shell (floor, slab, walls,
## glass, rugs) with a copy of every furniture item the layout places, each
## set at its marker in the state the layout gives it, and the laptop of
## every sitter no PC serves. The markers' glTF extras say what goes where:
## `uid` marks a placed item (uid, frame, item, orientation, state, col,
## row), `seat` a seat (seat, col, row, facing, pose, clip, keyboard) at its
## sitter's root on the floor, `prop` a sitter's laptop (prop, seat), and the
## WalkStart marker the tile a walking worker starts its octagon from (col,
## row, leg_tiles, legs).

const PLACEMENT_KEY := "uid"
const SEAT_KEY := "seat"
const PROP_KEY := "prop"
const WALK_START := "WalkStart"

## Every placed item's marker extras, in layout order.
var placements: Array[Dictionary] = []
## The model standing for each placement, in the same order.
var models: Array[Node3D] = []
var seats: Array[Seat] = []
## Every laptop placed for a sitter, by seat id.
var props: Dictionary[String, Node3D] = {}
## The WalkStart marker's extras, empty when the room has none.
var walk_start: Dictionary = {}


class Seat:
	## The current client's name for the seat.
	var id: String
	var tile: Vector2i
	var facing: String
	## `desk` or `lap`: where the sitter's keyboard is.
	var pose: String
	## The character's typing clip for that pose.
	var clip: String
	## The uid of the PC the sitter types on, empty when it types on a laptop.
	var keyboard: String
	## The sitter's root, on the floor under the seat point, turned to the sitter's facing.
	var transform: Transform3D


## Null, with the reason logged, when the room cannot be read or places an
## item or a prop the library lacks.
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
		elif extras.has(PROP_KEY):
			if not library.has_prop(extras.prop):
				push_error("[Godot] the room places the prop %s, which the furniture library lacks" % extras.prop)
				return false
			var prop := library.instantiate_prop(extras.prop)
			prop.transform = marker.transform
			add_child(prop)
			props[extras.seat] = prop
		elif extras.has(SEAT_KEY):
			var seat := Seat.new()
			seat.id = extras.seat
			seat.tile = Vector2i(int(extras.col), int(extras.row))
			seat.facing = extras.facing
			seat.pose = extras.get("pose", "")
			seat.clip = extras.get("clip", "")
			seat.keyboard = extras.get("keyboard", "")
			seat.transform = marker.transform
			seats.append(seat)
		elif marker.name == WALK_START:
			walk_start = extras
	return true


## Shows the placed item `uid` in `state`, as an agent at work turns on the electronics it faces.
func show_state(uid: String, state: String) -> void:
	for index in placements.size():
		if placements[index].uid == uid:
			FurnitureLibrary3D.show_state(models[index], state)
