class_name Character3D
extends Node3D

## One character of the 3D office: the rigged direction B figure, standing,
## walking, sitting down, seated or standing up. Walking, it goes from tile
## centre to tile centre, one step to any of the eight neighbouring tiles at
## a time, turned toward each step. Sitting down, its root slides from where
## it stands onto the seat's root while the clip cross-fades into the seated
## one, and standing up does the reverse, so it never jumps. The facing
## turns at TURN_DEG_PER_SEC instead of snapping, and the clips cross-fade
## over BLEND_SEC with the clip under way left where it is, so a new facing
## never makes the model pop. The tile is the last one reached. It can fade
## in and out, as it comes in at the door and leaves through it, dissolving
## rather than turning translucent: each fragment is drawn whole or not at
## all, so a fading character still writes depth and nothing is sorted.
##
## Characters in one outfit share its meshes, every part of the figure in
## one surface, so an outfit costs no geometry and a character one draw. The
## figure has two bodies on its one skeleton: the near one as modelled, and
## a far one with a quarter of its triangles for the game camera's zoom 1,
## where the near one's chamfers and round joints are under a pixel.

signal arrived
signal seated
signal stood
signal faded

enum Posture { STANDING, WALKING, SITTING_DOWN, SEATED, STANDING_UP }
enum Detail { NEAR, FAR }

const WALK := "walk"
const IDLE := "idle"
## The figure's glTF extras, written by Blender on its armature: the ground
## its walk covers per cycle and the cycle's length, so walking at their
## ratio keeps the feet from sliding, its outfits, each a shirt, hair and
## skin colour, the first being the one its materials are named after, and
## the CTO's, which no agent's outfit is.
const WALK_UNITS_KEY := "walk_units_per_cycle"
const WALK_CYCLE_KEY := "walk_cycle_s"
const OUTFITS_KEY := "outfits"
const CTO_OUTFIT_KEY := "cto_outfit"
const HEAD_BONE := "head"
## Blender names the far body after the near one, with this added.
const FAR_BODY_SUFFIX := "_far"
const TURN_DEG_PER_SEC := 540.0
const BLEND_SEC := 0.2
## How long sitting down and standing up take.
const SIT_SEC := 0.6
## How long fading in or out at the door takes.
const FADE_SEC := 0.4
## The noise a fading body is cut by: texels on a side, one tile wide, read
## in the body's own space, and the seed that makes it the same on every run.
const DISSOLVE_TEXELS := 64
const DISSOLVE_SEED := 49
## Triplanar blending this sharp reads each fragment's noise from one side
## of the cube but where the body turns diagonally.
const DISSOLVE_SHARPNESS := 32.0
## The most a noise texel holds, under 1 so that no fragment is kept at opacity 0.
const DISSOLVE_ALPHA_MAX := 254.0 / 255.0

## White, its alpha noise: every fading body's cut, made once.
static var _dissolve_noise: ImageTexture

var tile: Vector2i
var posture := Posture.STANDING
## Every tile its latest walk reached, oldest first.
var trail: Array[Vector2i] = []
## Which body it is drawn with.
var detail := Detail.NEAR:
	set(value):
		detail = value
		_near_body.visible = value == Detail.NEAR
		_far_body.visible = value == Detail.FAR
## How much of it is drawn, from 0 (none) to 1 (whole): below 1 it dissolves.
var opacity := 1.0:
	set(value):
		opacity = value
		_apply_opacity()
var _route: Array[Vector2i] = []
var _player: AnimationPlayer
var _body: Node3D
var _near_body: MeshInstance3D
var _far_body: MeshInstance3D
var _skeleton: Skeleton3D
var _head_bone := -1
## From the head bone's origin up to the top of the hair, standing.
var _head_top_rise := 0.0
var _facing_rad := 0.0
var _walk_units_per_sec := 1.0
## How far into a looping clip this character starts it, so a room of them does not move in step.
var _phase_sec := 0.0
var _move_from := Vector3.ZERO
var _move_to := Vector3.ZERO
var _move_elapsed_sec := 0.0
var _stand_tile := Vector2i.ZERO
var _opacity_target := 1.0
## Body → this character's dissolving copy of its outfit's material, made the first time it fades.
var _dissolving: Dictionary[MeshInstance3D, StandardMaterial3D] = {}


