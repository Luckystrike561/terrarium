class_name OfficeRoom
extends RefCounted

## The room shell of the 3D office, built from the layout once: the floor
## slab, the floor tiles and carpets in their layout colours, solid back
## walls and glass partitions, in world units (IsoProjection). Ambient
## occlusion is baked into the vertex colours as they are built, since
## WebGL2 has no screen-space occlusion: floors darken towards the walls
## they meet, walls towards the floor. The camera only ever sees faces
## looking up, towards +col or towards +row, so no other face is built.

const FLOOR_SLAB_PX := 5
const SLAB_COLOR := Color8(0x52, 0x46, 0x66)
## A floor tile value the manifest has no texture for.
const ERROR_TILE_COLOR := Color8(0xff, 0x00, 0xff)
## Floor cells per tile side, fine enough for the occlusion to fade smoothly.
const FLOOR_CELLS := 4
## How far from a wall the floor darkens, and how dark it gets at the wall's foot.
const FLOOR_OCCLUSION_REACH := 0.6
const FLOOR_OCCLUSION := 0.42
## Glass blocks less of the sky than a solid wall.
const GLASS_OCCLUSION_SHARE := 0.5
## Wall heights the wall faces are cut at, so their foot darkens smoothly.
const WALL_CUTS: Array[float] = [0.0, 0.08, 0.2, 0.4]
const WALL_FOOT_REACH := 0.4
const WALL_FOOT_OCCLUSION := 0.35
const CARPET_HEIGHT := 0.012
const GLASS_FRAME_WIDTH := 0.07
const GLASS_RAIL_HEIGHT := 0.1

var _layout: OfficeLayout
var _manifest: OfficeManifest
var _tiles: TileGrid
var _opaque := Faces.new()
var _glass := Faces.new()
## Floor light at every corner of every floor cell, worked out once: (x, z) * FLOOR_CELLS → light.
var _floor_lights: Dictionary[Vector2i, float] = {}


## The faces of one mesh being built, appended straight into the arrays Godot draws from.
class Faces:
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var colors := PackedColorArray()
	var indices := PackedInt32Array()


## The room of `layout` as meshes, its floor tiles coloured from `floor_images`
## (texture file → image), leaving out a mesh with no faces.
static func build(layout: OfficeLayout, manifest: OfficeManifest, floor_images: Dictionary[String, Image]) -> Array[MeshInstance3D]:
	var room := OfficeRoom.new(layout, manifest)
	return room._meshes(floor_images)


func _init(layout: OfficeLayout, manifest: OfficeManifest) -> void:
	_layout = layout
	_manifest = manifest
	_tiles = TileGrid.new(layout, manifest)


func _meshes(floor_images: Dictionary[String, Image]) -> Array[MeshInstance3D]:
	_add_slab()
	_add_floor(floor_images)
	_add_carpets()
	_add_walls()
	var meshes: Array[MeshInstance3D] = []
	for mesh in [
			_mesh_instance("Room", _opaque, ModelMaterials.flat(Color.WHITE)),
			_mesh_instance("Glass", _glass, ModelMaterials.translucent(Color.WHITE))]:
		if mesh != null:
			meshes.append(mesh)
	return meshes


func _add_slab() -> void:
	var depth := IsoProjection.units_up(FLOOR_SLAB_PX)
	var color := SLAB_COLOR
	for row in _tiles.rows:
		for col in _tiles.cols:
			if _tiles.is_void(col, row):
				continue
			if _tiles.is_open(col, row + 1):
				_quad(_opaque, [Vector3(col, -depth, row + 1), Vector3(col + 1, -depth, row + 1), Vector3(col + 1, 0, row + 1), Vector3(col, 0, row + 1)], [color, color, color, color])
			if _tiles.is_open(col + 1, row):
				_quad(_opaque, [Vector3(col + 1, -depth, row + 1), Vector3(col + 1, -depth, row), Vector3(col + 1, 0, row), Vector3(col + 1, 0, row + 1)], [color, color, color, color])


