class_name MachineColour
extends RefCounted

## The colour that tells one machine's rooms of the 3D office from the next,
## on their plaques and along their plinths: one of direction B's accents,
## picked by a stable hash of the machine's name (FNV-1a over its UTF-8
## bytes, case folded), so a machine keeps its colour from one load, one
## server and one build to the next. The machines the operator already knows
## by name keep the colour chosen for each.

const ANCHORS: Dictionary[String, Color] = {
	"terrarium": Color8(0x4d, 0xc5, 0xb3), # the reception accent
	"omarchy": Color8(0xc9, 0x8e, 0x5d), # honey oak
	"work": Color8(0x62, 0x5b, 0xa8), # the violet binders
}
## The accents any other name hashes into: none of them close to the mint
## wall or the walnut floor, so a plinth stripe reads against both, and none
## as dark as the plaque's charcoal board.
const PALETTE: Array[Color] = [
	Color8(0x4d, 0xc5, 0xb3), # the reception accent
	Color8(0xc9, 0x8e, 0x5d), # honey oak
	Color8(0x62, 0x5b, 0xa8), # the violet binders
	Color8(0x3e, 0x67, 0xa6), # the blue binders
	Color8(0xa2, 0x3e, 0x39), # the accent chair's red
	Color8(0xa1, 0xa5, 0xcc), # the baseboard's lavender
	Color8(0xff, 0xe2, 0xa8), # the warm bulb
]
const FNV_OFFSET_BASIS := 0x811c9dc5
const FNV_PRIME := 0x01000193
const UINT32_MASK := 0xffffffff


static func of(machine_name: String) -> Color:
	var key := machine_name.strip_edges().to_lower()
	if ANCHORS.has(key):
		return ANCHORS[key]
	return PALETTE[fnv1a_of(key) % PALETTE.size()]


## The 32-bit FNV-1a hash of `text`'s UTF-8 bytes.
static func fnv1a_of(text: String) -> int:
	var value := FNV_OFFSET_BASIS
	for byte in text.to_utf8_buffer():
		value = ((value ^ byte) * FNV_PRIME) & UINT32_MASK
	return value
