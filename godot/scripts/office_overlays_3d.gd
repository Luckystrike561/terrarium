class_name OfficeOverlays3D
extends CanvasLayer

## What the 3D office shows about its agents and quotas, over the room in a
## canvas layer of its own: every character's status badge and, when one is
## up, its speech bubble, the label of the character hovered, and the quota
## jars on the coffee machine, one per meter as the current client draws
## them. Each is drawn in frame px where the camera projects its character's
## head or the machine's top this frame, so it follows them in screen space
## and always faces the viewer, and each slides along either axis only as far
## as keeps it whole in the frame, the 2D overlays' rule for the label: none
## ever leaves the frame, a character's off it included. Badges and bubbles
## are the current client's sprites, scaled by the whole zoom as the 2D office
## scales them (by 1 under zoom 1, where the office is fitted with extra
## rooms open), so at zoom 1 they read at their own size, and the label and
## the jars keep their size in frame px at every zoom.

## Over the room, which draws in the default layer 0.
const LAYER := 1
## The 2D overlays' offsets from a 32 px figure's floor point, taken from the
## top of its head, in frame px at zoom 1: the bubble's bottom over it, the
## badge's centre beside it, the label's bottom edge over it.
const BUBBLE_GAP_PX := OfficeOverlays.BUBBLE_VERTICAL_OFFSET_PX - OfficeOverlays.STATUS_BADGE_VERTICAL_OFFSET_PX
const BADGE_RIGHT_PX := OfficeOverlays.STATUS_BADGE_HORIZONTAL_OFFSET_PX
const LABEL_GAP_PX := OfficeOverlays.TOOL_OVERLAY_VERTICAL_OFFSET_PX - OfficeOverlays.STATUS_BADGE_VERTICAL_OFFSET_PX
## A character's hit box either side of it, in frame px at zoom 1, from its feet to the top of its head.
const CHARACTER_HIT_HALF_WIDTH_PX := OfficeOverlays.CHARACTER_HIT_HALF_WIDTH_PX
const COFFEE_MACHINE_ITEM := "COFFEE_MACHINE"
## The jars' bottom stands this far over the coffee machine's top, in frame px.
const QUOTA_JARS_GAP_PX := 2

## The agent whose character is hovered, or -1.
var hovered_id := -1
var quota := QuotaMeters.new()
## Agent id → where its bubble and badge were drawn last, in frame px, for the check.
var bubble_rects: Dictionary[int, Rect2i] = {}
var badge_rects: Dictionary[int, Rect2i] = {}

var _live: OfficeLive3D
var _camera: OfficeCamera3D
var _bubbles := Node2D.new()
var _badges := Node2D.new()
var _label := AgentLabel.new()
var _readout := Node2D.new()
var _jars := QuotaJars.new(_readout)
var _bubble_sprites: Dictionary[int, Sprite2D] = {}
var _badge_sprites: Dictionary[int, Sprite2D] = {}
## Sprite name → texture. Empty until fetched.
var _textures: Dictionary[String, ImageTexture] = {}
## The coffee machine's top centre, or null when the room has none.
var _coffee_machine_top: Variant = null
## Frame px of the pointer, or null while it is off the frame.
var _pointer: Variant = null
var _clock_sec := 0.0


func _init(live: OfficeLive3D, camera: OfficeCamera3D, room: OfficeRoom3D) -> void:
	name = "Overlays"
	layer = LAYER
	# After the characters, so overlays follow them in the frame they move.
	process_priority = 1
	_live = live
	_camera = camera
	_bubbles.name = "Bubbles"
	_badges.name = "Badges"
	_jars.name = "Jars"
	_label.name = "Label"
	_readout.name = "Readout"
	for child: Node in [_bubbles, _badges, _jars, _label, _readout]:
		add_child(child)
	var machine := room.first_model_of(COFFEE_MACHINE_ITEM)
	if machine != null:
		var box := _bounds_of(machine)
		_coffee_machine_top = Vector3(box.get_center().x, box.end.y, box.get_center().z)


## Fetches the bubble and badge sprites and the pixel font, which the office's first frame does not wait for.
func fetch_art(assets: OfficeAssets) -> void:
	var images := await assets.fetch_overlay_sprites()
	for sprite_name in images:
		_textures[sprite_name] = ImageTexture.create_from_image(images[sprite_name])
	var font := await assets.fetch_pixel_font()
	_label.font = font
	_jars.font = font


