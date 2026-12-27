"""Схемы: из файла Archify – лёгкий SVG в цветах сайта, который вставляется прямо в страницу.

Из исходного файла берутся только рамки, линии и подписи. Шрифты, сценарии и цвета сайт подставляет сам,
поэтому одна картинка работает в обеих темах. Подписи увеличиваются до размера, который помещается в рамку:
ширина считается по метрикам шрифта сайта, а не на глаз.
"""
import re
import xml.etree.ElementTree as ET
from pathlib import Path

from core import BuildError

KEEP = {'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'd', 'points', 'class', 'fill', 'stroke', 'stroke-width',
        'stroke-linecap', 'stroke-linejoin', 'font-size', 'font-weight', 'text-anchor', 'marker-start', 'marker-end', 'transform',
        'markerWidth', 'markerHeight', 'refX', 'refY', 'orient', 'markerUnits', 'viewBox', 'dx', 'dy', 'opacity', 'id'}
TAGS = {'g', 'rect', 'text', 'tspan', 'path', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'marker', 'defs'}
MAIN, SUB, PILL, LEGEND = (11, 14.2), (9, 11.6), (8, 9.8), (10, 11.6)
_font = {}


def advances(path):
    if path not in _font:
        from fontTools.ttLib import TTFont
        f = TTFont(path)
        cmap, hmtx, em = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm
        _font[path] = ({c: hmtx[g][0] / em for c, g in cmap.items()}, .6)
    return _font[path]


def width(text, size, font, bold):
    table, other = advances(font)
    return sum(table.get(ord(c), other) for c in text) * size * (1.055 if bold else 1.01)


def size(svg):
    m = re.search(r'viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"', svg)
    if not m:
        raise BuildError('у схемы нет viewBox')
    return float(m.group(1)), float(m.group(2))


def words(el):
    return ''.join(el.itertext()).strip()


