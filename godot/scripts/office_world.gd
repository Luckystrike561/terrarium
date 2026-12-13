class_name OfficeWorld
extends Node3D

## One floor of the office as a 3D diorama, in world units (IsoProjection):
## the room shell built from the layout, the furniture models placed on it
## and the characters among them, lit by the office's sun and sky in the
## shaders every surface shares, seen through an orthographic camera that
## puts every point on the iso pixel the 2D office draws it on. The camera
## only moves: the office never does.

## From the target the camera looks at, towards the camera: 30° up, from the +col +row corner.
const VIEW_FROM := Vector3(0.6123724356957945, 0.5, 0.6123724356957945)
const CAMERA_DISTANCE := 60.0
const CAMERA_NEAR := 1.0
const CAMERA_FAR := 160.0

## The rectangle the camera fits, in iso px: the non-void tiles, raised by a back wall's height.
var view_rect: Rect2
## The whole grid, raised the same way. The camera centres it at zero pan.
var grid_rect: Rect2
var camera := Camera3D.new()
## Every tile with a floor: neither a wall nor void.
var floor_tiles: Array[Vector2i] = []
var furniture: OfficeFurniture
## The room shell's meshes.
var room: Array[MeshInstance3D] = []

var _projection: IsoProjection
var _furnishings := Node3D.new()
var _characters := Node3D.new()


func _ready() -> void:
	camera.name = "Camera"
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.keep_aspect = Camera3D.KEEP_HEIGHT
	camera.near = CAMERA_NEAR
	camera.far = CAMERA_FAR
	add_child(camera)
	_characters.name = "Characters"
	add_child(_characters)


func build(layout: OfficeLayout, manifest: OfficeManifest, floor_images: Dictionary[String, Image]) -> void:
	_projection = manifest.projection
	var tiles := TileGrid.new(layout, manifest)
	grid_rect = _projection.bounds_rect(Rect2i(0, 0, tiles.cols, tiles.rows), manifest.wall_solid_height)
	view_rect = _projection.bounds_rect(tiles.content_bounds(), manifest.wall_solid_height)
	for row in tiles.rows:
		for col in tiles.cols:
			if not tiles.is_wall(col, row) and not tiles.is_void(col, row):
				floor_tiles.append(Vector2i(col, row))
	room = OfficeRoom.build(layout, manifest, floor_images)
	for mesh in room:
		add_child(mesh)
	_furnishings.name = "Furniture"
	add_child(_furnishings)
	furniture = OfficeFurniture.new(layout, manifest, _furnishings)


## Points the camera so the office's iso origin sits on frame pixel `offset` at `zoom`, as the 2D office would.
func show_view(zoom: int, offset: Vector2i) -> void:
	var frame := get_viewport().get_visible_rect().size
	camera.size = frame.y / (IsoProjection.ISO_PX_PER_UNIT_ACROSS * zoom)
	var target := _floor_under((frame / 2 - Vector2(offset)) / zoom)
	camera.look_at_from_position(target + VIEW_FROM * CAMERA_DISTANCE, target, Vector3.UP)


## Shows or hides the room, its furniture and its characters, the web export check's grid aside.
func set_scenery_visible(shown: bool) -> void:
	for mesh in room:
		mesh.visible = shown
	_furnishings.visible = shown
	_characters.visible = shown


func add_character(character: ModelCharacter) -> void:
	_characters.add_child(character.model)


func remove_character(character: ModelCharacter) -> void:
	_characters.remove_child(character.model)


## The floor point drawn on iso pixel `iso`.
func _floor_under(iso: Vector2) -> Vector3:
	var across := iso.x / _projection.tile_size
	var down := iso.y / (_projection.tile_size / 2.0)
	return Vector3((across + down) / 2, 0.0, (down - across) / 2)
