extends Node3D

## The occlusion check: a worker standing beside furniture, seated on it and
## walking around a desk, drawn through the office's camera and depth buffer
## with nothing ordered by hand. Each case is drawn three times: as the office
## draws it, the worker alone in a flat colour, and the worker with the
## furniture in flat colours that tell, for every pixel the furniture covers,
## whether it is the item's seat or anything lower, or what rises above the
## seat (its back and arms), and whether that part is nearer the camera than
## the worker's root or farther. The check reads who covers whom from those
## pixels alone.
##
## The cases, every one at the same zoom around the same point:
## - standing diagonally behind and in front of every seat of every seat item
##   that has a back, in every orientation.
## - seated on every seat of every seat item, in every orientation.
## - walking around a desk with a PC on it, a tenth of a tile a step.
## - fading, half dissolved, where it stood whole in front of a task chair.
## - the walk's first step again, the view moved by whole pixels.

# Read by the 3D scene's check once every case is drawn: the flat colours,
# the cases' count and what in the scene could order its drawing.
const VIEW_HOOK := "__terrariumOcclusionCheck3d"
# Each case as it is drawn, its renders as base64 PNGs, appended in order.
const CASES_HOOK := "__terrariumOcclusionCases3d"
const FURNITURE_MODEL := "res://models/furniture.glb"
const CHARACTER_MODEL := "res://models/character.glb"

const ZOOM := 3
## Where the world origin, which every case is built around, sits in the frame.
const ORIGIN_PX := Vector2i(320, 220)
const ORIENTATION_YAW_DEG := {"front": 0.0, "right": 90.0, "back": 180.0, "left": -90.0}
## An item with no orientation stands as its model faces.
const UNTURNED := ""
## Higher than this above the seat is the item's back or arms, not its seat.
const SEAT_BAND_M := 0.01
## A seat band no item reaches: everything of a desk and a PC counts as below a seat.
const NO_SEAT_M := 1000.0
## One tile diagonally toward the camera's side: the camera sees a point
## straight beyond another this far behind it.
const TOWARD_CAMERA := Vector3(1.0, 0.0, 1.0)
## A standing worker faces the camera's side, the grid step (1, 1).
const FACING_CAMERA_YAW := PI / 4.0
const DESK_ITEM := "DESK"
const SCREEN_ITEM := "PC"
## The PC stands on the desk's left tile.
const SCREEN_ON_DESK := Vector3(-0.5, 0.0, 0.0)
## The desk walk, tile centre to tile centre around the desk at the origin:
## from diagonally behind the PC, along the desk's back, down its right end
## and in front of it.
const WALK_ROUTE: Array[Vector2] = [Vector2(-1.5, -1.0), Vector2(1.5, -1.0), Vector2(1.5, 1.0), Vector2(0.5, 1.0)]
const WALK_STEP_TILES := 0.1
const FADING_ITEM := "CUSHIONED_CHAIR"
const FADING_OPACITY := 0.5
const SHIFT_PX := Vector2i(5, 3)

const BACKGROUND_COLOR := Color.BLACK
const WORKER_COLOR := Color.WHITE
const SEAT_NEAR_COLOR := Color(1.0, 0.0, 0.0)
const SEAT_FAR_COLOR := Color(0.0, 1.0, 0.0)
const BACK_NEAR_COLOR := Color(0.0, 0.0, 1.0)
const BACK_FAR_COLOR := Color(1.0, 1.0, 0.0)
## The furniture in four flat colours: up to its seat band or above it,
## nearer the camera than the worker's root or farther. Unshaded, so each
## comes out exactly as it is.
const FLAT_SHADER := """
shader_type spatial;
render_mode unshaded, %s;

uniform float seat_top;
uniform vec3 root;
uniform vec3 toward_camera;
uniform vec3 seat_near : source_color;
uniform vec3 seat_far : source_color;
uniform vec3 back_near : source_color;
uniform vec3 back_far : source_color;

varying vec3 world_position;

void vertex() {
	world_position = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	bool is_near = dot(world_position - root, toward_camera) > 0.0;
	if (world_position.y > seat_top) {
		ALBEDO = is_near ? back_near : back_far;
	} else {
		ALBEDO = is_near ? seat_near : seat_far;
	}
}
"""
const CULL_MODES := {
	BaseMaterial3D.CULL_BACK: "cull_back",
	BaseMaterial3D.CULL_FRONT: "cull_front",
	BaseMaterial3D.CULL_DISABLED: "cull_disabled",
}

