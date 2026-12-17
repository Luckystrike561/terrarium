extends Node

## Where the 3D office puts the CTO and every agent, on synthetic rosters, in
## the rooms Blender generated from the default layout, time sped up so the
## characters walk where they belong within a test:
##
## - the CTO sits at its desk at every load, typing, an empty roster
##   included, and is never an agent: no agent is given its seat and the
##   office draws exactly one character per agent of the roster;
## - only an agent with a permission request is placed in the CTO's office,
##   no other character ever steps into it, and an agent leaves it on the
##   very state change that answers its request;
## - an agent that is done or waits for input waits in the break room and
##   never on a workstation, and only an agent at work holds one;
## - the office opens an extra room once the roster outgrows its desks, never
##   one it does not need, at most OfficeRooms3D.MAX_EXTRA_ROOMS, and closes
##   it once no one is in it and the roster fits without it;
## - no place is in a wall or out of its room, and every open room is whole
##   inside the fitted frame.

const FURNITURE_MODEL := "res://models/furniture.glb"
const ROOM_MODEL := "res://models/room.glb"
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
	if office.rooms.rooms.size() != 2:
		failures.append("40 agents at work opened %d rooms, 2 hold their desks" % office.rooms.rooms.size())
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
	var main_desks := office.seating.desks()
	_apply(office, _roster(main_desks, ["work"]))
	if office.rooms.rooms.size() != 1:
		failures.append("%d agents at work opened an extra room for the main room's %d desks" % [main_desks, main_desks])
	_apply(office, [_created(main_desks + 1)])
	if office.rooms.rooms.size() != 2:
		failures.append("one agent past the main room's desks left %d rooms open" % office.rooms.rooms.size())
	failures.append_array(_rule_failures(office, "one past the desks"))
	if not await _settle(office):
		failures.append("the office did not settle with an extra room open")
	_apply(office, [{"type": "agentClosed", "id": main_desks + 1}])
	if not await _settle(office):
		failures.append("the office did not settle after the extra room's agent left")
	if office.rooms.rooms.size() != 1:
		failures.append("the empty extra room stayed open with the roster back at %d" % main_desks)
	office.free()
	var crowded := _open_office()
	_apply(crowded, _roster(150, ["work"]))
	if crowded.rooms.rooms.size() != 1 + OfficeRooms3D.MAX_EXTRA_ROOMS:
		failures.append("150 agents opened %d rooms, %d at the most" % [crowded.rooms.rooms.size(), 1 + OfficeRooms3D.MAX_EXTRA_ROOMS])
	failures.append_array(_rule_failures(crowded, "150 at work"))
	crowded.free()
	return failures


func test_the_fitted_frame_holds_every_open_room() -> PackedStringArray:
	var failures := PackedStringArray()
	var office := _open_office()
	while true:
		var label := "%d rooms open" % office.rooms.rooms.size()
		failures.append_array(_framing_failures(office, label))
		var is_main_alone := office.rooms.rooms.size() == 1
		if is_main_alone != (office.camera.zoom == OfficeCamera3D.ZOOM_MIN):
			failures.append("%s: fitted at zoom %.3f" % [label, office.camera.zoom])
		if not office.rooms.open_room():
			break
	office.free()
	return failures


func test_routes_keep_out_of_the_cto_office() -> PackedStringArray:
	var failures := PackedStringArray()
	var room := OfficeRoom3D.new()
	room.door = {"wall": [0, 0], "entry": [0, 1]}
	room.walkways = {
		"cols": 5,
		"rows": 3,
		"walkable": ["11111", "11111", "11111"],
		"zones": ["--C--", "--C--", "-----"],
		"standing": [],
		"cto_seat": "",
	}
	var walkways := OfficeWalkways3D.of(room)
	room.free()
	var passing := walkways.route(Vector2i(0, 0), Vector2i(4, 0))
	if passing.is_empty() or passing.back() != Vector2i(4, 0):
		failures.append("no route around the CTO's office: %s" % [passing])
	for step in passing:
		if walkways.zone_of(step) == OfficeWalkways3D.Zone.CTO_OFFICE:
			failures.append("a route passing by steps into the CTO's office at %s" % step)
	var visiting := walkways.route(Vector2i(0, 0), Vector2i(2, 0))
	if visiting.is_empty() or visiting.back() != Vector2i(2, 0):
		failures.append("no route into the CTO's office for an agent going there: %s" % [visiting])
	return failures


func _open_office() -> Office:
	var office := Office.new()
	office.camera = OfficeCamera3D.new()
	office.add_child(office.camera)
	var room := OfficeRoom3D.open(ROOM_MODEL, _library)
	var random := RandomNumberGenerator.new()
	random.seed = SEED
	office.building = OfficeBuilding3D.new(room, OfficeWalkways3D.of(room), _library, GltfModel.instantiate(CHARACTER_MODEL), random)
	office.add_child(office.building)
	add_child(office)
	var ground := office.building.ground()
	office.rooms = ground.rooms
	office.seating = ground.seating
	office.live = ground.live
	office.live.seat_cto()
	office.camera.fit(office.building.corners())
	office.building.changed.connect(func() -> void: office.camera.fit(office.building.corners()))
	return office


