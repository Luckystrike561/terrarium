class_name OfficeRoom3D
extends Node3D

## A room Blender generated from a layout: its shell (floor, slab, walls,
## glass, rugs, its two doorways each built closed and open) with a copy of
## every furniture item the layout places, each set at its marker in the
## state the layout gives it, and the laptop of every workstation no PC
## serves. The markers' glTF extras say what goes where: `uid` marks a placed
## item (uid, frame, item, orientation, state, col, row), `seat` a seat
## (seat, col, row, facing, pose, keyboard, area, reserved, approach) at its
## sitter's root on the floor, `prop` a sitter's laptop (prop, seat),
## `doorway` one of its doorways at the middle of its opening (doorway,
## wall, front, behind, closed, open: the side, its tiles and the names of
## its two meshes) and the Walkways marker where characters walk (cols,
## rows, walkable, zones, standing, cto_seat).
##
## A room opened at an origin tile stands that many tiles along the office's
## grid, and everything it reports (tiles, seats' roots, its doorways) is in
## the office's grid and space. A room opened with a key prefix names its
## seats, their keyboards, its placements and the CTO's seat with it, so the
## copies of one model opened side by side never share a name. A doorway
## stands closed, a stretch of wall, until the office opens it onto the room
## beside.
##
## A machine room belongs to one machine and carries its marks: the plaque
## on its back wall and the band round its plinth, in the machine's colour.

const PLACEMENT_KEY := "uid"
const SEAT_KEY := "seat"
const PROP_KEY := "prop"
const DOORWAY_KEY := "doorway"
const WALKWAYS := "Walkways"
const WEST := "west"
const NORTH := "north"
## A seat with a keyboard before it; any other seat is a lounge seat.
const WORKSTATION_POSE := "desk"
## The shell's meshes the marks stand on.
const WALLS := "walls"
const PLANKS := "floor"
const SLAB := "slab"

## Its id among the office's rooms, kept while it is open, never reused.
var id := 0
## The module it is a copy of: `cto_office`, `break_room`, `machine_room` or `landing`.
var model := ""
## The office tile its own tile (0, 0) stands on.
var origin := Vector2i.ZERO
## What its seats, keyboards and placements are named after.
var key_prefix := ""
## The machine whose room it is, "" for the hub's rooms.
var machine_id := ""
## Which of its machine's rooms it is: 1 for the first, 2 for the one it opens next.
var ordinal := 0
## Its cell on the office's grid of modules.
var cell := Vector2i.ZERO
## Every placed item's marker extras, in layout order, its uid prefixed.
var placements: Array[Dictionary] = []
## The model standing for each placement, in the same order.
var models: Array[Node3D] = []
var seats: Array[Seat] = []
## Every laptop placed for a sitter, by seat id.
var props: Dictionary[String, Node3D] = {}
## Its doorways by side, `west` and `north`, in the office's grid.
var doorways: Dictionary[String, Doorway] = {}
## The Walkways marker's extras, empty when the room has none.
var walkways: Dictionary = {}
var _shell: Node3D
var _plaque: MachinePlaque3D
var _plinth: MachinePlinth3D


class Seat:
	## The current client's name for the seat, which saved seat assignments
	## use, after the room's key prefix.
	var id: String
	## The id of the room it is in.
	var room := 0
	var tile: Vector2i
	var facing: String
	## `desk` or `lounge`: a keyboard before it, or nothing to type on.
	var pose: String
	## The uid of the PC the sitter types on, empty when it types on a laptop or on nothing.
	var keyboard: String
	## The layout's area label of its tile, "" for none.
	var area: String
	## In the CTO's office.
	var is_reserved: bool
	## Whether the doorways reach the tile it is sat down on from.
	var has_approach: bool
	var approach: Vector2i
	## The sitter's root, on the floor under the seat point, turned to the sitter's facing.
	var transform: Transform3D

	func is_workstation() -> bool:
		return pose == WORKSTATION_POSE


## A doorway in one of the room's two back walls, onto the room beside it there.
class Doorway:
	## `west` or `north`.
	var side: String
	## The wall tile its opening stands on.
	var wall: Vector2i
	## The floor tile before it in this room.
	var front: Vector2i
	## The floor tile behind it, in the room beside.
	var behind: Vector2i
	var is_open := false
	var _closed: Node3D
	var _opened: Node3D

	## Shows the opening, its leaf and the floor joining the room beside, or the stretch of wall it is cut from.
	func stand(open: bool) -> void:
		is_open = open
		_closed.visible = not open
		_opened.visible = open


## Null, with the reason logged, when the room cannot be read or places an
## item or a prop the library lacks.
static func open(path: String, library: FurnitureLibrary3D) -> OfficeRoom3D:
	var shell := GltfModel.instantiate(path)
	if shell == null:
		return null
	return of_shell(shell, library)


