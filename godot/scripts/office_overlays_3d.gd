class_name OfficeOverlays3D
extends CanvasLayer

## What the 3D office shows about its agents and quotas, over the building
## in a canvas layer of its own: the work icon of every character on every
## floor, the label of the character hovered, and the quota jars on the
## first floor's coffee machine, one per meter as the current client draws
## them. Each is drawn in frame px where the camera projects its
## character's head or the machine's top this frame, so it follows them in
## screen space and always faces the viewer, and each slides along either
## axis only as far as keeps it whole in the frame, the 2D overlays' rule
## for the label: none ever leaves the frame, a character's off it
## included. All of them keep their size in frame px at every zoom, so an
## icon's stroke keeps its weight.

## Over the room, which draws in the default layer 0.
const LAYER := 1
## A work icon's bottom edge over the top of its character's head, and the
## hovered label's bottom edge over the icon's top, in frame px.
const ICON_GAP_PX := 3
const LABEL_GAP_PX := 2
## A character's hit box either side of it, in frame px at zoom 1, from its feet to the top of its head.
const CHARACTER_HIT_HALF_WIDTH_PX := OfficeOverlays.CHARACTER_HIT_HALF_WIDTH_PX
const COFFEE_MACHINE_ITEM := "COFFEE_MACHINE"
## The jars' bottom stands this far over the coffee machine's top, in frame px.
const QUOTA_JARS_GAP_PX := 2

## The agent whose character is hovered, or -1.
var hovered_id := -1
var quota := QuotaMeters.new()
## Agent id → where its work icon was drawn last, in frame px, for the check.
var icon_rects: Dictionary[int, Rect2i] = {}

var _building: OfficeBuilding3D
var _camera: OfficeCamera3D
var _icons := Node2D.new()
var _label := AgentLabel.new()
var _readout := Node2D.new()
var _jars := QuotaJars.new(_readout)
var _work_icons: Dictionary[int, WorkIcon3D] = {}
var _has_font := false
## The first floor's coffee machine's top centre, or null when its room has none.
var _coffee_machine_top: Variant = null
## Frame px of the pointer, or null while it is off the frame.
var _pointer: Variant = null
var _clock_sec := 0.0


func _init(building: OfficeBuilding3D, camera: OfficeCamera3D) -> void:
	name = "Overlays"
	layer = LAYER
	# After the characters, so overlays follow them in the frame they move.
	process_priority = 1
	_building = building
	_camera = camera
	_icons.name = "Icons"
	_jars.name = "Jars"
	_label.name = "Label"
	_readout.name = "Readout"
	for child: Node in [_icons, _jars, _label, _readout]:
		add_child(child)
	var machine := building.ground().rooms.main().first_model_of(COFFEE_MACHINE_ITEM)
	if machine != null:
		var box := _bounds_of(machine)
		_coffee_machine_top = Vector3(box.get_center().x, box.end.y, box.get_center().z)


## Fetches the pixel font the label and the jars are written in, which the office's first frame does not wait for.
func fetch_art(assets: OfficeAssets) -> void:
	var font := await assets.fetch_pixel_font()
	_label.font = font
	_jars.font = font
	_has_font = font != null


func apply(message: Dictionary) -> void:
	quota.apply(message)


func has_art() -> bool:
	return _has_font


func label() -> AgentLabel:
	return _label


func jars() -> QuotaJars:
	return _jars


func _ready() -> void:
	get_window().mouse_exited.connect(func() -> void: _pointer = null)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouse:
		_pointer = event.position


func _process(delta: float) -> void:
	_clock_sec += delta
	_draw_icons()
	hovered_id = _character_at_pointer()
	_draw_label()
	_draw_jars()


