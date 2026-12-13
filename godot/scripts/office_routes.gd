class_name OfficeRoutes
extends RefCounted

## The routes characters of the 3D office walk: through floor tiles no
## furniture stands on, each step to one of the eight neighbouring tiles, a
## diagonal step only past two open sides, the shortest way. A route may
## start and end on a furnished tile, a seat, but never crosses one.

const STEPS: Array[Vector2i] = [
	Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1),
	Vector2i(1, 1), Vector2i(1, -1), Vector2i(-1, 1), Vector2i(-1, -1)]

## Every floor tile no furniture stands on.
var _open: Dictionary[Vector2i, bool] = {}


func _init(layout: OfficeLayout, manifest: OfficeManifest) -> void:
	var grid := TileGrid.new(layout, manifest)
	var furnished := {}
	for item in layout.furniture:
		var frame: OfficeManifest.FurnitureFrame = manifest.furniture.get(item.type)
		if frame != null:
			for tile in OfficeSeats.footprint_tiles(item, frame):
				furnished[tile] = true
	for row in grid.rows:
		for col in grid.cols:
			var tile := Vector2i(col, row)
			if not grid.is_wall(col, row) and not grid.is_void(col, row) and not furnished.has(tile):
				_open[tile] = true


func is_open(tile: Vector2i) -> bool:
	return _open.has(tile)


## The tiles from next to `from` to `to`, `to` included, or empty when `to` cannot be reached or is `from`.
func route(from: Vector2i, to: Vector2i) -> Array[Vector2i]:
	var distances: Dictionary[Vector2i, float] = {from: 0.0}
	var previous: Dictionary[Vector2i, Vector2i] = {}
	var frontier: Array[Vector2i] = [from]
	while not frontier.is_empty():
		var nearest := 0
		for i in frontier.size():
			if distances[frontier[i]] < distances[frontier[nearest]]:
				nearest = i
		var tile: Vector2i = frontier.pop_at(nearest)
		if tile == to:
			break
		for step in STEPS:
			var next := tile + step
			if not _can_step(tile, step, to):
				continue
			var distance := distances[tile] + Vector2(step).length()
			if distance < distances.get(next, INF):
				distances[next] = distance
				previous[next] = tile
				frontier.append(next)
	var found: Array[Vector2i] = []
	if to == from or not previous.has(to):
		return found
	var tile := to
	while tile != from:
		found.push_front(tile)
		tile = previous[tile]
	return found


## Whether a step from `tile` along `step` lands on an open tile, or on the
## goal, without cutting the corner of a closed one.
func _can_step(tile: Vector2i, step: Vector2i, goal: Vector2i) -> bool:
	var next := tile + step
	if not (_open.has(next) or next == goal):
		return false
	if step.x == 0 or step.y == 0:
		return true
	return _open.has(tile + Vector2i(step.x, 0)) and _open.has(tile + Vector2i(0, step.y))
