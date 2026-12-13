"""One flat, untextured material per colour: rough, without specular, so the
glTF carries a plain base colour that Godot draws with Lambert shading. A
glowing colour (a screen that is on, a lit lamp) emits its colour over a
black base, so light never brightens it past itself, and a baked lightmap is
the one texture a material may carry."""

from dataclasses import dataclass, field

import bpy

GLOW_PREFIX = "glow:"


def srgb_to_linear(channel: float) -> float:
    if channel <= 0.04045:
        return channel / 12.92
    return ((channel + 0.055) / 1.055) ** 2.4


def linear_rgba(hex_color: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    digits = hex_color.lstrip("#")
    red, green, blue = (srgb_to_linear(int(digits[i : i + 2], 16) / 255) for i in (0, 2, 4))
    return red, green, blue, alpha


def glowing(color: str) -> str:
    """The colour as a part that emits it."""
    return GLOW_PREFIX + color


@dataclass
class Palette:
    """Colours are `#rrggbb`, `#rrggbbaa` for a translucent one, or `glowing(colour)`."""

    materials: dict[str, bpy.types.Material] = field(default_factory=dict)

    def material(self, color: str) -> bpy.types.Material:
        if color not in self.materials:
            self.materials[color] = _flat_material(color)
        return self.materials[color]


def lightmapped_material(name: str, image: bpy.types.Image, *, blended: bool) -> bpy.types.Material:
    """A material whose colour is the image's, filtered linearly. A `blended`
    one takes its alpha from the image too."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = nodes["Principled BSDF"]
    _make_rough(shader)
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    texture.interpolation = "Linear"
    texture.extension = "EXTEND"
    material.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    if blended:
        material.node_tree.links.new(texture.outputs["Alpha"], shader.inputs["Alpha"])
        material.surface_render_method = "BLENDED"
    nodes.active = texture
    return material


def _flat_material(color: str) -> bpy.types.Material:
    is_glowing = color.startswith(GLOW_PREFIX)
    digits = color.removeprefix(GLOW_PREFIX).lstrip("#")
    alpha = int(digits[6:8], 16) / 255 if len(digits) == 8 else 1.0
    material = bpy.data.materials.new(color)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    _make_rough(shader)
    if is_glowing:
        shader.inputs["Base Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        shader.inputs["Emission Color"].default_value = linear_rgba(digits[:6], 1.0)
        shader.inputs["Emission Strength"].default_value = 1.0
    else:
        shader.inputs["Base Color"].default_value = linear_rgba(digits[:6], 1.0)
    if alpha < 1.0:
        shader.inputs["Alpha"].default_value = alpha
        material.surface_render_method = "BLENDED"
    return material


def _make_rough(shader: bpy.types.Node) -> None:
    shader.inputs["Roughness"].default_value = 1.0
    shader.inputs["Metallic"].default_value = 0.0
    shader.inputs["Specular IOR Level"].default_value = 0.0
