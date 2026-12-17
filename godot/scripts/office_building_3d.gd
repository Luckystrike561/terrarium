class_name OfficeBuilding3D
extends Node3D

## The 3D office as the current client's building: a stack of floors, one
## per machine, bottom to top as floorsLoaded lists them, the machine the
## server runs on first and always there. Each floor is a whole diorama
## (OfficeFloor3D) holding the agents of its machine only, and they share one
## roster. Every floor above the first is raised until the foot of its slab
## stands FLOOR_GAP_PX (at zoom 1) over the top of the floor below on
## screen, as the current client raises its floors, so no floor covers any
## part of another and every character stays in sight. Floors come, go and
## are renamed as floorsLoaded changes, their characters going with them,
## and an agent that names a machine no floor stands for yet gets one on top,
## named after the machine until the server names it. Once more than one
## floor stands, each is named by its plaque and plinth.

## The stack moved, grew or shrank: what the camera frames changed.
signal changed
## The first snapshot was drawn: how many agents it held, and how many
## characters the floors drew for them, fewer only when every place an
## agent may be given on its floor is taken.
signal first_snapshot_drawn(agents: int, characters: int)

## Frame px at zoom 1 between the top of a floor and the foot of the floor over it, the current client's gap.
const FLOOR_GAP_PX := 16

var roster := AgentRoster.new()
## Bottom to top. The first is the machine the server runs on.
var floors: Array[OfficeFloor3D] = []
## From this zoom on characters are drawn with the near body, on every floor.
var near_zoom := OfficeLive3D.NEAR_ZOOM:
	set(value):
		near_zoom = value
		for storey in floors:
			storey.live.near_zoom = value
		show_zoom(_zoom, Vector2i.ZERO)

var _library: FurnitureLibrary3D
## The character every floor's characters are copied from. The first floor owns it.
var _worker: Node3D
var _random: RandomNumberGenerator
var _has_drawn_snapshot := false
var _zoom := float(OfficeCamera3D.ZOOM_MIN)


## `worker` is the first floor's to keep, and copied for every other.
func _init(main_room: OfficeRoom3D, walkways: OfficeWalkways3D, library: FurnitureLibrary3D, worker: Node3D, random: RandomNumberGenerator) -> void:
	name = "Building"
	_library = library
	_worker = worker
	_random = random
	_add(OfficeFloor3D.new(AgentRoster.LOCAL_MACHINE_ID, main_room, walkways, library, worker, roster, random))


func _ready() -> void:
	_restack()


## The first floor: the machine the server runs on.
func ground() -> OfficeFloor3D:
	return floors[0]


func floor_of(machine_id: String) -> OfficeFloor3D:
	for storey in floors:
		if storey.id == machine_id:
			return storey
	return null


## The placement of agent `agent_id` on whichever floor draws it, or null.
func placement_of(agent_id: int) -> OfficeLive3D.Placement:
	for storey in floors:
		var placement: OfficeLive3D.Placement = storey.live.placements.get(agent_id)
		if placement != null:
			return placement
	return null


## Applies one protocol message, from the feed or from a capture's own
## roster. The first snapshot is drawn at once: its agents were in the
## office before the page opened, and an agent created in the same frame
## after it comes in at the door.
func apply(message: Dictionary) -> void:
	if message.type == "floorsLoaded":
		_set_floors(message.get("floors"))
		return
	var snapshots := roster.snapshots
	if not roster.apply(message):
		return
	if message.type in ["existingAgents", "agentCreated"]:
		_add_floors_of_agents()
	for storey in floors:
		storey.live.mark_dirty()
	if not _has_drawn_snapshot and roster.snapshots > snapshots:
		_draw_first_snapshot()


## Draws every character with the body the camera's zoom needs.
func show_zoom(zoom: float, origin_px: Vector2i) -> void:
	_zoom = zoom
	for storey in floors:
		storey.live.show_zoom(zoom, origin_px)


## Every corner of every floor's meshes, characters aside: what the camera frames.
func corners() -> PackedVector3Array:
	var points := PackedVector3Array()
	for storey in floors:
		points.append_array(storey.corners())
	return points


