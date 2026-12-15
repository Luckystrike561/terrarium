extends Node3D

## The 3D office in direction B: the room Blender generated from the office
## manifest and the default layout, every furniture item that layout places
## at its cell, in its orientation and state, a worker typing on every seat
## (at a PC, a laptop on the table, or a laptop on the lap, as the room's
## seat marker says), and one more walking the octagon of free floor the
## room's WalkStart marker gives, a leg in each of the eight directions
## with a pause at every corner. Lit by OfficeLight3D. Not the office the
## server reports yet: no live layout, no agents.
##
## Every worker draws the one character mesh, in one of its outfits in
## turn. With `--capture=<png>` (a desktop run, hosted in a viewport of the
## size the image should be, as style_b/office_view.tscn does) every clip is
## frozen at a fixed moment and the frame saved, and the run quits.

# Measured by the 3D scene's check: the first frame with the office on screen.
const READY_MARK := "terrarium:office3d-ready"
# Read by the 3D scene's check every frame: the zoom, the origin's pixel, the
# walker's pixel, the facings it walked and idled in and its fastest turn.
const VIEW_HOOK := "__terrariumOffice3d"
# Read by the 3D scene's check once: what the office holds and where it sits on screen.
const SCENE_HOOK := "__terrariumOffice3dScene"

const ROOM_MODEL := "res://models/room.glb"
const FURNITURE_MODEL := "res://models/furniture.glb"
const CHARACTER_MODEL := "res://models/character.glb"

const PAUSE_SEC := 1.0
## How far into its typing clip each sitter starts, by seat index, so the
## office does not type in step: a golden-ratio stride through the clip.
const TYPE_PHASE_STEP := 0.618034
const TYPE_CLIP_SEC := 1.2
## The state a PC shows while someone types at it, as the current client turns on what an agent at work faces.
const WORKING_STATE := "on"

var _room: OfficeRoom3D
var _sitters: Array[Character3D] = []
var _walker: Character3D
var _leg_tiles := 1
## The grid step of each leg in turn, as Blender checked the floor along them.
var _legs: Array[Vector2i] = []
var _leg := 0
## Milliseconds each model took to read and build, by file.
var _model_load_ms := {}
var _facings_walked := {}
var _facings_idled := {}
var _last_yaw := 0.0
## The fastest the walker's facing turned between two frames, in degrees a second.
var _max_turn_deg_per_sec := 0.0
var _capture := ""

@onready var _camera: OfficeCamera3D = $Camera


func _init() -> void:
	# After the walker's own step in each frame, so the turn measured is that frame's.
	process_priority = 1


func _ready() -> void:
	_capture = SceneCapture3D.path()
	_render_at_window_density()
	OfficeLight3D.add_to(self)
	var fetch_started := Time.get_ticks_usec()
	if not await GltfModel.fetch(self, [FURNITURE_MODEL, ROOM_MODEL, CHARACTER_MODEL]):
		return
	_model_load_ms["fetch"] = (Time.get_ticks_usec() - fetch_started) / 1000.0
	var started := Time.get_ticks_usec()
	var library := FurnitureLibrary3D.open(FURNITURE_MODEL)
	_note_load(FURNITURE_MODEL, started)
	if library == null:
		return
	started = Time.get_ticks_usec()
	_room = OfficeRoom3D.open(ROOM_MODEL, library)
	_note_load(ROOM_MODEL, started)
	if _room == null:
		return
	add_child(_room)
	started = Time.get_ticks_usec()
	var worker := GltfModel.instantiate(CHARACTER_MODEL)
	_note_load(CHARACTER_MODEL, started)
	if worker == null:
		return
	if _room.walk_start.is_empty():
		push_error("[Godot] %s has no WalkStart marker" % ROOM_MODEL)
		worker.free()
		return
	var outfits := Character3D.outfits_of(worker)
	for index in _room.seats.size():
		var seat := _room.seats[index]
		var sitter := Character3D.new(worker.duplicate() as Node3D, seat.tile)
		add_child(sitter)
		if not outfits.is_empty():
			sitter.dress(outfits[index % outfits.size()])
		sitter.sit(seat.transform, seat.clip, fmod(index * TYPE_PHASE_STEP, 1.0) * TYPE_CLIP_SEC)
		if not seat.keyboard.is_empty():
			_room.show_state(seat.keyboard, WORKING_STATE)
		_sitters.append(sitter)
	_leg_tiles = int(_room.walk_start.leg_tiles)
	for leg: Array in _room.walk_start.legs:
		_legs.append(Vector2i(int(leg[0]), int(leg[1])))
	_walker = Character3D.new(worker, Vector2i(int(_room.walk_start.col), int(_room.walk_start.row)))
	add_child(_walker)
	_walker.arrived.connect(_on_corner)
	_camera.fit(SceneStats3D.corners(_room))
	_walk_leg()
	if not _capture.is_empty():
		_freeze()
		await SceneCapture3D.save(get_viewport(), _capture)
		return
	await RenderingServer.frame_post_draw
	if OS.has_feature("web"):
		JavaScriptBridge.eval("performance.mark('%s')" % READY_MARK)
		_publish_scene(library)


