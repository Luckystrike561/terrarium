class_name OfficeLive3D
extends Node

## The 3D office's live state: every agent the runtime reports, of every
## floor, drawn as a character of the room. The room is the whole office,
## not one floor of the building the current client stacks: the server often
## runs where no agent does (a container reaching every agent over SSH), so
## its own floor alone would leave the room empty. An agent that joins is given
## a seat by AgentSeating3D, or a standing spot by the door once every seat
## is taken. Its character comes in at the door, walks to the tile its seat
## is approached from, sits down and plays what its agent does; one that
## leaves stands up, walks back to the door and fades out. The agents of the
## first snapshot were in the office before it was drawn, so they appear on
## their seats. An agent at work on a lounge seat or a standing spot moves
## to a workstation as soon as one is free, else takes the workstation of an
## agent that is done or waits for input, which moves to the seat or spot it
## leaves: desks belong to whoever is working them, as the current client
## hands them out. One standing takes any seat that frees: no agent types
## anywhere but at a keyboard.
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

## The first snapshot was drawn: how many agents it held, and how many
## characters the office drew for them, fewer only when every seat and
## standing spot is taken.
signal first_snapshot_drawn(agents: int, characters: int)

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

var roster := AgentRoster.new()
## Agent id → its placement, for every agent drawn.
var placements: Dictionary[int, Placement] = {}
## Characters of agents gone, on their way out.
var leaving: Array[Character3D] = []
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

var _room: OfficeRoom3D
var _walkways: OfficeWalkways3D
var _seating: AgentSeating3D
var _template: Node3D
var _outfits: Array[Dictionary] = []
var _is_dirty := false
## Whether the first snapshot was drawn: the agents of later ones come in at the door.
var _has_drawn_snapshot := false
var _spawned := 0
## PC uid → the state it shows now.
var _screens: Dictionary[String, String] = {}
var _has_logged_full_office := false


## Where an agent's character sits or stands, and the character.
class Placement:
	var agent_id: int
	## The seat it sits on or walks to, or null when it stands on `spot`.
	var seat: OfficeRoom3D.Seat
	var spot: Vector2i
	var character: Character3D
	## Bumped whenever it sets off somewhere: a step of an older journey is not taken.
	var journey := 0
	## Whether it is on its way to its seat or spot, sitting down or standing up.
	var is_moving := false


func _init(room: OfficeRoom3D, walkways: OfficeWalkways3D, seating: AgentSeating3D, template: Node3D) -> void:
	name = "Live"
	_room = room
	_walkways = walkways
	_seating = seating
	_template = template
	_outfits = Character3D.outfits_of(template)


## Draws every character with the body the camera's zoom needs.
func show_zoom(zoom: int, _origin_px: Vector2i) -> void:
	detail = Character3D.Detail.NEAR if zoom >= near_zoom else Character3D.Detail.FAR


## The template every character is copied from stays out of the tree, so it is freed here.
func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE and _template != null:
		_template.free()


## Applies one protocol message, from the feed or from a capture's own roster.
## The first snapshot is drawn at once: its agents were in the office before
## the page opened, and an agent created in the same frame after it comes in
## at the door.
func apply(message: Dictionary) -> void:
	var snapshots := roster.snapshots
	if roster.apply(message):
		_is_dirty = true
	if not _has_drawn_snapshot and roster.snapshots > snapshots:
		_sync()


func _process(delta: float) -> void:
	if roster.advance(delta):
		_is_dirty = true
	if not _is_dirty:
		return
	_is_dirty = false
	_sync()


func _sync() -> void:
	for id: int in placements.keys():
		if not roster.agents.has(id):
			_send_out(placements[id])
	for agent in roster.agents.values():
		if not placements.has(agent.id):
			_bring_in(agent)
	var is_first_snapshot := roster.snapshots > 0 and not _has_drawn_snapshot
	if is_first_snapshot:
		_has_drawn_snapshot = true
	var taken := _taken_seat_ids()
	for placement in _at_work_first():
		_move_up(placement, taken)
	for placement in placements.values():
		_show_activity(placement)
	_show_screens()
	if is_first_snapshot:
		first_snapshot_drawn.emit(roster.agents.size(), placements.size())


func _bring_in(agent: AgentRoster.Agent) -> void:
	var placement := Placement.new()
	placement.agent_id = agent.id
	placement.seat = _seating.pick_seat(agent.seat_id, _areas_of(agent), _taken_seat_ids())
	if placement.seat == null:
		var spot: Variant = _seating.pick_spot(_taken_spots())
		if spot == null:
			if not _has_logged_full_office:
				print("[Godot] every seat and standing spot is taken: agent %d is not drawn" % agent.id)
				_has_logged_full_office = true
			return
		placement.spot = spot
	placement.character = _spawn(agent)
	placements[agent.id] = placement
	if _has_drawn_snapshot:
		_walk_in(placement)
	else:
		_appear(placement)


