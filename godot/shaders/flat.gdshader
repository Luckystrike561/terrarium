// The 3D office's one opaque surface: a flat colour, times the ambient
// occlusion baked into its vertex colour, lit by one fixed sun and a flat sky
// in Lambert's way. Lighting is worked out here rather than by Godot's
// lights, so WebGL2 builds one small program for every opaque surface.
shader_type spatial;
render_mode unshaded, cull_back;

#include "res://shaders/office_light.gdshaderinc"

uniform vec4 albedo : source_color = vec4(1.0);
// Light a screen gives off whatever the sun does.
uniform vec3 glow : source_color = vec3(0.0);

varying vec3 world_normal;

void vertex() {
	world_normal = (MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz;
}

void fragment() {
	ALBEDO = albedo.rgb * COLOR.rgb * office_light(world_normal) + glow;
}
