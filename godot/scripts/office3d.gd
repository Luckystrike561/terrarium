extends Node3D

## The 3D office in direction B, live: one floor per machine the server
## reports, stacked bottom to top as the current client stacks them, each a
## diorama of the room Blender generated from the office manifest and the
## default layout (every furniture item that layout places at its cell, in
## its orientation and state, the entrance door on its wall, the CTO at its
## desk) holding the agents of its machine only, drawn as characters
## (OfficeBuilding3D), with their work icons and labels and the quota jars
## over them (OfficeOverlays3D), in the extra rooms a floor opens beside its
## room too once its agents outgrow its desks, and each floor named by a
## plaque once there are several. The camera fits the stack again each time
## it changes, never under a zoom that draws a tile smaller than on the 2D
## office's 1x on the device: a stack that needs less scrolls. Lit by
## OfficeLight3D. The /ws transport opens once the office is on screen, so
## the handshake never holds up the first frame. The boot ends when the
## first snapshot of the agents is drawn: how many agents it held and how
## many characters were drawn for them are logged, and the page is marked
## with both.
##
## With `--capture=<png>` (a desktop run, hosted in a viewport of the size the
## image should be, as style_b/office_view.tscn does) the office holds a
## roster of its own instead of the server's: an agent for every workstation
## of the room, at work, reading, done or asking for a permission in turn,
## so the image shows every pose a seat takes. Every clip is frozen at a fixed
## moment and the frame saved, and the run quits.

# Measured by the 3D scene's check: the first frame with the office on screen.
const READY_MARK := "terrarium:office3d-ready"
# Read by the 3D scene's check: the zoom and the origin's pixel, each time the view changes.
const VIEW_HOOK := "__terrariumOffice3d"
# Read by the 3D scene's check once: what the office holds and where it sits on screen.
const SCENE_HOOK := "__terrariumOffice3dScene"
# Measured by the 3D scene's check, and waited for by anyone capturing the
# page: the first snapshot of the agents drawn, the end of the boot.
const ROSTER_MARK := "terrarium:office3d-roster"
# Read once with it: how many agents that snapshot held and how many characters were drawn for them.
const BOOT_HOOK := "__terrariumOffice3dBoot"

const ROOM_MODEL := "res://models/room.glb"
const FURNITURE_MODEL := "res://models/furniture.glb"
const CHARACTER_MODEL := "res://models/character.glb"
const EXTRA_ROOM_MODEL := OfficeRooms3D.EXTRA_ROOM_MODEL

## Draws every character with its near body at every zoom, the far body
## never: how the 3D scene's check measures what the far body saves.
const NO_LOD_ARGUMENT := "--no-lod"

## Seeds the seat picks of a capture, so the same agent sits on the same seat on every run.
const CAPTURE_SEED := 3
## The tool every agent of a capture at work runs, and the one it reads with.
const CAPTURE_TOOL := "Edit"
const CAPTURE_READING_TOOL := "Read"
## What the agents of a capture do, in turn: mostly at work, so most workstations type.
const CAPTURE_ACTIVITIES: Array[String] = ["type", "type", "read", "done", "type", "permission"]

## Milliseconds each model took to read and build, by file.
var _model_load_ms := {}
var _capture := ""
var _building: OfficeBuilding3D
var _overlays: OfficeOverlays3D
## Holds the check's page function for as long as the page lives.
var _check_hook: LiveCheckHook3D

@onready var _camera: OfficeCamera3D = $Camera


