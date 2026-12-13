extends Node3D

## The scale check: a desk with a monitor on it, a chair in front of it with a
## worker seated, and a worker standing beside them, taken from the showroom
## and the character model, each reference size measured on the models
## themselves and drawn as a dimension line with its value: the worker's
## height, the desk's width and height, the seat's height and the monitor's
## top. The screenshot script holds the values to the sizes the office is
## built to.

# Read by the 3D scene's screenshot script once the vignette is drawn: the measured sizes, in metres.
const VIEW_HOOK := "__terrariumScale3d"
const FURNITURE_MODEL := "res://models/furniture.glb"
const CHARACTER_MODEL := "res://models/character.glb"
const DESK := "DESK"
const CHAIR := "CUSHIONED_CHAIR"
const MONITOR := "PC"
const CHAIR_SEAT := "CUSHIONED_CHAIR_seat_0"
const DESK_CENTRE := Vector3(1.0, 0.0, 0.5)
const MONITOR_SPOT := Vector3(1.5, 0.0, 0.5)
const CHAIR_CENTRE := Vector3(1.5, 0.0, 1.5)
const STANDING_TILE := Vector2i(3, 1)
const LINE_COLOR := Color("#e9785f")
const LABEL_COLOR := Color("#f6f1e2")
const LABEL_OUTLINE := Color("#1a1426")
const LINE_THICKNESS_UNITS := 0.012
const TICK_UNITS := 0.08
## Clear of what a line measures, so it never runs through the model.
const LINE_OFFSET_UNITS := 0.12
const LABEL_FONT_SIZE := 32
const LABEL_HEIGHT_PX := 9.0

@onready var _camera: OfficeCamera3D = $Camera


func _ready() -> void:
	var catalog := GltfModel.instantiate(FURNITURE_MODEL)
	var worker := GltfModel.instantiate(CHARACTER_MODEL)
	if catalog == null or worker == null:
		return
	var toward_sun := OfficeLight3D.toward_sun(catalog)
	OfficeLight3D.light(self, toward_sun)
	var vignette := Node3D.new()
	add_child(vignette)
	var desk := _take(catalog, DESK, vignette, Transform3D(Basis.IDENTITY, DESK_CENTRE))
	var desk_box := _bounds(desk)
	var monitor := _take(catalog, MONITOR, vignette, Transform3D(Basis.IDENTITY, MONITOR_SPOT + Vector3.UP * desk_box.end.y))
	var chair := _take(catalog, CHAIR, vignette, Transform3D(Basis(Vector3.UP, PI), CHAIR_CENTRE))
	catalog.free()
	var seat := chair.find_child(CHAIR_SEAT, true, false) as Node3D
	var sitter := Character3D.new(worker.duplicate(), toward_sun)
	vignette.add_child(sitter)
	sitter.sit_on(seat.global_transform)
	var standing := Character3D.new(worker, toward_sun)
	vignette.add_child(standing)
	standing.stand_on(STANDING_TILE)
	_camera.fit_model(vignette)

	var worker_box := _bounds(standing)
	var sizes := {
		"workerHeight": worker_box.end.y,
		"deskWidth": desk_box.size.x,
		"deskHeight": desk_box.end.y,
		"seatHeight": seat.global_position.y,
		"monitorTop": _bounds(monitor).end.y,
	}
	var desk_front_z := desk_box.end.z + LINE_OFFSET_UNITS
	var monitor_box := _bounds(monitor)
	_dimension(Vector3(worker_box.end.x + LINE_OFFSET_UNITS, 0.0, worker_box.get_center().z), Vector3.UP * sizes.workerHeight, "worker %.2f m" % sizes.workerHeight)
	_dimension(Vector3(desk_box.position.x, desk_box.end.y + LINE_OFFSET_UNITS, desk_front_z), Vector3.RIGHT * sizes.deskWidth, "desk %.2f m wide" % sizes.deskWidth)
	_dimension(Vector3(desk_box.position.x - LINE_OFFSET_UNITS, 0.0, desk_front_z), Vector3.UP * sizes.deskHeight, "desk %.2f m" % sizes.deskHeight)
	_dimension(Vector3(seat.global_position.x - 0.45, 0.0, seat.global_position.z), Vector3.UP * sizes.seatHeight, "seat %.2f m" % sizes.seatHeight)
	_dimension(Vector3(desk_box.end.x + LINE_OFFSET_UNITS, 0.0, monitor_box.get_center().z), Vector3.UP * sizes.monitorTop, "monitor %.2f m" % sizes.monitorTop)
	await RenderingServer.frame_post_draw
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify({"sizes": sizes, "zoom": _camera.zoom})])


## Moves a showroom item into the vignette at `placed`.
static func _take(catalog: Node3D, item_name: String, vignette: Node3D, placed: Transform3D) -> Node3D:
	var item := catalog.find_child(item_name, false, false) as Node3D
	for node in [item] + item.find_children("*", "", true, false):
		node.owner = null
	catalog.remove_child(item)
	vignette.add_child(item)
	item.transform = placed
	return item


## The world bounds of every mesh under `model`, in its rest pose.
static func _bounds(model: Node3D) -> AABB:
	var box := AABB()
	var first := true
	for mesh: MeshInstance3D in model.find_children("*", "MeshInstance3D", true, false) + ([model] if model is MeshInstance3D else []):
		if mesh.material_override != null:
			continue
		var world := mesh.global_transform * mesh.get_aabb()
		box = world if first else box.merge(world)
		first = false
	return box


## A line from `start` along `span` with a tick at each end, labelled above its top
## end when it stands, above its middle when it lies.
func _dimension(start: Vector3, span: Vector3, text: String) -> void:
	var stands := absf(span.normalized().y) > 0.5
	var across := Vector3.FORWARD if stands else Vector3.UP
	_bar(start + span / 2, span, span.length())
	for end in [start, start + span]:
		_bar(end, across * TICK_UNITS, TICK_UNITS)
	var label := Label3D.new()
	label.text = text
	label.font_size = LABEL_FONT_SIZE
	label.pixel_size = LABEL_HEIGHT_PX / _camera.px_per_unit() / LABEL_FONT_SIZE
	label.modulate = LABEL_COLOR
	label.outline_modulate = LABEL_OUTLINE
	label.outline_size = 8
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.no_depth_test = true
	label.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	label.position = (start + span if stands else start + span / 2) + Vector3.UP * TICK_UNITS * 1.5
	add_child(label)


func _bar(centre: Vector3, along: Vector3, length: float) -> void:
	var mesh := BoxMesh.new()
	var size := Vector3.ONE * LINE_THICKNESS_UNITS
	var axis := along.normalized().abs()
	size += axis * (length - LINE_THICKNESS_UNITS)
	mesh.size = size
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = LINE_COLOR
	material.no_depth_test = true
	mesh.material = material
	var bar := MeshInstance3D.new()
	bar.mesh = mesh
	bar.position = centre
	add_child(bar)
