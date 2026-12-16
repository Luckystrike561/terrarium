class_name LiveCheckHook3D
extends RefCounted

## The 3D scene's check's view of the live office, read when the check asks:
## a page function that writes, synchronously, how many agents the roster
## holds, every agent's character (seat, standing spot, tile, posture, body,
## clip, the tiles it walked, where its feet and the top of its head land in
## the frame), the characters on their way out, the triangles drawn, every
## workstation PC's state, and every overlay drawn (work icons, the label,
## the jars), geometry in frame px, with the work icons' colours. Read on
## request, it costs the office nothing while no one asks.

const REQUEST_HOOK := "__terrariumOffice3dLive"
const STATE_HOOK := "__terrariumOffice3dLiveState"

var _live: OfficeLive3D
var _overlays: OfficeOverlays3D
var _camera: OfficeCamera3D
var _room: OfficeRoom3D
## Kept alive for as long as the page may call it.
var _callback: JavaScriptObject


func _init(live: OfficeLive3D, overlays: OfficeOverlays3D, camera: OfficeCamera3D, room: OfficeRoom3D) -> void:
	_live = live
	_overlays = overlays
	_camera = camera
	_room = room
	_callback = JavaScriptBridge.create_callback(_publish)
	JavaScriptBridge.get_interface("window").set(REQUEST_HOOK, _callback)


func _publish(_args: Array) -> void:
	var state := {
		"frames": Engine.get_frames_drawn(),
		"zoom": _camera.zoom,
		"snapshots": _live.roster.snapshots,
		"roster": _live.roster.agents.size(),
		"characters": _characters(),
		"leaving": _live.leaving.size(),
		"triangles": SceneStats3D.triangles(_room) + SceneStats3D.triangles(_live),
		"screens": _screens(),
		"hovered": _overlays.hovered_id if _overlays.hovered_id >= 0 else null,
		"label": _label(),
		"jars": _jars(),
		"hasArt": _overlays.has_art(),
		"iconPalette": _icon_palette(),
	}
	JavaScriptBridge.eval("window.%s = %s" % [STATE_HOOK, JSON.stringify(state, "", false, true)])


func _characters() -> Array:
	var characters := []
	for id in _live.placements:
		var placement := _live.placements[id]
		var character := placement.character
		var agent: AgentRoster.Agent = _live.roster.agents.get(id)
		var trail := []
		for tile in character.trail:
			trail.append([tile.x, tile.y])
		characters.append({
			"id": id,
			"seat": placement.seat.id if placement.seat != null else null,
			"pose": placement.seat.pose if placement.seat != null else null,
			"seatRoot": _vector(placement.seat.transform.origin) if placement.seat != null else null,
			"spot": [placement.spot.x, placement.spot.y] if placement.seat == null else null,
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
		})
	return characters


func _icon(agent: AgentRoster.Agent, rect: Variant) -> Variant:
	if agent == null or rect == null:
		return null
	var state := WorkIcon3D.state_of(agent, _live.roster.reading_tools)
	return {"state": WorkIcon3D.State.keys()[state], "rect": _rect(rect)}


static func _icon_palette() -> Dictionary:
	var fills := {}
	for state: WorkIcon3D.State in WorkIcon3D.FILLS:
		fills[WorkIcon3D.State.keys()[state]] = _channels(WorkIcon3D.FILLS[state])
	return {"ink": _channels(WorkIcon3D.INK), "fills": fills}


static func _channels(color: Color) -> Array:
	return [color.r8, color.g8, color.b8]


func _screens() -> Dictionary:
	var screens := {}
	for index in _room.placements.size():
		var placement: Dictionary = _room.placements[index]
		if placement.state.is_empty():
			continue
		for part in _room.models[index].get_children():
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