func _add_floor(floor_images: Dictionary[String, Image]) -> void:
	var colors: Dictionary[String, Color] = {}
	for row in _tiles.rows:
		for col in _tiles.cols:
			var tile := _tiles.at(col, row)
			if tile == _manifest.void_tile or tile == _manifest.wall_tile:
				continue
			var value: Variant = _layout.tile_color(col, row)
			if not value is Dictionary:
				value = OfficeLayout.NEUTRAL_COLOR
			var key := "%d:%s" % [tile, JSON.stringify(value)]
			if not colors.has(key):
				colors[key] = _floor_color(tile, value, floor_images)
			_add_ground(col, row, 0.0, colors[key])


func _add_carpets() -> void:
	for row in _tiles.rows:
		for col in _tiles.cols:
			var carpet: Variant = _layout.carpet(col, row)
			if not carpet is Dictionary or _tiles.is_wall(col, row) or _tiles.is_void(col, row):
				continue
			var value: Variant = carpet.get("color")
			_add_ground(col, row, CARPET_HEIGHT, Colorize.flat_color(value if value is Dictionary else CarpetSprites.DEFAULT_COLOR))


## A floor or carpet tile at `height`: one face where no wall is near, else
## cells shaded by how close they are to the walls.
func _add_ground(col: int, row: int, height: float, color: Color) -> void:
	var cells := FLOOR_CELLS if _is_near_wall(col, row) else 1
	var step := 1.0 / cells
	for j in cells:
		for i in cells:
			var x0 := col + i * step
			var z0 := row + j * step
			var corners: Array[Vector3] = [
				Vector3(x0, height, z0), Vector3(x0, height, z0 + step), Vector3(x0 + step, height, z0 + step), Vector3(x0 + step, height, z0)]
			var shades: Array[Color] = []
			for corner in corners:
				shades.append(_shaded(color, _floor_light_at(corner.x, corner.z)))
			_quad(_opaque, corners, shades)


## Whether a wall is close enough to darken any of the tile: one of the eight around it.
func _is_near_wall(col: int, row: int) -> bool:
	for dz in range(-1, 2):
		for dx in range(-1, 2):
			if _tiles.is_wall(col + dx, row + dz):
				return true
	return false


func _floor_light_at(x: float, z: float) -> float:
	var key := Vector2i(roundi(x * FLOOR_CELLS), roundi(z * FLOOR_CELLS))
	if not _floor_lights.has(key):
		_floor_lights[key] = _floor_light(x, z)
	return _floor_lights[key]


## How much sky the floor at (x, z) sees past the walls beside it: the
## nearest wall along x and along z each darken it, so it is darkest in a corner.
func _floor_light(x: float, z: float) -> float:
	return (1.0 - _occlusion_along(x, z, Vector2i(1, 0))) * (1.0 - _occlusion_along(x, z, Vector2i(0, 1)))


## The darkening from the nearest wall facing (x, z) along `axis`, either way.
func _occlusion_along(x: float, z: float, axis: Vector2i) -> float:
	var along := x if axis.x != 0 else z
	var across := z if axis.x != 0 else x
	var darkest := 0.0
	for lane in _lanes(across):
		for cell in range(floori(along - FLOOR_OCCLUSION_REACH) - 1, ceili(along + FLOOR_OCCLUSION_REACH) + 1):
			var tile := Vector2i(cell, lane) if axis.x != 0 else Vector2i(lane, cell)
			if not _tiles.is_wall(tile.x, tile.y):
				continue
			var gap := maxf(0.0, maxf(cell - along, along - (cell + 1)))
			if gap >= FLOOR_OCCLUSION_REACH:
				continue
			var share := 1.0 if _tiles.is_back_wall(tile.x, tile.y) else GLASS_OCCLUSION_SHARE
			darkest = maxf(darkest, FLOOR_OCCLUSION * share * _falloff(gap / FLOOR_OCCLUSION_REACH))
	return darkest


