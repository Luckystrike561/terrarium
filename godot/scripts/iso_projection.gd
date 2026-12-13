class_name IsoProjection
extends RefCounted

## The office manifest's 2:1 projection. The layout stays on the top-down tile
## grid, and only drawing goes through iso pixels: isoX = x - y,
## isoY = (x + y) / 2 - z, with x and y in world px along +col and +row and
## z in px above the floor.
##
## The 3D office lays the same grid out in world units, one tile per unit:
## x along +col, z along +row, y up. Its orthographic camera looks down 30°
## from the +col +row corner, where a vertical unit spans cos(30°) of the
## 16 √2 iso px a unit spans across the screen. So a height of z iso px is
## z / ISO_PX_PER_UNIT_UP units, and every 3D point lands on the iso pixel
## the 2D office draws it on.

## Iso px a world unit (a tile) spans across the screen, along any horizontal direction.
const ISO_PX_PER_UNIT_ACROSS := 16.0 * sqrt(2.0)
## Iso px a vertical world unit spans on screen.
const ISO_PX_PER_UNIT_UP := 8.0 * sqrt(6.0)

var tile_size: int
var iso_tile_size: Vector2i


func _init(projection: Dictionary) -> void:
	tile_size = int(projection.tileSize)
	iso_tile_size = Vector2i(int(projection.isoTileWidth), int(projection.isoTileHeight))


## Iso position of the world point (x, y) at height z, all in px.
static func iso_of(x: float, y: float, z: float) -> Vector2:
	return Vector2(x - y, (x + y) / 2 - z)


## Iso position of the top vertex of tile (col, row).
func tile_corner(col: float, row: float) -> Vector2:
	return Vector2((col - row) * tile_size, (col + row) * tile_size / 2.0)


## Top-left of a floor tile's diamond, or of a wall sprite `height` px tall.
func tile_sprite_origin(col: float, row: float, height := 0.0) -> Vector2:
	return tile_corner(col, row) - Vector2(iso_tile_size.x / 2.0, height)


## Top-left of a carpet piece: a tile diamond centred on the junction (tile corner) col, row.
func carpet_piece_origin(col: float, row: float) -> Vector2:
	return tile_corner(col, row) - Vector2(iso_tile_size) / 2.0


## Screen box of a tile rectangle: its diamond, raised by `raise_px`.
func bounds_rect(tiles: Rect2i, raise_px: int) -> Rect2:
	var top := tile_corner(tiles.position.x, tiles.position.y)
	var right := tile_corner(tiles.end.x, tiles.position.y)
	var bottom := tile_corner(tiles.end.x, tiles.end.y)
	var left := tile_corner(tiles.position.x, tiles.end.y)
	var start := Vector2(left.x, top.y - raise_px)
	return Rect2(start, Vector2(right.x, bottom.y) - start)


## The 3D office's position of the world point (x, y) px at height z iso px.
func to_3d(point: Vector3) -> Vector3:
	return Vector3(point.x / tile_size, point.z / ISO_PX_PER_UNIT_UP, point.y / tile_size)


## World units of a height of `iso_px`.
static func units_up(iso_px: float) -> float:
	return iso_px / ISO_PX_PER_UNIT_UP


## Square top-down texture → the iso diamond of a tile, nearest sampled,
## twice as wide as the texture is tall.
static func project_to_diamond(square: Image) -> Image:
	var size := square.get_height()
	var width := size * 2
	var diamond := Image.create_empty(width, size, false, Image.FORMAT_RGBA8)
	for y in size:
		for x in width:
			var u := x + 0.5 - size
			var v := y + 0.5
			var source_x := floori(v + u / 2)
			var source_y := floori(v - u / 2)
			if source_x >= 0 and source_y >= 0 and source_x < size and source_y < size:
				diamond.set_pixel(x, y, square.get_pixel(source_x, source_y))
	return diamond
