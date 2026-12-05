class_name IsoProjection
extends RefCounted

## The office manifest's 2:1 projection. The layout stays on the top-down tile
## grid, and only drawing goes through iso pixels: isoX = x - y,
## isoY = (x + y) / 2 - z, with x and y in world px along +col and +row and
## z in px above the floor.
##
## The 3D scene holds the same world: x along +col and z along +row in px, y
## up. An orthographic camera looking down at 30° along the tile diagonal
## draws it as exactly that 2:1 view, a ground px across a tile diagonal
## spanning SCREEN_PX_PER_UNIT world units and a px of height UP_UNITS_PER_PX.

const SCREEN_PX_PER_UNIT := 1.4142135623730951
const UP_UNITS_PER_PX := 0.816496580927726
## Camera right, up and back (towards the viewer) in world space.
const CAMERA_BASIS := Basis(
	Vector3(0.7071067811865476, 0.0, -0.7071067811865476),
	Vector3(-0.3535533905932738, 0.8660254037844386, -0.3535533905932738),
	Vector3(0.6123724356957945, 0.5, 0.6123724356957945))

var tile_size: int
var iso_tile_size: Vector2i


func _init(projection: Dictionary) -> void:
	tile_size = int(projection.tileSize)
	iso_tile_size = Vector2i(int(projection.isoTileWidth), int(projection.isoTileHeight))


## The 3D point of world px (x, y) at height z.
static func world_point(x: float, y: float, z: float) -> Vector3:
	return Vector3(x, z * UP_UNITS_PER_PX, y)


static func iso_of(x: float, y: float, z: float) -> Vector2:
	return Vector2(x - y, (x + y) / 2 - z)


## The point of the plane facing the camera through `anchor` (world px x, y,
## z) that the camera draws on iso pixel `iso`.
static func facing_plane_point(anchor: Vector3, iso: Vector2) -> Vector3:
	var offset := (iso - iso_of(anchor.x, anchor.y, anchor.z)) / SCREEN_PX_PER_UNIT
	return world_point(anchor.x, anchor.y, anchor.z) + CAMERA_BASIS.x * offset.x - CAMERA_BASIS.y * offset.y


## Iso position of the top vertex of tile (col, row).
func tile_corner(col: float, row: float) -> Vector2:
	return Vector2((col - row) * tile_size, (col + row) * tile_size / 2.0)


## Top-left of a floor tile's diamond, or of a wall sprite `height` px tall.
func tile_sprite_origin(col: float, row: float, height := 0.0) -> Vector2:
	return tile_corner(col, row) - Vector2(iso_tile_size.x / 2.0, height)


## Top-left of a carpet piece: a tile diamond centred on the junction (tile corner) col, row.
func carpet_piece_origin(col: float, row: float) -> Vector2:
	return tile_corner(col, row) - Vector2(iso_tile_size) / 2.0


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
