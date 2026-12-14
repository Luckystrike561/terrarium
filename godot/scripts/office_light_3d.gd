class_name OfficeLight3D
extends RefCounted

## The light every 3D scene of the office shares, direction B's, for the
## WebGL2 renderer: one broad key from above and the viewer's front left
## over flat Lambert materials, a high white ambient, linear tone mapping,
## no shadow and no post-process. The contact occlusion is baked into the
## models, so nothing goes crisp or black.
##
## Tops and faces turned to +row come out near their palette colour, faces
## turned to +col at about 0.87 of it, the ratio of the palette's wall to
## its wall shade. The sun casts no shadow: in Godot 4.7.2's Compatibility
## renderer a shadowed directional light is added twice once the ambient
## light is not black. Behind the cutaway is the backdrop's pale cream.

const SUN_ELEVATION_DEG := 45.0
const SUN_FROM := Vector2(0.5, 0.87)
const SUN_ENERGY := 0.35
const AMBIENT_COLOR := Color.WHITE
const AMBIENT_ENERGY := 0.75
## palette.BACKDROP in the model scripts.
const BACKDROP := Color("#eef6c5")


static func add_to(scene: Node3D) -> void:
	var sun := DirectionalLight3D.new()
	var elevation := deg_to_rad(SUN_ELEVATION_DEG)
	var toward_sun := Vector3(SUN_FROM.x, 0.0, SUN_FROM.y).normalized() * cos(elevation) + Vector3.UP * sin(elevation)
	sun.basis = Basis.looking_at(-toward_sun)
	sun.light_energy = SUN_ENERGY
	scene.add_child(sun)
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = BACKDROP
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = AMBIENT_COLOR
	environment.ambient_light_energy = AMBIENT_ENERGY
	environment.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var world := WorldEnvironment.new()
	world.environment = environment
	scene.add_child(world)
