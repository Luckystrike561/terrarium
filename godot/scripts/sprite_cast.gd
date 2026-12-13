class_name SpriteCast
extends OfficeCast

## The 2D office's characters: sprites cut from the manifest's sheets, each
## sheet fetched when a character is first drawn from it and hue-shifted
## when asked, kept in the office map's draw order.

var _map: OfficeMap
var _assets: OfficeAssets
## Sheet id → image, for every sheet fetched so far.
var _sheets: Dictionary[String, Image] = {}
## Look key → texture, for every look drawn so far.
var _textures: Dictionary[String, ImageTexture] = {}


func _init(map: OfficeMap, manifest: OfficeManifest, seats: OfficeSeats, assets: OfficeAssets) -> void:
	super(manifest, seats)
	_map = map
	_assets = assets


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


func _new_character(look: Look) -> OfficeCharacter:
	return SpriteCharacter.new(_manifest.characters, _manifest.projection.tile_size, _texture(look))


func _stage(character: OfficeCharacter) -> void:
	_map.add_character(character)


func _leave(character: OfficeCharacter) -> void:
	_map.remove_character(character)
	(character as SpriteCharacter).sprite.queue_free()


func _discard(character: OfficeCharacter) -> void:
	(character as SpriteCharacter).sprite.free()


func _moved() -> void:
	_map.sort_entities()


func _texture(look: Look) -> ImageTexture:
	var key := look.key()
	if not _textures.has(key):
		var image := _sheets[look.sheet_id]
		if look.hue_shift != 0:
			image = Colorize.adjust(image, {"h": look.hue_shift, "s": 0, "b": 0, "c": 0})
		_textures[key] = ImageTexture.create_from_image(image)
	return _textures[key]
