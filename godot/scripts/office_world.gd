class_name OfficeWorld
extends Node3D

## One floor of the office as a 3D scene. Every sprite is a quad facing the
## camera, standing at its ground anchor, and writes the depth of its
## occlusion volume per pixel, so the depth buffer alone decides who covers
## whom. The ground (floor, carpets and the slab under the floor's edge)
## lies behind everything, since nothing can stand below the floor. Walls
## and furniture are one SpriteBatch, the characters another.

const FLOOR_SLAB_PX := 5
## Exposed slab faces: left is the +row face, right the +col face.
const FLOOR_SLAB_LEFT_COLOR := Color8(0x4a, 0x3f, 0x5c)
const FLOOR_SLAB_RIGHT_COLOR := Color8(0x36, 0x2d, 0x45)
## A floor tile value the manifest has no texture for.
const ERROR_TILE_COLOR := Color8(0xff, 0x00, 0xff)
## The centres of the slab swatch's two texels.
const SLAB_LEFT_UV := Vector2(0.25, 0.5)
const SLAB_RIGHT_UV := Vector2(0.75, 0.5)
## Room above the floor and past the grid's edges that a written depth may
## fall in: the tallest sprite, a sitter's forward lean.
const DEPTH_MARGIN_PX := 128.0
## The slab hangs below the floor's edge, so it lies this far behind the
## ground, which covers it where the two meet on a pixel.
const SLAB_BEHIND_GROUND := 1.0

## The rectangle the camera fits: the non-void tiles, raised by a back wall's height.
var view_rect: Rect2
## The whole grid, raised the same way. The camera centres this at zero pan.
var grid_rect: Rect2

var _manifest: OfficeManifest
var _projection: IsoProjection
var _grid_size: Vector2i
var _characters: Node3D


## Every sheet the layout draws, for OfficeAssets to fetch.
static func required_files(layout: OfficeLayout, manifest: OfficeManifest) -> PackedStringArray:
	var files := {}
	for tile in layout.tiles:
		if manifest.floor_files.has(tile):
			files[manifest.floor_files[tile]] = true
	for carpet: Variant in layout.carpet_tiles:
		if carpet is Dictionary and manifest.carpet_files.has(int(carpet.variant)):
			files[manifest.carpet_files[int(carpet.variant)]] = true
	for item in layout.furniture:
		if manifest.furniture.has(item.type):
			files[manifest.furniture[item.type].file] = true
	return PackedStringArray(files.keys())


func build(layout: OfficeLayout, manifest: OfficeManifest, images: Dictionary[String, Image]) -> void:
	_manifest = manifest
	_projection = manifest.projection
	var tiles := TileGrid.new(layout, manifest)
	_grid_size = Vector2i(tiles.cols, tiles.rows)
	grid_rect = _bounds_rect(Rect2i(Vector2i.ZERO, _grid_size))
	view_rect = _bounds_rect(tiles.content_bounds())
	_add_ground(layout, tiles, images)
	_add_slab(tiles)
	var office := SpriteBatch.new()
	_add_walls(office, layout, tiles)
	_add_furniture(office, layout, images)
	add_child(office.build("Office"))
	_characters = SpriteBatch.new().build("Characters")
	add_child(_characters)


## Lowest and highest distance towards the camera, along its back axis, of
## anything the scene draws: the slab, and the nearest depth a sprite writes.
func depth_span() -> Vector2:
	var tile := _projection.tile_size
	var highest_s := (_grid_size.x + _grid_size.y) * tile + DEPTH_MARGIN_PX
	return Vector2(_ground_towards_camera() - SLAB_BEHIND_GROUND, _towards_camera(highest_s, -DEPTH_MARGIN_PX))


## Distance towards the camera of the plane the ground lies in: behind the
## farthest depth a sprite writes, the lowest depth on the lowest row.
func _ground_towards_camera() -> float:
	var anchor := _ground_anchor()
	return IsoProjection.world_point(anchor.x, anchor.y, anchor.z).dot(IsoProjection.CAMERA_BASIS.z)


## World px of a point on the plane the ground lies in.
func _ground_anchor() -> Vector3:
	var highest_y := (_grid_size.x + _grid_size.y) * _projection.tile_size / 2.0 + DEPTH_MARGIN_PX
	var s := -DEPTH_MARGIN_PX
	return Vector3(s / 2, s / 2, s / 2 - highest_y)


