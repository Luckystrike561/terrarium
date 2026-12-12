class_name AgentLabel
extends Node2D

## The label of the agent hovered, as the current client writes it on a
## paper tag over the character: its teammate name or LEAD, its activity
## label, its folder and its task, a status dot beside them, and its context
## gauge under the tag. Drawn in frame px, the tag's bottom edge centred on
## `anchor`, so it keeps its size at every zoom, and slid along either axis
## only as far as keeps the tag and its gauge inside the frame.

enum Dot { NONE, PERMISSION, ACTIVE }

const WAITING_FOR_INPUT_TEXT := "Waiting for input"
const NEEDS_APPROVAL_TEXT := "Needs approval"
const IDLE_TEXT := "Idle"
const LEAD_TEXT := "LEAD"
## The current client's tag padding (left, top, right, bottom), dot, gap and widest tag, halved into frame px.
const PADDING := Vector4i(4, 1, 4, 2)
const DOT_PX := 3
const DOT_GAP_PX := 2
const MAX_WIDTH_PX := 144
const GAUGE_SIZE := Vector2i(20, 2)
const GAUGE_GAP_PX := 1
const LEAD_COLOR := Color8(0xff, 0xd7, 0x00)
const ROLE_COLOR := Color8(0x66, 0xaa, 0xff)
const DOT_COLORS: Dictionary[Dot, Color] = {
	Dot.PERMISSION: Color8(0xcc, 0xa7, 0x00),
	Dot.ACTIVE: Color8(0x37, 0x94, 0xff),
}
const GAUGE_BACKGROUND := Color8(0x22, 0x22, 0x22)
## Context used from which the gauge turns each colour, highest first.
const GAUGE_LEVELS: Array[float] = [0.95, 0.8, 0.6, 0.0]
const GAUGE_COLORS: Array[Color] = [
	Color8(0xff, 0x22, 0x22), Color8(0xff, 0x88, 0x00), Color8(0xff, 0xcc, 0x00), Color8(0x44, 0xcc, 0x44)]
## The active dot fades to PULSE_MIN_ALPHA and back every PULSE_PERIOD_SEC, as the current client's pixel-pulse does.
const PULSE_PERIOD_SEC := 1.5
const PULSE_MIN_ALPHA := 0.3

## The agent labelled, or null for none.
var agent: AgentRoster.Agent
## Frame px the tag's bottom edge is centred on.
var anchor := Vector2i.ZERO
var font: Font
## Seconds on the office clock, which the active dot pulses by.
var clock_sec := 0.0
## Where the last draw put the tag, its text, its dot and its gauge, in frame px, each empty when not drawn.
var card_rect := Rect2i()
var text_rect := Rect2i()
var dot_rect := Rect2i()
var gauge_rect := Rect2i()
var lines: Array[PaperTag.Line] = []


## The activity label the current client writes for `agent`.
static func activity_text(of: AgentRoster.Agent) -> String:
	if of.bubble == AgentRoster.Bubble.PERMISSION:
		return NEEDS_APPROVAL_TEXT
	if of.bubble == AgentRoster.Bubble.TURN_END and of.is_awaiting_input:
		return WAITING_FOR_INPUT_TEXT
	for i in range(of.tools.size() - 1, -1, -1):
		var tool := of.tools[i]
		if not tool.is_done:
			return NEEDS_APPROVAL_TEXT if tool.is_permission_wait else tool.label
	if of.is_active and not of.tools.is_empty():
		return of.tools[-1].label
	return IDLE_TEXT


static func activity_dot(of: AgentRoster.Agent) -> Dot:
	var has_running_tool := false
	for tool in of.tools:
		if tool.is_done:
			continue
		if tool.is_permission_wait:
			return Dot.PERMISSION
		has_running_tool = true
	if of.bubble == AgentRoster.Bubble.TURN_END:
		return Dot.PERMISSION
	return Dot.ACTIVE if of.is_active and has_running_tool else Dot.NONE


static func gauge_color(ratio: float) -> Color:
	for i in GAUGE_LEVELS.size():
		if ratio >= GAUGE_LEVELS[i]:
			return GAUGE_COLORS[i]
	return GAUGE_COLORS[-1]


