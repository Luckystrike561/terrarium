extends Node

## The modular office: one floor plan, the CTO's office at its centre with a
## door in each of its four walls, the shared break room beside it and one
## room per machine round them, every room sharing its walls with the rooms
## beside it, on synthetic machine lists and rosters, time sped up so
## characters walk within a test:
##
## - how many rooms each machine has follows its agents, DESKS_PER_ROOM
##   desks a room: 1 machine with 1 agent, 1 machine with 7 agents (two
##   rooms), 3 machines, 25 agents on one machine (five rooms);
## - every agent at work sits in a room of its own machine, idle agents wait
##   in the break room, and an agent whose machine changes walks through the
##   doorways to its new room;
## - rooms take the cells round the CTO's office nearest it, side by side,
##   never overlap, never move, a machine's next room opens beside its first,
##   and every doorway stands open exactly where two rooms meet;
## - every room is reached from the CTO's office through doorways, a room
##   closing between others leaves a landing in its place, and every walk to
##   the break room or the CTO's office steps through doorways only;
## - every machine room carries a plaque with its machine's name, the next
##   ones numbered, renamed live, and its colour is stable;
## - the camera stays at zoom 1 or more, centred on the CTO's office, and
##   scrolls over an office larger than the frame, and in a frame of any
##   shape a window gives it puts every point where the 32 x 16 projection
##   does;
## - the machine room holds DESKS_PER_ROOM workstations and a kitchen corner.

const FURNITURE_MODEL := "res://models/furniture.glb"
const CHARACTER_MODEL := "res://models/character.glb"
const TIME_SCALE := 8.0
const MAX_SETTLE_FRAMES := 6000
const SEED := 3
const WORKING_TOOL := "Edit"
const OMARCHY := "4f9a1c"
const WORK := "b7d02e"
const MACHINES := [
	{"id": AgentRoster.LOCAL_MACHINE_ID, "name": "terrarium"},
	{"id": OMARCHY, "name": "omarchy"},
	{"id": WORK, "name": "work"},
]
const KITCHEN_ITEMS: Array[String] = ["FRIDGE", "KITCHEN_COUNTER", "SMALL_TABLE"]
## The frames aspect expand gives 16:9, 16:10, 4:3 and 21:9 windows.
const FRAME_SHAPES: Array[Vector2i] = [Vector2i(640, 360), Vector2i(640, 400), Vector2i(640, 480), Vector2i(853, 360)]
## How far, in frame px, the camera's own projection may land from frame_point's.
const PROJECTION_TOLERANCE_PX := 0.01

var _library: FurnitureLibrary3D


class Office extends Node3D:
	var camera: OfficeCamera3D
	var building: OfficeBuilding3D


func _ready() -> void:
	Engine.time_scale = TIME_SCALE
	_library = FurnitureLibrary3D.open(FURNITURE_MODEL)


func _exit_tree() -> void:
	Engine.time_scale = 1.0


func test_one_machine_with_one_agent_has_one_room() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": [MACHINES[0]]}, _at_work({"1": AgentRoster.LOCAL_MACHINE_ID})])
	var failures := _room_count_failures(office, {AgentRoster.LOCAL_MACHINE_ID: 1}, "1 agent")
	failures.append_array(_plaque_failures(office, AgentRoster.LOCAL_MACHINE_ID, ["terrarium"], "1 agent"))
	failures.append_array(_seated_at_own_desks_failures(office, "1 agent"))
	failures.append_array(await _settled_rule_failures(office, "1 agent"))
	office.free()
	return failures


func test_one_machine_with_seven_agents_has_two_rooms() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": [MACHINES[0]]}, _at_work(_on(AgentRoster.LOCAL_MACHINE_ID, 1, 7))])
	var failures := _room_count_failures(office, {AgentRoster.LOCAL_MACHINE_ID: 2}, "7 agents")
	failures.append_array(_plaque_failures(office, AgentRoster.LOCAL_MACHINE_ID, ["terrarium", "terrarium 2"], "7 agents"))
	failures.append_array(_seated_at_own_desks_failures(office, "7 agents"))
	var rooms := office.building.rooms.rooms_of(AgentRoster.LOCAL_MACHINE_ID)
	if rooms.size() == 2 and not _are_neighbours(rooms[0].cell, rooms[1].cell):
		failures.append("the second room at %s is not beside the first at %s" % [rooms[1].cell, rooms[0].cell])
	failures.append_array(_layout_failures(office, "7 agents"))
	failures.append_array(await _settled_rule_failures(office, "7 agents"))
	office.free()
	return failures


