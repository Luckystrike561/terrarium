class_name OfficeLive3D
extends Node3D

## The office's live state: its CTO, and every agent the runtime reports,
## drawn as a character of the open rooms.
##
## The CTO is no agent: it sits at its desk in the CTO's office from the
## first frame on, typing, its PC on, whoever the roster holds. It never
## walks, never takes a seat an agent may have and is never in the roster.
##
## AgentSeating3D says where each agent belongs by what it needs: at a
## workstation of its own machine's rooms while it works, in the CTO's
## office while it holds a permission request, in the shared break room
## while it is done or waits for input. Whenever what it needs changes, its
## character goes there at once: it stands up if seated and walks, and
## between two rooms it walks out at one room's door, fades, and comes in at
## the other's. Before placing anyone, the office opens a room for every
## machine the server lists or an agent names, and another of a machine
## once its agents outnumber the desks of its rooms, and it closes a
## machine's last room once its agents fit the rooms before it and no one is
## in it. An agent that joins comes in at the door of the room its place is
## in, walks there and sits down or stands. One that leaves walks back out
## at the door of the room it is in and fades out. The agents of the first
## snapshot were in the office before it was drawn, so they appear where
## they belong.
##
## | What the agent does               | At a workstation | On a lounge seat | Standing   |
## | --------------------------------- | ---------------- | ---------------- | ---------- |
## | runs a tool, or writes            | type             | sit              | idle       |
## | runs a tool its module reads with | read             | sit              | idle       |
## | asks for a permission             | sit_raise_hand   | sit_raise_hand   | raise_hand |
## | is done, or waits for input       | sit              | sit              | idle       |
##
## and `walk` while it moves. A workstation's PC is on while its agent sits
## at it at work, as the current client turns on what an agent at work faces.

const TYPE := "type"
const READ := "read"
const SIT := "sit"
const SIT_RAISE_HAND := "sit_raise_hand"
const RAISE_HAND := "raise_hand"
const PC_ON := "on"
## How far into its looping clips each character starts them, by spawn order:
## a golden-ratio stride through the longest cycle, so the office does not move in step.
const PHASE_STEP := 0.618034
const PHASE_CYCLE_SEC := 2.4
## From this zoom on characters are drawn with the near body. Below it the
## figure stands about 34 px tall, where the near body's chamfers and round
## joints are under a pixel.
const NEAR_ZOOM := 2

var roster: AgentRoster
## Whether the first snapshot was drawn: the agents of later ones come in at the door.
var has_drawn_snapshot := false
## Agent id → its placement, for every agent drawn.
var placements: Dictionary[int, Placement] = {}
## Characters of agents gone, on their way out.
var leaving: Array[Character3D] = []
## The CTO at its desk, once seated.
var cto: Character3D
## From this zoom on characters are drawn with the near body.
var near_zoom := NEAR_ZOOM
## Which body every character is drawn with.
var detail := Character3D.Detail.NEAR:
	set(value):
		detail = value
		for placement in placements.values():
			placement.character.detail = value
		for character in leaving:
			character.detail = value
		if cto != null:
			cto.detail = value

var _rooms: OfficeRooms3D
var _seating: AgentSeating3D
var _template: Node3D
var _outfits: Array[Dictionary] = []
var _is_dirty := false
var _spawned := 0
## PC uid → the state it shows now.
var _screens: Dictionary[String, String] = {}
var _has_logged_full_office := false


## Where an agent's character belongs and the character.
class Placement:
	var agent_id: int
	## Where it sits or stands, or is on its way to.
	var place: AgentSeating3D.Place
	var character: Character3D
	## Bumped whenever it sets off somewhere: a step of an older journey is not taken.
	var journey := 0
	## Whether it is on its way to its place, sitting down or standing up.
	var is_moving := false
	## The seat its character sits on, or is sitting down on, null while it stands.
	var sat_on: OfficeRoom3D.Seat
	## The workstation it last worked at, which it goes back to when that is free.
	var last_desk_id := ""
	## Whether it is walking out of one room to come in at another: it goes
	## on to wherever its place is once it has faded out.
	var is_changing_rooms := false


