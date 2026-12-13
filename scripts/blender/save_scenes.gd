extends SceneTree

## Run by npm run models:build in an imported copy of the Godot project:
## saves every model imported from a .glb under res://models as a scene
## beside it, keeping the uid of the scene it replaces. Godot names an
## imported scene's sub-resources at random on every import, so the scenes
## are saved and committed once and every export packs the same bytes.

const MODELS_DIR := "res://models"
const MODEL_EXTENSION := "glb"
const SCENE_EXTENSION := "scn"


func _init() -> void:
	var saved := true
	for model in _models(MODELS_DIR):
		saved = _save(model) and saved
	quit(0 if saved else 1)


static func _models(dir: String) -> PackedStringArray:
	var found := PackedStringArray()
	for sub in DirAccess.get_directories_at(dir):
		found.append_array(_models(dir.path_join(sub)))
	for file in DirAccess.get_files_at(dir):
		if file.get_extension() == MODEL_EXTENSION:
			found.append(dir.path_join(file))
	return found


static func _save(model: String) -> bool:
	var scene := load(model) as PackedScene
	if scene == null:
		printerr("[models:build] %s did not import as a scene" % model)
		return false
	var path := "%s.%s" % [model.get_basename(), SCENE_EXTENSION]
	var uid := ResourceLoader.get_resource_uid(path) if FileAccess.file_exists(path) else ResourceUID.INVALID_ID
	var error := ResourceSaver.save(scene, path, ResourceSaver.FLAG_COMPRESS)
	if error != OK:
		printerr("[models:build] saving %s: %s" % [path, error_string(error)])
		return false
	if uid != ResourceUID.INVALID_ID:
		ResourceSaver.set_uid(path, uid)
	print("[models:build] wrote %s" % path)
	return true
