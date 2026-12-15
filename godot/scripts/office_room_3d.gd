class_name OfficeRoom3D
extends Node3D

## A room Blender generated from a layout: its shell (floor, slab, walls,
## glass, rugs, the entrance door) with a copy of every furniture item the
## layout places, each set at its marker in the state the layout gives it,
## and the laptop of every workstation no PC serves. The markers' glTF
## extras say what goes where: `uid` marks a placed item (uid, frame, item,
## orientation, state, col, row), `seat` a seat (seat, col, row, facing,
## pose, keyboard, area, reserved, approach) at its sitter's root on the
## floor, `prop` a sitter's laptop (prop, seat), the Door marker the face of
## the entrance door (wall, entry) and the Walkways marker where characters
## walk (cols, rows, walkable, standing).

const PLACEMENT_KEY := "uid"
const SEAT_KEY := "seat"
const PROP_KEY := "prop"
const DOOR := "Door"
const WALKWAYS := "Walkways"
## A seat with a keyboard before it; any other seat is a lounge seat.
const WORKSTATION_POSE := "desk"

## Every placed item's marker extras, in layout order.
var placements: Array[Dictionary] = []
## The model standing for each placement, in the same order.
var models: Array[Node3D] = []
var seats: Array[Seat] = []
## Every laptop placed for a sitter, by seat id.
var props: Dictionary[String, Node3D] = {}
## The Door marker's extras and transform, empty when the room has none.
var door: Dictionary = {}
var door_transform := Transform3D.IDENTITY
## The Walkways marker's extras, empty when the room has none.
var walkways: Dictionary = {}


class Seat:
	## The current client's name for the seat, which saved seat assignments use.
	var id: String
	var tile: Vector2i
	var facing: String
	## `desk` or `lounge`: a keyboard before it, or nothing to type on.
	var pose: String
	## The uid of the PC the sitter types on, empty when it types on a laptop or on nothing.
	var keyboard: String
	## The layout's area label of its tile, "" for none.
	var area: String
	## In the CTO's office: never given to an agent.
	var is_reserved: bool
	## Whether the door reaches the tile it is sat down on from.
	var has_approach: bool
	var approach: Vector2i
	## The sitter's root, on the floor under the seat point, turned to the sitter's facing.
	var transform: Transform3D

	func is_workstation() -> bool:
		return pose == WORKSTATION_POSE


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
			seats.append(_seat_of(extras, marker.transform))
		elif marker.name == DOOR:
			door = extras
			door_transform = marker.transform
		elif marker.name == WALKWAYS:
			walkways = extras
	return true


static func _seat_of(extras: Dictionary, transform: Transform3D) -> Seat:
	var seat := Seat.new()
	seat.id = extras.seat
	seat.tile = Vector2i(int(extras.col), int(extras.row))
	seat.facing = extras.facing
	seat.pose = extras.get("pose", "")
	seat.keyboard = extras.get("keyboard", "")
	seat.area = extras.get("area", "")
	seat.is_reserved = bool(extras.get("reserved", false))
	var approach: Variant = extras.get("approach")
	seat.has_approach = approach is Array and approach.size() == 2
	if seat.has_approach:
		seat.approach = Vector2i(int(approach[0]), int(approach[1]))
	seat.transform = transform
	return seat


## Shows the placed item `uid` in `state`, as an agent at work turns on the electronics it faces.
func show_state(uid: String, state: String) -> void:
	for index in placements.size():
		if placements[index].uid == uid:
			FurnitureLibrary3D.show_state(models[index], state)


## The state the layout places item `uid` in, "" for none.
func placed_state(uid: String) -> String:
	for placement in placements:
		if placement.uid == uid:
			return placement.state
	return ""


## The model of the first placement of `item_id`, or null when the room places none.
func first_model_of(item_id: String) -> Node3D:
	for index in placements.size():
		if placements[index].item == item_id:
			return models[index]
	return null