func _init(rooms: OfficeRooms3D, seating: AgentSeating3D, template: Node3D, office_roster: AgentRoster) -> void:
	name = "Live"
	_rooms = rooms
	_seating = seating
	_template = template
	_outfits = Character3D.outfits_of(template)
	roster = office_roster


## Draws every character with the body the camera's zoom needs.
func show_zoom(zoom: float, _origin_px: Vector2i) -> void:
	detail = Character3D.Detail.NEAR if zoom >= near_zoom else Character3D.Detail.FAR


## The template every character is copied from stays out of the tree, so it is freed here.
func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE and _template != null:
		_template.free()


## Syncs with the roster on the next frame.
func mark_dirty() -> void:
	_is_dirty = true


func _process(_delta: float) -> void:
	sync_if_dirty()


## Syncs now if anything changed since the last sync.
func sync_if_dirty() -> void:
	if _is_dirty:
		sync()


## Brings in the agents that have no character, sends out the characters
## whose agent left, and puts each where what it does says.
func sync() -> void:
	_is_dirty = false
	var agents := roster.agents
	for id: int in placements.keys():
		if not agents.has(id):
			_send_out(placements[id])
	var wanted := wanted_rooms()
	_rooms.open_for(wanted)
	var taken := _taken()
	for agent in agents.values():
		if not placements.has(agent.id):
			_bring_in(agent, taken)
	if roster.snapshots > 0:
		has_drawn_snapshot = true
	for placement in _by_need():
		_replace(placement, taken)
	_close_unused_rooms(wanted)
	for placement in placements.values():
		_show_activity(placement)
	_show_screens()


## How many rooms each machine needs: one for the machine the server runs
## on, every machine it lists and every one an agent names, and enough for
## a desk for each of its agents, at work or not, so an agent always has a
## desk to go to when its turn starts and rooms do not open and close with
## every turn.
func wanted_rooms() -> Dictionary[String, int]:
	var agents_of: Dictionary[String, int] = {AgentRoster.LOCAL_MACHINE_ID: 0}
	for machine_id in _rooms.machines:
		agents_of[machine_id] = 0
	for agent in roster.agents.values():
		agents_of[agent.machine_id] = agents_of.get(agent.machine_id, 0) + 1
	var wanted: Dictionary[String, int] = {}
	for machine_id in agents_of:
		wanted[machine_id] = maxi(1, ceili(float(agents_of[machine_id]) / OfficeRooms3D.DESKS_PER_ROOM))
	return wanted


## Seats the CTO at its desk, typing, its PC on. The office seats it once
## its first frame is drawn, so compiling the figure's materials never holds
## that frame up, and before any agent comes in.
func seat_cto() -> void:
	if cto != null:
		return
	var office := _rooms.cto_office()
	var seat := office.seat_of(_rooms.walkways_of(office.id).cto_seat_id)
	if seat == null:
		return
	cto = Character3D.new(_template.duplicate() as Node3D, seat.tile)
	var outfit := Character3D.cto_outfit_of(_template)
	if not outfit.is_empty():
		cto.dress(outfit)
	cto.name = "CTO"
	cto.detail = detail
	add_child(cto)
	cto.seat_at(seat.transform, TYPE)
	if not seat.keyboard.is_empty():
		_rooms.show_state(seat.keyboard, PC_ON)


## Closes each machine's last room while the machine wants fewer than it has and no one is in it.
func _close_unused_rooms(wanted: Dictionary[String, int]) -> void:
	for machine_id in _rooms.open_machines():
		var own := _rooms.rooms_of(machine_id)
		while own.size() > wanted.get(machine_id, 0) and not _is_in_use(own.back().id):
			_rooms.close_room(own.pop_back())


func _is_in_use(room_id: int) -> bool:
	for placement in placements.values():
		if placement.place.room == room_id or _rooms.room_at(placement.character.tile) == room_id:
			return true
	return leaving.any(func(character: Character3D) -> bool: return _rooms.room_at(character.tile) == room_id)


