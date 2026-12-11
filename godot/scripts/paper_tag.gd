class_name PaperTag
extends RefCounted

## The current client's paper tag, the card its activity labels and quota
## readouts are written on, drawn in frame px: paper in an ink border with a
## hard shadow, and lines of the pixel font on it. The font draws one of its
## pixels per frame pixel only at FONT_SIZE_PX, so every line uses that size,
## at whole-pixel positions and unsmoothed, and stays crisp at any whole
## zoom of the frame.

## FS Pixel Sans has 2048 units per em on a 128-unit pixel grid: 16 px per em.
const FONT_SIZE_PX := 16
## Its capitals are 7 px tall and its descenders 3 px deep.
const LINE_HEIGHT_PX := 11
const BASELINE_PX := 8
const BORDER_PX := 1
const SHADOW_PX := 1
const PAPER_COLOR := Color8(0xf1, 0xe6, 0xc8)
const INK_COLOR := Color8(0x2b, 0x24, 0x33)
const SHADOW_COLOR := Color8(0x0a, 0x0a, 0x14)
const ELLIPSIS := "…"


## One line of text: its words, colour and whether it is set bold, which the
## font has no face for, so it is drawn twice a pixel apart.
class Line:
	var text: String
	var color: Color
	var is_bold: bool

	func _init(line_text: String, line_color: Color, bold := false) -> void:
		text = line_text
		color = line_color
		is_bold = bold


## The size of a card holding `inner` px of content inside `padding` (left, top, right, bottom).
static func size_around(inner: Vector2i, padding: Vector4i) -> Vector2i:
	return inner + Vector2i(padding.x + padding.z, padding.y + padding.w) + Vector2i.ONE * BORDER_PX * 2


## Where the content of a card with `padding` starts, from its top-left.
static func content_offset(padding: Vector4i) -> Vector2i:
	return Vector2i(padding.x, padding.y) + Vector2i.ONE * BORDER_PX


static func draw_card(canvas: CanvasItem, rect: Rect2i) -> void:
	canvas.draw_rect(Rect2(rect.position + Vector2i.ONE * SHADOW_PX, rect.size), SHADOW_COLOR)
	canvas.draw_rect(Rect2(rect), INK_COLOR)
	canvas.draw_rect(Rect2(rect.grow(-BORDER_PX)), PAPER_COLOR)


## Draws `lines` one under another from `top_left`.
static func draw_lines(canvas: CanvasItem, font: Font, top_left: Vector2i, lines: Array[Line]) -> void:
	for i in lines.size():
		var line := lines[i]
		var baseline := Vector2(top_left.x, top_left.y + i * LINE_HEIGHT_PX + BASELINE_PX)
		canvas.draw_string(font, baseline, line.text, HORIZONTAL_ALIGNMENT_LEFT, -1, FONT_SIZE_PX, line.color)
		if line.is_bold:
			canvas.draw_string(
				font, baseline + Vector2.RIGHT, line.text, HORIZONTAL_ALIGNMENT_LEFT, -1, FONT_SIZE_PX, line.color)


static func line_width(font: Font, line: Line) -> int:
	var width := ceili(font.get_string_size(line.text, HORIZONTAL_ALIGNMENT_LEFT, -1, FONT_SIZE_PX).x)
	return width + 1 if line.is_bold else width


## The widest of `lines`.
static func lines_width(font: Font, lines: Array[Line]) -> int:
	var width := 0
	for line in lines:
		width = maxi(width, line_width(font, line))
	return width


## `line` cut to `max_width` px with an ellipsis, as the current client's labels overflow.
static func fitted(font: Font, line: Line, max_width: int) -> Line:
	if line_width(font, line) <= max_width:
		return line
	var cut := Line.new(line.text, line.color, line.is_bold)
	while not cut.text.is_empty():
		cut.text = cut.text.left(-1)
		var candidate := Line.new(cut.text + ELLIPSIS, line.color, line.is_bold)
		if line_width(font, candidate) <= max_width:
			return candidate
	return Line.new(ELLIPSIS, line.color, line.is_bold)