func test_three_machines_have_a_room_each() -> PackedStringArray:
	var office := _open_office()
	var machines := _on(AgentRoster.LOCAL_MACHINE_ID, 1, 2)
	machines.merge(_on(OMARCHY, 3, 5))
	machines.merge(_on(WORK, 6, 6))
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}, _at_work(machines)])
	var failures := _room_count_failures(office, {AgentRoster.LOCAL_MACHINE_ID: 1, OMARCHY: 1, WORK: 1}, "3 machines")
	for definition: Dictionary in MACHINES:
		failures.append_array(_plaque_failures(office, definition.id, [definition.name], "3 machines"))
	failures.append_array(_seated_at_own_desks_failures(office, "3 machines"))
	failures.append_array(_layout_failures(office, "3 machines"))
	if office.building.rooms.open_machines() != PackedStringArray([AgentRoster.LOCAL_MACHINE_ID, OMARCHY, WORK]):
		failures.append("the machines open in the order %s, not the server's" % [office.building.rooms.open_machines()])
	failures.append_array(await _settled_rule_failures(office, "3 machines"))
	office.free()
	return failures


func test_twenty_five_agents_on_one_machine_have_five_rooms() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": [MACHINES[0]]}, _at_work(_on(AgentRoster.LOCAL_MACHINE_ID, 1, 25))])
	var failures := _room_count_failures(office, {AgentRoster.LOCAL_MACHINE_ID: 5}, "25 agents")
	failures.append_array(_plaque_failures(office, AgentRoster.LOCAL_MACHINE_ID, ["terrarium", "terrarium 2", "terrarium 3", "terrarium 4", "terrarium 5"], "25 agents"))
	failures.append_array(_seated_at_own_desks_failures(office, "25 agents"))
	failures.append_array(_layout_failures(office, "25 agents"))
	for room in office.building.rooms.rooms_of(AgentRoster.LOCAL_MACHINE_ID):
		if office.building.seating.desks_in(room.id) != OfficeRooms3D.DESKS_PER_ROOM:
			failures.append("room %s has %d desks" % [room.plaque_text(), office.building.seating.desks_in(room.id)])
	failures.append_array(await _settled_rule_failures(office, "25 agents"))
	office.free()
	return failures


func test_idle_agents_of_every_machine_share_the_break_room() -> PackedStringArray:
	var office := _open_office()
	var machines := _on(AgentRoster.LOCAL_MACHINE_ID, 1, 3)
	machines.merge(_on(OMARCHY, 4, 6))
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}, _at_work(machines)])
	var failures := PackedStringArray()
	if not await _settle(office):
		failures.append("the office did not settle at work")
	var idle := [2, 3, 5, 6]
	_apply(office, idle.map(func(id: int) -> Dictionary: return {"type": "agentStatus", "id": id, "status": "waiting"}))
	if not await _settle(office):
		failures.append("the office did not settle once idle")
	for id: int in idle:
		var placement := office.building.placement_of(id)
		if placement == null or office.building.seating.zone_of(placement.place) != OfficeWalkways3D.Zone.BREAK_ROOM:
			failures.append("agent %d, idle, is not in the break room" % id)
			continue
		failures.append_array(_trail_failures(office, placement.character, "agent %d to the break room" % id))
	failures.append_array(await _settled_rule_failures(office, "idle agents of two machines"))
	office.free()
	return failures


func test_an_agent_whose_machine_changes_walks_to_its_new_room() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}, _at_work({"1": AgentRoster.LOCAL_MACHINE_ID, "2": OMARCHY})])
	var failures := PackedStringArray()
	if not await _settle(office):
		failures.append("the office did not settle")
	var before := office.building.rooms.room_at(office.building.placement_of(1).character.tile)
	_apply(office, [_at_work({"1": WORK, "2": OMARCHY})])
	var moved := office.building.placement_of(1)
	if moved == null or office.building.seating.machine_of(moved.place) != WORK:
		failures.append("agent 1, now on work, is not placed in work's room")
	elif not moved.is_moving:
		failures.append("agent 1 appeared in its new room instead of walking there")
	if not await _settle(office):
		failures.append("the office did not settle after agent 1 moved")
	failures.append_array(_seated_at_own_desks_failures(office, "agent 1 moved"))
	if moved != null:
		failures.append_array(_trail_failures(office, moved.character, "agent 1 to work's room"))
		if moved.character.trail.is_empty() or office.building.rooms.room_at(moved.character.trail.back()) == before:
			failures.append("agent 1 did not leave its first room")
	office.free()
	return failures


