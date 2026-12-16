class_name FloorPlaque3D
extends Node3D

## A floor's name plate, set up on the top of its main room's back wall,
## centred along it: above every wall item, and where the floor stacked over
## it leaves the most room. A charcoal board faces into the room, against
## the mint wall, with a pictogram of the machine (a paper-white monitor on
## its stand, its screen lit in the floor's colour) and the floor's name in
## paper white, as the server reports it, cut short with an ellipsis where
## it would run past the board. The name is drawn unshaded in Godot's own
## font, so it keeps its colour in any light and needs nothing fetched: its
## em is EM_M, about 7 frame px at zoom 1.
##
## Its origin is the middle of the board's foot, on the wall's top.

const BOARD_SIZE_M := Vector3(2.6, 0.56, 0.05)
const BOARD_COLOR := Color8(0x33, 0x35, 0x37) # charcoal
const INK_COLOR := Color8(0xf1, 0xf4, 0xf4) # paper
const FONT_SIZE := 64
const EM_M := 0.36
const MARGIN_M := 0.12
## How far the pictogram and the name stand off the board's face.
const RELIEF_M := 0.01
const ELLIPSIS := "…"
## The monitor: its bezel, the screen lit in it, the neck under it and its foot, centred on the pictogram's column.
const BEZEL_SIZE_M := Vector3(0.34, 0.22, 0.02)
const SCREEN_SIZE_M := Vector3(0.28, 0.16, 0.01)
const NECK_SIZE_M := Vector3(0.05, 0.07, 0.02)
const FOOT_SIZE_M := Vector3(0.18, 0.025, 0.02)
const PICTOGRAM_WIDTH_M := 0.34
## The name as the board shows it, ellipsis included.
var shown_name := ""

var _colour_material := matte(Color.WHITE)
var _label := Label3D.new()


func _init() -> void:
	name = "Plaque"
	var board := _box(BOARD_SIZE_M, matte(BOARD_COLOR))
	board.position.y = BOARD_SIZE_M.y / 2
	add_child(board)
	var ink := matte(INK_COLOR)
	var face_z := BOARD_SIZE_M.z / 2 + RELIEF_M
	var column_x := -BOARD_SIZE_M.x / 2 + MARGIN_M + PICTOGRAM_WIDTH_M / 2
	var foot_y := (BOARD_SIZE_M.y - BEZEL_SIZE_M.y - NECK_SIZE_M.y - FOOT_SIZE_M.y) / 2
	var bezel_y := foot_y + FOOT_SIZE_M.y + NECK_SIZE_M.y + BEZEL_SIZE_M.y / 2
	var parts := [
		[FOOT_SIZE_M, ink, Vector3(column_x, foot_y + FOOT_SIZE_M.y / 2, face_z)],
		[NECK_SIZE_M, ink, Vector3(column_x, foot_y + FOOT_SIZE_M.y + NECK_SIZE_M.y / 2, face_z)],
		[BEZEL_SIZE_M, ink, Vector3(column_x, bezel_y, face_z)],
		[SCREEN_SIZE_M, _colour_material, Vector3(column_x, bezel_y, face_z + (BEZEL_SIZE_M.z + SCREEN_SIZE_M.z) / 2)],
	]
	for part: Array in parts:
		var box := _box(part[0], part[1])
		box.position = part[2]
		add_child(box)
	_label.name = "Name"
	_label.font_size = FONT_SIZE
	_label.pixel_size = EM_M / FONT_SIZE
	_label.modulate = INK_COLOR
	_label.outline_size = 0
	_label.shaded = false
	_label.double_sided = false
	# Written to depth where opaque and blended only at the glyphs' edges, so
	# whatever stands in front of the plate hides the name by depth alone.
	_label.alpha_cut = Label3D.ALPHA_CUT_OPAQUE_PREPASS
	_label.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_label.position = Vector3(0.0, BOARD_SIZE_M.y / 2, BOARD_SIZE_M.z / 2 + RELIEF_M)
	add_child(_label)


## Writes `floor_name` on the board and paints the pictogram `colour`.
func show_floor(floor_name: String, colour: Color) -> void:
	_colour_material.albedo_color = colour
	shown_name = _fitted(floor_name)
	_label.text = shown_name
	var text_start := -BOARD_SIZE_M.x / 2 + MARGIN_M + PICTOGRAM_WIDTH_M + MARGIN_M
	_label.position.x = text_start + _width_m(shown_name) / 2


## A flat Lambert material, as GltfModel gives every model's: no highlight, no metal.
static func matte(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT
	material.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	material.metallic = 0.0
	material.roughness = 1.0
	return material


## `floor_name`, or as much of it as fits the board after the pictogram, an ellipsis after it.
func _fitted(floor_name: String) -> String:
	var room := BOARD_SIZE_M.x - 3 * MARGIN_M - PICTOGRAM_WIDTH_M
	if _width_m(floor_name) <= room:
		return floor_name
	var kept := floor_name
	while not kept.is_empty() and _width_m(kept + ELLIPSIS) > room:
		kept = kept.left(-1)
	return kept.strip_edges() + ELLIPSIS


func _width_m(text: String) -> float:
	var font := _label.font if _label.font != null else ThemeDB.fallback_font
	return font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, FONT_SIZE).x * _label.pixel_size


static func _box(size: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = material
	var instance := MeshInstance3D.new()
	instance.mesh = mesh
	return instance