## `point` moved along the camera's view axis onto the plane `towards`
## from the camera's own plane: the camera still draws it on the same pixel.
static func _onto_plane(point: Vector3, towards: float) -> Vector3:
	var axis := IsoProjection.CAMERA_BASIS.z
	return point + axis * (towards - point.dot(axis))


## Replaces the characters in the office.
func place_characters(placements: Array[OfficeCharacters.Placement]) -> void:
	var batch := SpriteBatch.new()
	for placement in placements:
		batch.add(placement.image, placement.top_left, placement.anchor, placement.volume)
	remove_child(_characters)
	_characters.queue_free()
	_characters = batch.build("Characters")
	add_child(_characters)


## Distance towards the camera of the point at depth s on the ray of any iso
## pixel in row `iso_y`.
func _towards_camera(s: float, iso_y: float) -> float:
	var point := IsoProjection.world_point(s / 2, s / 2, s / 2 - iso_y)
	return point.dot(IsoProjection.CAMERA_BASIS.z)


## Screen box of a tile rectangle: its diamond, raised by a back wall's height.
func _bounds_rect(tiles: Rect2i) -> Rect2:
	var top := _projection.tile_corner(tiles.position.x, tiles.position.y)
	var right := _projection.tile_corner(tiles.end.x, tiles.position.y)
	var bottom := _projection.tile_corner(tiles.end.x, tiles.end.y)
	var left := _projection.tile_corner(tiles.position.x, tiles.end.y)
	var start := Vector2(left.x, top.y - _manifest.wall_solid_height)
	return Rect2(start, Vector2(right.x, bottom.y) - start)


## The floor tiles and the carpets over them, composed into one image in
## the current client's order: the floor, then each carpet stacking order.
func _add_ground(layout: OfficeLayout, tiles: TileGrid, images: Dictionary[String, Image]) -> void:
	var origin := Vector2i(_projection.tile_corner(0, tiles.rows).x, 0)
	var end := Vector2i(_projection.tile_corner(tiles.cols, 0).x, _projection.tile_corner(tiles.cols, tiles.rows).y)
	var ground := Image.create_empty(maxi(1, end.x - origin.x), maxi(1, end.y - origin.y), false, Image.FORMAT_RGBA8)
	var diamonds: Dictionary[String, Image] = {}
	for row in tiles.rows:
		for col in tiles.cols:
			var tile := tiles.at(col, row)
			if tile == _manifest.void_tile or tile == _manifest.wall_tile:
				continue
			var color: Variant = layout.tile_color(col, row)
			if not color is Dictionary:
				color = OfficeLayout.NEUTRAL_COLOR
			var key := "%d:%s:%s:%s:%s" % [tile, color.h, color.s, color.b, color.c]
			if not diamonds.has(key):
				diamonds[key] = _floor_diamond(tile, color, images)
			var diamond := diamonds[key]
			ground.blend_rect(diamond, Rect2i(Vector2i.ZERO, diamond.get_size()), Vector2i(_projection.tile_sprite_origin(col, row)) - origin)
	for stack in _carpet_stacks(layout, images):
		for junction: CarpetSprites.Junction in stack:
			var piece := junction.image
			var top_left := Vector2i(_projection.carpet_piece_origin(junction.col, junction.row)) - origin
			ground.blend_rect(piece, Rect2i(Vector2i.ZERO, piece.get_size()), top_left)
	var batch := SpriteBatch.new()
	batch.add(ground, Vector2(origin), _ground_anchor(), null)
	add_child(batch.build("Ground"))


func _floor_diamond(tile: int, color: Dictionary, images: Dictionary[String, Image]) -> Image:
	var file: String = _manifest.floor_files.get(tile, "")
	var square: Image = images.get(file)
	if square == null:
		square = Image.create_empty(_projection.tile_size, _projection.tile_size, false, Image.FORMAT_RGBA8)
		square.fill(ERROR_TILE_COLOR)
	else:
		square = Colorize.colorize(square, color)
	return IsoProjection.project_to_diamond(square)


## The carpet junction pieces, one array per stacking order.
func _carpet_stacks(layout: OfficeLayout, images: Dictionary[String, Image]) -> Array[Array]:
	var sheets: Dictionary[int, Image] = {}
	for variant in _manifest.carpet_files:
		if images.has(_manifest.carpet_files[variant]):
			sheets[variant] = images[_manifest.carpet_files[variant]]
	var stacks: Array[Array] = []
	for junction in CarpetSprites.new(_manifest, sheets).junctions(layout):
		while stacks.size() <= junction.stack:
			stacks.append([])
		stacks[junction.stack].append(junction)
	return stacks