func test_an_unlisted_machine_gets_a_room_named_after_it() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": [MACHINES[0]]}, _at_work({"1": "unlisted"})])
	var failures := _plaque_failures(office, "unlisted", ["unlisted"], "unlisted machine")
	failures.append_array(_seated_at_own_desks_failures(office, "unlisted machine"))
	office.free()
	return failures


func test_plaques_follow_the_server_names() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}])
	var failures := PackedStringArray()
	for definition: Dictionary in MACHINES:
		failures.append_array(_plaque_failures(office, definition.id, [definition.name], "three machines, empty"))
	_apply(office, [{"type": "floorsLoaded", "floors": [MACHINES[0], {"id": OMARCHY, "name": "laptop"}, MACHINES[2]]}])
	failures.append_array(_plaque_failures(office, OMARCHY, ["laptop"], "omarchy renamed"))
	var long_name := "a-build-server-with-a-very-long-host-name"
	_apply(office, [{"type": "floorsLoaded", "floors": [MACHINES[0], {"id": WORK, "name": long_name}]}])
	var rooms := office.building.rooms.rooms_of(WORK)
	var plaque := rooms[0].plaque_text() if not rooms.is_empty() else ""
	if not (plaque.ends_with(MachinePlaque3D.ELLIPSIS) and long_name.begins_with(plaque.trim_suffix(MachinePlaque3D.ELLIPSIS))):
		failures.append("a name too long for the board shows as %s" % plaque)
	if not office.building.rooms.rooms_of(OMARCHY).is_empty():
		failures.append("omarchy, no longer listed and with no agent, keeps its room")
	office.free()
	return failures


func test_machine_colours_are_stable() -> PackedStringArray:
	var failures := PackedStringArray()
	var anchors := {"terrarium": Color8(0x4d, 0xc5, 0xb3), "omarchy": Color8(0xc9, 0x8e, 0x5d), "work": Color8(0x62, 0x5b, 0xa8)}
	for machine_name: String in anchors:
		if MachineColour.of(machine_name) != anchors[machine_name]:
			failures.append("%s is %s, not its anchor %s" % [machine_name, MachineColour.of(machine_name).to_html(false), anchors[machine_name].to_html(false)])
	if MachineColour.of(" Omarchy ") != anchors.omarchy:
		failures.append("Omarchy, cased and spaced, is not omarchy's colour")
	# FNV-1a's published 32-bit values for these strings: the hash a colour
	# is picked by must not drift between builds.
	var known := {"": 0x811c9dc5, "a": 0xe40c292c, "foobar": 0xbf9cf968}
	for text: String in known:
		if MachineColour.fnv1a_of(text) != known[text]:
			failures.append("FNV-1a of '%s' is %x, not %x" % [text, MachineColour.fnv1a_of(text), known[text]])
	for machine_name in ["pi", "build-01", "nas"]:
		var colour := MachineColour.of(machine_name)
		if not MachineColour.PALETTE.has(colour) or colour != MachineColour.of(machine_name.to_upper()):
			failures.append("%s is %s, off the palette or unstable" % [machine_name, colour.to_html(false)])
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}])
	for definition: Dictionary in MACHINES:
		for room in office.building.rooms.rooms_of(definition.id):
			if room.mark_colour() != MachineColour.of(definition.name):
				failures.append("%s's room is painted %s" % [definition.name, room.mark_colour().to_html(false)])
	office.free()
	return failures


func test_cells_ring_the_cto_office_nearest_first() -> PackedStringArray:
	var failures := PackedStringArray()
	var taken: Array[Vector2i] = [OfficeRooms3D.BREAK_ROOM_CELL]
	var cells := OfficeRooms3D.cell_order(OfficeRooms3D.CTO_OFFICE_CELL, taken, Vector2i(10, 8), 2)
	if cells.size() != 5 * 5 - 2:
		failures.append("two rings round the CTO's office hold %d free cells, not 23" % cells.size())
	for cell in [OfficeRooms3D.CTO_OFFICE_CELL, OfficeRooms3D.BREAK_ROOM_CELL]:
		if cells.has(cell):
			failures.append("the hub's cell %s is offered to a machine" % cell)
	if cells != OfficeRooms3D.cell_order(OfficeRooms3D.CTO_OFFICE_CELL, taken, Vector2i(10, 8), 2):
		failures.append("the cell order differs from one call to the next")
	for index in 3:
		if not OfficeRooms3D.SIDES.has(cells[index] - OfficeRooms3D.CTO_OFFICE_CELL):
			failures.append("cell %d, %s, is not beside the CTO's office though a side of it is free" % [index, cells[index]])
	return failures


