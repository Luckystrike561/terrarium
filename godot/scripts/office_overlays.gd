class_name OfficeOverlays
extends CanvasLayer

## What the office shows about its agents and quotas, over the office in a
## canvas layer of its own, so no wall or furniture ever covers it and it
## never takes part in the office's draw order. Every agent's character has
## its status badge and, when one is up, its speech bubble, drawn from the
## current client's sprites at its offsets from the character and scaled
## with the office, whole zoom by whole zoom. Hovering a character shows its
## label, and the quota meters stand as coffee-bean jars on the
## coffee machine, both on paper tags in the current client's pixel font at
## one size whatever the zoom.

## After what is hovered, labelled or in a jar changed, or the art they are drawn with arrived.
signal changed

## Over the office, which draws in the default layer 0.
const LAYER := 1
const PERMISSION_BADGE_SPRITE := "status-permission"
const ACTIVE_BADGE_SPRITE := "status-working"
const WAITING_FOR_INPUT_BADGE_SPRITE := "status-waiting-input"
const DONE_BADGE_SPRITE := "status-done"
## A turn end's bubble ran out: the current client's resting badge.
const RESTING_BADGE_SPRITE := "status-idle"
const PERMISSION_BUBBLE_SPRITE := "bubble-permission"
const TURN_END_BUBBLE_SPRITE := "bubble-waiting"
## The current client's offsets, in iso px: a bubble's bottom over the
## floor point under a character, its badge's centre beside the head, both
## dropped for a seated character, and its label's tag over the point.
const BUBBLE_VERTICAL_OFFSET_PX := 36
const BUBBLE_SITTING_OFFSET_PX := 7
const BUBBLE_FADE_DURATION_SEC := 0.5
const STATUS_BADGE_VERTICAL_OFFSET_PX := 32
const STATUS_BADGE_HORIZONTAL_OFFSET_PX := 13
const TOOL_OVERLAY_VERTICAL_OFFSET_PX := 44
## The current client's hit box of a character: up from the floor point under it.
const CHARACTER_HIT_HALF_WIDTH_PX := 10
const CHARACTER_HIT_HEIGHT_PX := 36
const COFFEE_MACHINE_TYPE_PREFIX := "COFFEE_MACHINE"
## How high over the coffee machine's tile centre the jars stand, in iso px.
const QUOTA_JARS_RISE_PX := 44

## The agent whose character is hovered, or -1.
var hovered_id := -1
var quota := QuotaMeters.new()

var _live: OfficeLive
## Follows the office map, so bubbles and badges are placed in iso px.
var _world := Node2D.new()
var _bubbles := Node2D.new()
var _badges := Node2D.new()
var _label := AgentLabel.new()
var _readout := Node2D.new()
var _jars := QuotaJars.new(_readout)
## Agent id → its sprite, for every bubble and badge drawn.
var _bubble_sprites: Dictionary[int, Sprite2D] = {}
var _badge_sprites: Dictionary[int, Sprite2D] = {}
## Sprite name → texture. Empty until fetched.
var _textures: Dictionary[String, ImageTexture] = {}
## Zero until attached to an office.
var _tile_size := 0
## The coffee machine's tile, or null.
var _coffee_machine: Variant = null
var _zoom := 1
var _offset := Vector2i.ZERO
## Frame px of the pointer, or null while it is off the frame.
var _pointer: Variant = null
## Seconds on the office clock.
var _clock_sec := 0.0


func _init(feed: OfficeFeed, live: OfficeLive) -> void:
	name = "Overlays"
	layer = LAYER
	# After the cast, so overlays follow characters in the frame they move.
	process_priority = 1
	_live = live
	feed.message_received.connect(_on_message)
	_world.name = "World"
	_bubbles.name = "Bubbles"
	_badges.name = "Badges"
	_jars.name = "Jars"
	_label.name = "Label"
	_readout.name = "Readout"
	_world.add_child(_bubbles)
	_world.add_child(_badges)
	for child: Node in [_world, _jars, _label, _readout]:
		add_child(child)


