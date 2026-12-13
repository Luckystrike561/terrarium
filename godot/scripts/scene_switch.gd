extends Node

## Opens the office the page asks for: the 3D office, or the 2D one, kept as
## the rollback until the pixel-art office is retired, with `?scene=2d` in
## the page URL (`--scene=2d` after `--` when run from the editor).

const SCENE_PARAMETER := "scene"
const OFFICE_2D_SCENE := "2d"
const OFFICE_2D := "res://scenes/office.tscn"
const OFFICE_3D := "res://scenes/office_3d.tscn"


func _ready() -> void:
	get_tree().change_scene_to_file.call_deferred(OFFICE_2D if _asked_scene() == OFFICE_2D_SCENE else OFFICE_3D)


static func _asked_scene() -> String:
	if OS.has_feature("web"):
		return str(JavaScriptBridge.eval("new URLSearchParams(location.search).get('%s') ?? ''" % SCENE_PARAMETER))
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with("--%s=" % SCENE_PARAMETER):
			return argument.get_slice("=", 1)
	return ""
