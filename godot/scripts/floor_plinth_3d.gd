class_name FloorPlinth3D
extends Node3D

## A band in the floor's colour round the plinth each open room of the floor
## stands on: along the two faces of its slab the camera sees, toward +row
## and toward +col, standing RELIEF_M off them. It tells the floors apart at
## any zoom, the fitted view of a tall stack included, where the plaques'
## names are too small to read.

## The band's top and bottom, on the 0.25 m slab under the floor's top at 0.
const BAND_TOP_M := -0.05
const BAND_BOTTOM_M := -0.21
const RELIEF_M := 0.01
const SLAB := "slab"

var colour := Color.WHITE:
	set(value):
		colour = value
		_material.albedo_color = value

var _material := FloorPlaque3D.matte(Color.WHITE)


func _init() -> void:
	name = "Plinth"


## Bands round the slabs of `rooms`, in place of the last ones.
func cover(rooms: Array[OfficeRoom3D]) -> void:
	for band in get_children():
		remove_child(band)
		band.queue_free()
	var height := BAND_TOP_M - BAND_BOTTOM_M
	var middle := (BAND_TOP_M + BAND_BOTTOM_M) / 2
	for room in rooms:
		var slab := room.shell_bounds(SLAB)
		if slab.size == Vector3.ZERO:
			continue
		slab.position += room.position
		_add_band(Vector3(slab.size.x + RELIEF_M, height, RELIEF_M), Vector3(slab.get_center().x + RELIEF_M / 2, middle, slab.end.z + RELIEF_M / 2))
		_add_band(Vector3(RELIEF_M, height, slab.size.z), Vector3(slab.end.x + RELIEF_M / 2, middle, slab.get_center().z))


func _add_band(size: Vector3, centre: Vector3) -> void:
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = _material
	var band := MeshInstance3D.new()
	band.mesh = mesh
	band.position = centre
	add_child(band)
