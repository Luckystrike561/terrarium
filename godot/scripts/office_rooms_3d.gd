class_name OfficeRooms3D
extends Node3D

## The modular office's rooms, each one module of the same footprint, laid
## out on one grid of cells, GAP_TILES of open ground between two, so that a
## room's back wall, in front of the room before it as the camera looks,
## hides none of that room:
##
## - the hub, always open: the CTO's office at CTO_OFFICE_CELL and the break
##   room every machine's idle agents share beside it at BREAK_ROOM_CELL;
## - the machine rooms: each machine's own, DESKS_PER_ROOM workstations and
##   a small kitchen corner, its plaque on its back wall and its plinth band
##   in the machine's colour. A machine has one as soon as the server lists
##   it or one of its agents comes, and another once its agents outnumber
##   the desks of its rooms, at most MAX_MACHINE_ROOMS in all.
##
## A machine's first room takes the free cell nearest the hub on screen, its
## next ones the free cell nearest its first, so the building grows round
## the hub and a machine's rooms stay together. A room never moves while it
## is open, and only the caller, which knows who is in it, closes one.
## Every tile and transform a room reports is in the office's grid and
## space, and its seats, keyboards and placements are named `room-<id>/`
## after it, so no two rooms share a name.

signal changed

const CTO_OFFICE_MODEL := "res://models/cto_office.glb"
const BREAK_ROOM_MODEL := "res://models/break_room.glb"
const MACHINE_ROOM_MODEL := "res://models/machine_room.glb"
const MODELS: Array[String] = [CTO_OFFICE_MODEL, BREAK_ROOM_MODEL, MACHINE_ROOM_MODEL]
const ROOM_KEY := "room-%d/"
## Tiles of open ground between two rooms. A back wall 1.99 m tall hides
## the 2.4 tiles of floor behind it, as the camera looks, so a room starts
## its wall tile this far past the last tile of the room before.
const GAP_TILES := 2
const CTO_OFFICE_CELL := Vector2i(0, 0)
const BREAK_ROOM_CELL := Vector2i(1, 0)
## The workstations of one machine room.
const DESKS_PER_ROOM := 5
## How many cells out from the hub rooms may open.
const MAX_RING := 3
## The most machine rooms open at once: every cell of the two rings round the hub.
const MAX_MACHINE_ROOMS := 28
## A cell's distance from another on screen counts its height this much more
## than its width, as the frame is that much wider than tall.
const SCREEN_ASPECT := 16.0 / 9.0
## What a machine's second room and the next are called after it: `omarchy 2`.
const NEXT_ROOM_LABEL := "%s %d"

## The open rooms, the hub's first, then the machine rooms in the order they opened.
var rooms: Array[OfficeRoom3D] = []
## The machines the server lists, in its order, the one it runs on first.
var machines: PackedStringArray = []
## Tiles from one cell to the next along cols and rows: the module and the gap.
var pitch := Vector2i.ONE
var _names: Dictionary[String, String] = {}
var _walkways: Dictionary[int, OfficeWalkways3D] = {}
## Each module's shell as read once, copied for every room opened of it.
var _templates: Dictionary[String, Node3D] = {}
var _library: FurnitureLibrary3D
var _next_id := 0
## The cells machine rooms may take, nearest the hub on screen first.
var _cells: Array[Vector2i] = []


## The hub, open, or null, with the reason logged, when a module cannot be read.
static func open(library: FurnitureLibrary3D) -> OfficeRooms3D:
	var opened := OfficeRooms3D.new()
	opened._library = library
	for path in MODELS:
		var shell := GltfModel.instantiate(path)
		if shell == null:
			opened.free()
			return null
		opened._templates[path] = shell
	if opened._open(CTO_OFFICE_MODEL, CTO_OFFICE_CELL) == null or opened._open(BREAK_ROOM_MODEL, BREAK_ROOM_CELL) == null:
		opened.free()
		return null
	return opened


func _init() -> void:
	name = "Rooms"


## The module shells stay out of the tree, so they are freed here.
func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE:
		for shell in _templates.values():
			shell.free()


func cto_office() -> OfficeRoom3D:
	return rooms[0]


func break_room() -> OfficeRoom3D:
	return rooms[1]


