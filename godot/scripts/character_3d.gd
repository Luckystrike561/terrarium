class_name Character3D
extends Node3D

## One character of the 3D office: the rigged worker, standing, walking or
## seated. Walking, it goes from tile centre to tile centre, one step to any
## of the eight neighbouring tiles at a time, turned toward each step. The
## facing turns at TURN_DEG_PER_SEC instead of snapping, and the clips
## cross-fade over BLEND_SEC with the clip under way left where it is, so a
## new facing never makes the model pop. The tile is the last one reached.
##
## A standing character keeps the contact shadow Blender baked for it on the
## floor under it, unturned, since the sun it was baked from is fixed to the
## office. A seated one has none, its chair's shadow being in the floor.

signal arrived

const WALK := "walk"
const IDLE := "idle"
const SIT := "sit"
const CONTACT_SHADOW := "contact_shadow"
## Blender names each material after its colour: this is the worker's shirt (character.SHIRT).
const SHIRT_MATERIAL := "#49b3a6"
## Ground the walk clip covers per cycle and the cycle's length, as the worker
## was animated (character_motion.WALK_STRIDE_UNITS and WALK_CYCLE_SECONDS):
## walking at their ratio keeps the feet from sliding.
const WALK_UNITS_PER_CYCLE := 1.2827
const WALK_CYCLE_SEC := 0.6
const WALK_UNITS_PER_SEC := WALK_UNITS_PER_CYCLE / WALK_CYCLE_SEC
const TURN_DEG_PER_SEC := 540.0
const BLEND_SEC := 0.2

var tile: Vector2i
var _route: Array[Vector2i] = []
var _player: AnimationPlayer
var _body: Node3D
var _shadow: Node3D
var _facing_rad := 0.0


## Standing on the centre of `start`, facing +row.
func _init(model: Node3D, start: Vector2i) -> void:
	_body = model
	_shadow = model.find_child(CONTACT_SHADOW, true, false) as Node3D
	if _shadow != null:
		_shadow.get_parent().remove_child(_shadow)
		add_child(_shadow)
	add_child(model)
	_player = model.find_children("*", "AnimationPlayer", true, false)[0]
	for clip in [WALK, IDLE, SIT]:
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


## The way the body faces now, mid-turn included.
func facing_yaw() -> float:
	return _body.rotation.y


## Dresses the character in a shirt of another colour: the material Blender
## named after the worker's shirt colour, replaced on this character only.
func dress(shirt: StandardMaterial3D) -> void:
	for mesh: MeshInstance3D in _body.find_children("*", "MeshInstance3D", true, false):
		for surface in mesh.mesh.get_surface_count():
			var material := mesh.mesh.surface_get_material(surface)
			if material != null and material.resource_name == SHIRT_MATERIAL:
				mesh.set_surface_override_material(surface, shirt)


## The worker's shirt material in another colour.
static func shirt_in(color: Color, model: Node3D) -> StandardMaterial3D:
	for mesh: MeshInstance3D in model.find_children("*", "MeshInstance3D", true, false):
		for surface in mesh.mesh.get_surface_count():
			var material := mesh.mesh.surface_get_material(surface) as StandardMaterial3D
			if material != null and material.resource_name == SHIRT_MATERIAL:
				var shirt := material.duplicate() as StandardMaterial3D
				shirt.albedo_color = color
				return shirt
	return null


## Seats the character on a seat for good: its root on the seat point, facing
## the seat's way, typing. A seated character never turns or walks again.
func sit(seat: Transform3D) -> void:
	_route.clear()
	position = seat.origin
	_facing_rad = seat.basis.get_euler().y
	_body.rotation.y = _facing_rad
	if _shadow != null:
		_shadow.visible = false
	_player.play(SIT)
	set_process(false)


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
	_body.rotation.y = rotate_toward(_body.rotation.y, _facing_rad, deg_to_rad(TURN_DEG_PER_SEC) * delta)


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
