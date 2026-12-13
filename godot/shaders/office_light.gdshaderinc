// The office's light: a flat sky everywhere and one sun, high over the room
// and ahead of the +row faces more than the +col ones, so tops, +row faces
// and +col faces light up as the 2D office shades them (1, 0.81, 0.67).
// World space: x along +col, y up, z along +row.
const vec3 SUN_DIRECTION = vec3(0.3167, 0.7917, 0.5225);
const vec3 SUN_LIGHT = vec3(0.7);
const vec3 SKY_LIGHT = vec3(0.44, 0.45, 0.47);

vec3 office_light(vec3 world_normal) {
	return SKY_LIGHT + SUN_LIGHT * max(dot(normalize(world_normal), SUN_DIRECTION), 0.0);
}
