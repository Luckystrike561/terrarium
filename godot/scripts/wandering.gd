class_name Wandering
extends RefCounted

## The wander of the 3D office's characters, on the office clock: a done
## agent's character rests in its seat a while, gets up and strolls from
## tile to tile, pausing at each, then walks back to its seat and rests
## again, with the current client's pauses and stroll lengths. An agent that
## is active, waiting for input or awaiting a permission has its character
## walk back to its seat and sit. Only characters with a seat wander.

## The current client's WANDER_PAUSE_MIN_SEC and WANDER_PAUSE_MAX_SEC.
const PAUSE_MIN_SEC := 2.0
const PAUSE_MAX_SEC := 20.0
## The current client's WANDER_MOVES_BEFORE_REST_MIN and WANDER_MOVES_BEFORE_REST_MAX.
const MOVES_MIN := 3
const MOVES_MAX := 6

## The web export check switches the wander off to hold characters in their seats, and seeds it to replay one.
var is_enabled := true
var rng := RandomNumberGenerator.new()

var _live: OfficeLive
var _seating: AgentSeating
var _routes: OfficeRoutes
## Agent id → its stroll, for every done agent's character.
var _strolls: Dictionary[int, Stroll] = {}


## Where a done agent's character is in its wander.
class Stroll:
	## Seconds left before its next move.
	var pause_sec: float
	## Tiles still to stroll to before heading back to its seat.
	var moves_left: int


func _init(live: OfficeLive, seating: AgentSeating, routes: OfficeRoutes, cast: OfficeCast) -> void:
	_live = live
	_seating = seating
	_routes = routes
	cast.advanced.connect(_on_clock)


func _on_clock(seconds: float) -> void:
	if not is_enabled:
		return
	for id: int in _strolls.keys():
		if not _live.placements.has(id):
			_strolls.erase(id)
	for id in _live.placements:
		var placement := _live.placements[id]
		var agent: AgentRoster.Agent = _live.roster.agents.get(id)
		if placement.character == null or placement.seat == null or agent == null:
			continue
		if _is_done(agent):
			_wander(id, placement, agent, seconds)
		else:
			_strolls.erase(id)
			_go_back(placement, agent)


func _wander(id: int, placement: OfficeLive.Placement, agent: AgentRoster.Agent, seconds: float) -> void:
	var character := placement.character
	if not _strolls.has(id):
		_strolls[id] = _new_stroll()
	var stroll := _strolls[id]
	if character.is_walking():
		return
	stroll.pause_sec -= seconds
	if stroll.pause_sec > 0:
		return
	if character.seat == null and character.tile == placement.seat.tile:
		character.sit(placement.seat, _live.animation_of(agent, true))
		_strolls[id] = _new_stroll()
		return
	stroll.pause_sec = rng.randf_range(PAUSE_MIN_SEC, PAUSE_MAX_SEC)
	if stroll.moves_left <= 0:
		_walk_to(character, placement.seat.tile)
		return
	stroll.moves_left -= 1
	var tile: Variant = _seating.pick_tile(rng)
	if tile != null:
		_walk_to(character, tile)


## Walks the character of `placement` to its seat and sits it there, playing what `agent` does.
func _go_back(placement: OfficeLive.Placement, agent: AgentRoster.Agent) -> void:
	var character := placement.character
	if character.seat != null:
		return
	if character.is_walking():
		if character.destination() != placement.seat.tile:
			_walk_to(character, placement.seat.tile)
		return
	if character.tile != placement.seat.tile and _walk_to(character, placement.seat.tile):
		return
	character.sit(placement.seat, _live.animation_of(agent, true))


## Starts `character` on the route to `tile`, or turns a walking one there
## once it ends its step. False when it is not walking and has no route.
func _walk_to(character: OfficeCharacter, tile: Vector2i) -> bool:
	var from := character.next_tile()
	var route := _routes.route(from, tile)
	if route.is_empty() and from != tile:
		return false
	character.walk(route)
	return character.is_walking()


func _new_stroll() -> Stroll:
	var stroll := Stroll.new()
	stroll.pause_sec = rng.randf_range(PAUSE_MIN_SEC, PAUSE_MAX_SEC)
	stroll.moves_left = rng.randi_range(MOVES_MIN, MOVES_MAX)
	return stroll


static func _is_done(agent: AgentRoster.Agent) -> bool:
	return not agent.is_active and agent.wait == AgentRoster.Wait.NONE
