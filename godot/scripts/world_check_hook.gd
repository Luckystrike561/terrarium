class_name WorldCheckHook
extends RefCounted

## The web export check's handle on the 3D office: a page function taking
## one JSON command, and its answer published once the frame showing its
## result is drawn.
##
## A command is a JSON object with an "op":
## - "grid" shows nothing but the floor, every tile flat in its own colour,
##   unlit: red GRID_CHANNEL_BASE + GRID_CHANNEL_STEP * col, green the same
##   by row, blue GRID_BLUE. Godot keeps vertex colours as 8-bit linear
##   light, which crushes dark ones, so every channel stays bright.
## - "office" shows the office again.
## - "furniture" answers every placed item: its uid, type, model, the height
##   it stands on, its turn and the box its model fills, contact shadow aside.
## - "wander" switches the wander on or off ("enabled") and seeds it ("seed").

const COMMAND_HOOK := "__terrariumGodotWorld"
const STATE_HOOK := "__terrariumGodotWorldState"
const GRID_CHANNEL_BASE := 140
const GRID_CHANNEL_STEP := 5
const GRID_BLUE := 200

var _world: OfficeWorld
var _wandering: Wandering
var _manifest: OfficeManifest
var _commands_handled := 0
var _grid: MeshInstance3D
## Kept alive for as long as the page may call it.
var _callback: JavaScriptObject


func _init(world: OfficeWorld, wandering: Wandering, manifest: OfficeManifest) -> void:
	_world = world
	_wandering = wandering
	_manifest = manifest
	_callback = JavaScriptBridge.create_callback(_on_command)
	JavaScriptBridge.get_interface("window").set(COMMAND_HOOK, _callback)


func _on_command(args: Array) -> void:
	var command: Variant = JSON.parse_string(str(args[0]))
	var answer := {}
	if command is Dictionary:
		answer = _run(command)
	else:
		push_error("[Godot] world command %s is not a JSON object" % [args[0]])
	await RenderingServer.frame_post_draw
	_commands_handled += 1
	answer["handled"] = _commands_handled
	JavaScriptBridge.eval("window.%s = %s" % [STATE_HOOK, JSON.stringify(answer, "", false, true)])


func _run(command: Dictionary) -> Dictionary:
	match command.get("op"):
		"grid":
			_show_grid(true)
		"office":
			_show_grid(false)
		"furniture":
			return {"furniture": _furniture()}
		"wander":
			_wandering.is_enabled = bool(command.get("enabled", true))
			_wandering.rng.seed = int(command.get("seed", 0))
		_:
			push_error("[Godot] unknown world command %s" % [command])
	return {}


func _show_grid(is_shown: bool) -> void:
	if _grid == null:
		_grid = _grid_mesh()
		_world.add_child(_grid)
	_world.set_scenery_visible(not is_shown)
	_grid.visible = is_shown


## Every floor tile the room has, flat in its own colour.
func _grid_mesh() -> MeshInstance3D:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for tile in _world.floor_tiles:
		var color := Color8(
			GRID_CHANNEL_BASE + GRID_CHANNEL_STEP * tile.x, GRID_CHANNEL_BASE + GRID_CHANNEL_STEP * tile.y, GRID_BLUE)
		for corner: Vector2i in [Vector2i(0, 0), Vector2i(1, 1), Vector2i(0, 1), Vector2i(0, 0), Vector2i(1, 0), Vector2i(1, 1)]:
			surface.set_color(color)
			surface.add_vertex(Vector3(tile.x + corner.x, 0, tile.y + corner.y))
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.vertex_color_use_as_albedo = true
	var grid := MeshInstance3D.new()
	grid.name = "GridProof"
	grid.mesh = surface.commit()
	grid.material_override = material
	return grid


func _furniture() -> Array:
	var placed := []
	for entry in _world.furniture.placed:
		var box := _model_box(entry.model)
		placed.append({
			"uid": entry.item.uid,
			"type": entry.item.type,
			"itemId": entry.frame.item_id,
			"col": entry.item.col,
			"row": entry.item.row,
			"base": entry.base,
			"yaw": entry.yaw,
			"low": [box.position.x, box.position.y, box.position.z],
			"high": [box.end.x, box.end.y, box.end.z],
		})
	return placed


## The world box the meshes of `model` fill, its contact shadow aside.
static func _model_box(model: Node3D) -> AABB:
	var box := AABB()
	var is_first := true
	for mesh_instance in ModelMaterials.meshes_under(model):
		if mesh_instance.name == ModelCharacter.SHADOW_NODE:
			continue
		var part := mesh_instance.global_transform * mesh_instance.get_aabb()
		box = part if is_first else box.merge(part)
		is_first = false
	return box
