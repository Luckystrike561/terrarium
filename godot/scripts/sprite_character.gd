class_name SpriteCharacter
extends OfficeCharacter

## A character of the 2D office, drawn from its sheet as the office manifest
## cuts, faces and plays it: with the manifest's anchor on the floor point
## under its feet, or its seated anchor on the seat point, in one of the
## facings the manifest declares.

## Half the side of the current client's sort box around a character's point, in tiles.
const ACTOR_SORT_HALF := 0.01

## Stands among the office map's walls and furniture, in their draw order.
var sprite := Sprite2D.new()

## The manifest's facings, by the grid step each looks along.
var _drawn_steps: Dictionary[String, Vector2i] = {}


func _init(characters: OfficeManifest.Characters, tile_size: int, sheet: Texture2D) -> void:
	super(characters, tile_size)
	for facing in OfficeManifest.FACING_STEPS:
		if characters.facings.has(facing):
			_drawn_steps[facing] = OfficeManifest.FACING_STEPS[facing]
	sprite.texture = sheet
	sprite.centered = false
	sprite.region_enabled = true


## The current client's sort box for a character: a tiny square around its point.
func sort_box() -> IsoSort.SortBox:
	var col := point.x / _tile_size
	var row := point.y / _tile_size
	return IsoSort.SortBox.new(
		col - ACTOR_SORT_HALF, row - ACTOR_SORT_HALF, col + ACTOR_SORT_HALF, row + ACTOR_SORT_HALF, IsoSort.Layer.ACTOR)


func drawn_state() -> Dictionary:
	var region := sprite.region_rect
	return {
		"region": [region.position.x, region.position.y, region.size.x, region.size.y],
		"flipped": sprite.flip_h,
		"position": [sprite.position.x, sprite.position.y],
	}


func _facing_steps() -> Dictionary[String, Vector2i]:
	return _drawn_steps


## The current frame with its anchor on the iso point of `point`, on whole
## pixels rounded as the current client rounds them.
func _show() -> void:
	var frames := _characters.facings[facing]
	var size := _characters.frame_size
	sprite.region_rect = Rect2(animator.column() * size.x, frames.row * size.y, size.x, size.y)
	sprite.flip_h = frames.mirrored
	var anchor := _characters.seated_anchor if animator.is_seated() else _characters.anchor
	if frames.mirrored:
		anchor.x = size.x - anchor.x
	var top_left := IsoProjection.iso_of(point.x, point.y, point.z) - Vector2(anchor)
	sprite.position = Vector2(floorf(top_left.x + 0.5), floorf(top_left.y + 0.5))
