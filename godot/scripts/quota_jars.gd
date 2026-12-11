class_name QuotaJars
extends Node2D

## The coffee beans: one jar per quota meter on the break-room coffee
## machine, one bean per tenth of the quota left, as the current client
## draws them. A used-up jar is empty and flagged "!", an unavailable one
## dashed and flagged "?", a stale one greyed, and hovering a jar reads its
## numbers out on a paper tag centred over it. Drawn in frame px, the row of jars
## standing on `anchor`, or pinned to the frame's top-left corner when the
## office has no coffee machine, with the readout opening downward there.

const BEANS_PER_JAR := 10
## At or under this many beans they turn the low colour.
const LOW_BEANS := 2
const BEAN_EPSILON := 1e-9
## The current client's jar, halved into frame px: a lid over a glass box
## with a border and padding, holding two columns of beans.
const LID_SIZE := Vector2i(11, 2)
const GLASS_SIZE := Vector2i(15, 23)
const GLASS_BORDER_PX := 1
const GLASS_PADDING_PX := 1
const BEAN_SIZE := Vector2i(5, 3)
const BEAN_GAP_PX := 1
const BEAN_COLUMNS := 2
## The bean's seam column.
const SEAM_X := 2
const DASH_PX := 2
const JAR_GAP_PX := 2
const FLAG_TOP_PX := 4
const FALLBACK_OFFSET_PX := 6
const READOUT_PADDING := Vector4i(4, 2, 4, 2)
const READOUT_GAP_PX := 2
const BEAN_COLOR := Color8(0x6b, 0x3e, 0x1f)
const BEAN_SEAM_COLOR := Color8(0x3a, 0x20, 0x10)
const BEAN_LOW_COLOR := Color8(0xc8, 0x32, 0x1e)
const GLASS_COLOR := Color(200 / 255.0, 230 / 255.0, 240 / 255.0, 0.35)
const EMPTY_COLOR := Color8(0xff, 0x22, 0x22)
const UNAVAILABLE_FLAG_COLOR := Color(1, 1, 1, 0.9)
const STALE_ALPHA := 0.5
const MS_PER_MINUTE := 60000.0
const MINUTES_PER_HOUR := 60
const HOURS_PER_DAY := 24

var meters: Array[QuotaMeters.Meter] = []
## Frame px the row of jars stands on, its bottom edge centred there, or null for the fallback corner.
var anchor: Variant = null
var font: Font
## The meter hovered, or -1.
var hovered := -1
## Epoch ms the readout counts from.
var now_ms := 0.0
## Where the last layout put each jar and the readout, in frame px.
var jar_rects: Array[Rect2i] = []
var readout_rect := Rect2i()
var readout_lines: Array[PaperTag.Line] = []

## Drawn after every other overlay, as the current client stacks its readout on top.
var _readout: Node2D


## Beans left in a jar: every started tenth of the quota still unused is a
## bean, so 70% used is 3 beans and 100% or more is none.
static func beans_left(meter: QuotaMeters.Meter) -> int:
	if not meter.is_available:
		return 0
	return clampi(ceili(BEANS_PER_JAR * (1 - meter.used_fraction) - BEAN_EPSILON), 0, BEANS_PER_JAR)


static func is_empty_jar(meter: QuotaMeters.Meter) -> bool:
	return meter.is_available and meter.used_fraction >= 1


static func usage_text(meter: QuotaMeters.Meter) -> String:
	if not meter.is_available:
		return "Unavailable"
	var rounded := floori(meter.used_fraction * 100 + 0.5)
	var percent := "%d%% used" % (mini(rounded, 99) if meter.used_fraction < 1 else rounded)
	if not meter.has_amounts:
		return percent
	return "%s of %s (%s)" % [_amount(meter, meter.used_amount), _amount(meter, meter.limit_amount), percent]


static func reset_text(meter: QuotaMeters.Meter, now: float) -> String:
	if not meter.has_reset:
		return "Reset time unknown"
	if meter.resets_at_ms <= now:
		return "Reset since this reading"
	return "Resets in %s" % _duration(meter.resets_at_ms - now)


static func freshness_text(meter: QuotaMeters.Meter, now: float) -> String:
	var age := _duration(now - meter.observed_at_ms)
	return "Stale: last reading %s ago" % age if meter.is_stale else "Updated %s ago" % age


## `2d 3h`, `3h 12m`, `12m`, as the current client writes a duration.
static func _duration(ms: float) -> String:
	var total_minutes := maxi(0, floori(ms / MS_PER_MINUTE + 0.5))
	var days := total_minutes / (MINUTES_PER_HOUR * HOURS_PER_DAY)
	var hours := (total_minutes / MINUTES_PER_HOUR) % HOURS_PER_DAY
	var minutes := total_minutes % MINUTES_PER_HOUR
	if days > 0:
		return "%dd %dh" % [days, hours]
	if hours > 0:
		return "%dh %dm" % [hours, minutes]
	return "%dm" % minutes


static func _amount(meter: QuotaMeters.Meter, value: float) -> String:
	if meter.unit == "usd":
		return "$%.2f" % value
	return ("%d %s" % [floori(value + 0.5), meter.unit]).strip_edges()


func _init(readout: Node2D) -> void:
	_readout = readout
	_readout.draw.connect(_draw_readout)


## Lays the jars and the readout out, then redraws them.
func refresh() -> void:
	jar_rects = []
	readout_rect = Rect2i()
	readout_lines = []
	if not meters.is_empty():
		_lay_out()
	queue_redraw()
	_readout.queue_redraw()


## The meter whose jar holds `point` (frame px), or -1.
func meter_at(point: Vector2) -> int:
	for i in jar_rects.size():
		if Rect2(jar_rects[i]).has_point(point):
			return i
	return -1


