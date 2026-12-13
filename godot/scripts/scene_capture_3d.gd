class_name SceneCapture3D
extends RefCounted

## Saves a desktop run's render as a PNG and quits, when the launch arguments
## name a file with `--capture=<png>`: how the docs' 3D images are made.

const ARGUMENT := "--capture="
## Frames rendered before a capture, so every material's shader has compiled.
const SETTLE_FRAMES := 8


## The file the launch arguments ask the render to be saved to, empty for none.
static func path() -> String:
	for argument in OS.get_cmdline_user_args():
		if argument.begins_with(ARGUMENT):
			return argument.trim_prefix(ARGUMENT)
	return ""


## Saves what `viewport` shows to `file` once it has settled, then quits.
static func save(viewport: Viewport, file: String) -> void:
	var tree := viewport.get_tree()
	for frame in SETTLE_FRAMES:
		await RenderingServer.frame_post_draw
	var image := viewport.get_texture().get_image()
	var error := image.save_png(file)
	if error != OK:
		push_error("[Godot] cannot save %s: %s" % [file, error_string(error)])
	print("[Godot] saved %s (%d x %d)" % [file, image.get_width(), image.get_height()])
	tree.quit()
