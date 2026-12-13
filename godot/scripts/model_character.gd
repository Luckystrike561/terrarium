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
## The spawn or despawn tween scaling the model, once one started.
var scale_tween: Tween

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


func drawn_state() -> Dictionary:
	return {
		"position": [model.position.x, model.position.y, model.position.z],
		"yaw": model.rotation.y,
		"clip": _player.current_animation,
		"clipTime": _player.current_animation_position,
	}


func _facing_steps() -> Dictionary[String, Vector2i]:
	return COMPASS_STEPS


func _show() -> void:
	model.position = _projection.to_3d(point)
	model.rotation.y = yaw_of(facing)
	_shadow.position.y = -model.position.y
	if _player.current_animation != animator.animation_name:
		_player.play(animator.animation_name)
	_player.seek(animator.loop_time(), true)