## The slab's exposed faces, below every floor edge that borders void or the
## grid's end, coloured from a two-texel swatch: left faces, then right faces.
func _add_slab(tiles: TileGrid) -> void:
	var vertices := PackedVector3Array()
	var uvs := PackedVector2Array()
	var tile := _projection.tile_size
	for row in tiles.rows:
		for col in tiles.cols:
			if tiles.is_void(col, row):
				continue
			var near_x := (col + 1) * tile
			var near_y := (row + 1) * tile
			if tiles.is_open(col, row + 1):
				_add_slab_face(vertices, uvs, Vector2(col * tile, near_y), Vector2(near_x, near_y), SLAB_LEFT_UV)
			if tiles.is_open(col + 1, row):
				_add_slab_face(vertices, uvs, Vector2(near_x, near_y), Vector2(near_x, row * tile), SLAB_RIGHT_UV)
	if vertices.is_empty():
		return
	var slab_towards := _ground_towards_camera() - SLAB_BEHIND_GROUND
	for index in vertices.size():
		vertices[index] = _onto_plane(vertices[index], slab_towards)
	var swatch := Image.create_empty(2, 1, false, Image.FORMAT_RGBA8)
	swatch.set_pixel(0, 0, FLOOR_SLAB_LEFT_COLOR)
	swatch.set_pixel(1, 0, FLOOR_SLAB_RIGHT_COLOR)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	SpriteBatch.set_ground_attributes(arrays, vertices.size())
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, SpriteBatch.ATTRIBUTE_FORMAT)
	var instance := MeshInstance3D.new()
	instance.name = "Slab"
	instance.mesh = mesh
	instance.material_override = SpriteBatch.material(SpriteBatch.OPAQUE_SHADER, ImageTexture.create_from_image(swatch))
	add_child(instance)


## The two triangles of the vertical face hanging FLOOR_SLAB_PX below the
## floor edge from world px `from` to `to`.
static func _add_slab_face(vertices: PackedVector3Array, uvs: PackedVector2Array, from: Vector2, to: Vector2, uv: Vector2) -> void:
	var top_from := IsoProjection.world_point(from.x, from.y, 0)
	var top_to := IsoProjection.world_point(to.x, to.y, 0)
	var bottom_from := IsoProjection.world_point(from.x, from.y, -FLOOR_SLAB_PX)
	var bottom_to := IsoProjection.world_point(to.x, to.y, -FLOOR_SLAB_PX)
	vertices.append_array([top_from, top_to, bottom_to, top_from, bottom_to, bottom_from])
	for vertex in 6:
		uvs.append(uv)


func _add_walls(batch: SpriteBatch, layout: OfficeLayout, tiles: TileGrid) -> void:
	var walls := WallSprites.new(_manifest)
	var tile := _projection.tile_size
	for row in tiles.rows:
		for col in tiles.cols:
			if not tiles.is_wall(col, row):
				continue
			var color: Variant = layout.tile_color(col, row)
			var base := Colorize.flat_color(color) if color is Dictionary else WallSprites.DEFAULT_WALL_COLOR
			var top_left := _projection.tile_sprite_origin(col, row, walls.height(tiles, col, row))
			var volume := OcclusionVolume.on_tile(walls.boxes(tiles, col, row), col, row, tile)
			var anchor := Vector3(col * tile, row * tile, 0)
			batch.add(walls.sprite(tiles, col, row, base), top_left, anchor, volume)


func _add_furniture(batch: SpriteBatch, layout: OfficeLayout, images: Dictionary[String, Image]) -> void:
	var recoloured: Dictionary[String, Image] = {}
	var tile := _projection.tile_size
	for item in layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = _manifest.furniture.get(item.type)
		if frame == null:
			push_warning("[Godot] the office manifest has no furniture %s" % item.type)
			continue
		var image: Image = images.get(frame.file)
		if image == null:
			continue
		if not item.color.is_empty():
			var color := item.color
			var key := "%s:%s:%s:%s:%s:%s" % [item.type, color.h, color.s, color.b, color.c, color.get("colorize", false)]
			if not recoloured.has(key):
				recoloured[key] = Colorize.apply(image, color)
			image = recoloured[key]
		var top_left := _projection.tile_corner(item.col, item.row) - Vector2(frame.anchor)
		var anchor := Vector3(item.col * tile, item.row * tile, 0)
		var volume := OcclusionVolume.furniture(frame, item.col, item.row, tile)
		batch.add(image, top_left, anchor, volume)
