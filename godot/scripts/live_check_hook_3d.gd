class_name LiveCheckHook3D
extends RefCounted

## The 3D scene's check's view of the live office, read when the check asks:
## a page function that writes, synchronously, how many agents the roster
## holds, the floors (machine, name, plaque, colour, how high each stands
## and its agents), every agent's character (floor, room, zone, seat,
## standing spot, tile, posture, body, clip, the tiles it walked, where its
## feet and the top of its head land in the frame), the first floor's CTO,
## the characters on their way out, the first floor's open rooms, where the
## building lands in the frame, the triangles drawn, the first floor's
## workstation PCs' states, and every overlay drawn (work icons, the label, the jars), geometry
## in frame px, with the work icons' colours. Read on request, it costs the
## office nothing while no one asks.

const REQUEST_HOOK := "__terrariumOffice3dLive"
const STATE_HOOK := "__terrariumOffice3dLiveState"
const ZONE_NAMES := {
	OfficeWalkways3D.Zone.NONE: "",
	OfficeWalkways3D.Zone.CTO_OFFICE: "ctoOffice",
	OfficeWalkways3D.Zone.BREAK_ROOM: "breakRoom",
}

var _building: OfficeBuilding3D
var _overlays: OfficeOverlays3D
var _camera: OfficeCamera3D
## Kept alive for as long as the page may call it.
var _callback: JavaScriptObject


func _init(building: OfficeBuilding3D, overlays: OfficeOverlays3D, camera: OfficeCamera3D) -> void:
	_building = building
	_overlays = overlays
	_camera = camera
	_callback = JavaScriptBridge.create_callback(_publish)
	JavaScriptBridge.get_interface("window").set(REQUEST_HOOK, _callback)


func _publish(_args: Array) -> void:
	var ground := _building.ground()
	var state := {
		"frames": Engine.get_frames_drawn(),
		"zoom": _camera.zoom,
		"snapshots": _building.roster.snapshots,
		"roster": _building.roster.agents.size(),
		"floors": _floors(),
		"characters": _characters(),
		"cto": _cto(ground.live.cto),
		"leaving": _leaving(),
		"rooms": _open_rooms(ground.rooms),
		"frameBounds": SceneStats3D.frame_bounds(_camera, _building.corners()),
		"triangles": SceneStats3D.triangles(_building),
		"screens": _screens(),
		"hovered": _overlays.hovered_id if _overlays.hovered_id >= 0 else null,
		"label": _label(),
		"jars": _jars(),
		"hasArt": _overlays.has_art(),
		"iconPalette": _icon_palette(),
	}
	JavaScriptBridge.eval("window.%s = %s" % [STATE_HOOK, JSON.stringify(state, "", false, true)])


func _floors() -> Array:
	var floors := []
	for storey in _building.floors:
		floors.append({
			"id": storey.id,
			"name": storey.floor_name,
			"plaque": storey.plaque_text(),
			"colour": _channels(storey.colour()),
			"elevation": storey.position.y,
			"agents": storey.live.placements.keys(),
		})
	return floors


func _leaving() -> int:
	var count := 0
	for storey in _building.floors:
		count += storey.live.leaving.size()
	return count


func _open_rooms(open: OfficeRooms3D) -> Array:
	var rooms := []
	for index in open.rooms.size():
		var walkways := open.walkways[index]
		var region := walkways.region
		rooms.append({
			"origin": [region.position.x, region.position.y],
			"size": [region.size.x, region.size.y],
			"door": {"wall": [walkways.wall.x, walkways.wall.y], "entry": [walkways.entry.x, walkways.entry.y]},
			"walkable": open.rooms[index].walkways.walkable,
		})
	return rooms


func _cto(cto: Character3D) -> Variant:
	if cto == null:
		return null
	return {
		"tile": [cto.tile.x, cto.tile.y],
		"posture": Character3D.Posture.keys()[cto.posture],
		"clip": cto.current_clip(),
		"detail": Character3D.Detail.keys()[cto.detail],
		"root": _vector(cto.position),
		"feet": _point(_camera.frame_point(cto.global_position)),
		"head": _point(_camera.frame_point(cto.head_top())),
	}


