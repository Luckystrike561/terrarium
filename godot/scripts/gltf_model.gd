class_name GltfModel
extends RefCounted

## A model of the 3D office, read at run time from the .glb Blender exports
## and given flat Lambert materials: its glTF base colour, the occlusion baked
## into its vertex colours multiplied in, no specular highlight. A baked
## lightmap (the floor's, a character's contact shadow) is filtered
## linearly, without the mipmaps the embedded image does not carry. The .glb
## files ship as they are (their importer is "keep"): Godot's scene import
## gives the imported nodes random ids, so importing them would make every
## web export differ from the last.
##
## The web export keeps the models out of its pack, which the 2D office
## downloads whole before its first frame, and serves them beside the page
## instead: a 3D scene fetches the ones it reads first. A desktop run reads
## them from the project.

## Where the web export's models are, relative to its page (`npm run godot:export` copies them there).
const WEB_MODELS_DIR := "models/"

## Model bytes fetched in the web export, by res:// path.
static var _fetched: Dictionary[String, PackedByteArray] = {}


## Fetches the models at `paths` in the web export, all at once, through
## HTTPRequest nodes under `parent`. False, with the reason logged, when one
## cannot be fetched; true at once in a desktop run.
static func fetch(parent: Node, paths: Array[String]) -> bool:
	if not OS.has_feature("web"):
		return true
	var base := str(JavaScriptBridge.eval("new URL('%s', document.baseURI).href" % WEB_MODELS_DIR))
	var pending := {"count": 0}
	for path in paths:
		if _fetched.has(path):
			continue
		var request := HTTPRequest.new()
		parent.add_child(request)
		request.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
			if result == HTTPRequest.RESULT_SUCCESS and code == 200:
				_fetched[path] = body
			else:
				push_error("Cannot fetch %s: result %d, HTTP %d" % [path, result, code])
			pending.count -= 1
			request.queue_free())
		var error := request.request(base + path.get_file())
		if error != OK:
			push_error("Cannot fetch %s: %s" % [path, error_string(error)])
			request.queue_free()
			continue
		pending.count += 1
	while pending.count > 0:
		await parent.get_tree().process_frame
	return paths.all(func(path: String) -> bool: return _fetched.has(path))


static func instantiate(path: String) -> Node3D:
	var document := GLTFDocument.new()
	var state := GLTFState.new()
	var error := document.append_from_buffer(_fetched[path], "", state) if _fetched.has(path) else document.append_from_file(path, state)
	if error != OK:
		push_error("Cannot read %s: %s" % [path, error_string(error)])
		return null
	var scene := document.generate_scene(state) as Node3D
	for mesh_instance: MeshInstance3D in scene.find_children("*", "MeshInstance3D", true, false):
		_flatten(mesh_instance.mesh)
	return scene


static func _flatten(mesh: Mesh) -> void:
	for surface in mesh.get_surface_count():
		var material := mesh.surface_get_material(surface) as StandardMaterial3D
		if material == null:
			continue
		material.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT
		material.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
		material.metallic = 0.0
		material.roughness = 1.0
		material.vertex_color_use_as_albedo = mesh.surface_get_format(surface) & Mesh.ARRAY_FORMAT_COLOR != 0
		if material.albedo_texture != null:
			material.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR
