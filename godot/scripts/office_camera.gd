class_name OfficeCamera
extends Camera3D

## Frames the office the way the current client places its world layer: the
## grid centred, then panned, both in whole pixels, at a whole-number zoom.
## Fits the office on load, zooms one step per wheel notch or trackpad swipe
## around the cursor, pans by dragging, and never pans past the office edge.
## An orthographic camera at the projection's angle, moved in its own plane
## and scaled so that an iso pixel is `zoom` viewport pixels.

signal view_changed(zoom: int, offset: Vector2i)

const ZOOM_MIN := 1
const ZOOM_MAX := 4
## The current client's pan button. The left button stays free for selection.
const PAN_BUTTONS := MOUSE_BUTTON_MASK_MIDDLE
## Wheel events closer together than this are one gesture and zoom one step:
## the web export turns every DOM wheel event into a wheel press, and a
## trackpad swipe sends dozens of them.
const WHEEL_GESTURE_GAP_MS := 150
## The same gap in frames at 60 Hz, which must also pass before a wheel event
## starts a new gesture. The browser hands wheel events to the page only
## between frames, so below 60 fps the events of one swipe arrive a frame or
## more apart, and a gap in milliseconds alone would zoom once per frame.
const WHEEL_GESTURE_GAP_FRAMES := 9
## Distance kept between the camera's planes and the nearest and farthest depth the office writes.
const DEPTH_CLEARANCE := 16.0

var zoom := ZOOM_MIN
var _world: OfficeWorld
## Distance of the camera from the plane through the world origin facing it.
var _distance := 0.0
## Viewport px the map is moved off its centred position, kept clamped.
var _pan := Vector2.ZERO
var _last_wheel_ms := -WHEEL_GESTURE_GAP_MS
var _last_wheel_frame := -WHEEL_GESTURE_GAP_FRAMES


func attach(world: OfficeWorld) -> void:
	_world = world
	var span := world.depth_span()
	projection = PROJECTION_ORTHOGONAL
	keep_aspect = KEEP_HEIGHT
	_distance = span.y + DEPTH_CLEARANCE
	near = DEPTH_CLEARANCE / 2
	far = _distance - span.x + DEPTH_CLEARANCE
	fit()


## The largest whole zoom at which the whole office shows, centred.
func fit() -> void:
	var canvas := _canvas_size()
	var office := _world.view_rect.size
	zoom = clampi(floori(minf(canvas.x / office.x, canvas.y / office.y)), ZOOM_MIN, ZOOM_MAX)
	var center := _world.view_rect.get_center()
	_pan = _clamped(canvas / 2 - center * zoom - _base(zoom))
	_apply()


func _unhandled_input(event: InputEvent) -> void:
	if _world == null:
		return
	if event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			_wheel_at(1, event.position)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			_wheel_at(-1, event.position)
	elif event is InputEventMouseMotion and event.button_mask & PAN_BUTTONS:
		_pan = _clamped(_pan + event.relative)
		_apply()


## Zooms one step on the first wheel event of a gesture.
func _wheel_at(step: int, anchor: Vector2) -> void:
	var now := Time.get_ticks_msec()
	var frame := Engine.get_process_frames()
	var starts_gesture := (
		now - _last_wheel_ms >= WHEEL_GESTURE_GAP_MS
		and frame - _last_wheel_frame >= WHEEL_GESTURE_GAP_FRAMES
	)
	_last_wheel_ms = now
	_last_wheel_frame = frame
	if starts_gesture:
		_zoom_at(zoom + step, anchor)


## Changes the zoom keeping the office point under `anchor` where it is.
func _zoom_at(next_zoom: int, anchor: Vector2) -> void:
	next_zoom = clampi(next_zoom, ZOOM_MIN, ZOOM_MAX)
	if next_zoom == zoom:
		return
	var point := (anchor - Vector2(_offset())) / zoom
	zoom = next_zoom
	_pan = _clamped(anchor - point * zoom - _base(zoom))
	_apply()


## Puts the office's iso origin on viewport pixel `_offset()` at `zoom`.
func _apply() -> void:
	var offset := _offset()
	var canvas := _canvas_size()
	var px_per_unit := zoom * IsoProjection.SCREEN_PX_PER_UNIT
	size = canvas.y / px_per_unit
	var centre_from_origin := Vector2(canvas.x / 2 - offset.x, offset.y - canvas.y / 2) / px_per_unit
	transform = Transform3D(
		IsoProjection.CAMERA_BASIS,
		IsoProjection.CAMERA_BASIS * Vector3(centre_from_origin.x, centre_from_origin.y, _distance))
	view_changed.emit(zoom, offset)


func _canvas_size() -> Vector2:
	return get_viewport().get_visible_rect().size


## Where the office's iso origin lands at this zoom with the grid centred.
func _base(at_zoom: int) -> Vector2:
	var canvas := _canvas_size()
	var center := _world.grid_rect.get_center()
	return Vector2(floorf(canvas.x / 2 - center.x * at_zoom), floorf(canvas.y / 2 - center.y * at_zoom))


func _offset() -> Vector2i:
	var base := _base(zoom)
	# Rounded half up, as JavaScript's Math.round does, so a pan lands on the same pixel as in the current client.
	return Vector2i(int(base.x + floorf(_pan.x + 0.5)), int(base.y + floorf(_pan.y + 0.5)))


## A pan that keeps the office inside the viewport: an axis larger than the
## viewport scrolls up to the office edge, a smaller one is centred.
func _clamped(pan: Vector2) -> Vector2:
	var canvas := _canvas_size()
	var base := _base(zoom)
	var view := _world.view_rect
	return Vector2(
		_clamp_axis(pan.x, canvas.x, base.x, view.position.x, view.end.x),
		_clamp_axis(pan.y, canvas.y, base.y, view.position.y, view.end.y))


func _clamp_axis(pan: float, canvas: float, base: float, view_start: float, view_end: float) -> float:
	var lowest := canvas - view_end * zoom - base
	var highest := -view_start * zoom - base
	if lowest > highest:
		return (lowest + highest) / 2
	return clampf(pan, lowest, highest)
