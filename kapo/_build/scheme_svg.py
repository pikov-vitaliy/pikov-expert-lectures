"""Схемы справочника: узкие вертикальные SVG, которые читаются и на экране 390 px.

Подписи и связи берутся из текста заметки (блок mermaid или canvas), здесь задано только расположение.
Цвета – через var(--…) с запасным значением: вставленная в страницу схема следует теме сайта,
открытая отдельным файлом или через <img> остаётся светлым листом.
"""
import hashlib
import html
import json
import re

from shared import Block, pieces

COL, GAP, PAD, FONT = 208, 42, 6, 19
NOTE, LABEL = 18, 18               # на телефоне схема сжимается до 0,74: подписи остаются не мельче 13 px
WIDTH = PAD * 2 + COL * 2 + GAP
SIDE = 166                      # узел сбоку на несколько рядов
WIDE = 312                      # узел по центру: края перекрывают середины обеих колонок
INK = {
    'paper': 'var(--paper,#fbfdfd)', 'sunk': 'var(--sunk,#dde6e9)', 'ink': 'var(--ink,#0f242b)',
    'ink2': 'var(--ink-2,#36505a)', 'line': 'var(--line-2,#8ba0a7)',
}
KIND = {
    'plain': (INK['sunk'], INK['line']),
    'part': ('var(--part-tint,#d5e9ed)', 'var(--part,#0a5f73)'),
    'hot': ('var(--hot-tint,#fae3dc)', 'var(--hot,#a8331a)'),
    'unk': ('var(--unk-tint,#f7ebcb)', 'var(--unk,#6f5000)'),
    'ok': ('var(--ok-tint,#d9efe3)', 'var(--ok,#17633f)'),
}


class SchemeError(ValueError):
    """Текст схемы и её расположение не сходятся."""


def text_sha(text):
    """Хеш текста схемы: переводы строк LF, без пустых краёв."""
    return hashlib.sha256(text.replace('\r\n', '\n').strip().encode('utf-8')).hexdigest()


def path_id(path):
    return hashlib.sha256(path.encode('utf-8')).hexdigest()[:12]


def mermaid_blocks(note, name):
    return [p.code for p in pieces(note.replace('\r\n', '\n'), name) if isinstance(p, Block) and p.language == 'mermaid']


def parse_mermaid(text):
    """Узлы {id: подпись} и связи [(откуда, куда, пунктир, подпись)]. Незнакомая строка – ошибка."""
    nodes, edges = {}, []
    lines = [x.strip() for x in text.replace('\r\n', '\n').strip().split('\n') if x.strip()]
    if not lines or not re.fullmatch(r'(flowchart|graph) (LR|TB|TD)', lines[0]):
        raise SchemeError('первая строка схемы не «flowchart LR»: ' + (lines[0] if lines else 'пусто'))
    end = r'([A-Za-z]\w*)(?:\[([^\]]+)\])?'
    for line in lines[1:]:
        m = re.fullmatch(end + r'\s*(-->|-\.->)\s*' + end, line)
        if not m:
            raise SchemeError('строка схемы не разобрана: ' + line)
        a, a_label, arrow, b, b_label = m.groups()
        for key, label in ((a, a_label), (b, b_label)):
            if label:
                nodes[key] = label.strip()
        edges.append((a, b, arrow == '-.->', ''))
    lost = {k for e in edges for k in e[:2]} - set(nodes)
    if lost:
        raise SchemeError('у узлов нет подписи: ' + ', '.join(sorted(lost)))
    return nodes, edges


def parse_canvas(text):
    """Узел canvas: заголовок «### …» и текст под ним."""
    data = json.loads(text)
    nodes = {}
    for n in data['nodes']:
        head, _, rest = n['text'].partition('\n')
        nodes[n['id']] = head.lstrip('# ').strip() + '\n' + ' '.join(rest.split())
    return nodes, [(e['fromNode'], e['toNode'], False, e.get('label', '')) for e in data['edges']]


def wrap(text, width_px, size=FONT, bold=True):
    """Перенос по словам. Слово шире узла – ошибка: рвать его посередине нельзя."""
    limit = int(width_px / (size * (0.60 if bold else 0.56)))
    lines = ['']
    for word in text.split():
        if len(word) > limit:
            raise SchemeError(f'слово «{word}» не помещается в узел ({limit} знаков)')
        joined = (lines[-1] + ' ' + word).strip()
        if len(joined) <= limit:
            lines[-1] = joined
        else:
            lines.append(word)
    return lines


