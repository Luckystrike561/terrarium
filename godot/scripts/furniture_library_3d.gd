class_name FurnitureLibrary3D
extends RefCounted

## The furniture Blender built from the office manifest: one model per
## manifest item, read once from furniture.glb and copied wherever a room
## places the item. Each model is a root whose glTF extras say what the item
## is (item, category, placement, footprint, height_m, seat_m, states,
## orientations), over the parts every state shares and one part per state
## the item has, which only that state shows. Copies share the meshes.

const ITEM_KEY := "item"
const STATE_KEY := "state"
const SEAT_KEY := "seat_m"

var _scene: Node3D
## Item id → its model.
var _models: Dictionary[String, Node3D] = {}


## Null, with the reason logged, when the file cannot be read.
static func open(path: String) -> FurnitureLibrary3D:
	var scene := GltfModel.instantiate(path)
	if scene == null:
		return null
	var library := FurnitureLibrary3D.new()
	library._scene = scene
	for model in scene.get_children():
		var extras: Dictionary = model.get_meta("extras", {})
		if extras.has(ITEM_KEY):
			library._models[extras[ITEM_KEY]] = model
	return library


func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE and _scene != null:
		_scene.free()


func item_ids() -> PackedStringArray:
	return PackedStringArray(_models.keys())


func has_item(item_id: String) -> bool:
	return _models.has(item_id)


## Item id → the height of its seat surface in metres, for every item with a seat.
func seat_heights() -> Dictionary:
	var heights := {}
	for item_id in _models:
		var seat = info(item_id).get(SEAT_KEY)
		if seat != null:
			heights[item_id] = seat
	return heights


## The item's glTF extras.
func info(item_id: String) -> Dictionary:
	return _models[item_id].get_meta("extras", {})


## A copy of the item's model showing `state` (any state part shows nothing
## for an item without states), at the origin.
func instantiate(item_id: String, state: String) -> Node3D:
	var model := _models[item_id].duplicate() as Node3D
	model.transform = Transform3D.IDENTITY
	for part in model.get_children():
		var part_state: String = part.get_meta("extras", {}).get(STATE_KEY, "")
		if not part_state.is_empty():
			part.visible = part_state == state
	return model