## Standing on the centre of `start`, facing +row, starting its looping clips `phase_sec` in.
func _init(model: Node3D, start: Vector2i, phase_sec := 0.0) -> void:
	_body = model
	add_child(model)
	_phase_sec = phase_sec
	var extras := extras_of(model)
	_walk_units_per_sec = float(extras.get(WALK_UNITS_KEY, 1.0)) / float(extras.get(WALK_CYCLE_KEY, 1.0))
	_player = model.find_children("*", "AnimationPlayer", true, false)[0]
	for clip in _player.get_animation_list():
		_player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
	var bodies := bodies_of(model)
	_near_body = bodies[Detail.NEAR]
	_far_body = bodies[Detail.FAR]
	detail = Detail.NEAR
	_skeleton = model.find_children("*", "Skeleton3D", true, false)[0]
	_head_bone = _skeleton.find_bone(HEAD_BONE)
	_head_top_rise = _near_body.get_aabb().end.y - _skeleton.get_bone_global_rest(_head_bone).origin.y
	tile = start
	position = tile_centre(start)
	play(IDLE, 0.0)


## The figure's glTF extras: its armature's custom properties.
static func extras_of(model: Node) -> Dictionary:
	for node in model.find_children("*", "", true, false):
		var extras: Dictionary = node.get_meta("extras", {})
		if extras.has(OUTFITS_KEY):
			return extras
	return {}


## The figure's near and far bodies.
static func bodies_of(model: Node3D) -> Dictionary[Detail, MeshInstance3D]:
	var bodies: Dictionary[Detail, MeshInstance3D] = {}
	for body: MeshInstance3D in model.find_children("*", "MeshInstance3D", true, false):
		bodies[Detail.FAR if body.name.ends_with(FAR_BODY_SUFFIX) else Detail.NEAR] = body
	return bodies


## The floor point at a tile's centre.
static func tile_centre(at: Vector2i) -> Vector3:
	return Vector3(at.x + 0.5, 0.0, at.y + 0.5)


## The yaw that faces a grid step: +row is the model's front at 0, +col at a quarter turn.
static func facing_of(step: Vector2i) -> float:
	return atan2(step.x, step.y)


## Each outfit of the figure as a mesh per body, by detail, every part of
## a body in one surface coloured in its vertices: the part's colour (the
## outfit's for the shirt, hair and skin) times the occlusion baked there. A
## character is then one draw rather than one per part, which twenty of them
## on screen need: the light falls on them exactly as on the figure's own
## materials.
static func outfits_of(model: Node3D) -> Array[Dictionary]:
	var outfits: Array = extras_of(model).get(OUTFITS_KEY, [])
	var dressed: Array[Dictionary] = []
	for outfit: Array in (outfits if not outfits.is_empty() else [[]]):
		dressed.append(_dressed(model, outfit))
	return dressed


## The CTO's outfit, as `outfits_of` builds one, or empty when the figure names none.
static func cto_outfit_of(model: Node3D) -> Dictionary:
	var outfit: Array = extras_of(model).get(CTO_OUTFIT_KEY, [])
	return _dressed(model, outfit) if not outfit.is_empty() else {}


static func _dressed(model: Node3D, outfit: Array) -> Dictionary:
	var bodies := bodies_of(model)
	var outfits: Array = extras_of(model).get(OUTFITS_KEY, [])
	var worn: Array = outfits[0] if not outfits.is_empty() else []
	var colors := {}
	for part in outfit.size():
		colors[worn[part]] = Color(outfit[part])
	var meshes: Dictionary[Detail, ArrayMesh] = {}
	for body_detail: Detail in bodies:
		meshes[body_detail] = _merged(bodies[body_detail].mesh as ArrayMesh, colors)
	return meshes


