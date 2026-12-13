extends Node3D

## The 3D office's foundation: the room shell Blender generated from the
## office manifest and the default layout, the first desk where that layout
## puts it, and one worker walking an octagon on the free floor nearest the
## desk, a leg in each of the eight directions with a pause at every corner.
## Lit for the WebGL2 renderer: flat Lambert materials, one soft sun, a flat
## ambient colour and the occlusion baked into the models, no post-process.
## Not the office the server reports yet: no live layout, no agents.

# Measured by the 3D scene's screenshot script: the first frame with the office on screen.
const READY_MARK := "terrarium:office3d-ready"
# Read by the 3D scene's screenshot script: the zoom, the origin's pixel, the worker's and the desk's,
# how long each model took to load, the facings the worker walked and idled in, and its fastest turn.
const VIEW_HOOK := "__terrariumOffice3d"

const ROOM_MODEL := "res://models/room.glb"
const DESK_MODEL := "res://models/desk.glb"
const CHARACTER_MODEL := "res://models/character.glb"
const DESK_SPOT := "DeskSpot"
const WALK_AREA := "WalkArea"

## The octagon: two tiles in each grid direction, turning an eighth each leg,
## from the start tile, CORNER_OFFSET from the walk area's centre tile.
const LEG_TILES := 2
const LEG_DIRECTIONS: Array[Vector2i] = [
	Vector2i(1, 0), Vector2i(1, 1), Vector2i(0, 1), Vector2i(-1, 1),
	Vector2i(-1, 0), Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1),
]
const CORNER_OFFSET := Vector2i(-1, -3)
const PAUSE_SEC := 1.0

## The sun comes from the viewer's front left, high, so tops are brightest,
## faces turned to +row mid and faces turned to +col darkest, as in the 2D art.
## It casts no shadow: the occlusion baked into the models and the worker's
## contact shadow do that work. In Godot 4.7.2's Compatibility renderer a
## shadowed directional light is added twice once the ambient light is not
## black, which doubled the office's brightness in the web export.
const SUN_ELEVATION_DEG := 64.0
const SUN_FROM := Vector2(0.5, 0.87)
const SUN_ENERGY := 0.6
const AMBIENT_COLOR := Color("#e8eef8")
const AMBIENT_ENERGY := 0.5
const CLEAR_COLOR := Color(0.0784314, 0.0862745, 0.109804)

var _character: Character3D
var _desk: Node3D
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
	_add_lighting()
	var room := _load_model(ROOM_MODEL)
	_desk = _load_model(DESK_MODEL)
	var worker := _load_model(CHARACTER_MODEL)
	if room == null or _desk == null or worker == null:
		return
	add_child(room)
	_desk.transform = _marker(room, DESK_SPOT).global_transform
	add_child(_desk)
	var centre := _marker(room, WALK_AREA).global_position
	_character = Character3D.new(worker, Vector2i(floori(centre.x), floori(centre.z)) + CORNER_OFFSET)
	add_child(_character)
	_character.arrived.connect(_on_corner)
	_camera.fit(_corners(room))
	_walk_leg()
	await RenderingServer.frame_post_draw
	if OS.has_feature("web"):
		JavaScriptBridge.eval("performance.mark('%s')" % READY_MARK)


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
	var desk := _camera.frame_point(_desk.position)
	var view := {
		"zoom": _camera.zoom,
		"originX": _camera.origin_px.x,
		"originY": _camera.origin_px.y,
		"workerX": worker.x,
		"workerY": worker.y,
		"deskX": desk.x,
		"deskY": desk.y,
		"modelLoadMs": _model_load_ms,
		"facingsWalked": _facings_walked.size(),
		"facingsIdled": _facings_idled.size(),
		"maxTurnDegPerSec": _max_turn_deg_per_sec,
	}
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])


func _load_model(path: String) -> Node3D:
	var started := Time.get_ticks_usec()
	var model := GltfModel.instantiate(path)
	_model_load_ms[path.get_file()] = (Time.get_ticks_usec() - started) / 1000.0
	return model


func _add_lighting() -> void:
	var sun := DirectionalLight3D.new()
	var elevation := deg_to_rad(SUN_ELEVATION_DEG)
	var toward_sun := Vector3(SUN_FROM.x, 0.0, SUN_FROM.y).normalized() * cos(elevation) + Vector3.UP * sin(elevation)
	sun.basis = Basis.looking_at(-toward_sun)
	sun.light_energy = SUN_ENERGY
	add_child(sun)
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = CLEAR_COLOR
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = AMBIENT_COLOR
	environment.ambient_light_energy = AMBIENT_ENERGY
	environment.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var world := WorldEnvironment.new()
	world.environment = environment
	add_child(world)


func _walk_leg() -> void:
	var direction := LEG_DIRECTIONS[_leg]
	var route: Array[Vector2i] = []
	for step in range(1, LEG_TILES + 1):
		route.append(_character.tile + direction * step)
	_character.walk(route)
	_facings_walked[direction] = true


func _on_corner() -> void:
	_facings_idled[LEG_DIRECTIONS[_leg]] = true
	_leg = (_leg + 1) % LEG_DIRECTIONS.size()
	await get_tree().create_timer(PAUSE_SEC).timeout
	_walk_leg()


static func _marker(room: Node3D, marker_name: String) -> Node3D:
	return room.find_child(marker_name, true, false) as Node3D


## Every corner of every mesh's bounds, so the camera fits the whole room.
static func _corners(room: Node3D) -> PackedVector3Array:
	var corners := PackedVector3Array()
	for mesh: MeshInstance3D in room.find_children("*", "MeshInstance3D", true, false):
		var box := mesh.global_transform * mesh.get_aabb()
		for index in 8:
			corners.append(box.get_endpoint(index))
	return corners