func _ready() -> void:
	_capture = SceneCapture3D.path()
	_render_at_window_density()
	OfficeLight3D.add_to(self)
	var fetch_started := Time.get_ticks_usec()
	if not await GltfModel.fetch(self, [FURNITURE_MODEL, ROOM_MODEL, CHARACTER_MODEL]):
		return
	_model_load_ms["fetch"] = (Time.get_ticks_usec() - fetch_started) / 1000.0
	var started := Time.get_ticks_usec()
	var library := FurnitureLibrary3D.open(FURNITURE_MODEL)
	_note_load(FURNITURE_MODEL, started)
	if library == null:
		return
	started = Time.get_ticks_usec()
	var room := OfficeRoom3D.open(ROOM_MODEL, library)
	_note_load(ROOM_MODEL, started)
	if room == null:
		return
	started = Time.get_ticks_usec()
	var worker := GltfModel.instantiate(CHARACTER_MODEL)
	_note_load(CHARACTER_MODEL, started)
	var walkways := OfficeWalkways3D.of(room)
	if worker == null or walkways == null:
		room.free()
		return
	var random := RandomNumberGenerator.new()
	if _capture.is_empty():
		random.randomize()
	else:
		random.seed = CAPTURE_SEED
	_building = OfficeBuilding3D.new(room, walkways, library, worker, random)
	add_child(_building)
	if OS.get_cmdline_user_args().has(NO_LOD_ARGUMENT):
		_building.near_zoom = 0
	_building.first_snapshot_drawn.connect(_end_boot)
	_camera.view_changed.connect(_building.show_zoom)
	_fit_camera()
	_building.changed.connect(_fit_camera)
	get_viewport().size_changed.connect(_refit_for_density)
	_overlays = OfficeOverlays3D.new(_building, _camera)
	add_child(_overlays)
	var live := _building.ground().live
	if not _capture.is_empty():
		live.seat_cto()
		await _capture_office(live)
		return
	_camera.view_changed.connect(_publish_view)
	await RenderingServer.frame_post_draw
	if OS.has_feature("web"):
		JavaScriptBridge.eval("performance.mark('%s')" % READY_MARK)
		_publish_view(_camera.zoom, _camera.origin_px)
		_publish_scene(library, worker, walkways)
		_check_hook = LiveCheckHook3D.new(_building, _overlays, _camera)
	live.seat_cto()
	# The extra room is opened only for a roster larger than the room's
	# workstations, so its model is fetched after the first frame, before the
	# feed whose first snapshot may need it. Without it the office still
	# shows its agents, in the rooms it can open.
	await GltfModel.fetch(self, [EXTRA_ROOM_MODEL])
	var feed := OfficeFeed.new()
	feed.name = "Feed"
	feed.message_received.connect(_building.apply)
	feed.message_received.connect(_overlays.apply)
	add_child(feed)
	var assets := OfficeAssets.new()
	assets.name = "Assets"
	add_child(assets)
	_overlays.fetch_art(assets)


## Logs how many agents the first snapshot held and how many characters the
## office drew for them, and marks the page with both.
func _end_boot(agents: int, characters: int) -> void:
	print("[Godot] office3d boot: %d agents applied, %d characters spawned" % [agents, characters])
	if not OS.has_feature("web"):
		return
	var boot := {"appliedAgents": agents, "spawnedCharacters": characters}
	JavaScriptBridge.eval("window.%s = %s" % [BOOT_HOOK, JSON.stringify(boot)])
	JavaScriptBridge.eval("performance.mark('%s')" % ROSTER_MARK)


func _publish_view(zoom: float, origin_px: Vector2i) -> void:
	if not OS.has_feature("web"):
		return
	var view := {"zoom": zoom, "originX": origin_px.x, "originY": origin_px.y}
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])


func _publish_scene(library: FurnitureLibrary3D, worker: Node3D, walkways: OfficeWalkways3D) -> void:
	var room := _building.ground().rooms.main()
	var bodies := Character3D.bodies_of(worker)
	var placements := []
	for index in room.placements.size():
		var placement: Dictionary = room.placements[index].duplicate()
		placement["yawDeg"] = rad_to_deg(room.models[index].basis.get_euler().y)
		placements.append(placement)
	var seats := []
	for seat in room.seats:
		seats.append({
			"id": seat.id,
			"col": seat.tile.x,
			"row": seat.tile.y,
			"facing": seat.facing,
			"pose": seat.pose,
			"keyboard": seat.keyboard,
			"area": seat.area,
			"reserved": seat.is_reserved,
			"approach": [seat.approach.x, seat.approach.y] if seat.has_approach else null,
			"rootHeight": seat.transform.origin.y,
			"yawDeg": rad_to_deg(seat.transform.basis.get_euler().y),
			"laptop": room.props.has(seat.id),
		})
	var standing := []
	for spot in walkways.standing:
		standing.append([spot.x, spot.y])
	var scene := {
		"placements": placements,
		"seats": seats,
		"door": {"wall": [walkways.wall.x, walkways.wall.y], "entry": [walkways.entry.x, walkways.entry.y]},
		"standing": standing,
		"zones": room.walkways.get("zones", []),
		"ctoSeat": walkways.cto_seat_id,
		"libraryItems": library.item_ids(),
		"librarySeatHeights": library.seat_heights(),
		"librarySeatPulls": library.seat_pulls(),
		"modelLoadMs": _model_load_ms,
		"triangles": SceneStats3D.triangles(self),
		"characterTriangles": SceneStats3D.mesh_triangles(bodies[Character3D.Detail.NEAR].mesh as ArrayMesh),
		"farCharacterTriangles": SceneStats3D.mesh_triangles(bodies[Character3D.Detail.FAR].mesh as ArrayMesh),
		"frameBounds": SceneStats3D.frame_bounds(_camera, _building.corners()),
		"depthBypasses": SceneStats3D.depth_bypasses(self),
	}
	JavaScriptBridge.eval("window.%s = %s" % [SCENE_HOOK, JSON.stringify(scene)])


