extends Node3D

## Every furniture item of the office manifest side by side, the showroom
## Blender built from the manifest alone, each item in its first variant and
## front orientation, lit as the office is. The screenshot script holds it to
## the manifest: an item missing from it fails the run.

# Read by the 3D scene's screenshot script once the showroom is drawn: the items it holds.
const VIEW_HOOK := "__terrariumFurniture3d"
const FURNITURE_MODEL := "res://models/furniture.glb"
const GROUND := "catalog_ground"

@onready var _camera: OfficeCamera3D = $Camera


func _ready() -> void:
	var catalog := GltfModel.instantiate(FURNITURE_MODEL)
	if catalog == null:
		return
	add_child(catalog)
	OfficeLight3D.light(self, OfficeLight3D.toward_sun(catalog))
	_camera.fit_model(catalog)
	await RenderingServer.frame_post_draw
	if not OS.has_feature("web"):
		return
	var items := []
	for child in catalog.get_children():
		if child is MeshInstance3D and child.name != GROUND and (child as MeshInstance3D).mesh.get_surface_count() > 0:
			items.append(str(child.name))
	JavaScriptBridge.eval("window.%s = %s" % [VIEW_HOOK, JSON.stringify({"items": items, "zoom": _camera.zoom})])
