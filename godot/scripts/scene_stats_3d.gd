class_name SceneStats3D
extends RefCounted

## What the 3D scenes' check measures in them: how many triangles a scene
## draws, the bounds of its meshes, where points land in the frame and what
## could decide what covers what other than the depth buffer.


## Triangles of every visible mesh under `root`, each copy counted.
static func triangles(root: Node) -> int:
	var count := 0
	for mesh_instance: MeshInstance3D in root.find_children("*", "MeshInstance3D", true, false):
		if mesh_instance.is_visible_in_tree():
			count += mesh_triangles(mesh_instance.mesh as ArrayMesh)
	return count


## Triangles of `mesh`, none for no mesh.
static func mesh_triangles(mesh: ArrayMesh) -> int:
	if mesh == null:
		return 0
	var count := 0
	for surface in mesh.get_surface_count():
		var indices := mesh.surface_get_array_index_len(surface)
		count += (indices if indices > 0 else mesh.surface_get_array_len(surface)) / 3
	return count


## Every corner of the bounds of every visible mesh under `root`, which must be in the tree.
static func corners(root: Node) -> PackedVector3Array:
	var points := PackedVector3Array()
	for mesh: MeshInstance3D in root.find_children("*", "MeshInstance3D", true, false):
		if not mesh.is_visible_in_tree():
			continue
		var box := mesh.global_transform * mesh.get_aabb()
		for index in 8:
			points.append(box.get_endpoint(index))
	return points


## The frame-px rectangle the points cover through the camera.
static func frame_bounds(camera: OfficeCamera3D, points: PackedVector3Array) -> Dictionary:
	var bounds := Rect2(camera.frame_point(points[0]), Vector2.ZERO)
	for point in points:
		bounds = bounds.expand(camera.frame_point(point))
	return {"left": bounds.position.x, "top": bounds.position.y, "right": bounds.end.x, "bottom": bounds.end.y}


## What under `root` could decide what covers what other than the depth
## buffer, as "<mesh>/<material>" (or the mesh's name alone): `ordered`, a
## mesh with a sorting offset or sorted other than by its bounds' centre, or
## a surface drawn with a render priority, without the depth test or without
## writing depth while opaque; `blended`, a surface drawn alpha blended,
## which the renderer sorts back to front instead.
static func depth_bypasses(root: Node) -> Dictionary:
	var ordered := []
	var blended := []
	for mesh_instance: MeshInstance3D in root.find_children("*", "MeshInstance3D", true, false):
		if not mesh_instance.is_visible_in_tree():
			continue
		if mesh_instance.sorting_offset != 0.0 or not mesh_instance.sorting_use_aabb_center:
			ordered.append(str(mesh_instance.name))
		for surface in mesh_instance.get_surface_override_material_count():
			var material := mesh_instance.get_active_material(surface)
			if material == null:
				continue
			var label := "%s/%s" % [mesh_instance.name, material.resource_name]
			if material.render_priority != 0:
				ordered.append(label)
			var base := material as BaseMaterial3D
			if base == null:
				continue
			var is_blended := base.transparency in [BaseMaterial3D.TRANSPARENCY_ALPHA, BaseMaterial3D.TRANSPARENCY_ALPHA_DEPTH_PRE_PASS]
			if is_blended:
				blended.append(label)
			if base.no_depth_test or (not is_blended and base.depth_draw_mode == BaseMaterial3D.DEPTH_DRAW_DISABLED):
				ordered.append(label)
	return {"ordered": ordered, "blended": blended}
