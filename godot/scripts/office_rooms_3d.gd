class_name OfficeRooms3D
extends Node3D

## The office's rooms, each one module of the same footprint, laid out side
## by side on one grid of cells: a room's west wall is the east wall of the
## room west of it and its north wall the south wall of the room north of
## it, so the office is one floor plan with no gap between its rooms. Where
## two rooms meet, the doorway in the wall they share stands open, and where
## a room has none beside it, its doorway stands closed in its wall, so no
## door opens onto the void:
##
## - the CTO's office at the centre, CTO_OFFICE_CELL, always open, a room or
##   a landing on each of its four sides, so it has a door in each wall;
## - the break room every machine's idle agents share, beside it at
##   BREAK_ROOM_CELL, always open;
## - the machine rooms: each machine's own, DESKS_PER_ROOM workstations and
##   a small kitchen corner, its plaque on its back wall and its plinth band
##   in the machine's colour. A machine has one as soon as the server lists
##   it or one of its agents comes, and another once its agents outnumber
##   the desks of its rooms, at most MAX_MACHINE_ROOMS in all;
## - the landings: open floor on a side of the CTO's office no room takes
##   yet, or in the cell of a room that closed between others, so every room
##   is reached from the CTO's office through doorways.
##
## A machine's first room takes the free cell nearest the CTO's office on
## screen that an open room stands beside, its next ones the free cell
## nearest its first, so the building grows round the CTO's office and a
## machine's rooms stay together. A landing's cell is free while no
## character is in it. A room never moves while it is open, and only the
## caller, which knows who is in it, closes one. Characters walk the open
## rooms' walkable tiles and the open doorways between them (`route`), and
## enter a room by its entrance: the doorway on their way from the CTO's
## office. Every tile and transform a room reports is in the office's grid
## and space, and its seats, keyboards and placements are named `room-<id>/`
## after it, so no two rooms share a name.

signal changed

const CTO_OFFICE_MODEL := "res://models/cto_office.glb"
const BREAK_ROOM_MODEL := "res://models/break_room.glb"
const MACHINE_ROOM_MODEL := "res://models/machine_room.glb"
const LANDING_MODEL := "res://models/landing.glb"
const MODELS: Array[String] = [CTO_OFFICE_MODEL, BREAK_ROOM_MODEL, MACHINE_ROOM_MODEL, LANDING_MODEL]
const LANDING := "landing"
const ROOM_KEY := "room-%d/"
const CTO_OFFICE_CELL := Vector2i(0, 0)
const BREAK_ROOM_CELL := Vector2i(1, 0)
const NORTH := Vector2i(0, -1)
const EAST := Vector2i(1, 0)
const SOUTH := Vector2i(0, 1)
const WEST := Vector2i(-1, 0)
## The cells beside a cell: one through each of its four walls.
const SIDES: Array[Vector2i] = [NORTH, EAST, SOUTH, WEST]
## The workstations of one machine room.
const DESKS_PER_ROOM := 5
## How many cells out from the CTO's office rooms may open.
const MAX_RING := 3
## The most machine rooms open at once.
const MAX_MACHINE_ROOMS := 28
## A cell's distance from another on screen counts its height this much more
## than its width, as the frame is that much wider than tall.
const SCREEN_ASPECT := 16.0 / 9.0
## What a machine's second room and the next are called after it: `omarchy 2`.
const NEXT_ROOM_LABEL := "%s %d"

## The open rooms, the hub's first, then the machine rooms and the landings in the order they opened.
var rooms: Array[OfficeRoom3D] = []
## The machines the server lists, in its order, the one it runs on first.
var machines: PackedStringArray = []
## Tiles from one cell to the next along cols and rows: the module's size, as rooms share their walls.
var pitch := Vector2i.ONE
## Whether a character is in room `room_id`, on its way through it or in
## one of its doorways: such a room is never closed by the office itself nor
## a landing given up.
var is_in_use: Callable = func(_room_id: int) -> bool: return false
var _names: Dictionary[String, String] = {}
var _walkways: Dictionary[int, OfficeWalkways3D] = {}
## Each module's shell as read once, copied for every room opened of it.
var _templates: Dictionary[String, Node3D] = {}
var _library: FurnitureLibrary3D
var _next_id := 0
## The cells machine rooms may take, nearest the CTO's office on screen first.
var _cells: Array[Vector2i] = []
var _by_cell: Dictionary[Vector2i, OfficeRoom3D] = {}
var _entrances: Dictionary[int, Entrance] = {}
var _grid := AStarGrid2D.new()
## The same floor with the CTO's office closed.
var _grid_outside_cto_office := AStarGrid2D.new()