func test_cto_office_has_a_door_in_each_wall() -> PackedStringArray:
	var office := _open_office()
	var failures := _cto_door_failures(office, "first frame")
	failures.append_array(_layout_failures(office, "first frame"))
	var rooms := office.building.rooms
	var landings := rooms.rooms.filter(func(room: OfficeRoom3D) -> bool: return room.model == OfficeRooms3D.LANDING)
	if landings.size() != 2:
		failures.append("the first frame has %d landings round the CTO's office, not 2" % landings.size())
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}])
	failures.append_array(_cto_door_failures(office, "three machines"))
	if rooms.rooms.any(func(room: OfficeRoom3D) -> bool: return room.model == OfficeRooms3D.LANDING):
		failures.append("a landing stays though the three machines' rooms take every side of the CTO's office")
	failures.append_array(_layout_failures(office, "three machines"))
	office.free()
	return failures


func test_overflow_rooms_join_the_plan_through_a_door() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}, _at_work(_on(OMARCHY, 1, 12))])
	var failures := _room_count_failures(office, {OMARCHY: 3}, "12 agents on omarchy")
	failures.append_array(_layout_failures(office, "12 agents on omarchy"))
	var rooms := office.building.rooms
	for room in rooms.rooms_of(OMARCHY).slice(1):
		var doors := 0
		for side in OfficeRooms3D.SIDES:
			if rooms.room_in(room.cell + side) != null:
				doors += 1
		if doors == 0:
			failures.append("omarchy's room %s has no door onto another room" % room.plaque_text())
		var entrance := rooms.entrance_of(room.id)
		var path := rooms.route(_cto_tile(office), entrance.inside)
		if path.is_empty():
			failures.append("no walk from the CTO's office reaches %s" % room.plaque_text())
	failures.append_array(await _settled_rule_failures(office, "12 agents on omarchy"))
	for placement: OfficeLive3D.Placement in office.building.live.placements.values():
		failures.append_array(_trail_failures(office, placement.character, "agent %d in" % placement.agent_id))
	office.free()
	return failures


func test_walks_to_the_break_room_and_the_cto_office_go_through_doors() -> PackedStringArray:
	var office := _open_office()
	var machines := _on(AgentRoster.LOCAL_MACHINE_ID, 1, 6)
	machines.merge(_on(OMARCHY, 7, 12))
	machines.merge(_on(WORK, 13, 18))
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}, _at_work(machines)])
	var failures := PackedStringArray()
	var rooms := office.building.rooms
	var to_break_room := rooms.walkways_of(rooms.break_room().id).spots_in(OfficeWalkways3D.Zone.BREAK_ROOM)[0]
	var to_cto_office := rooms.walkways_of(rooms.cto_office().id).spots_in(OfficeWalkways3D.Zone.CTO_OFFICE)[0]
	for seat in office.building.seating.agent_seats():
		if not seat.is_workstation():
			continue
		for goal in [to_break_room, to_cto_office]:
			var path := rooms.route(seat.approach, goal)
			if path.is_empty() or path.back() != goal:
				failures.append("no walk from %s to %s" % [seat.id, goal])
				continue
			failures.append_array(_path_failures(office, seat.approach, path, "%s to %s" % [seat.id, goal]))
	if not await _settle(office):
		failures.append("the office did not settle at work")
	_apply(office, [{"type": "agentToolPermission", "id": 13}, {"type": "agentStatus", "id": 7, "status": "waiting"}])
	if not await _settle(office):
		failures.append("the office did not settle after a request and a turn's end")
	for id in [13, 7]:
		var placement := office.building.placement_of(id)
		failures.append_array(_trail_failures(office, placement.character, "agent %d" % id))
	if office.building.seating.zone_of(office.building.placement_of(13).place) != OfficeWalkways3D.Zone.CTO_OFFICE:
		failures.append("agent 13, asking for a permission, is not in the CTO's office")
	office.free()
	return failures


