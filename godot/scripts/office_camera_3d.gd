class_name OfficeCamera3D
extends Camera3D

## The 3D office's orthographic camera, on the office manifest's projection:
## azimuth 45 degrees and elevation 30, so a floor tile is a 32 x 16 diamond
## at zoom 1 and a 96 x 48 one at zoom 3, and a unit of height spans
## cos(30) * 32 / sqrt(2) = 19.6 px at zoom 1. A unit square seen from
## elevation e is sin(e) times as tall as it is wide, and only sin(30) is
## 1/2: 26.565 degrees is the slope of the diamond's edges on screen, not the
## elevation. The world origin always sits on a pixel corner, so every tile
## corner does too at a whole zoom. Zooms one whole step per wheel gesture
## around the cursor. An office too large for zoom 1, once it has opened
## extra rooms, is fitted at the zoom under 1 that frames it whole, and the
## wheel steps from there to zoom 1 and back.

signal view_changed(zoom: float, origin_px: Vector2i)

const AZIMUTH_DEG := 45.0
const ELEVATION_DEG := 30.0
const TILE_WIDTH_PX := 32
const ZOOM_MIN := 1
const ZOOM_MAX := 4
## How far back along the view axis the camera sits from the world origin until
## `fit` measures the office, and the room it leaves before the nearest point
## and after the farthest once it has.
const DEFAULT_DEPTH_UNITS := 40.0
const DEPTH_MARGIN_UNITS := 1.0
## Wheel events closer together than this are one gesture and zoom one step,
## as the 2D office's camera counts them.
const WHEEL_GESTURE_GAP_MS := 150
## Frame px an office fitted under zoom 1 keeps clear on every side, where a
## whole zoom leaves what its rounding down spares.
const FIT_MARGIN_PX := 12.0

var zoom := float(ZOOM_MIN)
var elevation_deg := ELEVATION_DEG
## Frame px, from the frame's top-left corner, the world origin sits on.
var origin_px := Vector2i.ZERO
var _last_wheel_ms := -WHEEL_GESTURE_GAP_MS
var _depth_units := DEFAULT_DEPTH_UNITS
## The zoom the wheel stops at going out: the fitted zoom when it is under ZOOM_MIN.
var _zoom_floor := float(ZOOM_MIN)


func _init() -> void:
	projection = PROJECTION_ORTHOGONAL
	keep_aspect = KEEP_HEIGHT
	near = 0.1
	far = 2 * DEFAULT_DEPTH_UNITS


## Frame px per world unit on the image plane.
func px_per_unit() -> float:
	return TILE_WIDTH_PX * zoom / sqrt(2.0)


## The whole factor sprites drawn over the office are scaled by: the zoom,
## and never under 1, so pixel art is never shrunk.
func sprite_scale() -> int:
	return maxi(ZOOM_MIN, floori(zoom))


## Where a world point lands, in frame px from the frame's top-left corner.
func frame_point(world: Vector3) -> Vector2:
	var view := view_basis()
	return Vector2(origin_px) + Vector2(world.dot(view.x), -world.dot(view.y)) * px_per_unit()


func view_basis() -> Basis:
	return Basis.from_euler(Vector3(deg_to_rad(-elevation_deg), deg_to_rad(AZIMUTH_DEG), 0.0))


func set_view(next_zoom: float, next_origin_px: Vector2i) -> void:
	zoom = clampf(next_zoom, _zoom_floor, ZOOM_MAX)
	origin_px = next_origin_px
	var frame := _frame_size()
	var px := px_per_unit()
	var view := view_basis()
	size = frame.y / px
	var right := view.x * (frame.x / 2.0 - origin_px.x) / px
	var up := view.y * (origin_px.y - frame.y / 2.0) / px
	transform = Transform3D(view, right + up + view.z * _depth_units)
	view_changed.emit(zoom, origin_px)


## The largest whole zoom at which every point shows, centred, with the near
## and far planes just outside the nearest and farthest point, so an office of
## any size is neither clipped nor behind the camera. Points that do not fit
## at zoom 1 are fitted at the zoom under it that frames them whole, keeping
## FIT_MARGIN_PX clear.
func fit(points: PackedVector3Array) -> void:
	zoom = ZOOM_MIN
	_zoom_floor = ZOOM_MIN
	origin_px = Vector2i.ZERO
	var back := view_basis().z
	var bounds := Rect2(frame_point(points[0]), Vector2.ZERO)
	var nearest := points[0].dot(back)
	var farthest := nearest
	for point in points:
		bounds = bounds.expand(frame_point(point))
		nearest = maxf(nearest, point.dot(back))
		farthest = minf(farthest, point.dot(back))
	_depth_units = nearest + DEPTH_MARGIN_UNITS
	near = DEPTH_MARGIN_UNITS / 2
	far = nearest - farthest + 2 * DEPTH_MARGIN_UNITS
	var frame := _frame_size()
	var fitted := float(clampi(floori(minf(frame.x / bounds.size.x, frame.y / bounds.size.y)), ZOOM_MIN, ZOOM_MAX))
	if bounds.size.x > frame.x or bounds.size.y > frame.y:
		var inside := frame - Vector2.ONE * 2.0 * FIT_MARGIN_PX
		fitted = minf(inside.x / bounds.size.x, inside.y / bounds.size.y)
		_zoom_floor = fitted
	set_view(fitted, Vector2i((frame / 2 - bounds.get_center() * fitted).round()))


func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventMouseButton and event.pressed):
		return
	if event.button_index == MOUSE_BUTTON_WHEEL_UP:
		_wheel_at(1, event.position)
	elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
		_wheel_at(-1, event.position)


func _wheel_at(step: int, anchor: Vector2) -> void:
	var now := Time.get_ticks_msec()
	var starts_gesture := now - _last_wheel_ms >= WHEEL_GESTURE_GAP_MS
	_last_wheel_ms = now
	var next_zoom := _zoom_after(step)
	if not starts_gesture or next_zoom == zoom:
		return
	var point := (anchor - Vector2(origin_px)) / zoom
	set_view(next_zoom, Vector2i((anchor - point * next_zoom).round()))


## The zoom one wheel step in (`step` 1) or out (-1) leads to: whole steps,
## and the fitted zoom under ZOOM_MIN below them when the office needs one.
func _zoom_after(step: int) -> float:
	if step > 0:
		return float(ZOOM_MIN) if zoom < ZOOM_MIN else minf(zoom + 1, ZOOM_MAX)
	return _zoom_floor if zoom <= ZOOM_MIN else zoom - 1


func _frame_size() -> Vector2:
	return get_viewport().get_visible_rect().size