## Places the overlays over the office of `layout`, then fetches their art,
## which the office's first frame does not wait for.
func attach(layout: OfficeLayout, manifest: OfficeManifest, assets: OfficeAssets) -> void:
	_tile_size = manifest.projection.tile_size
	for item in layout.furniture:
		if item.type.begins_with(COFFEE_MACHINE_TYPE_PREFIX):
			_coffee_machine = Vector2i(item.col, item.row)
			break
	var images := await assets.fetch_overlay_sprites()
	for sprite_name in images:
		_textures[sprite_name] = ImageTexture.create_from_image(images[sprite_name])
	changed.emit()
	var font := await assets.fetch_pixel_font()
	_label.font = font
	_jars.font = font
	changed.emit()


## Moves the overlays with the office: `zoom` and the frame pixel its iso origin sits on.
func set_view(zoom: int, offset: Vector2i) -> void:
	_zoom = zoom
	_offset = offset
	_world.position = Vector2(offset)
	_world.scale = Vector2(zoom, zoom)
	changed.emit()


## Moves the office clock on, which the active dot pulses by.
func advance(seconds: float) -> void:
	_clock_sec += seconds


## The jars and the readout as last laid out, for the web export check.
func jars() -> QuotaJars:
	return _jars


func label() -> AgentLabel:
	return _label


## Whether the bubble and badge sprites are fetched, so every character shows its overlays.
func has_art() -> bool:
	return not _textures.is_empty()


## The sprite of the status badge `agent` shows, as the current client picks it.
static func badge_of(agent: AgentRoster.Agent) -> String:
	if agent.bubble == AgentRoster.Bubble.PERMISSION:
		return PERMISSION_BADGE_SPRITE
	if agent.is_active:
		return ACTIVE_BADGE_SPRITE
	if agent.bubble == AgentRoster.Bubble.TURN_END:
		return WAITING_FOR_INPUT_BADGE_SPRITE if agent.is_awaiting_input else DONE_BADGE_SPRITE
	return RESTING_BADGE_SPRITE


## The sprite of the bubble over `agent`, or "" for none: waiting for input shows none.
static func bubble_of(agent: AgentRoster.Agent) -> String:
	match agent.bubble:
		AgentRoster.Bubble.PERMISSION:
			return PERMISSION_BUBBLE_SPRITE
		AgentRoster.Bubble.TURN_END:
			return "" if agent.is_awaiting_input else TURN_END_BUBBLE_SPRITE
	return ""


## A turn end's bubble fades out over its last BUBBLE_FADE_DURATION_SEC.
static func bubble_alpha(agent: AgentRoster.Agent) -> float:
	if agent.bubble == AgentRoster.Bubble.TURN_END and agent.bubble_timer_sec < BUBBLE_FADE_DURATION_SEC:
		return agent.bubble_timer_sec / BUBBLE_FADE_DURATION_SEC
	return 1.0


func _ready() -> void:
	get_window().mouse_exited.connect(func() -> void: _pointer = null)


func _process(_delta: float) -> void:
	if _tile_size == 0:
		return
	_draw_bubbles_and_badges()
	_set_hovered(_character_at_pointer())
	_draw_label()
	_draw_jars()


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouse:
		_pointer = event.position


func _on_message(message: Dictionary) -> void:
	if quota.apply(message):
		changed.emit()


func _draw_bubbles_and_badges() -> void:
	var drawn: Dictionary[int, bool] = {}
	if not _textures.is_empty():
		for id in _live.placements:
			var character := _live.placements[id].character
			var agent: AgentRoster.Agent = _live.roster.agents.get(id)
			if character == null or agent == null:
				continue
			drawn[id] = true
			var bubble := _show_sprite(_bubble_sprites, _bubbles, id, bubble_of(agent))
			if bubble != null:
				bubble.modulate.a = bubble_alpha(agent)
				bubble.position = _bubble_origin(character, bubble.texture.get_size())
			var badge := _show_sprite(_badge_sprites, _badges, id, badge_of(agent))
			badge.position = _badge_origin(character, badge.texture.get_size())
	for sprites in [_bubble_sprites, _badge_sprites]:
		for id: int in sprites.keys():
			if not drawn.has(id):
				sprites[id].queue_free()
				sprites.erase(id)


