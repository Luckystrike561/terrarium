class_name OfficeManifest
extends RefCounted

## The parts of assets/office-manifest.json the office needs: the
## projection, the tile textures, every furniture frame a layout may place
## and how character sheets are cut, faced and played.

const SCHEMA_VERSION := 1
## Facing → the grid step a character with that facing looks along.
const FACING_STEPS: Dictionary[String, Vector2i] = {
	"down": Vector2i(0, 1), "up": Vector2i(0, -1), "right": Vector2i(1, 0), "left": Vector2i(-1, 0)}
## The role of the sheets agents are drawn from.
const AGENT_SHEET_ROLE := "agent"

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
	## The catalog item the frame is a variant of, which the 3D office's model is named after.
	var item_id: String
	var file: String
	var anchor: Vector2i
	var footprint: Vector2i
	var category: String
	var placement: String
	var orientation: String
	## "on", "off", or "" for an item with one state.
	var state: String
	## The item's top above the floor, in iso px. A surface item's includes the desk it stands on.
	var height_z: int
	## Seat surface above the floor, or -1 for an item nothing sits on.
	var seat_z: int


## Every character sheet shares one frame grid: a row per drawn facing, a
## column per frame.
class Characters:
	var frame_size: Vector2i
	## Frame pixel on the floor point under a standing character's feet.
	var anchor: Vector2i
	## Frame pixel on the seat point of a seated character.
	var seated_anchor: Vector2i
	## Facing name → CharacterFacing.
	var facings: Dictionary[String, CharacterFacing] = {}
	## Animation name → CharacterAnimation.
	var animations: Dictionary[String, CharacterAnimation] = {}
	## Sheet id → file.
	var sheet_files: Dictionary[String, String] = {}
	## The agent sheets' ids in palette order: palette p is drawn from the
	## p-th, counting round when the palette outnumbers them.
	var agent_sheet_ids := PackedStringArray()


class CharacterFacing:
	var row: int
	## The row is drawn flipped horizontally.
	var mirrored: bool


class CharacterAnimation:
	## Sheet columns in play order.
	var columns := PackedInt32Array()
	var frame_duration_sec: float
	## Drawn with the seated anchor on a seat point, not the anchor on the floor.
	var seated: bool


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
				entry.item_id = item.id
				entry.file = frame.file
				entry.anchor = Vector2i(int(variant.anchor.x), int(variant.anchor.y))
				entry.footprint = Vector2i(int(variant.footprint.width), int(variant.footprint.depth))
				entry.category = item.category
				entry.placement = item.placement
				entry.orientation = variant.orientation if variant.orientation != null else ""
				entry.state = variant.state if variant.state != null else ""
				entry.height_z = int(item.heightZ)
				entry.seat_z = int(item.seatZ) if item.seatZ != null else -1
				furniture[frame.id] = entry
	characters = _read_characters(document.characters)


static func _read_characters(document: Dictionary) -> Characters:
	var result := Characters.new()
	result.frame_size = Vector2i(int(document.frameSize.width), int(document.frameSize.height))
	result.anchor = Vector2i(int(document.anchor.x), int(document.anchor.y))
	result.seated_anchor = Vector2i(int(document.seatedAnchor.x), int(document.seatedAnchor.y))
	for entry: Dictionary in document.facings:
		var facing := CharacterFacing.new()
		facing.row = int(entry.row)
		facing.mirrored = bool(entry.mirrored)
		result.facings[entry.facing] = facing
	for entry: Dictionary in document.animations:
		var animation := CharacterAnimation.new()
		for column: Variant in entry.frames:
			animation.columns.append(int(column))
		animation.frame_duration_sec = float(entry.frameDurationSec)
		animation.seated = bool(entry.seated)
		result.animations[entry.name] = animation
	for sheet: Dictionary in document.sheets:
		result.sheet_files[sheet.id] = sheet.file
		if sheet.role == AGENT_SHEET_ROLE:
			result.agent_sheet_ids.append(sheet.id)
	return result
