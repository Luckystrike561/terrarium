"""Wall items: bookcases, pictures, boards, a clock, a screen, a sign and a shelf hung on the wall's room-side face."""

import math

from modelling.items import ItemSpec
from modelling.model import Model
from modelling.palette import SCREEN

INSET = 0.04
BOARD = 0.04
BOOK_COLORS = ("teal", "coral", "mustard", "navy", "cream", "sage", "purple", "blue", "red", "teal_dark", "orange", "pink")
BOOK_WIDTHS = (0.07, 0.083, 0.06, 0.08, 0.083, 0.075, 0.065, 0.083)
BOOK_HEIGHTS = (0.82, 0.94, 0.74, 0.9, 0.8, 0.97, 0.7, 0.88)
NOTE_COLORS = ("yellow", "pink", "teal_light", "orange", "sage", "coral")


class _Wall:
    """Solids placed by their distance off the wall plane, so a builder never deals in the wall's y."""

    def __init__(self, model: Model, spec: ItemSpec) -> None:
        self.model = model
        self.plane = -spec.depth / 2

    def slab(self, x0: float, x1: float, z0: float, z1: float, d0: float, d1: float, color: str) -> None:
        """A box from d0 to d1 off the wall, without the face against the wall when it touches it."""
        y0, y1 = self.plane - d1, self.plane - d0
        if d0 > 0:
            self.model.box((x0, y0, z0), (x1, y1, z1), color)
            return
        model = self.model
        model.quad(((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)), color)
        model.quad(((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)), color)
        model.quad(((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)), color)
        model.quad(((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)), color)

    def polygon(self, outline: list[tuple[float, float]], d0: float, d1: float, color: str) -> None:
        """A convex outline in (x, z), counter-clockwise seen from the front, extruded off the wall from d0 to d1."""
        front = self.plane - d1
        back = self.plane - d0
        count = len(outline)
        for k, (x, z) in enumerate(outline):
            nx, nz = outline[(k + 1) % count]
            self.model.quad(((x, back, z), (nx, back, nz), (nx, front, nz), (x, front, z)), color)
        cx = sum(x for x, _ in outline) / count
        cz = sum(z for _, z in outline) / count
        for k, (x, z) in enumerate(outline):
            nx, nz = outline[(k + 1) % count]
            self.model.triangle(((cx, front, cz), (x, front, z), (nx, front, nz)), color)

    def disc(self, cx: float, cz: float, radius: float, d0: float, d1: float, color: str, sides: int = 20) -> None:
        outline = [(cx + radius * math.cos(2 * math.pi * k / sides), cz + radius * math.sin(2 * math.pi * k / sides)) for k in range(sides)]
        self.polygon(outline, d0, d1, color)

    def bar(self, start: tuple[float, float], end: tuple[float, float], width: float, d0: float, d1: float, color: str) -> None:
        """A straight stroke between two (x, z) points."""
        dx, dz = end[0] - start[0], end[1] - start[1]
        length = math.hypot(dx, dz)
        nx, nz = -dz / length * width / 2, dx / length * width / 2
        corners = [
            (start[0] - nx, start[1] - nz),
            (end[0] - nx, end[1] - nz),
            (end[0] + nx, end[1] + nz),
            (start[0] + nx, start[1] + nz),
        ]
        self.polygon(corners, d0, d1, color)

    def y(self, d: float) -> float:
        return self.plane - d


def _frame(
    wall: _Wall, x0: float, x1: float, z0: float, z1: float, border: float, depth: float, frame_color: str, face_color: str
) -> float:
    """A framed panel with a recessed face, returning the distance off the wall of that face."""
    face = depth - 0.015
    wall.slab(x0, x1, z0, z0 + border, 0, depth, frame_color)
    wall.slab(x0, x1, z1 - border, z1, 0, depth, frame_color)
    wall.slab(x0, x0 + border, z0 + border, z1 - border, 0, depth, frame_color)
    wall.slab(x1 - border, x1, z0 + border, z1 - border, 0, depth, frame_color)
    wall.slab(x0 + border, x1 - border, z0 + border, z1 - border, 0, face, face_color)
    return face