func _draw() -> void:
	card_rect = Rect2i()
	text_rect = Rect2i()
	dot_rect = Rect2i()
	gauge_rect = Rect2i()
	lines = []
	if agent == null or font == null:
		return
	var dot := activity_dot(agent)
	var dot_width := DOT_PX + DOT_GAP_PX if dot != Dot.NONE else 0
	var max_text_width := MAX_WIDTH_PX - PaperTag.size_around(Vector2i.ZERO, PADDING).x - dot_width
	for line in _unfitted_lines():
		lines.append(PaperTag.fitted(font, line, max_text_width))
	var inner := Vector2i(dot_width + PaperTag.lines_width(font, lines), lines.size() * PaperTag.LINE_HEIGHT_PX)
	var size := PaperTag.size_around(inner, PADDING)
	card_rect = Rect2i(_tag_origin(size), size)
	PaperTag.draw_card(self, card_rect)
	var content := card_rect.position + PaperTag.content_offset(PADDING)
	if dot != Dot.NONE:
		dot_rect = Rect2i(content + Vector2i(0, (inner.y - DOT_PX) / 2), Vector2i.ONE * DOT_PX)
		var color := DOT_COLORS[dot]
		if dot == Dot.ACTIVE:
			color.a = _pulse_alpha()
		draw_rect(Rect2(dot_rect), color)
	text_rect = Rect2i(content + Vector2i(dot_width, 0), Vector2i(inner.x - dot_width, inner.y))
	PaperTag.draw_lines(self, font, text_rect.position, lines)
	if _has_gauge():
		_draw_gauge(float(agent.context_tokens) / agent.max_context_tokens)


func _has_gauge() -> bool:
	return agent.context_tokens > 0


## The top-left of a tag `size` px whose bottom edge is centred on `anchor`,
## slid along each axis just enough to keep it and its gauge in the frame.
## Its top-left wins on a frame too small to hold it.
func _tag_origin(size: Vector2i) -> Vector2i:
	var frame := Vector2i(get_viewport_rect().size)
	var extent := size
	if _has_gauge():
		extent.y += GAUGE_GAP_PX + GAUGE_SIZE.y
	var centred := anchor - Vector2i(size.x / 2, size.y)
	return Vector2i(_slid(centred.x, extent.x, frame.x), _slid(centred.y, extent.y, frame.y))


static func _slid(start: int, length: int, frame_length: int) -> int:
	return maxi(mini(start, frame_length - length), 0)


func _unfitted_lines() -> Array[PaperTag.Line]:
	var unfitted: Array[PaperTag.Line] = []
	if agent.is_team_lead:
		unfitted.append(PaperTag.Line.new(LEAD_TEXT, LEAD_COLOR, true))
	elif not agent.agent_name.is_empty():
		unfitted.append(PaperTag.Line.new(agent.agent_name, ROLE_COLOR))
	unfitted.append(PaperTag.Line.new(activity_text(agent), PaperTag.INK_COLOR))
	for detail in [agent.folder_name, agent.task]:
		if not detail.is_empty():
			unfitted.append(PaperTag.Line.new(detail, PaperTag.INK_COLOR))
	return unfitted


func _draw_gauge(ratio: float) -> void:
	var centre_x := card_rect.position.x + card_rect.size.x / 2
	gauge_rect = Rect2i(Vector2i(centre_x - GAUGE_SIZE.x / 2, card_rect.end.y + GAUGE_GAP_PX), GAUGE_SIZE)
	draw_rect(Rect2(gauge_rect), GAUGE_BACKGROUND)
	var fill := Vector2i(floori(minf(ratio, 1.0) * GAUGE_SIZE.x + 0.5), GAUGE_SIZE.y)
	draw_rect(Rect2(gauge_rect.position, fill), gauge_color(ratio))


func _pulse_alpha() -> float:
	var phase := fposmod(clock_sec, PULSE_PERIOD_SEC) / PULSE_PERIOD_SEC
	var depth := smoothstep(0.0, 1.0, 1.0 - absf(phase * 2.0 - 1.0))
	return lerpf(1.0, PULSE_MIN_ALPHA, depth)
