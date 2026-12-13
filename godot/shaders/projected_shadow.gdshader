shader_type spatial;

// A character's shadow on the floor: its skinned mesh flattened onto the floor
// along the sun's direction, drawing what was on screen before the transparent
// pass, darkened by the share the baked shadows darken a lit floor. Reading that
// one copy instead of blending into the frame lets each pixel darken once,
// however many triangles or characters cover it.
render_mode unshaded, cull_disabled, depth_draw_never, blend_mix, world_vertex_coords, shadows_disabled, fog_disabled;

uniform vec3 toward_sun = vec3(0.0, 1.0, 0.0);
uniform float floor_height = 0.004;
uniform float darkness = 0.5;
uniform sampler2D screen : hint_screen_texture, filter_nearest;

void vertex() {
	VERTEX -= toward_sun * ((VERTEX.y - floor_height) / toward_sun.y);
}

void fragment() {
	ALBEDO = texture(screen, SCREEN_UV).rgb * (1.0 - darkness);
	ALPHA = 1.0;
}
