extends Node3D

## The projection proof: a 3 x 3 checker of unit floor tiles, unlit, seen
## through the 3D office's camera with the top vertex of tile (0, 0) on a
## pixel corner and the checker centred. The proof script compares every
## pixel with the 32 x 16 grid. `--zoom=<n>` and `--elevation=<degrees>`
## after `--` set the camera.

# Read by the proof script once the checker is on screen.
const VIEW_HOOK := "__terrariumGridProof"
const TILES := 3
const LIGHT := Color("#f2f2f2")
const DARK := Color("#3050c8")
const CLEAR_COLOR := Color(0.0784314, 0.0862745, 0.109804)
const ZOOM_ARGUMENT := "--zoom="
const ELEVATION_ARGUMENT := "--elevation="
const ISO_TILE_HEIGHT_PX := 16

@onready var _camera: OfficeCamera3D = $Camera


func _ready() -> void:
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = CLEAR_COLOR
	var world := WorldEnvironment.new()
	world.environment = environment
	add_child(world)
	for row in TILES:
		for col in TILES:
			add_child(_tile(col, row, DARK if (col + row) % 2 else LIGHT))
	_camera.elevation_deg = float(_argument(ELEVATION_ARGUMENT, str(OfficeCamera3D.ELEVATION_DEG)))
	var zoom := int(_argument(ZOOM_ARGUMENT, str(OfficeCamera3D.ZOOM_MIN)))
	var frame := get_viewport().get_visible_rect().size
	_camera.set_view(zoom, Vector2i(int(frame.x / 2), int(frame.y / 2) - TILES * ISO_TILE_HEIGHT_PX * zoom / 2))
	await RenderingServer.frame_post_draw
	if OS.has_feature("web"):
		var view := {"zoom": _camera.zoom, "zoomMin": OfficeCamera3D.ZOOM_MIN, "zoomMax": OfficeCamera3D.ZOOM_MAX, "elevationDeg": _camera.elevation_deg, "originX": _camera.origin_px.x, "originY": _camera.origin_px.y, "tiles": TILES, "frameWidth": int(frame.x), "frameHeight": int(frame.y)}
		JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])


static func _tile(col: int, row: int, color: Color) -> MeshInstance3D:
	var mesh := PlaneMesh.new()
	mesh.size = Vector2.ONE
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = color
	mesh.material = material
	var tile := MeshInstance3D.new()
	tile.mesh = mesh
	tile.position = Vector3(col + 0.5, 0.0, row + 0.5)
	return tile


static func _argument(prefix: String, fallback: String) -> String:
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with(prefix):
			return argument.trim_prefix(prefix)
	return fallback
