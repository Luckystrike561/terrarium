class_name QuotaMeters
extends RefCounted

## The account quota meters as the runtime last reported them. A quotaUpdate
## carries the whole board, sent each time the transport opens and after
## every change, so it replaces the meters before it. One that is not well
## formed changes nothing.

const UNITS: PackedStringArray = ["usd", "tokens", "requests"]

var meters: Array[Meter] = []


class Meter:
	var id: String
	var label: String
	## False when the source cannot read the meter, which is never shown as empty or full.
	var is_available := false
	## Share of the quota used, above 1 when over the limit.
	var used_fraction := 0.0
	## Whether it is measured against a limit, in `unit`.
	var has_amounts := false
	var used_amount := 0.0
	var limit_amount := 0.0
	## One of UNITS, or "".
	var unit := ""
	var has_reset := false
	## Epoch ms the provider resets it.
	var resets_at_ms := 0.0
	## Epoch ms the source took the reading.
	var observed_at_ms := 0.0
	var is_stale := false


## Applies one protocol message. True when the meters changed.
func apply(message: Dictionary) -> bool:
	if message.type != "quotaUpdate" or not message.get("meters") is Array:
		return false
	var read: Array[Meter] = []
	for value: Variant in message.meters:
		var meter := _read_meter(value)
		if meter == null:
			return false
		read.append(meter)
	meters = read
	return true


## The meter `value` describes, or null when it is not well formed.
static func _read_meter(value: Variant) -> Meter:
	if not value is Dictionary:
		return null
	var source: Dictionary = value
	if not (source.get("id") is String and source.get("providerId") is String and source.get("label") is String):
		return null
	if not (AgentRoster.is_integer(source.get("observedAt")) and source.get("stale") is bool):
		return null
	for field in ["usedFraction", "usedAmount", "limitAmount"]:
		if source.has(field) and not _is_number(source[field]):
			return null
	if source.has("resetsAt") and not AgentRoster.is_integer(source.resetsAt):
		return null
	if source.has("unit") and not (source.unit is String and source.unit in UNITS):
		return null
	var meter := Meter.new()
	meter.id = source.id
	meter.label = source.label
	meter.is_available = source.has("usedFraction")
	meter.used_fraction = source.get("usedFraction", 0.0)
	meter.has_amounts = source.has("usedAmount") and source.has("limitAmount")
	meter.used_amount = source.get("usedAmount", 0.0)
	meter.limit_amount = source.get("limitAmount", 0.0)
	meter.unit = source.get("unit", "")
	meter.has_reset = source.has("resetsAt")
	meter.resets_at_ms = source.get("resetsAt", 0.0)
	meter.observed_at_ms = source.observedAt
	meter.is_stale = source.stale
	return meter


static func _is_number(value: Variant) -> bool:
	return (value is int) or (value is float and is_finite(value))
