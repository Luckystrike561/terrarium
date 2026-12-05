extends Node3D

## Loads the office the server serves the current client, builds it once and
## hands it to the camera.

# Measured by the web export budget check as the first frame with the office on screen.
const FIRST_FRAME_MARK := "terrarium:first-frame"
# Read by the web export check to compare the drawn office with its reference.
const VIEW_HOOK := "__terrariumGodot"
# Called by the web export check with a JSON array of OfficeCharacters
# placements, replacing the characters in the office. Once they are on
# screen, CHARACTERS_SHOWN_HOOK holds the number of calls handled.
const PLACE_CHARACTERS_HOOK := "__terrariumGodotPlaceCharacters"
const CHARACTERS_SHOWN_HOOK := "__terrariumGodotCharactersShown"

var _layout_document: Variant = null
var _manifest: OfficeManifest
var _characters: OfficeCharacters
var _placements_shown := 0
# Kept alive for as long as the page may call it.
var _place_characters_callback: JavaScriptObject

@onready var _world: OfficeWorld = $World
@onready var _camera: OfficeCamera = $Camera
@onready var _feed: OfficeFeed = $Feed
@onready var _assets: OfficeAssets = $Assets


func _ready() -> void:
	_feed.layout_loaded.connect(func(layout: Dictionary) -> void: _layout_document = layout)
	_manifest = await _assets.fetch_manifest()
	if _manifest == null:
		return
	if _layout_document == null:
		_layout_document = await _feed.layout_loaded
	var layout := OfficeLayout.parse(_layout_document, _manifest)
	if layout == null:
		return
	var images := await _assets.fetch_images(OfficeWorld.required_files(layout, _manifest))
	_world.build(layout, _manifest, images)
	_characters = OfficeCharacters.new(_manifest, layout)
	_camera.view_changed.connect(_publish_view)
	_camera.attach(_world)
	if OS.has_feature("web"):
		await RenderingServer.frame_post_draw
		JavaScriptBridge.eval("performance.mark('%s')" % FIRST_FRAME_MARK)
		_place_characters_callback = JavaScriptBridge.create_callback(_on_place_characters)
		JavaScriptBridge.get_interface("window").set(PLACE_CHARACTERS_HOOK, _place_characters_callback)


func _publish_view(zoom: int, offset: Vector2i) -> void:
	if not OS.has_feature("web"):
		return
	var view := {"zoom": zoom, "offsetX": offset.x, "offsetY": offset.y}
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])


func _on_place_characters(args: Array) -> void:
	var specs: Variant = JSON.parse_string(str(args[0]))
	if not specs is Array:
		push_error("[Godot] character placements %s are not a JSON array" % [args[0]])
		return
	var sheets := await _assets.fetch_images(_characters.sheet_files(specs))
	var placements: Array[OfficeCharacters.Placement] = []
	for spec: Variant in specs:
		var placement: OfficeCharacters.Placement = _characters.place(spec, sheets) if spec is Dictionary else null
		if placement != null:
			placements.append(placement)
	_world.place_characters(placements)
	await RenderingServer.frame_post_draw
	_placements_shown += 1
	JavaScriptBridge.eval("window.%s = %d" % [CHARACTERS_SHOWN_HOOK, _placements_shown])