func room_of(room_id: int) -> OfficeRoom3D:
	for room in rooms:
		if room.id == room_id:
			return room
	return null


func walkways_of(room_id: int) -> OfficeWalkways3D:
	return _walkways[room_id]


## The rooms of `machine_id`, its first first.
func rooms_of(machine_id: String) -> Array[OfficeRoom3D]:
	var found: Array[OfficeRoom3D] = []
	found.assign(rooms.filter(func(room: OfficeRoom3D) -> bool: return room.machine_id == machine_id))
	found.sort_custom(func(a: OfficeRoom3D, b: OfficeRoom3D) -> bool: return a.ordinal < b.ordinal)
	return found


## The machines with a room open, those the server lists first, in its order.
func open_machines() -> PackedStringArray:
	var found := PackedStringArray()
	for machine_id in machines:
		if not rooms_of(machine_id).is_empty():
			found.append(machine_id)
	for room in rooms:
		if not room.machine_id.is_empty() and not found.has(room.machine_id):
			found.append(room.machine_id)
	return found


## The id of the open room `tile` is in, walls included, or -1.
func room_at(tile: Vector2i) -> int:
	for room in rooms:
		if _walkways[room.id].contains(tile):
			return room.id
	return -1


## Takes the server's machine list, in order: renames their rooms. A list
## that is not well formed changes nothing and returns false.
func set_machines(definitions: Variant) -> bool:
	if not definitions is Array:
		return false
	for definition: Variant in definitions:
		if not (definition is Dictionary and definition.get("id") is String and definition.get("name") is String):
			return false
	machines.clear()
	for definition: Dictionary in definitions:
		machines.append(definition.id)
		_names[definition.id] = definition.name
	for room in rooms:
		_mark(room)
	return true


## The name the server gives `machine_id`, else the id itself.
func name_of(machine_id: String) -> String:
	return _names.get(machine_id, machine_id)


func colour_of(machine_id: String) -> Color:
	return MachineColour.of(name_of(machine_id))


## Opens rooms until every machine of `wanted` has as many as it says, each
## machine's first room before any machine's next, machines the server
## lists first, while MAX_MACHINE_ROOMS allows.
func open_for(wanted: Dictionary[String, int]) -> void:
	var order := Array(machines)
	for machine_id: String in wanted:
		if not order.has(machine_id):
			order.append(machine_id)
	var opened := false
	for first_only: bool in [true, false]:
		for machine_id: String in order:
			var limit: int = mini(wanted.get(machine_id, 0), 1) if first_only else wanted.get(machine_id, 0)
			while rooms_of(machine_id).size() < limit and _machine_room_count() < MAX_MACHINE_ROOMS:
				if not _open_machine_room(machine_id):
					break
				opened = true
	if opened:
		changed.emit()


## Closes `room`, a machine room. The caller sees that no one is in it.
func close_room(room: OfficeRoom3D) -> void:
	rooms.erase(room)
	_walkways.erase(room.id)
	remove_child(room)
	room.queue_free()
	changed.emit()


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


## Every corner of every open room's meshes, marks included: what the camera frames.
func corners() -> PackedVector3Array:
	var points := PackedVector3Array()
	for room in rooms:
		points.append_array(SceneStats3D.corners(room))
	return points


## The middle of the hub's floor: where the camera looks first.
func hub_centre() -> Vector3:
	var hub := _walkways[cto_office().id].region.merge(_walkways[break_room().id].region)
	var middle := Vector2(hub.position) + Vector2(hub.size) / 2.0
	return Vector3(middle.x, 0.0, middle.y)


