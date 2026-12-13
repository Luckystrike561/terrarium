class_name OfficeLight3D
extends RefCounted

## The light every 3D scene of the office shares, for the WebGL2 renderer:
## one soft sun and a flat ambient colour over flat Lambert materials, the
## occlusion and the sun's shadow baked into the models, no post-process.
##
## The sun comes from the viewer's front left, high, so tops are brightest,
## faces turned to +row mid and faces turned to +col darkest, as in the 2D art.
## It casts no shadow: in Godot 4.7.2's Compatibility renderer a shadowed
## directional light is added twice once the ambient light is not black,
## which doubled the office's brightness in the web export. Blender bakes
## its shadow from the same direction instead (lighting.SUN_ELEVATION_DEG and
## SUN_FROM_GRID in the model scripts).

const SUN_ELEVATION_DEG := 64.0
const SUN_FROM := Vector2(0.5, 0.87)
const SUN_ENERGY := 0.6
const AMBIENT_COLOR := Color("#e8eef8")
const AMBIENT_ENERGY := 0.5
const CLEAR_COLOR := Color(0.0784314, 0.0862745, 0.109804)


static func add_to(scene: Node3D) -> void:
	var sun := DirectionalLight3D.new()
	var elevation := deg_to_rad(SUN_ELEVATION_DEG)
	var toward_sun := Vector3(SUN_FROM.x, 0.0, SUN_FROM.y).normalized() * cos(elevation) + Vector3.UP * sin(elevation)
	sun.basis = Basis.looking_at(-toward_sun)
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
