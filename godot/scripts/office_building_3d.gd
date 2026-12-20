class_name OfficeBuilding3D
extends Node3D

## The 3D office: one floor of rooms round its hub (OfficeRooms3D), the
## CTO's office and the break room every machine shares at its centre, and
## round them each machine's own rooms, the machine the server runs on
## first and always there. The machines come from floorsLoaded, in the
## server's order, and from the agents that name one the server has not
## listed yet. Every agent of every machine is in one roster, drawn by one
## OfficeLive3D, and sits only in its own machine's rooms (AgentSeating3D).

## Rooms opened or closed: what the camera frames changed.
signal changed
## The first snapshot was drawn: how many agents it held, and how many
## characters the office drew for them, fewer only when every place an
## agent may be given is taken.
signal first_snapshot_drawn(agents: int, characters: int)

var roster := AgentRoster.new()
var rooms: OfficeRooms3D
var seating: AgentSeating3D
var live: OfficeLive3D
## From this zoom on characters are drawn with the near body.
var near_zoom := OfficeLive3D.NEAR_ZOOM:
	set(value):
		near_zoom = value
		live.near_zoom = value
		live.show_zoom(_zoom, Vector2i.ZERO)

var _has_drawn_snapshot := false
var _zoom := float(OfficeCamera3D.ZOOM_MIN)


## The office with its hub and the server's own machine's room open, or
## null, with the reason logged, when a module cannot be read. `worker`,
## the character every character is copied from, is the office's to keep.
static func open(library: FurnitureLibrary3D, worker: Node3D, random: RandomNumberGenerator) -> OfficeBuilding3D:
	var office_rooms := OfficeRooms3D.open(library)
	if office_rooms == null:
		worker.free()
		return null
	return OfficeBuilding3D.new(office_rooms, worker, random)


func _init(office_rooms: OfficeRooms3D, worker: Node3D, random: RandomNumberGenerator) -> void:
	name = "Building"
	rooms = office_rooms
	add_child(rooms)
	seating = AgentSeating3D.new(rooms, random)
	live = OfficeLive3D.new(rooms, seating, worker, roster)
	add_child(live)
	rooms.open_for(live.wanted_rooms())
	rooms.changed.connect(changed.emit)


## The placement of agent `agent_id`, or null when it is not drawn.
func placement_of(agent_id: int) -> OfficeLive3D.Placement:
	return live.placements.get(agent_id)


## Applies one protocol message, from the feed or from a capture's own
## roster. The first snapshot is drawn at once: its agents were in the
## office before the page opened, and an agent created in the same frame
## after it comes in at the door.
func apply(message: Dictionary) -> void:
	if message.type == "floorsLoaded":
		if rooms.set_machines(message.get("floors")):
			live.mark_dirty()
		return
	var snapshots := roster.snapshots
	if not roster.apply(message):
		return
	live.mark_dirty()
	if not _has_drawn_snapshot and roster.snapshots > snapshots:
		_has_drawn_snapshot = true
		live.sync()
		first_snapshot_drawn.emit(roster.agents.size(), live.placements.size())


## Draws every character with the body the camera's zoom needs.
func show_zoom(zoom: float, origin_px: Vector2i) -> void:
	_zoom = zoom
	live.show_zoom(zoom, origin_px)


## Every corner of every open room's meshes, characters aside: what the camera frames.
func corners() -> PackedVector3Array:
	return rooms.corners()


## Where the camera looks first: the middle of the hub.
func focus() -> Vector3:
	return rooms.hub_centre()


## Runs every turn end's bubble down, and syncs the office with what changed
## this frame: after the feed, which processes first, and before the
## characters.
func _process(delta: float) -> void:
	if roster.advance(delta):
		live.mark_dirty()
	live.sync_if_dirty()