## Runs every turn end's bubble down, once a frame for every floor, and
## syncs every floor with what changed this frame: after the feed, which
## processes first, and before the characters, so a floor added this frame
## draws its agents this frame too.
func _process(delta: float) -> void:
	var has_run_down := roster.advance(delta)
	for storey in floors:
		if has_run_down:
			storey.live.mark_dirty()
		storey.live.sync_if_dirty()


func _draw_first_snapshot() -> void:
	_has_drawn_snapshot = true
	var characters := 0
	for storey in floors:
		storey.live.sync()
		characters += storey.live.placements.size()
	first_snapshot_drawn.emit(roster.agents.size(), characters)


## Matches the server's floor list, bottom to top. A floor it no longer
## lists goes, with every character on it. A list that is not well formed
## changes nothing.
func _set_floors(definitions: Variant) -> void:
	if not definitions is Array:
		return
	for definition: Variant in definitions:
		if not (definition is Dictionary and definition.get("id") is String and definition.get("name") is String):
			return
	var kept: Array[OfficeFloor3D] = [ground()]
	for definition: Dictionary in definitions:
		if definition.id == ground().id:
			ground().rename(definition.name)
			continue
		var storey := floor_of(definition.id)
		if storey == null:
			storey = _open_floor(definition.id)
		if storey == null:
			continue
		storey.rename(definition.name)
		if not kept.has(storey):
			kept.append(storey)
	for storey in floors:
		if not kept.has(storey):
			remove_child(storey)
			storey.queue_free()
	floors = kept
	_restack()


## A floor on top for every machine an agent names that has none, named after the machine.
func _add_floors_of_agents() -> void:
	var added := false
	for agent in roster.agents.values():
		if floor_of(agent.machine_id) != null:
			continue
		var storey := _open_floor(agent.machine_id)
		if storey == null:
			continue
		storey.rename(agent.machine_id)
		floors.append(storey)
		added = true
	if added:
		_restack()


## A new floor for machine `machine_id`, in the tree but not yet in the
## stack, or null when its room cannot be read. Once the first snapshot is
## drawn, the floor draws its agents in the frame it is added, so no frame
## ends with an agent of the roster undrawn.
func _open_floor(machine_id: String) -> OfficeFloor3D:
	var storey := OfficeFloor3D.open(machine_id, _library, _worker.duplicate() as Node3D, roster, _random)
	if storey == null:
		return null
	storey.live.has_drawn_snapshot = _has_drawn_snapshot
	storey.live.near_zoom = near_zoom
	storey.live.show_zoom(_zoom, Vector2i.ZERO)
	_add(storey)
	storey.live.seat_cto()
	if _has_drawn_snapshot:
		storey.live.sync()
	return storey


func _add(storey: OfficeFloor3D) -> void:
	if floors.is_empty():
		floors.append(storey)
	add_child(storey)
	storey.rooms.changed.connect(_restack)


## Names every floor once there is more than one, and raises each over the
## one under it by its own height on screen and FLOOR_GAP_PX, a whole number
## of frame px at zoom 1 so its tiles stay on the pixel grid there.
func _restack() -> void:
	if not is_inside_tree():
		return
	var up := OfficeCamera3D.view_basis_at(OfficeCamera3D.ELEVATION_DEG).y
	var px_per_unit := OfficeCamera3D.TILE_WIDTH_PX / sqrt(2.0)
	var top_below := 0.0
	for index in floors.size():
		var storey := floors[index]
		storey.is_named = floors.size() > 1
		storey.position.y = 0.0
		var span := _screen_span(storey, up)
		var lift_px := 0.0
		if index > 0:
			lift_px = ceilf((top_below - span.x) * px_per_unit) + FLOOR_GAP_PX
		storey.position.y = lift_px / (px_per_unit * up.y)
		top_below = span.y + storey.position.y * up.y
	changed.emit()


## How low and how high `floor` reaches up the image plane, in world units, standing at height 0.
static func _screen_span(storey: OfficeFloor3D, up: Vector3) -> Vector2:
	var points := storey.corners()
	var span := Vector2(INF, -INF)
	for point in points:
		var height := point.dot(up)
		span = Vector2(minf(span.x, height), maxf(span.y, height))
	return span
