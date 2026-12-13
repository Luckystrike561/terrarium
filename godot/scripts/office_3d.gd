extends Node3D

## The 3D office: loads what the server serves the current client, builds the
## diorama once, hands it to the camera and gives it a cast of characters,
## which the live agents the server reports are drawn into, wandering while
## their agents are done, with their overlays over it.

# Measured by the web export budget check as the first frame with the office on screen.
const FIRST_FRAME_MARK := "terrarium:first-frame"
# Read by the web export check to follow the camera.
const VIEW_HOOK := "__terrariumGodot"

var _layout_document: Variant = null
var _cast: ModelCast
var _live: OfficeLive
var _overlays: OfficeOverlays
var _wandering: Wandering
## Hold the web export check's page functions and state publisher for as long as the page lives.
var _cast_check_hook: CastCheckHook
var _live_check_hook: LiveCheckHook
var _world_check_hook: WorldCheckHook

@onready var _world: OfficeWorld = $World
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
	# Every floor texture, a few hundred bytes each, fetched while the server
	# sends every sprite of its handshake ahead of the layout.
	var floor_images := await _assets.fetch_images(PackedStringArray(manifest.floor_files.values()))
	if _layout_document == null:
		_layout_document = await _feed.layout_loaded
	var layout := OfficeLayout.parse(_layout_document, manifest)
	if layout == null:
		return
	_world.build(layout, manifest, floor_images)
	var seats := OfficeSeats.new(layout, manifest)
	var seating := AgentSeating.new(layout, manifest, seats)
	_cast = ModelCast.new(_world, manifest, seats)
	add_child(_cast)
	_live.attach(_cast, seating, manifest.characters.agent_sheet_ids)
	_wandering = Wandering.new(_live, seating, OfficeRoutes.new(layout, manifest), _cast)
	_cast.advanced.connect(_overlays.advance)
	_camera.view_changed.connect(_world.show_view)
	_camera.view_changed.connect(_publish_view)
	_camera.view_changed.connect(_overlays.set_view)
	_camera.attach(_world.view_rect, _world.grid_rect)
	await RenderingServer.frame_post_draw
	if OS.has_feature("web"):
		JavaScriptBridge.eval("performance.mark('%s')" % FIRST_FRAME_MARK)
		_cast_check_hook = CastCheckHook.new(_cast)
		_live_check_hook = LiveCheckHook.new(_live, _overlays)
		_world_check_hook = WorldCheckHook.new(_world, _wandering, manifest)
	_overlays.attach(layout, manifest, _assets)


func _publish_view(zoom: int, offset: Vector2i) -> void:
	if not OS.has_feature("web"):
		return
	var view := {"zoom": zoom, "offsetX": offset.x, "offsetY": offset.y}
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])
