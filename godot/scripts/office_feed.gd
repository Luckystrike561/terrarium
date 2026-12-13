class_name OfficeFeed
extends Node

## The transport to the server's /ws, held open as the current client holds
## it. Each time it opens it sends webviewReady, which the server answers
## with the whole office state, so a transport that drops and reopens
## resynchronises. A dropped transport is reopened with exponential backoff,
## and one the main loop stood still on for long is closed and reopened.
## Frames that are not a JSON object with a string type are dropped here.

## The first layoutLoaded. The office is drawn from it once, so later ones are not passed on.
signal layout_loaded(layout: Dictionary)
## Every well-formed message, layoutLoaded included.
signal message_received(message: Dictionary)

const WEBSOCKET_PATH := "/ws"
## The handshake replies with every sprite as hex strings before the layout,
## in messages of several MB, which must fit the peer's inbound buffer.
const INBOUND_BUFFER_BYTES := 32 * 1024 * 1024
const RETRY_MIN_SEC := 0.25
const RETRY_MAX_SEC := 4.0
## While the main loop stands still (a hidden tab stops it) the browser keeps
## writing frames into the peer's inbound queue, which drops them once full.
## After a stall this long the transport is reopened, so the server sends the
## whole office again.
const STALL_RESYNC_MSEC := 10000
## The sprite messages of the handshake, which neither office reads: it draws
## from the office manifest's sheets instead. Parsing their MB of hex held the
## layout back, so a frame starting with one of these types, the key the
## server writes first, is dropped unparsed.
const UNREAD_TYPES: Array[String] = [
	"characterSpritesLoaded", "petSpritesLoaded", "floorTilesLoaded",
	"wallTilesLoaded", "carpetTilesLoaded", "furnitureAssetsLoaded"]

## Null while waiting to reopen.
var _peer: WebSocketPeer
var _greeted := false
## Whether the transport delivered anything since it last opened. Only then
## is the backoff reset, so a server that accepts and drops at once is
## retried ever more slowly.
var _delivered := false
var _retry_delay_sec := RETRY_MIN_SEC
var _has_layout := false
## When the peer was last polled, or -1 before the first poll since it opened.
var _last_poll_msec := -1
## How a frame of each UNREAD_TYPES type starts.
var _unread_starts: Array[PackedByteArray] = []


func _ready() -> void:
	for type in UNREAD_TYPES:
		_unread_starts.append(JSON.stringify({"type": type}).trim_suffix("}").to_utf8_buffer())
	_open()


func _process(_delta: float) -> void:
	if _peer == null:
		return
	var now_msec := Time.get_ticks_msec()
	var has_stalled := _last_poll_msec >= 0 and now_msec - _last_poll_msec > STALL_RESYNC_MSEC
	_last_poll_msec = now_msec
	_peer.poll()
	match _peer.get_ready_state():
		WebSocketPeer.STATE_OPEN:
			if has_stalled:
				print("[Godot] the office stood still for over %d ms, reopening /ws" % STALL_RESYNC_MSEC)
				_peer.close()
				return
			if not _greeted:
				_greeted = true
				_peer.send_text(JSON.stringify({"type": "webviewReady"}))
			while _peer.get_available_packet_count() > 0:
				var packet := _peer.get_packet()
				if not _peer.was_string_packet():
					continue
				if _is_unread(packet):
					_delivered = true
				else:
					_receive(packet.get_string_from_utf8())
		WebSocketPeer.STATE_CLOSED:
			print("[Godot] /ws closed: %d %s" % [_peer.get_close_code(), _peer.get_close_reason()])
			_peer = null
			_retry()


func _open() -> void:
	_greeted = false
	_delivered = false
	_last_poll_msec = -1
	_peer = WebSocketPeer.new()
	_peer.inbound_buffer_size = INBOUND_BUFFER_BYTES
	var url := ServerOrigin.websocket() + WEBSOCKET_PATH
	var error := _peer.connect_to_url(url)
	if error != OK:
		print("[Godot] could not open %s: %s" % [url, error_string(error)])
		_peer = null
		_retry()


func _retry() -> void:
	if _delivered:
		_retry_delay_sec = RETRY_MIN_SEC
	print("[Godot] reopening /ws in %.2f s" % _retry_delay_sec)
	get_tree().create_timer(_retry_delay_sec).timeout.connect(_open)
	_retry_delay_sec = minf(_retry_delay_sec * 2, RETRY_MAX_SEC)


func _is_unread(packet: PackedByteArray) -> bool:
	for start in _unread_starts:
		if packet.slice(0, start.size()) == start:
			return true
	return false


func _receive(text: String) -> void:
	var json := JSON.new()
	if json.parse(text) != OK:
		return
	var message: Variant = json.data
	if not (message is Dictionary and message.get("type") is String):
		return
	_delivered = true
	if message.type == "layoutLoaded" and not _has_layout:
		if message.get("layout") is Dictionary:
			_has_layout = true
			layout_loaded.emit(message.layout)
		else:
			push_error("[Godot] the server has no office layout")
	message_received.emit(message)