## The grid lanes a coordinate lies in: one, or both lanes it is the border of.
static func _lanes(across: float) -> Array[int]:
	var lane := floori(across)
	if is_equal_approx(across, lane):
		return [lane - 1, lane]
	return [lane]


## 1 at the wall, easing to 0 at the reach.
static func _falloff(distance: float) -> float:
	var t := clampf(1.0 - distance, 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)


func _add_walls() -> void:
	for row in _tiles.rows:
		for col in _tiles.cols:
			if not _tiles.is_wall(col, row):
				continue
			if _tiles.is_back_wall(col, row):
				_add_solid_wall(col, row)
			else:
				_add_glass_wall(col, row)


func _add_solid_wall(col: int, row: int) -> void:
	var height := IsoProjection.units_up(_manifest.wall_solid_height)
	var value: Variant = _layout.tile_color(col, row)
	var color := Colorize.flat_color(value) if value is Dictionary else WallSprites.DEFAULT_WALL_COLOR
	_box(Vector3(col, 0, row), Vector3(col + 1, height, row + 1), color, func(tile: Vector2i) -> bool: return _is_solid_wall(tile))


func _add_glass_wall(col: int, row: int) -> void:
	var height := IsoProjection.units_up(_manifest.wall_glass_height)
	var frame := WallSprites.GLASS_FRAME_COLOR
	var along_cols := _tiles.is_wall(col - 1, row) or _tiles.is_wall(col + 1, row)
	var along_rows := _tiles.is_wall(col, row - 1) or _tiles.is_wall(col, row + 1)
	var half := GLASS_FRAME_WIDTH / 2
	var center := Vector3(col + 0.5, 0, row + 0.5)
	var posts := not along_cols and not along_rows
	if along_cols or posts:
		_add_glass_run(Vector3(col, 0, center.z - half), Vector3(col + 1, height, center.z + half), frame, Vector2i(1, 0))
	if along_rows:
		_add_glass_run(Vector3(center.x - half, 0, row), Vector3(center.x + half, height, row + 1), frame, Vector2i(0, 1))


## One tile of glass partition between `low` and `high`, running along `axis`: rails, a post and a pane.
func _add_glass_run(low: Vector3, high: Vector3, frame: Color, axis: Vector2i) -> void:
	var no_neighbour := func(_tile: Vector2i) -> bool: return false
	_box(low, Vector3(high.x, GLASS_RAIL_HEIGHT, high.z), frame, no_neighbour)
	_box(Vector3(low.x, high.y - GLASS_RAIL_HEIGHT / 2, low.z), high, frame, no_neighbour)
	var post_end := Vector3(low.x + GLASS_FRAME_WIDTH, high.y, high.z) if axis.x != 0 else Vector3(high.x, high.y, low.z + GLASS_FRAME_WIDTH)
	_box(low, post_end, frame, no_neighbour)
	var tint := WallSprites.GLASS_PANE_COLOR
	var bottom := GLASS_RAIL_HEIGHT
	var top := high.y - GLASS_RAIL_HEIGHT / 2
	var mid := (low + high) / 2
	var corners: Array[Vector3]
	if axis.x != 0:
		corners = [Vector3(low.x, bottom, mid.z), Vector3(high.x, bottom, mid.z), Vector3(high.x, top, mid.z), Vector3(low.x, top, mid.z)]
	else:
		corners = [Vector3(mid.x, bottom, high.z), Vector3(mid.x, bottom, low.z), Vector3(mid.x, top, low.z), Vector3(mid.x, top, high.z)]
	_quad(_glass, corners, [tint, tint, tint, tint])


## The top, +col and +row faces of a box, each side face left out where
## `hides_side` says the neighbouring tile covers it, darkened towards the floor.
func _box(low: Vector3, high: Vector3, color: Color, hides_side: Callable) -> void:
	var top := [Vector3(low.x, high.y, low.z), Vector3(low.x, high.y, high.z), Vector3(high.x, high.y, high.z), Vector3(high.x, high.y, low.z)]
	_quad(_opaque, top, [color, color, color, color])
	var tile := Vector2i(floori(low.x), floori(low.z))
	if not hides_side.call(tile + Vector2i(0, 1)):
		_wall_face(Vector3(low.x, 0, high.z), Vector3(high.x, 0, high.z), low.y, high.y, color)
	if not hides_side.call(tile + Vector2i(1, 0)):
		_wall_face(Vector3(high.x, 0, high.z), Vector3(high.x, 0, low.z), low.y, high.y, color)