func test_a_room_closing_between_others_leaves_a_landing() -> PackedStringArray:
	var office := _open_office()
	var rooms := office.building.rooms
	var wanted: Dictionary[String, int] = {AgentRoster.LOCAL_MACHINE_ID: 1, OMARCHY: OfficeRooms3D.MAX_MACHINE_ROOMS - 1}
	rooms.open_for(wanted)
	var failures := _layout_failures(office, "every machine room open")
	var between: OfficeRoom3D = null
	for room in rooms.rooms_of(OMARCHY):
		if not rooms._is_beside_cto_office(room.cell) and not rooms._is_connected(room):
			between = room
			break
	if between == null:
		failures.append("no room of %d stands between others" % OfficeRooms3D.MAX_MACHINE_ROOMS)
		office.free()
		return failures
	var cell := between.cell
	rooms.close_room(between)
	var landing := rooms.room_in(cell)
	if landing == null or landing.model != OfficeRooms3D.LANDING:
		failures.append("closing the room at %s left no landing in its place" % cell)
	failures.append_array(_layout_failures(office, "a room closed between others"))
	for room in rooms.rooms_of(OMARCHY):
		rooms.close_room(room)
	if rooms.rooms.any(func(room: OfficeRoom3D) -> bool: return room.model == OfficeRooms3D.LANDING and not OfficeRooms3D.SIDES.has(room.cell)):
		failures.append("a landing stays away from the CTO's office once no room needs it")
	failures.append_array(_layout_failures(office, "omarchy's rooms closed"))
	office.free()
	return failures


func test_rooms_never_overlap_and_never_move() -> PackedStringArray:
	var office := _open_office()
	var machines := _on(AgentRoster.LOCAL_MACHINE_ID, 1, 12)
	machines.merge(_on(OMARCHY, 13, 20))
	machines.merge(_on(WORK, 21, 21))
	_apply(office, [{"type": "floorsLoaded", "floors": MACHINES}, _at_work(machines)])
	var failures := _layout_failures(office, "three machines, 21 agents")
	var cells := {}
	for room in office.building.rooms.rooms:
		cells[room.id] = room.cell
	_apply(office, [_created(22, OMARCHY), _created(23, WORK)])
	for room in office.building.rooms.rooms:
		if cells.has(room.id) and cells[room.id] != room.cell:
			failures.append("room %d moved from %s to %s" % [room.id, cells[room.id], room.cell])
	failures.append_array(_layout_failures(office, "two more agents"))
	office.free()
	return failures


func test_camera_stays_readable_and_scrolls() -> PackedStringArray:
	var host := _frame_host(FRAME_SHAPES[0])
	var office := _open_office(host)
	var failures := PackedStringArray()
	if office.camera.zoom < OfficeCamera3D.ZOOM_MIN:
		failures.append("the hub alone is framed at zoom %.3f" % office.camera.zoom)
	var machines := {}
	for index in 8:
		machines.merge(_on("machine-%d" % index, index * 5 + 1, index * 5 + 5))
	_apply(office, [_at_work(machines)])
	if office.camera.zoom != OfficeCamera3D.ZOOM_MIN:
		failures.append("ten rooms are framed at zoom %.3f, not 1" % office.camera.zoom)
	var frame := office.get_viewport().get_visible_rect().size
	var hub := office.camera.frame_point(office.building.focus())
	if hub.distance_to(frame / 2) > 1.0:
		failures.append("the hub's middle lands at %s, not the frame's middle %s" % [hub, frame / 2])
	var office_rect := _frame_rect(office, office.building.corners())
	if frame.x >= office_rect.size.x and frame.y >= office_rect.size.y:
		failures.append("ten rooms at zoom 1 fit the %s frame: nothing to scroll" % frame)
	office.camera.set_view(office.camera.zoom, office.camera.clamped_origin(office.camera.origin_px + Vector2i(100000, 100000)))
	var scrolled := _frame_rect(office, office.building.corners())
	if absf(scrolled.position.x) > 1.0 or absf(scrolled.position.y) > 1.0:
		failures.append("scrolled to the top left, the office's corner lands at %s" % scrolled.position)
	office.camera.is_moved = true
	var origin := office.camera.origin_px
	_apply(office, [_created(100, "machine-0")])
	if office.camera.origin_px != origin:
		failures.append("a room opening moved the view the user scrolled from %s to %s" % [origin, office.camera.origin_px])
	host.free()
	return failures


func test_camera_fits_every_frame_shape() -> PackedStringArray:
	var failures := PackedStringArray()
	for shape in FRAME_SHAPES:
		var host := _frame_host(shape)
		var office := _open_office(host)
		var frame := Vector2(shape)
		for point in office.building.corners():
			var drawn := office.camera.unproject_position(point)
			var expected := office.camera.frame_point(point)
			if drawn.distance_to(expected) > PROJECTION_TOLERANCE_PX:
				failures.append("%s frame: %s is drawn at %s, not on the grid at %s" % [shape, point, drawn, expected])
				break
		var office_rect := _frame_rect(office, office.building.corners())
		for axis: int in [Vector2.AXIS_X, Vector2.AXIS_Y]:
			if office_rect.size[axis] <= frame[axis]:
				if absf(office_rect.get_center()[axis] - frame[axis] / 2) > 1.0:
					failures.append("%s frame: the office fits on axis %d but is not centred in it" % [shape, axis])
			elif office_rect.position[axis] > 0.5 or office_rect.end[axis] < frame[axis] - 0.5:
				failures.append("%s frame: the office spans %s, leaving the frame bare on axis %d" % [shape, office_rect, axis])
		host.free()
	return failures


