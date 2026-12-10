class_name OfficeCharacter
extends Sprite2D

## A character in the office, drawn from its sheet as the office manifest
## cuts, faces and plays it. It stands with the manifest's anchor on the
## floor point under its feet, sits with the seated anchor on a seat point,
## or walks a route of adjacent tiles, tile centre to tile centre, facing
## the way each step goes.

## The current client's walking speed.
const WALK_SPEED_PX_PER_SEC := 48.0
## Half the side of the current client's sort box around a character's point, in tiles.
const ACTOR_SORT_HALF := 0.01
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
## How far the step to _route[0] has got, in tiles.
var _step_progress := 0.0


func _init(characters: OfficeManifest.Characters, tile_size: int, sheet: Texture2D) -> void:
	_characters = characters
	_tile_size = tile_size
	texture = sheet
	centered = false
	region_enabled = true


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
## one before it, getting up first when seated.
func walk(route: Array[Vector2i]) -> void:
	var previous := tile
	for next in route:
		var toward := _facing_toward(next - previous)
		if toward.is_empty():
			push_error("[Godot] route %s steps from %s to %s, not to an adjacent tile" % [route, previous, next])
			return
		if not _can_face(toward):
			return
		previous = next
	if route.is_empty():
		return
	seat = null
	point = _floor_point(tile)
	_route = route.duplicate()
	_step_progress = 0.0
	facing = _facing_toward(_route[0] - tile)
	_play(WALK_ANIMATION)


func is_walking() -> bool:
	return not _route.is_empty()


func advance(seconds: float) -> void:
	animator.advance(seconds)
	if is_walking():
		_walk_on(seconds)
	_draw_frame()


## The current client's sort box for a character: a tiny square around its point.
func sort_box() -> IsoSort.SortBox:
	var col := point.x / _tile_size
	var row := point.y / _tile_size
	return IsoSort.SortBox.new(
		col - ACTOR_SORT_HALF, row - ACTOR_SORT_HALF, col + ACTOR_SORT_HALF, row + ACTOR_SORT_HALF, IsoSort.Layer.ACTOR)


## Moves on at walking speed, carrying what is left of a step past a tile
## into the next one, so tiles are crossed at the same cadence at any frame rate.
func _walk_on(seconds: float) -> void:
	_step_progress += WALK_SPEED_PX_PER_SEC / _tile_size * seconds
	while _step_progress >= 1.0 and is_walking():
		_step_progress -= 1.0
		tile = _route.pop_front()
		if is_walking():
			facing = _facing_toward(_route[0] - tile)
	if not is_walking():
		_step_progress = 0.0
		point = _floor_point(tile)
		_play(ARRIVAL_ANIMATION)
		return
	var from := _floor_point(tile)
	var to := _floor_point(_route[0])
	point = from + (to - from) * _step_progress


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
	if _characters.facings.has(toward):
		return true
	push_error("[Godot] the office manifest has no character facing %s" % toward)
	return false


func _play(animation_name: String) -> void:
	animator.play(animation_name, _characters.animations[animation_name])
	_draw_frame()


## The current frame with its anchor on the iso point of `point`, on whole
## pixels rounded as the current client rounds them.
func _draw_frame() -> void:
	var frames := _characters.facings[facing]
	var size := _characters.frame_size
	region_rect = Rect2(animator.column() * size.x, frames.row * size.y, size.x, size.y)
	flip_h = frames.mirrored
	var anchor := _characters.seated_anchor if animator.is_seated() else _characters.anchor
	if frames.mirrored:
		anchor.x = size.x - anchor.x
	var top_left := IsoProjection.iso_of(point.x, point.y, point.z) - Vector2(anchor)
	position = Vector2(floorf(top_left.x + 0.5), floorf(top_left.y + 0.5))


func _floor_point(at: Vector2i) -> Vector3:
	return Vector3((at.x + 0.5) * _tile_size, (at.y + 0.5) * _tile_size, 0.0)


## The facing whose grid step is `step`, or "" when none is.
static func _facing_toward(step: Vector2i) -> String:
	var found: Variant = OfficeManifest.FACING_STEPS.find_key(step)
	return found if found != null else ""


static func _posture(seated: bool) -> String:
	return "seated" if seated else "standing"
