class_name AgentSeating3D
extends RefCounted

## Where the 3D office puts the character of an agent that joins, by the
## current client's rule over the 3D room's own seats: its saved seat when
## that is free, unless it is a lounge seat while a workstation is free, else
## a free workstation, else a free lounge seat, either in one of the agent's
## areas first, then in no area, then anywhere, at random among those. A
## workstation is a seat with a keyboard before it, a PC's or a laptop's, so
## no agent at work is ever sat on a sofa or a stool. The CTO's office is the
## CTO's, and a seat the door does not reach is no one's. With every seat
## taken, an agent stands on the first free standing spot, by the door.

var _seats: Array[OfficeRoom3D.Seat] = []
var _seats_by_id: Dictionary[String, OfficeRoom3D.Seat] = {}
var _standing: Array[Vector2i] = []
var _random: RandomNumberGenerator


## `random` picks among seats alike, seeded so a capture is the same on every run.
func _init(room: OfficeRoom3D, walkways: OfficeWalkways3D, random: RandomNumberGenerator) -> void:
	for seat in room.seats:
		if seat.is_reserved or not seat.has_approach:
			continue
		_seats.append(seat)
		_seats_by_id[seat.id] = seat
	_standing = walkways.standing
	_random = random


## Every seat an agent may be given, in layout order.
func seats() -> Array[OfficeRoom3D.Seat]:
	return _seats


## The seat for an agent joining with `saved_seat_id` and preferring
## `areas`, none of `taken_seat_ids`, or null when every seat is taken.
func pick_seat(saved_seat_id: String, areas: PackedStringArray, taken_seat_ids: Dictionary) -> OfficeRoom3D.Seat:
	var free := _free(taken_seat_ids)
	var workstations := free.filter(func(seat: OfficeRoom3D.Seat) -> bool: return seat.is_workstation())
	var lounge_seats := free.filter(func(seat: OfficeRoom3D.Seat) -> bool: return not seat.is_workstation())
	var saved: OfficeRoom3D.Seat = _seats_by_id.get(saved_seat_id)
	if saved != null and (saved in workstations or (saved in lounge_seats and workstations.is_empty())):
		return saved
	var workstation := _pick_by_area(workstations, areas)
	return workstation if workstation != null else _pick_by_area(lounge_seats, areas)


## A free workstation for an agent preferring `areas`, or null.
func pick_workstation(areas: PackedStringArray, taken_seat_ids: Dictionary) -> OfficeRoom3D.Seat:
	return _pick_by_area(_free(taken_seat_ids).filter(func(seat: OfficeRoom3D.Seat) -> bool: return seat.is_workstation()), areas)


## The first standing spot none of `taken_spots` holds, or null when every one does.
func pick_spot(taken_spots: Dictionary) -> Variant:
	for spot in _standing:
		if not taken_spots.has(spot):
			return spot
	return null


func _free(taken_seat_ids: Dictionary) -> Array[OfficeRoom3D.Seat]:
	var free: Array[OfficeRoom3D.Seat] = []
	for seat in _seats:
		if not taken_seat_ids.has(seat.id):
			free.append(seat)
	return free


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
