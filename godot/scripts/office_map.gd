class_name OfficeMap
extends Node2D

## One floor of the office in iso pixels, the top vertex of tile (0, 0) at
## the origin: the floor slab, floor tiles, carpets, then walls, furniture
## and characters in iso draw order.

const FLOOR_SLAB_PX := 5
## Exposed slab faces: left is the +row face, right the +col face.
const FLOOR_SLAB_LEFT_COLOR := Color8(0x4a, 0x3f, 0x5c)
const FLOOR_SLAB_RIGHT_COLOR := Color8(0x36, 0x2d, 0x45)
## A floor tile value the manifest has no texture for.
const ERROR_TILE_COLOR := Color8(0xff, 0x00, 0xff)

## The rectangle the camera fits: the non-void tiles, raised by a back wall's height.
var view_rect: Rect2
## The whole grid, raised the same way. The camera centres this at zero pan.
var grid_rect: Rect2

var _manifest: OfficeManifest
var _projection: IsoProjection
var _textures: Dictionary[Image, ImageTexture] = {}
## Holds walls, furniture and characters as children, in draw order.
var _entities: Node2D
## Wall and furniture sprites and the order of their boxes, which never move.
var _fixed_sprites: Array[Sprite2D] = []
var _fixed: IsoSort.Relations
var _characters: Array[OfficeCharacter] = []
## The characters' points the entities were last sorted with.
var _sorted_points := PackedVector3Array()
var _is_sorted := false
var _is_sort_queued := false


## A wall or furniture sprite and the box the iso sort orders it by.
class Entity:
	var sprite: Sprite2D
	var box: IsoSort.SortBox

	func _init(entity_sprite: Sprite2D, entity_box: IsoSort.SortBox) -> void:
		sprite = entity_sprite
		box = entity_box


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
	grid_rect = _bounds_rect(Rect2i(0, 0, tiles.cols, tiles.rows))
	view_rect = _bounds_rect(tiles.content_bounds())
	_add_slab(tiles)
	_add_floor(layout, tiles, images)
	_add_carpets(layout, images)
	var entities := _wall_entities(layout, tiles)
	entities.append_array(_furniture_entities(layout, images))
	_add_in_draw_order(entities)


## Screen box of a tile rectangle: its diamond, raised by a back wall's height.
func _bounds_rect(tiles: Rect2i) -> Rect2:
	var top := _projection.tile_corner(tiles.position.x, tiles.position.y)
	var right := _projection.tile_corner(tiles.end.x, tiles.position.y)
	var bottom := _projection.tile_corner(tiles.end.x, tiles.end.y)
	var left := _projection.tile_corner(tiles.position.x, tiles.end.y)
	var start := Vector2(left.x, top.y - _manifest.wall_solid_height)
	return Rect2(start, Vector2(right.x, bottom.y) - start)


func _add_slab(tiles: TileGrid) -> void:
	var slab := Node2D.new()
	slab.name = "Slab"
	var depth := Vector2(0, FLOOR_SLAB_PX)
	slab.draw.connect(func() -> void:
		for row in tiles.rows:
			for col in tiles.cols:
				if tiles.is_void(col, row):
					continue
				var left := _projection.tile_corner(col, row + 1)
				var bottom := _projection.tile_corner(col + 1, row + 1)
				var right := _projection.tile_corner(col + 1, row)
				if tiles.is_open(col, row + 1):
					slab.draw_colored_polygon([left, bottom, bottom + depth, left + depth], FLOOR_SLAB_LEFT_COLOR)
				if tiles.is_open(col + 1, row):
					slab.draw_colored_polygon([bottom, right, right + depth, bottom + depth], FLOOR_SLAB_RIGHT_COLOR))
	add_child(slab)


func _add_floor(layout: OfficeLayout, tiles: TileGrid, images: Dictionary[String, Image]) -> void:
	var cells: Dictionary[Vector2i, Image] = {}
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
			cells[Vector2i(col, row)] = diamonds[key]
	add_child(_tile_layer("Floor", cells, _projection.tile_sprite_origin(0, 0)))


