class_name OfficeAssets
extends Node

## Fetches what the server already serves the current client: the office
## manifest and sprite sheets under /assets/, the speech bubble and status
## badge sprites its build writes there, and its pixel font.

const ASSETS_PATH := "/assets/"
const MANIFEST_FILE := "office-manifest.json"
const OVERLAY_SPRITES_FILE := "overlay-sprites.json"
const PIXEL_FONT_PATH := "/fonts/FSPixelSansUnicode-Regular.ttf"
## Pixels below this alpha are transparent, as the server's PNG decoder reads them.
const ALPHA_THRESHOLD := 2


## The images of one fetch_images call, so calls that overlap never share a count.
class ImageBatch:
	signal finished

	var pending: int
	var images: Dictionary[String, Image] = {}


func fetch_manifest() -> OfficeManifest:
	var body := await _fetch(ASSETS_PATH + MANIFEST_FILE)
	if body.is_empty():
		return null
	return OfficeManifest.parse(body.get_string_from_utf8())


## Sprite name → image, for every bubble and badge sprite, or empty with the reason logged.
func fetch_overlay_sprites() -> Dictionary[String, Image]:
	var sprites: Dictionary[String, Image] = {}
	var body := await _fetch(ASSETS_PATH + OVERLAY_SPRITES_FILE)
	if body.is_empty():
		return sprites
	var document: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not document is Dictionary:
		push_error("[Godot] %s is not a JSON object" % OVERLAY_SPRITES_FILE)
		return sprites
	for sprite_name: Variant in document:
		var image := _palette_image(document[sprite_name])
		if image == null:
			push_error("[Godot] overlay sprite %s is not a palette and pixel rows" % sprite_name)
			return {}
		sprites[sprite_name] = image
	return sprites


## The current client's pixel font, drawn without smoothing, or null with the reason logged.
func fetch_pixel_font() -> FontFile:
	var body := await _fetch(PIXEL_FONT_PATH)
	if body.is_empty():
		return null
	var font := FontFile.new()
	font.data = body
	font.antialiasing = TextServer.FONT_ANTIALIASING_NONE
	font.hinting = TextServer.HINTING_NONE
	font.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_DISABLED
	font.generate_mipmaps = false
	return font


## File → decoded image, for every file that loaded. Missing files are logged.
func fetch_images(files: PackedStringArray) -> Dictionary[String, Image]:
	var batch := ImageBatch.new()
	batch.pending = files.size()
	for file in files:
		_fetch_image(file, batch)
	if batch.pending > 0:
		await batch.finished
	return batch.images


func _fetch_image(file: String, batch: ImageBatch) -> void:
	var body := await _fetch(ASSETS_PATH + file)
	if not body.is_empty():
		var image := Image.new()
		if image.load_png_from_buffer(body) == OK:
			batch.images[file] = _thresholded(image)
		else:
			push_error("[Godot] %s is not a PNG" % file)
	batch.pending -= 1
	if batch.pending == 0:
		batch.finished.emit()


func _fetch(path: String) -> PackedByteArray:
	var request := HTTPRequest.new()
	add_child(request)
	var url := ServerOrigin.http() + path
	if request.request(url) != OK:
		push_error("[Godot] could not request %s" % url)
		request.queue_free()
		return PackedByteArray()
	var response: Array = await request.request_completed
	request.queue_free()
	var status: int = response[1]
	if response[0] != HTTPRequest.RESULT_SUCCESS or status != HTTPClient.RESPONSE_OK:
		push_error("[Godot] %s: result %d, HTTP %d" % [url, response[0], status])
		return PackedByteArray()
	return response[3]


## A sprite resolved as the current client resolves it: each row of
## `pixels` a list of keys, a key its palette colour or else a colour itself,
## "" transparent. Null when `sprite` is not one.
static func _palette_image(sprite: Variant) -> Image:
	if not (sprite is Dictionary and sprite.get("palette") is Dictionary and sprite.get("pixels") is Array):
		return null
	var rows: Array = sprite.pixels
	if rows.is_empty() or not rows[0] is Array or rows[0].is_empty():
		return null
	var image := Image.create_empty(rows[0].size(), rows.size(), false, Image.FORMAT_RGBA8)
	for y in rows.size():
		if not (rows[y] is Array and rows[y].size() == image.get_width()):
			return null
		for x in image.get_width():
			var hex: Variant = sprite.palette.get(rows[y][x], rows[y][x])
			if not hex is String:
				return null
			if not hex.is_empty():
				image.set_pixel(x, y, Color.html(hex))
	return image


static func _thresholded(image: Image) -> Image:
	image.convert(Image.FORMAT_RGBA8)
	for y in image.get_height():
		for x in image.get_width():
			if image.get_pixel(x, y).a8 < ALPHA_THRESHOLD:
				image.set_pixel(x, y, Color(0, 0, 0, 0))
	return image
