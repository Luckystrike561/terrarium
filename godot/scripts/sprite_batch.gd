class_name SpriteBatch
extends RefCounted

## Sprites drawn together: their images packed into one atlas, their quads
## into one mesh with their occlusion volumes as vertex attributes, so a
## whole office is a couple of draw calls instead of one per sprite. The
## sprites with translucent pixels get a second mesh, ordered back to front
## by the point they stand on, for the translucent pass.

const OPAQUE_SHADER := preload("res://shaders/sprite_opaque.gdshader")
const TRANSLUCENT_SHADER := preload("res://shaders/sprite_translucent.gdshader")
## The atlas is this wide, or as wide as its widest image.
const ATLAS_WIDTH := 1024
## Transparent texels between packed images.
const ATLAS_GAP := 1
## CUSTOM0 to CUSTOM3 carry four floats each.
const ATTRIBUTE_FORMAT := (
	(Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT)
	| (Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM1_SHIFT)
	| (Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM2_SHIFT)
	| (Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM3_SHIFT))
const QUAD_CORNERS: Array[Vector2] = [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]


class Sprite:
	var image: Image
	var top_left: Vector2
	## World px (x, y, z) of the point the sprite stands on.
	var anchor: Vector3
	## Null for the ground, which lies behind every volume and needs none.
	var volume: OcclusionVolume


var _sprites: Array[Sprite] = []


func add(image: Image, top_left: Vector2, anchor: Vector3, volume: OcclusionVolume) -> void:
	var sprite := Sprite.new()
	sprite.image = image
	sprite.top_left = top_left
	sprite.anchor = anchor
	sprite.volume = volume
	_sprites.append(sprite)


## A node holding the batch's meshes, empty when the batch is.
func build(node_name: String) -> Node3D:
	var node := Node3D.new()
	node.name = node_name
	if _sprites.is_empty():
		return node
	var placed := _pack()
	var texture := ImageTexture.create_from_image(placed.atlas)
	var opaque := MeshInstance3D.new()
	opaque.name = "Opaque"
	opaque.mesh = _mesh(_sprites, placed)
	opaque.material_override = material(OPAQUE_SHADER, texture)
	node.add_child(opaque)
	var translucent_sprites := _back_to_front(_sprites.filter(
		func(sprite: Sprite) -> bool: return sprite.image.detect_alpha() == Image.ALPHA_BLEND))
	if not translucent_sprites.is_empty():
		var translucent := MeshInstance3D.new()
		translucent.name = "Translucent"
		translucent.mesh = _mesh(translucent_sprites, placed)
		translucent.material_override = material(TRANSLUCENT_SHADER, texture)
		node.add_child(translucent)
	return node


## Zero boxes on every vertex: the depth shaders draw the mesh as ground,
## at the depth of its own geometry.
static func set_ground_attributes(arrays: Array, vertex_count: int) -> void:
	var zeros := PackedFloat32Array()
	zeros.resize(vertex_count * 4)
	for custom in [Mesh.ARRAY_CUSTOM0, Mesh.ARRAY_CUSTOM1, Mesh.ARRAY_CUSTOM2, Mesh.ARRAY_CUSTOM3]:
		arrays[custom] = zeros
	var offsets := PackedVector2Array()
	offsets.resize(vertex_count)
	arrays[Mesh.ARRAY_TEX_UV2] = offsets


## The 16 floats the depth shaders read from CUSTOM0 to CUSTOM3: the
## volume's boxes, its fallback box, tie break and box count, all zero for
## the ground.
static func _volume_attributes(volume: OcclusionVolume) -> PackedFloat32Array:
	if volume == null:
		var zeros := PackedFloat32Array()
		zeros.resize(16)
		return zeros
	var boxes := volume.boxes
	var second := boxes[1] if boxes.size() > 1 else AABB()
	return PackedFloat32Array([
		boxes[0].position.x, boxes[0].position.y, boxes[0].position.z, volume.fallback,
		boxes[0].end.x, boxes[0].end.y, boxes[0].end.z, volume.tie_break(),
		second.position.x, second.position.y, second.position.z, boxes.size(),
		second.end.x, second.end.y, second.end.z, 0.0])