var _library: FurnitureLibrary3D
var _template: Node3D
var _outfit: Dictionary
var _flat_outfit: Dictionary
var _flat_environment := Environment.new()
## Cull mode → the flat material drawn in place of a furniture material culling that way.
var _flat_materials: Dictionary[int, ShaderMaterial] = {}
var _count := 0

@onready var _camera: OfficeCamera3D = $Camera


## The character template every worker is copied from stays out of the tree, so it is freed here.
func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE and _template != null:
		_template.free()


func _ready() -> void:
	OfficeLight3D.add_to(self)
	if not await GltfModel.fetch(self, [FURNITURE_MODEL, CHARACTER_MODEL]):
		return
	_library = FurnitureLibrary3D.open(FURNITURE_MODEL)
	_template = GltfModel.instantiate(CHARACTER_MODEL)
	if _library == null or _template == null:
		return
	_outfit = Character3D.outfits_of(_template)[0]
	_flat_outfit = _flattened(_outfit)
	_flat_environment.background_mode = Environment.BG_COLOR
	_flat_environment.background_color = BACKGROUND_COLOR
	for cull_mode in CULL_MODES:
		_flat_materials[cull_mode] = _flat_material(CULL_MODES[cull_mode])
	_camera.set_view(ZOOM, ORIGIN_PX)
	await _check_standing()
	await _check_seated()
	await _check_walk()
	var bypasses := await _check_fading()
	if OS.has_feature("web"):
		var view := {
			"zoom": _camera.zoom,
			"shiftPx": [SHIFT_PX.x, SHIFT_PX.y],
			"cases": _count,
			"colors": {
				"background": _rgb(BACKGROUND_COLOR),
				"worker": _rgb(WORKER_COLOR),
				"seatNear": _rgb(SEAT_NEAR_COLOR),
				"seatFar": _rgb(SEAT_FAR_COLOR),
				"backNear": _rgb(BACK_NEAR_COLOR),
				"backFar": _rgb(BACK_FAR_COLOR),
			},
			"depthBypasses": bypasses,
		}
		JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])


## A worker diagonally behind each seat of every seat item whose model rises
## above its seat, on the tile the camera sees straight beyond the seat's,
## and diagonally in front of it, in every orientation, facing the camera's
## side.
func _check_standing() -> void:
	for item_id in _seat_items():
		var info := _library.info(item_id)
		if not _has_back(info):
			continue
		for orientation in _orientations_of(item_id):
			var item := _placed(item_id, orientation, Vector3.ZERO)
			var tiles := _seat_tiles(item, info)
			for index in tiles.size():
				for is_farther in [true, false]:
					var worker := _standing(tiles[index] + (-TOWARD_CAMERA if is_farther else TOWARD_CAMERA), FACING_CAMERA_YAW, Character3D.IDLE)
					var subject := {
						"kind": "standing",
						"item": item_id,
						"orientation": orientation,
						"place": ("behind seat %d" if is_farther else "in front of seat %d") % index,
						"isFarther": is_farther,
					}
					await _check([item], worker, float(info.seat_m), subject)
					worker.free()
			item.free()


## A worker seated, playing `sit`, on every seat of every seat item in every
## orientation: one seat on each tile of its footprint, its root where the
## office roots its sitter.
func _check_seated() -> void:
	for item_id in _seat_items():
		var info := _library.info(item_id)
		var pull := float(info.get("seat_pull_m", 0.0))
		for orientation in _orientations_of(item_id):
			var item := _placed(item_id, orientation, Vector3.ZERO)
			var tiles := _seat_tiles(item, info)
			for index in tiles.size():
				var worker := _worker()
				worker.seat_at(Transform3D(item.basis, tiles[index] + item.basis.z * pull), OfficeLive3D.SIT)
				worker.freeze()
				var subject := {
					"kind": "seated",
					"item": item_id,
					"orientation": orientation,
					"place": "seat %d" % index,
					"hasBack": _has_back(info),
					"facesCamera": item.basis.z.dot(_camera.view_basis().z) > 0.0,
				}
				await _check([item], worker, float(info.seat_m), subject)
				worker.free()
			item.free()


