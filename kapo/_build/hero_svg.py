"""Чертёж «Разобранный продукт»: десять деталей в изометрии с номерами позиций.

Каждая деталь – группа <g class="det k-…" data-n="N">. Видимая деталь закрашена, невидимая нарисована
пунктиром; этим управляют классы в home.css, геометрия от источника не зависит.
"""
import math

C30, S30 = math.cos(math.radians(30)), 0.5
OX, OY = 296, 362                       # куда попадает точка (0, 0, 0)
VIEW = (600, 588)


def pt(x, y, z):
    return OX + (x - y) * C30, OY + (x + y) * S30 - z


def path(points, close=True):
    return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in points) + ('Z' if close else '')


def box(x, y, z, dx, dy, dz):
    """Три видимые грани параллелепипеда: верх, левая (y – к зрителю влево), правая."""
    top = [pt(x, y, z + dz), pt(x + dx, y, z + dz), pt(x + dx, y + dy, z + dz), pt(x, y + dy, z + dz)]
    left = [pt(x, y + dy, z + dz), pt(x + dx, y + dy, z + dz), pt(x + dx, y + dy, z), pt(x, y + dy, z)]
    right = [pt(x + dx, y, z + dz), pt(x + dx, y + dy, z + dz), pt(x + dx, y + dy, z), pt(x + dx, y, z)]
    return (f'<path class="f1" d="{path(top)}"/><path class="f2" d="{path(left)}"/><path class="f3" d="{path(right)}"/>')


def cube(cx, cy, cz, dx, dy, dz):
    return box(cx - dx / 2, cy - dy / 2, cz, dx, dy, dz)


def ring(x, y, z, r, name='hole'):
    """Окружность в горизонтальной плоскости – эллипс."""
    cx, cy = pt(x, y, z)
    return f'<ellipse class="{name}" cx="{cx:.1f}" cy="{cy:.1f}" rx="{r * 1.2247:.1f}" ry="{r * 0.7071:.1f}"/>'


def tape(cx, cy, z, dx, dy, dz):
    """Полоса на коробке пакета."""
    a, b = cx - dx * 0.12, cx + dx * 0.12
    y0, y1 = cy - dy / 2, cy + dy / 2
    return (f'<path class="ln" d="{path([pt(a, y0, z + dz), pt(a, y1, z + dz), pt(a, y1, z + dz * .55), pt(b, y1, z + dz * .55), pt(b, y1, z + dz), pt(b, y0, z + dz)], False)}"/>')


def slab(x, y, z, dx, dy, dz, holes):
    return box(x, y, z, dx, dy, dz) + ''.join(ring(hx, hy, z + dz, 6) for hx, hy in holes)


def cylinder(cx, cy, z, r, h):
    x, y = pt(cx, cy, z)
    rx, ry = r * 1.2247, r * 0.7071
    return (f'<path class="f2" d="M{x - rx:.1f} {y - h:.1f}V{y:.1f}A{rx:.1f} {ry:.1f} 0 0 0 {x + rx:.1f} {y:.1f}V{y - h:.1f}Z"/>'
            f'<ellipse class="f1" cx="{x:.1f}" cy="{y - h:.1f}" rx="{rx:.1f}" ry="{ry:.1f}"/>')


def own(shape):
    return f'<g class="own">{shape}</g>'


def axis(points):
    return f'<path class="axis" d="{path([pt(*p) for p in points], False)}"/>'


def callout(n, target, shelf, side):
    """Полка-выноска: точка на детали, линия, полка и номер над ней."""
    tx, ty = target
    sx, sy = shelf
    end = sx + side * 36
    mid = (sx + end) / 2
    return (f'<g class="call" data-n="{n}"><path d="M{tx:.1f} {ty:.1f}L{sx:.1f} {sy:.1f}H{end:.1f}"/>'
            f'<circle cx="{tx:.1f}" cy="{ty:.1f}" r="3.2"/>'
            f'<text x="{mid:.1f}" y="{sy - 7:.1f}" text-anchor="middle">{n}</text></g>')


