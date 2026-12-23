extends Node

## Where the 3D office puts the CTO and every agent, on synthetic rosters of
## the server's own machine, in the modules Blender generated, time sped up
## so the characters walk where they belong within a test:
##
## - the CTO sits at its desk at every load, typing, an empty roster
##   included, and is never an agent: no agent is given its seat and the
##   office draws exactly one character per agent of the roster;
## - only an agent with a permission request is placed in the CTO's office,
##   no other character steps into it unless the way to its place lies
##   through it, the office having no way round it open, and an agent leaves
##   it on the very state change that answers its request;
## - an agent that is done or waits for input waits in the break room and
##   never on a workstation, and only an agent at work holds one, in a room
##   of its own machine;
## - the machine opens another room once its agents outnumber the desks of
##   its rooms, never one it does not need, and closes it once no one is in
##   it and the roster fits without it;
## - no place is in a wall or out of its room.

const FURNITURE_MODEL := "res://models/furniture.glb"
const CHARACTER_MODEL := "res://models/character.glb"
const ROSTER_SIZES: Array[int] = [0, 1, 8, 24, 40]
## What the agents of a mixed roster do, in turn.
const MIXED: Array[String] = ["work", "read", "done", "permission", "work", "input"]
const READING_TOOL := "Read"
const WORKING_TOOL := "Edit"
## Characters walk this many times faster than in the office, every frame a sixtieth of a second.
const TIME_SCALE := 8.0
const MAX_SETTLE_FRAMES := 6000
## Frames in a row with no one moving before the office counts as settled.
const STILL_FRAMES := 3
const SEED := 3
## A seated character's root may stand this far from its seat's.
const SEATED_TOLERANCE := 0.001

var _library: FurnitureLibrary3D


class Office extends Node3D:
	var camera: OfficeCamera3D
	var building: OfficeBuilding3D
	var rooms: OfficeRooms3D
	var seating: AgentSeating3D
	var live: OfficeLive3D


func _ready() -> void:
	Engine.time_scale = TIME_SCALE
	_library = FurnitureLibrary3D.open(FURNITURE_MODEL)


func _exit_tree() -> void:
	Engine.time_scale = 1.0


func test_synthetic_rosters_follow_the_rules() -> PackedStringArray:
	var failures := PackedStringArray()
	for size in ROSTER_SIZES:
		var office := _open_office()
		_apply(office, _roster(size, MIXED))
		var label := "%d agents" % size
		failures.append_array(_rule_failures(office, label))
		failures.append_array(await _settle_watching_cto_office(office, label))
		failures.append_array(_rule_failures(office, "%s, settled" % label))
		failures.append_array(_settled_failures(office, label))
		office.free()
	return failures


func test_cto_sits_at_its_desk_with_no_roster() -> PackedStringArray:
	var office := _open_office()
	var failures := _cto_failures(office, "before any snapshot")
	_apply(office, _roster(0, MIXED))
	failures.append_array(_cto_failures(office, "empty roster"))
	if not office.live.placements.is_empty():
		failures.append("the empty roster drew %d characters" % office.live.placements.size())
	office.free()
	return failures


func test_every_agent_at_work_holds_a_desk() -> PackedStringArray:
	var office := _open_office()
	_apply(office, _roster(40, ["work"]))
	var failures := _rule_failures(office, "40 at work")
	var rooms := office.rooms.rooms_of(AgentRoster.LOCAL_MACHINE_ID).size()
	if rooms != 8:
		failures.append("40 agents at work opened %d rooms, 8 hold their desks" % rooms)
	office.free()
	return failures


func test_every_idle_agent_waits_in_the_break_room() -> PackedStringArray:
	var office := _open_office()
	_apply(office, _roster(40, ["done", "input"]))
	var failures := _rule_failures(office, "40 idle")
	failures.append_array(await _settle_watching_cto_office(office, "40 idle"))
	failures.append_array(_settled_failures(office, "40 idle"))
	for placement in office.live.placements.values():
		if office.seating.zone_of(placement.place) != OfficeWalkways3D.Zone.BREAK_ROOM:
			failures.append("agent %d, idle, waits outside the break room" % placement.agent_id)
	office.free()
	return failures


