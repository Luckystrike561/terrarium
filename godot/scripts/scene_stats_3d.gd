class_name SceneStats3D
extends RefCounted

## What the 3D scenes' check measures in them: how many triangles a scene
## draws, the bounds of its meshes and where points land in the frame.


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
