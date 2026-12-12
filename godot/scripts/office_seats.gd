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

## Seat tile → Seat, in layout order.
var _seats: Dictionary[Vector2i, Seat] = {}
## Seat id → Seat.
var _seats_by_id: Dictionary[String, Seat] = {}


class Seat:
	## The current client's name for the seat, which saved seat assignments
	## use: the item's uid on its first footprint tile, then uid:1, uid:2…
	var id: String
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
			for tile in footprint_tiles(item, frame):
				desk_tiles[tile] = true
	var tile_size := manifest.projection.tile_size
	for item in layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = manifest.furniture.get(item.type)
		if frame == null or frame.seat_z < 0:
			continue
		var tiles := footprint_tiles(item, frame)
		for index in tiles.size():
			var tile := tiles[index]
			if _seats.has(tile):
				continue
			var seat := Seat.new()
			seat.id = item.uid if index == 0 else "%s:%d" % [item.uid, index]
			seat.tile = tile
			seat.point = Vector3((tile.x + 0.5) * tile_size, (tile.y + 0.5) * tile_size, frame.seat_z)
			seat.facing = _facing(frame, tile, desk_tiles)
			_seats[tile] = seat
			_seats_by_id[seat.id] = seat


## The seat on `tile`, or null.
func find(tile: Vector2i) -> Seat:
	return _seats.get(tile)


## The seat named `id`, or null.
func find_by_id(id: String) -> Seat:
	return _seats_by_id.get(id)


## Every seat, in layout order.
func list() -> Array[Seat]:
	var seats: Array[Seat] = []
	seats.assign(_seats.values())
	return seats


static func _facing(frame: OfficeManifest.FurnitureFrame, tile: Vector2i, desk_tiles: Dictionary) -> String:
	if ORIENTATION_FACINGS.has(frame.orientation):
		return ORIENTATION_FACINGS[frame.orientation]
	for facing in DESK_FACINGS:
		if desk_tiles.has(tile + OfficeManifest.FACING_STEPS[facing]):
			return facing
	return DEFAULT_FACING


## The tiles `item` stands on, row by row.
static func footprint_tiles(item: OfficeLayout.PlacedFurniture, frame: OfficeManifest.FurnitureFrame) -> Array[Vector2i]:
	var tiles: Array[Vector2i] = []
	for row in frame.footprint.y:
		for col in frame.footprint.x:
			tiles.append(Vector2i(item.col + col, item.row + row))
	return tiles
