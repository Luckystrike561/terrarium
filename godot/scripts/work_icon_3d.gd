class_name WorkIcon3D
extends Node2D

## What one agent is doing, over its character in the 3D office: a pastel
## chip in a charcoal ring with a glyph on it, in one of six states. It is
## drawn in frame px at one size whatever the zoom, so its stroke never
## changes weight. The six chips share the stroke, the corner radius, the ink
## and the ring, and each fill is a colour of direction B's palette lifted to
## one lightness, so they read as one set: the ring parts a chip from the
## mint wall and its fill from the walnut floor.

enum State { THINKING, TYPING, READING, WAITING_FOR_INPUT, BLOCKED, DONE }

## The chip's side, in frame px, its ring included.
const SIZE_PX := 13
const STROKE_PX := 1.5
const CORNER_RADIUS_PX := 4.0
## Half again the stroke's width across, so a dot holds its own beside a stroke.
const DOT_RADIUS_PX := STROKE_PX * 0.75
const CORNER_SEGMENTS := 6
const ARC_SEGMENTS := 12
## Direction B's charcoal: the ring and every glyph.
const INK := Color8(0x33, 0x35, 0x37)
## Each the palette colour named beside it lifted to OKLab lightness 0.82,
## its hue and chroma kept, but the warm bulb, which is lighter already.
const FILLS: Dictionary[State, Color] = {
	State.THINKING: Color8(0xbc, 0xc1, 0xe9), # the baseboard's lavender
	State.TYPING: Color8(0x66, 0xdc, 0xc9), # the reception accent
	State.READING: Color8(0xa1, 0xc6, 0xfe), # the binders' blue
	State.WAITING_FOR_INPUT: Color8(0xff, 0xe2, 0xa8), # the warm bulb
	State.BLOCKED: Color8(0xfe, 0xab, 0xa3), # the accent chair's red
	State.DONE: Color8(0x9b, 0xd4, 0xab), # the plants' sunlit leaf
}

## The glyphs, in frame px from the chip's centre, inside the 10 px its ring leaves.
const THOUGHT_DOTS: Array[Vector2] = [Vector2(-3, 0), Vector2(0, 0), Vector2(3, 0)]
const PROMPT_CHEVRON: Array[Vector2] = [Vector2(-3.25, -2.5), Vector2(-0.75, 0), Vector2(-3.25, 2.5)]
const PROMPT_CURSOR: Array[Vector2] = [Vector2(0.75, 2.5), Vector2(3.25, 2.5)]
const BOOK_PAGES: Array[Vector2] = [
	Vector2(0, -1.5), Vector2(-3.75, -2.5), Vector2(-3.75, 2.5), Vector2(0, 3.5),
	Vector2(3.75, 2.5), Vector2(3.75, -2.5), Vector2(0, -1.5),
]
const BOOK_SPINE: Array[Vector2] = [Vector2(0, -1.5), Vector2(0, 3.5)]
const QUESTION_HOOK_CENTRE := Vector2(0, -1.5)
const QUESTION_HOOK_RADIUS := 2.0
## The hook runs clockwise from its left over the top to its lower right.
const QUESTION_HOOK_START := PI
const QUESTION_HOOK_END := PI * 2.25
const QUESTION_STEM_END := Vector2(0, 0.9)
const EXCLAMATION_STEM: Array[Vector2] = [Vector2(0, -3.5), Vector2(0, 1)]
const MARK_DOT := Vector2(0, 3.5)
const CHECK: Array[Vector2] = [Vector2(-3, 0.25), Vector2(-1, 2.25), Vector2(3, -2.25)]

## The ring's centre line, closed: its outer edge is the chip's.
static var _ring := _rounded_square(SIZE_PX / 2.0 - STROKE_PX / 2, CORNER_RADIUS_PX - STROKE_PX / 2)
## The same without the closing point, which the polygon fill refuses.
static var _fill := _ring.slice(0, -1)
static var _question := _question_mark()

