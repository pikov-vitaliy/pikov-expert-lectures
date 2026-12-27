"""Широкая схема для слайда: узлы и связи из справочника, здесь только места. Разметка – та, которую понимает движок занятий."""
from html import escape

import scheme_svg
import schemes
from core import BuildError

WIDTH, GAP, DROP, HEAD, NOTE, STEP = 1152, 40, 46, 22, 18, 25
TALL = 448                                              # выше на слайд не помещается
KIND = {'plain': 'c-external', 'part': 'c-frontend', 'ok': 'c-backend', 'lic': 'c-database', 'hot': 'c-security', 'unk': 'c-messagebus'}


def text(cls, lines, x, y, size, weight):
    """Строка – отдельная надпись: так ширину каждой проверяет сборщик презентаций."""
    return ''.join(f'<text class="{cls}" x="{x:g}" y="{y + i * STEP:g}" font-size="{size}" font-weight="{weight}" text-anchor="middle">{escape(t)}</text>' for i, t in enumerate(lines))


def render(nodes, edges, place, name):
    """place: {узел: {col, row, cols, rows, kind}} – столбцы и строки с нуля."""
    if set(place) != set(nodes):
        raise BuildError(f'схема {name}: узлы текста и расположения разные: {", ".join(sorted(set(place) ^ set(nodes)))}')
    columns = max(p['col'] + p.get('cols', 1) for p in place.values())
    w = (WIDTH - 4 - GAP * (columns - 1)) / columns
    cells, tall = {}, {}
    for key, label in nodes.items():
        p = place[key]
        wide = w * p.get('cols', 1) + GAP * (p.get('cols', 1) - 1)
        head, _, note = label.partition('\n')
        try:
            c = {'x': 2 + p['col'] * (w + GAP), 'w': wide, 'head': scheme_svg.wrap(head, wide - 20, HEAD), 'note': scheme_svg.wrap(note, wide - 20, NOTE, False) if note else []}
        except scheme_svg.SchemeError as error:
            raise BuildError(f'схема {name}: {error}') from error
        c['block'] = STEP * (len(c['head']) + len(c['note'])) + (4 if note else 0)
        cells[key] = c
        if p.get('rows', 1) == 1:
            tall[p['row']] = max(tall.get(p['row'], 0), c['block'] + 30)
    last = max(p['row'] + p.get('rows', 1) for p in place.values())
    top = {r: 2 + sum(tall.get(k, 0) + DROP for k in range(r)) for r in range(last)}
    height = top[last - 1] + tall.get(last - 1, 0) + 2
    if height > TALL:
        raise BuildError(f'схема {name}: высота {height:g}, а на слайде есть {TALL}. Добавьте столбец или сократите подписи')
    for key, c in cells.items():
        p = place[key]
        end = p['row'] + p.get('rows', 1) - 1
        c['y'], c['h'] = top[p['row']], top[end] + tall[end] - top[p['row']]
    out = ['<defs><marker id="@@-0" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><polygon class="m-default" points="0 1 9 5 0 9"/></marker></defs>']
    marks = []
    for a, b, dashed, label in edges:
        points, (x, y) = scheme_svg.route(cells[a], cells[b], 0, False)
        out.append(f'<path class="{"a-dashed" if dashed else "a-default"}" stroke-width="2" d="M{"L".join(f"{px:g} {py:g}" for px, py in points)}" marker-end="url(#@@-0)"/>')
        if label:
            room = abs(points[-1][0] - points[0][0])
            if len(points) == 2 and points[0][1] == points[1][1] and schemes.width(label, NOTE, 'Manrope', False) > room - 8:
                raise BuildError(f'схема {name}: подпись «{label}» шире просвета {room:g} между «{nodes[a].partition(chr(10))[0]}» и «{nodes[b].partition(chr(10))[0]}». Раздвиньте узлы')
            marks.append(text('t-muted', [label], x, y + 6, NOTE, 600))
    for key, c in cells.items():
        y = c['y'] + (c['h'] - c['block']) / 2 + 19
        out.append(f'<g class="node"><rect class="{KIND[place[key].get("kind", "plain")]}" x="{c["x"]:g}" y="{c["y"]:g}" width="{c["w"]:g}" height="{c["h"]:g}" rx="5" stroke-width="2"/>'
                   + text('t-primary', c['head'], c['x'] + c['w'] / 2, y, HEAD, 700)
                   + (text('t-muted', c['note'], c['x'] + c['w'] / 2, y + STEP * len(c['head']) + 2, NOTE, 500) if c['note'] else '') + '</g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {height:g}" data-cut="{height:g}">{"".join(out + marks)}</svg>\n'


def matrix(data, name):
    """Чертёж главной таблицей: строка – источник, столбец – часть продукта. Данные те же, home-data.json."""
    parts, rows = data['parts'], [x for x in data['sources'] if x['id'] != 'all']
    left, right, head, step, size = 232, 104, 62, 64, 17
    wide = [schemes.width(p['name'], size, 'Manrope', True) + 14 for p in parts]
    spare = (WIDTH - 4 - left - right - sum(wide)) / len(wide)
    if spare < 0:
        raise BuildError(f'схема {name}: названия частей шире слайда на {-spare * len(wide):.0f}')
    at, x = [], 2 + left
    for w in wide:
        at.append(x + (w + spare) / 2)
        x += w + spare
    out = [text('t-primary', [p['name']], c, 34, size, 700) for p, c in zip(parts, at)]
    for i, row in enumerate(rows):
        y = head + i * step
        out.append(f'<rect class="c-external" x="2" y="{y}" width="{WIDTH - 4}" height="{step - 10}" rx="5" stroke-width="1"/>' + text('t-primary', [row['button']], 2 + left / 2, y + 34, 19, 700))
        for p, c in zip(parts, at):
            seen = p['n'] in row['sees']
            out.append(f'<circle class="{"c-backend" if seen else "c-external"}" cx="{c:g}" cy="{y + (step - 10) / 2:g}" r="{13 if seen else 4}" stroke-width="{4 if seen else 1}"/>')
        out.append(text('t-primary', [f'{len(row["sees"])} из {len(parts)}'], WIDTH - 2 - right / 2, y + 34, 19, 700))
    height = head + len(rows) * step
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {height}" data-cut="{height}">{"".join(out)}</svg>\n'
