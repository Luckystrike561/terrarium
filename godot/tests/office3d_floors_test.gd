extends Node

## The 3D office's floors, on synthetic floor lists and rosters, in the room
## Blender generated from the default layout, time sped up so characters
## walk within a test:
##
## - every agent is drawn on the floor of its machine and no other, an
##   agent naming a machine no floor stands for gets one on top named after
##   it, and an agent whose machine changes walks out of one floor and in at
##   the door of the other, with no reload;
## - floors stack bottom to top as the server lists them, the first at
##   height 0, each clear of the one under it on screen by the current
##   client's gap, raised by whole frame px at zoom 1, and the camera frames
##   the whole stack, or scrolls over it where that would shrink it under
##   its least zoom;
## - once there are several floors each carries a plaque with its name as
##   the server reports it, renamed live, an empty floor's included, and a
##   lone office none;
## - a floor's colour is stable: the three anchors, and the FNV-1a hash
##   every other name is picked by.

const FURNITURE_MODEL := "res://models/furniture.glb"
const ROOM_MODEL := "res://models/room.glb"
const CHARACTER_MODEL := "res://models/character.glb"
const TIME_SCALE := 8.0
const MAX_SETTLE_FRAMES := 6000
const SEED := 3
const OMARCHY := "4f9a1c"
const WORK := "b7d02e"
const FLOORS := [
	{"id": AgentRoster.LOCAL_MACHINE_ID, "name": "terrarium"},
	{"id": OMARCHY, "name": "omarchy"},
	{"id": WORK, "name": "work"},
]
## A floor's lift is a whole number of frame px at zoom 1, to this much.
const PX_TOLERANCE := 0.001

var _library: FurnitureLibrary3D


class Office extends Node3D:
	var camera: OfficeCamera3D
	var building: OfficeBuilding3D


func _ready() -> void:
	Engine.time_scale = TIME_SCALE
	_library = FurnitureLibrary3D.open(FURNITURE_MODEL)


func _exit_tree() -> void:
	Engine.time_scale = 1.0


func test_every_agent_works_on_its_machine_floor() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [
		{"type": "floorsLoaded", "floors": FLOORS},
		_snapshot({"1": AgentRoster.LOCAL_MACHINE_ID, "2": OMARCHY, "3": WORK, "4": OMARCHY, "5": "unlisted"}, 6),
		{"type": "agentCreated", "id": 7, "machineId": WORK},
	])
	var failures := _floor_order_failures(office, [AgentRoster.LOCAL_MACHINE_ID, OMARCHY, WORK, "unlisted"])
	var unlisted := office.building.floor_of("unlisted")
	if unlisted != null and unlisted.floor_name != "unlisted":
		failures.append("the floor of an unlisted machine is named %s, not after the machine" % unlisted.floor_name)
	failures.append_array(_drawn_failures(office, {
		AgentRoster.LOCAL_MACHINE_ID: [1, 6],
		OMARCHY: [2, 4],
		WORK: [3, 7],
		"unlisted": [5],
	}, "first snapshot"))
	_apply(office, [_snapshot({"1": WORK, "2": OMARCHY, "3": WORK, "4": OMARCHY, "5": "unlisted", "6": AgentRoster.LOCAL_MACHINE_ID, "7": WORK}, 7)])
	failures.append_array(_drawn_failures(office, {
		AgentRoster.LOCAL_MACHINE_ID: [6],
		OMARCHY: [2, 4],
		WORK: [3, 7, 1],
		"unlisted": [5],
	}, "agent 1 moved to work"))
	var moved: OfficeLive3D.Placement = office.building.floor_of(WORK).live.placements.get(1)
	var door := office.building.floor_of(WORK).rooms.main_walkways().wall
	if moved != null and (moved.character.tile != door or not moved.is_moving):
		failures.append("agent 1 appeared on its new floor at %s instead of coming in at its door %s" % [moved.character.tile, door])
	if office.building.ground().live.leaving.size() != 1:
		failures.append("agent 1 did not walk out of the first floor: %d leaving" % office.building.ground().live.leaving.size())
	if not await _settle(office):
		failures.append("the floors did not settle after agent 1 moved")
	office.free()
	return failures