## Agent `id`'s sprite in `sprites`, showing `sprite_name`, or null with
## none shown for "".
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


## The current client's top-left for a bubble `size` px over `character`, in iso px.
static func _bubble_origin(character: OfficeCharacter, size: Vector2) -> Vector2:
	var anchor := _floor_anchor(character)
	return _rounded(Vector2(anchor.x - size.x / 2, anchor.y - BUBBLE_VERTICAL_OFFSET_PX - size.y - 1))


## The current client's top-left for a badge `size` px beside `character`'s head, in iso px.
static func _badge_origin(character: OfficeCharacter, size: Vector2) -> Vector2:
	var anchor := _floor_anchor(character)
	return _rounded(Vector2(
		anchor.x + STATUS_BADGE_HORIZONTAL_OFFSET_PX - size.x / 2,
		anchor.y - STATUS_BADGE_VERTICAL_OFFSET_PX - size.y / 2))


## The iso point of the floor under `character`, dropped as the current client drops a seated character's overlays.
static func _floor_anchor(character: OfficeCharacter) -> Vector2:
	var anchor := IsoProjection.iso_of(character.point.x, character.point.y, 0)
	if character.seat != null:
		anchor.y += BUBBLE_SITTING_OFFSET_PX
	return anchor


## Rounded half up, as JavaScript's Math.round does.
static func _rounded(point: Vector2) -> Vector2:
	return Vector2(floorf(point.x + 0.5), floorf(point.y + 0.5))


## The agent whose character the pointer is on, by the current client's hit
## test: the frontmost character whose hit box holds it.
func _character_at_pointer() -> int:
	if _pointer == null:
		return -1
	var iso: Vector2 = (_pointer - Vector2(_offset)) / _zoom
	var hit := -1
	var hit_depth := -INF
	for id in _live.placements:
		var character := _live.placements[id].character
		if character == null:
			continue
		var anchor := IsoProjection.iso_of(character.point.x, character.point.y, 0)
		var depth := character.point.x + character.point.y
		if depth <= hit_depth:
			continue
		if absf(iso.x - anchor.x) <= CHARACTER_HIT_HALF_WIDTH_PX and iso.y <= anchor.y and iso.y >= anchor.y - CHARACTER_HIT_HEIGHT_PX:
			hit = id
			hit_depth = depth
	return hit


func _set_hovered(id: int) -> void:
	if id == hovered_id:
		return
	hovered_id = id
	changed.emit()


func _draw_label() -> void:
	var placement: OfficeLive.Placement = _live.placements.get(hovered_id)
	_label.agent = _live.roster.agents.get(hovered_id) if placement != null and placement.character != null else null
	_label.clock_sec = _clock_sec
	if _label.agent != null:
		var point := placement.character.point
		_label.anchor = _frame_point(IsoProjection.iso_of(point.x, point.y, TOOL_OVERLAY_VERTICAL_OFFSET_PX))
	_label.queue_redraw()


func _draw_jars() -> void:
	var hovered_meter := -1
	if _pointer != null:
		hovered_meter = _jars.meter_at(_pointer)
	if hovered_meter != _jars.hovered:
		_jars.hovered = hovered_meter
		changed.emit()
	_jars.meters = quota.meters
	_jars.now_ms = Time.get_unix_time_from_system() * 1000.0
	_jars.anchor = null
	if _coffee_machine != null:
		var center := (Vector2(_coffee_machine) + Vector2(0.5, 0.5)) * _tile_size
		_jars.anchor = _frame_point(IsoProjection.iso_of(center.x, center.y, QUOTA_JARS_RISE_PX))
	_jars.refresh()


## The frame pixel an iso point lands on at the current view.
func _frame_point(iso: Vector2) -> Vector2i:
	var point := Vector2(_offset) + iso * _zoom
	return Vector2i(floori(point.x), floori(point.y))
