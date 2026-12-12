class_name OfficeCast
extends Node

## The characters in the office by id, moved on every frame and kept in the
## map's draw order. Live state places the agents' characters, and the web
## export check places its own.

## After the office clock moved on by `seconds`: every frame, or when the web export check steps it.
signal advanced(seconds: float)

## Character id → character, in the order they joined, which is the order
## the draw order breaks ties in.
var characters: Dictionary[String, OfficeCharacter] = {}

var _map: OfficeMap
var _manifest: OfficeManifest
var _seats: OfficeSeats
var _assets: OfficeAssets
## Sheet id → image, for every sheet fetched so far.
var _sheets: Dictionary[String, Image] = {}
## Look key → texture, for every look drawn so far.
var _textures: Dictionary[String, ImageTexture] = {}


## What a character is drawn from: a sheet, its hue turned by `hue_shift`
## degrees as the current client turns it for agents past the last sheet.
class Look:
	var sheet_id: String
	var hue_shift: int

	func _init(look_sheet_id: String, look_hue_shift := 0) -> void:
		sheet_id = look_sheet_id
		hue_shift = look_hue_shift

	func key() -> String:
		return "%s:%d" % [sheet_id, hue_shift]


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
			_sheets[id] = image


func has_sheet(sheet_id: String) -> bool:
	return _sheets.has(sheet_id)


## A new character standing on the centre of `tile`, or null, with the
## reason logged, when it cannot join or stand there.
func add_standing(id: String, look: Look, tile: Vector2i, facing: String, animation_name: String) -> OfficeCharacter:
	var character := _new_character(id, look)
	if character == null:
		return null
	if not character.stand(tile, facing, animation_name):
		character.free()
		return null
	return _join(id, character)


## A new character on the seat of `seat_tile`, or null, with the reason
## logged, when it cannot join or there is no seat there.
func add_seated(id: String, look: Look, seat_tile: Vector2i, animation_name: String) -> OfficeCharacter:
	var seat := _seats.find(seat_tile)
	if seat == null:
		push_error("[Godot] no seat on tile %s" % [seat_tile])
		return null
	var character := _new_character(id, look)
	if character == null:
		return null
	if not character.sit(seat, animation_name):
		character.free()
		return null
	return _join(id, character)


## Takes character `id` out of the office, when it is in it.
func remove(id: String) -> void:
	var character: OfficeCharacter = characters.get(id)
	if character == null:
		return
	characters.erase(id)
	_map.remove_character(character)
	character.queue_free()


func remove_all() -> void:
	for character in characters.values():
		_map.remove_character(character)
		character.queue_free()
	characters.clear()


func advance(seconds: float) -> void:
	for character in characters.values():
		character.advance(seconds)
	if not characters.is_empty():
		_map.sort_entities()
	advanced.emit(seconds)


func _new_character(id: String, look: Look) -> OfficeCharacter:
	if characters.has(id):
		push_error("[Godot] a character %s is in the office already" % id)
		return null
	if not _sheets.has(look.sheet_id):
		push_error("[Godot] character sheet %s is not loaded" % look.sheet_id)
		return null
	return OfficeCharacter.new(_manifest.characters, _manifest.projection.tile_size, _texture(look))


func _texture(look: Look) -> ImageTexture:
	var key := look.key()
	if not _textures.has(key):
		var image := _sheets[look.sheet_id]
		if look.hue_shift != 0:
			image = Colorize.adjust(image, {"h": look.hue_shift, "s": 0, "b": 0, "c": 0})
		_textures[key] = ImageTexture.create_from_image(image)
	return _textures[key]


func _join(id: String, character: OfficeCharacter) -> OfficeCharacter:
	characters[id] = character
	_map.add_character(character)
	return character