def render(nodes, edges, layout, uid, title):
    """layout: {'nodes': {id: {row, col: 0|1|'mid'|'left'|'right', kind}}, 'gutter': bool, 'rows': …}"""
    place = layout['nodes']
    if set(place) != set(nodes):
        raise SchemeError('узлы текста и расположения разные: ' + ', '.join(sorted(set(place) ^ set(nodes))))
    shift = 14 if layout.get('gutter') else 0
    width = WIDTH + shift
    spots = {0: (PAD, COL), 1: (PAD + COL + GAP, COL), 'mid': ((WIDTH - WIDE) / 2, WIDE),
             'left': (PAD, SIDE), 'right': (PAD + SIDE + 90, WIDTH - PAD * 2 - SIDE - 90)}
    cells = {}
    for key, label in nodes.items():
        x, w = spots[place[key]['col']]
        head, _, note = label.partition('\n')
        cells[key] = {'x': x + shift, 'w': w, 'head': wrap(head, w - 24), 'note': wrap(note, w - 20, NOTE, False) if note else [],
                      'row': place[key]['row'], 'over': place[key].get('over'), 'kind': place[key].get('kind', 'plain')}
        cells[key]['h'] = 26 + 23 * len(cells[key]['head']) + (4 + 23 * len(cells[key]['note']) if note else 0)
    rows, y = {}, PAD
    for r in range(max(c['row'] for c in cells.values()) + 1):
        tall = max((c['h'] for c in cells.values() if c['row'] == r and c['over'] is None), default=0)
        rows[r] = (y, tall)
        y += tall + 38
    for key, c in cells.items():
        top, tall = rows[c['row']]
        if c['over'] is not None:
            last = rows[c['over']]
            c['y'], c['h'] = top, last[0] + last[1] - top
        else:
            c['y'], c['h'] = top, tall
    height = y - 38 + PAD
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
           f'role="img" aria-labelledby="t{uid}"><title id="t{uid}">{html.escape(title)}</title>',
           f'<defs><marker id="a{uid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">'
           f'<path d="M0 0.8 9.5 5 0 9.2z" fill="{INK["ink2"]}"/></marker></defs>',
           f'<rect x=".5" y=".5" width="{width - 1}" height="{height - 1}" fill="{INK["paper"]}" stroke="{INK["line"]}"/>']
    labels = []
    for a, b, dashed, label in edges:
        points, at = route(cells[a], cells[b], shift, a + '>' + b in layout.get('around', []))
        d = 'M' + 'L'.join(f'{x:g} {y:g}' for x, y in points)
        out.append(f'<path class="edge" d="{d}" fill="none" stroke="{INK["ink2"]}" stroke-width="1.8"'
                   + (' stroke-dasharray="6 5"' if dashed else '') + f' marker-end="url(#a{uid})"/>')
        if label:
            labels.append((at, label))
    for key, c in cells.items():
        fill, stroke = KIND[c['kind']]
        out.append(f'<g class="node" data-id="{html.escape(key)}"><rect x="{c["x"]:g}" y="{c["y"]:g}" width="{c["w"]:g}" height="{c["h"]:g}" rx="3" fill="{fill}" stroke="{stroke}" stroke-width="1.6"/>')
        block = 23 * len(c['head']) + (4 + 23 * len(c['note']) if c['note'] else 0)
        ty = c['y'] + (c['h'] - block) / 2 + 18
        out.append(lines_svg('head', c['head'], c['x'] + c['w'] / 2, ty, 23, FONT, 700, INK['ink']))
        if c['note']:
            out.append(lines_svg('note', c['note'], c['x'] + c['w'] / 2, ty + 23 * len(c['head']) + 3, 23, NOTE, 500, INK['ink2']))
        out.append('</g>')
    for (x, y), label in labels:
        w = len(label) * 9.4 + 8
        out.append(f'<rect x="{x - w / 2:g}" y="{y - 12:g}" width="{w:g}" height="22" fill="{INK["paper"]}"/>'
                   f'<text class="edge-label" x="{x:g}" y="{y + 5:g}" text-anchor="middle" font-family="Manrope,\'Segoe UI\',Arial,sans-serif" font-size="{LABEL}" font-weight="600" fill="{INK["ink2"]}">{html.escape(label)}</text>')
    return ''.join(out) + '</svg>\n'


def lines_svg(name, lines, x, y, step, size, weight, fill):
    spans = ''.join(f'<tspan x="{x:g}" y="{y + i * step:g}">{html.escape(t)}{" " if i < len(lines) - 1 else ""}</tspan>' for i, t in enumerate(lines))
    return (f'<text class="{name}" text-anchor="middle" font-family="Manrope,\'Segoe UI\',Arial,sans-serif" '
            f'font-size="{size}" font-weight="{weight}" fill="{fill}">{spans}</text>')


def route(a, b, shift, around):
    """Ломаная от края к краю и точка для подписи."""
    mid = lambda c: (c['x'] + c['w'] / 2, c['y'] + c['h'] / 2)
    (ax, ay), (bx, by) = mid(a), mid(b)
    if around:                                         # обход слева, мимо соседнего узла
        x = 10
        return [(a['x'], ay), (x, ay), (x, by), (b['x'] - 1, by)], (x, (ay + by) / 2)
    top, bottom = max(a['y'], b['y']), min(a['y'] + a['h'], b['y'] + b['h'])
    if bottom > top:                                   # узлы рядом
        y = (top + bottom) / 2
        x1, x2 = (a['x'] + a['w'], b['x'] - 1) if ax < bx else (a['x'], b['x'] + b['w'] + 1)
        return [(x1, y), (x2, y)], ((x1 + x2) / 2, y - 13)
    left, right = max(a['x'], b['x']), min(a['x'] + a['w'], b['x'] + b['w'])
    down = ay < by
    y1, y2 = (a['y'] + a['h'], b['y'] - 1) if down else (a['y'], b['y'] + b['h'] + 1)
    if right > left:                                   # узлы один под другим
        x = ax if a['w'] <= b['w'] else bx
        return [(x, y1), (x, y2)], (x + 45, (y1 + y2) / 2 - 2)
    side = b['x'] - 1 if ax < bx else b['x'] + b['w'] + 1   # вверх или вниз, потом вбок
    return [(ax, y1), (ax, by), (side, by)], ((ax + side) / 2, by - 13)