## A room round `shell`, which it keeps, standing at `origin_tile` as room
## `room_id`, or null, with the reason logged, when it places an item or a
## prop the library lacks.
static func of_shell(shell: Node3D, library: FurnitureLibrary3D, room_id := 0, origin_tile := Vector2i.ZERO, prefix := "") -> OfficeRoom3D:
	var room := OfficeRoom3D.new()
	room.id = room_id
	room.origin = origin_tile
	room.key_prefix = prefix
	room.position = Vector3(origin_tile.x, 0.0, origin_tile.y)
	room.add_child(shell)
	room._shell = shell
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
			var placement := extras.duplicate()
			placement.uid = key_prefix + extras.uid
			placements.append(placement)
			models.append(model)
		elif extras.has(PROP_KEY):
			if not library.has_prop(extras.prop):
				push_error("[Godot] the room places the prop %s, which the furniture library lacks" % extras.prop)
				return false
			var prop := library.instantiate_prop(extras.prop)
			prop.transform = marker.transform
			add_child(prop)
			props[key_prefix + extras.seat] = prop
		elif extras.has(SEAT_KEY):
			seats.append(_seat_of(extras, marker.transform))
		elif extras.has(DOORWAY_KEY):
			var doorway := _doorway_of(extras, shell)
			if doorway == null:
				push_error("[Godot] the room's %s doorway names meshes its shell lacks" % extras.doorway)
				return false
			doorways[doorway.side] = doorway
		elif marker.name == WALKWAYS:
			walkways = extras
	return true


func _seat_of(extras: Dictionary, marker: Transform3D) -> Seat:
	var seat := Seat.new()
	seat.id = key_prefix + extras.seat
	seat.room = id
	seat.tile = origin + Vector2i(int(extras.col), int(extras.row))
	seat.facing = extras.facing
	seat.pose = extras.get("pose", "")
	var keyboard: String = extras.get("keyboard", "")
	seat.keyboard = key_prefix + keyboard if not keyboard.is_empty() else ""
	seat.area = extras.get("area", "")
	seat.is_reserved = bool(extras.get("reserved", false))
	var approach: Variant = extras.get("approach")
	seat.has_approach = approach is Array and approach.size() == 2
	if seat.has_approach:
		seat.approach = origin + Vector2i(int(approach[0]), int(approach[1]))
	seat.transform = _in_office(marker)
	return seat


func _doorway_of(extras: Dictionary, shell: Node3D) -> Doorway:
	var doorway := Doorway.new()
	doorway.side = extras.doorway
	doorway.wall = origin + _tile(extras.wall)
	doorway.front = origin + _tile(extras.front)
	doorway.behind = origin + _tile(extras.behind)
	doorway._closed = shell.find_child(extras.closed, true, false) as Node3D
	doorway._opened = shell.find_child(extras.open, true, false) as Node3D
	if doorway._closed == null or doorway._opened == null:
		return null
	doorway.stand(false)
	return doorway


static func _tile(value: Variant) -> Vector2i:
	return Vector2i(int(value[0]), int(value[1]))


## A transform in the room's own space, in the office's.
func _in_office(local: Transform3D) -> Transform3D:
	return local.translated(Vector3(origin.x, 0.0, origin.y))


## The seat whose id is `seat_id`, or null.
func seat_of(seat_id: String) -> Seat:
	for seat in seats:
		if seat.id == seat_id:
			return seat
	return null


## Shows the placed item `uid` in `state`, as an agent at work turns on the electronics it faces.
func show_state(uid: String, state: String) -> void:
	for placement_index in placements.size():
		if placements[placement_index].uid == uid:
			FurnitureLibrary3D.show_state(models[placement_index], state)


## The state the layout places item `uid` in, "" for none.
func placed_state(uid: String) -> String:
	for placement in placements:
		if placement.uid == uid:
			return placement.state
	return ""


## The bounds of the shell's mesh named `part` (`walls`, `slab`) in the
## room's own space, or an empty box when the shell has none.
func shell_bounds(part: String) -> AABB:
	var mesh := _shell.find_child(part, true, false) as MeshInstance3D
	if mesh == null:
		return AABB()
	var to_room := mesh.transform
	var parent := mesh.get_parent() as Node3D
	while parent != self:
		to_room = parent.transform * to_room
		parent = parent.get_parent() as Node3D
	return to_room * mesh.get_aabb()


## The model of the first placement of `item_id`, or null when the room places none.
func first_model_of(item_id: String) -> Node3D:
	for placement_index in placements.size():
		if placements[placement_index].item == item_id:
			return models[placement_index]
	return null


## Sets up the room's marks, or repaints them: `label` on the plaque on the
## top of its back wall, centred along it, the pictogram's screen and the
## band round its plinth in `colour`.
func mark(label: String, colour: Color) -> void:
	if _plaque == null:
		_plaque = MachinePlaque3D.new()
		var walls := shell_bounds(WALLS)
		var planks := shell_bounds(PLANKS)
		# The back wall stands between the walls' back face and the planks'
		# first row: the plaque stands on its top, centred along it.
		_plaque.position = Vector3(walls.get_center().x, walls.end.y, (walls.position.z + planks.position.z) / 2)
		add_child(_plaque)
		_plinth = MachinePlinth3D.new()
		_plinth.cover(shell_bounds(SLAB))
		add_child(_plinth)
	_plaque.show_name(label, colour)
	_plinth.colour = colour


## The name its plaque shows, ellipsis included, "" for a room with none.
func plaque_text() -> String:
	return _plaque.shown_name if _plaque != null else ""


## The colour its marks are painted in, white for a room with none.
func mark_colour() -> Color:
	return _plinth.colour if _plinth != null else Color.WHITE
