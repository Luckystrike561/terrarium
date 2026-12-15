class_name FurnitureLibrary3D
extends RefCounted

## The furniture Blender built from the office manifest: one model per
## manifest item, read once from furniture.glb and copied wherever a room
## places the item. Each model is a root whose glTF extras say what the
## item is (item, category, placement, footprint, height_m, seat_m,
## seat_pull_m, states, orientations), over the parts every state shares
## and one part per state the item has, which only that state shows. The
## same file holds the props a room places by rule, each a root whose
## extras name its `prop`: the laptops of sitters with no PC. Copies share
## the meshes.

const ITEM_KEY := "item"
const PROP_KEY := "prop"
const STATE_KEY := "state"
const SEAT_KEY := "seat_m"
const SEAT_PULL_KEY := "seat_pull_m"

var _scene: Node3D
## Item id → its model.
var _models: Dictionary[String, Node3D] = {}
## Prop id → its model.
var _props: Dictionary[String, Node3D] = {}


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
		elif extras.has(PROP_KEY):
			library._props[extras[PROP_KEY]] = model
	return library


func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE and _scene != null:
		_scene.free()


func item_ids() -> PackedStringArray:
	return PackedStringArray(_models.keys())


func has_item(item_id: String) -> bool:
	return _models.has(item_id)


func has_prop(prop_id: String) -> bool:
	return _props.has(prop_id)


## Item id → the height of its seat surface in metres, for every item with a seat.
func seat_heights() -> Dictionary:
	var heights := {}
	for item_id in _models:
		var seat = info(item_id).get(SEAT_KEY)
		if seat != null:
			heights[item_id] = seat
	return heights


## Item id → how far its seat stands drawn up toward what it faces, in metres, for every item with a seat.
func seat_pulls() -> Dictionary:
	var pulls := {}
	for item_id in seat_heights():
		pulls[item_id] = info(item_id).get(SEAT_PULL_KEY, 0.0)
	return pulls


## The item's glTF extras.
func info(item_id: String) -> Dictionary:
	return _models[item_id].get_meta("extras", {})


## A copy of the item's model showing `state` (any state part shows nothing
## for an item without states), at the origin.
func instantiate(item_id: String, state: String) -> Node3D:
	var model := _models[item_id].duplicate() as Node3D
	model.transform = Transform3D.IDENTITY
	show_state(model, state)
	return model


## Shows the parts of `state` on a copy of an item's model and hides those of its other states.
static func show_state(model: Node3D, state: String) -> void:
	for part in model.get_children():
		var part_state: String = part.get_meta("extras", {}).get(STATE_KEY, "")
		if not part_state.is_empty():
			part.visible = part_state == state


## A copy of the prop's model, at the origin.
func instantiate_prop(prop_id: String) -> Node3D:
	var model := _props[prop_id].duplicate() as Node3D
	model.transform = Transform3D.IDENTITY
	return model