func _floor_diamond(tile: int, color: Dictionary, images: Dictionary[String, Image]) -> Image:
	var file: String = _manifest.floor_files.get(tile, "")
	var square: Image = images.get(file)
	if square == null:
		square = Image.create_empty(_projection.tile_size, _projection.tile_size, false, Image.FORMAT_RGBA8)
		square.fill(ERROR_TILE_COLOR)
	else:
		square = Colorize.colorize(square, color)
	return IsoProjection.project_to_diamond(square)


func _add_carpets(layout: OfficeLayout, images: Dictionary[String, Image]) -> void:
	var sheets: Dictionary[int, Image] = {}
	for variant in _manifest.carpet_files:
		if images.has(_manifest.carpet_files[variant]):
			sheets[variant] = images[_manifest.carpet_files[variant]]
	var stacks: Array[Dictionary] = []
	for junction in CarpetSprites.new(_manifest, sheets).junctions(layout):
		while stacks.size() <= junction.stack:
			stacks.append({})
		stacks[junction.stack][Vector2i(junction.col, junction.row)] = junction.image
	for stack in stacks.size():
		var cells: Dictionary[Vector2i, Image] = {}
		cells.assign(stacks[stack])
		add_child(_tile_layer("Carpet%d" % stack, cells, _projection.carpet_piece_origin(0, 0)))


## A tile layer drawing cell (0, 0)'s diamond with its top-left on `origin`
## and every other cell's on the same grid.
func _tile_layer(layer_name: String, cells: Dictionary[Vector2i, Image], origin: Vector2) -> TileMapLayer:
	var atlas_index: Dictionary[Image, int] = {}
	for image in cells.values():
		if not atlas_index.has(image):
			atlas_index[image] = atlas_index.size()
	var size := _projection.iso_tile_size
	var count := maxi(1, atlas_index.size())
	var columns := ceili(sqrt(count))
	var atlas := Image.create_empty(columns * size.x, ceili(float(count) / columns) * size.y, false, Image.FORMAT_RGBA8)
	var atlas_coords: Dictionary[Image, Vector2i] = {}
	for image in atlas_index:
		var index := atlas_index[image]
		atlas_coords[image] = Vector2i(index % columns, index / columns)
		atlas.blit_rect(image, Rect2i(Vector2i.ZERO, size), atlas_coords[image] * size)
	var source := TileSetAtlasSource.new()
	source.texture = ImageTexture.create_from_image(atlas)
	source.texture_region_size = size
	# Padding reads the atlas back from the GPU (a ReadPixels stall in the browser), and
	# nearest sampling at whole zooms never samples a neighbouring tile anyway.
	source.use_texture_padding = false
	for coords in atlas_coords.values():
		source.create_tile(coords)
	var tile_set := TileSet.new()
	tile_set.tile_shape = TileSet.TILE_SHAPE_ISOMETRIC
	tile_set.tile_layout = TileSet.TILE_LAYOUT_DIAMOND_DOWN
	tile_set.tile_size = size
	var source_id := tile_set.add_source(source)
	var layer := TileMapLayer.new()
	layer.name = layer_name
	layer.tile_set = tile_set
	for cell in cells:
		layer.set_cell(cell, source_id, atlas_coords[cells[cell]])
	# Godot centres a tile's texture on map_to_local, which sits half a tile
	# right of and below the diamond's top-left here.
	layer.position = origin - (layer.map_to_local(Vector2i.ZERO) - Vector2(size) / 2)
	return layer


