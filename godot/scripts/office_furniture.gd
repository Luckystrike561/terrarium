class_name OfficeFurniture
extends RefCounted

## The layout's furniture as the 3D office places it: each item's model,
## authored facing +row in its front orientation, turned to its variant's
## orientation and centred on the variant's footprint, standing on the floor,
## on the desk or counter under it, or hanging on its wall tile. The model of
## an item that is on lights its screens, and one the layout recolours is
## recoloured as the current client recolours its sprite.

const MODEL_PATH := "res://models/furniture/%s.scn"
## Turn about +y from the model's front (+row, +z) to each orientation's front.
const ORIENTATION_YAW: Dictionary[String, float] = {"": 0.0, "front": 0.0, "right": PI / 2, "back": PI, "left": -PI / 2}
const ON_STATE := "on"
const SURFACE_PLACEMENT := "surface"
const FLOOR_PLACEMENT := "floor"

## Every item placed, in layout order.
var placed: Array[Placed] = []

static var _scenes: Dictionary[String, PackedScene] = {}


## One item of the layout and its model in the office.
class Placed:
	var item: OfficeLayout.PlacedFurniture
	var frame: OfficeManifest.FurnitureFrame
	var model: Node3D
	## Height of what it stands on, in units: the floor, or the top of the desk or counter under it.
	var base: float
	var yaw: float


## Places every item of `layout` under `parent`. Items the manifest lacks are skipped with a warning.
func _init(layout: OfficeLayout, manifest: OfficeManifest, parent: Node3D) -> void:
	var support := _support_heights(layout, manifest)
	for item in layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = manifest.furniture.get(item.type)
		if frame == null:
			push_warning("[Godot] the office manifest has no furniture %s" % item.type)
			continue
		var scene := _scene(frame.item_id)
		if scene == null:
			continue
		var entry := Placed.new()
		entry.item = item
		entry.frame = frame
		entry.base = support.get(Vector2i(item.col, item.row), 0.0) if frame.placement == SURFACE_PLACEMENT else 0.0
		entry.yaw = ORIENTATION_YAW.get(frame.orientation, 0.0)
		entry.model = scene.instantiate() as Node3D
		entry.model.name = item.uid if not item.uid.is_empty() else item.type
		entry.model.position = Vector3(item.col + frame.footprint.x / 2.0, entry.base, item.row + frame.footprint.y / 2.0)
		entry.model.rotation.y = entry.yaw
		ModelMaterials.flatten(entry.model)
		if frame.state == ON_STATE:
			ModelMaterials.light_screens(entry.model)
		if not item.color.is_empty():
			ModelMaterials.recolour(entry.model, item.color)
		parent.add_child(entry.model)
		placed.append(entry)


## Tile → the top of the highest floor item on it, in units, where surface items stand.
static func _support_heights(layout: OfficeLayout, manifest: OfficeManifest) -> Dictionary[Vector2i, float]:
	var heights: Dictionary[Vector2i, float] = {}
	for item in layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = manifest.furniture.get(item.type)
		if frame == null or frame.placement != FLOOR_PLACEMENT:
			continue
		var top := IsoProjection.units_up(frame.height_z)
		for tile in OfficeSeats.footprint_tiles(item, frame):
			heights[tile] = maxf(heights.get(tile, 0.0), top)
	return heights


static func _scene(item_id: String) -> PackedScene:
	if not _scenes.has(item_id):
		var path := MODEL_PATH % item_id
		if not ResourceLoader.exists(path):
			push_error("[Godot] the 3D office has no model for %s" % item_id)
			_scenes[item_id] = null
		else:
			_scenes[item_id] = load(path)
	return _scenes[item_id]