## Draws the office at the window's own resolution with 4x MSAA, as direction
## B's reference render is, instead of the 2D office's pixel-exact 640 x 360
## frame scaled up: the frame stays 640 x 360 for the camera and the check, but
## only canvas items are scaled to the window, by any factor, so the 3D scene
## is rasterised at the window's pixels. A host viewport, as the desktop
## capture's render target, keeps its own size and MSAA.
func _render_at_window_density() -> void:
	var window := get_viewport() as Window
	if window == null:
		return
	window.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	window.content_scale_stretch = Window.CONTENT_SCALE_STRETCH_FRACTIONAL
	window.msaa_3d = Viewport.MSAA_4X


## Fits the camera to the stack, never under the zoom at which a frame px
## is a device px or less: under it a tile is drawn smaller than the 2D
## office's 1x, so a stack that needs less scrolls instead.
func _fit_camera() -> void:
	_camera.min_fit_zoom = 1.0 / _device_px_per_frame_px()
	_camera.fit(_building.corners())


func _refit_for_density() -> void:
	if not is_equal_approx(_camera.min_fit_zoom, 1.0 / _device_px_per_frame_px()):
		_fit_camera()


func _device_px_per_frame_px() -> float:
	return get_viewport().get_stretch_transform().get_scale().x


func _note_load(path: String, started_usec: int) -> void:
	_model_load_ms[path.get_file()] = (Time.get_ticks_usec() - started_usec) / 1000.0


## Brings in an agent of the office's own roster for every workstation of
## the room, waits for every one to reach where it belongs, freezes every
## clip and saves the frame.
func _capture_office(live: OfficeLive3D) -> void:
	for message in _capture_roster(_building.ground().seating.desks()):
		_building.apply(message)
	await get_tree().process_frame
	while live.placements.values().any(func(placement: OfficeLive3D.Placement) -> bool: return placement.is_moving):
		await get_tree().process_frame
	for placement in live.placements.values():
		placement.character.freeze()
	if live.cto != null:
		live.cto.freeze()
	_building.set_process(false)
	live.set_process(false)
	await SceneCapture3D.save(get_viewport(), _capture)


static func _capture_roster(count: int) -> Array[Dictionary]:
	var ids := []
	var looks := {}
	for index in count:
		ids.append(index + 1)
		looks[str(index + 1)] = {"palette": index}
	var messages: Array[Dictionary] = [
		{"type": "providerCapabilities", "providers": [{"readingTools": [CAPTURE_READING_TOOL]}]},
		{"type": "existingAgents", "agents": ids, "agentMeta": looks, "folderNames": {}, "machineIds": {}},
	]
	for id: int in ids:
		match CAPTURE_ACTIVITIES[(id - 1) % CAPTURE_ACTIVITIES.size()]:
			"read":
				messages.append({"type": "agentToolStart", "id": id, "toolId": "read-%d" % id, "status": "Reading", "toolName": CAPTURE_READING_TOOL})
			"done":
				messages.append({"type": "agentStatus", "id": id, "status": "waiting"})
			"permission":
				messages.append({"type": "agentToolStart", "id": id, "toolId": "edit-%d" % id, "status": "Editing", "toolName": CAPTURE_TOOL})
				messages.append({"type": "agentToolPermission", "id": id})
			_:
				messages.append({"type": "agentToolStart", "id": id, "toolId": "edit-%d" % id, "status": "Editing", "toolName": CAPTURE_TOOL})
	return messages