func test_floors_stack_clear_of_each_other() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": FLOORS}])
	var failures := _floor_order_failures(office, [AgentRoster.LOCAL_MACHINE_ID, OMARCHY, WORK])
	var floors := office.building.floors
	if floors[0].position.y != 0.0:
		failures.append("the first floor stands %.3f high" % floors[0].position.y)
	var up := OfficeCamera3D.view_basis_at(OfficeCamera3D.ELEVATION_DEG).y
	var px_per_unit := OfficeCamera3D.TILE_WIDTH_PX / sqrt(2.0)
	for index in range(1, floors.size()):
		var below := _screen_rect(floors[index - 1])
		var above := _screen_rect(floors[index])
		var gap := below.position.y - above.end.y
		if gap < OfficeBuilding3D.FLOOR_GAP_PX - PX_TOLERANCE:
			failures.append("floor %d stands %.2f px over the floor under it, %d at the least" % [index, gap, OfficeBuilding3D.FLOOR_GAP_PX])
		var lift_px := floors[index].position.y * up.y * px_per_unit
		if absf(lift_px - roundf(lift_px)) > PX_TOLERANCE:
			failures.append("floor %d is raised %.4f px at zoom 1, not a whole number" % [index, lift_px])
	failures.append_array(_framing_failures(office, "three floors fitted"))
	if office.camera.zoom >= OfficeCamera3D.ZOOM_MIN:
		failures.append("three floors fitted at zoom %.3f" % office.camera.zoom)
	office.camera.min_fit_zoom = OfficeCamera3D.ZOOM_MIN
	office.camera.fit(office.building.corners())
	if office.camera.zoom != OfficeCamera3D.ZOOM_MIN:
		failures.append("three floors fitted at zoom %.3f under a least zoom of 1" % office.camera.zoom)
	var stack := _frame_rect(office, office.building.corners())
	var frame := office.get_viewport().get_visible_rect().size
	office.camera.set_view(office.camera.zoom, office.camera.clamped_origin(office.camera.origin_px + Vector2i(0, 100000)))
	if absf(_frame_rect(office, office.building.corners()).position.y) > 1.0:
		failures.append("scrolled to the top, the stack's top lands at %.1f px" % _frame_rect(office, office.building.corners()).position.y)
	office.camera.set_view(office.camera.zoom, office.camera.clamped_origin(office.camera.origin_px - Vector2i(0, 100000)))
	if absf(_frame_rect(office, office.building.corners()).end.y - frame.y) > 1.0:
		failures.append("scrolled to the bottom, the stack's foot lands at %.1f px of %.0f" % [_frame_rect(office, office.building.corners()).end.y, frame.y])
	if stack.size.y <= frame.y:
		failures.append("the stack of three floors at zoom 1 is %.0f px tall, no taller than the frame" % stack.size.y)
	office.free()
	return failures