func apply(message: Dictionary) -> void:
	quota.apply(message)


func has_art() -> bool:
	return not _textures.is_empty()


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
	_draw_bubbles_and_badges()
	hovered_id = _character_at_pointer()
	_draw_label()
	_draw_jars()


func _draw_bubbles_and_badges() -> void:
	var drawn: Dictionary[int, bool] = {}
	if has_art():
		for id in _live.placements:
			var agent: AgentRoster.Agent = _live.roster.agents.get(id)
			if agent == null:
				continue
			drawn[id] = true
			var head := _camera.frame_point(_live.placements[id].character.head_top())
			var bubble := _show_sprite(_bubble_sprites, _bubbles, id, OfficeOverlays.bubble_of(agent))
			if bubble != null:
				bubble.modulate.a = OfficeOverlays.bubble_alpha(agent)
				var size := Vector2i(bubble.texture.get_size()) * _camera.sprite_scale()
				bubble_rects[id] = _place(bubble, Vector2i(roundi(head.x) - size.x / 2, roundi(head.y) - BUBBLE_GAP_PX * _camera.sprite_scale() - size.y), size)
			else:
				bubble_rects.erase(id)
			var badge := _show_sprite(_badge_sprites, _badges, id, OfficeOverlays.badge_of(agent))
			var badge_size := Vector2i(badge.texture.get_size()) * _camera.sprite_scale()
			var centre := Vector2i(roundi(head.x) + BADGE_RIGHT_PX * _camera.sprite_scale(), roundi(head.y))
			badge_rects[id] = _place(badge, centre - badge_size / 2, badge_size)
	for sprites in [_bubble_sprites, _badge_sprites]:
		for id: int in sprites.keys():
			if not drawn.has(id):
				sprites[id].queue_free()
				sprites.erase(id)
	for rects in [bubble_rects, badge_rects]:
		for id: int in rects.keys():
			if not drawn.has(id):
				rects.erase(id)


## Draws `sprite` at `top_left`, slid into the frame, and returns where it went.
func _place(sprite: Sprite2D, top_left: Vector2i, size: Vector2i) -> Rect2i:
	var placed := Rect2i(_slid_into_frame(top_left, size), size)
	sprite.position = Vector2(placed.position)
	sprite.scale = Vector2.ONE * _camera.sprite_scale()
	return placed


## `top_left` moved along each axis just enough that a rectangle of `size` there lies whole in the frame.
func _slid_into_frame(top_left: Vector2i, size: Vector2i) -> Vector2i:
	var frame := Vector2i(get_viewport().get_visible_rect().size)
	return Vector2i(_slid(top_left.x, size.x, frame.x), _slid(top_left.y, size.y, frame.y))


static func _slid(start: int, length: int, frame_length: int) -> int:
	return maxi(mini(start, frame_length - length), 0)


## Agent `id`'s sprite in `sprites`, showing `sprite_name`, or null with none shown for "".
func _show_sprite(sprites: Dictionary[int, Sprite2D], parent: Node2D, id: int, sprite_name: String) -> Sprite2D:
	if sprite_name.is_empty():
		if sprites.has(id):
			sprites[id].queue_free()
			sprites.erase(id)
		return null
	var sprite: Sprite2D = sprites.get(id)
	if sprite == null:
		sprite = Sprite2D.new()
		sprite.centered = false
		parent.add_child(sprite)
		sprites[id] = sprite
	sprite.texture = _textures[sprite_name]
	return sprite


## The agent whose character the pointer is on: the one nearest the camera
## whose box, from its feet to the top of its head, holds it.
func _character_at_pointer() -> int:
	if _pointer == null:
		return -1
	var towards_camera := _camera.view_basis().z
	var hit := -1
	var hit_depth := -INF
	for id in _live.placements:
		var character := _live.placements[id].character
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
	var placement: OfficeLive3D.Placement = _live.placements.get(hovered_id)
	_label.agent = _live.roster.agents.get(hovered_id) if placement != null else null
	_label.clock_sec = _clock_sec
	if _label.agent != null:
		var head := _camera.frame_point(placement.character.head_top())
		_label.anchor = Vector2i(roundi(head.x), roundi(head.y) - LABEL_GAP_PX * _camera.sprite_scale())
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