func _bring_in(agent: AgentRoster.Agent, taken: AgentSeating3D.Taken) -> void:
	var placement := Placement.new()
	placement.agent_id = agent.id
	var place := _seating.pick(agent, _preferred(agent, placement), _areas_of(agent), taken)
	if place == null:
		place = _seating.pick_lobby_spot(agent, taken)
	if place == null:
		if not _has_logged_full_office:
			print("[Godot] every place an agent may be given is taken: agent %d is not drawn" % agent.id)
			_has_logged_full_office = true
		return
	taken.hold(place)
	placement.place = place
	placement.character = _spawn(agent, _rooms.walkways_of(place.room).entry)
	placements[agent.id] = placement
	if has_drawn_snapshot:
		_come_in(placement)
	else:
		_appear(placement)


func _spawn(agent: AgentRoster.Agent, start: Vector2i) -> Character3D:
	var phase_sec := fmod(_spawned * PHASE_STEP, 1.0) * PHASE_CYCLE_SEC
	var character := Character3D.new(_template.duplicate() as Node3D, start, phase_sec)
	if not _outfits.is_empty():
		character.dress(_outfits[(agent.palette if agent.palette >= 0 else _spawned) % _outfits.size()])
	_spawned += 1
	character.detail = detail
	add_child(character)
	return character


## Puts an agent of the first snapshot where it belongs at once.
func _appear(placement: Placement) -> void:
	var agent: AgentRoster.Agent = roster.agents[placement.agent_id]
	var seat := placement.place.seat
	if seat != null:
		placement.character.seat_at(seat.transform, _seated_clip(agent, seat))
		placement.character.tile = seat.approach
		placement.sat_on = seat
		return
	placement.character.position = Character3D.tile_centre(placement.place.spot)
	placement.character.tile = placement.place.spot
	placement.character.face(_into_room(placement.place.room))


## Brings the character in at the door of the room its place is in, faded
## in, and walks it to its place.
func _come_in(placement: Placement) -> void:
	var walkways := _rooms.walkways_of(placement.place.room)
	var character := placement.character
	character.position = walkways.threshold.origin
	character.tile = walkways.wall
	character.face(_into_room(placement.place.room))
	character.fade_in()
	var route: Array[Vector2i] = [walkways.entry]
	route.append_array(walkways.route(walkways.entry, placement.place.destination()))
	placement.journey += 1
	placement.is_moving = true
	_walk(placement, route)


## Moves the agent somewhere it fits when where it is does not, or onto a
## seat that freed when it stands where it fits, keeping `taken` up to date.
func _replace(placement: Placement, taken: AgentSeating3D.Taken) -> void:
	var agent: AgentRoster.Agent = roster.agents[placement.agent_id]
	var current := placement.place
	var preferred := _preferred(agent, placement)
	var areas := _areas_of(agent)
	if _seating.fits(current, agent):
		if AgentSeating3D.need_of(agent) == AgentSeating3D.Need.WORK:
			placement.last_desk_id = current.seat.id
		if current.seat == null:
			var seat := _seating.pick_seat(agent, preferred, areas, taken)
			if seat != null:
				_move(placement, seat, taken)
		return
	taken.release(current)
	var next := _seating.pick(agent, preferred, areas, taken)
	if next == null and not (_seating.is_lobby_spot(current) and _seating.machine_of(current) == agent.machine_id):
		next = _seating.pick_lobby_spot(agent, taken)
	if next == null:
		taken.hold(current)
		return
	_move(placement, next, taken)


## Sends the agent's character to `next`, which `taken` then holds.
func _move(placement: Placement, next: AgentSeating3D.Place, taken: AgentSeating3D.Taken) -> void:
	taken.release(placement.place)
	taken.hold(next)
	placement.place = next
	placement.journey += 1
	placement.is_moving = true
	if not placement.is_changing_rooms:
		_head_on(placement, placement.journey)


