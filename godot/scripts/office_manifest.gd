class_name OfficeManifest
extends RefCounted

## The parts of assets/office-manifest.json the office needs: the projection,
## the tile textures, every furniture frame a layout may place and the
## character sheets.

const SCHEMA_VERSION := 1

var projection: IsoProjection
var void_tile: int
var wall_tile: int
var wall_solid_height: int
var wall_glass_height: int
## Layout floor tile value → texture file.
var floor_files: Dictionary[int, String] = {}
## Carpet variant → marching-squares sheet file.
var carpet_files: Dictionary[int, String] = {}
var carpet_piece_size: Vector2i
var carpet_grid_columns: int
## Corner name (nw, ne, se, sw) → marching-squares bit.
var carpet_corner_bits: Dictionary[String, int] = {}
## Catalog id → FurnitureFrame.
var furniture: Dictionary[String, FurnitureFrame] = {}
var characters: Characters


class FurnitureFrame:
	var file: String
	var anchor: Vector2i
	var footprint: Vector2i
	var category: String
	var placement: String
	var orientation: String
	## Height of the item's highest surface above the floor, in px.
	var height_z: int
	## Seat surface height of a sittable item, or -1.
	var seat_z: int
	## Height above which a backrest stands, or -1 for an item without one.
	var occlusion_split_z: int


class Characters:
	var frame_size: Vector2i
	## The frame pixel on the floor under a standing character's feet.
	var anchor: Vector2i
	## The frame pixel on the seat point of a seated character.
	var seated_anchor: Vector2i
	## Frame name → column in a sheet.
	var frame_columns: Dictionary[String, int] = {}
	## Facing → [sheet row, mirrored].
	var facings: Dictionary[String, Array] = {}
	## Sheet id → file.
	var sheet_files: Dictionary[String, String] = {}


## Null, with the reason logged, when the text is not a manifest this client reads.
static func parse(text: String) -> OfficeManifest:
	var document: Variant = JSON.parse_string(text)
	if not document is Dictionary:
		push_error("[Godot] office manifest is not a JSON object")
		return null
	var version := int(document.get("schemaVersion", -1))
	if version != SCHEMA_VERSION:
		push_error("[Godot] office manifest schemaVersion %d, this client reads %d" % [version, SCHEMA_VERSION])
		return null
	var manifest := OfficeManifest.new()
	manifest._read(document)
	return manifest


func _read(document: Dictionary) -> void:
	projection = IsoProjection.new(document.projection)
	var tiles: Dictionary = document.tiles
	void_tile = int(tiles.voidTile)
	wall_tile = int(tiles.wall.tile)
	wall_solid_height = int(tiles.wall.solidHeight)
	wall_glass_height = int(tiles.wall.glassHeight)
	for texture: Dictionary in tiles.floor.textures:
		floor_files[int(texture.tile)] = texture.file
	var carpet: Dictionary = tiles.carpet
	carpet_piece_size = Vector2i(int(carpet.pieceSize.width), int(carpet.pieceSize.height))
	carpet_grid_columns = int(carpet.grid.columns)
	for corner: String in carpet.cornerBits:
		carpet_corner_bits[corner] = int(carpet.cornerBits[corner])
	for texture: Dictionary in carpet.textures:
		carpet_files[int(texture.variant)] = texture.file
	for item: Dictionary in document.furniture:
		for variant: Dictionary in item.variants:
			for frame: Dictionary in variant.frames:
				var entry := FurnitureFrame.new()
				entry.file = frame.file
				entry.anchor = Vector2i(int(variant.anchor.x), int(variant.anchor.y))
				entry.footprint = Vector2i(int(variant.footprint.width), int(variant.footprint.depth))
				entry.category = item.category
				entry.placement = item.placement
				entry.orientation = variant.orientation if variant.orientation != null else ""
				entry.height_z = int(item.heightZ)
				entry.seat_z = int(item.seatZ) if item.seatZ != null else -1
				entry.occlusion_split_z = int(item.occlusionSplitZ) if item.occlusionSplitZ != null else -1
				furniture[frame.id] = entry
	characters = _read_characters(document.characters)


static func _read_characters(document: Dictionary) -> Characters:
	var result := Characters.new()
	result.frame_size = Vector2i(int(document.frameSize.width), int(document.frameSize.height))
	result.anchor = Vector2i(int(document.anchor.x), int(document.anchor.y))
	result.seated_anchor = Vector2i(int(document.seatedAnchor.x), int(document.seatedAnchor.y))
	for column in document.frameNames.size():
		result.frame_columns[document.frameNames[column]] = column
	for facing: Dictionary in document.facings:
		result.facings[facing.facing] = [int(facing.row), bool(facing.mirrored)]
	for sheet: Dictionary in document.sheets:
		result.sheet_files[sheet.id] = sheet.file
	return result