func _characters() -> Array:
	var characters := []
	for storey in _building.floors:
		for id in storey.live.placements:
			characters.append(_character(storey, id))
	return characters


func _character(storey: OfficeFloor3D, id: int) -> Dictionary:
	var placement := storey.live.placements[id]
	var character := placement.character
	var agent: AgentRoster.Agent = _building.roster.agents.get(id)
	var place := placement.place
	var seat := place.seat
	var trail := []
	for tile in character.trail:
		trail.append([tile.x, tile.y])
	return {
		"id": id,
		"floor": storey.id,
		"room": place.room,
		"zone": ZONE_NAMES[storey.rooms.walkways[place.room].zone_of(place.tile())],
		"seat": seat.id if seat != null else null,
		"pose": seat.pose if seat != null else null,
		"keyboard": seat.keyboard if seat != null else "",
		"seatRoot": _vector(seat.transform.origin) if seat != null else null,
		"spot": [place.spot.x, place.spot.y] if seat == null else null,
		"destination": [place.destination().x, place.destination().y],
		"tile": [character.tile.x, character.tile.y],
		"posture": Character3D.Posture.keys()[character.posture],
		"detail": Character3D.Detail.keys()[character.detail],
		"moving": placement.is_moving,
		"clip": character.current_clip(),
		"root": _vector(character.position),
		"yawDeg": rad_to_deg(character.facing_yaw()),
		"trail": trail,
		"feet": _point(_camera.frame_point(character.global_position)),
		"head": _point(_camera.frame_point(character.head_top())),
		"active": agent.is_active if agent != null else null,
		"wait": AgentRoster.Wait.keys()[agent.wait] if agent != null else null,
		"icon": _icon(agent, _overlays.icon_rects.get(id)),
	}


func _icon(agent: AgentRoster.Agent, rect: Variant) -> Variant:
	if agent == null or rect == null:
		return null
	var state := WorkIcon3D.state_of(agent, _building.roster.reading_tools)
	return {"state": WorkIcon3D.State.keys()[state], "rect": _rect(rect)}


static func _icon_palette() -> Dictionary:
	var fills := {}
	for state: WorkIcon3D.State in WorkIcon3D.FILLS:
		fills[WorkIcon3D.State.keys()[state]] = _channels(WorkIcon3D.FILLS[state])
	return {"ink": _channels(WorkIcon3D.INK), "fills": fills}


static func _channels(color: Color) -> Array:
	return [color.r8, color.g8, color.b8]


## The first floor's workstation PCs: on every floor they share the layout's uids.
func _screens() -> Dictionary:
	var screens := {}
	for room in _building.ground().rooms.rooms:
		for index in room.placements.size():
			var placement: Dictionary = room.placements[index]
			if placement.state.is_empty():
				continue
			for part in room.models[index].get_children():
				var state: String = part.get_meta("extras", {}).get(FurnitureLibrary3D.STATE_KEY, "")
				if not state.is_empty() and part.visible:
					screens[placement.uid] = state
	return screens


func _label() -> Variant:
	var label := _overlays.label()
	if label.card_rect.size == Vector2i.ZERO:
		return null
	var lines := []
	for line in label.lines:
		lines.append(line.text)
	return {
		"id": label.agent.id,
		"anchor": [label.anchor.x, label.anchor.y],
		"card": _rect(label.card_rect),
		"gauge": _rect(label.gauge_rect) if label.gauge_rect.size != Vector2i.ZERO else null,
		"lines": lines,
	}


func _jars() -> Array:
	var jars := _overlays.jars()
	var published := []
	for index in jars.jar_rects.size():
		var meter := jars.meters[index]
		published.append({"id": meter.id, "beans": QuotaJars.beans_left(meter), "rect": _rect(jars.jar_rects[index])})
	return published


static func _rect(rect: Rect2i) -> Array:
	return [rect.position.x, rect.position.y, rect.size.x, rect.size.y]


static func _point(point: Vector2) -> Array:
	return [point.x, point.y]


static func _vector(point: Vector3) -> Array:
	return [point.x, point.y, point.z]