static func material(shader: Shader, texture: Texture2D) -> ShaderMaterial:
	var material := ShaderMaterial.new()
	material.shader = shader
	material.set_shader_parameter("sprite", texture)
	material.set_shader_parameter("output_encoding", OutputEncoding.texture())
	return material


## The images placed on shelves, each once: the atlas and each image's
## top-left texel in it.
class Packed:
	var atlas: Image
	var positions: Dictionary[Image, Vector2i] = {}


func _pack() -> Packed:
	var placed := Packed.new()
	var width := ATLAS_WIDTH
	for sprite in _sprites:
		width = maxi(width, sprite.image.get_width())
	var cursor := Vector2i.ZERO
	var shelf_height := 0
	for sprite in _sprites:
		var image := sprite.image
		if placed.positions.has(image):
			continue
		if cursor.x + image.get_width() > width:
			cursor = Vector2i(0, cursor.y + shelf_height + ATLAS_GAP)
			shelf_height = 0
		placed.positions[image] = cursor
		cursor.x += image.get_width() + ATLAS_GAP
		shelf_height = maxi(shelf_height, image.get_height())
	placed.atlas = Image.create_empty(width, cursor.y + shelf_height, false, Image.FORMAT_RGBA8)
	for image in placed.positions:
		placed.atlas.blit_rect(image, Rect2i(Vector2i.ZERO, image.get_size()), placed.positions[image])
	return placed


## Sorted by distance towards the camera of the point each stands on,
## farthest first, ties in the order they were added.
static func _back_to_front(sprites: Array) -> Array:
	var keyed := []
	for index in sprites.size():
		var sprite: Sprite = sprites[index]
		keyed.append([IsoProjection.world_point(sprite.anchor.x, sprite.anchor.y, sprite.anchor.z).dot(IsoProjection.CAMERA_BASIS.z), index, sprite])
	keyed.sort()
	return keyed.map(func(entry: Array) -> Sprite: return entry[2])


## One quad per sprite, facing the camera through its anchor so the camera
## draws its texels on the iso pixels of its image at its top-left. UV2 is
## the iso pixel of atlas texel (0, 0) for that sprite.
static func _mesh(sprites: Array, placed: Packed) -> ArrayMesh:
	var vertices := PackedVector3Array()
	var uvs := PackedVector2Array()
	var iso_offsets := PackedVector2Array()
	var indices := PackedInt32Array()
	var customs: Array[PackedFloat32Array] = [PackedFloat32Array(), PackedFloat32Array(), PackedFloat32Array(), PackedFloat32Array()]
	var atlas_size := Vector2(placed.atlas.get_size())
	for sprite: Sprite in sprites:
		var size := Vector2(sprite.image.get_size())
		var atlas_position := Vector2(placed.positions[sprite.image])
		var first := vertices.size()
		for corner in QUAD_CORNERS:
			vertices.append(IsoProjection.facing_plane_point(sprite.anchor, sprite.top_left + corner * size))
			uvs.append((atlas_position + corner * size) / atlas_size)
			iso_offsets.append(sprite.top_left - atlas_position)
		indices.append_array([first, first + 1, first + 2, first, first + 2, first + 3])
		var attributes := _volume_attributes(sprite.volume)
		for corner in QUAD_CORNERS.size():
			for index in customs.size():
				customs[index].append_array(attributes.slice(index * 4, index * 4 + 4))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_TEX_UV2] = iso_offsets
	arrays[Mesh.ARRAY_INDEX] = indices
	arrays[Mesh.ARRAY_CUSTOM0] = customs[0]
	arrays[Mesh.ARRAY_CUSTOM1] = customs[1]
	arrays[Mesh.ARRAY_CUSTOM2] = customs[2]
	arrays[Mesh.ARRAY_CUSTOM3] = customs[3]
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, ATTRIBUTE_FORMAT)
	return mesh