func test_plaques_name_every_floor_once_there_are_several() -> PackedStringArray:
	var failures := PackedStringArray()
	var office := _open_office()
	_apply(office, [{"type": "floorsLoaded", "floors": [FLOORS[0]]}])
	if office.building.ground().plaque_text() != "":
		failures.append("a lone office shows the plaque %s" % office.building.ground().plaque_text())
	_apply(office, [{"type": "floorsLoaded", "floors": FLOORS}])
	failures.append_array(_plaque_failures(office, ["terrarium", "omarchy", "work"], "three floors"))
	var renamed := [FLOORS[0], {"id": OMARCHY, "name": "laptop"}, FLOORS[2]]
	_apply(office, [{"type": "floorsLoaded", "floors": renamed}])
	failures.append_array(_plaque_failures(office, ["terrarium", "laptop", "work"], "omarchy renamed"))
	var long_name := "a-build-server-with-a-very-long-host-name"
	_apply(office, [{"type": "floorsLoaded", "floors": [FLOORS[0], {"id": WORK, "name": long_name}]}])
	failures.append_array(_floor_order_failures(office, [AgentRoster.LOCAL_MACHINE_ID, WORK]))
	var plaque := office.building.floor_of(WORK).plaque_text()
	if not (plaque.ends_with(FloorPlaque3D.ELLIPSIS) and long_name.begins_with(plaque.trim_suffix(FloorPlaque3D.ELLIPSIS))):
		failures.append("a name too long for the board shows as %s" % plaque)
	_apply(office, [{"type": "floorsLoaded", "floors": [FLOORS[0]]}])
	if office.building.floors.size() != 1 or office.building.ground().plaque_text() != "":
		failures.append("back to one floor, %d floors stand and the first shows %s" % [office.building.floors.size(), office.building.ground().plaque_text()])
	office.free()
	return failures


func test_an_empty_floor_is_still_named() -> PackedStringArray:
	var office := _open_office()
	_apply(office, [
		{"type": "floorsLoaded", "floors": FLOORS},
		_snapshot({"1": AgentRoster.LOCAL_MACHINE_ID, "2": OMARCHY}, 2),
	])
	var failures := _plaque_failures(office, ["terrarium", "omarchy", "work"], "work empty")
	var work := office.building.floor_of(WORK)
	if not work.live.placements.is_empty():
		failures.append("the empty floor draws %d characters" % work.live.placements.size())
	if work.live.cto == null:
		failures.append("the empty floor has no CTO at its desk")
	office.free()
	return failures


func test_floor_colours_are_stable() -> PackedStringArray:
	var failures := PackedStringArray()
	var anchors := {"terrarium": Color8(0x4d, 0xc5, 0xb3), "omarchy": Color8(0xc9, 0x8e, 0x5d), "work": Color8(0x62, 0x5b, 0xa8)}
	for floor_name: String in anchors:
		if FloorColour.of(floor_name) != anchors[floor_name]:
			failures.append("%s is %s, not its anchor %s" % [floor_name, FloorColour.of(floor_name).to_html(false), anchors[floor_name].to_html(false)])
	if FloorColour.of(" Omarchy ") != anchors.omarchy:
		failures.append("Omarchy, cased and spaced, is not omarchy's colour")
	# FNV-1a's published 32-bit values for these strings: the hash a colour
	# is picked by must not drift between builds.
	var known := {"": 0x811c9dc5, "a": 0xe40c292c, "foobar": 0xbf9cf968}
	for text: String in known:
		if FloorColour.fnv1a_of(text) != known[text]:
			failures.append("FNV-1a of '%s' is %x, not %x" % [text, FloorColour.fnv1a_of(text), known[text]])
	for floor_name in ["pi", "build-01", "nas"]:
		var colour := FloorColour.of(floor_name)
		if not FloorColour.PALETTE.has(colour) or colour != FloorColour.of(floor_name.to_upper()):
			failures.append("%s is %s, off the palette or unstable" % [floor_name, colour.to_html(false)])
	return failures


func _open_office() -> Office:
	var office := Office.new()
	office.camera = OfficeCamera3D.new()
	office.add_child(office.camera)
	var room := OfficeRoom3D.open(ROOM_MODEL, _library)
	var random := RandomNumberGenerator.new()
	random.seed = SEED
	office.building = OfficeBuilding3D.new(room, OfficeWalkways3D.of(room), _library, GltfModel.instantiate(CHARACTER_MODEL), random)
	office.add_child(office.building)
	add_child(office)
	office.building.ground().live.seat_cto()
	office.camera.fit(office.building.corners())
	office.building.changed.connect(func() -> void: office.camera.fit(office.building.corners()))
	return office