func _draw_icons() -> void:
	var size := Vector2i.ONE * WorkIcon3D.SIZE_PX
	var density := get_viewport().get_stretch_transform().get_scale().x
	var roster := _building.roster
	for storey in _building.floors:
		for id in storey.live.placements:
			var agent: AgentRoster.Agent = roster.agents.get(id)
			if agent == null:
				continue
			var icon: WorkIcon3D = _work_icons.get(id)
			if icon == null:
				icon = WorkIcon3D.new()
				_icons.add_child(icon)
				_work_icons[id] = icon
			icon.state = WorkIcon3D.state_of(agent, roster.reading_tools)
			icon.density = density
			var head := _camera.frame_point(storey.live.placements[id].character.head_top())
			var top_left := Vector2i(roundi(head.x) - size.x / 2, roundi(head.y) - ICON_GAP_PX - size.y)
			var placed := Rect2i(_slid_into_frame(top_left, size), size)
			icon.position = Vector2(placed.position)
			icon_rects[id] = placed
	for id: int in _work_icons.keys():
		if _building.placement_of(id) == null or not roster.agents.has(id):
			_work_icons[id].queue_free()
			_work_icons.erase(id)
			icon_rects.erase(id)


## `top_left` moved along each axis just enough that a rectangle of `size` there lies whole in the frame.
func _slid_into_frame(top_left: Vector2i, size: Vector2i) -> Vector2i:
	var frame := Vector2i(get_viewport().get_visible_rect().size)
	return Vector2i(_slid(top_left.x, size.x, frame.x), _slid(top_left.y, size.y, frame.y))


static func _slid(start: int, length: int, frame_length: int) -> int:
	return maxi(mini(start, frame_length - length), 0)


## The agent whose character the pointer is on, on any floor: the one
## nearest the camera whose box, from its feet to the top of its head, holds it.
func _character_at_pointer() -> int:
	if _pointer == null:
		return -1
	var towards_camera := _camera.view_basis().z
	var hit := -1
	var hit_depth := -INF
	for storey in _building.floors:
		for id in storey.live.placements:
			var character := storey.live.placements[id].character
			var depth := character.global_position.dot(towards_camera)
			if depth <= hit_depth:
				continue
			var feet := _camera.frame_point(character.global_position)
			var head := _camera.frame_point(character.head_top())
			var half_width := CHARACTER_HIT_HALF_WIDTH_PX * _camera.zoom
			if absf(_pointer.x - feet.x) <= half_width and _pointer.y <= feet.y and _pointer.y >= head.y:
				hit = id
				hit_depth = depth
	return hit


func _draw_label() -> void:
	var placement := _building.placement_of(hovered_id)
	_label.agent = _building.roster.agents.get(hovered_id) if placement != null else null
	_label.clock_sec = _clock_sec
	if _label.agent != null:
		var icon: Rect2i = icon_rects[hovered_id]
		_label.anchor = Vector2i(icon.get_center().x, icon.position.y - LABEL_GAP_PX)
	_label.queue_redraw()


func _draw_jars() -> void:
	_jars.hovered = _jars.meter_at(_pointer) if _pointer != null else -1
	_jars.meters = quota.meters
	_jars.now_ms = Time.get_unix_time_from_system() * 1000.0
	_jars.anchor = null
	if _coffee_machine_top != null and not quota.meters.is_empty():
		var top := _camera.frame_point(_coffee_machine_top)
		var row := _jars_size(quota.meters.size())
		var top_left := _slid_into_frame(Vector2i(roundi(top.x) - row.x / 2, roundi(top.y) - QUOTA_JARS_GAP_PX - row.y), row)
		_jars.anchor = top_left + Vector2i(row.x / 2, row.y)
	_jars.refresh()


## The size of a row of `count` jars, as QuotaJars lays them out.
static func _jars_size(count: int) -> Vector2i:
	var jar := Vector2i(QuotaJars.GLASS_SIZE.x, QuotaJars.LID_SIZE.y + QuotaJars.GLASS_SIZE.y)
	return Vector2i(count * jar.x + (count - 1) * QuotaJars.JAR_GAP_PX, jar.y)


static func _bounds_of(model: Node3D) -> AABB:
	var corners := SceneStats3D.corners(model)
	var box := AABB(corners[0], Vector3.ZERO)
	for corner in corners:
		box = box.expand(corner)
	return box
