extends Node

## Direction B's zone: the cutaway corner Blender built, a worker of the
## chosen cast typing on every occupied seat, and one walking the aisle
## through the glass door and back.
##
##     godot --path godot style_b/zone.tscn -- [--cast=figure_6_5] [--view=zone|hands] [--capture=<png>]
##
## `zone` frames the whole zone at the game camera's zoom 2; `hands` is the
## same camera three times closer (zoom 6) on the two seated workers'
## keyboards. With --capture the frame is frozen at a fixed moment of every
## clip and saved, and the run quits.

const StyleBStage := preload("res://style_b/style_b_stage.gd")

const ZONE_MODEL := "res://style_b/models/zone.glb"
const CAST_DIR := "res://style_b/models/"
const DEFAULT_CAST := "figure_6_5"
const ZONE_ZOOM := 2.0
const CLOSE_UP_FACTOR := 3.0
const TYPE := "type"
const WALK := "walk"
const IDLE := "idle"
const SEAT_PREFIX := "Seat-"
const WALK_ROUTE := "WalkRoute"
## Where the frozen frame catches each clip and the walker: sitters out of
## step with one another, the walker mid-stride on its way back, facing the camera.
const CAPTURE_TYPE_SEC := [0.15, 0.55]
const CAPTURE_WALK_SEC := 0.2
const CAPTURE_ROUTE_FRACTION := 0.62
## How far ahead of a seated worker the close-up looks: over the keyboard, not the head.
const KEYBOARD_REACH := 0.5

const CAPTION := "Game camera at zoom %d, three times the zone's zoom %d. %s, typing loop of 1.2 s:\nboth hands %.2f to %.2f mm above the key tops on every frame (49 frames, measured on the skinned mesh)."
const CAPTION_AT := Vector2(32, 984)
const CAPTION_FONT_SIZE := 26
const CAPTION_COLOR := Color("#333537")
const CAPTION_BAND_ALPHA := 0.9

var _walker: Node3D
var _walker_route: Array[Vector3] = []
var _walker_speed := 1.0
var _walker_leg := 0
var _frozen := false


func _ready() -> void:
	var capture := StyleBStage.capture_path()
	_frozen = not capture.is_empty()
	var viewport := StyleBStage.add_viewport(self)
	var world := Node3D.new()
	viewport.add_child(world)
	StyleBStage.light(world)
	var zone := GltfModel.instantiate(ZONE_MODEL)
	world.add_child(zone)
	var cast_name := StyleBStage.argument("cast", DEFAULT_CAST)
	var cast_path := CAST_DIR + cast_name + ".glb"
	var keyboards: Array[Vector3] = []
	var sitter_index := 0
	for marker: Node3D in zone.get_children():
		var extras: Dictionary = marker.get_meta("extras", {})
		if marker.name.begins_with(SEAT_PREFIX) and extras.get("occupied", false):
			var sitter := GltfModel.instantiate(cast_path)
			sitter.transform = marker.transform
			world.add_child(sitter)
			StyleBStage.pose(StyleBStage.player_of(sitter), TYPE, CAPTURE_TYPE_SEC[sitter_index % CAPTURE_TYPE_SEC.size()], _frozen)
			keyboards.append(marker.transform.origin + marker.transform.basis.z * KEYBOARD_REACH)
			sitter_index += 1
		elif marker.name == WALK_ROUTE:
			for point: Array in extras.points:
				_walker_route.append(Vector3(point[0], 0.0, point[1]))
	_add_walker(world, cast_path)
	var camera := OfficeCamera3D.new()
	world.add_child(camera)
	camera.make_current()
	if StyleBStage.argument("view", "zone") == "hands":
		var centre := Vector3.ZERO
		for keyboard in keyboards:
			centre += keyboard
		StyleBStage.aim(camera, centre / keyboards.size() + Vector3.UP * 0.75, ZONE_ZOOM * CLOSE_UP_FACTOR)
		_add_caption(viewport, StyleBStage.character_extras(_walker))
	else:
		StyleBStage.aim(camera, _bounds_centre(zone), ZONE_ZOOM)
	if _frozen:
		StyleBStage.capture(viewport, capture)


func _add_caption(viewport: SubViewport, extras: Dictionary) -> void:
	var gap: Array = extras.get("hand_gap_mm", [0, 0])
	var band := ColorRect.new()
	band.color = Color(StyleBStage.BACKDROP, CAPTION_BAND_ALPHA)
	band.position = Vector2(0, CAPTION_AT.y - CAPTION_AT.x / 2)
	band.size = Vector2(StyleBStage.FRAME.x, StyleBStage.FRAME.y - band.position.y)
	viewport.add_child(band)
	var label := Label.new()
	label.text = CAPTION % [ZONE_ZOOM * CLOSE_UP_FACTOR, ZONE_ZOOM, str(extras.get("label", "")), float(gap[0]), float(gap[1])]
	label.position = CAPTION_AT
	label.add_theme_font_size_override("font_size", CAPTION_FONT_SIZE)
	label.add_theme_color_override("font_color", CAPTION_COLOR)
	viewport.add_child(label)


func _add_walker(world: Node3D, cast_path: String) -> void:
	_walker = GltfModel.instantiate(cast_path)
	world.add_child(_walker)
	var extras := StyleBStage.character_extras(_walker)
	_walker_speed = float(extras.get("walk_units_per_cycle", 1.0)) / float(extras.get("walk_cycle_s", 1.0))
	var start := _walker_route[0]
	var end := _walker_route[1]
	if _frozen:
		_walker.position = end.lerp(start, CAPTURE_ROUTE_FRACTION)
		_face(start - end)
		StyleBStage.pose(StyleBStage.player_of(_walker), WALK, CAPTURE_WALK_SEC, true)
		return
	_walker.position = start
	_face(end - start)
	StyleBStage.player_of(_walker).play(WALK)


func _process(delta: float) -> void:
	if _frozen or _walker == null:
		return
	var target := _walker_route[1 - _walker_leg]
	_walker.position = _walker.position.move_toward(target, _walker_speed * delta)
	if _walker.position.is_equal_approx(target):
		_walker_leg = 1 - _walker_leg
		_face(_walker_route[1 - _walker_leg] - target)


func _face(step: Vector3) -> void:
	_walker.rotation.y = atan2(step.x, step.z)


static func _bounds_centre(root: Node3D) -> Vector3:
	var corners := SceneStats3D.corners(root)
	var box := AABB(corners[0], Vector3.ZERO)
	for corner in corners:
		box = box.expand(corner)
	return box.get_center()
