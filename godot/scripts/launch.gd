extends Node

## The main scene: runs the scene the launch arguments name, the 2D office
## unless `--scene=<name>` follows `--` on the command line. The server puts
## that argument in the web export's page when TERRARIUM_GODOT_SCENE asks for
## another scene, and `godot --path godot -- --scene=office3d` passes it to a
## desktop run.

const SCENE_ARGUMENT := "--scene="
const DEFAULT_SCENE := "office"
const SCENES := {
	"office": "res://scenes/office.tscn",
	"office3d": "res://scenes/office3d.tscn",
	"grid_proof3d": "res://scenes/grid_proof3d.tscn",
	"scale_check3d": "res://scenes/scale_check3d.tscn",
	"catalogue3d": "res://scenes/catalogue3d.tscn",
	"occlusion_check3d": "res://scenes/occlusion_check3d.tscn",
}


func _ready() -> void:
	get_tree().change_scene_to_file.call_deferred(SCENES[_requested_scene()])


static func _requested_scene() -> String:
	for argument in OS.get_cmdline_user_args():
		if not argument.begins_with(SCENE_ARGUMENT):
			continue
		var scene := argument.trim_prefix(SCENE_ARGUMENT)
		if SCENES.has(scene):
			return scene
		push_error("Unknown scene \"%s\" (known: %s), running %s" % [scene, ", ".join(SCENES.keys()), DEFAULT_SCENE])
	return DEFAULT_SCENE
