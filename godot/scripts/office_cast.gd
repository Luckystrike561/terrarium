class_name OfficeCast
extends Node

## The characters in the office by id, moved on every frame. Live state
## places the agents' characters, and the web export check places its own.
## Each kind of office makes its own characters from a look and stages them
## among its walls and furniture.

## After the office clock moved on by `seconds`: every frame, or when the web export check steps it.
signal advanced(seconds: float)

## Character id → character, in the order they joined, which is the order
## the 2D office's draw order breaks ties in.
var characters: Dictionary[String, OfficeCharacter] = {}

var _manifest: OfficeManifest
var _seats: OfficeSeats


## What a character is drawn from: the manifest's sheet, its hue turned by
## `hue_shift` degrees as the current client turns it for agents past the
## last sheet.
class Look:
	var sheet_id: String
	var hue_shift: int

	func _init(look_sheet_id: String, look_hue_shift := 0) -> void:
		sheet_id = look_sheet_id
		hue_shift = look_hue_shift

	func key() -> String:
		return "%s:%d" % [sheet_id, hue_shift]


func _init(manifest: OfficeManifest, seats: OfficeSeats) -> void:
	name = "Cast"
	_manifest = manifest
	_seats = seats


func _process(delta: float) -> void:
	advance(delta)


## Gets every look of `sheet_ids` ready to draw. Ids the manifest does not
## know are logged.
func load_sheets(_sheet_ids: PackedStringArray) -> void:
	pass


func has_sheet(_sheet_id: String) -> bool:
	return false


## A new character standing on the centre of `tile`, or null, with the
## reason logged, when it cannot join or stand there.
func add_standing(id: String, look: Look, tile: Vector2i, facing: String, animation_name: String) -> OfficeCharacter:
	var character := _new_checked(id, look)
	if character == null:
		return null
	if not character.stand(tile, facing, animation_name):
		_discard(character)
		return null
	return _join(id, character)


## A new character on the seat of `seat_tile`, or null, with the reason
## logged, when it cannot join or there is no seat there.
func add_seated(id: String, look: Look, seat_tile: Vector2i, animation_name: String) -> OfficeCharacter:
	var seat := _seats.find(seat_tile)
	if seat == null:
		push_error("[Godot] no seat on tile %s" % [seat_tile])
		return null
	var character := _new_checked(id, look)
	if character == null:
		return null
	if not character.sit(seat, animation_name):
		_discard(character)
		return null
	return _join(id, character)


## Takes character `id` out of the office, when it is in it.
func remove(id: String) -> void:
	var character: OfficeCharacter = characters.get(id)
	if character == null:
		return
	characters.erase(id)
	_leave(character)


func remove_all() -> void:
	for character in characters.values():
		_leave(character)
	characters.clear()


func advance(seconds: float) -> void:
	for character in characters.values():
		character.advance(seconds)
	if not characters.is_empty():
		_moved()
	advanced.emit(seconds)


## A character drawn from `look`, not yet in the office.
func _new_character(_look: Look) -> OfficeCharacter:
	return null


## Puts `character` among the office's walls and furniture.
func _stage(_character: OfficeCharacter) -> void:
	pass


## Takes `character` out of the office's view.
func _leave(_character: OfficeCharacter) -> void:
	pass


## Lets go of a character that never joined.
func _discard(_character: OfficeCharacter) -> void:
	pass


## After characters moved on the office clock.
func _moved() -> void:
	pass


func _new_checked(id: String, look: Look) -> OfficeCharacter:
	if characters.has(id):
		push_error("[Godot] a character %s is in the office already" % id)
		return null
	if not has_sheet(look.sheet_id):
		push_error("[Godot] character sheet %s is not loaded" % look.sheet_id)
		return null
	return _new_character(look)


func _join(id: String, character: OfficeCharacter) -> OfficeCharacter:
	characters[id] = character
	_stage(character)
	return character
