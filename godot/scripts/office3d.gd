extends Node3D

## The 3D office: the room Blender generated from the office manifest and the
## default layout (the shell and every furniture item at its cell and
## orientation), a worker seated on every seat of that layout, and one worker
## walking an octagon on free floor, a step in each of the eight directions
## with a pause at every corner. Not the office the server reports yet: no
## live layout, no agents.

# Measured by the 3D scene's screenshot script: the first frame with the office on screen.
const READY_MARK := "terrarium:office3d-ready"
# Read by the 3D scene's screenshot script every frame: the zoom, the origin's pixel, the
# worker's, the facings it walked and idled in, and its fastest turn.
const VIEW_HOOK := "__terrariumOffice3d"
# Read by the 3D scene's screenshot script once the office is drawn: what it holds and what
# drawing it costs.
const SCENE_HOOK := "__terrariumOffice3dScene"

const ROOM_MODEL := "res://models/room.glb"
const CHARACTER_MODEL := "res://models/character.glb"
const FURNITURE_GROUP := "Furniture"
const SEATS_GROUP := "Seats"
const WALK_START := "WalkStart"

## The octagon: a step in each grid direction, turning an eighth each leg.
const LEG_DIRECTIONS: Array[Vector2i] = [
	Vector2i(1, 0), Vector2i(1, 1), Vector2i(0, 1), Vector2i(-1, 1),
	Vector2i(-1, 0), Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1),
]
const PAUSE_SEC := 1.0

var _character: Character3D
var _sitters: Array[Character3D] = []
var _leg := 0
## Milliseconds each model took to read and build, by file.
var _model_load_ms := {}
var _facings_walked := {}
var _facings_idled := {}
var _last_yaw := 0.0
## The fastest the worker's facing turned between two frames, in degrees a second.
var _max_turn_deg_per_sec := 0.0

@onready var _camera: OfficeCamera3D = $Camera


func _init() -> void:
	# After the worker's own step in each frame, so the turn measured is that frame's.
	process_priority = 1


func _ready() -> void:
	var room := _load_model(ROOM_MODEL)
	var worker := _load_model(CHARACTER_MODEL)
	if room == null or worker == null:
		return
	add_child(room)
	var toward_sun := OfficeLight3D.toward_sun(room)
	OfficeLight3D.light(self, toward_sun)
	for seat: Node3D in room.find_child(SEATS_GROUP, true, false).get_children():
		var sitter := Character3D.new(worker.duplicate(), toward_sun)
		sitter.name = seat.name
		add_child(sitter)
		sitter.sit_on(seat.global_transform)
		_sitters.append(sitter)
	var start := room.find_child(WALK_START, true, false) as Node3D
	_character = Character3D.new(worker, toward_sun)
	_character.stand_on(Vector2i(floori(start.position.x), floori(start.position.z)))
	add_child(_character)
	_character.arrived.connect(_on_corner)
	_camera.fit_model(room)
	_walk_leg()
	await RenderingServer.frame_post_draw
	if not OS.has_feature("web"):
		return
	JavaScriptBridge.eval("performance.mark('%s')" % READY_MARK)
	await RenderingServer.frame_post_draw
	JavaScriptBridge.eval("window.%s = %s" % [SCENE_HOOK, JSON.stringify(_scene_report(room))])


func _process(delta: float) -> void:
	if _character == null:
		return
	var yaw := _character.rotation.y
	if delta > 0.0:
		_max_turn_deg_per_sec = maxf(_max_turn_deg_per_sec, rad_to_deg(absf(angle_difference(_last_yaw, yaw))) / delta)
	_last_yaw = yaw
	if not OS.has_feature("web"):
		return
	var worker := _camera.frame_point(_character.position)
	var view := {
		"zoom": _camera.zoom,
		"originX": _camera.origin_px.x,
		"originY": _camera.origin_px.y,
		"workerX": worker.x,
		"workerY": worker.y,
		"facingsWalked": _facings_walked.size(),
		"facingsIdled": _facings_idled.size(),
		"maxTurnDegPerSec": _max_turn_deg_per_sec,
	}
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])


## The furniture items drawn (where each stands, which way it faces, its triangles), the
## sitters (their seat, where they sit and which way they face, their clip), and the cost
## of the frame just drawn.
func _scene_report(room: Node3D) -> Dictionary:
	var furniture := {}
	for item: MeshInstance3D in room.find_child(FURNITURE_GROUP, true, false).get_children():
		furniture[str(item.name)] = {
			"x": item.position.x,
			"z": item.position.z,
			"yawDeg": rad_to_deg(item.rotation.y),
			"triangles": _triangles(item.mesh),
		}
	var sitters := []
	for sitter in _sitters:
		sitters.append({
			"seat": str(sitter.name),
			"x": sitter.position.x,
			"y": sitter.position.y,
			"z": sitter.position.z,
			"yawDeg": rad_to_deg(sitter.rotation.y),
			"clip": sitter.current_clip(),
		})
	return {
		"furniture": furniture,
		"sitters": sitters,
		"modelLoadMs": _model_load_ms,
		"frameTriangles": Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME),
		"frameDrawCalls": Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME),
		"frameObjects": Performance.get_monitor(Performance.RENDER_TOTAL_OBJECTS_IN_FRAME),
	}


func _load_model(path: String) -> Node3D:
	var started := Time.get_ticks_usec()
	var model := GltfModel.instantiate(path)
	_model_load_ms[path.get_file()] = (Time.get_ticks_usec() - started) / 1000.0
	return model


func _walk_leg() -> void:
	var direction := LEG_DIRECTIONS[_leg]
	var route: Array[Vector2i] = [_character.tile + direction]
	_character.walk(route)
	_facings_walked[direction] = true


func _on_corner() -> void:
	_facings_idled[LEG_DIRECTIONS[_leg]] = true
	_leg = (_leg + 1) % LEG_DIRECTIONS.size()
	await get_tree().create_timer(PAUSE_SEC).timeout
	_walk_leg()


static func _triangles(mesh: Mesh) -> int:
	var total := 0
	for surface in mesh.get_surface_count():
		var arrays := mesh.surface_get_arrays(surface)
		var indices := arrays[Mesh.ARRAY_INDEX] as PackedInt32Array
		total += (indices.size() if not indices.is_empty() else (arrays[Mesh.ARRAY_VERTEX] as PackedVector3Array).size()) / 3
	return total
