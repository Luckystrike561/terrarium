class_name ModelCast
extends OfficeCast

## The 3D office's characters: the worker model, dressed in the colours of
## the manifest sheet each is drawn from (the worker the sheet shows, as the
## models build reads it), hue-shifted as the current client shifts a sheet.
## Every look ships with the client, so nothing is fetched. A character
## grows out of the floor as it spawns and sinks back as it despawns.

const WORKER_PATH := "res://models/characters/worker.scn"
## Sheet id → worker part → colour, written by the models build.
const LOOKS_PATH := "res://models/characters/looks.json"
## The worker's materials a look recolours.
const LOOK_PARTS: Array[String] = ["skin", "hair", "top", "bottom", "shoes"]
## The current client's spawn and despawn effect lasts as long.
const SPAWN_DURATION_SEC := 0.3
## Not quite flat, so the model's basis stays invertible.
const SPAWN_SCALE := Vector3(1.0, 0.01, 1.0)

var _world: OfficeWorld
var _worker: PackedScene
## Sheet id → worker part → colour.
var _looks: Dictionary[String, Dictionary] = {}
## Look key → worker part → material.
var _dressed: Dictionary[String, Dictionary] = {}


func _init(world: OfficeWorld, manifest: OfficeManifest, seats: OfficeSeats) -> void:
	super(manifest, seats)
	_world = world
	_worker = load(WORKER_PATH)
	_looks = _read_looks()


func has_sheet(sheet_id: String) -> bool:
	return _looks.has(sheet_id)


func _new_character(look: Look) -> OfficeCharacter:
	var worker := _worker.instantiate() as Node3D
	ModelMaterials.flatten(worker)
	_dress(worker, look)
	return ModelCharacter.new(_manifest.characters, _manifest.projection, worker)


func _stage(character: OfficeCharacter) -> void:
	var drawn := character as ModelCharacter
	_world.add_character(character)
	drawn.model.scale = SPAWN_SCALE
	drawn.scale_tween = drawn.model.create_tween()
	drawn.scale_tween.tween_property(drawn.model, "scale", Vector3.ONE, SPAWN_DURATION_SEC)


func _leave(character: OfficeCharacter) -> void:
	var drawn := character as ModelCharacter
	var model := drawn.model
	# A character leaving while it still grows shrinks from where it got to.
	drawn.scale_tween.kill()
	drawn.scale_tween = model.create_tween()
	drawn.scale_tween.tween_property(model, "scale", SPAWN_SCALE, SPAWN_DURATION_SEC)
	drawn.scale_tween.tween_callback(func() -> void:
		_world.remove_character(character)
		model.queue_free())


func _discard(character: OfficeCharacter) -> void:
	(character as ModelCharacter).model.free()


## Gives the worker's look parts the colours of `look`'s sheet.
func _dress(worker: Node3D, look: Look) -> void:
	var key := look.key()
	if not _dressed.has(key):
		_dressed[key] = {}
	var materials: Dictionary = _dressed[key]
	for mesh_instance in ModelMaterials.meshes_under(worker):
		for surface in mesh_instance.mesh.get_surface_count():
			var base := mesh_instance.mesh.surface_get_material(surface) as ShaderMaterial
			if base == null or not base.resource_name in LOOK_PARTS:
				continue
			if not materials.has(base.resource_name):
				materials[base.resource_name] = _part_material(base, look)
			mesh_instance.set_surface_override_material(surface, materials[base.resource_name])


func _part_material(base: ShaderMaterial, look: Look) -> ShaderMaterial:
	var dressed := ModelMaterials.flat(_looks[look.sheet_id][base.resource_name], base.resource_name)
	if look.hue_shift == 0:
		return dressed
	return ModelMaterials.recoloured(dressed, {"h": look.hue_shift, "s": 0, "b": 0, "c": 0})


static func _read_looks() -> Dictionary[String, Dictionary]:
	var looks: Dictionary[String, Dictionary] = {}
	var document: Variant = JSON.parse_string(FileAccess.get_file_as_string(LOOKS_PATH))
	if not document is Dictionary:
		push_error("[Godot] %s is not a JSON object" % LOOKS_PATH)
		return looks
	for sheet_id: String in document:
		var parts := {}
		for part in LOOK_PARTS:
			parts[part] = Color.html(str(document[sheet_id].get(part, "")))
		looks[sheet_id] = parts
	return looks
