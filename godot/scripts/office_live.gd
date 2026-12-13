class_name OfficeLive
extends Node

## The office's live state: every agent the runtime reports over the feed,
## drawn as a character of the cast. A character spawns where the current
## client seats an agent that joins, plays what its agent is doing (typing
## or reading by its tool while active, resting once done, a raised hand
## while waiting for input, a held-up form on a permission request) and
## despawns when its agent leaves. A transport that reopens brings the whole
## roster again, so the characters of agents gone meanwhile despawn and no
## agent is drawn twice. Agents of other floors are held but not drawn: this
## client draws the first floor only.

## After the cast was brought in step with a changed roster.
signal synced

const FIRST_FLOOR_MACHINE_ID := AgentRoster.LOCAL_MACHINE_ID
const TYPING := "typing"
const READING := "reading"
const RESTING := "rest"
const IDLE := "idle"
const RAISING_HAND := "raiseHand"
const RAISING_HAND_SEATED := "raiseHandSeated"
const HOLDING_FORM := "holdForm"
const HOLDING_FORM_SEATED := "holdFormSeated"
const STANDING_FACING := "down"
## The current client's hue shifts for a palette handed out again: at least
## HUE_SHIFT_MIN_DEG, below HUE_SHIFT_MIN_DEG + HUE_SHIFT_RANGE_DEG.
const HUE_SHIFT_MIN_DEG := 45
const HUE_SHIFT_RANGE_DEG := 271

var roster := AgentRoster.new()
## Agent id → its placement, for every agent of this floor.
var placements: Dictionary[int, Placement] = {}

var _cast: OfficeCast
var _seating: AgentSeating
var _agent_sheet_ids: PackedStringArray
## Sheets asked for, fetched or not. One that failed has been logged and is not asked for again.
var _sheets_requested: Dictionary[String, bool] = {}
var _is_dirty := false


## Where an agent's character is and what it is drawn from, taken when the
## agent joins, in the order agents join, as the current client takes them,
## and the character itself once its sheet is fetched.
class Placement:
	var look: OfficeCast.Look
	## The palette the look comes from.
	var palette: int
	## The seat it sits on, or null when it stands on `tile`.
	var seat: OfficeSeats.Seat
	var tile: Vector2i
	## Null until its sheet is fetched.
	var character: OfficeCharacter


func _init(feed: OfficeFeed) -> void:
	name = "Live"
	feed.message_received.connect(_on_message)


## Starts drawing the roster into `cast`, seated by `seating`, each palette
## drawn from its sheet of `agent_sheet_ids`.
func attach(cast: OfficeCast, seating: AgentSeating, agent_sheet_ids: PackedStringArray) -> void:
	_cast = cast
	_seating = seating
	_agent_sheet_ids = agent_sheet_ids
	_cast.advanced.connect(_on_clock)
	_is_dirty = true


func _process(_delta: float) -> void:
	if not _is_dirty or _cast == null:
		return
	_is_dirty = false
	_sync()
	synced.emit()


func _on_message(message: Dictionary) -> void:
	if roster.apply(message):
		_is_dirty = true


## Runs the turn ends' bubbles down on the office clock, which the web export check can stop.
func _on_clock(seconds: float) -> void:
	if roster.advance(seconds):
		_is_dirty = true


func _sync() -> void:
	for id: int in placements.keys():
		var agent: AgentRoster.Agent = roster.agents.get(id)
		if agent == null or not _is_drawn_here(agent) or not _still_shows(agent, placements[id]):
			_despawn(id)
	var taken_seat_ids := {}
	for placement in placements.values():
		if placement.seat != null:
			taken_seat_ids[placement.seat.id] = true
	for agent in roster.agents.values():
		if not _is_drawn_here(agent):
			continue
		if not placements.has(agent.id):
			var placement := _place(agent, taken_seat_ids)
			if placement == null:
				continue
			placements[agent.id] = placement
		_draw_character(agent, placements[agent.id])


