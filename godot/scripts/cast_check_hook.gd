class_name CastCheckHook
extends RefCounted

## The web export check's handle on the cast: a page function taking one
## JSON command, and the cast's state published once the frame showing its
## result is drawn. The first command stops the frame clock, so from then on
## only the check moves time on.
##
## A command is a JSON object with an "op":
## - "cast" replaces every character with "characters", each {"id", "sheet",
##   "animation"} and either "seat": [col, row] or "tile": [col, row] and
##   "facing".
## - "walk" walks character "id" along "route", a list of [col, row].
## - "play" switches character "id" to "animation".
## - "advance" moves time on by "seconds", "steps" times, recording the
##   characters after every step as the state's "trace".

const COMMAND_HOOK := "__terrariumGodotCast"
const STATE_HOOK := "__terrariumGodotCastState"

var _cast: OfficeCast
var _commands_handled := 0
## Kept alive for as long as the page may call it.
var _callback: JavaScriptObject


func _init(cast: OfficeCast) -> void:
	_cast = cast
	_callback = JavaScriptBridge.create_callback(_on_command)
	JavaScriptBridge.get_interface("window").set(COMMAND_HOOK, _callback)


func _on_command(args: Array) -> void:
	_cast.set_process(false)
	var command: Variant = JSON.parse_string(str(args[0]))
	var trace := []
	if command is Dictionary:
		trace = await _run(command)
	else:
		push_error("[Godot] cast command %s is not a JSON object" % [args[0]])
	await RenderingServer.frame_post_draw
	_commands_handled += 1
	var state := {"handled": _commands_handled, "characters": _characters_state(), "trace": trace}
	JavaScriptBridge.eval("window.%s = %s" % [STATE_HOOK, JSON.stringify(state, "", false, true)])


## The trace an "advance" records, otherwise empty.
func _run(command: Dictionary) -> Array:
	match command.get("op"):
		"cast":
			await _replace_characters(command.get("characters", []))
		"walk":
			var character := _character(command)
			if character != null:
				var route: Array[Vector2i] = []
				for tile: Variant in command.get("route", []):
					route.append(_tile(tile))
				character.walk(route)
		"play":
			var character := _character(command)
			if character != null:
				character.play(str(command.get("animation")))
		"advance":
			return _advance(float(command.get("seconds", 0)), int(command.get("steps", 1)))
		_:
			push_error("[Godot] unknown cast command %s" % [command])
	return []


func _replace_characters(specs: Array) -> void:
	_cast.remove_all()
	var sheet_ids := PackedStringArray()
	for spec: Variant in specs:
		if spec is Dictionary:
			sheet_ids.append(str(spec.get("sheet")))
	await _cast.load_sheets(sheet_ids)
	for spec: Variant in specs:
		if not spec is Dictionary:
			push_error("[Godot] character %s is not a JSON object" % [spec])
			continue
		var look := OfficeCast.Look.new(str(spec.get("sheet")))
		if spec.has("seat"):
			_cast.add_seated(str(spec.get("id")), look, _tile(spec.get("seat")), str(spec.get("animation")))
		else:
			_cast.add_standing(
				str(spec.get("id")), look, _tile(spec.get("tile")), str(spec.get("facing")), str(spec.get("animation")))


func _advance(seconds: float, steps: int) -> Array:
	var trace := []
	for _step in steps:
		_cast.advance(seconds)
		trace.append(_characters_state())
	return trace


func _character(command: Dictionary) -> OfficeCharacter:
	var character: OfficeCharacter = _cast.characters.get(str(command.get("id")))
	if character == null:
		push_error("[Godot] no character %s in the office" % [command.get("id")])
	return character


func _characters_state() -> Array:
	var state := []
	for id in _cast.characters:
		var character := _cast.characters[id]
		var region := character.region_rect
		state.append({
			"id": id,
			"tile": [character.tile.x, character.tile.y],
			"point": [character.point.x, character.point.y, character.point.z],
			"facing": character.facing,
			"animation": character.animator.animation_name,
			"step": character.animator.step(),
			"region": [region.position.x, region.position.y, region.size.x, region.size.y],
			"flipped": character.flip_h,
			"position": [character.position.x, character.position.y],
		})
	return state


static func _tile(value: Variant) -> Vector2i:
	if value is Array and value.size() == 2:
		return Vector2i(int(value[0]), int(value[1]))
	push_error("[Godot] tile %s is not [col, row]" % [value])
	return Vector2i.ZERO
