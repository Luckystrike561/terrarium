class_name OutputEncoding
extends RefCounted

## Godot's Compatibility renderer takes ALBEDO as sRGB: it decodes it with
## c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878) and encodes the
## fragment it writes with max(1.055 * pow(c, 1 / 2.4) - 0.055, 0), two
## approximations that do not cancel out, so a texel given as is comes back
## up to 4 levels off. This table gives, per 8-bit level, the ALBEDO that
## comes out of both as that level: the encoding inverted exactly, then the
## decoding cubic by Newton's method, which converges in a few steps from
## the level itself.

const LEVELS := 256
const NEWTON_STEPS := 6

static var _texture: ImageTexture


## A LEVELS × 1 single-channel float texture, built once.
static func texture() -> ImageTexture:
	if _texture == null:
		var table := Image.create_empty(LEVELS, 1, false, Image.FORMAT_RF)
		for level in LEVELS:
			table.set_pixel(level, 0, Color(albedo_for(level / float(LEVELS - 1)), 0, 0))
		_texture = ImageTexture.create_from_image(table)
	return _texture


static func albedo_for(srgb: float) -> float:
	var linear := pow((srgb + 0.055) / 1.055, 2.4)
	var albedo := srgb
	for step in NEWTON_STEPS:
		var decoded := albedo * (albedo * (albedo * 0.305306011 + 0.682171111) + 0.012522878)
		var slope := albedo * (albedo * 0.915918033 + 1.364342222) + 0.012522878
		albedo -= (decoded - linear) / slope
	return maxf(albedo, 0.0)