func test_an_answered_permission_leaves_the_cto_office() -> PackedStringArray:
	var failures := PackedStringArray()
	var answers := {
		"the next tool": [{"type": "agentToolStart", "id": 2, "toolId": "edit-next", "status": "Editing", "toolName": WORKING_TOOL}],
		"the request cleared": [{"type": "agentToolPermissionClear", "id": 2}],
		"the turn ending": [{"type": "agentToolsClear", "id": 2}, {"type": "agentStatus", "id": 2, "status": "waiting"}],
	}
	for answer: String in answers:
		var office := _open_office()
		_apply(office, _roster(3, ["work", "permission", "work"]))
		failures.append_array(await _settle_watching_cto_office(office, answer))
		var placement: OfficeLive3D.Placement = office.live.placements[2]
		if office.seating.zone_of(placement.place) != OfficeWalkways3D.Zone.CTO_OFFICE or _zone_at(office, placement.character.tile) != OfficeWalkways3D.Zone.CTO_OFFICE:
			failures.append("%s: the agent with a permission request is not in the CTO's office" % answer)
		_apply(office, answers[answer])
		if office.seating.zone_of(placement.place) == OfficeWalkways3D.Zone.CTO_OFFICE:
			failures.append("%s: the agent is still placed in the CTO's office after its answer" % answer)
		failures.append_array(_rule_failures(office, answer))
		if not await _settle(office):
			failures.append("%s: the office did not settle" % answer)
		if _zone_at(office, placement.character.tile) == OfficeWalkways3D.Zone.CTO_OFFICE:
			failures.append("%s: the agent stayed in the CTO's office" % answer)
		failures.append_array(_settled_failures(office, answer))
		office.free()
	return failures


func test_rooms_open_for_the_roster_and_close_once_empty() -> PackedStringArray:
	var failures := PackedStringArray()
	var office := _open_office()
	var desks := OfficeRooms3D.DESKS_PER_ROOM
	_apply(office, _roster(desks, ["work"]))
	if _local_rooms(office) != 1:
		failures.append("%d agents at work opened another room for one room's %d desks" % [desks, desks])
	_apply(office, [_created(desks + 1)])
	if _local_rooms(office) != 2:
		failures.append("one agent past a room's desks left %d rooms open" % _local_rooms(office))
	failures.append_array(_rule_failures(office, "one past the desks"))
	if not await _settle(office):
		failures.append("the office did not settle with a second room open")
	_apply(office, [{"type": "agentClosed", "id": desks + 1}])
	if not await _settle(office):
		failures.append("the office did not settle after the second room's agent left")
	if _local_rooms(office) != 1:
		failures.append("the empty second room stayed open with the roster back at %d" % desks)
	office.free()
	var crowded := _open_office()
	_apply(crowded, _roster(400, ["work"]))
	var machine_rooms := crowded.rooms.rooms.filter(func(room: OfficeRoom3D) -> bool: return not room.machine_id.is_empty()).size()
	if machine_rooms != OfficeRooms3D.MAX_MACHINE_ROOMS:
		failures.append("400 agents opened %d machine rooms, %d at the most" % [machine_rooms, OfficeRooms3D.MAX_MACHINE_ROOMS])
	failures.append_array(_rule_failures(crowded, "400 at work"))
	crowded.free()
	return failures


func test_routes_keep_out_of_the_cto_office() -> PackedStringArray:
	var failures := PackedStringArray()
	var office := _open_office()
	var rooms := office.rooms
	var south := rooms.room_in(OfficeRooms3D.CTO_OFFICE_CELL + OfficeRooms3D.SOUTH)
	var from := rooms.walkways_of(south.id).standing[0]
	var to := rooms.walkways_of(rooms.break_room().id).spots_in(OfficeWalkways3D.Zone.BREAK_ROOM)[0]
	var through := rooms.route(from, to)
	if through.is_empty() or through.back() != to:
		failures.append("no route from the room south of the CTO's office to the break room east of it: %s" % [through])
	elif not through.any(func(step: Vector2i) -> bool: return rooms.zone_at(step) == OfficeWalkways3D.Zone.CTO_OFFICE):
		failures.append("the only way from the south room to the break room does not cross the CTO's office")
	_apply(office, _roster(4 * OfficeRooms3D.DESKS_PER_ROOM + 1, ["work"]))
	if rooms.room_in(OfficeRooms3D.CTO_OFFICE_CELL + OfficeRooms3D.SOUTH + OfficeRooms3D.EAST) == null:
		failures.append("five rooms of one machine leave the cell between the south room and the break room free")
	var around := rooms.route(from, to)
	if around.is_empty() or around.back() != to:
		failures.append("no route around the CTO's office: %s" % [around])
	for step in around:
		if rooms.zone_at(step) == OfficeWalkways3D.Zone.CTO_OFFICE:
			failures.append("a route passing by steps into the CTO's office at %s" % step)
			break
	var cto_spot := rooms.walkways_of(rooms.cto_office().id).spots_in(OfficeWalkways3D.Zone.CTO_OFFICE)[0]
	var visiting := rooms.route(from, cto_spot)
	if visiting.is_empty() or visiting.back() != cto_spot:
		failures.append("no route into the CTO's office for an agent going there: %s" % [visiting])
	office.free()
	return failures