## The placement of `agent`, on the seat the current client would give it
## or, with every seat in `taken_seat_ids`, on a walkable tile. Null when
## the floor has neither or the manifest no agent sheet.
func _place(agent: AgentRoster.Agent, taken_seat_ids: Dictionary) -> Placement:
	if _agent_sheet_ids.is_empty():
		return null
	var placement := Placement.new()
	var hue_shift := agent.hue_shift
	placement.palette = agent.palette
	if agent.palette < 0:
		var picked := _pick_palette()
		placement.palette = picked.x
		hue_shift = picked.y
	placement.look = OfficeCast.Look.new(_agent_sheet_ids[placement.palette % _agent_sheet_ids.size()], hue_shift)
	var areas: PackedStringArray = roster.area_mappings.get(agent.folder_name, PackedStringArray())
	placement.seat = _seating.pick_seat(agent.seat_id, areas, taken_seat_ids)
	if placement.seat != null:
		taken_seat_ids[placement.seat.id] = true
		placement.tile = placement.seat.tile
		return placement
	var tile: Variant = _seating.pick_tile()
	if tile == null:
		return null
	placement.tile = tile
	return placement


## Draws the character of `placement` playing what `agent` does, once its
## sheet is fetched. A character on its way somewhere plays its walk.
func _draw_character(agent: AgentRoster.Agent, placement: Placement) -> void:
	var character := placement.character
	if character != null:
		var wanted := animation_of(agent, character.seat != null)
		if not character.is_walking() and character.animator.animation_name != wanted:
			character.play(wanted)
		return
	if not _cast.has_sheet(placement.look.sheet_id):
		_request_sheet(placement.look.sheet_id)
		return
	var id := str(agent.id)
	var animation := animation_of(agent, placement.seat != null)
	if placement.seat != null:
		placement.character = _cast.add_seated(id, placement.look, placement.seat.tile, animation)
	else:
		placement.character = _cast.add_standing(id, placement.look, placement.tile, STANDING_FACING, animation)


func _despawn(id: int) -> void:
	var character := placements[id].character
	if character != null and _cast.characters.get(str(id)) == character:
		_cast.remove(str(id))
	placements.erase(id)


func _request_sheet(sheet_id: String) -> void:
	if _sheets_requested.has(sheet_id):
		return
	_sheets_requested[sheet_id] = true
	await _cast.load_sheets(PackedStringArray([sheet_id]))
	_is_dirty = true


## Whether `placement` still shows `agent`: its character, once drawn, still
## in the cast, in the palette and hue shift the server gives the agent.
func _still_shows(agent: AgentRoster.Agent, placement: Placement) -> bool:
	if placement.character != null and _cast.characters.get(str(agent.id)) != placement.character:
		return false
	return agent.palette < 0 or (agent.palette == placement.palette and agent.hue_shift == placement.look.hue_shift)


## What `agent`'s character plays, seated or standing.
func animation_of(agent: AgentRoster.Agent, seated: bool) -> String:
	match agent.wait:
		AgentRoster.Wait.PERMISSION_REQUEST:
			return HOLDING_FORM_SEATED if seated else HOLDING_FORM
		AgentRoster.Wait.WAITING_FOR_INPUT:
			return RAISING_HAND_SEATED if seated else RAISING_HAND
	if not seated:
		return IDLE
	if not agent.is_active:
		return RESTING
	return READING if roster.reading_tools.has(agent.tool_name) else TYPING


## The palette (x) and hue shift (y) for an agent the server sent no
## palette for, as the current client picks them: a palette the fewest
## characters have, hue-shifted at random once every palette is taken.
func _pick_palette() -> Vector2i:
	var counts := PackedInt32Array()
	counts.resize(_agent_sheet_ids.size())
	for placement in placements.values():
		if placement.palette < counts.size():
			counts[placement.palette] += 1
	var fewest := counts[0]
	for count in counts:
		fewest = mini(fewest, count)
	var candidates := []
	for palette in counts.size():
		if counts[palette] == fewest:
			candidates.append(palette)
	var hue_shift := 0 if fewest == 0 else HUE_SHIFT_MIN_DEG + randi() % HUE_SHIFT_RANGE_DEG
	return Vector2i(candidates.pick_random(), hue_shift)


static func _is_drawn_here(agent: AgentRoster.Agent) -> bool:
	return agent.machine_id == FIRST_FLOOR_MACHINE_ID