func _lay_out() -> void:
	var jar_size := Vector2i(GLASS_SIZE.x, LID_SIZE.y + GLASS_SIZE.y)
	var row := Vector2i(meters.size() * jar_size.x + (meters.size() - 1) * JAR_GAP_PX, jar_size.y)
	var top_left := Vector2i.ONE * FALLBACK_OFFSET_PX
	if anchor != null:
		top_left = Vector2i(anchor.x - row.x / 2, anchor.y - row.y)
	for i in meters.size():
		jar_rects.append(Rect2i(top_left + Vector2i(i * (jar_size.x + JAR_GAP_PX), 0), jar_size))
	if hovered < 0 or hovered >= meters.size() or font == null:
		return
	var meter := meters[hovered]
	readout_lines = [
		PaperTag.Line.new(meter.label, PaperTag.INK_COLOR),
		PaperTag.Line.new(usage_text(meter), PaperTag.INK_COLOR),
		PaperTag.Line.new(reset_text(meter, now_ms), PaperTag.INK_COLOR),
		PaperTag.Line.new(freshness_text(meter, now_ms), PaperTag.INK_COLOR),
	]
	var inner := Vector2i(PaperTag.lines_width(font, readout_lines), readout_lines.size() * PaperTag.LINE_HEIGHT_PX)
	var size := PaperTag.size_around(inner, READOUT_PADDING)
	var jar := jar_rects[hovered]
	var top := jar.end.y + READOUT_GAP_PX if anchor == null else jar.position.y - READOUT_GAP_PX - size.y
	# Absolutely placed with no left in the current client's centring flex column, the readout is centred over its jar.
	readout_rect = Rect2i(Vector2i(jar.get_center().x - size.x / 2, top), size)


func _draw() -> void:
	for i in jar_rects.size():
		_draw_jar(meters[i], jar_rects[i])


func _draw_jar(meter: QuotaMeters.Meter, rect: Rect2i) -> void:
	var alpha := STALE_ALPHA if meter.is_stale else 1.0
	var lid := Rect2i(rect.position + Vector2i((rect.size.x - LID_SIZE.x) / 2, 0), LID_SIZE)
	draw_rect(Rect2(lid), Color(PaperTag.INK_COLOR, alpha))
	var glass := Rect2i(rect.position + Vector2i(0, LID_SIZE.y), GLASS_SIZE)
	draw_rect(Rect2(glass.grow(-GLASS_BORDER_PX)), _shown(GLASS_COLOR, meter))
	var border := _shown(EMPTY_COLOR if is_empty_jar(meter) else PaperTag.INK_COLOR, meter)
	for pixel in _border_pixels(glass, DASH_PX if not meter.is_available else 0):
		draw_rect(Rect2(pixel, Vector2.ONE), border)
	var beans := beans_left(meter)
	var content := glass.grow(-GLASS_BORDER_PX - GLASS_PADDING_PX)
	var rows := ceili(float(beans) / BEAN_COLUMNS)
	var top := content.end.y - (rows * BEAN_SIZE.y + (rows - 1) * BEAN_GAP_PX)
	var bean_color := _shown(BEAN_LOW_COLOR if beans <= LOW_BEANS else BEAN_COLOR, meter)
	for i in beans:
		var cell := Vector2i(i % BEAN_COLUMNS, i / BEAN_COLUMNS) * (BEAN_SIZE + Vector2i.ONE * BEAN_GAP_PX)
		var bean := Rect2i(Vector2i(content.position.x, top) + cell, BEAN_SIZE)
		draw_rect(Rect2(bean), bean_color)
		draw_rect(Rect2(bean.position + Vector2i(SEAM_X, 0), Vector2i(1, BEAN_SIZE.y)), _shown(BEAN_SEAM_COLOR, meter))
	if font != null and (is_empty_jar(meter) or not meter.is_available):
		var flag := PaperTag.Line.new("!" if meter.is_available else "?", EMPTY_COLOR if meter.is_available else UNAVAILABLE_FLAG_COLOR)
		var flag_left := rect.position.x + (rect.size.x - PaperTag.line_width(font, flag)) / 2
		PaperTag.draw_lines(self, font, Vector2i(flag_left, rect.position.y + FLAG_TOP_PX), [flag])


## The pixels of a 1 px border around `rect`, in dashes and gaps `dash_px`
## long along each side, or solid for 0.
static func _border_pixels(rect: Rect2i, dash_px: int) -> Array[Vector2i]:
	var pixels: Array[Vector2i] = []
	for x in rect.size.x:
		if dash_px == 0 or (x / dash_px) % 2 == 0:
			pixels.append(Vector2i(rect.position.x + x, rect.position.y))
			pixels.append(Vector2i(rect.position.x + x, rect.end.y - 1))
	for y in range(1, rect.size.y - 1):
		if dash_px == 0 or (y / dash_px) % 2 == 0:
			pixels.append(Vector2i(rect.position.x, rect.position.y + y))
			pixels.append(Vector2i(rect.end.x - 1, rect.position.y + y))
	return pixels


func _draw_readout() -> void:
	if readout_rect.size == Vector2i.ZERO:
		return
	PaperTag.draw_card(_readout, readout_rect)
	PaperTag.draw_lines(_readout, font, readout_rect.position + PaperTag.content_offset(READOUT_PADDING), readout_lines)


## `color` as a jar of `meter` shows it: greyed and faded when stale.
static func _shown(color: Color, meter: QuotaMeters.Meter) -> Color:
	if not meter.is_stale:
		return color
	# CSS grayscale(1) takes the Rec. 709 luma.
	var luma := 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b
	return Color(luma, luma, luma, color.a * STALE_ALPHA)