## Takes the character a step closer to its place: it waits for a sit or a
## stand under way to end, stands up if seated, and walks there, or to the
## door of the room it is in when its place is in another.
func _head_on(placement: Placement, journey: int) -> void:
	if placement.journey != journey or placements.get(placement.agent_id) != placement:
		return
	var character := placement.character
	var again := func() -> void: _head_on(placement, journey)
	match character.posture:
		Character3D.Posture.SITTING_DOWN:
			character.seated.connect(again, CONNECT_ONE_SHOT)
			return
		Character3D.Posture.STANDING_UP:
			character.stood.connect(again, CONNECT_ONE_SHOT)
			return
		Character3D.Posture.SEATED:
			if placement.place.seat == placement.sat_on:
				_settle(placement)
				return
			character.stood.connect(again, CONNECT_ONE_SHOT)
			character.stand_up(placement.sat_on.approach)
			placement.sat_on = null
			return
	var from := character.step_under_way()
	var room := _rooms.room_at(from)
	var route: Array[Vector2i] = []
	if character.is_walking():
		route.append(from)
	var walkways := _rooms.walkways_of(room)
	if room == placement.place.room:
		route.append_array(walkways.route(from, placement.place.destination()))
		_walk(placement, route)
		return
	placement.is_changing_rooms = true
	route.append_array(walkways.route(from, walkways.entry))
	character.arrived.connect(func() -> void: _leave_room(placement), CONNECT_ONE_SHOT)
	character.walk(route)


## Walks `placement`'s character along `route` and settles it at its place.
func _walk(placement: Placement, route: Array[Vector2i]) -> void:
	var journey := placement.journey
	placement.character.arrived.connect(func() -> void: _arrive(placement, journey), CONNECT_ONE_SHOT)
	placement.character.walk(route)


func _arrive(placement: Placement, journey: int) -> void:
	if placement.journey != journey or placements.get(placement.agent_id) != placement:
		return
	var seat := placement.place.seat
	if seat == null:
		placement.character.face(_into_room(placement.place.room))
		_settle(placement)
		return
	# A message this frame can take the agent out of the roster before the
	# next sync sends its character out: it does not sit down then.
	var agent: AgentRoster.Agent = roster.agents.get(placement.agent_id)
	if agent == null:
		return
	placement.sat_on = seat
	placement.character.seated.connect(func() -> void: _sit(placement, journey), CONNECT_ONE_SHOT)
	placement.character.sit_down(seat.transform, _seated_clip(agent, seat))


func _sit(placement: Placement, journey: int) -> void:
	if placement.journey == journey:
		_settle(placement)


func _settle(placement: Placement) -> void:
	placement.is_moving = false
	_is_dirty = true


## Fades the character out at the door it walked to, then brings it in at
## the door of the room its place is in now, unless its agent left meanwhile.
func _leave_room(placement: Placement) -> void:
	var character := placement.character
	character.face(_into_room(_rooms.room_at(character.tile)) + PI)
	character.faded.connect(func() -> void: _enter_room(placement), CONNECT_ONE_SHOT)
	character.fade_out()


func _enter_room(placement: Placement) -> void:
	placement.is_changing_rooms = false
	if placements.get(placement.agent_id) != placement:
		leaving.erase(placement.character)
		placement.character.queue_free()
		_is_dirty = true
		return
	_come_in(placement)


## Every placement, those of agents at work first, then those with a
## permission request, so each reaches its place before an agent that needs
## it less takes a lobby spot.
func _by_need() -> Array[Placement]:
	var ordered: Array[Placement] = []
	for need in [AgentSeating3D.Need.WORK, AgentSeating3D.Need.PERMISSION, AgentSeating3D.Need.REST]:
		for placement in placements.values():
			if AgentSeating3D.need_of(roster.agents[placement.agent_id]) == need:
				ordered.append(placement)
	return ordered


## Takes `placement` out of the office: its character stands up if seated,
## walks to the door of the room it is in and fades out there.
func _send_out(placement: Placement) -> void:
	placements.erase(placement.agent_id)
	placement.journey += 1
	var character := placement.character
	leaving.append(character)
	_is_dirty = true
	if placement.is_changing_rooms:
		return
	_leave(character, placement.sat_on.approach if placement.sat_on != null else character.tile)


