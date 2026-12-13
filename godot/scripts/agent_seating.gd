class_name AgentSeating
extends RefCounted

## Where the current client puts the character of an agent that joins: its
## saved seat when that is free, unless it is a lounge seat while a desk is
## free, else a free desk, else a free lounge seat, either in one of the
## agent's areas first, then in no area, then anywhere. With every seat
## taken it stands on a walkable tile. A desk is a seat facing electronics,
## a lounge seat one facing none. The CTO's office (the room holding the
## first executive chair) is the CTO's: none of its seats or tiles is handed
## out.

const ELECTRONICS_CATEGORY := "electronics"
## How many tiles ahead of a seat electronics make it a desk, as the current
## client's AUTO_ON_FACING_DEPTH.
const ELECTRONICS_FACING_DEPTH := 3
const CTO_CHAIR_PREFIX := "EXEC_CHAIR"
## The widest gap in a wall line that is still a doorway.
const MAX_DOOR_WIDTH := 2
const NEIGHBOUR_STEPS: Array[Vector2i] = [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]

var _layout: OfficeLayout
var _seats: OfficeSeats
## Seats an agent may be given, in layout order: every seat outside the CTO's office.
var _agent_seats: Array[OfficeSeats.Seat] = []
## Ids of the agent seats that face no electronics.
var _lounge_seat_ids: Dictionary[String, bool] = {}
## Floor tiles under no furniture and outside the CTO's office.
var _walkable_tiles: Array[Vector2i] = []


func _init(layout: OfficeLayout, manifest: OfficeManifest, seats: OfficeSeats) -> void:
	_layout = layout
	_seats = seats
	var grid := TileGrid.new(layout, manifest)
	var furnished := {}
	var electronics := {}
	for item in layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = manifest.furniture.get(item.type)
		if frame == null:
			continue
		for tile in OfficeSeats.footprint_tiles(item, frame):
			furnished[tile] = true
			if frame.category == ELECTRONICS_CATEGORY:
				electronics[tile] = true
	var cto_office := _cto_office_tiles(grid)
	for seat in seats.list():
		if cto_office.has(seat.tile):
			continue
		_agent_seats.append(seat)
		if not _faces_electronics(seat, electronics):
			_lounge_seat_ids[seat.id] = true
	for row in grid.rows:
		for col in grid.cols:
			var tile := Vector2i(col, row)
			if _is_floor(grid, tile) and not furnished.has(tile) and not cto_office.has(tile):
				_walkable_tiles.append(tile)


## The seat for an agent joining with `saved_seat_id` and preferring
## `areas`, none of `taken_seat_ids`, or null when every seat is taken.
func pick_seat(saved_seat_id: String, areas: PackedStringArray, taken_seat_ids: Dictionary) -> OfficeSeats.Seat:
	var free_desks: Array[OfficeSeats.Seat] = []
	var free_lounge_seats: Array[OfficeSeats.Seat] = []
	for seat in _agent_seats:
		if taken_seat_ids.has(seat.id):
			continue
		if _lounge_seat_ids.has(seat.id):
			free_lounge_seats.append(seat)
		else:
			free_desks.append(seat)
	var saved: OfficeSeats.Seat = _seats.find_by_id(saved_seat_id) if not saved_seat_id.is_empty() else null
	if saved != null and (saved in free_desks or (saved in free_lounge_seats and free_desks.is_empty())):
		return saved
	var desk := _pick_by_area(free_desks, areas)
	return desk if desk != null else _pick_by_area(free_lounge_seats, areas)


## A walkable tile for an agent no seat is left for, or for a stroll, picked
## by `rng` when given, or null when the floor has none.
func pick_tile(rng: RandomNumberGenerator = null) -> Variant:
	if _walkable_tiles.is_empty():
		return null
	if rng == null:
		return _walkable_tiles.pick_random()
	return _walkable_tiles[rng.randi_range(0, _walkable_tiles.size() - 1)]


func _pick_by_area(free_seats: Array[OfficeSeats.Seat], areas: PackedStringArray) -> OfficeSeats.Seat:
	if free_seats.is_empty():
		return null
	var in_areas := free_seats.filter(func(seat: OfficeSeats.Seat) -> bool: return _layout.area_at(seat.tile) in areas)
	if not in_areas.is_empty():
		return in_areas.pick_random()
	var outside_areas := free_seats.filter(func(seat: OfficeSeats.Seat) -> bool: return _layout.area_at(seat.tile).is_empty())
	if not outside_areas.is_empty():
		return outside_areas.pick_random()
	return free_seats.pick_random()


## Whether electronics stand within ELECTRONICS_FACING_DEPTH tiles ahead of
## `seat`, or one tile to either side of a tile ahead.
static func _faces_electronics(seat: OfficeSeats.Seat, electronics: Dictionary) -> bool:
	var ahead := OfficeManifest.FACING_STEPS[seat.facing]
	var side := Vector2i(ahead.y, ahead.x)
	for depth in range(1, ELECTRONICS_FACING_DEPTH + 1):
		var tile := seat.tile + ahead * depth
		if electronics.has(tile) or electronics.has(tile + side) or electronics.has(tile - side):
			return true
	return false


## The tiles of the room around the CTO's chair: every floor tile reachable
## from it without stepping through a doorway, furniture ignored. Empty when
## the layout has no executive chair.
func _cto_office_tiles(grid: TileGrid) -> Dictionary:
	var types: Dictionary[String, String] = {}
	for item in _layout.furniture:
		types[item.uid] = item.type
	var cto_seat: OfficeSeats.Seat = null
	for seat in _seats.list():
		if types.get(seat.id.get_slice(":", 0), "").begins_with(CTO_CHAIR_PREFIX):
			cto_seat = seat
			break
	if cto_seat == null:
		return {}
	var room := {cto_seat.tile: true}
	var queue: Array[Vector2i] = [cto_seat.tile]
	while not queue.is_empty():
		var tile: Vector2i = queue.pop_front()
		for step in NEIGHBOUR_STEPS:
			var next := tile + step
			if room.has(next) or not _is_floor(grid, next) or _is_doorway(grid, next):
				continue
			room[next] = true
			queue.append(next)
	return room


static func _is_floor(grid: TileGrid, tile: Vector2i) -> bool:
	return grid.contains(tile.x, tile.y) and not grid.is_wall(tile.x, tile.y) and not grid.is_void(tile.x, tile.y)


## A floor tile in a gap of at most MAX_DOOR_WIDTH tiles in a wall line, along columns or rows.
static func _is_doorway(grid: TileGrid, tile: Vector2i) -> bool:
	for along: Vector2i in [Vector2i(1, 0), Vector2i(0, 1)]:
		var before := 0
		while before <= MAX_DOOR_WIDTH and not grid.is_wall(tile.x - along.x * (before + 1), tile.y - along.y * (before + 1)):
			before += 1
		var after := 0
		while after <= MAX_DOOR_WIDTH and not grid.is_wall(tile.x + along.x * (after + 1), tile.y + along.y * (after + 1)):
			after += 1
		if before + after + 1 <= MAX_DOOR_WIDTH:
			return true
	return false