## Applies `messages` and the office's sync on them, as its next frame would.
func _apply(office: Office, messages: Array) -> void:
	for message: Dictionary in messages:
		office.building.apply(message)
	office.building._process(0.0)
	office.live._process(0.0)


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


## Waits for every character to reach its place, failing for any character
## whose agent has no permission request on a tile of the CTO's office on
## any frame on the way.
func _settle_watching_cto_office(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var trespassers := {}
	var still := 0
	for frame in MAX_SETTLE_FRAMES:
		for placement in office.live.placements.values():
			var agent: AgentRoster.Agent = office.live.roster.agents[placement.agent_id]
			var is_asking := agent.wait == AgentRoster.Wait.PERMISSION_REQUEST
			if not is_asking and _zone_at(office, placement.character.tile) == OfficeWalkways3D.Zone.CTO_OFFICE:
				trespassers[placement.agent_id] = placement.character.tile
		still = still + 1 if _is_still(office) else 0
		if still >= STILL_FRAMES:
			break
		await get_tree().process_frame
	for id: int in trespassers:
		failures.append("%s: agent %d, with no permission request, stepped into the CTO's office at %s" % [label, id, trespassers[id]])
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
	return not office.live.placements.values().any(func(placement: OfficeLive3D.Placement) -> bool: return placement.is_moving or placement.is_changing_rooms)


func _zone_at(office: Office, tile: Vector2i) -> OfficeWalkways3D.Zone:
	var index := office.rooms.index_at(tile)
	return office.rooms.walkways[index].zone_of(tile) if index >= 0 else OfficeWalkways3D.Zone.NONE


## Every rule, on where the office has placed each agent.
func _rule_failures(office: Office, label: String) -> PackedStringArray:
	var failures := _cto_failures(office, label)
	var live := office.live
	var seating := office.seating
	var rooms := office.rooms
	var cto_seat_id := rooms.main_walkways().cto_seat_id
	if live.placements.size() != live.roster.agents.size() and seating.desks() >= live.roster.agents.size():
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
		var walkways := rooms.walkways[place.room]
		if not walkways.contains(place.tile()) or not walkways.is_walkable(place.destination()):
			failures.append("%s, reached from %s: in a wall or out of its room" % [said, place.destination()])
		var zone := _zone_at(office, place.tile())
		var is_desk: bool = place.seat != null and place.seat.is_workstation() and zone != OfficeWalkways3D.Zone.CTO_OFFICE
		if agent.wait == AgentRoster.Wait.PERMISSION_REQUEST:
			if zone != OfficeWalkways3D.Zone.CTO_OFFICE:
				failures.append("%s, asking for a permission outside the CTO's office" % said)
		elif agent.is_active and agent.wait == AgentRoster.Wait.NONE:
			if not is_desk and seating.desks() >= live.roster.agents.size():
				failures.append("%s, at work away from a desk" % said)
		elif zone != OfficeWalkways3D.Zone.BREAK_ROOM or is_desk:
			failures.append("%s, idle outside the break room or at a desk" % said)
	if seating.desks() < live.roster.agents.size() and rooms.can_open_room():
		failures.append("%s: %d desks for %d agents with a room left to open" % [label, seating.desks(), live.roster.agents.size()])
	var last := rooms.rooms.size() - 1
	if last > 0 and seating.desks() - seating.desks_in(last) >= live.roster.agents.size():
		failures.append("%s: %d rooms open, the roster fits fewer" % [label, rooms.rooms.size()])
	failures.append_array(_framing_failures(office, label))
	return failures


## The CTO at its desk, typing, its PC on.
func _cto_failures(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var cto := office.live.cto
	var seat := office.rooms.main().seat_of(office.rooms.main_walkways().cto_seat_id)
	if cto == null or seat == null:
		failures.append("%s: no CTO" % label)
		return failures
	if cto.posture != Character3D.Posture.SEATED or cto.position.distance_to(seat.transform.origin) > SEATED_TOLERANCE:
		failures.append("%s: the CTO is not seated at %s" % [label, seat.id])
	if cto.current_clip() != OfficeLive3D.TYPE:
		failures.append("%s: the CTO plays %s at its desk" % [label, cto.current_clip()])
	if not _is_on(office.rooms.main(), seat.keyboard):
		failures.append("%s: the CTO's PC is off" % label)
	return failures


func _is_on(room: OfficeRoom3D, uid: String) -> bool:
	for index in room.placements.size():
		if room.placements[index].uid != uid:
			continue
		for part in room.models[index].get_children():
			if part.get_meta("extras", {}).get(FurnitureLibrary3D.STATE_KEY, "") == OfficeLive3D.PC_ON:
				return part.visible
	return false


## Every character on its place: seated on its seat's root, or standing on its spot.
func _settled_failures(office: Office, label: String) -> PackedStringArray:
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


## Every corner of every open room inside the frame at the fitted view.
func _framing_failures(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var frame := Rect2(Vector2.ZERO, office.get_viewport().get_visible_rect().size)
	for corner in office.rooms.corners():
		var point := office.camera.frame_point(corner)
		if not frame.has_point(point):
			failures.append("%s: %s lands at %s, outside the %s frame at zoom %.3f" % [label, corner, point, frame.size, office.camera.zoom])
			break
	return failures
