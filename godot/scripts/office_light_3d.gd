class_name OfficeLight3D
extends RefCounted

## The light every 3D scene of the office shares, for the WebGL2 renderer:
## flat Lambert materials, one soft sun from the direction Blender baked the
## models' shadows from, a flat ambient colour, no post-process. The sun casts
## no shadow: in Godot 4.7.2's Compatibility renderer a shadowed directional
## light is added twice once the ambient light is not black, which doubled the
## office's brightness in the web export. The models carry their shadows and
## occlusion baked in, and a character casts its own (Character3D).

## The empty every model carries at the unit vector pointing to the sun.
const SUN_MARKER := "Sun"
const SUN_ENERGY := 0.6
const AMBIENT_COLOR := Color("#e8eef8")
const AMBIENT_ENERGY := 0.5
const CLEAR_COLOR := Color(0.0784314, 0.0862745, 0.109804)


## The direction to the sun `model` was baked with.
static func toward_sun(model: Node3D) -> Vector3:
	var marker := model.find_child(SUN_MARKER, true, false) as Node3D
	return marker.position.normalized()


## Adds the sun shining from `toward` and the environment to `scene`.
static func light(scene: Node, toward: Vector3) -> void:
	var sun := DirectionalLight3D.new()
	sun.basis = Basis.looking_at(-toward)
	sun.light_energy = SUN_ENERGY
	scene.add_child(sun)
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = CLEAR_COLOR
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = AMBIENT_COLOR
	environment.ambient_light_energy = AMBIENT_ENERGY
	environment.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var world := WorldEnvironment.new()
	world.environment = environment
	scene.add_child(world)
