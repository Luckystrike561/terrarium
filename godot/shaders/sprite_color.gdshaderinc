// OutputEncoding.texture(): per 8-bit channel value, the ALBEDO that
// Godot's Compatibility renderer writes back as that same value.
uniform sampler2D output_encoding : filter_nearest;

vec3 encoded_for_output(vec3 srgb) {
	ivec3 level = ivec3(round(srgb * 255.0));
	return vec3(
			texelFetch(output_encoding, ivec2(level.r, 0), 0).r,
			texelFetch(output_encoding, ivec2(level.g, 0), 0).r,
			texelFetch(output_encoding, ivec2(level.b, 0), 0).r);
}

// The texel of `texture` under UV, never a filtered mix of two.
ivec2 sprite_texel(sampler2D texture, vec2 uv) {
	ivec2 size = textureSize(texture, 0);
	return clamp(ivec2(floor(uv * vec2(size))), ivec2(0), size - 1);
}