func _open_office() -> Office:
	var office := Office.new()
	office.camera = OfficeCamera3D.new()
	office.add_child(office.camera)
	var random := RandomNumberGenerator.new()
	random.seed = SEED
	office.building = OfficeBuilding3D.open(_library, GltfModel.instantiate(CHARACTER_MODEL), random)
	office.add_child(office.building)
	add_child(office)
	office.rooms = office.building.rooms
	office.seating = office.building.seating
	office.live = office.building.live
	office.live.seat_cto()
	office.camera.fit(office.building.corners(), office.building.focus())
	office.building.changed.connect(func() -> void: office.camera.fit(office.building.corners(), office.building.focus()))
	return office


## Applies `messages` and the office's sync on them, as its next frame would.
func _apply(office: Office, messages: Array) -> void:
	for message: Dictionary in messages:
		office.building.apply(message)
	office.building._process(0.0)


## The snapshot of agents 1 to `size`, then what each does, `activities` in turn.
func _roster(size: int, activities: Array[String]) -> Array:
	var ids := []
	for index in size:
		ids.append(index + 1)
	var messages: Array = [
		{"type": "providerCapabilities", "providers": [{"readingTools": [READING_TOOL]}]},
		{"type": "existingAgents", "agents": ids, "agentMeta": {}, "folderNames": {}, "machineIds": {}},
	]
	for id: int in ids:
		messages.append_array(_doing(id, activities[(id - 1) % activities.size()]))
	return messages


func _created(id: int) -> Dictionary:
	return {"type": "agentCreated", "id": id, "palette": id}


func _doing(id: int, activity: String) -> Array:
	var editing := {"type": "agentToolStart", "id": id, "toolId": "edit-%d" % id, "status": "Editing", "toolName": WORKING_TOOL}
	match activity:
		"read":
			return [{"type": "agentToolStart", "id": id, "toolId": "read-%d" % id, "status": "Reading", "toolName": READING_TOOL}]
		"done":
			return [{"type": "agentStatus", "id": id, "status": "waiting"}]
		"input":
			return [{"type": "agentStatus", "id": id, "status": "waiting", "awaitingInput": true}]
		"permission":
			return [editing, {"type": "agentToolPermission", "id": id}]
	return [editing]


func _local_rooms(office: Office) -> int:
	return office.rooms.rooms_of(AgentRoster.LOCAL_MACHINE_ID).size()