## Where a room is entered from the CTO's office's side: the wall tile of
## the doorway it is reached through and its own floor tile before it.
class Entrance:
	var wall: Vector2i
	var inside: Vector2i

	## The yaw that faces into the room from the doorway.
	func yaw() -> float:
		return Character3D.facing_of(inside - wall)


## The CTO's office and the break room, open, the rest of the office to be
## opened round them by `open_for`, or null, with the reason logged, when a
## module cannot be read.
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


## The open room in `cell`, or null.
func room_in(cell: Vector2i) -> OfficeRoom3D:
	return _by_cell.get(cell)


func walkways_of(room_id: int) -> OfficeWalkways3D:
	return _walkways[room_id]


## Where room `room_id` is entered from the CTO's office's side.
func entrance_of(room_id: int) -> Entrance:
	return _entrances[room_id]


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
	var room: OfficeRoom3D = _by_cell.get(Vector2i(floori(float(tile.x) / pitch.x), floori(float(tile.y) / pitch.y)))
	return room.id if room != null else -1


## The open rooms `tile` belongs to: the one it is in, and the one beside
## when it is the wall tile of an open doorway between the two.
func rooms_touching(tile: Vector2i) -> Array[int]:
	var found: Array[int] = []
	var room_id := room_at(tile)
	if room_id < 0:
		return found
	found.append(room_id)
	var room := _by_cell[Vector2i(floori(float(tile.x) / pitch.x), floori(float(tile.y) / pitch.y))]
	for side: String in room.doorways:
		var doorway: OfficeRoom3D.Doorway = room.doorways[side]
		if doorway.is_open and doorway.wall == tile:
			found.append(_by_cell[room.cell + (WEST if side == OfficeRoom3D.WEST else NORTH)].id)
	return found


## Whether a character may stand on `tile`: an open room's free floor or an open doorway.
func is_walkable(tile: Vector2i) -> bool:
	return _grid.is_in_boundsv(tile) and not _grid.is_point_solid(tile)


## Which zone `tile` is in: the CTO's office, the break room or neither.
func zone_at(tile: Vector2i) -> OfficeWalkways3D.Zone:
	var room_id := room_at(tile)
	return _walkways[room_id].zone_of(tile) if room_id >= 0 else OfficeWalkways3D.Zone.NONE


## The tiles from `from` to `to`, `from` left out, each a step to one of
## the eight neighbouring tiles, a diagonal one only past two walkable tiles,
## so no step cuts a corner of furniture or of a doorway, through the open
## doorways from room to room, kept out of the CTO's office unless one of
## them is in it or there is no other way. Empty when `to` is `from` or out
## of reach.
func route(from: Vector2i, to: Vector2i) -> Array[Vector2i]:
	var steps: Array[Vector2i] = []
	if from == to or not is_walkable(from) or not is_walkable(to):
		return steps
	var path: Array[Vector2i] = []
	if zone_at(from) != OfficeWalkways3D.Zone.CTO_OFFICE and zone_at(to) != OfficeWalkways3D.Zone.CTO_OFFICE:
		path = _grid_outside_cto_office.get_id_path(from, to)
	if path.is_empty():
		path = _grid.get_id_path(from, to)
	for step in range(1, path.size()):
		steps.append(path[step])
	return steps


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
## lists first, while MAX_MACHINE_ROOMS allows, and the landings the plan
## needs, and gives up those it no longer needs and no one is in.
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
	if _mend() or opened or _entrances.is_empty():
		_relink()
		changed.emit()


## Closes `room`, a machine room. The caller sees that no one is in it. A
## landing takes its cell when the CTO's office would lack a door without
## it or a room beyond it would lose its way to the CTO's office.
func close_room(room: OfficeRoom3D) -> void:
	var cell := room.cell
	_remove(room)
	if _is_beside_cto_office(cell) or not _is_connected():
		_open(LANDING_MODEL, cell)
	_mend()
	_relink()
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


