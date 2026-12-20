class_name AgentSeating3D
extends RefCounted

## Where the 3D office puts each agent's character, by what its agent needs,
## over the seats and standing spots of the open rooms:
##
## - An agent at work sits at a workstation of one of its own machine's
##   rooms, a seat with a keyboard before it: its saved seat when that is one
##   and free, else the workstation it last worked at, else a free one in the
##   first of its machine's rooms that has one, in one of its areas first,
##   then in no area, then anywhere, at random among those (seeded, so a
##   capture is the same on every run). No agent ever sits in another
##   machine's room.
## - An agent with a permission request goes to the CTO's office: one of its
##   seats, the CTO's own excepted, else one of its standing spots. No other
##   agent is ever placed there.
## - An agent that is done or waits for input waits in the break room, which
##   every machine shares: one of its seats, none with a keyboard before it,
##   else one of its standing spots.
##
## Where its zone is full, an agent stands in its machine's lobby, the
## standing spots of its machine's rooms, nearest the door first, until a
## place it fits frees. The CTO's own seat and a seat the door does not
## reach are no one's.

enum Need { WORK, PERMISSION, REST }

var _rooms: OfficeRooms3D
var _random: RandomNumberGenerator


## A seat, or a standing spot, of one of the open rooms.
class Place:
	## The seat, or null for the standing spot `spot`.
	var seat: OfficeRoom3D.Seat
	var spot: Vector2i
	## The id of the room it is in.
	var room := 0

	static func on_seat(at: OfficeRoom3D.Seat) -> Place:
		var place := Place.new()
		place.seat = at
		place.room = at.room
		return place

	static func on_spot(at: Vector2i, room_id: int) -> Place:
		var place := Place.new()
		place.spot = at
		place.room = room_id
		return place

	## The tile a character walks to: its seat's approach, or the spot.
	func destination() -> Vector2i:
		return seat.approach if seat != null else spot

	## The tile it is on: its seat's, or the spot.
	func tile() -> Vector2i:
		return seat.tile if seat != null else spot


## The seats and spots held, which no agent is given again.
class Taken:
	var seats: Dictionary[String, bool] = {}
	var spots: Dictionary[Vector2i, bool] = {}

	func hold(place: Place) -> void:
		if place.seat != null:
			seats[place.seat.id] = true
		else:
			spots[place.spot] = true

	func release(place: Place) -> void:
		if place.seat != null:
			seats.erase(place.seat.id)
		else:
			spots.erase(place.spot)


## `random` picks among workstations alike, seeded so a capture is the same on every run.
func _init(rooms: OfficeRooms3D, random: RandomNumberGenerator) -> void:
	_rooms = rooms
	_random = random


static func need_of(agent: AgentRoster.Agent) -> Need:
	if agent.wait == AgentRoster.Wait.PERMISSION_REQUEST:
		return Need.PERMISSION
	return Need.WORK if agent.is_active and agent.wait == AgentRoster.Wait.NONE else Need.REST


## Every seat an agent may be given, room by room, in layout order.
func agent_seats() -> Array[OfficeRoom3D.Seat]:
	var seats: Array[OfficeRoom3D.Seat] = []
	for room in _rooms.rooms:
		var cto_seat_id := _rooms.walkways_of(room.id).cto_seat_id
		for seat in room.seats:
			if seat.has_approach and seat.id != cto_seat_id:
				seats.append(seat)
	return seats


## The workstations of `machine_id`'s open rooms.
func desks_of(machine_id: String) -> int:
	return agent_seats().filter(func(seat: OfficeRoom3D.Seat) -> bool: return _is_desk(seat) and _rooms.room_of(seat.room).machine_id == machine_id).size()


## The workstations of room `room_id`.
func desks_in(room_id: int) -> int:
	return agent_seats().filter(func(seat: OfficeRoom3D.Seat) -> bool: return seat.room == room_id and _is_desk(seat)).size()


