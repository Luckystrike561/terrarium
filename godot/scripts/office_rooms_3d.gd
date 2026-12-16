class_name OfficeRooms3D
extends Node3D

## The 3D office's rooms: the main room Blender generated from the layout,
## with its CTO's office and its break room, and the extra rooms opened
## beside it once the roster outgrows the desks the open rooms have, each a
## copy of the workroom of desk pods Blender generated for it. An extra room
## opens past the last one along the office's columns, its back wall in line
## with the main room's, EXTRA_ROOM_GAP_TILES of open ground between them so
## that its back wall, in front of the room before it as the camera looks,
## hides none of that room. At most MAX_EXTRA_ROOMS open, and only the last
## one closes. Every tile and transform a room reports is in the office's
## grid and space, and no two open rooms share a tile.

signal changed

const EXTRA_ROOM_MODEL := "res://models/extra_room.glb"
## The extra rooms' seats, keyboards and placements are named after their
## room, so no two copies share a name: `room-<index>/<name>`.
const EXTRA_ROOM_KEY := "room-%d/"
## Tiles of open ground between two rooms. A back wall 1.99 m tall hides
## the 2.4 tiles of floor behind it, as the camera looks, so a room starts
## its wall tile this far past the last tile of the room before.
const EXTRA_ROOM_GAP_TILES := 2
## The most extra rooms the office opens, so the fitted view stays readable.
const MAX_EXTRA_ROOMS := 3

## The open rooms, the main room first, and the walkways of each.
var rooms: Array[OfficeRoom3D] = []
var walkways: Array[OfficeWalkways3D] = []
var _library: FurnitureLibrary3D


func _init(main_room: OfficeRoom3D, main_walkways: OfficeWalkways3D, library: FurnitureLibrary3D) -> void:
	name = "Rooms"
	_library = library
	_add(main_room, main_walkways)


func main() -> OfficeRoom3D:
	return rooms[0]


func main_walkways() -> OfficeWalkways3D:
	return walkways[0]


func can_open_room() -> bool:
	return rooms.size() - 1 < MAX_EXTRA_ROOMS


## Opens an extra room past the last open one. False, with the reason
## logged, when it cannot be read or MAX_EXTRA_ROOMS are open.
func open_room() -> bool:
	if not can_open_room():
		return false
	var index := rooms.size()
	var last := walkways[index - 1].region
	var origin := Vector2i(last.end.x + EXTRA_ROOM_GAP_TILES, rooms[0].origin.y)
	var room := OfficeRoom3D.open(EXTRA_ROOM_MODEL, _library, index, origin, EXTRA_ROOM_KEY % index)
	if room == null:
		return false
	var room_walkways := OfficeWalkways3D.of(room)
	if room_walkways == null:
		room.free()
		return false
	_add(room, room_walkways)
	changed.emit()
	return true


## Closes the last extra room. The caller sees that no one is in it.
func close_last_room() -> void:
	if rooms.size() < 2:
		return
	var room: OfficeRoom3D = rooms.pop_back()
	walkways.pop_back()
	room.queue_free()
	changed.emit()


## The index of the open room `tile` is in, walls included, or -1.
func index_at(tile: Vector2i) -> int:
	for index in walkways.size():
		if walkways[index].contains(tile):
			return index
	return -1


## Shows the placed item `uid` of whichever room places it in `state`.
func show_state(uid: String, state: String) -> void:
	for room in rooms:
		room.show_state(uid, state)


func placed_state(uid: String) -> String:
	for room in rooms:
		var state := room.placed_state(uid)
		if not state.is_empty():
			return state
	return ""


## Every corner of every open room's meshes: what the camera frames.
func corners() -> PackedVector3Array:
	var points := PackedVector3Array()
	for room in rooms:
		points.append_array(SceneStats3D.corners(room))
	return points


func _add(room: OfficeRoom3D, room_walkways: OfficeWalkways3D) -> void:
	rooms.append(room)
	walkways.append(room_walkways)
	add_child(room)
