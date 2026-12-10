class_name OfficeLive
extends Node

## The office's live state: every agent the runtime reports over the feed,
## drawn as a character of the cast. A character spawns where the current
## client seats an agent that joins, plays what its agent is doing (typing
## or reading by its tool while active, resting once done, a raised hand
## while waiting for input, a held-up form on a permission request) and
## despawns when its agent leaves. A connection that comes back replaces
## the roster, so the characters of agents gone meanwhile despawn and no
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
## Agent id → its character, for every agent of this floor.
var characters: Dictionary[int, AgentCharacter] = {}

var _cast: OfficeCast
var _seating: AgentSeating
var _agent_sheet_ids: PackedStringArray
## Sheets asked for, fetched or not. One that failed has been logged and is not asked for again.
var _sheets_requested: Dictionary[String, bool] = {}
var _is_dirty := false


## An agent's character: the look and the place it took when its agent
## joined, in the order agents join, as the current client takes them, and
## its sprite once its sheet is fetched.
class AgentCharacter:
	var look: OfficeCast.Look
	## The palette the look comes from.
	var palette: int
	## The seat it sits on, or null when it stands on `tile`.
	var seat: OfficeSeats.Seat
	var tile: Vector2i
	## Null until its sheet is fetched.
	var sprite: OfficeCharacter


func _init(feed: OfficeFeed) -> void:
	name = "Live"
	feed.message_received.connect(_on_message)


## Starts drawing the roster into `cast`, seated by `seating`, each palette
## drawn from its sheet of `agent_sheet_ids`.
func attach(cast: OfficeCast, seating: AgentSeating, agent_sheet_ids: PackedStringArray) -> void:
	_cast = cast
	_seating = seating
	_agent_sheet_ids = agent_sheet_ids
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


func _sync() -> void:
	for id: int in characters.keys():
		var agent: AgentRoster.Agent = roster.agents.get(id)
		if agent == null or not _is_drawn_here(agent) or not _still_shows(agent, characters[id]):
			_despawn(id)
	var taken_seat_ids := {}
	for character in characters.values():
		if character.seat != null:
			taken_seat_ids[character.seat.id] = true
	for agent in roster.agents.values():
		if not _is_drawn_here(agent):
			continue
		if not characters.has(agent.id):
			var placed := _place(agent, taken_seat_ids)
			if placed == null:
				continue
			characters[agent.id] = placed
		_update_sprite(agent, characters[agent.id])


## A character for `agent`, on the seat the current client would give it
## or, with every seat in `taken_seat_ids`, on a walkable tile. Null when
## the floor has neither or the manifest no agent sheet.
func _place(agent: AgentRoster.Agent, taken_seat_ids: Dictionary) -> AgentCharacter:
	if _agent_sheet_ids.is_empty():
		return null
	var character := AgentCharacter.new()
	var hue_shift := agent.hue_shift
	character.palette = agent.palette
	if agent.palette < 0:
		var picked := _pick_palette()
		character.palette = picked.x
		hue_shift = picked.y
	character.look = OfficeCast.Look.new(_agent_sheet_ids[character.palette % _agent_sheet_ids.size()], hue_shift)
	var areas: PackedStringArray = roster.area_mappings.get(agent.folder_name, PackedStringArray())
	character.seat = _seating.pick_seat(agent.seat_id, areas, taken_seat_ids)
	if character.seat != null:
		taken_seat_ids[character.seat.id] = true
		character.tile = character.seat.tile
		return character
	var tile: Variant = _seating.pick_tile()
	if tile == null:
		return null
	character.tile = tile
	return character


## Draws `character` playing what `agent` does, once its sheet is fetched.
func _update_sprite(agent: AgentRoster.Agent, character: AgentCharacter) -> void:
	var animation := _animation_of(agent, character.seat != null)
	if character.sprite != null:
		if character.sprite.animator.animation_name != animation:
			character.sprite.play(animation)
		return
	if not _cast.has_sheet(character.look.sheet_id):
		_request_sheet(character.look.sheet_id)
		return
	var id := str(agent.id)
	if character.seat != null:
		character.sprite = _cast.add_seated(id, character.look, character.seat.tile, animation)
	else:
		character.sprite = _cast.add_standing(id, character.look, character.tile, STANDING_FACING, animation)


func _despawn(id: int) -> void:
	var sprite := characters[id].sprite
	if sprite != null and _cast.characters.get(str(id)) == sprite:
		_cast.remove(str(id))
	characters.erase(id)


func _request_sheet(sheet_id: String) -> void:
	if _sheets_requested.has(sheet_id):
		return
	_sheets_requested[sheet_id] = true
	await _cast.load_sheets(PackedStringArray([sheet_id]))
	_is_dirty = true


## Whether `character` still shows `agent`: its sprite, once drawn, still in
## the cast, in the palette and hue the server gives the agent.
func _still_shows(agent: AgentRoster.Agent, character: AgentCharacter) -> bool:
	if character.sprite != null and _cast.characters.get(str(agent.id)) != character.sprite:
		return false
	return agent.palette < 0 or (agent.palette == character.palette and agent.hue_shift == character.look.hue_shift)


func _animation_of(agent: AgentRoster.Agent, seated: bool) -> String:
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
	for character in characters.values():
		if character.palette < counts.size():
			counts[character.palette] += 1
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
