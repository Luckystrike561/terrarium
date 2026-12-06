// The opaque pixels of a sprite, cut out and written to the depth buffer.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_opaque;

#include "res://shaders/sprite_depth.gdshaderinc"

void fragment() {
	ivec2 texel = sprite_texel(sprite, UV);
	vec4 color = texelFetch(sprite, texel, 0);
	// Cut out before anything else: most of a sprite's quad is transparent.
	if (color.a < 1.0) {
		discard;
	}
	ALBEDO = encoded_for_output(color.rgb);
	if (is_ground()) {
		DEPTH = FRAGCOORD.z;
	} else {
		vec2 iso = fragment_iso(texel);
		DEPTH = depth_at(iso, surface_s(iso), VIEW_MATRIX, PROJECTION_MATRIX);
	}
}