def _plant(model: Model, x: float, y: float, z: float, scale: float = 1.0) -> None:
    """A potted shrub standing on z: terracotta pot, a squat ball of leaves and a lighter one on top."""
    model.frustum((x, y), z, z + 0.1 * scale, 0.055 * scale, 0.075 * scale, "terracotta", sides=8)
    model.sphere((x, y, z + 0.17 * scale), 0.09 * scale, "leaf", squash=0.85)
    model.sphere((x + 0.03 * scale, y, z + 0.25 * scale), 0.06 * scale, "leaf_dark", squash=0.9)


def _books(wall: _Wall, x0: float, x1: float, z: float, room: float, depth: float, shift: int) -> None:
    """Upright books side by side from x0 until the next would pass x1, in a row `room` tall.

    Only the faces the camera can see are built: a spine, a top, and the side of a book above its neighbour.
    """
    spans: list[tuple[float, float, float, str]] = []
    x = x0 + 0.02
    index = shift
    while True:
        width = BOOK_WIDTHS[index % len(BOOK_WIDTHS)]
        if x + width > x1 - 0.01:
            break
        height = (room - 0.04) * BOOK_HEIGHTS[(index * 3 + shift) % len(BOOK_HEIGHTS)]
        spans.append((x, x + width, z + height, BOOK_COLORS[(index * 5 + shift) % len(BOOK_COLORS)]))
        x += width + 0.004
        index += 1
    front, back = wall.y(depth), wall.y(0.05)
    for k, (left, right, top, color) in enumerate(spans):
        wall.model.quad(((left, front, z), (right, front, z), (right, front, top), (left, front, top)), color)
        wall.model.quad(((left, front, top), (right, front, top), (right, back, top), (left, back, top)), color)
        left_top = spans[k - 1][2] if k else z
        right_top = spans[k + 1][2] if k + 1 < len(spans) else z
        if top > right_top:
            wall.model.quad(((right, front, right_top), (right, back, right_top), (right, back, top), (right, front, top)), color)
        if top > left_top:
            wall.model.quad(((left, back, left_top), (left, front, left_top), (left, front, top), (left, back, top)), color)


def _lying_books(wall: _Wall, x0: float, x1: float, z: float, depth: float, shift: int) -> None:
    for level in range(3):
        top = z + 0.06 * (level + 1)
        inset = 0.02 * (level % 2)
        wall.slab(x0 + inset, x1 - inset, top - 0.06, top, 0.06, depth, BOOK_COLORS[(level * 4 + shift) % len(BOOK_COLORS)])


def _flat_back(model: Model, x0: float, x1: float, z0: float, z1: float, y: float) -> None:
    """A compartment's back as two triangles: mostly hidden behind books, so it skips the AO cells."""
    model.triangle(((x0, y, z0), (x1, y, z0), (x1, y, z1)), "wood_dark")
    model.triangle(((x0, y, z0), (x1, y, z1), (x0, y, z1)), "wood_dark")


