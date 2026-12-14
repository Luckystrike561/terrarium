extends Node3D

## The scale check: the scale layout Blender builds from the manifest (a
## desk with a monitor on it and a task chair on a patch of office floor)
## and a worker standing beside them, every height that matters measured
## from the meshes as drawn and labelled where it is, next to a measuring
## rod banded every 10 cm.

# Read by the 3D scene's check once the scene is on screen: the measured sizes, in metres.
const VIEW_HOOK := "__terrariumScaleCheck3d"
const SCALE_MODEL := "res://models/scale.glb"
const FURNITURE_MODEL := "res://models/furniture.glb"
const CHARACTER_MODEL := "res://models/character.glb"

const STAND_TILE := Vector2i(3, 0)
const ROD_POINT := Vector3(4.2, 0.0, 0.6)
const ROD_HEIGHT := 2.0
const ROD_BAND := 0.1
const ROD_WIDTH := 0.05
const ROD_COLORS: Array[Color] = [Color("#e9765b"), Color("#efe9df")]
const LABEL_FONT_SIZE := 8
const LABEL_OUTLINE := 3
const LABEL_COLOR := Color("#f6f1e2")
const LABEL_OUTLINE_COLOR := Color("#1a1426")
const TICK_COLOR := Color("#e9765b")
const TICK_LENGTH := 0.18
const TICK_SIZE := 0.012

var _labels := CanvasLayer.new()

@onready var _camera: OfficeCamera3D = $Camera


func _ready() -> void:
	OfficeLight3D.add_to(self)
	add_child(_labels)
	if not await GltfModel.fetch(self, [FURNITURE_MODEL, SCALE_MODEL, CHARACTER_MODEL]):
		return
	var library := FurnitureLibrary3D.open(FURNITURE_MODEL)
	if library == null:
		return
	var room := OfficeRoom3D.open(SCALE_MODEL, library)
	if room == null:
		return
	add_child(room)
	var worker_model := GltfModel.instantiate(CHARACTER_MODEL)
	if worker_model == null:
		return
	var worker := Character3D.new(worker_model, STAND_TILE)
	add_child(worker)
	_add_rod()
	_camera.fit(SceneStats3D.corners(self))
	var desk := _model_of(room, "DESK")
	var desk_box := _global_box(desk)
	var monitor_box := _global_box(_model_of(room, "PC"))
	var chair := _model_of(room, "CUSHIONED_CHAIR")
	var seat_height := _seat_height(chair, float(library.info("CUSHIONED_CHAIR").get("seat_pull_m", 0.0)))
	var worker_height := _global_box(worker).end.y
	var measured := {
		"characterM": worker_height,
		"deskWidthM": desk_box.size.x,
		"deskHeightM": desk_box.end.y,
		"seatM": seat_height,
		"monitorTopM": monitor_box.end.y,
	}
	_label(Vector3(worker.position.x, worker_height, worker.position.z), "worker %.2f m" % worker_height)
	_label(Vector3(monitor_box.get_center().x, monitor_box.end.y, monitor_box.end.z), "monitor top %.2f m" % monitor_box.end.y)
	_label(Vector3(desk_box.end.x, desk_box.end.y, desk_box.end.z), "desk %.2f m high" % desk_box.end.y)
	_label(Vector3(desk_box.position.x, 0.0, desk_box.end.z), "desk %.2f m wide" % desk_box.size.x)
	_label(Vector3(chair.position.x, seat_height, chair.position.z + 0.2), "seat %.2f m" % seat_height)
	await RenderingServer.frame_post_draw
	if OS.has_feature("web"):
		var view := {"zoom": _camera.zoom, "measured": measured}
		JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])


static func _model_of(room: OfficeRoom3D, item_id: String) -> Node3D:
	for index in room.placements.size():
		if room.placements[index].item == item_id:
			return room.models[index]
	push_error("[Godot] the scale layout places no %s" % item_id)
	return null


## The bounds of every visible mesh under `root`, in the world.
static func _global_box(root: Node3D) -> AABB:
	var box := AABB()
	var first := true
	for mesh: MeshInstance3D in root.find_children("*", "MeshInstance3D", true, false):
		if not mesh.is_visible_in_tree():
			continue
		var mesh_box := mesh.global_transform * mesh.get_aabb()
		box = mesh_box if first else box.merge(mesh_box)
		first = false
	return box


## The top of the chair's seat: where a plumb line dropped through the seat
## point (the chair's centre drawn `pull` toward the way it faces) first
## meets one of its triangles.
static func _seat_height(chair: Node3D, pull: float) -> float:
	var point := chair.global_transform * Vector3(0.0, 0.0, pull)
	var probe := Vector2(point.x, point.z)
	var top := 0.0
	for mesh: MeshInstance3D in chair.find_children("*", "MeshInstance3D", true, false):
		for surface in mesh.mesh.get_surface_count():
			var arrays := mesh.mesh.surface_get_arrays(surface)
			var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
			var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
			for corner in range(0, indices.size(), 3):
				var a := mesh.global_transform * vertices[indices[corner]]
				var b := mesh.global_transform * vertices[indices[corner + 1]]
				var c := mesh.global_transform * vertices[indices[corner + 2]]
				var weights := _barycentric(a, b, c, probe)
				if weights.x >= 0.0 and weights.y >= 0.0 and weights.z >= 0.0:
					top = maxf(top, a.y * weights.x + b.y * weights.y + c.y * weights.z)
	return top


## The barycentric weights of `point` in the triangle's shadow on the floor:
## one negative outside it, all three for a triangle seen edge on from above.
static func _barycentric(a: Vector3, b: Vector3, c: Vector3, point: Vector2) -> Vector3:
	var v0 := Vector2(b.x - a.x, b.z - a.z)
	var v1 := Vector2(c.x - a.x, c.z - a.z)
	var v2 := point - Vector2(a.x, a.z)
	var area := v0.x * v1.y - v1.x * v0.y
	if absf(area) < 1e-9:
		return -Vector3.ONE
	var u := (v2.x * v1.y - v1.x * v2.y) / area
	var v := (v0.x * v2.y - v2.x * v0.y) / area
	return Vector3(1.0 - u - v, u, v)


func _add_rod() -> void:
	var bands := roundi(ROD_HEIGHT / ROD_BAND)
	for band in bands:
		var mesh := BoxMesh.new()
		mesh.size = Vector3(ROD_WIDTH, ROD_BAND, ROD_WIDTH)
		mesh.material = _flat(ROD_COLORS[band % ROD_COLORS.size()])
		var part := MeshInstance3D.new()
		part.mesh = mesh
		part.position = ROD_POINT + Vector3.UP * (band + 0.5) * ROD_BAND
		add_child(part)


## A short coral tick at the measured point and its text beside it.
func _label(point: Vector3, text: String) -> void:
	var tick := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = Vector3(TICK_LENGTH, TICK_SIZE, TICK_SIZE)
	mesh.material = _flat(TICK_COLOR)
	tick.mesh = mesh
	tick.position = point
	add_child(tick)
	var settings := LabelSettings.new()
	settings.font_size = LABEL_FONT_SIZE
	settings.font_color = LABEL_COLOR
	settings.outline_size = LABEL_OUTLINE
	settings.outline_color = LABEL_OUTLINE_COLOR
	var label := Label.new()
	label.text = text
	label.label_settings = settings
	label.position = _camera.frame_point(point) + Vector2(TICK_LENGTH * _camera.px_per_unit() * 0.5, -LABEL_FONT_SIZE)
	_labels.add_child(label)


static func _flat(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = color
	return material