func test_machine_room_has_its_desks_and_a_kitchen_corner() -> PackedStringArray:
	var office := _open_office()
	var failures := PackedStringArray()
	var rooms := office.building.rooms.rooms_of(AgentRoster.LOCAL_MACHINE_ID)
	if rooms.size() != 1:
		failures.append("the server's own machine has %d rooms before any message" % rooms.size())
		office.free()
		return failures
	var room := rooms[0]
	if office.building.seating.desks_in(room.id) != OfficeRooms3D.DESKS_PER_ROOM:
		failures.append("a machine room has %d desks, not %d" % [office.building.seating.desks_in(room.id), OfficeRooms3D.DESKS_PER_ROOM])
	for item in KITCHEN_ITEMS:
		if room.first_model_of(item) == null:
			failures.append("a machine room has no %s in its kitchen corner" % item)
	var cto_office := office.building.rooms.cto_office()
	if office.building.seating.desks_in(cto_office.id) != 0:
		failures.append("the CTO's office holds %d desks an agent at work may take" % office.building.seating.desks_in(cto_office.id))
	for hub_room in [cto_office, office.building.rooms.break_room(), office.building.rooms.rooms.filter(func(other: OfficeRoom3D) -> bool: return other.model == OfficeRooms3D.LANDING)[0]]:
		if office.building.rooms.walkways_of(hub_room.id).region.size != office.building.rooms.walkways_of(room.id).region.size:
			failures.append("the %s module is not the machine room's size" % hub_room.model)
	office.free()
	return failures


## A viewport of `size` frame px to open an office in, whatever the window's
## shape gives the tree's own.
func _frame_host(size: Vector2i) -> SubViewport:
	var host := SubViewport.new()
	host.size = size
	add_child(host)
	return host


func _open_office(parent: Node = self) -> Office:
	var office := Office.new()
	office.camera = OfficeCamera3D.new()
	office.add_child(office.camera)
	var random := RandomNumberGenerator.new()
	random.seed = SEED
	office.building = OfficeBuilding3D.open(_library, GltfModel.instantiate(CHARACTER_MODEL), random)
	office.add_child(office.building)
	parent.add_child(office)
	office.building.live.seat_cto()
	office.camera.fit(office.building.corners(), office.building.focus())
	office.building.changed.connect(func() -> void: office.camera.fit(office.building.corners(), office.building.focus()))
	return office


## Applies `messages`, each a message or a list of them, and the office's
## sync on them, as the next frame would.
func _apply(office: Office, messages: Array) -> void:
	for entry: Variant in messages:
		for message: Dictionary in (entry if entry is Array else [entry]):
			office.building.apply(message)
	office.building._process(0.0)


## Agent ids `first` to `last`, as snapshot keys, on `machine_id`.
static func _on(machine_id: String, first: int, last: int) -> Dictionary:
	var machines := {}
	for id in range(first, last + 1):
		machines[str(id)] = machine_id
	return machines


## The snapshot of the agents `machines` names, every one at work.
static func _at_work(machines: Dictionary) -> Array:
	var ids := []
	for key: String in machines:
		ids.append(int(key))
	var messages: Array = [{"type": "existingAgents", "agents": ids, "agentMeta": {}, "folderNames": {}, "machineIds": machines}]
	for id: int in ids:
		messages.append({"type": "agentToolStart", "id": id, "toolId": "edit-%d" % id, "status": "Editing", "toolName": WORKING_TOOL})
	return messages


static func _created(id: int, machine_id: String) -> Dictionary:
	return {"type": "agentCreated", "id": id, "machineId": machine_id}


static func _are_neighbours(a: Vector2i, b: Vector2i) -> bool:
	return a != b and absi(a.x - b.x) <= 1 and absi(a.y - b.y) <= 1