def _bookcase(model: Model, spec: ItemSpec, top: float, rows: int, cabinet: bool, divided: bool) -> None:
    wall = _Wall(model, spec)
    half = spec.width / 2 - INSET
    depth = 0.34
    side = 0.05
    inner = half - side
    inner_top = top - BOARD - 0.01
    plinth = 0.07
    for sign in (-1, 1):
        wall.slab(min(sign * half, sign * inner), max(sign * half, sign * inner), 0.0, inner_top + 0.01, 0, depth, "wood")
    wall.slab(-inner, inner, 0.0, plinth, 0.02, depth - 0.02, "wood_dark")
    wall.slab(-half - 0.02, half + 0.02, top - BOARD - 0.01, top, 0, depth + 0.02, "wood")
    floor = plinth + BOARD
    row_height = (inner_top - floor - (rows - 1) * BOARD) / rows
    bottoms = [floor + row * (row_height + BOARD) for row in range(rows)]
    wall.slab(-inner, inner, plinth, floor, 0, depth, "wood")
    for row in range(1, rows):
        wall.slab(-inner, inner, bottoms[row] - BOARD, bottoms[row], 0, depth, "wood")
    if divided:
        wall.slab(-0.02, 0.02, floor, inner_top, 0, depth, "wood")
    halves = [(-inner, -0.02), (0.02, inner)] if divided else [(-inner, inner)]
    back = wall.y(0.03)
    for row, z in enumerate(bottoms):
        for x0, x1 in halves:
            _flat_back(model, x0, x1, z, z + row_height, back)
    for row, z in enumerate(bottoms):
        if cabinet and row == 0:
            for x0, x1 in halves:
                wall.slab(x0 + 0.02, x1 - 0.02, z + 0.02, z + row_height - 0.02, depth - 0.03, depth, "teal")
                handle_x = x1 - 0.1 if x0 < 0 else x0 + 0.1
                wall.slab(handle_x - 0.015, handle_x + 0.015, z + row_height * 0.4, z + row_height * 0.75, depth, depth + 0.025, "cream")
            continue
        for number, (x0, x1) in enumerate(halves):
            width = x1 - x0
            filled = (0.9, 0.62, 0.78, 0.5)[(row + number) % 4]
            split = x0 + width * filled
            _books(wall, x0, split, z, row_height, depth - 0.14, row + number * 3)
            if split < x1 - 0.2:
                if (row + number) % 2:
                    _lying_books(wall, split + 0.06, min(x1 - 0.05, split + 0.4), z, depth - 0.14, row)
                else:
                    _plant(model, split + (x1 - split) / 2, wall.y(0.17), z, 1.0 if row_height > 0.34 else 0.85)


def bookshelf(model: Model, spec: ItemSpec) -> None:
    _bookcase(model, spec, spec.height, 4, cabinet=False, divided=False)


def double_bookshelf(model: Model, spec: ItemSpec) -> None:
    crown = 0.24
    _bookcase(model, spec, spec.height - crown, 5, cabinet=True, divided=True)
    wall = _Wall(model, spec)
    top = spec.height - crown
    _plant(model, 0.55, wall.y(0.17), top, 0.78)
    wall.slab(-0.75, -0.2, top, top + 0.07, 0.05, 0.26, "teal")
    wall.slab(-0.7, -0.25, top + 0.07, top + 0.13, 0.06, 0.24, "cream")
    wall.slab(-0.68, -0.28, top + 0.13, spec.height, 0.07, 0.22, "coral")


