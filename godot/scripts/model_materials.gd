class_name ModelMaterials
extends RefCounted

## The 3D office's materials: flat colours, the ambient occlusion baked into
## each vertex's colour multiplied in, lit by the office's sun and sky in the
## two shaders every surface shares (shaders/flat.gdshader and
## shaders/flat_translucent.gdshader), so WebGL2 compiles two small programs
## for the whole office. A model's materials come from its Blender source,
## named after the palette entries it picks, and are swapped for these once
## per model.

## A display surface: dark while its item is off, glowing while it is on.
const SCREEN := "screen"
## Black, the darkness baked into its vertex alpha.
const CONTACT_SHADOW := "contact_shadow"
const SCREEN_GLOW := Color8(0x7c, 0xd6, 0xff)
const FLAT_SHADER := preload("res://shaders/flat.gdshader")
const TRANSLUCENT_SHADER := preload("res://shaders/flat_translucent.gdshader")
const ALBEDO := &"albedo"
const GLOW := &"glow"

## The flat material each imported one was swapped for.
static var _flat_of: Dictionary[Material, ShaderMaterial] = {}
static var _screen_glow: ShaderMaterial
## Material and colour value → that material recoloured.
static var _recoloured: Dictionary[String, ShaderMaterial] = {}


## An opaque surface in `albedo`, named `material_name`.
static func flat(albedo: Color, material_name := "") -> ShaderMaterial:
	return _shaded(FLAT_SHADER, albedo, material_name)


## A see-through surface in `albedo`, its alpha times the vertex colour's.
static func translucent(albedo: Color, material_name := "") -> ShaderMaterial:
	return _shaded(TRANSLUCENT_SHADER, albedo, material_name)


## Swaps every imported material of the meshes under `root` for its flat one.
## Instances of one model share their meshes, so this runs once per model.
static func flatten(root: Node) -> void:
	for mesh_instance in meshes_under(root):
		var mesh := mesh_instance.mesh
		for surface in mesh.get_surface_count():
			var imported := mesh.surface_get_material(surface) as BaseMaterial3D
			if imported == null:
				continue
			if not _flat_of.has(imported):
				_flat_of[imported] = _flat_for(imported)
			mesh.surface_set_material(surface, _flat_of[imported])


## Lights up every screen under `root`, for an item in its "on" state.
static func light_screens(root: Node) -> void:
	if _screen_glow == null:
		_screen_glow = flat(Color.BLACK, SCREEN)
		_screen_glow.set_shader_parameter(GLOW, SCREEN_GLOW)
	for mesh_instance in meshes_under(root):
		for surface in mesh_instance.mesh.get_surface_count():
			if name_of(mesh_instance.mesh.surface_get_material(surface)) == SCREEN:
				mesh_instance.set_surface_override_material(surface, _screen_glow)


## Recolours every surface under `root` by the layout's colour value, as the
## current client recolours the item's sprite. Screens and shadows keep theirs.
static func recolour(root: Node, color: Dictionary) -> void:
	for mesh_instance in meshes_under(root):
		var mesh := mesh_instance.mesh
		for surface in mesh.get_surface_count():
			var material := mesh.surface_get_material(surface) as ShaderMaterial
			if material == null or name_of(material) in [SCREEN, CONTACT_SHADOW]:
				continue
			mesh_instance.set_surface_override_material(surface, recoloured(material, color))


## `material` with its albedo turned by the colour value.
static func recoloured(material: ShaderMaterial, color: Dictionary) -> ShaderMaterial:
	var key := "%d:%s" % [material.get_instance_id(), JSON.stringify(color)]
	if not _recoloured.has(key):
		var swatch := Image.create_empty(1, 1, false, Image.FORMAT_RGBA8)
		swatch.set_pixel(0, 0, material.get_shader_parameter(ALBEDO))
		var copy := material.duplicate() as ShaderMaterial
		copy.set_shader_parameter(ALBEDO, Colorize.apply(swatch, color).get_pixel(0, 0))
		_recoloured[key] = copy
	return _recoloured[key]


## The palette entry a material was named after, or "".
static func name_of(material: Material) -> String:
	return material.resource_name if material != null else ""


## Every mesh under `root`, `root` included.
static func meshes_under(root: Node) -> Array[MeshInstance3D]:
	var found: Array[MeshInstance3D] = []
	if root is MeshInstance3D:
		found.append(root)
	for child in root.get_children():
		found.append_array(meshes_under(child))
	return found


static func _flat_for(imported: BaseMaterial3D) -> ShaderMaterial:
	var material_name := imported.resource_name
	if material_name == CONTACT_SHADOW:
		return translucent(Color.BLACK, material_name)
	return flat(imported.albedo_color, material_name)


static func _shaded(shader: Shader, albedo: Color, material_name: String) -> ShaderMaterial:
	var material := ShaderMaterial.new()
	material.shader = shader
	material.resource_name = material_name
	material.set_shader_parameter(ALBEDO, albedo)
	return material
