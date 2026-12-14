extends Node3D

## Every furniture item of the office manifest once, as the catalogue
## layout Blender builds from the manifest places them: wall items on the
## two back walls, floor items a tile apart, surface items on desks. The
## camera fits the whole catalogue.

# Read by the 3D scene's check once the catalogue is on screen: every item
# placed, how many triangles it draws and where it lands in the frame.
const VIEW_HOOK := "__terrariumCatalogue3d"
const CATALOGUE_MODEL := "res://models/catalogue.glb"
const FURNITURE_MODEL := "res://models/furniture.glb"

@onready var _camera: OfficeCamera3D = $Camera


func _ready() -> void:
	OfficeLight3D.add_to(self)
	if not await GltfModel.fetch(self, [FURNITURE_MODEL, CATALOGUE_MODEL]):
		return
	var library := FurnitureLibrary3D.open(FURNITURE_MODEL)
	if library == null:
		return
	var room := OfficeRoom3D.open(CATALOGUE_MODEL, library)
	if room == null:
		return
	add_child(room)
	_camera.fit(SceneStats3D.corners(room))
	await RenderingServer.frame_post_draw
	if not OS.has_feature("web"):
		return
	var items := []
	for index in room.placements.size():
		var model := room.models[index]
		var item: Dictionary = room.placements[index].duplicate()
		item["triangles"] = SceneStats3D.triangles(model)
		item["frameBounds"] = SceneStats3D.frame_bounds(_camera, SceneStats3D.corners(model))
		items.append(item)
	var view := {"zoom": _camera.zoom, "libraryItems": library.item_ids(), "items": items, "triangles": SceneStats3D.triangles(self)}
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify(view)])