## `mesh`'s surfaces as one, each surface's colour, or its material's name's
## colour in `colors`, multiplied into its vertex colours.
static func _merged(mesh: ArrayMesh, colors: Dictionary) -> ArrayMesh:
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var shades := PackedColorArray()
	var bones := PackedInt32Array()
	var weights := PackedFloat32Array()
	var indices := PackedInt32Array()
	for surface in mesh.get_surface_count():
		var arrays := mesh.surface_get_arrays(surface)
		var material := mesh.surface_get_material(surface) as StandardMaterial3D
		var color: Color = colors.get(material.resource_name, material.albedo_color).srgb_to_linear()
		var first := vertices.size()
		vertices.append_array(arrays[Mesh.ARRAY_VERTEX])
		normals.append_array(arrays[Mesh.ARRAY_NORMAL])
		bones.append_array(arrays[Mesh.ARRAY_BONES])
		weights.append_array(arrays[Mesh.ARRAY_WEIGHTS])
		for occlusion: Color in arrays[Mesh.ARRAY_COLOR]:
			shades.append(Color(occlusion.r * color.r, occlusion.g * color.g, occlusion.b * color.b).linear_to_srgb())
		for index: int in arrays[Mesh.ARRAY_INDEX]:
			indices.append(first + index)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_COLOR] = shades
	arrays[Mesh.ARRAY_BONES] = bones
	arrays[Mesh.ARRAY_WEIGHTS] = weights
	arrays[Mesh.ARRAY_INDEX] = indices
	var merged := ArrayMesh.new()
	merged.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, mesh.surface_get_format(0) & Mesh.ARRAY_FLAG_USE_8_BONE_WEIGHTS)
	merged.surface_set_material(0, _vertex_coloured())
	return merged


## GltfModel's flat Lambert material with the colour all in the vertices,
## kept in sRGB there so the dark parts keep their shades in 8 bits.
static func _vertex_coloured() -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT
	material.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	material.metallic = 0.0
	material.roughness = 1.0
	material.vertex_color_use_as_albedo = true
	material.vertex_color_is_srgb = true
	return material


## The way the body faces now, mid-turn included.
func facing_yaw() -> float:
	return _body.rotation.y


## The top of the hair in world space, wherever the clip has put the head.
func head_top() -> Vector3:
	var head := _skeleton.global_transform * _skeleton.get_bone_global_pose(_head_bone).origin
	return head + Vector3.UP * _head_top_rise


## Dresses the character in an outfit from `outfits_of`.
func dress(outfit: Dictionary) -> void:
	_near_body.mesh = outfit[Detail.NEAR]
	_far_body.mesh = outfit[Detail.FAR]
	_dissolving.clear()
	_apply_opacity()


## Plays `clip`, cross-faded over `blend_sec` from the one under way, unless
## it is already playing. Without a blend the skeleton takes the clip's pose at once.
func play(clip: String, blend_sec := BLEND_SEC) -> void:
	if _player.current_animation == clip:
		return
	_player.play(clip, blend_sec)
	_player.seek(fmod(_phase_sec, _player.get_animation(clip).length), is_zero_approx(blend_sec))


func current_clip() -> String:
	return _player.current_animation


## Puts the character on its seat at once: its root on the seat's root, facing the seat's way, playing `clip`.
func seat_at(seat: Transform3D, clip: String) -> void:
	_route.clear()
	position = seat.origin
	_facing_rad = seat.basis.get_euler().y
	_body.rotation.y = _facing_rad
	posture = Posture.SEATED
	play(clip, 0.0)


## Sits down from where it stands onto `seat`, playing `clip` once seated, then emits `seated`.
func sit_down(seat: Transform3D, clip: String) -> void:
	_route.clear()
	_slide(seat.origin)
	_facing_rad = seat.basis.get_euler().y
	posture = Posture.SITTING_DOWN
	play(clip, SIT_SEC)


## Stands up from its seat onto the centre of `to`, then emits `stood`.
func stand_up(to: Vector2i) -> void:
	_slide(tile_centre(to))
	_stand_tile = to
	posture = Posture.STANDING_UP
	play(IDLE, SIT_SEC)


## Walks a route of tiles, each next to the one before, the first next to `tile`, then emits `arrived`.
func walk(route: Array[Vector2i]) -> void:
	var previous := tile
	for next in route:
		assert(next != previous and (next - previous).abs().x <= 1 and (next - previous).abs().y <= 1, "a route steps to a neighbouring tile")
		previous = next
	trail.clear()
	_route = route.duplicate()
	if _route.is_empty():
		posture = Posture.STANDING
		arrived.emit.call_deferred()
		return
	posture = Posture.WALKING
	_facing_rad = facing_of(_route[0] - tile)
	play(WALK)


## Stands where it is, facing `yaw`.
func face(yaw: float) -> void:
	_facing_rad = yaw


func is_walking() -> bool:
	return posture == Posture.WALKING


