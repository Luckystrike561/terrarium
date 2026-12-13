class_name Character3D
extends Node3D

## One character of the 3D office: the rigged worker walked from tile centre
## to tile centre, one step to any of the eight neighbouring tiles at a time,
## and turned toward each step. The facing turns at TURN_DEG_PER_SEC instead
## of snapping, and `walk` and `idle` cross-fade over BLEND_SEC with the
## clip under way left where it is, so a new facing never makes the model pop.
## The tile is the last one reached. A soft dark disc on the floor under it
## stands in for the shadow the sun does not cast.

signal arrived

const WALK := "walk"
const IDLE := "idle"
## Ground the walk clip covers per cycle and the cycle's length, as the worker
## was animated (character_motion.WALK_STRIDE_UNITS and WALK_CYCLE_SECONDS):
## walking at their ratio keeps the feet from sliding.
const WALK_UNITS_PER_CYCLE := 1.2827
const WALK_CYCLE_SEC := 0.6
const WALK_UNITS_PER_SEC := WALK_UNITS_PER_CYCLE / WALK_CYCLE_SEC
const TURN_DEG_PER_SEC := 540.0
const BLEND_SEC := 0.2
const CONTACT_SHADOW_RADIUS_UNITS := 0.34
const CONTACT_SHADOW_ALPHA := 0.4
## Over the floor by this much, so the disc never fights the floor for depth.
const CONTACT_SHADOW_LIFT_UNITS := 0.005

var tile: Vector2i
var _route: Array[Vector2i] = []
var _player: AnimationPlayer
var _facing_rad := 0.0


func _init(model: Node3D, start: Vector2i) -> void:
	add_child(_contact_shadow())
	add_child(model)
	_player = model.find_children("*", "AnimationPlayer", true, false)[0]
	for clip in [WALK, IDLE]:
		_player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
	tile = start
	position = tile_centre(start)
	_player.play(IDLE)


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


static func _contact_shadow() -> MeshInstance3D:
	var gradient := Gradient.new()
	gradient.set_color(0, Color(0, 0, 0, CONTACT_SHADOW_ALPHA))
	gradient.set_color(1, Color(0, 0, 0, 0))
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.5)
	texture.fill_to = Vector2(1.0, 0.5)
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.albedo_texture = texture
	var mesh := PlaneMesh.new()
	mesh.size = Vector2.ONE * 2 * CONTACT_SHADOW_RADIUS_UNITS
	mesh.material = material
	var shadow := MeshInstance3D.new()
	shadow.mesh = mesh
	shadow.position.y = CONTACT_SHADOW_LIFT_UNITS
	return shadow
