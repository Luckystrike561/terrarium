class_name Character3D
extends Node3D

## One character of the 3D office: the rigged direction B figure, standing,
## walking or seated typing. Walking, it goes from tile centre to tile
## centre, one step to any of the eight neighbouring tiles at a time, turned
## toward each step. The facing turns at TURN_DEG_PER_SEC instead of
## snapping, and the clips cross-fade over BLEND_SEC with the clip under way
## left where it is, so a new facing never makes the model pop. The tile is
## the last one reached.
##
## Every character draws the same mesh: an outfit recolours the materials
## of the figure's shirt, hair and skin on this character only, which costs
## no geometry.

signal arrived

const WALK := "walk"
const IDLE := "idle"
## The figure's glTF extras, written by Blender on its armature: the ground
## its walk covers per cycle and the cycle's length, so walking at their
## ratio keeps the feet from sliding, and its outfits, each a shirt, hair
## and skin colour, the first being the one its materials are named after.
const WALK_UNITS_KEY := "walk_units_per_cycle"
const WALK_CYCLE_KEY := "walk_cycle_s"
const OUTFITS_KEY := "outfits"
const TURN_DEG_PER_SEC := 540.0
const BLEND_SEC := 0.2

var tile: Vector2i
var _route: Array[Vector2i] = []
var _player: AnimationPlayer
var _body: Node3D
var _facing_rad := 0.0
var _walk_units_per_sec := 1.0


## Standing on the centre of `start`, facing +row.
func _init(model: Node3D, start: Vector2i) -> void:
	_body = model
	add_child(model)
	var extras := extras_of(model)
	_walk_units_per_sec = float(extras.get(WALK_UNITS_KEY, 1.0)) / float(extras.get(WALK_CYCLE_KEY, 1.0))
	_player = model.find_children("*", "AnimationPlayer", true, false)[0]
	for clip in _player.get_animation_list():
		_player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
	tile = start
	position = tile_centre(start)
	_player.play(IDLE)


## The figure's glTF extras: its armature's custom properties.
static func extras_of(model: Node) -> Dictionary:
	for node in model.find_children("*", "", true, false):
		var extras: Dictionary = node.get_meta("extras", {})
		if extras.has(OUTFITS_KEY):
			return extras
	return {}


## The floor point at a tile's centre.
static func tile_centre(at: Vector2i) -> Vector3:
	return Vector3(at.x + 0.5, 0.0, at.y + 0.5)


## The yaw that faces a grid step: +row is the model's front at 0, +col at a quarter turn.
static func facing_of(step: Vector2i) -> float:
	return atan2(step.x, step.y)


## The way the body faces now, mid-turn included.
func facing_yaw() -> float:
	return _body.rotation.y


## The materials of each of the figure's outfits: for every outfit, the
## figure's shirt, hair and skin materials, by name, recoloured into it.
static func outfits_of(model: Node3D) -> Array[Dictionary]:
	var outfits: Array = extras_of(model).get(OUTFITS_KEY, [])
	var named := {}
	for mesh: MeshInstance3D in model.find_children("*", "MeshInstance3D", true, false):
		for surface in mesh.mesh.get_surface_count():
			var material := mesh.mesh.surface_get_material(surface) as StandardMaterial3D
			if material != null:
				named[material.resource_name] = material
	var dressed: Array[Dictionary] = []
	if outfits.is_empty():
		return dressed
	var worn: Array = outfits[0]
	for outfit: Array in outfits:
		var materials := {}
		for part in worn.size():
			var original: StandardMaterial3D = named.get(worn[part])
			if original == null:
				continue
			var recoloured := original.duplicate() as StandardMaterial3D
			recoloured.albedo_color = Color(outfit[part])
			materials[worn[part]] = recoloured
		dressed.append(materials)
	return dressed


## Dresses the character in an outfit from `outfits_of`: each named material replaced on this character only.
func dress(outfit: Dictionary) -> void:
	for mesh: MeshInstance3D in _body.find_children("*", "MeshInstance3D", true, false):
		for surface in mesh.mesh.get_surface_count():
			var material := mesh.mesh.surface_get_material(surface)
			if material != null and outfit.has(material.resource_name):
				mesh.set_surface_override_material(surface, outfit[material.resource_name])


## Seats the character for good: its root on the seat's root on the floor,
## facing the seat's way, playing `clip` from `time_sec`. A seated character
## never turns or walks again.
func sit(seat: Transform3D, clip: String, time_sec: float) -> void:
	_route.clear()
	position = seat.origin
	_facing_rad = seat.basis.get_euler().y
	_body.rotation.y = _facing_rad
	_player.play(clip)
	_player.seek(time_sec, true)
	set_process(false)


## Stops the clip where it is, so a capture is the same on every run.
func freeze() -> void:
	_player.pause()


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


func current_clip() -> String:
	return _player.current_animation


func _process(delta: float) -> void:
	if is_walking():
		_step(delta * _walk_units_per_sec)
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
