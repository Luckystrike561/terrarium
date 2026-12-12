class_name IsoSort
extends RefCounted

## Back-to-front order of footprint boxes, the current client's rule: of two
## boxes whose screen columns overlap, the one entirely at lower col or lower
## row is behind. Overlapping footprints fall back to their layer, then depth.

enum Layer { FLOOR, ACTOR, ATTACHED }

const EPSILON := 1e-6


## A footprint on the tile grid, the max bounds exclusive. Bounds are floats,
## not a Vector2, so a character's box keeps the double precision the current
## client sorts it with.
class SortBox:
	var min_col: float
	var min_row: float
	var max_col: float
	var max_row: float
	var layer: Layer

	func _init(box_min_col: float, box_min_row: float, box_max_col: float, box_max_row: float, box_layer: Layer) -> void:
		min_col = box_min_col
		min_row = box_min_row
		max_col = box_max_col
		max_row = box_max_row
		layer = box_layer

	func depth() -> float:
		return min_col + max_col + min_row + max_row


## The pairwise order of a set of boxes that never move, computed once, so
## boxes that do move are sorted against them without comparing them again.
class Relations:
	var boxes: Array[SortBox]
	## Per box, the boxes that draw after it, in ascending index order.
	var after: Array[PackedInt32Array] = []
	## Per box, how many boxes draw before it.
	var pending := PackedInt32Array()

	func _init(fixed_boxes: Array[SortBox]) -> void:
		boxes = fixed_boxes
		var count := boxes.size()
		after.resize(count)
		pending.resize(count)
		for i in count:
			for j in range(i + 1, count):
				var comparison := IsoSort._ordered(boxes[i], boxes[j])
				if comparison < 0:
					after[i].append(j)
					pending[j] += 1
				elif comparison > 0:
					after[j].append(i)
					pending[i] += 1


## Indices of fixed.boxes followed by moving, back to front: the order the
## current client gives all of them at once.
static func draw_order(fixed: Relations, moving: Array[SortBox]) -> PackedInt32Array:
	var fixed_count := fixed.boxes.size()
	var boxes: Array[SortBox] = []
	boxes.append_array(fixed.boxes)
	boxes.append_array(moving)
	var count := boxes.size()
	var pending := fixed.pending.duplicate()
	pending.resize(count)
	# Pairs with a moving box, visited in the order Relations visits pairs, so
	# every list of boxes after a box stays ascending as the fixed lists are,
	# which the tie-break below depends on.
	var moving_after: Array[PackedInt32Array] = []
	moving_after.resize(count)
	for i in range(fixed_count, count):
		for j in i:
			var comparison := _ordered(boxes[j], boxes[i])
			if comparison < 0:
				moving_after[j].append(i)
				pending[i] += 1
			elif comparison > 0:
				moving_after[i].append(j)
				pending[j] += 1
	var depths := PackedFloat64Array()
	depths.resize(count)
	for i in count:
		depths[i] = boxes[i].depth()

	# Kahn's algorithm, always releasing the shallowest ready box so unordered
	# pairs still come out in a stable back-to-front order.
	var ready := PackedInt32Array()
	for i in count:
		if pending[i] == 0:
			ready.append(i)
	var order := PackedInt32Array()
	var done := PackedByteArray()
	done.resize(count)
	while order.size() < count:
		if ready.is_empty():
			ready.append(_shallowest_remaining(depths, done))
		var best := 0
		for k in range(1, ready.size()):
			if depths[ready[k]] < depths[ready[best]]:
				best = k
		var i := ready[best]
		ready.remove_at(best)
		if done[i]:
			continue
		done[i] = 1
		order.append(i)
		if i < fixed_count:
			_release(fixed.after[i], pending, done, ready)
		_release(moving_after[i], pending, done, ready)
	return order


## One box is drawn: each box in `after` has one predecessor fewer, and
## those with none left are ready.
static func _release(after: PackedInt32Array, pending: PackedInt32Array, done: PackedByteArray, ready: PackedInt32Array) -> void:
	for j in after:
		pending[j] -= 1
		if pending[j] == 0 and not done[j]:
			ready.append(j)


## A cycle of inconsistently ordered overlaps breaks at its shallowest box.
static func _shallowest_remaining(depths: PackedFloat64Array, done: PackedByteArray) -> int:
	var pick := -1
	for i in depths.size():
		if not done[i] and (pick == -1 or depths[i] < depths[pick]):
			pick = i
	return pick


## -1 when a draws before b, 1 when after, 0 when unordered.
static func _ordered(a: SortBox, b: SortBox) -> int:
	if not _screen_columns_overlap(a, b):
		return 0
	return _compare(a, b)


static func _screen_columns_overlap(a: SortBox, b: SortBox) -> bool:
	return a.min_col - a.max_row < b.max_col - b.min_row and b.min_col - b.max_row < a.max_col - a.min_row


static func _compare(a: SortBox, b: SortBox) -> int:
	if a.max_col <= b.min_col + EPSILON or a.max_row <= b.min_row + EPSILON:
		return -1
	if b.max_col <= a.min_col + EPSILON or b.max_row <= a.min_row + EPSILON:
		return 1
	if a.layer != b.layer:
		return -1 if a.layer < b.layer else 1
	var depth_a := a.depth()
	var depth_b := b.depth()
	if depth_a == depth_b:
		return 0
	return -1 if depth_a < depth_b else 1
