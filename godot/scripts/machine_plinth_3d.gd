class_name MachinePlinth3D
extends Node3D

## A band in the machine's colour round the plinth a machine room stands on:
## along the two faces of its slab the camera sees, toward +row and toward
## +col, standing RELIEF_M off them. It tells one machine's rooms from
## another's wherever the plaques are out of the frame.

## The band's top and bottom, on the 0.25 m slab under the floor's top at 0.
const BAND_TOP_M := -0.05
const BAND_BOTTOM_M := -0.21
const RELIEF_M := 0.01

var colour := Color.WHITE:
	set(value):
		colour = value
		_material.albedo_color = value

var _material := MachinePlaque3D.matte(Color.WHITE)


func _init() -> void:
	name = "Plinth"


## Bands round `slab`, the room's slab in its own space.
func cover(slab: AABB) -> void:
	var height := BAND_TOP_M - BAND_BOTTOM_M
	var middle := (BAND_TOP_M + BAND_BOTTOM_M) / 2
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
