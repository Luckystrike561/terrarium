class_name OfficeSeats
extends RefCounted

## The seats of a layout: one on every footprint tile of every item the
## manifest gives a seat height. A seat faces the way the current client
## seats its sitter: the item's orientation, else the first adjacent desk
## tile, else down.

const ORIENTATION_FACINGS: Dictionary[String, String] = {
	"front": "down", "back": "up", "right": "right", "left": "left"}
## A seat with no orientation looks for a desk tile in this order.
const DESK_FACINGS: Array[String] = ["up", "down", "left", "right"]
const DESK_CATEGORY := "desks"
const DEFAULT_FACING := "down"

## Seat tile → Seat.
var _seats: Dictionary[Vector2i, Seat] = {}


class Seat:
	var tile: Vector2i
	## The seat point: the tile's centre in world px (x, y), at the seat
	## height of the item it belongs to (z).
	var point: Vector3
	var facing: String


func _init(layout: OfficeLayout, manifest: OfficeManifest) -> void:
	var desk_tiles := {}
	for item in layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = manifest.furniture.get(item.type)
		if frame != null and frame.category == DESK_CATEGORY:
			for tile in _footprint_tiles(item, frame):
				desk_tiles[tile] = true
	var tile_size := manifest.projection.tile_size
	for item in layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = manifest.furniture.get(item.type)
		if frame == null or frame.seat_z < 0:
			continue
		for tile in _footprint_tiles(item, frame):
			if _seats.has(tile):
				continue
			var seat := Seat.new()
			seat.tile = tile
			seat.point = Vector3((tile.x + 0.5) * tile_size, (tile.y + 0.5) * tile_size, frame.seat_z)
			seat.facing = _facing(frame, tile, desk_tiles)
			_seats[tile] = seat


## The seat on `tile`, or null.
func find(tile: Vector2i) -> Seat:
	return _seats.get(tile)


static func _facing(frame: OfficeManifest.FurnitureFrame, tile: Vector2i, desk_tiles: Dictionary) -> String:
	if ORIENTATION_FACINGS.has(frame.orientation):
		return ORIENTATION_FACINGS[frame.orientation]
	for facing in DESK_FACINGS:
		if desk_tiles.has(tile + OfficeManifest.FACING_STEPS[facing]):
			return facing
	return DEFAULT_FACING


static func _footprint_tiles(item: OfficeLayout.PlacedFurniture, frame: OfficeManifest.FurnitureFrame) -> Array[Vector2i]:
	var tiles: Array[Vector2i] = []
	for row in frame.footprint.y:
		for col in frame.footprint.x:
			tiles.append(Vector2i(item.col + col, item.row + row))
	return tiles
