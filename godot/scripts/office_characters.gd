class_name OfficeCharacters
extends RefCounted

## Character frames placed in the office, standing with their feet on a
## world point or seated on a chair, each with its occlusion volume. Nothing
## places characters yet but godot:check, through office.gd's hook.
##
## A placement is a dictionary: "sheet" (a manifest sheet id), "frame" (a
## manifest frame name), and either "feet" ({x, y} in world px) with
## "facing", or "seat" ({col, row}, a tile of a sittable item), facing the
## way the chair faces.

## Chair orientation → the facing of its sitter, as the current client seats them.
const CHAIR_FACINGS: Dictionary[String, String] = {"front": "down", "back": "up", "left": "left", "right": "right"}
## A seat without an orientation faces the first adjacent desk tile, in this order.
const DESK_DIRECTIONS: Dictionary[String, Vector2i] = {
	"up": Vector2i(0, -1), "down": Vector2i(0, 1), "left": Vector2i(-1, 0), "right": Vector2i(1, 0)}
const DEFAULT_FACING := "down"


class Placement:
	var image: Image
	var top_left: Vector2
	## World px (x, y, z) of the point the character stands or sits on.
	var anchor: Vector3
	var volume: OcclusionVolume


var _manifest: OfficeManifest
var _layout: OfficeLayout


func _init(manifest: OfficeManifest, layout: OfficeLayout) -> void:
	_manifest = manifest
	_layout = layout


## The sheet files the placements draw from, for OfficeAssets to fetch.
func sheet_files(specs: Array) -> PackedStringArray:
	var files := {}
	for spec: Dictionary in specs:
		if _manifest.characters.sheet_files.has(spec.get("sheet")):
			files[_manifest.characters.sheet_files[spec.sheet]] = true
	return PackedStringArray(files.keys())


## Null, with the reason logged, for a placement this office cannot show.
func place(spec: Dictionary, sheets: Dictionary[String, Image]) -> Placement:
	var characters := _manifest.characters
	var sheet: Image = sheets.get(characters.sheet_files.get(spec.get("sheet"), ""))
	if sheet == null or not characters.frame_columns.has(spec.get("frame")):
		push_error("[Godot] no character sheet %s with a frame %s" % [spec.get("sheet"), spec.get("frame")])
		return null
	if spec.get("seat") is Dictionary:
		return _seated(spec, sheet)
	if spec.get("feet") is Dictionary:
		return _standing(spec, sheet)
	push_error("[Godot] character placement %s has neither feet nor seat" % [spec])
	return null


func _standing(spec: Dictionary, sheet: Image) -> Placement:
	var characters := _manifest.characters
	var feet := Vector2(float(spec.feet.x), float(spec.feet.y))
	var placement := Placement.new()
	placement.image = _frame(sheet, spec.frame, str(spec.get("facing", DEFAULT_FACING)))
	placement.anchor = Vector3(feet.x, feet.y, 0)
	placement.top_left = IsoProjection.iso_of(feet.x, feet.y, 0) - Vector2(characters.anchor)
	placement.volume = OcclusionVolume.standing(feet, _half_width(), characters.anchor.y)
	return placement


## Seated with the frame's seated anchor on the seat point: the centre of the
## seat tile at the chair's seat height.
func _seated(spec: Dictionary, sheet: Image) -> Placement:
	var characters := _manifest.characters
	var tile := Vector2i(int(spec.seat.col), int(spec.seat.row))
	var chair := _chair_at(tile)
	if chair == null:
		push_error("[Godot] no sittable item covers tile %s" % [tile])
		return null
	var facing := _seat_facing(chair, tile)
	var tile_size := _manifest.projection.tile_size
	var seat := Vector3((tile.x + 0.5) * tile_size, (tile.y + 0.5) * tile_size, chair.seat_z)
	var placement := Placement.new()
	placement.image = _frame(sheet, spec.frame, facing)
	placement.anchor = seat
	placement.top_left = IsoProjection.iso_of(seat.x, seat.y, seat.z) - Vector2(characters.seated_anchor)
	var height := chair.seat_z + characters.seated_anchor.y
	placement.volume = OcclusionVolume.seated(tile, facing, height, tile_size)
	return placement


func _chair_at(tile: Vector2i) -> OfficeManifest.FurnitureFrame:
	return _item_at(tile, func(frame: OfficeManifest.FurnitureFrame) -> bool: return frame.seat_z >= 0)


func _seat_facing(chair: OfficeManifest.FurnitureFrame, tile: Vector2i) -> String:
	if CHAIR_FACINGS.has(chair.orientation):
		return CHAIR_FACINGS[chair.orientation]
	var is_desk := func(frame: OfficeManifest.FurnitureFrame) -> bool: return frame.category == "desks"
	for facing in DESK_DIRECTIONS:
		if _item_at(tile + DESK_DIRECTIONS[facing], is_desk) != null:
			return facing
	return DEFAULT_FACING


## The first layout item covering `tile` whose frame `accepts`, or null.
func _item_at(tile: Vector2i, accepts: Callable) -> OfficeManifest.FurnitureFrame:
	for item in _layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = _manifest.furniture.get(item.type)
		if frame == null or not accepts.call(frame):
			continue
		if Rect2i(item.col, item.row, frame.footprint.x, frame.footprint.y).has_point(tile):
			return frame
	return null


## Half the side of a standing character's square footprint: its box is
## then as wide on screen as its frame.
func _half_width() -> float:
	return _manifest.characters.frame_size.x / 4.0


func _frame(sheet: Image, frame_name: String, facing: String) -> Image:
	var characters := _manifest.characters
	var row_and_mirror: Array = characters.facings.get(facing, characters.facings[DEFAULT_FACING])
	var size := characters.frame_size
	var origin := Vector2i(characters.frame_columns[frame_name], int(row_and_mirror[0])) * size
	var frame := sheet.get_region(Rect2i(origin, size))
	if row_and_mirror[1]:
		frame.flip_x()
	return frame
