class_name ModelCharacter
extends OfficeCharacter

## A character of the 3D office: the worker model, its feet on the floor
## point when it stands, its hips on the seat point when it sits, turned to
## any of the eight facings and playing the model's clip of the manifest
## animation it plays, at the time into it the office clock says. Its
## contact shadow stays on the floor under it.

## Facing name → its grid step. The four the manifest names, and the diagonals between them.
const COMPASS_STEPS: Dictionary[String, Vector2i] = {
	"down": Vector2i(0, 1),
	"down_right": Vector2i(1, 1),
	"right": Vector2i(1, 0),
	"up_right": Vector2i(1, -1),
	"up": Vector2i(0, -1),
	"up_left": Vector2i(-1, -1),
	"left": Vector2i(-1, 0),
	"down_left": Vector2i(-1, 1),
}
const PLAYER_NODE := "AnimationPlayer"
const SHADOW_NODE := "ContactShadow"

var model: Node3D
## The spawn or despawn tween growing or sinking the model, once one started.
var growth_tween: Tween
## How far the model has grown out of the floor, 1 when whole: it is squashed
## onto the floor under it, so a seated one grows up from the floor, not from
## its seat. Kept above 0 so the model's basis stays invertible.
var growth := 1.0:
	set(value):
		growth = value
		_place()

var _projection: IsoProjection
var _player: AnimationPlayer
var _shadow: Node3D


func _init(characters: OfficeManifest.Characters, projection: IsoProjection, worker: Node3D) -> void:
	super(characters, projection.tile_size)
	_projection = projection
	model = worker
	_shadow = worker.get_node(SHADOW_NODE)
	_player = worker.get_node(PLAYER_NODE)
	_player.callback_mode_process = AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
	for clip in _player.get_animation_list():
		_player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR


## The yaw that turns the model, which faces +row, to `toward`.
static func yaw_of(toward: String) -> float:
	var step: Vector2i = COMPASS_STEPS[toward]
	return atan2(step.x, step.y)


## Where the model stands whole, its growth aside.
func drawn_state() -> Dictionary:
	var at := _projection.to_3d(point)
	return {
		"position": [at.x, at.y, at.z],
		"growth": growth,
		"yaw": model.rotation.y,
		"clip": _player.current_animation,
		"clipTime": _player.current_animation_position,
	}


func _facing_steps() -> Dictionary[String, Vector2i]:
	return COMPASS_STEPS


func _show() -> void:
	_place()
	model.rotation.y = yaw_of(facing)
	if _player.current_animation != animator.animation_name:
		_player.play(animator.animation_name)
	_player.seek(animator.loop_time(), true)


## Stands the model on its point, squashed by its growth onto the floor, its
## contact shadow on the floor under it.
func _place() -> void:
	var at := _projection.to_3d(point)
	model.position = Vector3(at.x, at.y * growth, at.z)
	model.scale = Vector3(1.0, growth, 1.0)
	_shadow.position.y = -at.y
