extends Node2D

## Loads the office the server serves the current client, draws it once,
## hands it to the camera and gives it a cast of characters, which the live
## agents the server reports are drawn into, with their overlays over it.

# Measured by the web export budget check as the first frame with the office on screen.
const FIRST_FRAME_MARK := "terrarium:first-frame"
# Read by the web export check to compare the drawn office with the current
# client's: the zoom, the map's origin and the frame the window's shape gave.
const VIEW_HOOK := "__terrariumGodot"

var _layout_document: Variant = null
var _cast: OfficeCast
var _live: OfficeLive
var _overlays: OfficeOverlays
## Hold the web export check's page function and state publisher for as long as the page lives.
var _cast_check_hook: CastCheckHook
var _live_check_hook: LiveCheckHook

@onready var _map: OfficeMap = $OfficeMap
@onready var _camera: OfficeCamera = $Camera
@onready var _feed: OfficeFeed = $Feed
@onready var _assets: OfficeAssets = $Assets


func _ready() -> void:
	_live = OfficeLive.new(_feed)
	add_child(_live)
	_overlays = OfficeOverlays.new(_feed, _live)
	add_child(_overlays)
	_feed.layout_loaded.connect(func(layout: Dictionary) -> void: _layout_document = layout)
	var manifest := await _assets.fetch_manifest()
	if manifest == null:
		return
	if _layout_document == null:
		_layout_document = await _feed.layout_loaded
	var layout := OfficeLayout.parse(_layout_document, manifest)
	if layout == null:
		return
	var images := await _assets.fetch_images(OfficeMap.required_files(layout, manifest))
	_map.build(layout, manifest, images)
	var seats := OfficeSeats.new(layout, manifest)
	_cast = OfficeCast.new(_map, manifest, seats, _assets)
	add_child(_cast)
	_live.attach(_cast, AgentSeating.new(layout, manifest, seats), manifest.characters.agent_sheet_ids)
	_cast.advanced.connect(_overlays.advance)
	_camera.view_changed.connect(_publish_view)
	_camera.view_changed.connect(_overlays.set_view)
	_camera.attach(_map)
	await RenderingServer.frame_post_draw
	if OS.has_feature("web"):
		JavaScriptBridge.eval("performance.mark('%s')" % FIRST_FRAME_MARK)
		_cast_check_hook = CastCheckHook.new(_cast)
		_live_check_hook = LiveCheckHook.new(_live, _overlays)
	_overlays.attach(layout, manifest, _assets)


func _publish_view(zoom: int, offset: Vector2i) -> void:
	if not OS.has_feature("web"):
		return
	var frame := Vector2i(get_viewport().get_visible_rect().size)
	var view := {"zoom": zoom, "offsetX": offset.x, "offsetY": offset.y, "frameWidth": frame.x, "frameHeight": frame.y}
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])
