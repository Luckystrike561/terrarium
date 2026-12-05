// The translucent pixels of a sprite (glass panes, contact shadows, glow,
// steam), drawn after every opaque pixel, tested against the depth buffer
// without writing it, and blended over what they cover.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, blend_mix, depth_draw_never;

#include "res://shaders/sprite_depth.gdshaderinc"

void fragment() {
	ivec2 texel = sprite_texel(sprite, UV);
	vec4 color = texelFetch(sprite, texel, 0);
	if (color.a == 0.0 || color.a == 1.0) {
		discard;
	}
	ALBEDO = encoded_for_output(color.rgb);
	ALPHA = color.a;
	if (is_ground()) {
		DEPTH = FRAGCOORD.z;
	} else {
		vec2 iso = fragment_iso(texel);
		DEPTH = depth_at(iso, surface_s(iso), VIEW_MATRIX, PROJECTION_MATRIX);
	}
}