## A vertical face from `left` to `right` (seen from outside) between heights, cut along WALL_CUTS.
func _wall_face(left: Vector3, right: Vector3, bottom: float, top: float, color: Color) -> void:
	var heights: Array[float] = [bottom]
	for cut in WALL_CUTS:
		if cut > bottom and cut < top:
			heights.append(cut)
	heights.append(top)
	for k in heights.size() - 1:
		var low := heights[k]
		var high := heights[k + 1]
		var low_shade := _shaded(color, _wall_light(low))
		var high_shade := _shaded(color, _wall_light(high))
		_quad(_opaque, [
			Vector3(left.x, low, left.z), Vector3(right.x, low, right.z), Vector3(right.x, high, right.z), Vector3(left.x, high, left.z)],
			[low_shade, low_shade, high_shade, high_shade])


## `color` with the light it gets, scaled in linear light. Godot reads a
## vertex colour as sRGB, as it reads a material's colour.
static func _shaded(color: Color, light: float) -> Color:
	var linear := color.srgb_to_linear()
	return Color(Color(linear.r * light, linear.g * light, linear.b * light).linear_to_srgb(), color.a)


static func _wall_light(height: float) -> float:
	return 1.0 - WALL_FOOT_OCCLUSION * _falloff(height / WALL_FOOT_REACH)


func _is_solid_wall(tile: Vector2i) -> bool:
	return _tiles.is_wall(tile.x, tile.y) and _tiles.is_back_wall(tile.x, tile.y)


## The commonest colour of the floor texture of `tile` coloured by `value`,
## as the current client colours it: the colour of its planks or slabs, not
## of the seams between them.
func _floor_color(tile: int, value: Dictionary, floor_images: Dictionary[String, Image]) -> Color:
	var square: Image = floor_images.get(_manifest.floor_files.get(tile, ""))
	if square == null:
		return ERROR_TILE_COLOR
	var coloured := Colorize.colorize(square, value)
	var counts: Dictionary[Color, int] = {}
	for y in coloured.get_height():
		for x in coloured.get_width():
			var pixel := coloured.get_pixel(x, y)
			if pixel.a8 > 0:
				counts[pixel] = counts.get(pixel, 0) + 1
	var commonest := ERROR_TILE_COLOR
	var most := 0
	for pixel in counts:
		if counts[pixel] > most:
			commonest = pixel
			most = counts[pixel]
	return commonest


## A face with corners counter-clockwise seen from its front, each with its colour.
static func _quad(faces: Faces, corners: Array, shades: Array) -> void:
	var normal: Vector3 = (corners[1] - corners[0]).cross(corners[3] - corners[0]).normalized()
	var first := faces.vertices.size()
	for corner in 4:
		faces.vertices.append(corners[corner])
		faces.normals.append(normal)
		faces.colors.append(shades[corner])
	# Godot draws a triangle's front where its corners go clockwise.
	for corner: int in [0, 2, 1, 0, 3, 2]:
		faces.indices.append(first + corner)


static func _mesh_instance(mesh_name: String, faces: Faces, material: Material) -> MeshInstance3D:
	if faces.vertices.is_empty():
		return null
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = faces.vertices
	arrays[Mesh.ARRAY_NORMAL] = faces.normals
	arrays[Mesh.ARRAY_COLOR] = faces.colors
	arrays[Mesh.ARRAY_INDEX] = faces.indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	mesh.surface_set_material(0, material)
	var instance := MeshInstance3D.new()
	instance.name = mesh_name
	instance.mesh = mesh
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return instance