static func _room_count_failures(office: Office, expected: Dictionary, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	for machine_id: String in expected:
		var count := office.building.rooms.rooms_of(machine_id).size()
		if count != expected[machine_id]:
			failures.append("%s: %s has %d rooms, not %d" % [label, machine_id, count, expected[machine_id]])
	return failures


static func _plaque_failures(office: Office, machine_id: String, expected: Array, label: String) -> PackedStringArray:
	var shown := office.building.rooms.rooms_of(machine_id).map(func(room: OfficeRoom3D) -> String: return room.plaque_text())
	if shown != expected:
		return PackedStringArray(["%s: %s's plaques read %s, not %s" % [label, machine_id, shown, expected]])
	return PackedStringArray()


## Every agent at work seated at a desk of a room of its own machine.
static func _seated_at_own_desks_failures(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var building := office.building
	if building.live.placements.size() != building.roster.agents.size():
		failures.append("%s: %d characters for %d agents" % [label, building.live.placements.size(), building.roster.agents.size()])
	for placement: OfficeLive3D.Placement in building.live.placements.values():
		var agent: AgentRoster.Agent = building.roster.agents[placement.agent_id]
		if AgentSeating3D.need_of(agent) != AgentSeating3D.Need.WORK:
			continue
		var seat := placement.place.seat
		if seat == null or not seat.is_workstation() or building.seating.machine_of(placement.place) != agent.machine_id:
			failures.append("%s: agent %d of %s is not at a desk of its machine's rooms" % [label, agent.id, agent.machine_id])
	return failures


## No two rooms share a cell or a tile, every room stands at its cell's
## origin, the hub's two at their cells, the rooms tile the grid with no gap
## and every one is reached from the CTO's office, every doorway stands open
## exactly where a room stands beside it, and no doorway opens onto the void.
static func _layout_failures(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var rooms := office.building.rooms
	if rooms.cto_office().cell != OfficeRooms3D.CTO_OFFICE_CELL or rooms.break_room().cell != OfficeRooms3D.BREAK_ROOM_CELL:
		failures.append("%s: the hub stands at %s and %s" % [label, rooms.cto_office().cell, rooms.break_room().cell])
	var cells := {}
	for room in rooms.rooms:
		if cells.has(room.cell):
			failures.append("%s: rooms %d and %d share the cell %s" % [label, cells[room.cell], room.id, room.cell])
		cells[room.cell] = room.id
		var region := rooms.walkways_of(room.id).region
		if region.position != room.cell * region.size:
			failures.append("%s: room %d stands at %s, not at its cell %s's origin" % [label, room.id, region.position, room.cell])
		for other in rooms.rooms:
			if other.id > room.id and region.intersects(rooms.walkways_of(other.id).region):
				failures.append("%s: rooms %d and %d overlap" % [label, room.id, other.id])
		for side: String in room.doorways:
			var beside := rooms.room_in(room.cell + (OfficeRooms3D.WEST if side == OfficeRoom3D.WEST else OfficeRooms3D.NORTH))
			if room.doorways[side].is_open != (beside != null):
				failures.append("%s: room %d's %s doorway stands %s with %s beside it" % [label, room.id, side, "open" if room.doorways[side].is_open else "closed", "a room" if beside != null else "nothing"])
			elif beside != null and not rooms.walkways_of(beside.id).is_walkable(room.doorways[side].behind):
				failures.append("%s: room %d's %s doorway opens onto %s, not free floor of room %d" % [label, room.id, side, room.doorways[side].behind, beside.id])
		var entrance := rooms.entrance_of(room.id)
		if not rooms.is_walkable(entrance.wall) or not rooms.is_walkable(entrance.inside):
			failures.append("%s: room %d's entrance %s is not an open doorway" % [label, room.id, entrance.wall])
		elif room != rooms.cto_office() and rooms.route(_cto_tile(office), entrance.inside).is_empty():
			failures.append("%s: no walk from the CTO's office reaches room %d" % [label, room.id])
	for side in OfficeRooms3D.SIDES:
		if rooms.room_in(OfficeRooms3D.CTO_OFFICE_CELL + side) == null:
			failures.append("%s: nothing stands on the CTO's office's side %s" % [label, side])
	return failures


## The CTO's office has a room or a landing on each side and an open doorway in each of its four walls.
static func _cto_door_failures(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var rooms := office.building.rooms
	var cto_office := rooms.cto_office()
	var doors := {
		"west": cto_office.doorways[OfficeRoom3D.WEST],
		"north": cto_office.doorways[OfficeRoom3D.NORTH],
	}
	var east := rooms.room_in(OfficeRooms3D.CTO_OFFICE_CELL + OfficeRooms3D.EAST)
	var south := rooms.room_in(OfficeRooms3D.CTO_OFFICE_CELL + OfficeRooms3D.SOUTH)
	if east != null:
		doors["east"] = east.doorways[OfficeRoom3D.WEST]
	if south != null:
		doors["south"] = south.doorways[OfficeRoom3D.NORTH]
	var region := rooms.walkways_of(cto_office.id).region
	for wall in ["north", "east", "south", "west"]:
		var doorway: OfficeRoom3D.Doorway = doors.get(wall)
		if doorway == null or not doorway.is_open:
			failures.append("%s: the CTO's office has no open door in its %s wall" % [label, wall])
			continue
		var inside := doorway.front if region.has_point(doorway.front) else doorway.behind
		if not region.has_point(inside) or not rooms.is_walkable(inside) or not rooms.is_walkable(doorway.wall):
			failures.append("%s: the CTO's office's %s door does not open onto its floor" % [label, wall])
	return failures


## Every step of the character's last walk to a walkable neighbour of the
## office, a diagonal one past two walkable tiles, and from room to room only
## through an open doorway.
static func _trail_failures(office: Office, character: Character3D, label: String) -> PackedStringArray:
	var trail := character.trail
	if trail.size() < 2:
		return PackedStringArray()
	return _path_failures(office, trail[0], trail.slice(1), label)


static func _path_failures(office: Office, from: Vector2i, path: Array[Vector2i], label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var rooms := office.building.rooms
	var previous := from
	for tile in path:
		var step := tile - previous
		if not rooms.is_walkable(tile):
			failures.append("%s: stepped onto %s, which is not walkable" % [label, tile])
		if step == Vector2i.ZERO or absi(step.x) > 1 or absi(step.y) > 1:
			failures.append("%s: stepped from %s to %s" % [label, previous, tile])
		elif step.x != 0 and step.y != 0 and not (rooms.is_walkable(previous + Vector2i(step.x, 0)) and rooms.is_walkable(previous + Vector2i(0, step.y))):
			failures.append("%s: cut the corner from %s to %s" % [label, previous, tile])
		var crossing := rooms.room_at(tile) != rooms.room_at(previous)
		if crossing and not (_is_open_doorway(rooms, tile) or _is_open_doorway(rooms, previous)):
			failures.append("%s: went from room %d to room %d at %s, not through a doorway" % [label, rooms.room_at(previous), rooms.room_at(tile), tile])
		previous = tile
	return failures


static func _is_open_doorway(rooms: OfficeRooms3D, tile: Vector2i) -> bool:
	return rooms.rooms_touching(tile).size() > 1


## A walkable tile of the CTO's office: where every walk from it starts.
static func _cto_tile(office: Office) -> Vector2i:
	var rooms := office.building.rooms
	return rooms.walkways_of(rooms.cto_office().id).spots_in(OfficeWalkways3D.Zone.CTO_OFFICE)[0]


## Waits for every character to reach its place and holds the office to the placement rules.
func _settled_rule_failures(office: Office, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	if not await _settle(office):
		failures.append("%s: the office did not settle" % label)
	var held := {}
	for placement: OfficeLive3D.Placement in office.building.live.placements.values():
		var agent: AgentRoster.Agent = office.building.roster.agents[placement.agent_id]
		var place := placement.place
		var where: String = place.seat.id if place.seat != null else str(place.spot)
		if held.has(where):
			failures.append("%s: agents %d and %d hold %s" % [label, held[where], agent.id, where])
		held[where] = agent.id
		var machine := office.building.seating.machine_of(place)
		if not machine.is_empty() and machine != agent.machine_id:
			failures.append("%s: agent %d of %s stands in a room of %s" % [label, agent.id, agent.machine_id, machine])
		if not office.building.seating.fits(place, agent):
			failures.append("%s: agent %d is not where it belongs" % [label, agent.id])
		if place.seat != null and placement.character.posture != Character3D.Posture.SEATED:
			failures.append("%s: agent %d is not seated on %s" % [label, agent.id, place.seat.id])
	return failures


func _settle(office: Office) -> bool:
	for frame in MAX_SETTLE_FRAMES:
		var live := office.building.live
		if live.leaving.is_empty() and not live.placements.values().any(func(placement: OfficeLive3D.Placement) -> bool: return placement.is_moving):
			return true
		await get_tree().process_frame
	return false


func _frame_rect(office: Office, points: PackedVector3Array) -> Rect2:
	var rect := Rect2(office.camera.frame_point(points[0]), Vector2.ZERO)
	for point in points:
		rect = rect.expand(office.camera.frame_point(point))
	return rect