## Applies `messages` and every floor's sync on them, as the next frame would.
func _apply(office: Office, messages: Array) -> void:
	for message: Dictionary in messages:
		office.building.apply(message)
	office.building._process(0.0)
	for storey in office.building.floors:
		storey.live._process(0.0)


## The snapshot of agents 1 to `size`, each at work, on the machines `machines` names by id.
func _snapshot(machines: Dictionary, size: int) -> Dictionary:
	var ids := []
	for index in size:
		ids.append(index + 1)
	return {"type": "existingAgents", "agents": ids, "agentMeta": {}, "folderNames": {}, "machineIds": machines}


func _floor_order_failures(office: Office, expected: Array) -> PackedStringArray:
	var ids := office.building.floors.map(func(storey: OfficeFloor3D) -> String: return storey.id)
	if ids != expected:
		return PackedStringArray(["the floors stand %s, bottom to top, not %s" % [ids, expected]])
	return PackedStringArray()


## Every floor draws exactly the agents `expected` lists for its machine.
func _drawn_failures(office: Office, expected: Dictionary, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	for machine_id: String in expected:
		var storey := office.building.floor_of(machine_id)
		if storey == null:
			failures.append("%s: no floor for %s" % [label, machine_id])
			continue
		var drawn := storey.live.placements.keys()
		drawn.sort()
		var wanted: Array = expected[machine_id].duplicate()
		wanted.sort()
		if drawn != wanted:
			failures.append("%s: the %s floor draws %s, not %s" % [label, storey.floor_name, drawn, wanted])
	return failures


func _plaque_failures(office: Office, names: Array, label: String) -> PackedStringArray:
	var failures := PackedStringArray()
	var shown := office.building.floors.map(func(storey: OfficeFloor3D) -> String: return storey.plaque_text())
	if shown != names:
		failures.append("%s: the plaques read %s, not %s" % [label, shown, names])
	for storey in office.building.floors:
		if storey.colour() != FloorColour.of(storey.floor_name):
			failures.append("%s: %s is painted %s" % [label, storey.floor_name, storey.colour().to_html(false)])
	return failures


## Where `storey`'s meshes land on screen at zoom 1, the world origin at (0, 0).
func _screen_rect(storey: OfficeFloor3D) -> Rect2:
	var view := OfficeCamera3D.view_basis_at(OfficeCamera3D.ELEVATION_DEG)
	var px_per_unit := OfficeCamera3D.TILE_WIDTH_PX / sqrt(2.0)
	var points := storey.corners()
	var rect := Rect2(Vector2(points[0].dot(view.x), -points[0].dot(view.y)) * px_per_unit, Vector2.ZERO)
	for point in points:
		rect = rect.expand(Vector2(point.dot(view.x), -point.dot(view.y)) * px_per_unit)
	return rect


func _frame_rect(office: Office, points: PackedVector3Array) -> Rect2:
	var rect := Rect2(office.camera.frame_point(points[0]), Vector2.ZERO)
	for point in points:
		rect = rect.expand(office.camera.frame_point(point))
	return rect


func _framing_failures(office: Office, label: String) -> PackedStringArray:
	var frame := Rect2(Vector2.ZERO, office.get_viewport().get_visible_rect().size)
	var stack := _frame_rect(office, office.building.corners())
	if not frame.encloses(stack):
		return PackedStringArray(["%s: the stack lands at %s, outside the %s frame at zoom %.3f" % [label, stack, frame.size, office.camera.zoom]])
	return PackedStringArray()


func _settle(office: Office) -> bool:
	for frame in MAX_SETTLE_FRAMES:
		var is_still := true
		for storey in office.building.floors:
			if not storey.live.leaving.is_empty() or storey.live.placements.values().any(func(placement: OfficeLive3D.Placement) -> bool: return placement.is_moving):
				is_still = false
		if is_still:
			return true
		await get_tree().process_frame
	return false
