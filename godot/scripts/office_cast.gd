class_name OfficeCast
extends Node

## The characters in the office by id, moved on every frame and kept in the
## map's draw order. Until live state places them, only the web export
## check does.

## Character id → character, in the order they joined, which is the order
## the draw order breaks ties in.
var characters: Dictionary[String, OfficeCharacter] = {}

var _map: OfficeMap
var _manifest: OfficeManifest
var _seats: OfficeSeats
var _assets: OfficeAssets
## Sheet id → texture, for every sheet fetched so far.
var _sheets: Dictionary[String, ImageTexture] = {}


func _init(map: OfficeMap, manifest: OfficeManifest, seats: OfficeSeats, assets: OfficeAssets) -> void:
	name = "Cast"
	_map = map
	_manifest = manifest
	_seats = seats
	_assets = assets


func _process(delta: float) -> void:
	advance(delta)


## Fetches every sheet of `sheet_ids` not fetched yet. Ids the manifest does
## not know are logged.
func load_sheets(sheet_ids: PackedStringArray) -> void:
	var files := {}
	for id in sheet_ids:
		if _sheets.has(id):
			continue
		if not _manifest.characters.sheet_files.has(id):
			push_error("[Godot] the office manifest has no character sheet %s" % id)
			continue
		files[_manifest.characters.sheet_files[id]] = true
	if files.is_empty():
		return
	var images := await _assets.fetch_images(PackedStringArray(files.keys()))
	for id in sheet_ids:
		var image: Image = images.get(_manifest.characters.sheet_files.get(id, ""))
		if image != null and not _sheets.has(id):
			_sheets[id] = ImageTexture.create_from_image(image)


## A new character standing on the centre of `tile`, or null, with the
## reason logged, when it cannot join or stand there.
func add_standing(id: String, sheet_id: String, tile: Vector2i, facing: String, animation_name: String) -> OfficeCharacter:
	var character := _new_character(id, sheet_id)
	if character == null:
		return null
	if not character.stand(tile, facing, animation_name):
		character.free()
		return null
	return _join(id, character)


## A new character on the seat of `seat_tile`, or null, with the reason
## logged, when it cannot join or there is no seat there.
func add_seated(id: String, sheet_id: String, seat_tile: Vector2i, animation_name: String) -> OfficeCharacter:
	var seat := _seats.find(seat_tile)
	if seat == null:
		push_error("[Godot] no seat on tile %s" % [seat_tile])
		return null
	var character := _new_character(id, sheet_id)
	if character == null:
		return null
	if not character.sit(seat, animation_name):
		character.free()
		return null
	return _join(id, character)


func remove_all() -> void:
	for character in characters.values():
		_map.remove_character(character)
		character.queue_free()
	characters.clear()
	_map.sort_entities()


func advance(seconds: float) -> void:
	if characters.is_empty():
		return
	for character in characters.values():
		character.advance(seconds)
	_map.sort_entities()


func _new_character(id: String, sheet_id: String) -> OfficeCharacter:
	if characters.has(id):
		push_error("[Godot] a character %s is in the office already" % id)
		return null
	if not _sheets.has(sheet_id):
		push_error("[Godot] character sheet %s is not loaded" % sheet_id)
		return null
	return OfficeCharacter.new(_manifest.characters, _manifest.projection.tile_size, _sheets[sheet_id])


func _join(id: String, character: OfficeCharacter) -> OfficeCharacter:
	characters[id] = character
	_map.add_character(character)
	_map.sort_entities()
	return character
