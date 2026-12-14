extends Node

## The 3D office as the game shows it, at the game camera's fitted zoom 1,
## drawn at three times the game's 640 x 360 frame with 4x MSAA: the office
## scene itself, hosted in a 1920 x 1080 render target, so the camera fits it
## at zoom 3 of that target, which is zoom 1 of the game's frame.
##
##     godot --path godot res://style_b/office_view.tscn -- [--capture=docs/media/art-direction/style-b-office.png]

const StyleBStage := preload("res://style_b/style_b_stage.gd")
const OFFICE_SCENE := preload("res://scenes/office3d.tscn")


func _ready() -> void:
	var viewport := StyleBStage.add_viewport(self)
	viewport.add_child(OFFICE_SCENE.instantiate())