## The tile the step under way ends on, or the tile it stands on when it is not walking.
func step_under_way() -> Vector2i:
	return _route[0] if not _route.is_empty() else tile


## The tiles its walk has still to reach, the step under way first.
func route_left() -> Array[Vector2i]:
	return _route


## Fades from invisible to whole, then emits `faded`.
func fade_in() -> void:
	_opacity_target = 1.0
	opacity = 0.0


## Fades from whole to invisible, then emits `faded`.
func fade_out() -> void:
	_opacity_target = 0.0


## Holds the clip at the time it started from, any cross-fade ended, so a capture is the same on every run.
func freeze() -> void:
	var clip := _player.current_animation
	_player.stop()
	_player.play(clip, 0.0)
	_player.seek(fmod(_phase_sec, _player.current_animation_length), true)
	_player.pause()
	set_process(false)


func _process(delta: float) -> void:
	match posture:
		Posture.WALKING:
			_step(delta * _walk_units_per_sec)
		Posture.SITTING_DOWN, Posture.STANDING_UP:
			_settle(delta)
	_body.rotation.y = rotate_toward(_body.rotation.y, _facing_rad, deg_to_rad(TURN_DEG_PER_SEC) * delta)
	if opacity != _opacity_target:
		opacity = move_toward(opacity, _opacity_target, delta / FADE_SEC)
		if opacity == _opacity_target:
			faded.emit()


func _slide(to: Vector3) -> void:
	_move_from = position
	_move_to = to
	_move_elapsed_sec = 0.0


func _settle(delta: float) -> void:
	_move_elapsed_sec = minf(_move_elapsed_sec + delta, SIT_SEC)
	position = _move_from.lerp(_move_to, smoothstep(0.0, SIT_SEC, _move_elapsed_sec))
	if _move_elapsed_sec < SIT_SEC:
		return
	if posture == Posture.SITTING_DOWN:
		posture = Posture.SEATED
		seated.emit()
	else:
		posture = Posture.STANDING
		tile = _stand_tile
		stood.emit()


func _step(distance: float) -> void:
	while distance > 0.0 and is_walking():
		var next := _route[0]
		_facing_rad = facing_of(next - tile)
		var target := tile_centre(next)
		var left := position.distance_to(target)
		if distance < left:
			position = position.move_toward(target, distance)
			return
		position = target
		distance -= left
		tile = next
		trail.append(next)
		_route.pop_front()
		if _route.is_empty():
			posture = Posture.STANDING
			play(IDLE)
			arrived.emit()


## Draws each body in its outfit's material, or, while fading, in a copy of
## it cut by noise: a fragment whose noise is under 1 - `opacity` is not
## drawn, the rest are drawn whole. A translucent body would write no depth,
## so its far limbs would show through its near ones and the renderer would
## sort it against the glass instead. The noise is white, so the colours of
## the fragments kept are the outfit's own.
func _apply_opacity() -> void:
	for body in [_near_body, _far_body]:
		if opacity >= 1.0:
			body.set_surface_override_material(0, null)
			continue
		if not _dissolving.has(body):
			_dissolving[body] = _dissolving_copy(body.mesh.surface_get_material(0) as StandardMaterial3D)
		_dissolving[body].alpha_scissor_threshold = 1.0 - opacity
		body.set_surface_override_material(0, _dissolving[body])


static func _dissolving_copy(material: StandardMaterial3D) -> StandardMaterial3D:
	var copy := material.duplicate() as StandardMaterial3D
	copy.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
	copy.albedo_texture = _dissolve_texture()
	copy.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	copy.uv1_triplanar = true
	copy.uv1_triplanar_sharpness = DISSOLVE_SHARPNESS
	return copy


static func _dissolve_texture() -> ImageTexture:
	if _dissolve_noise != null:
		return _dissolve_noise
	var random := RandomNumberGenerator.new()
	random.seed = DISSOLVE_SEED
	var image := Image.create_empty(DISSOLVE_TEXELS, DISSOLVE_TEXELS, false, Image.FORMAT_RGBA8)
	for y in DISSOLVE_TEXELS:
		for x in DISSOLVE_TEXELS:
			image.set_pixel(x, y, Color(1.0, 1.0, 1.0, random.randf() * DISSOLVE_ALPHA_MAX))
	_dissolve_noise = ImageTexture.create_from_image(image)
	return _dissolve_noise
