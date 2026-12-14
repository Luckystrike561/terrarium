extends RefCounted

## What direction B's scenes share: a 1920 x 1080 render target with 4x
## MSAA, lit by the office's own light, looked at through the office's own
## camera projection, and saved as a PNG when the launch arguments name a file.
##
## B is drawn at three times the game's 640 x 360 frame, so `game_zoom` is
## the zoom the game's camera would use for the same view.

const FRAME := Vector2i(1920, 1080)
## B renders the game's 640 x 360 frame at 1920 x 1080.
const RENDER_SCALE := 3.0
const CAMERA_DISTANCE := 40.0
const BACKDROP := OfficeLight3D.BACKDROP


## A render target of FRAME, with its own world, shown in `parent`.
static func add_viewport(parent: Node, size: Vector2i = FRAME) -> SubViewport:
	var container := SubViewportContainer.new()
	container.stretch = true
	container.size = size
	var viewport := SubViewport.new()
	viewport.size = size
	viewport.own_world_3d = true
	viewport.msaa_3d = Viewport.MSAA_4X
	viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	container.add_child(viewport)
	parent.add_child(container)
	return viewport


static func light(scene: Node3D) -> void:
	OfficeLight3D.add_to(scene)


## Aims the office's camera, which must be in its viewport, at `centre` at
## the game's `game_zoom`: a world unit spans as many pixels as it would in
## the game's frame at that zoom, times RENDER_SCALE, whatever the viewport's size.
static func aim(camera: OfficeCamera3D, centre: Vector3, game_zoom: float) -> void:
	var view := camera.view_basis()
	var px_per_unit := OfficeCamera3D.TILE_WIDTH_PX * game_zoom / sqrt(2.0) * RENDER_SCALE
	camera.size = camera.get_viewport().get_visible_rect().size.y / px_per_unit
	camera.near = 0.1
	camera.far = 2.0 * CAMERA_DISTANCE
	camera.transform = Transform3D(view, centre + view.z * CAMERA_DISTANCE)


## The file the launch arguments ask the render to be saved to, empty for none.
static func capture_path() -> String:
	return SceneCapture3D.path()


static func argument(name: String, fallback: String) -> String:
	var prefix := "--%s=" % name
	for user_argument in OS.get_cmdline_user_args():
		if user_argument.begins_with(prefix):
			return user_argument.trim_prefix(prefix)
	return fallback


## Saves what `viewport` shows to `path` once it has settled, then quits.
static func capture(viewport: Viewport, path: String) -> void:
	await SceneCapture3D.save(viewport, path)


## The character model's glTF extras: its armature's custom properties.
static func character_extras(model: Node) -> Dictionary:
	for node in model.find_children("*", "", true, false):
		var extras: Dictionary = node.get_meta("extras", {})
		if extras.has("head_ratio"):
			return extras
	return {}


## The character's AnimationPlayer, its clips looping.
static func player_of(model: Node) -> AnimationPlayer:
	var player: AnimationPlayer = model.find_children("*", "AnimationPlayer", true, false)[0]
	for clip in player.get_animation_list():
		player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
	return player


## Plays `clip` from `time_sec`, frozen there when `frozen`, so a capture is the same on every run.
static func pose(player: AnimationPlayer, clip: String, time_sec: float, frozen: bool) -> void:
	player.play(clip)
	player.seek(time_sec, true)
	if frozen:
		player.pause()