## The cells machine rooms may take round a hub of `hub_cells`, nearest the
## hub on screen first, within `rings` cells of it, a module and its gap
## `cell_pitch` tiles across: the order the building grows in. Ties go to
## the cell lower on screen, then the one further left.
static func cell_order(hub_cells: Array[Vector2i], cell_pitch: Vector2i, rings: int) -> Array[Vector2i]:
	var low := hub_cells[0]
	var high := hub_cells[0]
	for cell in hub_cells:
		low = Vector2i(mini(low.x, cell.x), mini(low.y, cell.y))
		high = Vector2i(maxi(high.x, cell.x), maxi(high.y, cell.y))
	var centre := Vector2.ZERO
	for cell in hub_cells:
		centre += _on_screen(cell, cell_pitch)
	centre /= hub_cells.size()
	var cells: Array[Vector2i] = []
	for col in range(low.x - rings, high.x + rings + 1):
		for row in range(low.y - rings, high.y + rings + 1):
			if not hub_cells.has(Vector2i(col, row)):
				cells.append(Vector2i(col, row))
	cells.sort_custom(func(a: Vector2i, b: Vector2i) -> bool:
		var to_a := _screen_distance(_on_screen(a, cell_pitch), centre)
		var to_b := _screen_distance(_on_screen(b, cell_pitch), centre)
		if not is_equal_approx(to_a, to_b):
			return to_a < to_b
		var on_a := _on_screen(a, cell_pitch)
		var on_b := _on_screen(b, cell_pitch)
		if not is_equal_approx(on_a.y, on_b.y):
			return on_a.y > on_b.y
		return on_a.x < on_b.x)
	return cells


## Where the middle of `cell` lands on screen, in tile diamonds: half a tile's width across and a quarter down per tile.
static func _on_screen(cell: Vector2i, cell_pitch: Vector2i) -> Vector2:
	var middle := (Vector2(cell) + Vector2.ONE * 0.5) * Vector2(cell_pitch)
	return Vector2(middle.x - middle.y, (middle.x + middle.y) / 2.0)


static func _screen_distance(a: Vector2, b: Vector2) -> float:
	return Vector2(a.x - b.x, (a.y - b.y) * SCREEN_ASPECT).length()


func _machine_room_count() -> int:
	return rooms.filter(func(room: OfficeRoom3D) -> bool: return not room.machine_id.is_empty()).size()


func _open_machine_room(machine_id: String) -> bool:
	var cell: Variant = _free_cell(machine_id)
	if cell == null:
		return false
	var ordinal := 1
	for room in rooms_of(machine_id):
		ordinal = maxi(ordinal, room.ordinal + 1)
	var room := _open(MACHINE_ROOM_MODEL, cell)
	if room == null:
		return false
	room.machine_id = machine_id
	room.ordinal = ordinal
	_mark(room)
	return true


## The free cell `machine_id`'s next room takes: nearest the hub for its
## first, else nearest its first room, or null when every cell is taken.
func _free_cell(machine_id: String) -> Variant:
	var taken := rooms.map(func(room: OfficeRoom3D) -> Vector2i: return room.cell)
	var own := rooms_of(machine_id)
	var best: Variant = null
	var best_distance := INF
	for cell in _cells:
		if taken.has(cell):
			continue
		if own.is_empty():
			return cell
		var distance := _screen_distance(_on_screen(cell, pitch), _on_screen(own[0].cell, pitch))
		if distance < best_distance and not is_equal_approx(distance, best_distance):
			best = cell
			best_distance = distance
	return best


func _open(path: String, cell: Vector2i) -> OfficeRoom3D:
	var room_id := _next_id
	var origin := Vector2i(cell.x * pitch.x, cell.y * pitch.y)
	var room := OfficeRoom3D.of_shell(_templates[path].duplicate() as Node3D, _library, room_id, origin, ROOM_KEY % room_id)
	if room == null:
		return null
	var room_walkways := OfficeWalkways3D.of(room)
	if room_walkways == null:
		room.free()
		return null
	_next_id += 1
	room.cell = cell
	room.model = path.get_file().get_basename()
	rooms.append(room)
	_walkways[room.id] = room_walkways
	add_child(room)
	if rooms.size() == 1:
		_lay_out_grid(room_walkways.region.size)
	return room


## The grid every module stands on, from the first module's size: the cells
## round the hub in the order rooms take them.
func _lay_out_grid(module_size: Vector2i) -> void:
	pitch = module_size + Vector2i.ONE * GAP_TILES
	_cells = cell_order([CTO_OFFICE_CELL, BREAK_ROOM_CELL], pitch, MAX_RING)


## Names a machine room's plaque after its machine, and paints its marks in the machine's colour.
func _mark(room: OfficeRoom3D) -> void:
	if room.machine_id.is_empty():
		return
	var machine_name := name_of(room.machine_id)
	room.mark(machine_name if room.ordinal == 1 else NEXT_ROOM_LABEL % [machine_name, room.ordinal], colour_of(room.machine_id))