func _wall_entities(layout: OfficeLayout, tiles: TileGrid) -> Array[Entity]:
	var entities: Array[Entity] = []
	var walls := WallSprites.new(_manifest)
	for row in tiles.rows:
		for col in tiles.cols:
			if not tiles.is_wall(col, row):
				continue
			var color: Variant = layout.tile_color(col, row)
			var base := Colorize.flat_color(color) if color is Dictionary else WallSprites.DEFAULT_WALL_COLOR
			var origin := _projection.tile_sprite_origin(col, row, walls.height(tiles, col, row))
			entities.append(Entity.new(
				_sprite("Wall%d_%d" % [col, row], walls.sprite(tiles, col, row, base), origin),
				IsoSort.SortBox.new(col, row, col + 1, row + 1, IsoSort.Layer.FLOOR)))
	return entities


func _furniture_entities(layout: OfficeLayout, images: Dictionary[String, Image]) -> Array[Entity]:
	var entities: Array[Entity] = []
	var recoloured: Dictionary[String, Image] = {}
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
		var origin := _projection.tile_corner(item.col, item.row) - Vector2(frame.anchor)
		entities.append(Entity.new(
			_sprite(item.type, image, origin),
			IsoSort.SortBox.new(
				item.col, item.row, item.col + frame.footprint.x, item.row + frame.footprint.y, _furniture_layer(frame))))
	return entities


func _add_in_draw_order(entities: Array[Entity]) -> void:
	var boxes: Array[IsoSort.SortBox] = []
	_entities = Node2D.new()
	_entities.name = "Entities"
	for entity in entities:
		boxes.append(entity.box)
		_fixed_sprites.append(entity.sprite)
		_entities.add_child(entity.sprite)
	_fixed = IsoSort.Relations.new(boxes)
	add_child(_entities)
	sort_entities()


func add_character(character: OfficeCharacter) -> void:
	_characters.append(character)
	_entities.add_child(character)
	_queue_sort()


func remove_character(character: OfficeCharacter) -> void:
	_characters.erase(character)
	_entities.remove_child(character)
	_queue_sort()


## Sorts once, before the frame is drawn, however many characters joined or
## left in it: thirty joining at once, as on a resync, took 58 ms sorted one
## by one against 3 ms sorted together.
func _queue_sort() -> void:
	_is_sorted = false
	if _is_sort_queued:
		return
	_is_sort_queued = true
	_sort_queued.call_deferred()


func _sort_queued() -> void:
	_is_sort_queued = false
	sort_entities()


## Puts walls, furniture and characters in the current client's draw order,
## unless no character moved, joined or left since the last time.
func sort_entities() -> void:
	var points := PackedVector3Array()
	for character in _characters:
		points.append(character.point)
	if _is_sorted and points == _sorted_points:
		return
	_sorted_points = points
	_is_sorted = true
	var boxes: Array[IsoSort.SortBox] = []
	for character in _characters:
		boxes.append(character.sort_box())
	var order := IsoSort.draw_order(_fixed, boxes)
	for place in order.size():
		var index := order[place]
		var node: Node2D = _fixed_sprites[index] if index < _fixed_sprites.size() else _characters[index - _fixed_sprites.size()]
		_entities.move_child(node, place)


## Surface and wall items draw over what they stand on. A chair whose sitter
## faces away covers that sitter with its backrest. Other chairs draw under.
static func _furniture_layer(frame: OfficeManifest.FurnitureFrame) -> IsoSort.Layer:
	if frame.category == "chairs":
		var faces_away := frame.orientation == "back" or frame.orientation == "left"
		return IsoSort.Layer.ATTACHED if faces_away else IsoSort.Layer.FLOOR
	if frame.placement == "surface" or frame.placement == "wall":
		return IsoSort.Layer.ATTACHED
	return IsoSort.Layer.FLOOR


func _sprite(sprite_name: String, image: Image, top_left: Vector2) -> Sprite2D:
	if not _textures.has(image):
		_textures[image] = ImageTexture.create_from_image(image)
	var sprite := Sprite2D.new()
	sprite.name = sprite_name
	sprite.texture = _textures[image]
	sprite.centered = false
	sprite.position = top_left
	return sprite