def light(raw, name, font):
    """Исходный SVG → короткий SVG. Возвращает (разметка, ширина, высота, высота без легенды)."""
    m = re.search(r'<svg\b[^>]*viewBox="0 0 ([\d.]+) ([\d.]+)"', raw)
    if not m:
        raise BuildError(f'схема {name}: в файле нет viewBox="0 0 …"')
    w, h = map(float, m.groups())
    body = re.sub(r'<metadata\b.*?</metadata>|<style\b.*?</style>|<!--.*?-->', '', raw[m.start():], flags=re.S)
    try:
        root = ET.fromstring(body)
    except ET.ParseError as err:
        raise BuildError(f'схема {name}: файл не читается как SVG ({err})') from err
    legend = [e for e in root.iter() if 'data-legend' in e.attrib]
    cut = h
    if legend:
        head = next(iter(legend[0].iter(NS + 'text')), None)
        if head is not None:
            cut = float(head.get('y')) - 22
    box = {}
    for g in root.iter(NS + 'g'):
        kids = list(g)
        rects = [k for k in kids if k.tag == NS + 'rect']
        for t in kids:
            if t.tag != NS + 'text':
                continue
            room = float(t.get('data-card-width') or 0)
            if not room and rects and 'c-pill' in rects[0].get('class', ''):
                room = float(rects[0].get('width')) - 7
            if not room and 'data-legend-width' in g.attrib:
                room = float(g.get('data-legend-width')) - 16
            box[t] = room
    sizes = {}
    for t, room in box.items():
        base = float(t.get('font-size', 11))
        lines = [words(s) for s in t.findall(NS + 'tspan')] or [words(t)]
        long = max(lines, key=lambda s: width(s, 1, font, False))
        if not room or not long:
            continue
        kind = MAIN if base >= 11 and 'data-legend-width' not in str(t.attrib) and 't-primary' in t.get('class', '') else PILL if base <= 8 else LEGEND if base == 10 else SUB
        fit = room / width(long, 1, font, kind is MAIN)
        sizes[t] = (kind, min(kind[1], fit), base)
    for kind in (MAIN, SUB, PILL, LEGEND):
        fits = sorted(v[1] for v in sizes.values() if v[0] is kind)
        if not fits:
            continue
        common = fits[len(fits) // 8]
        for t, (k, fit, base) in sizes.items():
            if k is kind:
                t.set('font-size', f'{max(min(common, fit), base * .92):.1f}')
    out = []
    ids = {}

    def value(k, v):
        if k in ('marker-start', 'marker-end'):
            return re.sub(r'url\(#([\w-]+)\)', lambda x: f'url(#@@-{ids.setdefault(x.group(1), len(ids))})', v)
        return v

    def put(e):
        tag = e.tag.replace(NS, '')
        if tag not in TAGS or e.get('fill') == 'url(#grid)':
            return
        if tag == 'rect' and not e.get('class') and float(e.get('width', '0').rstrip('%')) >= w:
            return  # подложка листа: фон даёт страница
        a = {k: value(k, v) for k, v in e.attrib.items() if k in KEEP}
        if tag == 'marker':
            a['id'] = f"@@-{ids.setdefault(a['id'], len(ids))}"
        elif 'id' in a:
            del a['id']
        if a.get('stroke') == 'var(--mask)':
            del a['stroke']
            a['class'] = (a.get('class', '') + ' halo').strip()
        if 'data-legend' in e.attrib:
            a['class'] = 'legend'
        if 'data-node-id' in e.attrib:
            a['class'] = (a.get('class', '') + ' node').strip()
        kids = [k for k in e]
        inner = len(out)
        attrs = ''.join(f' {k}="{esc(v)}"' for k, v in a.items())
        plain = tag == 'g' and not attrs
        if not plain:
            out.append(f'<{tag}{attrs}>')
        start = len(out)
        if tag in ('text', 'tspan') and e.text and e.text.strip():
            out.append(esc(e.text.strip() if not kids else e.text))
        for k in kids:
            put(k)
            if tag in ('text', 'tspan') and k.tail and k.tail.strip():
                out.append(esc(k.tail))
        if plain:
            return
        if len(out) == start and tag in ('g', 'text', 'tspan', 'defs'):
            del out[inner:]
        elif len(out) == start:
            out[-1] = out[-1][:-1] + '/>'
        else:
            out.append(f'</{tag}>')

    for e in root:
        put(e)
    text = ''.join(out)
    used = set(re.findall(r'url\(#(@@-\d+)\)', text))
    text = re.sub(r'<marker[^>]*id="(@@-\d+)"[^>]*>.*?</marker>', lambda x: x.group(0) if x.group(1) in used else '', text)
    return clean(text, name), w, h, cut


NS = '{http://www.w3.org/2000/svg}'
# всё, что бывает в готовой схеме: она попадает прямо в страницу, поэтому незнакомое не пропускается
ALLOWED = {tag: set(attrs.split()) for tag, attrs in {
    'svg': 'viewBox data-cut', 'defs': '', 'marker': 'id markerWidth markerHeight refX refY orient markerUnits viewBox', 'polygon': 'points class', 'circle': 'cx cy r class stroke-width',
    'rect': 'x y width height rx class stroke-width', 'path': 'd fill stroke-width stroke-linecap stroke-linejoin class marker-start marker-end', 'g': 'class transform',
    'text': 'x y class font-size font-weight text-anchor', 'tspan': 'x y dy'}.items()}
VALUES = {'fill': 'none', 'id': r'@@-\d+', 'marker-start': r'url\(#@@-\d+\)', 'marker-end': r'url\(#@@-\d+\)'}


def clean(text, name):
    """Схему рисуют цвета сайта: своих цветов, стилей, адресов и сценариев в ней нет, у каждой линии есть наконечник."""
    def alien(what):
        return BuildError(f'схема {name}: чужие стили или разметка: {what}. Цвета задают только классы сайта, список разрешённого – ALLOWED в schemes.py')
    if re.search('<[!?]', text):
        raise alien('комментарий или служебная вставка')
    try:
        parts = list(ET.fromstring(f'<x>{text}</x>').iter())[1:]
    except ET.ParseError as err:
        raise BuildError(f'схема {name}: разметка не читается ({err})') from None
    for el in parts:
        tag = el.tag.replace(NS, '')
        if tag not in ALLOWED:
            raise alien(f'<{tag}>')
        for k, v in el.attrib.items():
            if k not in ALLOWED[tag] or not re.fullmatch(VALUES.get(k, r'[\w\s.,()+-]*'), v):
                raise alien(f'<{tag} {k}="{v}">')
    lost = {el.get(k)[5:-1] for el in parts for k in ('marker-start', 'marker-end') if el.get(k)} - {el.get('id') for el in parts}
    if lost:
        raise BuildError(f'схема {name}: у линий нет наконечников: {len(lost)}')
    return text


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def convert(src, dst, font):
    text, w, h, cut = light(Path(src).read_text(encoding='utf-8'), Path(dst).stem, str(font))
    Path(dst).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" data-cut="{cut:g}">{text}</svg>\n', encoding='utf-8', newline='\n')
    return w, h, cut


def inline(svg, uid, label=None, cls='sc', crop=False):
    """Разметка для страницы: свои номера наконечников, подпись для чтения с экрана, по желанию без легенды."""
    clean(svg, uid)
    m = re.match(r'<svg xmlns="[^"]+" viewBox="0 0 ([\d.]+) ([\d.]+)" data-cut="([\d.]+)">(.*)</svg>\s*$', svg, re.S)
    if not m:
        raise BuildError(f'схема {uid}: файл собран не schemes.py')
    w, h, cut, body = float(m.group(1)), float(m.group(2)), float(m.group(3)), m.group(4)
    if crop:
        h, body = cut, re.sub(r'<g class="legend">.*?</g>(?=</|<g|$)', '', body, flags=re.S) if '<g class="legend">' in body else body
    name = f' role="img" aria-label="{esc(label)}"' if label else ' aria-hidden="true"'
    return f'<svg class="{cls}" viewBox="0 0 {w:g} {h:g}" style="--w:{w:g};--h:{h:g}"{name}>{body.replace("@@", uid)}</svg>'