func _spawn(agent: AgentRoster.Agent) -> Character3D:
	var phase_sec := fmod(_spawned * PHASE_STEP, 1.0) * PHASE_CYCLE_SEC
	var character := Character3D.new(_template.duplicate() as Node3D, _walkways.entry, phase_sec)
	if not _outfits.is_empty():
		character.dress(_outfits[(agent.palette if agent.palette >= 0 else _spawned) % _outfits.size()])
	_spawned += 1
	character.detail = detail
	add_child(character)
	return character


## Puts an agent of the first snapshot where it already was.
func _appear(placement: Placement) -> void:
	var agent: AgentRoster.Agent = roster.agents[placement.agent_id]
	if placement.seat != null:
		placement.character.seat_at(placement.seat.transform, _seated_clip(agent, placement.seat))
		return
	placement.character.position = Character3D.tile_centre(placement.spot)
	placement.character.tile = placement.spot
	placement.character.face(_into_room())


## Brings the character in at the door, faded in, and walks it to its seat or spot.
func _walk_in(placement: Placement) -> void:
	var character := placement.character
	character.position = _walkways.threshold.origin
	character.tile = _walkways.wall
	character.face(_into_room())
	character.fade_in()
	var route: Array[Vector2i] = [_walkways.entry]
	route.append_array(_walkways.route(_walkways.entry, _destination(placement)))
	_set_off(placement, route)


## Walks `placement`'s character along `route` and settles it at its seat or spot.
func _set_off(placement: Placement, route: Array[Vector2i]) -> void:
	placement.journey += 1
	placement.is_moving = true
	var journey := placement.journey
	placement.character.arrived.connect(func() -> void: _arrive(placement, journey), CONNECT_ONE_SHOT)
	placement.character.walk(route)


func _arrive(placement: Placement, journey: int) -> void:
	if placement.journey != journey or placements.get(placement.agent_id) != placement:
		return
	if placement.seat == null:
		placement.is_moving = false
		placement.character.face(_into_room())
		_is_dirty = true
		return
	# A message this frame can take the agent out of the roster before the
	# next sync sends its character out: it does not sit down then.
	var agent: AgentRoster.Agent = roster.agents.get(placement.agent_id)
	if agent == null:
		return
	placement.character.seated.connect(func() -> void: _sit(placement, journey), CONNECT_ONE_SHOT)
	placement.character.sit_down(placement.seat.transform, _seated_clip(agent, placement.seat))


func _sit(placement: Placement, journey: int) -> void:
	if placement.journey == journey:
		placement.is_moving = false
		_is_dirty = true


## Moves an agent at work off a lounge seat or a standing spot onto a free
## workstation, else onto the workstation of an agent not active, and a
## standing agent onto any seat that frees, keeping `taken` up to date.
func _move_up(placement: Placement, taken: Dictionary) -> void:
	if placement.is_moving or (placement.seat != null and placement.seat.is_workstation()):
		return
	var agent: AgentRoster.Agent = roster.agents[placement.agent_id]
	var seat: OfficeRoom3D.Seat = null
	if placement.seat == null:
		seat = _seating.pick_seat(agent.seat_id, _areas_of(agent), taken)
	elif _is_at_work(agent):
		seat = _seating.pick_workstation(_areas_of(agent), taken)
	if _is_at_work(agent) and (seat == null or not seat.is_workstation()):
		var idle := _idle_at_workstation()
		if idle != null:
			_take_workstation(placement, idle, seat, taken)
			return
	if seat == null:
		return
	var from := _destination(placement)
	var was_seated := placement.seat != null
	if was_seated:
		taken.erase(placement.seat.id)
	taken[seat.id] = true
	placement.seat = seat
	_relocate(placement, from, was_seated)


## Hands the workstation of `idle` to `placement`, whose agent is at work.
## `idle` moves to `free_seat` when there is one, else to the seat or spot
## `placement` leaves.
func _take_workstation(placement: Placement, idle: Placement, free_seat: OfficeRoom3D.Seat, taken: Dictionary) -> void:
	var workstation := idle.seat
	var from := _destination(placement)
	var was_seated := placement.seat != null
	if free_seat != null:
		taken[free_seat.id] = true
		idle.seat = free_seat
	else:
		idle.seat = placement.seat
		idle.spot = placement.spot
	placement.seat = workstation
	_relocate(idle, workstation.approach, true)
	_relocate(placement, from, was_seated)