func _process(delta: float) -> void:
	if _walker == null:
		return
	var yaw := _walker.facing_yaw()
	if delta > 0.0:
		_max_turn_deg_per_sec = maxf(_max_turn_deg_per_sec, rad_to_deg(absf(angle_difference(_last_yaw, yaw))) / delta)
	_last_yaw = yaw
	if not OS.has_feature("web"):
		return
	var walker := _camera.frame_point(_walker.position)
	var view := {
		"zoom": _camera.zoom,
		"originX": _camera.origin_px.x,
		"originY": _camera.origin_px.y,
		"walkerX": walker.x,
		"walkerY": walker.y,
		"facingsWalked": _facings_walked.size(),
		"facingsIdled": _facings_idled.size(),
		"maxTurnDegPerSec": _max_turn_deg_per_sec,
	}
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])


func _publish_scene(library: FurnitureLibrary3D) -> void:
	var placements := []
	for index in _room.placements.size():
		var placement: Dictionary = _room.placements[index].duplicate()
		placement["yawDeg"] = rad_to_deg(_room.models[index].basis.get_euler().y)
		placements.append(placement)
	var seats := []
	for index in _room.seats.size():
		var seat := _room.seats[index]
		var sitter := _sitters[index]
		seats.append({
			"id": seat.id,
			"col": seat.tile.x,
			"row": seat.tile.y,
			"facing": seat.facing,
			"pose": seat.pose,
			"clip": sitter.current_clip(),
			"rootHeight": seat.transform.origin.y,
			"yawDeg": rad_to_deg(seat.transform.basis.get_euler().y),
			"seated": sitter.position.is_equal_approx(seat.transform.origin),
			"laptop": _room.props.has(seat.id),
		})
	var scene := {
		"placements": placements,
		"seats": seats,
		"sitters": _sitters.size(),
		"libraryItems": library.item_ids(),
		"librarySeatHeights": library.seat_heights(),
		"modelLoadMs": _model_load_ms,
		"triangles": SceneStats3D.triangles(self),
		"characterTriangles": SceneStats3D.triangles(_walker),
		"frameBounds": SceneStats3D.frame_bounds(_camera, SceneStats3D.corners(_room)),
	}
	JavaScriptBridge.eval("window.%s = %s" % [SCENE_HOOK, JSON.stringify(scene)])


## Draws the office at the window's own resolution with 4x MSAA, as direction
## B's reference render is, instead of the 2D office's pixel-exact 640 x 360
## frame scaled up: the frame stays 640 x 360 for the camera and the check, but
## only canvas items are scaled to the window, by any factor, so the 3D scene
## is rasterised at the window's pixels. A host viewport, as the desktop
## capture's render target, keeps its own size and MSAA.
func _render_at_window_density() -> void:
	var window := get_viewport() as Window
	if window == null:
		return
	window.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	window.content_scale_stretch = Window.CONTENT_SCALE_STRETCH_FRACTIONAL
	window.msaa_3d = Viewport.MSAA_4X


func _note_load(path: String, started_usec: int) -> void:
	_model_load_ms[path.get_file()] = (Time.get_ticks_usec() - started_usec) / 1000.0


## Stops every clip and the walk where they are, for a capture.
func _freeze() -> void:
	for sitter in _sitters:
		sitter.freeze()
	_walker.freeze()
	_walker.set_process(false)
	set_process(false)


func _walk_leg() -> void:
	var direction := _legs[_leg]
	var route: Array[Vector2i] = []
	for step in range(1, _leg_tiles + 1):
		route.append(_walker.tile + direction * step)
	_walker.walk(route)
	_facings_walked[direction] = true


func _on_corner() -> void:
	_facings_idled[_legs[_leg]] = true
	_leg = (_leg + 1) % _legs.size()
	await get_tree().create_timer(PAUSE_SEC).timeout
	_walk_leg()