## Which zone `place` is in.
func zone_of(place: Place) -> OfficeWalkways3D.Zone:
	return _rooms.walkways_of(place.room).zone_of(place.tile())


## The machine whose room `place` is in, "" for the hub's.
func machine_of(place: Place) -> String:
	return _rooms.room_of(place.room).machine_id


## Whether `place` is where `agent` belongs, by what it needs.
func fits(place: Place, agent: AgentRoster.Agent) -> bool:
	match need_of(agent):
		Need.WORK:
			return place.seat != null and _is_desk(place.seat) and machine_of(place) == agent.machine_id
		Need.PERMISSION:
			return zone_of(place) == OfficeWalkways3D.Zone.CTO_OFFICE
	return (place.seat == null or not place.seat.is_workstation()) and zone_of(place) == OfficeWalkways3D.Zone.BREAK_ROOM


## A free seat where `agent` belongs, `preferred` seat ids first, or null when every one is taken.
func pick_seat(agent: AgentRoster.Agent, preferred: PackedStringArray, areas: PackedStringArray, taken: Taken) -> Place:
	var free := agent_seats().filter(func(seat: OfficeRoom3D.Seat) -> bool: return not taken.seats.has(seat.id) and fits(Place.on_seat(seat), agent))
	for seat_id in preferred:
		for seat: OfficeRoom3D.Seat in free:
			if seat.id == seat_id:
				return Place.on_seat(seat)
	if need_of(agent) != Need.WORK:
		return Place.on_seat(free[0]) if not free.is_empty() else null
	for room in _rooms.rooms_of(agent.machine_id):
		var seat := _pick_by_area(free.filter(func(candidate: OfficeRoom3D.Seat) -> bool: return candidate.room == room.id), areas)
		if seat != null:
			return Place.on_seat(seat)
	return null


## A free place where `agent` belongs, a seat before a standing spot, or
## null when its zone is full.
func pick(agent: AgentRoster.Agent, preferred: PackedStringArray, areas: PackedStringArray, taken: Taken) -> Place:
	var place := pick_seat(agent, preferred, areas, taken)
	if place != null:
		return place
	match need_of(agent):
		Need.PERMISSION:
			return _free_spot(_rooms.cto_office(), OfficeWalkways3D.Zone.CTO_OFFICE, taken)
		Need.REST:
			return _free_spot(_rooms.break_room(), OfficeWalkways3D.Zone.BREAK_ROOM, taken)
	return null


## A free spot of `agent`'s machine's lobby, nearest the door first, or null when every one is taken.
func pick_lobby_spot(agent: AgentRoster.Agent, taken: Taken) -> Place:
	for room in _rooms.rooms_of(agent.machine_id):
		var spot := _free_spot(room, OfficeWalkways3D.Zone.NONE, taken)
		if spot != null:
			return spot
	return null


## Whether `place` is a lobby spot.
func is_lobby_spot(place: Place) -> bool:
	return place.seat == null and not machine_of(place).is_empty()


func _is_desk(seat: OfficeRoom3D.Seat) -> bool:
	return seat.is_workstation() and not _rooms.room_of(seat.room).machine_id.is_empty()


func _free_spot(room: OfficeRoom3D, zone: OfficeWalkways3D.Zone, taken: Taken) -> Place:
	for spot in _rooms.walkways_of(room.id).spots_in(zone):
		if not taken.spots.has(spot):
			return Place.on_spot(spot, room.id)
	return null


func _pick_by_area(free_seats: Array, areas: PackedStringArray) -> OfficeRoom3D.Seat:
	for in_turn: Callable in [
		func(seat: OfficeRoom3D.Seat) -> bool: return seat.area in areas,
		func(seat: OfficeRoom3D.Seat) -> bool: return seat.area.is_empty(),
		func(_seat: OfficeRoom3D.Seat) -> bool: return true,
	]:
		var candidates := free_seats.filter(in_turn)
		if not candidates.is_empty():
			return candidates[_random.randi_range(0, candidates.size() - 1)]
	return null