## A worker walking around a desk with a PC on it, a step a tenth of a
## tile, its walk held at its first frame.
func _check_walk() -> void:
	var desk := _placed(DESK_ITEM, "front", Vector3.ZERO)
	var screen := _placed(SCREEN_ITEM, "front", SCREEN_ON_DESK + Vector3.UP * float(_library.info(DESK_ITEM).height_m))
	var points := _walk_points()
	for step in points.size():
		var worker := _standing(points[step].origin, points[step].basis.get_euler().y, Character3D.WALK)
		var subject := {"kind": "walk", "item": DESK_ITEM, "orientation": "front", "place": "step %d" % step, "step": step}
		await _check([desk, screen], worker, NO_SEAT_M, subject)
		if step == 0:
			_camera.set_view(ZOOM, ORIGIN_PX + SHIFT_PX)
			subject["kind"] = "shifted"
			await _check([desk, screen], worker, NO_SEAT_M, subject)
			_camera.set_view(ZOOM, ORIGIN_PX)
		worker.free()
	desk.free()
	screen.free()


## A worker diagonally in front of a task chair, where a standing case drew
## it whole, half dissolved, then what in the scene, the dissolving worker
## among it, could order its drawing.
func _check_fading() -> Dictionary:
	var info := _library.info(FADING_ITEM)
	var item := _placed(FADING_ITEM, "front", Vector3.ZERO)
	var worker := _standing(_seat_tiles(item, info)[0] + TOWARD_CAMERA, FACING_CAMERA_YAW, Character3D.IDLE)
	worker.opacity = FADING_OPACITY
	var subject := {"kind": "fading", "item": FADING_ITEM, "orientation": "front", "place": "in front of seat 0", "opacity": FADING_OPACITY}
	await _check([item], worker, float(info.seat_m), subject)
	var bypasses := SceneStats3D.depth_bypasses(self)
	worker.free()
	item.free()
	return bypasses


## Draws one case three times and appends it to the check's cases: as the
## office draws it, the worker alone in its flat colour, and every part of
## the case in flat colours, `seat_m` above the floor being the seat's top.
## The first frame after a worker is posed can still show its last pose, so
## it is let pass.
func _check(items: Array[Node3D], worker: Character3D, seat_m: float, subject: Dictionary) -> void:
	await RenderingServer.frame_post_draw
	var shaded := await _capture()
	for item in items:
		item.visible = false
	worker.dress(_flat_outfit)
	_camera.environment = _flat_environment
	var alone := await _capture()
	for item in items:
		item.visible = true
		_paint_flat(item)
	for material in _flat_materials.values():
		material.set_shader_parameter("seat_top", seat_m + SEAT_BAND_M)
		material.set_shader_parameter("root", worker.global_position)
		material.set_shader_parameter("toward_camera", _camera.view_basis().z)
	var flat := await _capture()
	for item in items:
		_paint_shaded(item)
	worker.dress(_outfit)
	_camera.environment = null
	if not OS.has_feature("web"):
		return
	var root_px := _camera.frame_point(worker.global_position)
	var published := subject.duplicate()
	published["rootPx"] = [root_px.x, root_px.y]
	published["shaded"] = shaded
	published["alone"] = alone
	published["flat"] = flat
	JavaScriptBridge.eval("(window.%s ??= []).push(%s)" % [CASES_HOOK, JSON.stringify(published)])
	_count += 1


func _capture() -> String:
	await RenderingServer.frame_post_draw
	return Marshalls.raw_to_base64(get_viewport().get_texture().get_image().save_png_to_buffer())


func _seat_items() -> Array:
	var items := _library.seat_heights().keys()
	items.sort()
	return items


static func _has_back(info: Dictionary) -> bool:
	return float(info.height_m) > float(info.seat_m) + SEAT_BAND_M


func _orientations_of(item_id: String) -> Array:
	var orientations: Array = _library.info(item_id).get("orientations", [])
	return orientations if not orientations.is_empty() else [UNTURNED]