func _leave(character: Character3D, approach: Vector2i) -> void:
	var again := func() -> void: _leave(character, approach)
	match character.posture:
		Character3D.Posture.SITTING_DOWN:
			character.seated.connect(again, CONNECT_ONE_SHOT)
		Character3D.Posture.STANDING_UP:
			character.stood.connect(again, CONNECT_ONE_SHOT)
		Character3D.Posture.SEATED:
			character.stood.connect(again, CONNECT_ONE_SHOT)
			character.stand_up(approach)
		Character3D.Posture.WALKING:
			var step := character.step_under_way()
			var walkways := _rooms.walkways_of(_rooms.room_at(step))
			var route: Array[Vector2i] = [step]
			route.append_array(walkways.route(step, walkways.entry))
			_walk_out(character, route)
		_:
			var walkways := _rooms.walkways_of(_rooms.room_at(character.tile))
			_walk_out(character, walkways.route(character.tile, walkways.entry))


## Walks `character` along `route`, which ends in front of a door, and fades it out there.
func _walk_out(character: Character3D, route: Array[Vector2i]) -> void:
	character.arrived.connect(func() -> void: _fade_away(character), CONNECT_ONE_SHOT)
	character.walk(route)


func _fade_away(character: Character3D) -> void:
	character.face(_into_room(_rooms.room_at(character.tile)) + PI)
	var gone := func() -> void:
		leaving.erase(character)
		character.queue_free()
		_is_dirty = true
	character.faded.connect(gone, CONNECT_ONE_SHOT)
	character.fade_out()


func _show_activity(placement: Placement) -> void:
	if placement.is_moving:
		return
	var agent: AgentRoster.Agent = roster.agents[placement.agent_id]
	var seat := placement.place.seat
	if seat != null:
		placement.character.play(_seated_clip(agent, seat))
	else:
		placement.character.play(RAISE_HAND if agent.wait == AgentRoster.Wait.PERMISSION_REQUEST else Character3D.IDLE)


## Turns on the PC of every workstation whose agent sits at it at work, and
## every other one back to the state the layout places it in.
func _show_screens() -> void:
	var on: Dictionary[String, bool] = {}
	for placement: Placement in placements.values():
		var seat := placement.place.seat
		if seat != null and not seat.keyboard.is_empty() and not placement.is_moving and _is_at_work(roster.agents[placement.agent_id]):
			on[seat.keyboard] = true
	var shown: Dictionary[String, String] = {}
	for seat in _seating.agent_seats():
		if seat.keyboard.is_empty():
			continue
		var state := PC_ON if on.has(seat.keyboard) else _rooms.placed_state(seat.keyboard)
		shown[seat.keyboard] = state
		if _screens.get(seat.keyboard, "") != state:
			_rooms.show_state(seat.keyboard, state)
	_screens = shown


## The seated clip `agent` plays on `seat`: no clip types or reads but at a workstation.
func _seated_clip(agent: AgentRoster.Agent, seat: OfficeRoom3D.Seat) -> String:
	if agent.wait == AgentRoster.Wait.PERMISSION_REQUEST:
		return SIT_RAISE_HAND
	if not seat.is_workstation() or not _is_at_work(agent):
		return SIT
	return READ if roster.reading_tools.has(agent.tool_name) else TYPE


## The yaw that faces into room `room_id` from its door.
func _into_room(room_id: int) -> float:
	return _rooms.walkways_of(room_id).threshold.basis.get_euler().y


static func _is_at_work(agent: AgentRoster.Agent) -> bool:
	return agent.is_active and agent.wait == AgentRoster.Wait.NONE


## The seats an agent goes back to first: its saved seat, then the workstation it last worked at.
static func _preferred(agent: AgentRoster.Agent, placement: Placement) -> PackedStringArray:
	return PackedStringArray([agent.seat_id, placement.last_desk_id])


func _areas_of(agent: AgentRoster.Agent) -> PackedStringArray:
	return roster.area_mappings.get(agent.folder_name, PackedStringArray())


func _taken() -> AgentSeating3D.Taken:
	var taken := AgentSeating3D.Taken.new()
	for placement in placements.values():
		taken.hold(placement.place)
	return taken