## Walks `placement`'s character from `from`, standing up there first when
## it sat, to its seat or spot.
func _relocate(placement: Placement, from: Vector2i, was_seated: bool) -> void:
	var route := _walkways.route(from, _destination(placement))
	if not was_seated:
		_set_off(placement, route)
		return
	placement.journey += 1
	placement.is_moving = true
	var journey := placement.journey
	var walk_over := func() -> void:
		if placement.journey == journey:
			_set_off(placement, route)
	placement.character.stood.connect(walk_over, CONNECT_ONE_SHOT)
	placement.character.stand_up(from)


## A placement seated at a workstation whose agent is done or waits for input, or null.
func _idle_at_workstation() -> Placement:
	for placement in placements.values():
		if placement.is_moving or placement.seat == null or not placement.seat.is_workstation():
			continue
		if not roster.agents[placement.agent_id].is_active:
			return placement
	return null


## Every placement, those of agents at work first, so they reach the
## workstations before an agent that needs none takes one.
func _at_work_first() -> Array[Placement]:
	var at_work: Array[Placement] = []
	var others: Array[Placement] = []
	for placement in placements.values():
		if _is_at_work(roster.agents[placement.agent_id]):
			at_work.append(placement)
		else:
			others.append(placement)
	at_work.append_array(others)
	return at_work


## Takes `placement` out of the office: its character stands up if seated,
## walks to the door and fades out there.
func _send_out(placement: Placement) -> void:
	placements.erase(placement.agent_id)
	placement.journey += 1
	var character := placement.character
	leaving.append(character)
	_leave(character, placement.seat.approach if placement.seat != null else character.tile)
	_is_dirty = true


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
			var route: Array[Vector2i] = [step]
			route.append_array(_walkways.route(step, _walkways.entry))
			_walk_out(character, route)
		_:
			_walk_out(character, _walkways.route(character.tile, _walkways.entry))


## Walks `character` along `route`, which ends in front of the door, and fades it out there.
func _walk_out(character: Character3D, route: Array[Vector2i]) -> void:
	character.arrived.connect(func() -> void: _fade_away(character), CONNECT_ONE_SHOT)
	character.walk(route)


func _fade_away(character: Character3D) -> void:
	character.face(_into_room() + PI)
	var gone := func() -> void:
		leaving.erase(character)
		character.queue_free()
	character.faded.connect(gone, CONNECT_ONE_SHOT)
	character.fade_out()


func _show_activity(placement: Placement) -> void:
	if placement.is_moving:
		return
	var agent: AgentRoster.Agent = roster.agents[placement.agent_id]
	if placement.seat != null:
		placement.character.play(_seated_clip(agent, placement.seat))
	else:
		placement.character.play(RAISE_HAND if agent.wait == AgentRoster.Wait.PERMISSION_REQUEST else Character3D.IDLE)


## Turns on the PC of every workstation whose agent sits at it at work, and
## every other one back to the state the layout places it in.
func _show_screens() -> void:
	var on: Dictionary[String, bool] = {}
	for placement in placements.values():
		var seat: OfficeRoom3D.Seat = placement.seat
		if seat != null and not seat.keyboard.is_empty() and not placement.is_moving and _is_at_work(roster.agents[placement.agent_id]):
			on[seat.keyboard] = true
	for seat in _seating.seats():
		if seat.keyboard.is_empty():
			continue
		var state := PC_ON if on.has(seat.keyboard) else _room.placed_state(seat.keyboard)
		if _screens.get(seat.keyboard, "") != state:
			_screens[seat.keyboard] = state
			_room.show_state(seat.keyboard, state)


## The seated clip `agent` plays on `seat`: no clip types or reads but at a workstation.
func _seated_clip(agent: AgentRoster.Agent, seat: OfficeRoom3D.Seat) -> String:
	if agent.wait == AgentRoster.Wait.PERMISSION_REQUEST:
		return SIT_RAISE_HAND
	if not seat.is_workstation() or not _is_at_work(agent):
		return SIT
	return READ if roster.reading_tools.has(agent.tool_name) else TYPE


## The yaw that faces into the room from the door.
func _into_room() -> float:
	return _walkways.threshold.basis.get_euler().y


static func _is_at_work(agent: AgentRoster.Agent) -> bool:
	return agent.is_active and agent.wait == AgentRoster.Wait.NONE


func _destination(placement: Placement) -> Vector2i:
	return placement.seat.approach if placement.seat != null else placement.spot


func _areas_of(agent: AgentRoster.Agent) -> PackedStringArray:
	return roster.area_mappings.get(agent.folder_name, PackedStringArray())


func _taken_seat_ids() -> Dictionary:
	var taken := {}
	for placement in placements.values():
		if placement.seat != null:
			taken[placement.seat.id] = true
	return taken


func _taken_spots() -> Dictionary:
	var taken := {}
	for placement in placements.values():
		if placement.seat == null:
			taken[placement.spot] = true
	return taken