## Waits for every character to reach its place, failing for any character
## whose agent has no permission request on a tile of the CTO's office on
## any frame on the way while a way round the CTO's office led from where
## its walk began to where it goes.
func _settle_watching_cto_office(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var trespassers := {}
	var journeys := {}
	var still := 0
	for frame in MAX_SETTLE_FRAMES:
		for placement in office.live.placements.values():
			var agent: AgentRoster.Agent = office.live.roster.agents[placement.agent_id]
			var journey: Array = journeys.get(placement.agent_id, [-1])
			if journey[0] != placement.journey:
				journey = [placement.journey, placement.character.tile, placement.place.destination()]
				journeys[placement.agent_id] = journey
			var is_asking := agent.wait == AgentRoster.Wait.PERMISSION_REQUEST
			if is_asking or _zone_at(office, placement.character.tile) != OfficeWalkways3D.Zone.CTO_OFFICE:
				continue
			if _zone_at(office, journey[1]) != OfficeWalkways3D.Zone.CTO_OFFICE and not office.rooms._grid_outside_cto_office.get_id_path(journey[1], journey[2]).is_empty():
				trespassers[placement.agent_id] = placement.character.tile
		still = still + 1 if _is_still(office) else 0
		if still >= STILL_FRAMES:
			break
		await get_tree().process_frame
	for id: int in trespassers:
		failures.append("%s: agent %d, with no permission request, stepped into the CTO's office at %s with a way round it open" % [label, id, trespassers[id]])
	if still < STILL_FRAMES:
		failures.append("%s: the office did not settle" % label)
	return failures


func _settle(office: Office) -> bool:
	var still := 0
	for frame in MAX_SETTLE_FRAMES:
		still = still + 1 if _is_still(office) else 0
		if still >= STILL_FRAMES:
			return true
		await get_tree().process_frame
	return false


func _is_still(office: Office) -> bool:
	if not office.live.leaving.is_empty():
		return false
	return not office.live.placements.values().any(func(placement: OfficeLive3D.Placement) -> bool: return placement.is_moving)


func _zone_at(office: Office, tile: Vector2i) -> OfficeWalkways3D.Zone:
	var room_id := office.rooms.room_at(tile)
	return office.rooms.walkways_of(room_id).zone_of(tile) if room_id >= 0 else OfficeWalkways3D.Zone.NONE


## Every rule, on where the office has placed each agent.
static func _rule_failures(office: Office, label: String) -> PackedStringArray:
	var failures := _cto_failures(office, label)
	var live := office.live
	var seating := office.seating
	var rooms := office.rooms
	var cto_seat_id := rooms.walkways_of(rooms.cto_office().id).cto_seat_id
	var wanted := live.wanted_rooms()
	var has_every_room := true
	for machine_id in wanted:
		if rooms.rooms_of(machine_id).size() < wanted[machine_id]:
			has_every_room = false
			if rooms.rooms.size() - 2 < OfficeRooms3D.MAX_MACHINE_ROOMS:
				failures.append("%s: %s has %d rooms for its %d wanted" % [label, machine_id, rooms.rooms_of(machine_id).size(), wanted[machine_id]])
	if live.placements.size() != live.roster.agents.size() and has_every_room:
		failures.append("%s: %d characters for %d agents" % [label, live.placements.size(), live.roster.agents.size()])
	var held := {}
	for placement: OfficeLive3D.Placement in live.placements.values():
		var agent: AgentRoster.Agent = live.roster.agents[placement.agent_id]
		var place := placement.place
		var where: String = place.seat.id if place.seat != null else str(place.spot)
		var said := "%s: agent %d at %s" % [label, agent.id, where]
		if held.has(where):
			failures.append("%s, which agent %d holds too" % [said, held[where]])
		held[where] = agent.id
		if place.seat != null and place.seat.id == cto_seat_id:
			failures.append("%s, the CTO's own seat" % said)
		var walkways := rooms.walkways_of(place.room)
		if not walkways.contains(place.tile()) or not walkways.is_walkable(place.destination()):
			failures.append("%s, reached from %s: in a wall or out of its room" % [said, place.destination()])
		var machine := seating.machine_of(place)
		if not machine.is_empty() and machine != agent.machine_id:
			failures.append("%s, in a room of %s, not of its machine %s" % [said, machine, agent.machine_id])
		var zone := seating.zone_of(place)
		var is_desk: bool = place.seat != null and place.seat.is_workstation() and not machine.is_empty()
		if agent.wait == AgentRoster.Wait.PERMISSION_REQUEST:
			if zone != OfficeWalkways3D.Zone.CTO_OFFICE:
				failures.append("%s, asking for a permission outside the CTO's office" % said)
		elif agent.is_active and agent.wait == AgentRoster.Wait.NONE:
			if not is_desk and has_every_room:
				failures.append("%s, at work away from a desk" % said)
		elif zone != OfficeWalkways3D.Zone.BREAK_ROOM or is_desk:
			failures.append("%s, idle outside the break room or at a desk" % said)
	for room in rooms.rooms:
		if seating.desks_in(room.id) > OfficeRooms3D.DESKS_PER_ROOM:
			failures.append("%s: room %d has %d desks" % [label, room.id, seating.desks_in(room.id)])
	return failures


## The CTO at its desk, typing, its PC on.
static func _cto_failures(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var cto := office.live.cto
	var room := office.rooms.cto_office()
	var seat := room.seat_of(office.rooms.walkways_of(room.id).cto_seat_id)
	if cto == null or seat == null:
		failures.append("%s: no CTO" % label)
		return failures
	if cto.posture != Character3D.Posture.SEATED or cto.position.distance_to(seat.transform.origin) > SEATED_TOLERANCE:
		failures.append("%s: the CTO is not seated at %s" % [label, seat.id])
	if cto.current_clip() != OfficeLive3D.TYPE:
		failures.append("%s: the CTO plays %s at its desk" % [label, cto.current_clip()])
	if not _is_on(room, seat.keyboard):
		failures.append("%s: the CTO's PC is off" % label)
	return failures


static func _is_on(room: OfficeRoom3D, uid: String) -> bool:
	for index in room.placements.size():
		if room.placements[index].uid != uid:
			continue
		for part in room.models[index].get_children():
			if part.get_meta("extras", {}).get(FurnitureLibrary3D.STATE_KEY, "") == OfficeLive3D.PC_ON:
				return part.visible
	return false


## Every character on its place: seated on its seat's root, or standing on its spot.
static func _settled_failures(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	for placement: OfficeLive3D.Placement in office.live.placements.values():
		var character := placement.character
		var place := placement.place
		if place.seat != null:
			if character.posture != Character3D.Posture.SEATED or character.position.distance_to(place.seat.transform.origin) > SEATED_TOLERANCE:
				failures.append("%s: agent %d is not seated on %s" % [label, placement.agent_id, place.seat.id])
		elif character.posture != Character3D.Posture.STANDING or character.tile != place.spot:
			failures.append("%s: agent %d is not standing on %s" % [label, placement.agent_id, place.spot])
	return failures
