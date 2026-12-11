class_name LiveCheckHook
extends RefCounted

## The web export check's view of the live office: once the frame showing a
## roster or overlay change is drawn, how many snapshots the roster took,
## every agent's character on screen with its status badge and speech
## bubble, the agent hovered with its activity label, and the quota jars
## with the readout of the one hovered, published as STATE_HOOK. Geometry is
## in frame px.

const STATE_HOOK := "__terrariumGodotLive"

var _live: OfficeLive
var _overlays: OfficeOverlays
var _is_publishing := false


func _init(live: OfficeLive, overlays: OfficeOverlays) -> void:
	_live = live
	_overlays = overlays
	_live.synced.connect(_publish)
	_overlays.changed.connect(_publish)
	_publish()


func _publish() -> void:
	if _is_publishing:
		return
	_is_publishing = true
	await RenderingServer.frame_post_draw
	_is_publishing = false
	var state := {
		"snapshots": _live.roster.snapshots,
		"characters": _characters(),
		"hovered": _overlays.hovered_id if _overlays.hovered_id >= 0 else null,
		"label": _label(),
		"jars": _jars(),
		"readout": _readout(),
	}
	JavaScriptBridge.eval("window.%s = %s" % [STATE_HOOK, JSON.stringify(state)])


func _characters() -> Array:
	var characters := []
	for id in _live.placements:
		var placement := _live.placements[id]
		if placement.character == null:
			continue
		var seat_id: Variant = null
		if placement.seat != null:
			seat_id = placement.seat.id
		var agent: AgentRoster.Agent = _live.roster.agents[id]
		characters.append({
			"id": id,
			"sheet": placement.look.sheet_id,
			"hueShift": placement.look.hue_shift,
			"seat": seat_id,
			"tile": [placement.character.tile.x, placement.character.tile.y],
			"animation": placement.character.animator.animation_name,
			"badge": OfficeOverlays.BADGE_SPRITES[OfficeOverlays.badge_of(agent)] if _overlays.has_art() else null,
			"bubble": _bubble(agent),
		})
	return characters


func _bubble(agent: AgentRoster.Agent) -> Variant:
	var sprite_name := OfficeOverlays.bubble_of(agent)
	if sprite_name.is_empty() or not _overlays.has_art():
		return null
	return {"sprite": sprite_name, "alpha": OfficeOverlays.bubble_alpha(agent)}


func _label() -> Variant:
	var label := _overlays.label()
	if label.card_rect.size == Vector2i.ZERO:
		return null
	var lines := []
	for line in label.lines:
		lines.append({"text": line.text, "color": line.color.to_html(false), "bold": line.is_bold})
	return {
		"id": label.agent.id,
		"anchor": [label.anchor.x, label.anchor.y],
		"card": _rect(label.card_rect),
		"text": _rect(label.text_rect),
		"dot": _rect(label.dot_rect) if label.dot_rect.size != Vector2i.ZERO else null,
		"gauge": _rect(label.gauge_rect) if label.gauge_rect.size != Vector2i.ZERO else null,
		"lines": lines,
	}


func _jars() -> Array:
	var jars := _overlays.jars()
	var published := []
	for i in jars.jar_rects.size():
		var meter := jars.meters[i]
		published.append({
			"id": meter.id,
			"beans": QuotaJars.beans_left(meter),
			"empty": QuotaJars.is_empty_jar(meter),
			"unavailable": not meter.is_available,
			"stale": meter.is_stale,
			"rect": _rect(jars.jar_rects[i]),
		})
	return published


func _readout() -> Variant:
	var jars := _overlays.jars()
	if jars.readout_rect.size == Vector2i.ZERO:
		return null
	var lines := []
	for line in jars.readout_lines:
		lines.append(line.text)
	return {"id": jars.meters[jars.hovered].id, "rect": _rect(jars.readout_rect), "lines": lines}


static func _rect(rect: Rect2i) -> Array:
	return [rect.position.x, rect.position.y, rect.size.x, rect.size.y]
