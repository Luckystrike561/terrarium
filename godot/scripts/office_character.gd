class_name OfficeCharacter
extends RefCounted

## A character in the office, as the office manifest animates it: standing
## on the floor point under its feet, sitting on a seat point, or walking a
## route of neighbouring tiles, tile centre to tile centre, facing the way
## each step goes. How it is drawn is up to the office it is in: each kind
## shows it in _show() and names the steps it can face.

## The current client's walking speed.
const WALK_SPEED_PX_PER_SEC := 48.0
const WALK_ANIMATION := "walk"
## What a character does where a walk ends.
const ARRIVAL_ANIMATION := "idle"

## The tile stood or sat on, or the last one reached on a walk.
var tile: Vector2i
## World px (x, y) of the floor point under the feet or of the seat point,
## and its height above the floor (z).
var point: Vector3
var facing: String
## The seat sat on, or null.
var seat: OfficeSeats.Seat
var animator := CharacterAnimator.new()

var _characters: OfficeManifest.Characters
var _tile_size: int
## Tiles still to walk to, in order.
var _route: Array[Vector2i] = []
## How far the step to _route[0] has got, in world px.
var _step_travelled_px := 0.0


func _init(characters: OfficeManifest.Characters, tile_size: int) -> void:
	_characters = characters
	_tile_size = tile_size


## Stands on the centre of `at`, facing `toward`, playing a standing
## animation. False, with the reason logged, when it cannot.
func stand(at: Vector2i, toward: String, animation_name: String) -> bool:
	if not _can_play(animation_name, false) or not _can_face(toward):
		return false
	_route.clear()
	seat = null
	tile = at
	point = _floor_point(at)
	facing = toward
	_play(animation_name)
	return true


## Sits on `on`, facing the way it faces, playing a seated animation. False,
## with the reason logged, when it cannot.
func sit(on: OfficeSeats.Seat, animation_name: String) -> bool:
	if not _can_play(animation_name, true) or not _can_face(on.facing):
		return false
	_route.clear()
	seat = on
	tile = on.tile
	point = on.point
	facing = on.facing
	_play(animation_name)
	return true


## Switches to another animation of the posture it is in. Walking plays the
## walk animation on its own.
func play(animation_name: String) -> void:
	if is_walking():
		push_error("[Godot] a walking character plays %s, not %s" % [WALK_ANIMATION, animation_name])
		return
	if _can_play(animation_name, seat != null):
		_play(animation_name)


## Walks from the tile it is on along `route`, every tile one step from the
## one before it, getting up first when seated. A walking character finishes
## the step it is on, then follows `route` from the tile that step reaches,
## and stops there when `route` is empty.
func walk(route: Array[Vector2i]) -> void:
	var previous := next_tile()
	for next in route:
		var toward := _facing_toward(next - previous)
		if toward.is_empty():
			push_error("[Godot] route %s steps from %s to %s, not to a neighbouring tile" % [route, previous, next])
			return
		if not _can_face(toward):
			return
		previous = next
	if is_walking():
		var rest: Array[Vector2i] = [_route[0]]
		rest.append_array(route)
		_route = rest
		return
	if route.is_empty():
		return
	seat = null
	point = _floor_point(tile)
	_route = route.duplicate()
	_step_travelled_px = 0.0
	facing = _facing_toward(_route[0] - tile)
	_play(WALK_ANIMATION)


func is_walking() -> bool:
	return not _route.is_empty()


## The tile a walking character is stepping to, or the tile it is on.
func next_tile() -> Vector2i:
	return _route[0] if is_walking() else tile


## The tile the walk ends on, or the tile it is on when not walking.
func destination() -> Vector2i:
	return _route.back() if is_walking() else tile


func advance(seconds: float) -> void:
	animator.advance(seconds)
	if is_walking():
		_walk_on(seconds)
	_show()


## What the web export check reads about how the character is drawn now.
func drawn_state() -> Dictionary:
	return {}


## Draws the character as it now is.
func _show() -> void:
	pass


## Facing name → the grid step a character with that facing looks along,
## for every facing this kind of character can show.
func _facing_steps() -> Dictionary[String, Vector2i]:
	return {}


## Moves on at walking speed, carrying what is left of a step past a tile
## into the next one, so tiles are crossed at the same cadence at any frame rate.
func _walk_on(seconds: float) -> void:
	_step_travelled_px += WALK_SPEED_PX_PER_SEC * seconds
	while is_walking() and _step_travelled_px >= _step_length_px():
		_step_travelled_px -= _step_length_px()
		tile = _route.pop_front()
		if is_walking():
			facing = _facing_toward(_route[0] - tile)
	if not is_walking():
		_step_travelled_px = 0.0
		point = _floor_point(tile)
		_play(ARRIVAL_ANIMATION)
		return
	var from := _floor_point(tile)
	var to := _floor_point(_route[0])
	point = from + (to - from) * (_step_travelled_px / _step_length_px())


## The length of the step to _route[0], longer for a diagonal one.
func _step_length_px() -> float:
	return Vector2(_route[0] - tile).length() * _tile_size


## Whether a character standing or seated, and not walking, may play `animation_name`.
func _can_play(animation_name: String, seated: bool) -> bool:
	var animation: OfficeManifest.CharacterAnimation = _characters.animations.get(animation_name)
	if animation == null:
		push_error("[Godot] the office manifest has no character animation %s" % animation_name)
		return false
	if animation_name == WALK_ANIMATION:
		push_error("[Godot] a character plays %s exactly while it walks" % WALK_ANIMATION)
		return false
	if animation.seated != seated:
		push_error("[Godot] %s is a %s animation, the character is %s" % [
			animation_name, _posture(animation.seated), _posture(seated)])
		return false
	return true


func _can_face(toward: String) -> bool:
	if _facing_steps().has(toward):
		return true
	push_error("[Godot] a character cannot face %s" % toward)
	return false


func _play(animation_name: String) -> void:
	animator.play(animation_name, _characters.animations[animation_name])
	_show()


func _floor_point(at: Vector2i) -> Vector3:
	return Vector3((at.x + 0.5) * _tile_size, (at.y + 0.5) * _tile_size, 0.0)


## The facing whose grid step is `step`, or "" when none is.
func _facing_toward(step: Vector2i) -> String:
	var found: Variant = _facing_steps().find_key(step)
	return found if found != null else ""


static func _posture(seated: bool) -> String:
	return "seated" if seated else "standing"
