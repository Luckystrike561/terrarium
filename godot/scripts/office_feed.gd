class_name OfficeFeed
extends Node

## The server's /ws, held open as the current client holds it. Every
## connection opens with webviewReady, which the server answers with the
## whole office state, so a connection that drops and comes back
## resynchronises. A dropped connection is retried with exponential backoff.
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

## Null while waiting to retry.
var _socket: WebSocketPeer
var _greeted := false
## Whether this connection delivered anything. Only then is the backoff reset,
## so a server that accepts and drops at once is still retried ever more slowly.
var _delivered := false
var _retry_delay_sec := RETRY_MIN_SEC
var _has_layout := false


func _ready() -> void:
	_open()


func _process(_delta: float) -> void:
	if _socket == null:
		return
	_socket.poll()
	match _socket.get_ready_state():
		WebSocketPeer.STATE_OPEN:
			if not _greeted:
				_greeted = true
				_socket.send_text(JSON.stringify({"type": "webviewReady"}))
			while _socket.get_available_packet_count() > 0:
				var packet := _socket.get_packet()
				if _socket.was_string_packet():
					_receive(packet.get_string_from_utf8())
		WebSocketPeer.STATE_CLOSED:
			print("[Godot] /ws closed: %d %s" % [_socket.get_close_code(), _socket.get_close_reason()])
			_socket = null
			_retry()


func _open() -> void:
	_greeted = false
	_delivered = false
	_socket = WebSocketPeer.new()
	_socket.inbound_buffer_size = INBOUND_BUFFER_BYTES
	var url := ServerOrigin.websocket() + WEBSOCKET_PATH
	var error := _socket.connect_to_url(url)
	if error != OK:
		print("[Godot] could not open %s: %s" % [url, error_string(error)])
		_socket = null
		_retry()


func _retry() -> void:
	if _delivered:
		_retry_delay_sec = RETRY_MIN_SEC
	print("[Godot] reconnecting to /ws in %.2f s" % _retry_delay_sec)
	get_tree().create_timer(_retry_delay_sec).timeout.connect(_open)
	_retry_delay_sec = minf(_retry_delay_sec * 2, RETRY_MAX_SEC)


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
