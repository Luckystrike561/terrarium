class_name AgentSeating3D
extends RefCounted

## Where the 3D office puts each agent's character, by what its agent needs,
## over the seats and standing spots of the open rooms:
##
## - An agent at work sits at a workstation, a seat with a keyboard before it
##   (a PC's or a laptop's) outside the CTO's office: its saved seat when
##   that is one and free, else the workstation it last worked at, else a
##   free one in the first open room that has one, in one of its areas first,
##   then in no area, then anywhere, at random among those (seeded, so a
##   capture is the same on every run).
## - An agent with a permission request goes to the CTO's office: one of its
##   seats, the CTO's own excepted, else one of its standing spots. No other
##   agent is ever placed there.
## - An agent that is done or waits for input waits in the break room: one of
##   its seats with no keyboard before it, else one of its standing spots. It
##   never holds a workstation.
##
## Where its zone is full, an agent stands in the lobby, the main room's
## standing spots outside the CTO's office and the break room, nearest the
## door first, until a place it fits frees. An office with no CTO's office
## keeps an agent with a permission request at its workstation, and one with
## no break room rests on any seat with no keyboard outside the CTO's office.
## The CTO's own seat and a seat the door does not reach are no one's.

enum Need { WORK, PERMISSION, REST }

var _rooms: OfficeRooms3D
var _random: RandomNumberGenerator


## A seat, or a standing spot, of one of the open rooms.
class Place:
	## The seat, or null for the standing spot `spot`.
	var seat: OfficeRoom3D.Seat
	var spot: Vector2i
	var room := 0

	static func on_seat(at: OfficeRoom3D.Seat) -> Place:
		var place := Place.new()
		place.seat = at
		place.room = at.room
		return place

	static func on_spot(at: Vector2i, room_index: int) -> Place:
		var place := Place.new()
		place.spot = at
		place.room = room_index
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
	for index in _rooms.rooms.size():
		var cto_seat_id := _rooms.walkways[index].cto_seat_id
		for seat in _rooms.rooms[index].seats:
			if seat.has_approach and seat.id != cto_seat_id:
				seats.append(seat)
	return seats


## The workstations of the open rooms an agent at work may be given.
func desks() -> int:
	return agent_seats().filter(_is_desk).size()


## The workstations of room `index` an agent at work may be given.
func desks_in(index: int) -> int:
	return agent_seats().filter(func(seat: OfficeRoom3D.Seat) -> bool: return seat.room == index and _is_desk(seat)).size()


## Which zone `place` is in.
func zone_of(place: Place) -> OfficeWalkways3D.Zone:
	return _rooms.walkways[place.room].zone_of(place.tile())


## Whether `place` is where an agent that needs `need` belongs.
func fits(place: Place, need: Need) -> bool:
	match _effective(need):
		Need.WORK:
			return place.seat != null and _is_desk(place.seat)
		Need.PERMISSION:
			return zone_of(place) == OfficeWalkways3D.Zone.CTO_OFFICE
	if place.seat != null and place.seat.is_workstation():
		return false
	if _has_zone(OfficeWalkways3D.Zone.BREAK_ROOM):
		return zone_of(place) == OfficeWalkways3D.Zone.BREAK_ROOM
	return zone_of(place) == OfficeWalkways3D.Zone.NONE and (place.seat != null or place.room == 0)


## A free seat where an agent that needs `need` belongs, `preferred` seat
## ids first, or null when every one is taken.
func pick_seat(need: Need, preferred: PackedStringArray, areas: PackedStringArray, taken: Taken) -> Place:
	var free := agent_seats().filter(func(seat: OfficeRoom3D.Seat) -> bool: return not taken.seats.has(seat.id) and fits(Place.on_seat(seat), need))
	for seat_id in preferred:
		for seat: OfficeRoom3D.Seat in free:
			if seat.id == seat_id:
				return Place.on_seat(seat)
	if _effective(need) != Need.WORK:
		return Place.on_seat(free[0]) if not free.is_empty() else null
	for index in _rooms.rooms.size():
		var seat := _pick_by_area(free.filter(func(candidate: OfficeRoom3D.Seat) -> bool: return candidate.room == index), areas)
		if seat != null:
			return Place.on_seat(seat)
	return null


## A free place where an agent that needs `need` belongs, a seat before a
## standing spot, or null when its zone is full.
func pick(need: Need, preferred: PackedStringArray, areas: PackedStringArray, taken: Taken) -> Place:
	var place := pick_seat(need, preferred, areas, taken)
	if place != null or _effective(need) == Need.WORK:
		return place
	var zone := OfficeWalkways3D.Zone.CTO_OFFICE if _effective(need) == Need.PERMISSION else OfficeWalkways3D.Zone.BREAK_ROOM
	if _effective(need) == Need.REST and not _has_zone(zone):
		return null
	return _free_spot(_rooms.main_walkways().spots_in(zone), taken)


## A free lobby spot, nearest the door first, or null when every one is taken.
func pick_lobby_spot(taken: Taken) -> Place:
	return _free_spot(_rooms.main_walkways().spots_in(OfficeWalkways3D.Zone.NONE), taken)


## Whether `place` is a lobby spot.
func is_lobby_spot(place: Place) -> bool:
	return place.seat == null and place.room == 0 and zone_of(place) == OfficeWalkways3D.Zone.NONE


## `need` as this office can meet it: a permission request is waited out at
## a workstation in an office with no CTO's office.
func _effective(need: Need) -> Need:
	if need == Need.PERMISSION and not _has_zone(OfficeWalkways3D.Zone.CTO_OFFICE):
		return Need.WORK
	return need


func _has_zone(zone: OfficeWalkways3D.Zone) -> bool:
	return _rooms.main_walkways().has_zone(zone)


func _is_desk(seat: OfficeRoom3D.Seat) -> bool:
	return seat.is_workstation() and _rooms.walkways[seat.room].zone_of(seat.tile) != OfficeWalkways3D.Zone.CTO_OFFICE


static func _free_spot(spots: Array[Vector2i], taken: Taken) -> Place:
	for spot in spots:
		if not taken.spots.has(spot):
			return Place.on_spot(spot, 0)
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
