class_name OcclusionVolume
extends RefCounted

## The boxes a sprite stands in, in world px: x along +col, y along +row, z
## up. Every pixel of the sprite takes the depth of the front-most surface of
## these boxes along its view ray, so the depth buffer decides per pixel who
## covers whom and no draw order exists. A pixel whose ray misses every box,
## art overhanging its volume, takes the fallback box's front faces extended
## up and sideways.

## The depth shaders read at most this many boxes per sprite.
const MAX_BOXES := 2
## A wall item hangs this far proud of its wall's face.
const WALL_ITEM_DEPTH_PX := 1.0
## A backrest is this deep, and a sitter's back rests against it.
const BACKREST_DEPTH_PX := 4.0
## Two surfaces at exactly the same depth (a monitor on a desk's front edge,
## the backrest planes of two chairs side by side) are told apart by height,
## the taller volume in front, then by footprint centre, the one nearer the
## camera in front. Both terms together stay under half a px of depth, the
## smallest step between two distinct surfaces, for offices up to 64 tiles a
## side, so they never reorder anything else.
const TIE_PER_HEIGHT_PX := 1.0 / 128.0
const TIE_PER_CENTRE_PX := 1.0 / 32768.0

var boxes: Array[AABB]
## The box whose front faces a pixel missing every box takes.
var fallback: int


func _init(volume_boxes: Array[AABB], fallback_box := 0) -> void:
	assert(volume_boxes.size() <= MAX_BOXES)
	boxes = volume_boxes
	fallback = fallback_box


## Depth added to every surface of this volume so that equal depths never tie.
func tie_break() -> float:
	var top := 0.0
	for box in boxes:
		top = maxf(top, box.end.z)
	var footprint := boxes[0]
	var centre := footprint.position.x + footprint.end.x + footprint.position.y + footprint.end.y
	return top * TIE_PER_HEIGHT_PX + centre * TIE_PER_CENTRE_PX


## Floor and surface items stand in their footprint up to their height. A
## wall item is a slab on its wall's visible face. A chair with a backrest is
## its seat up to the split height and a backrest along the edge it faces
## away from, the backrest taking any pixel the two boxes miss: armrests and
## the like stand behind a sitter on a chair facing the camera and in front
## of one facing away.
static func furniture(frame: OfficeManifest.FurnitureFrame, col: int, row: int, tile_size: int) -> OcclusionVolume:
	var low := Vector3(col * tile_size, row * tile_size, 0)
	var high := Vector3((col + frame.footprint.x) * tile_size, (row + frame.footprint.y) * tile_size, frame.height_z)
	if frame.placement == "wall":
		return OcclusionVolume.new([_wall_item_slab(low, high, frame.orientation)])
	if frame.occlusion_split_z < 0:
		return OcclusionVolume.new([_box(low, high)])
	var split := float(frame.occlusion_split_z)
	var seat := _box(low, Vector3(high.x, high.y, split))
	return OcclusionVolume.new([seat, _backrest(low, high, split, frame.orientation)], 1)


## A character standing with its feet at world px `feet`.
static func standing(feet: Vector2, half_width: float, height: float) -> OcclusionVolume:
	var low := Vector3(feet.x - half_width, feet.y - half_width, 0)
	return OcclusionVolume.new([_box(low, Vector3(feet.x + half_width, feet.y + half_width, height))])


## A character seated on tile `seat` facing `facing` (down, up, left or
## right): the seat tile, moved forward by a backrest's depth, so the
## sitter's back rests against its backrest and its legs reach past the
## seat's front edge. It fills the tile across, so no part of the seat comes
## in front of it from the side.
static func seated(seat: Vector2i, facing: String, height: float, tile_size: int) -> OcclusionVolume:
	var forward: Vector2
	match facing:
		"down":
			forward = Vector2(0, BACKREST_DEPTH_PX)
		"up":
			forward = Vector2(0, -BACKREST_DEPTH_PX)
		"right":
			forward = Vector2(BACKREST_DEPTH_PX, 0)
		_:
			forward = Vector2(-BACKREST_DEPTH_PX, 0)
	var low := Vector3(seat.x * tile_size + forward.x, seat.y * tile_size + forward.y, 0)
	return OcclusionVolume.new([AABB(low, Vector3(tile_size, tile_size, height))])


## The volume of boxes given in tile-local px, placed on tile (col, row).
static func on_tile(local_boxes: Array[AABB], col: int, row: int, tile_size: int) -> OcclusionVolume:
	var placed: Array[AABB] = []
	var origin := Vector3(col * tile_size, row * tile_size, 0)
	for box in local_boxes:
		placed.append(AABB(box.position + origin, box.size))
	return OcclusionVolume.new(placed)


static func _box(low: Vector3, high: Vector3) -> AABB:
	return AABB(low, high - low)


static func _wall_item_slab(low: Vector3, high: Vector3, orientation: String) -> AABB:
	if orientation == "right":
		return _box(Vector3(high.x, low.y, 0), Vector3(high.x + WALL_ITEM_DEPTH_PX, high.y, high.z))
	return _box(Vector3(low.x, high.y, 0), Vector3(high.x, high.y + WALL_ITEM_DEPTH_PX, high.z))


## The backrest stands along the edge behind the sitter: a chair facing
## front (+row) has it at its -row edge, one facing back at its +row edge,
## left (-col) at its +col edge, right at its -col edge.
static func _backrest(low: Vector3, high: Vector3, split: float, orientation: String) -> AABB:
	match orientation:
		"back":
			return _box(Vector3(low.x, high.y - BACKREST_DEPTH_PX, split), high)
		"left":
			return _box(Vector3(high.x - BACKREST_DEPTH_PX, low.y, split), high)
		"right":
			return _box(Vector3(low.x, low.y, split), Vector3(low.x + BACKREST_DEPTH_PX, high.y, high.z))
		_:
			return _box(Vector3(low.x, low.y, split), Vector3(high.x, low.y + BACKREST_DEPTH_PX, high.z))