## The middle of the CTO's office: where the camera looks first.
func hub_centre() -> Vector3:
	var hub := _walkways[cto_office().id].region
	var middle := Vector2(hub.position) + Vector2(hub.size) / 2.0
	return Vector3(middle.x, 0.0, middle.y)


## The cells machine rooms may take round `centre`, `taken` left out,
## nearest `centre` on screen first, within `rings` cells of it, a module
## `cell_pitch` tiles across: the order the building grows in. Ties go to
## the cell lower on screen, then the one further left.
static func cell_order(centre: Vector2i, taken: Array[Vector2i], cell_pitch: Vector2i, rings: int) -> Array[Vector2i]:
	var middle := _on_screen(centre, cell_pitch)
	var cells: Array[Vector2i] = []
	for col in range(centre.x - rings, centre.x + rings + 1):
		for row in range(centre.y - rings, centre.y + rings + 1):
			var cell := Vector2i(col, row)
			if cell != centre and not taken.has(cell):
				cells.append(cell)
	cells.sort_custom(func(a: Vector2i, b: Vector2i) -> bool:
		var to_a := _screen_distance(_on_screen(a, cell_pitch), middle)
		var to_b := _screen_distance(_on_screen(b, cell_pitch), middle)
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
	var landing: OfficeRoom3D = _by_cell.get(cell)
	if landing != null:
		_remove(landing)
	var room := _open(MACHINE_ROOM_MODEL, cell)
	if room == null:
		return false
	room.machine_id = machine_id
	room.ordinal = ordinal
	_mark(room)
	return true


## The free cell `machine_id`'s next room takes, beside an open room:
## nearest the CTO's office for its first, else nearest its first room, or
## null when every such cell is taken.
func _free_cell(machine_id: String) -> Variant:
	var own := rooms_of(machine_id)
	var best: Variant = null
	var best_distance := INF
	for cell in _cells:
		if not _is_free(cell) or not SIDES.any(func(side: Vector2i) -> bool: return _by_cell.has(cell + side)):
			continue
		if own.is_empty():
			return cell
		var distance := _screen_distance(_on_screen(cell, pitch), _on_screen(own[0].cell, pitch))
		if distance < best_distance and not is_equal_approx(distance, best_distance):
			best = cell
			best_distance = distance
	return best


## Whether a room may open in `cell`: none stands there, or a landing no one is in.
func _is_free(cell: Vector2i) -> bool:
	var room: OfficeRoom3D = _by_cell.get(cell)
	return room == null or (room.model == LANDING and not is_in_use.call(room.id))


func _is_beside_cto_office(cell: Vector2i) -> bool:
	return SIDES.has(cell - CTO_OFFICE_CELL)


## Whether every open room but `without` is reached from the CTO's office
## through the rooms beside one another.
func _is_connected(without: OfficeRoom3D = null) -> bool:
	var reached := {CTO_OFFICE_CELL: true}
	var queue: Array[Vector2i] = [CTO_OFFICE_CELL]
	while not queue.is_empty():
		var cell: Vector2i = queue.pop_front()
		for side in SIDES:
			var next := cell + side
			var room: OfficeRoom3D = _by_cell.get(next)
			if room != null and room != without and not reached.has(next):
				reached[next] = true
				queue.append(next)
	return reached.size() == rooms.size() - (1 if without != null else 0)


## Opens a landing on every side of the CTO's office no room takes, and
## gives up every other landing the rooms reach the CTO's office without and
## no one is in. Whether it changed anything.
func _mend() -> bool:
	var mended := false
	for side in SIDES:
		if not _by_cell.has(CTO_OFFICE_CELL + side):
			_open(LANDING_MODEL, CTO_OFFICE_CELL + side)
			mended = true
	var pruned := true
	while pruned:
		pruned = false
		for room in rooms:
			if room.model == LANDING and not _is_beside_cto_office(room.cell) and not is_in_use.call(room.id) and _is_connected(room):
				_remove(room)
				pruned = true
				mended = true
				break
	return mended


## Opens every doorway between two open rooms and closes the rest, and
## lays out where characters walk and where each room is entered.
func _relink() -> void:
	for room in rooms:
		room.doorways[OfficeRoom3D.WEST].stand(_by_cell.has(room.cell + WEST))
		room.doorways[OfficeRoom3D.NORTH].stand(_by_cell.has(room.cell + NORTH))
	_lay_out_walks()
	_find_entrances()


func _lay_out_walks() -> void:
	var bounds := _walkways[rooms[0].id].region
	for room in rooms:
		bounds = bounds.merge(_walkways[room.id].region)
	for grid in [_grid, _grid_outside_cto_office]:
		grid.region = bounds
		grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
		grid.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
		grid.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
		grid.update()
		grid.fill_solid_region(bounds, true)
	for room in rooms:
		var walkways := _walkways[room.id]
		for row in walkways.region.size.y:
			for col in walkways.region.size.x:
				var tile := walkways.region.position + Vector2i(col, row)
				if not walkways.is_walkable(tile):
					continue
				_grid.set_point_solid(tile, false)
				if walkways.zone_of(tile) != OfficeWalkways3D.Zone.CTO_OFFICE:
					_grid_outside_cto_office.set_point_solid(tile, false)
		for doorway: OfficeRoom3D.Doorway in room.doorways.values():
			if doorway.is_open:
				_grid.set_point_solid(doorway.wall, false)
				_grid_outside_cto_office.set_point_solid(doorway.wall, false)


## Each room's entrance: the doorway to the room before it on its shortest
## way from the CTO's office, through the rooms beside one another, those
## north, east, south and west of a room tried in turn. The CTO's office is
## entered from the room south of it.
func _find_entrances() -> void:
	var before: Dictionary[Vector2i, Vector2i] = {CTO_OFFICE_CELL: CTO_OFFICE_CELL + SOUTH}
	var queue: Array[Vector2i] = [CTO_OFFICE_CELL]
	while not queue.is_empty():
		var cell: Vector2i = queue.pop_front()
		for side in SIDES:
			var next := cell + side
			if _by_cell.has(next) and not before.has(next):
				before[next] = cell
				queue.append(next)
	_entrances.clear()
	for room in rooms:
		_entrances[room.id] = _entrance_from(room, before.get(room.cell, room.cell + WEST))


## The doorway between `room` and the cell `from` beside it, as `room` is entered through it.
func _entrance_from(room: OfficeRoom3D, from: Vector2i) -> Entrance:
	var entrance := Entrance.new()
	var beside: OfficeRoom3D = _by_cell.get(from)
	var doorway: OfficeRoom3D.Doorway
	match from - room.cell:
		EAST:
			doorway = beside.doorways[OfficeRoom3D.WEST]
		SOUTH:
			doorway = beside.doorways[OfficeRoom3D.NORTH]
		NORTH:
			doorway = room.doorways[OfficeRoom3D.NORTH]
		_:
			doorway = room.doorways[OfficeRoom3D.WEST]
	entrance.wall = doorway.wall
	entrance.inside = doorway.front if doorway in room.doorways.values() else doorway.behind
	return entrance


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
	_by_cell[cell] = room
	add_child(room)
	if rooms.size() == 1:
		_lay_out_grid(room_walkways.region.size)
	return room


func _remove(room: OfficeRoom3D) -> void:
	rooms.erase(room)
	_walkways.erase(room.id)
	_entrances.erase(room.id)
	_by_cell.erase(room.cell)
	remove_child(room)
	room.queue_free()


## The grid every module stands on, from the first module's size: the cells
## round the CTO's office in the order rooms take them.
func _lay_out_grid(module_size: Vector2i) -> void:
	pitch = module_size
	_cells = cell_order(CTO_OFFICE_CELL, [BREAK_ROOM_CELL], pitch, MAX_RING)


## Names a machine room's plaque after its machine, and paints its marks in the machine's colour.
func _mark(room: OfficeRoom3D) -> void:
	if room.machine_id.is_empty():
		return
	var machine_name := name_of(room.machine_id)
	room.mark(machine_name if room.ordinal == 1 else NEXT_ROOM_LABEL % [machine_name, room.ordinal], colour_of(room.machine_id))
