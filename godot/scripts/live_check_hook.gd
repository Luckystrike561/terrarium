class_name LiveCheckHook
extends RefCounted

## The web export check's view of the live office: once the frame showing a
## roster change is drawn, how many snapshots the roster took and every
## agent's character on screen, published as STATE_HOOK.

const STATE_HOOK := "__terrariumGodotLive"

var _live: OfficeLive
var _is_publishing := false


func _init(live: OfficeLive) -> void:
	_live = live
	_live.synced.connect(_publish)
	_publish()


func _publish() -> void:
	if _is_publishing:
		return
	_is_publishing = true
	await RenderingServer.frame_post_draw
	_is_publishing = false
	var characters := []
	for id in _live.placements:
		var placement := _live.placements[id]
		if placement.character == null:
			continue
		var seat_id: Variant = null
		if placement.seat != null:
			seat_id = placement.seat.id
		characters.append({
			"id": id,
			"sheet": placement.look.sheet_id,
			"hueShift": placement.look.hue_shift,
			"seat": seat_id,
			"tile": [placement.character.tile.x, placement.character.tile.y],
			"animation": placement.character.animator.animation_name,
		})
	var state := {"snapshots": _live.roster.snapshots, "characters": characters}
	JavaScriptBridge.eval("window.%s = %s" % [STATE_HOOK, JSON.stringify(state)])