def clock(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    radius = 0.34
    cx, cz = 0.0, spec.height - radius
    wall.disc(cx, cz, radius, 0, 0.06, "charcoal")
    wall.disc(cx, cz, radius - 0.04, 0.06, 0.075, "white")
    for hour in range(12):
        angle = math.pi / 2 - hour * math.pi / 6
        reach = 0.04 if hour % 3 == 0 else 0.022
        near = radius - 0.05 - reach
        far = radius - 0.05
        wall.bar(
            (cx + near * math.cos(angle), cz + near * math.sin(angle)),
            (cx + far * math.cos(angle), cz + far * math.sin(angle)),
            0.025 if hour % 3 == 0 else 0.015,
            0.075,
            0.088,
            "charcoal",
        )
    minute_angle = math.pi / 2 - math.radians(50)
    hour_angle = math.pi / 2 - math.radians(300)
    wall.bar((cx, cz), (cx + 0.2 * math.cos(hour_angle), cz + 0.2 * math.sin(hour_angle)), 0.035, 0.075, 0.095, "charcoal")
    wall.bar((cx, cz), (cx + 0.27 * math.cos(minute_angle), cz + 0.27 * math.sin(minute_angle)), 0.022, 0.095, 0.11, "charcoal")
    wall.bar((cx, cz), (cx, cz - 0.12), 0.012, 0.11, 0.122, "coral")
    wall.disc(cx, cz, 0.03, 0.095, 0.13, "coral", sides=10)


def small_painting(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    half = 0.36
    z0, z1 = spec.height - 2 * half, spec.height
    face = _frame(wall, -half, half, z0, z1, 0.05, 0.05, "wood", "teal")
    inner = half - 0.05
    zc = (z0 + z1) / 2
    zb = zc - inner
    wall.polygon([(inner, zb), (inner, zc + 0.02), (-0.05, zb)], face, face + 0.024, "coral")
    wall.polygon([(-0.2, zb), (-0.05, zb), (inner, zc + 0.02), (inner - 0.15, zc + 0.02)], face, face + 0.012, "mustard")
    wall.disc(-0.1, zc + 0.12, 0.09, face, face + 0.02, "cream", sides=14)


def small_painting_2(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    half = 0.36
    z0, z1 = spec.height - 2 * half, spec.height
    face = _frame(wall, -half, half, z0, z1, 0.05, 0.05, "charcoal", "cream")
    zc = (z0 + z1) / 2
    wall.disc(-0.1, zc + 0.08, 0.12, face, face + 0.012, "pink", sides=14)
    wall.disc(0.1, zc - 0.04, 0.1, face, face + 0.024, "mustard", sides=14)
    wall.slab(-0.2, 0.0, zc - 0.2, zc - 0.1, face, face + 0.012, "teal")
    wall.slab(0.12, 0.2, zc + 0.08, zc + 0.2, face, face + 0.012, "leaf")
    wall.bar((-0.2, zc - 0.02), (0.2, zc + 0.14), 0.025, face + 0.012, face + 0.02, "navy")


def large_painting(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    half = spec.width / 2 - INSET - 0.06
    z0, z1 = spec.height - 0.78, spec.height
    face = _frame(wall, -half, half, z0, z1, 0.05, 0.05, "wood_dark", "teal")
    inner = half - 0.05
    zb, zt = z0 + 0.05, z1 - 0.05
    wall.polygon([(inner, zb), (inner, zt - 0.1), (0.2, zb)], face, face + 0.024, "coral")
    wall.polygon([(0.0, zb), (0.2, zb), (inner, zt - 0.1), (inner - 0.2, zt - 0.1)], face, face + 0.012, "orange")
    wall.polygon([(-0.5, zb), (0.0, zb), (-0.25, zb + 0.28)], face, face + 0.012, "teal_light")
    wall.disc(-0.55, zt - 0.2, 0.15, face + 0.012, face + 0.03, "cream", sides=16)
    wall.polygon([(-inner, zb), (-0.5, zb), (-inner, zb + 0.22)], face, face + 0.024, "navy")


def whiteboard(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    half = spec.width / 2 - INSET - 0.03
    z0, z1 = spec.height - 0.95, spec.height
    face = _frame(wall, -half, half, z0, z1, 0.04, 0.05, "metal", "white")
    inner = half - 0.04
    top = z1 - 0.04
    heads = (("teal", -inner, -0.3), ("coral", -0.3, 0.3), ("mustard", 0.3, inner))
    for color, x0, x1 in heads:
        wall.slab(x0 + 0.02, x1 - 0.02, top - 0.07, top - 0.02, face, face + 0.012, color)
    wall.slab(-0.3 - 0.004, -0.3 + 0.004, z0 + 0.05, top - 0.1, face, face + 0.006, "light_grey")
    wall.slab(0.3 - 0.004, 0.3 + 0.004, z0 + 0.05, top - 0.1, face, face + 0.006, "light_grey")
    notes = (
        (-0.74, top - 0.26, "yellow"),
        (-0.74, top - 0.45, "pink"),
        (-0.52, top - 0.3, "teal_light"),
        (-0.1, top - 0.26, "orange"),
        (-0.1, top - 0.46, "yellow"),
        (0.12, top - 0.3, "pink"),
        (0.5, top - 0.26, "sage"),
        (0.72, top - 0.34, "yellow"),
    )
    for x, z, color in notes:
        wall.slab(x, x + 0.15, z, z + 0.15, face, face + 0.014, color)
    wall.bar((-0.7, z0 + 0.12), (-0.35, z0 + 0.17), 0.012, face, face + 0.008, "blue")
    wall.bar((0.35, z0 + 0.14), (0.85, z0 + 0.1), 0.012, face, face + 0.008, "red")
    wall.bar((0.4, z0 + 0.22), (0.7, z0 + 0.24), 0.012, face, face + 0.008, "blue")
    wall.slab(-0.55, 0.55, z0 - 0.025, z0 + 0.01, 0, 0.11, "metal")
    wall.slab(-0.55, 0.55, z0 - 0.025, z0 + 0.03, 0.1, 0.11, "metal")
    for x, color in ((-0.3, "blue"), (-0.2, "red"), (0.05, "leaf_dark")):
        wall.slab(x, x + 0.1, z0 + 0.01, z0 + 0.04, 0.03, 0.05, color)


def kanban_board(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    half = spec.width / 2 - INSET - 0.05
    z0, z1 = spec.height - 1.0, spec.height
    face = _frame(wall, -half, half, z0, z1, 0.05, 0.055, "charcoal", "cream")
    inner = half - 0.05
    top = z1 - 0.05
    columns = ("teal", "mustard", "coral", "leaf")
    span = 2 * inner / len(columns)
    for index, color in enumerate(columns):
        x0 = -inner + index * span
        wall.slab(x0 + 0.03, x0 + span - 0.03, top - 0.1, top - 0.03, face, face + 0.012, color)
        if index:
            wall.slab(x0 - 0.004, x0 + 0.004, z0 + 0.05, top, face, face + 0.006, "light_grey")
        count = (4, 3, 2, 3)[index]
        for slot in range(count):
            color_note = NOTE_COLORS[(index * 2 + slot) % len(NOTE_COLORS)]
            nx = x0 + 0.1 + (0.12 if slot % 2 else 0.0) * (1 if span > 0.6 else 0)
            nz = top - 0.3 - slot * 0.2
            wall.slab(nx, nx + 0.2, nz, nz + 0.16, face, face + 0.014, color_note)
            wall.slab(nx + 0.04, nx + 0.16, nz + 0.06, nz + 0.075, face + 0.014, face + 0.02, "charcoal")


def hanging_plant(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    top = spec.height
    arm_end = 0.26
    wall.slab(-0.05, 0.05, top - 0.38, top, 0, 0.03, "metal_dark")
    wall.slab(-0.04, 0.04, top - 0.04, top, 0, arm_end + 0.03, "metal_dark")
    wall.slab(-0.12, 0.12, top - 0.07, top - 0.04, arm_end - 0.03, arm_end + 0.03, "metal_dark")
    rim = top - 0.34
    for x in (-0.1, 0.1):
        wall.slab(x - 0.012, x + 0.012, rim, top - 0.04, arm_end - 0.012, arm_end + 0.012, "metal")
    y = wall.y(arm_end)
    model.frustum((0.0, y), rim - 0.26, rim, 0.07, 0.14, "terracotta", sides=10)
    model.cylinder((0.0, y), rim - 0.01, rim + 0.0, 0.145, "terracotta", sides=10)
    model.sphere((0.0, y, rim + 0.04), 0.14, "leaf", squash=0.7)
    model.sphere((-0.06, y - 0.02, rim + 0.1), 0.09, "leaf_dark", squash=0.8)
    model.sphere((0.07, y + 0.02, rim + 0.08), 0.08, "leaf", squash=0.8)
    vines = ((-0.12, -0.03, 0.5, "leaf"), (0.1, 0.04, 0.38, "leaf_dark"), (0.0, 0.1, 0.62, "leaf"), (-0.05, -0.1, 0.28, "leaf_dark"))
    for x, dy, length, color in vines:
        vine_y = y + dy
        bottom = rim - 0.1 - length
        model.box((x - 0.008, vine_y - 0.008, bottom), (x + 0.008, vine_y + 0.008, rim - 0.02), "leaf_dark")
        for step in range(int(length / 0.1)):
            z = bottom + step * 0.1 + 0.02
            sign = 1 if step % 2 else -1
            model.sphere((x + sign * 0.03, vine_y, z), 0.04, color, squash=0.8)
        model.sphere((x, vine_y, bottom), 0.045, color, squash=0.8)


def wall_tv(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    half = spec.width / 2 - INSET - 0.05
    z0, z1 = spec.height - 0.98, spec.height
    bezel = 0.035
    wall.slab(-half, half, z0, z1, 0, 0.05, "black")
    wall.slab(-half + bezel, half - bezel, z0 + bezel, z1 - bezel, 0.05, 0.058, SCREEN)
    wall.slab(-0.02, 0.02, z0 + 0.006, z0 + 0.024, 0.05, 0.056, "teal_light")


def cto_sign(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    half = 0.36
    z0, z1 = spec.height - 0.38, spec.height
    face = _frame(wall, -half, half, z0, z1, 0.035, 0.05, "metal", "navy")
    zc = (z0 + z1) / 2 + 0.02
    h, w, t = 0.15, 0.1, 0.028
    gap = 0.05
    start = -(3 * w + 2 * gap) / 2
    d0, d1 = face, face + 0.014
    x = start
    wall.slab(x, x + t, zc - h / 2, zc + h / 2, d0, d1, "cream")
    wall.slab(x, x + w, zc + h / 2 - t, zc + h / 2, d0, d1, "cream")
    wall.slab(x, x + w, zc - h / 2, zc - h / 2 + t, d0, d1, "cream")
    x += w + gap
    wall.slab(x, x + w, zc + h / 2 - t, zc + h / 2, d0, d1, "cream")
    wall.slab(x + w / 2 - t / 2, x + w / 2 + t / 2, zc - h / 2, zc + h / 2 - t, d0, d1, "cream")
    x += w + gap
    wall.slab(x, x + t, zc - h / 2, zc + h / 2, d0, d1, "cream")
    wall.slab(x + w - t, x + w, zc - h / 2, zc + h / 2, d0, d1, "cream")
    wall.slab(x, x + w, zc + h / 2 - t, zc + h / 2, d0, d1, "cream")
    wall.slab(x, x + w, zc - h / 2, zc - h / 2 + t, d0, d1, "cream")
    wall.slab(-0.14, 0.14, z0 + 0.06, z0 + 0.075, d0, d1, "coral")


def wall_shelf(model: Model, spec: ItemSpec) -> None:
    wall = _Wall(model, spec)
    half = spec.width / 2 - INSET - 0.06
    depth = 0.3
    board_top = spec.height - 0.334
    wall.slab(-half, half, board_top - 0.045, board_top, 0, depth, "wood")
    wall.slab(-half, half, board_top - 0.045, board_top - 0.035, depth - 0.01, depth, "wood_dark")
    for x in (-half + 0.08, half - 0.08):
        wall.slab(x - 0.015, x + 0.015, board_top - 0.17, board_top - 0.045, 0, 0.03, "metal_dark")
        wall.slab(x - 0.015, x + 0.015, board_top - 0.06, board_top - 0.045, 0, depth - 0.06, "metal_dark")
        wall.slab(x - 0.015, x + 0.015, board_top - 0.17, board_top - 0.06, 0.03, 0.06, "metal_dark")
    _plant(model, -0.22, wall.y(0.15), board_top, 1.1)
    wall.slab(0.0, 0.2, board_top, board_top + 0.05, 0.06, 0.24, "coral")
    wall.slab(0.01, 0.19, board_top + 0.05, board_top + 0.1, 0.07, 0.23, "teal")
    wall.slab(0.2, 0.26, board_top, board_top + 0.18, 0.06, 0.24, "mustard")
    model.cylinder((0.0, wall.y(0.17)), board_top + 0.1, board_top + 0.17, 0.035, "cream", sides=8)


BUILDERS = {
    "BOOKSHELF": bookshelf,
    "DOUBLE_BOOKSHELF": double_bookshelf,
    "CLOCK": clock,
    "SMALL_PAINTING": small_painting,
    "SMALL_PAINTING_2": small_painting_2,
    "LARGE_PAINTING": large_painting,
    "WHITEBOARD": whiteboard,
    "KANBAN_BOARD": kanban_board,
    "HANGING_PLANT": hanging_plant,
    "WALL_TV": wall_tv,
    "CTO_SIGN": cto_sign,
    "WALL_SHELF": wall_shelf,
}
