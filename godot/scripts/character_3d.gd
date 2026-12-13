class_name Character3D
extends Node3D

## One character of the 3D office: the rigged worker walked from tile centre
## to tile centre, one step to any of the eight neighbouring tiles at a time,
## and turned toward each step, or seated on a seat point. The facing turns at
## TURN_DEG_PER_SEC instead of snapping, and its clips cross-fade over
## BLEND_SEC with the clip under way left where it is, so a new facing never
## makes the model pop. The tile is the last one reached. Its shadow is its
## own mesh flattened onto the floor along the sun, darkened as much as the
## shadows baked into the room.

signal arrived

const WALK := "walk"
const IDLE := "idle"
const SIT := "sit"
## Ground the walk clip covers per cycle and the cycle's length, as the worker
## was animated (character_motion.WALK_STRIDE_UNITS and WALK_CYCLE_SECONDS):
## walking at their ratio keeps the feet from sliding.
const WALK_UNITS_PER_CYCLE := 1.2827
const WALK_CYCLE_SEC := 0.6
const WALK_UNITS_PER_SEC := WALK_UNITS_PER_CYCLE / WALK_CYCLE_SEC
const TURN_DEG_PER_SEC := 540.0
const BLEND_SEC := 0.2
const SHADOW_SHADER := preload("res://shaders/projected_shadow.gdshader")
## The baked shadows' strength (occlusion.SHADOW_STRENGTH), so a character's
## shadow is as dark as a desk's.
const SHADOW_DARKNESS := 0.5
## Over the floor by this much, so the shadow never fights the floor for depth.
const SHADOW_LIFT_UNITS := 0.004
## The flattened shadow reaches past the body's bounds along the sun.
const SHADOW_CULL_MARGIN_UNITS := 2.0

var tile: Vector2i
var _route: Array[Vector2i] = []
var _player: AnimationPlayer
var _facing_rad := 0.0


func _init(model: Node3D, toward_sun: Vector3) -> void:
	add_child(model)
	_player = model.find_children("*", "AnimationPlayer", true, false)[0]
	for clip in [WALK, IDLE, SIT]:
		_player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
	var body: MeshInstance3D = model.find_children("*", "MeshInstance3D", true, false)[0]
	body.add_sibling(_projected_shadow(body, toward_sun))
	_player.play(IDLE)


## Stands on a tile's centre, idle.
func stand_on(at: Vector2i) -> void:
	tile = at
	position = tile_centre(at)
	_player.play(IDLE)


## Sits on a seat point, facing the way the seat turns.
func sit_on(seat: Transform3D) -> void:
	transform = seat
	_facing_rad = rotation.y
	_player.play(SIT)


## The floor point at a tile's centre.
static func tile_centre(at: Vector2i) -> Vector3:
	return Vector3(at.x + 0.5, 0.0, at.y + 0.5)


## The yaw that faces a grid step: +row is the model's front at 0, +col at a quarter turn.
static func facing_of(step: Vector2i) -> float:
	return atan2(step.x, step.y)


## Walks a route of tiles, each next to the one before, the first next to `tile`.
func walk(route: Array[Vector2i]) -> void:
	var previous := tile
	for next in route:
		assert(next != previous and (next - previous).abs().x <= 1 and (next - previous).abs().y <= 1, "a route steps to a neighbouring tile")
		previous = next
	_route = route.duplicate()
	if not _route.is_empty():
		_facing_rad = facing_of(_route[0] - tile)
		_player.play(WALK, BLEND_SEC)


func is_walking() -> bool:
	return not _route.is_empty()


## The clip playing or blending in: walk, idle or sit.
func current_clip() -> String:
	return _player.current_animation


func _process(delta: float) -> void:
	if is_walking():
		_step(delta * WALK_UNITS_PER_SEC)
	rotation.y = rotate_toward(rotation.y, _facing_rad, deg_to_rad(TURN_DEG_PER_SEC) * delta)


func _step(distance: float) -> void:
	while distance > 0.0 and is_walking():
		var next := _route[0]
		_facing_rad = facing_of(next - tile)
		var target := tile_centre(next)
		var left := position.distance_to(target)
		if distance < left:
			position = position.move_toward(target, distance)
			return
		position = target
		distance -= left
		tile = next
		_route.pop_front()
	if not is_walking():
		_player.play(IDLE, BLEND_SEC)
		arrived.emit()


static func _projected_shadow(body: MeshInstance3D, toward_sun: Vector3) -> MeshInstance3D:
	var material := ShaderMaterial.new()
	material.shader = SHADOW_SHADER
	material.set_shader_parameter("toward_sun", toward_sun)
	material.set_shader_parameter("floor_height", SHADOW_LIFT_UNITS)
	material.set_shader_parameter("darkness", SHADOW_DARKNESS)
	var shadow := body.duplicate() as MeshInstance3D
	shadow.name = "%sShadow" % body.name
	shadow.material_override = material
	shadow.extra_cull_margin = SHADOW_CULL_MARGIN_UNITS
	return shadow
