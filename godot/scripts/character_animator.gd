class_name CharacterAnimator
extends RefCounted

## Plays one of the manifest's character animations: each of its sheet
## columns in turn for its frame duration, looping. Switching to another
## animation starts that one at its first frame, so a frame of the previous
## animation is never shown.

var animation_name := ""
var _animation: OfficeManifest.CharacterAnimation
## Time since the animation started. The frame is counted from it rather
## than stepped once per tick, so playback keeps the manifest's rate at any
## frame rate and never drifts.
var _elapsed_sec := 0.0


## Keeps playing when `name` is already playing.
func play(name: String, animation: OfficeManifest.CharacterAnimation) -> void:
	if name == animation_name:
		return
	animation_name = name
	_animation = animation
	_elapsed_sec = 0.0


func advance(seconds: float) -> void:
	_elapsed_sec += seconds


func is_seated() -> bool:
	return _animation.seated


## Index of the frame showing in the animation's play order.
func step() -> int:
	return floori(_elapsed_sec / _animation.frame_duration_sec) % _animation.columns.size()


## Seconds into the current loop of the animation.
func loop_time() -> float:
	return fmod(_elapsed_sec, _animation.frame_duration_sec * _animation.columns.size())


## The sheet column showing.
func column() -> int:
	return _animation.columns[step()]