## A copy of the item turned to `orientation`, its footprint's centre at `at`.
func _placed(item_id: String, orientation: String, at: Vector3) -> Node3D:
	var states: Array = _library.info(item_id).get("states", [])
	var item := _library.instantiate(item_id, states[0] if not states.is_empty() else "")
	item.transform = Transform3D(Basis(Vector3.UP, deg_to_rad(ORIENTATION_YAW_DEG.get(orientation, 0.0))), at)
	add_child(item)
	return item


## The centre of every tile of a placed item's footprint, each a seat's.
static func _seat_tiles(item: Node3D, info: Dictionary) -> Array[Vector3]:
	var footprint: Array = info.footprint
	var tiles: Array[Vector3] = []
	for col in int(footprint[0]):
		for row in int(footprint[1]):
			tiles.append(item.transform * Vector3(col + 0.5 - float(footprint[0]) / 2.0, 0.0, row + 0.5 - float(footprint[1]) / 2.0))
	return tiles


## A worker in the office's first outfit, as the office dresses it.
func _worker() -> Character3D:
	var worker := Character3D.new(_template.duplicate() as Node3D, Vector2i.ZERO)
	worker.dress(_outfit)
	add_child(worker)
	return worker


## A worker standing at `at` facing `yaw`, holding `clip` at its first frame.
func _standing(at: Vector3, yaw: float, clip: String) -> Character3D:
	var worker := _worker()
	worker.transform = Transform3D(Basis(Vector3.UP, yaw), at)
	worker.play(clip, 0.0)
	worker.freeze()
	return worker


## Every point of the desk walk a step apart, turned along the walk.
static func _walk_points() -> Array[Transform3D]:
	var points: Array[Transform3D] = []
	for leg in WALK_ROUTE.size() - 1:
		var from := WALK_ROUTE[leg]
		var to := WALK_ROUTE[leg + 1]
		var steps := roundi(from.distance_to(to) / WALK_STEP_TILES)
		var direction := (to - from).normalized()
		var yaw := Character3D.facing_of(Vector2i(roundi(direction.x), roundi(direction.y)))
		var is_last_leg := leg == WALK_ROUTE.size() - 2
		for step in (steps + 1 if is_last_leg else steps):
			var point := from.lerp(to, float(step) / steps)
			points.append(Transform3D(Basis(Vector3.UP, yaw), Vector3(point.x, 0.0, point.y)))
	return points


func _paint_flat(item: Node3D) -> void:
	for mesh_instance: MeshInstance3D in item.find_children("*", "MeshInstance3D", true, false):
		for surface in mesh_instance.mesh.get_surface_count():
			var material := mesh_instance.mesh.surface_get_material(surface) as BaseMaterial3D
			var cull_mode := material.cull_mode if material != null else BaseMaterial3D.CULL_BACK
			mesh_instance.set_surface_override_material(surface, _flat_materials[cull_mode])


static func _paint_shaded(item: Node3D) -> void:
	for mesh_instance: MeshInstance3D in item.find_children("*", "MeshInstance3D", true, false):
		for surface in mesh_instance.mesh.get_surface_count():
			mesh_instance.set_surface_override_material(surface, null)


static func _flat_material(cull_mode: String) -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = FLAT_SHADER % cull_mode
	var material := ShaderMaterial.new()
	material.shader = shader
	material.set_shader_parameter("seat_near", SEAT_NEAR_COLOR)
	material.set_shader_parameter("seat_far", SEAT_FAR_COLOR)
	material.set_shader_parameter("back_near", BACK_NEAR_COLOR)
	material.set_shader_parameter("back_far", BACK_FAR_COLOR)
	return material


## The outfit's meshes in one unshaded colour, each a copy.
static func _flattened(outfit: Dictionary) -> Dictionary:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = WORKER_COLOR
	var flat := {}
	for detail in outfit:
		var mesh := (outfit[detail] as ArrayMesh).duplicate() as ArrayMesh
		mesh.surface_set_material(0, material)
		flat[detail] = mesh
	return flat


static func _rgb(color: Color) -> Array:
	return [color.r8, color.g8, color.b8]