var state := State.THINKING:
	set(value):
		if value != state:
			state = value
			queue_redraw()
## Window px per frame px: the window's stretch. The chip is drawn in window
## px, so its antialiased edges are a window pixel wide rather than a frame
## pixel, which would blur it.
var density := 1.0:
	set(value):
		if value != density:
			density = value
			queue_redraw()

## From the chip's frame px, centred on its middle, to the window px it is drawn in.
var _to_window := Transform2D.IDENTITY


## The state `agent` is in: blocked on or waiting for the human first, then
## done, then by the tool it runs: none, one its module reads with, or any other.
static func state_of(agent: AgentRoster.Agent, reading_tools: Dictionary[String, bool]) -> State:
	match agent.wait:
		AgentRoster.Wait.PERMISSION_REQUEST:
			return State.BLOCKED
		AgentRoster.Wait.WAITING_FOR_INPUT:
			return State.WAITING_FOR_INPUT
	if not agent.is_active:
		return State.DONE
	for tool in agent.tools:
		if not tool.is_done:
			return State.READING if reading_tools.has(agent.tool_name) else State.TYPING
	return State.THINKING


func _draw() -> void:
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE / density)
	_to_window = Transform2D(0.0, Vector2.ONE * density, 0.0, Vector2.ONE * SIZE_PX / 2.0 * density)
	# The fill is drawn aliased: the ring's antialiased stroke covers its edge.
	draw_colored_polygon(_to_window * _fill, FILLS[state])
	draw_polyline(_to_window * _ring, INK, STROKE_PX * density, true)
	match state:
		State.THINKING:
			for dot in THOUGHT_DOTS:
				_dot(dot)
		State.TYPING:
			_stroke(PROMPT_CHEVRON)
			_stroke(PROMPT_CURSOR)
		State.READING:
			_stroke(BOOK_PAGES)
			_stroke(BOOK_SPINE)
		State.WAITING_FOR_INPUT:
			_stroke(_question)
			_dot(MARK_DOT)
		State.BLOCKED:
			_stroke(EXCLAMATION_STEM)
			_dot(MARK_DOT)
		State.DONE:
			_stroke(CHECK)


## A polyline in the ink, a round cap on every point, so its ends and joins are round.
func _stroke(points: Array[Vector2]) -> void:
	var drawn := _to_window * PackedVector2Array(points)
	draw_polyline(drawn, INK, STROKE_PX * density, true)
	for point in drawn:
		draw_circle(point, STROKE_PX / 2 * density, INK, true, -1.0, true)


func _dot(point: Vector2) -> void:
	draw_circle(_to_window * point, DOT_RADIUS_PX * density, INK, true, -1.0, true)


## The question mark's hook and stem, as one stroke, its dot apart.
static func _question_mark() -> Array[Vector2]:
	var points: Array[Vector2] = []
	for segment in ARC_SEGMENTS + 1:
		var angle := lerpf(QUESTION_HOOK_START, QUESTION_HOOK_END, float(segment) / ARC_SEGMENTS)
		points.append(QUESTION_HOOK_CENTRE + Vector2.from_angle(angle) * QUESTION_HOOK_RADIUS)
	points.append(QUESTION_STEM_END)
	return points


## A square of half side `half` with corners of `radius`, centred on the
## origin, closed where it starts: in the middle of its top edge, so the
## stroke's flat ends meet on a straight line.
static func _rounded_square(half: float, radius: float) -> PackedVector2Array:
	var inner := half - radius
	var corners: Array[Vector2] = [Vector2(inner, -inner), Vector2(inner, inner), Vector2(-inner, inner), Vector2(-inner, -inner)]
	var points := PackedVector2Array([Vector2(0, -half)])
	for quarter in corners.size():
		var start := -PI / 2 + quarter * PI / 2
		for segment in CORNER_SEGMENTS + 1:
			points.append(corners[quarter] + Vector2.from_angle(start + segment * PI / 2 / CORNER_SEGMENTS) * radius)
	points.append(Vector2(0, -half))
	return points
