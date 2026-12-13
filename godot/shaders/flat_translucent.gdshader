// The 3D office's see-through surfaces, glass and contact shadows: lit as
// the opaque ones are, their alpha the colour's times the vertex colour's.
shader_type spatial;
render_mode unshaded, cull_back, blend_mix, depth_draw_never;

#include "res://shaders/office_light.gdshaderinc"

uniform vec4 albedo : source_color = vec4(1.0);

varying vec3 world_normal;

void vertex() {
	world_normal = (MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz;
}

void fragment() {
	ALBEDO = albedo.rgb * COLOR.rgb * office_light(world_normal);
	ALPHA = albedo.a * COLOR.a;
}
