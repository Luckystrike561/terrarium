// A sprite drawn on a quad facing the camera, its pixels taking the depth of
// its occlusion volume: the front-most surface of the volume's boxes along
// each pixel's view ray, in world px (x along +col, y along +row, z up). On
// that ray, iso px (X, Y) and depth s = x + y give x = (s + X) / 2,
// y = (s - X) / 2 and z = s / 2 - Y, and a larger s is nearer the camera.

// IsoProjection.UP_UNITS_PER_PX
#define UP_UNITS_PER_PX 0.816496580927726

// Read as stored: encoded_for_output() turns texels into what the renderer
// must be given to write them back unchanged.
uniform sampler2D sprite : filter_nearest;

// SpriteBatch._volume_attributes(), per sprite: the boxes' corners, then the
// fallback box, the tie break and the box count in the w components. A box
// count of 0 is the ground, whose geometry lies behind every volume.
varying flat vec4 box_low0;
varying flat vec4 box_high0;
varying flat vec4 box_low1;
varying flat vec4 box_high1;
// The iso pixel of atlas texel (0, 0) for this sprite.
varying flat vec2 iso_offset;

void vertex() {
	box_low0 = CUSTOM0;
	box_high0 = CUSTOM1;
	box_low1 = CUSTOM2;
	box_high1 = CUSTOM3;
	iso_offset = UV2;
}

#include "res://shaders/sprite_color.gdshaderinc"

float box_leave(vec3 low, vec3 high, vec2 iso, out bool hit) {
	float enter = max(max(2.0 * low.x - iso.x, 2.0 * low.y + iso.x), 2.0 * (low.z + iso.y));
	float leave = min(min(2.0 * high.x - iso.x, 2.0 * high.y + iso.x), 2.0 * (high.z + iso.y));
	hit = enter <= leave;
	return leave;
}

bool is_ground() {
	return box_low1.w == 0.0;
}

float surface_s(vec2 iso) {
	bool hit0;
	bool hit1 = false;
	float nearest = box_leave(box_low0.xyz, box_high0.xyz, iso, hit0);
	nearest = hit0 ? nearest : -1e30;
	if (box_low1.w > 1.0) {
		float leave1 = box_leave(box_low1.xyz, box_high1.xyz, iso, hit1);
		nearest = hit1 ? max(nearest, leave1) : nearest;
	}
	if (!hit0 && !hit1) {
		vec3 high = box_low0.w > 0.5 ? box_high1.xyz : box_high0.xyz;
		nearest = min(2.0 * high.x - iso.x, 2.0 * high.y + iso.x);
	}
	return nearest + box_high0.w;
}

// The iso pixel a fragment draws: its texel's centre.
vec2 fragment_iso(ivec2 texel) {
	return vec2(texel) + iso_offset + 0.5;
}

// The depth buffer value of the point at depth s on iso pixel `iso`'s ray.
float depth_at(vec2 iso, float s, mat4 view, mat4 projection) {
	vec3 world = vec3((s + iso.x) * 0.5, (s * 0.5 - iso.y) * UP_UNITS_PER_PX, (s - iso.x) * 0.5);
	vec4 clip = projection * (view * vec4(world, 1.0));
	float ndc = clip.z / clip.w;
#if CURRENT_RENDERER == RENDERER_COMPATIBILITY
	return ndc * 0.5 + 0.5;
#else
	return ndc;
#endif
}
