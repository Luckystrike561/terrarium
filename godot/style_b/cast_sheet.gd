extends Node

## Direction B's cast test: the two Quaternius characters and Style B's own
## figure at three head ratios, each seated typing at the same desk and
## standing beside it, through the office's camera projection, labelled
## with what was measured on it.
##
##     godot --path godot style_b/cast_sheet.tscn -- [--capture=<png>]

const StyleBStage := preload("res://style_b/style_b_stage.gd")

const CAST_DIR := "res://style_b/models/"
const DESK_SET := "res://style_b/models/desk_set.glb"
const CAST := ["quaternius_man", "quaternius_woman", "figure_5_5", "figure_6_5", "figure_7_5"]
const SEATED_ZOOM := 4.0
const STANDING_ZOOM := 3.0
const CELL_WIDTH := 384
const TITLE_HEIGHT := 60
const SEATED_HEIGHT := 470
const STANDING_HEIGHT := 380
const LABEL_HEIGHT := 170
## The desk set turned so its sitter faces +col, three quarters toward the
## camera, as the zone's worker at the L's return does: both hands show.
const DESK_TURN_DEG := -90.0
const SEAT_PREFIX := "Seat-"
const TYPE := "type"
const IDLE := "idle"
const CAPTURE_TYPE_SEC := 0.15
const STANDING_YAW_DEG := 45.0
## Where the seated view is centred, the sitter facing +x: up, and ahead toward the keyboard.
const SEATED_FOCUS := Vector3(0.0, 0.8, 0.25)
const STANDING_FOCUS_Y := 0.87
const TEXT_COLOR := Color("#333537")
const TITLE := "Direction B cast: typing at the same desk (game camera, zoom 4) and standing (zoom 3), drawn at 3x"


func _ready() -> void:
	var capture := StyleBStage.capture_path()
	var frozen := not capture.is_empty()
	var sheet := StyleBStage.add_viewport(self)
	var page := Control.new()
	page.size = StyleBStage.FRAME
	sheet.add_child(page)
	var background := ColorRect.new()
	background.color = StyleBStage.BACKDROP
	background.size = StyleBStage.FRAME
	page.add_child(background)
	_add_label(page, TITLE, Rect2(0, 12, StyleBStage.FRAME.x, TITLE_HEIGHT), 26, HORIZONTAL_ALIGNMENT_CENTER)
	for index in CAST.size():
		var x := index * CELL_WIDTH
		var path: String = CAST_DIR + CAST[index] + ".glb"
		_add_seated(page, path, Rect2(x, TITLE_HEIGHT, CELL_WIDTH, SEATED_HEIGHT), frozen)
		var extras := _add_standing(page, path, Rect2(x, TITLE_HEIGHT + SEATED_HEIGHT, CELL_WIDTH, STANDING_HEIGHT), frozen)
		var label_top := TITLE_HEIGHT + SEATED_HEIGHT + STANDING_HEIGHT
		_add_label(page, _caption(extras, path), Rect2(x + 16, label_top, CELL_WIDTH - 32, LABEL_HEIGHT), 17, HORIZONTAL_ALIGNMENT_LEFT)
	if frozen:
		StyleBStage.capture(sheet, capture)


func _add_seated(page: Control, path: String, rect: Rect2, frozen: bool) -> void:
	var world := _cell(page, rect)
	var group := Node3D.new()
	group.rotation.y = deg_to_rad(DESK_TURN_DEG)
	world.add_child(group)
	var desk := GltfModel.instantiate(DESK_SET)
	group.add_child(desk)
	var seat: Node3D = null
	for marker: Node3D in desk.get_children():
		if marker.name.begins_with(SEAT_PREFIX):
			seat = marker
	group.position = -seat.transform.origin.rotated(Vector3.UP, group.rotation.y)
	var sitter := GltfModel.instantiate(path)
	sitter.transform = seat.transform
	group.add_child(sitter)
	StyleBStage.pose(StyleBStage.player_of(sitter), TYPE, CAPTURE_TYPE_SEC, frozen)
	var camera := _camera(world)
	StyleBStage.aim(camera, Vector3(SEATED_FOCUS.z, SEATED_FOCUS.y, 0.0), SEATED_ZOOM)


func _add_standing(page: Control, path: String, rect: Rect2, frozen: bool) -> Dictionary:
	var world := _cell(page, rect)
	var figure := GltfModel.instantiate(path)
	figure.rotation.y = deg_to_rad(STANDING_YAW_DEG)
	world.add_child(figure)
	StyleBStage.pose(StyleBStage.player_of(figure), IDLE, 0.0, frozen)
	StyleBStage.aim(_camera(world), Vector3.UP * STANDING_FOCUS_Y, STANDING_ZOOM)
	var extras := StyleBStage.character_extras(figure)
	extras["triangles_drawn"] = SceneStats3D.triangles(figure)
	return extras


func _cell(page: Control, rect: Rect2) -> Node3D:
	var container := SubViewportContainer.new()
	container.position = rect.position
	container.size = rect.size
	container.stretch = true
	var viewport := SubViewport.new()
	viewport.size = Vector2i(rect.size)
	viewport.own_world_3d = true
	viewport.transparent_bg = true
	viewport.msaa_3d = Viewport.MSAA_4X
	container.add_child(viewport)
	page.add_child(container)
	var world := Node3D.new()
	viewport.add_child(world)
	StyleBStage.light(world)
	return world


func _camera(world: Node3D) -> OfficeCamera3D:
	var camera := OfficeCamera3D.new()
	world.add_child(camera)
	camera.make_current()
	return camera


func _caption(extras: Dictionary, path: String) -> String:
	var size_kb := FileAccess.get_file_as_bytes(path).size() / 1024.0
	var gap: Array = extras.get("hand_gap_mm", [0, 0])
	var lines := [
		str(extras.get("label", path.get_file())),
		"%.2f heads, %d triangles, %.0f KB glb" % [float(extras.get("head_ratio", 0.0)), int(extras.get("triangles_drawn", 0)), size_kb],
		"lean %d deg, elbows %d deg" % [int(extras.get("lean_deg", 0)), int(extras.get("elbow_deg", 0))],
		"hands %.2f to %.2f mm over the keys" % [float(gap[0]), float(gap[1])],
		"soles %.2f mm over the floor, seated" % float(extras.get("seated_sole_gap_mm", 0.0)),
		"on the keyboard all loop: %s" % ("yes" if extras.get("hands_on_keyboard", false) else "no"),
	]
	return "\n".join(lines)


func _add_label(page: Control, text: String, rect: Rect2, font_size: int, alignment: HorizontalAlignment) -> void:
	var label := Label.new()
	label.text = text
	label.position = rect.position
	label.size = rect.size
	label.horizontal_alignment = alignment
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", TEXT_COLOR)
	page.add_child(label)
