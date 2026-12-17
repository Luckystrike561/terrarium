class_name OfficeFloor3D
extends Node3D

## One floor of the 3D office: the diorama of one machine, with its own
## rooms (the main room Blender generated, its CTO's office and break room,
## and the extra rooms it opens), its own CTO and the agents of that machine
## only. It stands `position.y` above the first floor, everything it holds
## raised with it.
##
## Once the building holds more than one floor, the floor is named: a plaque
## on its back wall with the name the server reports, and a band in the
## floor's colour round its plinth. A lone office, as in the current client,
## shows neither.

const ROOM_MODEL := "res://models/room.glb"
const WALLS := "walls"
const PLANKS := "floor"

## The floor's machine: `local` for the one the server runs on.
var id: String
var floor_name := ""
var rooms: OfficeRooms3D
var seating: AgentSeating3D
var live: OfficeLive3D
## Whether the plaque and the plinth band are shown.
var is_named := false:
	set(value):
		is_named = value
		_show_marks()

var _plaque: FloorPlaque3D
var _plinth: FloorPlinth3D


func _init(machine_id: String, main_room: OfficeRoom3D, walkways: OfficeWalkways3D, library: FurnitureLibrary3D, worker: Node3D, roster: AgentRoster, random: RandomNumberGenerator) -> void:
	id = machine_id
	name = "Floor-%s" % machine_id
	rooms = OfficeRooms3D.new(main_room, walkways, library)
	add_child(rooms)
	seating = AgentSeating3D.new(rooms, random)
	live = OfficeLive3D.new(rooms, seating, worker, roster, machine_id)
	add_child(live)
	rooms.changed.connect(_cover_plinth)


## A floor of its own copy of the main room, or null, with the reason logged,
## when the room cannot be read. `worker` is the floor's to keep.
static func open(machine_id: String, library: FurnitureLibrary3D, worker: Node3D, roster: AgentRoster, random: RandomNumberGenerator) -> OfficeFloor3D:
	var room := OfficeRoom3D.open(ROOM_MODEL, library)
	if room == null:
		worker.free()
		return null
	var walkways := OfficeWalkways3D.of(room)
	if walkways == null:
		room.free()
		worker.free()
		return null
	return OfficeFloor3D.new(machine_id, room, walkways, library, worker, roster, random)


## Names the floor `value`: the plaque's text and the floor's colour.
func rename(value: String) -> void:
	floor_name = value
	if _plaque != null:
		_paint()


## The name the plaque shows, ellipsis included, or "" while it shows none.
func plaque_text() -> String:
	return _plaque.shown_name if is_named else ""


func colour() -> Color:
	return FloorColour.of(floor_name)


## Every corner of the bounds of every mesh of the floor's rooms and marks:
## what the camera frames and the floors are stacked by.
func corners() -> PackedVector3Array:
	var points := rooms.corners()
	if is_named:
		points.append_array(SceneStats3D.corners(_plaque))
		points.append_array(SceneStats3D.corners(_plinth))
	return points


func _show_marks() -> void:
	if is_named and _plaque == null:
		_add_marks()
	if _plaque != null:
		_plaque.visible = is_named
		_plinth.visible = is_named


func _add_marks() -> void:
	_plaque = FloorPlaque3D.new()
	var walls := rooms.main().shell_bounds(WALLS)
	var planks := rooms.main().shell_bounds(PLANKS)
	# The back wall stands between the walls' back face and the planks' first
	# row: the plaque stands on its top, centred along it.
	_plaque.position = Vector3(walls.get_center().x, walls.end.y, (walls.position.z + planks.position.z) / 2)
	add_child(_plaque)
	_plinth = FloorPlinth3D.new()
	add_child(_plinth)
	_cover_plinth()
	_paint()


func _cover_plinth() -> void:
	if _plinth != null:
		_plinth.cover(rooms.rooms)


func _paint() -> void:
	_plaque.show_floor(floor_name, colour())
	_plinth.colour = colour()
