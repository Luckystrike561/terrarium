class_name OfficeWalkways3D
extends RefCounted

## Where a room's characters walk, as its Walkways marker says: the tiles
## nothing stands on, which tiles are the CTO's office and which the break
## room, and the standing spots, nearest a doorway first. Tiles are the
## office's, the room's origin added. The office walks its characters over
## every open room's walkable tiles and the doorways between them at once
## (OfficeRooms3D.route).

enum Zone { NONE, CTO_OFFICE, BREAK_ROOM }

const WALKABLE := "1"
const ZONE_CODES := {"C": Zone.CTO_OFFICE, "B": Zone.BREAK_ROOM}

## Every standing spot, nearest a doorway first.
var standing: Array[Vector2i] = []
## The room's tiles, walls included.
var region: Rect2i
## The CTO's own seat's id, "" when the room has no CTO's office.
var cto_seat_id := ""
var _zones := PackedStringArray()
var _walkable := PackedStringArray()


## Null, with the reason logged, when the room has no walkways or not both its doorways.
static func of(room: OfficeRoom3D) -> OfficeWalkways3D:
	if room.walkways.is_empty() or not (room.doorways.has(OfficeRoom3D.WEST) and room.doorways.has(OfficeRoom3D.NORTH)):
		push_error("[Godot] the room has no Walkways marker or lacks a doorway")
		return null
	var walkways := OfficeWalkways3D.new()
	walkways._read(room)
	return walkways


func _read(room: OfficeRoom3D) -> void:
	region = Rect2i(room.origin, Vector2i(int(room.walkways.cols), int(room.walkways.rows)))
	_zones = PackedStringArray(room.walkways.get("zones", []))
	_walkable = PackedStringArray(room.walkways.walkable)
	var cto_seat: String = room.walkways.get("cto_seat", "")
	cto_seat_id = room.key_prefix + cto_seat if not cto_seat.is_empty() else ""
	for spot: Array in room.walkways.standing:
		standing.append(room.origin + Vector2i(int(spot[0]), int(spot[1])))


## Whether `tile` is floor of the room nothing stands on.
func is_walkable(tile: Vector2i) -> bool:
	if not contains(tile):
		return false
	var local := tile - region.position
	return _walkable[local.y][local.x] == WALKABLE


func contains(tile: Vector2i) -> bool:
	return region.has_point(tile)


## Which zone `tile` is in: the CTO's office, the break room or neither.
func zone_of(tile: Vector2i) -> Zone:
	if not contains(tile) or _zones.is_empty():
		return Zone.NONE
	var local := tile - region.position
	return ZONE_CODES.get(_zones[local.y][local.x], Zone.NONE)


func has_zone(zone: Zone) -> bool:
	for row in _zones:
		for code in row:
			if ZONE_CODES.get(code, Zone.NONE) == zone:
				return true
	return false


## The standing spots in `zone`, nearest a doorway first.
func spots_in(zone: Zone) -> Array[Vector2i]:
	return standing.filter(func(spot: Vector2i) -> bool: return zone_of(spot) == zone)
