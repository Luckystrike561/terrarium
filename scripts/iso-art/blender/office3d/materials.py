"""One flat, untextured material per colour: rough, without specular, so the
glTF carries a plain base colour that Godot draws with Lambert shading."""

from dataclasses import dataclass, field

import bpy


def srgb_to_linear(channel: float) -> float:
    if channel <= 0.04045:
        return channel / 12.92
    return ((channel + 0.055) / 1.055) ** 2.4


def linear_rgba(hex_color: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    digits = hex_color.lstrip("#")
    red, green, blue = (srgb_to_linear(int(digits[i : i + 2], 16) / 255) for i in (0, 2, 4))
    return red, green, blue, alpha


@dataclass
class Palette:
    """Colours are `#rrggbb`, or `#rrggbbaa` for a translucent one."""

    materials: dict[str, bpy.types.Material] = field(default_factory=dict)

    def material(self, color: str) -> bpy.types.Material:
        if color not in self.materials:
            self.materials[color] = _flat_material(color)
        return self.materials[color]


def _flat_material(color: str) -> bpy.types.Material:
    digits = color.lstrip("#")
    alpha = int(digits[6:8], 16) / 255 if len(digits) == 8 else 1.0
    material = bpy.data.materials.new(color)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = linear_rgba(digits[:6], 1.0)
    shader.inputs["Roughness"].default_value = 1.0
    shader.inputs["Metallic"].default_value = 0.0
    shader.inputs["Specular IOR Level"].default_value = 0.0
    if alpha < 1.0:
        shader.inputs["Alpha"].default_value = alpha
        material.surface_render_method = "BLENDED"
    return material