def draw(states):
    """states: {номер: состояние} – класс цвета детали. Порядок рисования – от дальних к ближним."""
    app_z = 214
    c = 105                                       # середина плит
    parts = {
        8: slab(0, 0, 0, 210, 210, 16, [(16, 16), (194, 16), (194, 194), (16, 194)]),
        6: slab(0, 0, 46, 210, 98, 16, [(194, 14), (194, 84)]),
        7: slab(0, 112, 46, 210, 98, 16, [(16, 196), (194, 196), (194, 126)]),
        5: slab(0, 0, 92, 210, 210, 16, [(16, 16), (194, 16), (194, 194), (16, 194)]),
        4: cube(c, c - 272, app_z + 12, 32, 32, 32) + tape(c, c - 272, app_z + 12, 32, 32, 32),
        3: cube(c, c - 202, app_z + 9, 42, 42, 40) + tape(c, c - 202, app_z + 9, 42, 42, 40),
        1: cube(c, c - 122, app_z + 6, 50, 50, 48) + tape(c, c - 122, app_z + 6, 50, 50, 48),
        2: cube(c - 122, c, app_z + 2, 54, 58, 52) + tape(c - 122, c, app_z + 2, 54, 58, 52),
        9: cylinder(c + 146, c, app_z + 54, 15, 32),
        10: box(c - 30, c + 104, app_z + 12, 60, 46, 4)
        + ''.join(f'<path class="ln" d="{path([pt(c - 20, c + 112 + i * 9, app_z + 16), pt(c + (20 if i % 2 == 0 else 8), c + 112 + i * 9, app_z + 16)], False)}"/>' for i in range(4)),
    }
    body = own(cube(c, c, app_z, 92, 92, 54))
    module = own(cube(c + 146, c, app_z, 58, 58, 40) + ring(c + 146, c, app_z + 40, 17, 'hole'))

    def det(n):
        return f'<g class="det k-{states[n]}" data-n="{n}">{parts[n]}</g>'
    out = [det(8), det(6), det(7), det(5),
           axis([(c, c, 108), (c, c, app_z)]),
           axis([(c, c - 290, app_z + 26), (c, c - 46, app_z + 26)]), axis([(c - 160, c, app_z + 26), (c - 46, c, app_z + 26)]),
           det(4), det(3), det(1), det(2), body,
           axis([(c + 46, c, app_z + 20), (c + 117, c, app_z + 20)]), axis([(c, c + 46, app_z + 16), (c, c + 104, app_z + 16)]),
           module, axis([(c + 146, c, app_z + 40), (c + 146, c, app_z + 102)]), det(9), det(10)]
    p = lambda x, y, z: pt(x, y, z)
    calls = [
        callout(1, p(c + 6, c - 122, app_z + 54), (292, 56), -1),
        callout(3, p(c + 4, c - 202, app_z + 49), (400, 34), -1),
        callout(4, p(c + 16, c - 268, app_z + 22), (556, 138), 1),
        callout(2, p(c - 132, c + 10, app_z + 54), (92, 112), -1),
        callout(10, p(c - 14, c + 142, app_z + 16), (84, 200), -1),
        callout(9, p(c + 150, c, app_z + 70), (500, 196), 1),
        callout(5, p(210, 40, 100), (548, 292), 1),
        callout(6, p(210, 40, 54), (548, 346), 1),
        callout(7, p(30, 210, 54), (52, 420), -1),
        callout(8, p(210, 90, 8), (548, 462), 1),
    ]
    return (f'<svg id="unit" viewBox="0 0 {VIEW[0]} {VIEW[1]}" role="img" aria-labelledby="unit-t">'
            '<title id="unit-t">Разобранное изделие catalog-training: четыре пакета npm, четыре пакета образа, статическая библиотека в собственном модуле и скопированный файл. Состав перечислен в спецификации рядом.</title>'
            '<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7"/><path d="M0 0V7"/></pattern></defs>'
            + ''.join(out) + ''.join(calls) + '</svg>')
