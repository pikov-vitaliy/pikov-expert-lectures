"""Презентации занятий для PowerPoint: files/lesson-1.pptx … lesson-4.pptx.

  python -X utf8 make_pptx.py               собрать все четыре и сохранить их в PowerPoint
  python -X utf8 make_pptx.py 3             только занятие 3
  python -X utf8 make_pptx.py --no-office   без PowerPoint: файл – как его записала библиотека
  python -X utf8 make_pptx.py --out ПАПКА   записать не в files, а в другую папку

Содержание берётся из _src при каждом запуске: lessons, schemes, data/sources.json и data/route.json
(пример «Щита» на слайдах процессов, порядок процессов на обложке). Здесь описан только вид.
Все размеры – в пунктах, лист 960 × 540.

Коды выхода: 0 – готово, 2 – неверный вызов, 3 – собрать не удалось.
"""
import argparse
import copy
import datetime
import io
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import schemes
from core import ROOT, SRC, BuildError, Sources, load, nbsp, read_json, read_text
from fontTools.ttLib import TTFont
from lxml import etree
from pptx import Presentation
from pptx.opc.constants import CONTENT_TYPE as CT, RELATIONSHIP_TYPE as RT
from pptx.opc.packuri import PackURI
from pptx.oxml import parse_xml
from pptx.parts.slide import SlideLayoutPart
from pptx.util import Pt

AUTHOR = 'Виталий Пиков'
SUBJECT = 'Сертификация процессов безопасной разработки по приказу ФСТЭК России № 240'
PAGE_W, PAGE_H = 960, 540
LEFT, WIDE = 48, 864                    # поля: полоса содержания одна на всех слайдах
TITLE_Y, TITLE_H = 55, 64
TOP, BOTTOM = 136, 486                  # место содержания под заголовком
GAP = 14
TIGHT = .9                              # у заголовков строки плотнее
SMALL = 14                              # меньше нельзя нигде, кроме источников и номера
LINE = 1.2                              # высота строки Arial в долях кегля
SCHEME_MIN = 12.1                       # мельче на схеме нельзя, в пунктах на слайде
SCHEME_PX = 3200                        # ширина картинки схемы

NS = ('xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"')
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
P = '{http://schemas.openxmlformats.org/presentationml/2006/main}'

# Цвета сайта – в теме файла; на слайдах только их роли.
THEME = dict(dk1='14213A', lt1='FFFFFF', dk2='3F4C66', lt2='EEF1EE', accent1='3B3FB6', accent2='166A40', accent3='B3281A',
             accent4='7D5200', accent5='0A6580', accent6='9FABAC', hlink='3438A6', folHlink='586480')
INK, INK2, PAPER, SOFT, BLUE, GREEN, RED, AMBER, RULE = 'tx1', 'tx2', 'bg1', 'bg2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent6'
QUIET = 'tx2/75/25'                     # подписи: шапка, источники


def tint(role):
    return role + {'accent2': '/12/88/50', 'accent4': '/12/88/75'}.get(role, '/12/88')


def color(c):
    """Роль цвета → XML. «accent1/12/88/50» – осветлённый: доля яркости, прибавка и, если нужна, доля насыщенности."""
    name, *mod = c.split('/')
    inner = f'<a:lumMod val="{int(mod[0]) * 1000}"/><a:lumOff val="{int(mod[1]) * 1000}"/>' if mod else ''
    inner = (f'<a:satMod val="{int(mod[2]) * 1000}"/>' if len(mod) > 2 else '') + inner
    return f'<a:solidFill><a:schemeClr val="{name}">{inner}</a:schemeClr></a:solidFill>'


def emu(pt):
    return round(pt * 12700)


# ---------- измерение текста ----------

def font_file(bold):
    for folder, names in ((os.environ.get('WINDIR', 'C:/Windows') + '/Fonts', ('arial.ttf', 'arialbd.ttf')),
                          ('/usr/share/fonts/truetype/liberation', ('LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf'))):
        path = Path(folder) / names[bold]
        if path.exists():
            return path
    raise BuildError('шрифт Arial или Liberation Sans не найден: без него не посчитать, помещается ли текст')


class Metrics:
    """Ширина и число строк по метрикам Arial, перенос – по пробелам и после дефиса, как в PowerPoint."""

    def __init__(self):
        self.fonts = []
        for bold in (False, True):
            f = TTFont(font_file(bold))
            cmap, hmtx, em = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm
            self.fonts.append({c: hmtx[g][0] / em for c, g in cmap.items()})

    def width(self, text, size, bold=False):
        table = self.fonts[bold]
        return sum(table.get(ord(c), .6) for c in text) * size

    def lines(self, text, size, room, bold=False):
        n, used = 1, 0
        for part in re.findall(r'[^ -]*(?:-+|[ ]+|$)', text):
            if not part:
                continue
            solid = self.width(part.rstrip(' '), size, bold)
            if solid > room:
                return 99  # слово шире места: PowerPoint разорвал бы его посередине
            if used and used + solid > room:
                n, used = n + 1, 0
            used += self.width(part, size, bold)
        return n

    def torn(self, text, size, room, bold=False):
        """Перенос внутри диапазона чисел: «пп. 19–» в конце строки, «21» в начале следующей."""
        spans = [m.end() for m in re.finditer(r'\d–(?=\d)', text)]
        return any(self.lines(text[:i], size, room, bold) < self.lines(text[:re.match(r'[^ ]*', text[i:]).end() + i], size, room, bold) for i in spans)

    def widow(self, text, size, room, bold=False):
        """Одинокое короткое слово в последней строке."""
        head, _, last = text.rpartition(' ')
        return bool(head) and len(last) <= 5 and self.lines(head, size, room, bold) < self.lines(text, size, room, bold)

    def high(self, text, size, room, bold=False):
        return self.lines(text, size, room * .985, bold) * size * LINE

    def balanced(self, text, size, room, bold=True):
        """Самая узкая ширина, при которой строк столько же: строки выходят примерно равными."""
        n = self.lines(text, size, room, bold)
        if n == 1:
            return room
        lo, hi = room / 2, room
        while hi - lo > 2:
            mid = (lo + hi) / 2
            lo, hi = (lo, mid) if self.lines(text, size, mid, bold) == n else (mid, hi)
        return min(room, hi + size * .5)


M = Metrics()


def t(text):
    """Неразрывные пробелы – как на сайте. Неразрывного дефиса в Arial нет, остаётся обычный."""
    text = re.sub(r'\b(г|ул|д)\. (?=[\dА-ЯЁ])', '\\1.\u00a0', nbsp(str(text)))
    text = re.sub(r'\b(день|дни|дня|шаг|слайд|yread) (?=\d)', '\\1\u00a0', text, flags=re.I)
    text = re.sub(r'(?<![\d.])(\d{1,3}) (?=[а-яё]{3,})', '\\1\u00a0', text)
    text = re.sub(r'(?<![\w-])(в|и|к|о|с|на|по|до|за|из|от|об|со) (?=№)', '\\1\u00a0', text, flags=re.I)
    return text.replace('\u2011', '-')


# ---------- абзацы и фигуры ----------

def run(text, size=None, bold=None, col=None, italic=False):
    attrs = 'lang="ru-RU"' + (f' sz="{round(size * 100)}"' if size else '') + (f' b="{int(bold)}"' if bold is not None else '') + (' i="1"' if italic else '') + ' dirty="0"'
    return f'<a:r><a:rPr {attrs}>{color(col) if col else ""}</a:rPr><a:t>{escape(text, quote=False)}</a:t></a:r>'


def para(runs, align=None, after=0, before=0, bullet=None, tab=None):
    """Абзац. bullet – цвет и отступ черты перед пунктом, tab – место правой отбивки."""
    attrs = (f' algn="{align}"' if align else '') + (f' marL="{emu(bullet[1])}" indent="{-emu(bullet[1])}"' if bullet else '')
    inner = f'<a:spcBef><a:spcPts val="{round(before * 100)}"/></a:spcBef><a:spcAft><a:spcPts val="{round(after * 100)}"/></a:spcAft>'
    if bullet:
        inner += f'<a:buClr>{color(bullet[0])[len("<a:solidFill>"):-len("</a:solidFill>")]}</a:buClr><a:buFont typeface="Arial"/><a:buChar char="–"/>'
    if tab:
        inner += f'<a:tabLst><a:tab pos="{emu(tab)}" algn="r"/></a:tabLst>'
    return f'<a:p><a:pPr{attrs}>{inner}</a:pPr>{runs}</a:p>'


def frame(x, y, w, h):
    return f'<a:xfrm><a:off x="{emu(x)}" y="{emu(y)}"/><a:ext cx="{emu(w)}" cy="{emu(h)}"/></a:xfrm>'


def geometry(kind, w, h, radius):
    if kind == 'roundRect':
        return f'<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val {round(min(.5, radius / min(w, h)) * 100000)}"/></a:avLst></a:prstGeom>'
    return f'<a:prstGeom prst="{kind}"><a:avLst/></a:prstGeom>'


def outline(line, width, dash=None):
    return f'<a:ln w="{emu(width)}">{color(line)}{f"<a:prstDash val={chr(34)}{dash}{chr(34)}/>" if dash else ""}</a:ln>' if line else '<a:ln><a:noFill/></a:ln>'


def body_pr(inset, anchor='t'):
    left, top, right, bottom = inset
    return f'<a:bodyPr wrap="square" lIns="{emu(left)}" tIns="{emu(top)}" rIns="{emu(right)}" bIns="{emu(bottom)}" anchor="{anchor}" rtlCol="0"><a:noAutofit/></a:bodyPr>'


def shape(uid, name, x, y, w, h, paras='', fill=None, line=None, line_w=1, dash=None, kind='roundRect', radius=8, inset=(0, 0, 0, 0), anchor='t', box=False, descr='', alpha=None):
    paint = color(fill) if fill else '<a:noFill/>'
    if alpha:
        paint = paint.replace('</a:schemeClr>', f'<a:alpha val="{alpha * 1000}"/></a:schemeClr>')
    return (f'<p:sp {NS}><p:nvSpPr><p:cNvPr id="{uid}" name="{escape(name)}"{f" descr={chr(34)}{escape(descr)}{chr(34)}" if descr else ""}/><p:cNvSpPr{" txBox=" + chr(34) + "1" + chr(34) if box else ""}/><p:nvPr/></p:nvSpPr>'
            f'<p:spPr>{frame(x, y, w, h)}{geometry(kind, w, h, radius)}{paint}{outline(line, line_w, dash)}</p:spPr>'
            f'<p:txBody>{body_pr(inset, anchor)}<a:lstStyle/>{paras or "<a:p><a:endParaRPr lang=" + chr(34) + "ru-RU" + chr(34) + "/></a:p>"}</p:txBody></p:sp>')


def segment(uid, name, x1, y1, x2, y2, col=RULE, width=1, dash=None):
    return (f'<p:cxnSp {NS}><p:nvCxnSpPr><p:cNvPr id="{uid}" name="{escape(name)}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>'
            f'<p:spPr>{frame(x1, y1, x2 - x1, y2 - y1)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>{outline(col, width, dash)}</p:spPr></p:cxnSp>')


def mark(uid, name, x, y, size, good, col):
    """Галочка или крестик: смысл виден и без цвета."""
    pts = [((0, .52), (.36, .88), (1, .12))] if good else [((.08, .08), (.92, .92)), ((.92, .08), (.08, .92))]
    path = ''.join(''.join(f'<a:{"moveTo" if i == 0 else "lnTo"}><a:pt x="{round(px * 1000)}" y="{round(py * 1000)}"/></a:{"moveTo" if i == 0 else "lnTo"}>' for i, (px, py) in enumerate(line)) for line in pts)
    return (f'<p:sp {NS}><p:nvSpPr><p:cNvPr id="{uid}" name="{escape(name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>{frame(x, y, size, size)}'
            f'<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="1000" h="1000" fill="none">{path}</a:path></a:pathLst></a:custGeom>'
            f'<a:noFill/><a:ln w="{emu(3)}" cap="rnd">{color(col)}<a:round/></a:ln></p:spPr></p:sp>')


# ---------- тема, образец и макеты ----------

def level(size, col=INK, bold=False, align='l', bullet=None, spacing=1):
    mar = f' marL="{emu(bullet[1])}" indent="{-emu(bullet[1])}"' if bullet else ' marL="0" indent="0"'
    sign = f'<a:buClr>{color(bullet[0])[len("<a:solidFill>"):-len("</a:solidFill>")]}</a:buClr><a:buFont typeface="Arial"/><a:buChar char="–"/>' if bullet else '<a:buNone/>'
    return (f'<a:lvl1pPr{mar} algn="{align}"><a:lnSpc><a:spcPct val="{round(spacing * 100000)}"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef>{sign}'
            f'<a:defRPr sz="{round(size * 100)}" b="{int(bold)}">{color(col)}<a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr>')


def holder(uid, name, kind, idx, x, y, w, h, prompt, style='', inset=(0, 0, 0, 0), anchor='t', field=False):
    """Заполнитель макета. kind – вид в PowerPoint; пустой – обычный текст или таблица с рисунком."""
    ph = ' '.join(x for x in (f'type="{kind}"' if kind else '', f'idx="{idx}"' if idx else '') if x)
    text = '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="ru-RU"/><a:t>‹№›</a:t></a:fld>' if field else f'<a:r><a:rPr lang="ru-RU"/><a:t>{escape(prompt)}</a:t></a:r>'
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{uid}" name="{escape(name)}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph {ph}/></p:nvPr></p:nvSpPr>'
            f'<p:spPr>{frame(x, y, w, h)}{geometry("rect", w, h, 0)}</p:spPr><p:txBody>{body_pr(inset, anchor)}<a:lstStyle>{style}</a:lstStyle><a:p>{text}</a:p></p:txBody></p:sp>')


def bare(xml):
    """Фигура, вложенная в чужую разметку: пространства имён уже объявлены снаружи."""
    return xml.replace(' ' + NS, '')


HEAD_NOTE = dict(style=level(SMALL, QUIET, align='r'))
TITLE = dict(name='Заголовок', kind='title', idx=0, x=LEFT, y=TITLE_Y, w=WIDE, h=TITLE_H, prompt='Главная мысль слайда')


def ring(order):
    """Обложка: 25 процессов по кругу в том порядке, в каком их проходит учебное изменение."""
    x0, x1, y0, y1 = 640, 896, 54, 452
    side = len(order) - 8
    right, left = side - side // 2, side // 2
    spots = [(x0 + (x1 - x0) * i / 3, y0) for i in range(4)] + [(x1, y0 + (y1 - y0) * i / (right + 1)) for i in range(1, right + 1)]
    spots += [(x1 - (x1 - x0) * i / 3, y1) for i in range(4)] + [(x0, y1 - (y1 - y0) * i / (left + 1)) for i in range(1, left + 1)]
    out = shape(20, 'Маршрут', x0, y0, x1 - x0, y1 - y0, line=BLUE + '/60/40', line_w=7, radius=26)
    for i, (n, (x, y)) in enumerate(zip(order, spots)):
        out += shape(21 + i, f'Процесс {n}', x - 26, y - 12, 52, 24, para(run(n, 14, True, BLUE), 'ctr'), fill=PAPER, radius=5, anchor='ctr')
    mid = (x0 + x1) / 2
    out += shape(60, 'Сколько процессов', mid - 90, 170, 180, 176, para(run(str(len(order)), 96, True, PAPER), 'ctr') + para(run('процессов', 20, True, PAPER), 'ctr', after=4) + para(run('ГОСТ Р\u00a056939-2024', 16, False, PAPER), 'ctr'), kind='rect', anchor='ctr', box=True)
    return bare(out)


def layouts(order):
    """Макеты: имя, фон, украшения, заполнители. Номера заполнителей: 10 – раздел, 11 – источники, 12 – номер слайда, от 13 – содержание."""
    text = lambda name, idx, x, y, w, h, prompt, size, col=INK, bold=False, **k: dict(name=name, kind='body', idx=idx, x=x, y=y, w=w, h=h, prompt=prompt, style=level(size, col, bold, k.pop('align', 'l'), k.pop('bullet', None)), **k)
    title = dict(TITLE)
    narrow = dict(TITLE, w=WIDE - 126)
    zone = BOTTOM - TOP
    panel = bare(shape(19, 'Поле обложки', 576, 0, PAGE_W - 576, PAGE_H, fill=BLUE, kind='rect'))
    return [
        dict(name='Обложка занятия', master=False, art=panel + ring(order), number=PAPER, header=False, items=[
            dict(TITLE, y=150, w=490, h=160, prompt='Название занятия', style=level(44, INK, True, spacing=TIGHT)), text('Номер занятия', 13, LEFT, 112, 490, 28, 'Занятие 1', 20, BLUE, True),
            text('О чём занятие', 14, LEFT, 320, 480, 84, 'О чём занятие', 20, INK2), text('Кто ведёт', 15, LEFT, 420, 480, 44, 'Вид занятия, время, преподаватель', 16, QUIET)]),
        dict(name='Раздел занятия', bg=BLUE, master=False, number=PAPER, header=False, sources=PAPER, items=[
            dict(TITLE, y=200, h=140, prompt='Название раздела', style=level(44, PAPER, True, spacing=TIGHT)), text('Номер раздела', 13, LEFT, 140, 300, 44, '1', 32, PAPER, True), text('Содержание раздела', 14, LEFT, 356, WIDE, 120, 'Что внутри', 20, PAPER)]),
        dict(name='Вопрос группе', bg=tint(BLUE), items=[dict(title, style=level(28, BLUE, True, spacing=TIGHT)), text('Вопрос', 13, LEFT, TOP, WIDE, 200, 'Вопрос, на который отвечает группа', 34, INK, True)]),
        dict(name='Главная мысль', items=[dict(title, h=100, style=level(38, INK, True, spacing=TIGHT)), text('Пояснение', 13, LEFT, 180, 396, 306, 'Пояснение одной-двумя фразами', 22, INK2)]),
        dict(name='Цитата', items=[title, text('Цитата', 13, LEFT, TOP, WIDE, 270, '«Дословная цитата»', 26, INK, inset=(32, 26, 32, 26), anchor='ctr'), text('Откуда цитата', 14, LEFT, 416, WIDE, 30, 'Документ и пункт', 16, QUIET)]),
        dict(name='Заголовок и карточки', items=[title]),
        dict(name='Сравнение двух сторон', items=[title]),
        dict(name='Числа', items=[title]),
        dict(name='Таблица', items=[title, dict(name='Таблица', kind='tbl', idx=13, x=LEFT, y=TOP, w=WIDE, h=zone, prompt='Таблица', style=level(18, INK2))]),
        dict(name='Схема', items=[title, dict(name='Схема', kind='pic', idx=13, x=LEFT, y=TOP, w=WIDE, h=zone, prompt='Схема', style=level(18, INK2))]),
        dict(name='Процесс по ГОСТ Р 56939-2024', items=[narrow]),
        dict(name='Задание', items=[narrow, text('Что сделать', 13, LEFT, TOP, WIDE, 50, 'Цель задания', 20, INK2)]),
        dict(name='Ответ по пунктам', items=[title]),
        dict(name='Итог занятия', bg=SOFT, items=[title]),
    ]


def tree(inner):
    return ('<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' + inner + '</p:spTree>')


SRC_BOX = dict(name='Источники', kind='body', idx=11, x=LEFT, y=500, w=752, h=28, prompt='Источники', anchor='b')
NUM_BOX = dict(name='Номер слайда', kind='sldNum', idx=12, x=PAGE_W - LEFT - 80, y=500, w=80, h=28, prompt='', anchor='b', field=True)


def section_box(heading):
    """Часть занятия в шапке занимает всё, что осталось справа от названия занятия."""
    x = LEFT + M.width(heading, SMALL) + 24
    return dict(name='Часть занятия', kind='body', idx=10, x=x, y=24, w=LEFT + WIDE - x, h=20, prompt='Часть занятия', **HEAD_NOTE)


def layout_xml(d, heading):
    items = list(d['items'])
    if d.get('header', True):
        items.append(section_box(heading))
    items += [dict(SRC_BOX, style=level(11, d.get('sources', QUIET))), dict(NUM_BOX, style=level(12, d.get('number', INK2), True, 'r'))]
    inner = d.get('art', '') + ''.join(holder(uid, **{'style': '', **x}) for uid, x in enumerate(items, 2))
    bg = f'<p:bg><p:bgPr>{color(d["bg"])}<a:effectLst/></p:bgPr></p:bg>' if d.get('bg') else ''
    return (f'<p:sldLayout {NS} preserve="1" userDrawn="1"{"" if d.get("master", True) else " showMasterSp=" + chr(34) + "0" + chr(34)}><p:cSld name="{escape(d["name"])}">{bg}{tree(inner)}</p:cSld>'
            '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>')


def theme_blob(blob):
    root = etree.fromstring(blob)
    root.set('name', 'Сертификация процессов')
    scheme = root.find(f'.//{A}clrScheme')
    scheme.set('name', 'Сертификация процессов')
    for role, value in THEME.items():
        el = scheme.find(A + role)
        for old in list(el):
            el.remove(old)
        etree.SubElement(el, A + 'srgbClr').set('val', value)
    fonts = root.find(f'.//{A}fontScheme')
    fonts.set('name', 'Arial')
    for f in (fonts.find(A + 'majorFont'), fonts.find(A + 'minorFont')):
        for old in f.findall(A + 'font'):
            f.remove(old)
        f.find(A + 'latin').set('typeface', 'Arial')
    return etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)


def swap_theme(part):
    theme = part.part_related_by(RT.THEME)
    theme._blob = theme_blob(theme.blob)


def template(heading, order):
    """Пустая презентация со своей темой, образцом и макетами. Заводские макеты библиотеки удаляются."""
    prs = Presentation()
    prs.slide_width, prs.slide_height = emu(PAGE_W), emu(PAGE_H)
    size = prs.part._element.find(P + 'sldSz')
    if 'type' in size.attrib:
        del size.attrib['type']
    master = prs.slide_master
    swap_theme(master.part)
    for old in list(prs.slide_layouts):
        prs.slide_layouts.remove(old)
    el = master._element
    csld = el.find(P + 'cSld')
    inner = holder(2, 'Заголовок', 'title', 0, LEFT, TITLE_Y, WIDE, TITLE_H, 'Главная мысль слайда') + holder(3, 'Текст', 'body', 1, LEFT, TOP, WIDE, BOTTOM - TOP, 'Текст слайда')
    inner += holder(4, 'Номер слайда', 'sldNum', 4, NUM_BOX['x'], NUM_BOX['y'], NUM_BOX['w'], NUM_BOX['h'], '', level(12, INK2, True, 'r'), anchor='b', field=True)
    inner += bare(shape(5, 'Название занятия', LEFT, 24, M.width(heading, SMALL) + 8, 20, para(run(heading, SMALL, False, QUIET)), kind='rect', box=True))
    new = parse_xml(f'<p:cSld {NS}><p:bg><p:bgPr>{color(PAPER)}<a:effectLst/></p:bgPr></p:bg>{tree(inner)}</p:cSld>')
    el.replace(csld, new)
    styles = parse_xml(f'<p:txStyles {NS}><p:titleStyle>{level(28, INK, True, spacing=TIGHT).replace("+mn-lt", "+mj-lt")}</p:titleStyle><p:bodyStyle>{level(20)}</p:bodyStyle><p:otherStyle>{level(18)}</p:otherStyle></p:txStyles>')
    el.replace(el.find(P + 'txStyles'), styles)
    ids = el.find(P + 'sldLayoutIdLst')
    for i, d in enumerate(layouts(order), 1):
        part = SlideLayoutPart.load(PackURI(f'/ppt/slideLayouts/slideLayout{i}.xml'), CT.PML_SLIDE_LAYOUT, prs.part.package, layout_xml(d, heading).encode())
        part.relate_to(master.part, RT.SLIDE_MASTER)
        item = etree.SubElement(ids, P + 'sldLayoutId')
        item.set('id', str(2147483700 + i))
        item.set('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id', master.part.relate_to(part, RT.SLIDE_LAYOUT))
    pkg = prs.part.package
    for rid, rel in list(pkg._rels.items()):
        if rel.reltype.endswith('/thumbnail'):
            pkg._rels.pop(rid)
    for rid, rel in list(prs.part.rels.items()):
        if rel.reltype == RT.PRINTER_SETTINGS:
            prs.part.rels.pop(rid)
    notes_master(prs)
    return prs


NOTE_W, NOTE_H = 460, 560


def notes_master(prs):
    """Страница заметок: слайд сверху поменьше, под ним – место для длинной речи."""
    nm = prs.notes_master
    swap_theme(nm.part)
    # библиотека не вносит образец в список презентации, и PowerPoint подменяет его пустым
    rid = prs.part.relate_to(nm.part, RT.NOTES_MASTER)
    prs.part._element.find(P + 'sldMasterIdLst').addnext(parse_xml(f'<p:notesMasterIdLst {NS}><p:notesMasterId r:id="{rid}"/></p:notesMasterIdLst>'))
    for sp in list(nm.placeholders):
        kind = sp.element.find(f'.//{P}ph').get('type')
        if kind in ('hdr', 'dt', 'ftr'):
            sp.element.getparent().remove(sp.element)
        elif kind == 'sldImg':
            sp.left, sp.top, sp.width, sp.height = emu(150), emu(30), emu(240), emu(135)
        elif kind == 'body':
            sp.left, sp.top, sp.width, sp.height = emu(40), emu(176), emu(NOTE_W), emu(NOTE_H - 26)
    prs.part._element.find(P + 'notesSz').set('cx', str(emu(540)))
    prs.part._element.find(P + 'notesSz').set('cy', str(emu(720)))
    for sp in nm.placeholders:
        if sp.element.find(f'.//{P}ph').get('type') == 'sldNum':
            sp.left, sp.top, sp.width, sp.height = emu(400), emu(688), emu(100), emu(20)


# ---------- слайд ----------

class Slide:
    """Один слайд: заполнители макета, фигуры, заметки."""

    def __init__(self, deck, data, number):
        self.deck, self.s, self.number = deck, data, number
        self.where = f'занятие {deck.lesson["n"]}, слайд {data["id"]}'
        layout = LAYOUTS.get(data['kind'])
        if layout is None:
            raise BuildError(f'{self.where}: вид «{data["kind"]}» неизвестен')
        self.slide = deck.prs.slides.add_slide(next(x for x in deck.prs.slide_layouts if x.name == layout))
        self.tree = self.slide.shapes._spTree
        for sp in self.slide.placeholders:
            sp.element.find(f'.//{P}cNvPr').set('name', next(x.name for x in self.slide.slide_layout.placeholders if x.placeholder_format.idx == sp.placeholder_format.idx))

    def uid(self):
        return max(int(x.get('id')) for x in self.tree.iter() if x.tag.endswith('}cNvPr')) + 1

    def add(self, make, *a, **k):
        el = parse_xml(make(self.uid(), *a, **k))
        self.tree.append(el)
        return el

    def fill(self, idx, paras, box=None, inset=None, fill=None, radius=None):
        """Текст в заполнитель. box и inset – только когда место на этом слайде отличается от макета."""
        sp = next(x for x in self.slide.placeholders if x.placeholder_format.idx == idx).element
        old = sp.find(P + 'txBody')
        new = parse_xml(f'<p:txBody {NS}>{body_pr(inset, "t") if inset else "<a:bodyPr/>"}<a:lstStyle/>{paras}</p:txBody>')
        if inset:
            del new.find(A + 'bodyPr').attrib['anchor']
        sp.replace(old, new)
        if box or fill:
            pr = f'<p:spPr {NS}>{frame(*box) if box else ""}{geometry("roundRect", box[2], box[3], radius) if radius else ""}{color(fill) if fill else ""}</p:spPr>'
            sp.replace(sp.find(P + 'spPr'), parse_xml(pr))
        return sp

    def title(self, room=WIDE, sizes=(28, 26, 24), most=2, close=False):
        """Заголовок: одно место, строки одной длины. Не влез в две строки – кегль меньше, дальше – ошибка."""
        text = t(self.s['title'])
        size = next((z for z in sizes if M.lines(text, z, room - 4, True) <= most), None)
        if size is None:
            raise BuildError(f'{self.where}: заголовок не помещается в {most} строки: «{self.s["title"]}». Сократите его')
        slack = room - M.balanced(text, size, room - 4)
        self.title_lines = M.lines(text, size, room - 4, True)
        # close: содержание начинается сразу под заголовком, поэтому рамка заголовка – по тексту
        box = (LEFT, TITLE_Y, room, self.title_lines * size * LINE * TIGHT + 6) if close else None
        self.fill(0, para(run(text, size if size != sizes[0] else None)), box=box, inset=(0, 0, slack, 0) if slack > 6 else None)
        self.title_size = size

    def chip(self, name, text, x, y, w, h, size, col, solid=True):
        self.add(shape, name, x, y, w, h, para(run(text, size, True, PAPER if solid else col), 'ctr'), fill=col if solid else tint(col), radius=6, anchor='ctr')

    def strip(self, name, text, y, col=BLUE, size=18):
        """Вывод под содержанием: одна плашка на всю ширину. Возвращает высоту."""
        text = t(text)
        h = M.high(text, size, WIDE - 36) + 24
        self.add(shape, name, LEFT, y, WIDE, h, para(run(text, size, None, INK)), fill=tint(col), inset=(18, 0, 18, 0), anchor='ctr')
        return h

    def strip_size(self, text, need):
        """Кегль вывода: сначала крупный, мельче – только ради содержания над ним. Возвращает кегль и место для содержания."""
        room = BOTTOM - TOP
        if not text:
            return 0, room
        left = lambda q: room - M.high(t(text), q, WIDE - 36) - 24 - GAP
        q = next((q for least in (18, 16, 14) for q in (18, 17, 16, 15, 14) if need(least) <= left(q)), 14)
        if q > 16 and M.high(t(text), q, WIDE - 36) > M.high(t(text), q - 1, WIDE - 36) * 1.5:
            q -= 1  # чуть мельче – и вывод встаёт в одну строку
        return q, left(q)

    def fit(self, sizes, need, room, what='содержание'):
        for z in sizes:
            if need(z) <= room:
                return z
        raise BuildError(f'{self.where}: {what} не помещается на слайд даже кеглем {sizes[-1]}: нужно {need(sizes[-1]):.0f} пунктов по высоте, есть {room:.0f}. Сократите текст')

    def finish(self):
        s, d = self.s, self.deck
        src = t(d.sources.line(s.get('src', []), self.where))
        if src:
            size = next((z for z in (11, 10.5, 10) if M.lines(src, z, SRC_BOX['w'] - 4) <= 2), None)
            if size is None:
                raise BuildError(f'{self.where}: источники не помещаются в две строки: {src}')
            self.fill(11, para(run(src, size if size != 11 else None)))
            self.tree.append(next(x for x in self.slide.placeholders if x.placeholder_format.idx == 11).element)
        else:
            self.drop(11)
        if s['kind'] not in ('cover', 'part'):
            block = t(d.blocks[s['b']])
            if M.width(block, SMALL) > section_box(d.heading)['w'] - 4:
                raise BuildError(f'{self.where}: шапка не помещается в строку: «{d.heading}» и «{block}»')
            self.fill(10, para(run(block)))
        number = f'<p:sp {NS}><p:nvSpPr><p:cNvPr id="{self.uid()}" name="Номер слайда"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldNum" idx="12"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:fld id="{{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}}" type="slidenum"><a:rPr lang="ru-RU"/><a:t>{self.number}</a:t></a:fld>{run(" / " + str(d.total))}</a:p></p:txBody></p:sp>'
        self.tree.append(parse_xml(number))
        self.notes()

    def drop(self, idx):
        el = next(x for x in self.slide.placeholders if x.placeholder_format.idx == idx).element
        el.getparent().remove(el)

    def notes(self):
        """Заметки докладчика: речь, что показать на схеме, ответы на вопросы, чего не говорить."""
        s = self.s
        parts = [('h', f'Речь, {str(s["min"]).replace(".", ",")} мин')] + [('cue' if re.fullmatch(r'\[.*\]', x, re.S) else 'p', x) for x in s['say']]
        if s.get('notes'):
            parts += [('h', 'Подсказка: что показать на схеме')] + [('p', '– ' + x) for x in s['notes']]
        if s.get('qa'):
            parts.append(('h', 'Если спросят'))
            for x in s['qa']:
                parts += [('q', x['q']), ('p', x['a'])]
        if s.get('warn'):
            parts += [('h', 'Чего не говорить и что помнить'), ('p', s['warn'])]
        need = lambda z: sum(M.high(x, z + (k == 'h'), NOTE_W - 16, k in 'hq') + (z * .8 if k == 'h' else 3) for k, x in parts)
        size = next((z for z in (12, 11, 10.5, 10, 9.5, 9, 8.5) if need(z) <= NOTE_H - 40), 8)
        out = ''
        for i, (k, x) in enumerate(parts):
            out += para(run(x, size + (k == 'h'), k in 'hq', BLUE if k == 'h' else None, italic=k == 'cue'), before=size * .8 if k == 'h' and i else 0, after=3)
        tf = self.slide.notes_slide.notes_text_frame
        old = tf._txBody
        old.getparent().replace(old, parse_xml(f'<p:txBody {NS}><a:bodyPr><a:normAutofit/></a:bodyPr><a:lstStyle/>{out}</p:txBody>'))

    # ---- виды слайдов ----

    def cover(self):
        s, d = self.s, self.deck
        text = t(s['title'])
        size = next((z for z in (44, 40, 36) if M.lines(text, z, 486, True) <= 3 and max(M.width(w, z, True) for w in text.split(' ')) <= 480), None)
        if size is None:
            raise BuildError(f'{self.where}: название занятия не помещается на обложку')
        h = M.lines(text, size, 486, True) * size * LINE * TIGHT + 8
        sub = t(s.get('sub', ''))
        high = M.high(sub, 20, 480) + 6
        total = 34 + h + 14 + high + 30 + 44
        y = (PAGE_H - total) / 2 - 8
        self.fill(0, para(run(text, size)), box=(LEFT, y + 34, 490, h))
        self.fill(13, para(run(f'Занятие {d.lesson["n"]}')), box=(LEFT, y, 490, 26))
        if sub:
            self.fill(14, para(run(sub)), box=(LEFT, y + 34 + h + 14, 480, high))
        else:
            self.drop(14)
        self.fill(15, para(run(f'{d.lesson["kind"]} · {d.lesson["min"]} минут')) + para(run(AUTHOR)), box=(LEFT, y + total - 44, 480, 44))

    def part(self):
        self.title(sizes=(44, 36, 30))
        self.fill(13, para(run(t(self.s.get('no', '')))))
        items = self.s.get('items', [])
        if items:
            self.fill(14, ''.join(para(run(t(x)), after=6, bullet=(PAPER, 20)) for x in items))
        else:
            self.drop(14)

    def question(self):
        self.title()
        text, hints = t(self.s['text']), [t(x) for x in self.s.get('hints', [])]
        size = self.fit((36, 32, 28, 24), lambda z: M.high(text, z, WIDE - 40, True), 190, 'вопрос')
        width = M.balanced(text, size, WIDE - 40)
        self.fill(13, para(run(text, size if size != 34 else None)), box=(LEFT, TOP, WIDE, M.high(text, size, width, True) + 8), inset=(0, 0, WIDE - width, 0))
        if not hints:
            return
        n = len(hints)
        w = (WIDE - GAP * (n - 1)) / n
        z = self.fit((20, 18, 16, 14), lambda z: max(M.high(x, z, w - 36) for x in hints), 104, 'подсказки')
        h = max(76, max(M.high(x, z, w - 36) for x in hints) + 36)
        y = min(BOTTOM - h, max(TOP + M.high(text, size, width, True) + 40, 330))
        for i, x in enumerate(hints):
            self.add(shape, f'Подсказка {i + 1}', LEFT + i * (w + GAP), y, w, h, para(run(x, z, None, INK)), fill=PAPER, inset=(18, 0, 18, 0), anchor='ctr')

    def thesis(self):
        s = self.s
        self.title(sizes=(38, 34, 30), close=True)
        top = TITLE_Y + self.title_lines * self.title_size * LINE * TIGHT + 38
        room = BOTTOM - top
        points = [t(x) for x in s.get('points', [])]
        text = t(s['text'])
        lead = 372 if points else WIDE
        z = self.fit((24, 22, 20, 18), lambda z: M.high(text, z, lead) + 20, room, 'пояснение')
        self.fill(13, para(run(text, z if z != 22 else None)), box=(LEFT, top + (20 if points else 0), lead, min(room - 20, M.high(text, z, lead) + 10)))
        if points:
            x, w = LEFT + 408, WIDE - 408
            inner = w - 56 - 22
            z = self.fit((24, 22, 20, 18, 16, 14), lambda z: sum(M.high(p, z, inner) for p in points) + (len(points) - 1) * z * .8 + 48, room)
            z = min(range(z, max(z - 4, SMALL) - 1, -1), key=lambda q: sum(M.widow(p, q, inner) for p in points))
            h = sum(M.high(p, z, inner) for p in points) + (len(points) - 1) * z * .8 + 52
            h = min(room, max(h, 220))
            self.add(shape, 'Доводы', x, top, w, h, ''.join(para(run(p, z, None, INK), after=z * .8 if i < len(points) - 1 else 0, bullet=(BLUE, 22)) for i, p in enumerate(points)), fill=SOFT, inset=(28, 0, 28, 0), anchor='ctr')

    def quote(self):
        self.title()
        text = t(self.s['text'])
        z = self.fit((28, 26, 24, 22, 20), lambda z: M.high(text, z, WIDE - 72) + 60, 300, 'цитата')
        h = M.high(text, z, WIDE - 72) + 64
        self.fill(13, para(run(text, z if z != 26 else None)), box=(LEFT, TOP, WIDE, h), fill=tint(BLUE), radius=8, inset=(36, 24, 36, 24))
        self.fill(14, para(run(t(self.s['from']))), box=(LEFT + 36, TOP + h + 14, WIDE - 36, 24))

    def list(self):
        """Строки «что – почему»: слева понятие, справа пояснение."""
        self.title()
        items = [(t(x['h']), t(x['t'])) for x in self.s['items']]
        key, gap = 280, 10
        val = WIDE - key - 4
        high = lambda z, x: max(M.high(x[0], z, key - 36, True), M.high(x[1], z, val - 40)) + 26
        room = BOTTOM - TOP - gap * (len(items) - 1)
        z = self.fit((22, 20, 18, 17, 16, 15, 14), lambda z: sum(high(z, x) for x in items), room)
        rows = [high(z, x) for x in items]
        more = min((room - sum(rows)) / len(rows), 26)
        y = TOP
        for i, (h, (a, b)) in enumerate(zip(rows, items), 1):
            h += more
            self.add(shape, f'Понятие {i}', LEFT, y, key, h, para(run(a, z, True, INK)), fill=tint(BLUE), inset=(18, 0, 18, 0), anchor='ctr')
            self.add(shape, f'Пояснение {i}', LEFT + key + 4, y, val, h, para(run(b, z, None, INK)), fill=SOFT, inset=(20, 0, 20, 0), anchor='ctr')
            y += h + gap

    def grid(self, items, cols, high, draw, most=44):
        """Сетка карточек: каждый ряд – во всю ширину и одной высоты, свободное место делится между рядами."""
        rows = [items[i:i + cols] for i in range(0, len(items), cols)]
        wide = lambda r: (WIDE - GAP * (len(r) - 1)) / len(r)
        room = BOTTOM - TOP - GAP * (len(rows) - 1)
        single = len(rows) == 1
        z = self.fit(((26, 24) if single and cols < 3 else ()) + (22, 21, 20, 19, 18, 17, 16, 15, 14), lambda z: sum(max(high(z, wide(r), x) for x in r) for r in rows), room)
        z = next((q for q in range(z, max(z - 4, SMALL) - 1, -1) if not any(M.torn(x[1], q, wide(r) - 40) for r in rows for x in r)), z)
        hs = [max(high(z, wide(r), x) for x in r) for r in rows]
        more = min((room - sum(hs)) / len(hs), most * 2 if single else most)
        y, i = TOP, 0
        for r, h in zip(rows, hs):
            for c, x in enumerate(r):
                i += 1
                draw(i, x, z, LEFT + c * (wide(r) + GAP), y, wide(r), h + more)
            y += h + more + GAP

    def cards(self):
        self.title()
        items = [(t(x['h']), t(x['t'])) for x in self.s['items']]

        def high(z, w, x):
            return M.high(x[0], z + 2, w - 40, True) + 7 + M.high(x[1], z, w - 40) + 38

        def draw(i, x, z, left, y, w, h):
            self.add(shape, f'Карточка {i}', left, y, w, h, para(run(x[0], z + 2, True, INK), after=7) + para(run(x[1], z, None, INK2)), fill=SOFT, inset=(20, 18, 20, 16))
        self.grid(items, 3 if len(items) in (3, 5, 6) else 2, high, draw)

    def steps(self):
        self.title()
        items = [(t(x['h']), t(x['t']), t(x.get('term') or '')) for x in self.s['items']]
        if len(items) > 4:
            def high(z, w, x):
                return 18 + 30 + 12 + M.high(x[0], z + 1, w - 36, True) + 5 + M.high(x[1], z, w - 36) + 16

            def draw(i, x, z, left, y, w, h):
                self.add(shape, f'Шаг {i}', left, y, w, h, para(run(x[0], z + 1, True, INK), after=5) + para(run(x[1], z, None, INK2)), fill=SOFT, inset=(18, 60, 18, 14))
                self.chip(f'Номер шага {i}', str(i), left + 18, y + 18, 34, 30, 16, BLUE)
                if x[2]:
                    size = next((q for q in (16, 15, 14) if M.width(x[2], q, True) <= w - 82), None)
                    if size is None:
                        raise BuildError(f'{self.where}: срок шага {i} не помещается в строку: «{x[2]}»')
                    self.add(shape, f'Срок шага {i}', left + 60, y + 18, w - 78, 30, para(run(x[2], size, True, BLUE), 'r'), kind='rect', anchor='ctr', box=True)
            return self.grid(items, 3, high, draw)
        n = len(items)
        term = 200 if any(x[2] for x in items) else 0
        room, wide = BOTTOM - TOP, WIDE - 64 - (term + 20 if term else 0)
        high = lambda z, x: M.high(x[0], z + 2, wide, True) + 4 + M.high(x[1], z, wide) + 16
        z = self.fit((22, 20, 18, 17, 16, 15, 14), lambda z: sum(high(z, x) for x in items), room)
        rows = [high(z, x) for x in items]
        more = min((room - sum(rows)) / n, 30)
        tops = [TOP + sum(rows[:i]) + more * i for i in range(n)]
        for i in range(n - 1):
            self.add(segment, f'Связь {i + 1}', LEFT + 21, tops[i] + 38, LEFT + 21, tops[i + 1], RULE, 1.75, 'dash')
        for i, (x, y, h) in enumerate(zip(items, tops, rows), 1):
            self.chip(f'Номер шага {i}', str(i), LEFT, y, 42, 36, 18, BLUE)
            self.add(shape, f'Шаг {i}', LEFT + 64, y + 2, wide, h, para(run(x[0], z + 2, True, INK), after=4) + para(run(x[1], z, None, INK2)), kind='rect', box=True)
            if x[2]:
                self.add(shape, f'Срок шага {i}', LEFT + WIDE - term, y, term, max(36, M.high(x[2], 16, term - 20, True) + 14), para(run(x[2], 16, True, BLUE), 'ctr'), fill=tint(BLUE), inset=(10, 0, 10, 0), anchor='ctr')

    def compare(self):
        s = self.s
        self.title()
        w = (WIDE - GAP) / 2
        sides = [s['left'], s['right']]
        inner = w - 48 - 20
        high = lambda z, x: 20 + M.high(t(x['h']), z + 2, w - 48 - 30, True) + 12 + sum(M.high(t(p), z, inner) + z * .45 for p in x['items']) + 14
        q, room = self.strip_size(s.get('end'), lambda z: max(high(z, x) for x in sides))
        z = self.fit((22, 21, 20, 19, 18, 17, 16, 15, 14), lambda z: max(high(z, x) for x in sides), room)
        h = max(high(z, x) for x in sides)
        h += min(room - h, 30)
        for i, x in enumerate(sides):
            tone = x.get('tone', 'plain')
            col = {'bad': RED, 'good': GREEN, 'plain': BLUE}.get(tone)
            if col is None:
                raise BuildError(f'{self.where}: сторона сравнения «{tone}» неизвестна')
            left = LEFT + i * (w + GAP)
            signed = tone != 'plain'
            top = para(run(t(x['h']), z + 2, True, col), after=12)
            if signed:
                top = top.replace('<a:pPr', f'<a:pPr marL="{emu(30)}"', 1)
            paras = top + ''.join(para(run(t(p), z, None, INK), after=z * .45, bullet=(col, 20)) for p in x['items'])
            self.add(shape, 'Левая сторона' if i == 0 else 'Правая сторона', left, TOP, w, h, paras, fill=SOFT if tone == 'plain' else tint(col), inset=(24, 20, 24, 10))
            if signed:
                self.add(mark, 'Верно' if tone == 'good' else 'Неверно', left + 25, TOP + 20 + (z + 2) * LINE / 2 - 9, 18, tone == 'good', col)
        if s.get('end'):
            self.strip('Вывод', s['end'], TOP + h + GAP, size=q)

    def numbers(self):
        s = self.s
        self.title()
        items = [(t(x['v']), t(x['t'])) for x in s['items']]
        n = len(items)
        w = (WIDE - GAP * (n - 1)) / n
        big = next((q for q in (80, 72, 64, 56, 48, 40, 32) if max(M.width(v, q, True) for v, _ in items) <= w - 40), None)
        if big is None:
            raise BuildError(f'{self.where}: число не помещается в карточку')
        high = lambda z, x: 22 + big * LINE + 8 + M.high(x[1], z, w - 40) + 18
        q, room = self.strip_size(s.get('foot'), lambda z: max(high(z, x) for x in items))
        z = self.fit((22, 20, 19, 18, 17, 16, 15, 14), lambda z: max(high(z, x) for x in items), room)
        h = max(high(z, x) for x in items)
        h += min(room - h, 40)
        for i, x in enumerate(items):
            self.add(shape, f'Число {i + 1}', LEFT + i * (w + GAP), TOP, w, h, para(run(x[0], big, True, BLUE), after=8) + para(run(x[1], z, None, INK)), fill=SOFT, inset=(20, 22, 20, 14))
        if s.get('foot'):
            self.strip('Пояснение к числам', s['foot'], TOP + h + GAP, size=q)

    def table(self):
        s = self.s
        self.title()
        head, rows = [t(x) for x in s['head']], [[t(c) for c in r] for r in s['rows']]
        if any(len(r) != len(head) for r in rows):
            raise BuildError(f'{self.where}: в строке таблицы ячеек не столько же, сколько в шапке')
        pad_x = 14
        room = BOTTOM - TOP

        def widths(z):
            least, most = [], []
            for i, h in enumerate(head):
                cells = [r[i] for r in rows]
                least.append(max([M.width(w, z, i == 0) for c in cells for w in re.split(r' |(?<=-)', c)] + [M.width(w, SMALL, True) for w in h.split(' ')]) + 2 * pad_x + 4)
                most.append(max([M.width(c, z, i == 0) for c in cells] + [M.width(h, SMALL, True)]) + 2 * pad_x + 6)
            if sum(least) > WIDE:
                return None
            if sum(most) <= WIDE:
                return [m + (WIDE - sum(most)) * m / sum(most) for m in most]
            extra = [b - a for a, b in zip(least, most)]
            return [a + (WIDE - sum(least)) * (x ** .75) / sum(v ** .75 for v in extra) for a, x in zip(least, extra)]

        def heights(z, pad):
            ws = widths(z)
            if ws is None:
                return None, [10 ** 6]
            top = max(M.high(h, SMALL, w - 2 * pad_x, True) for h, w in zip(head, ws)) + 14
            return ws, [top] + [max(M.high(c, z, w - 2 * pad_x, i == 0) for i, (c, w) in enumerate(zip(r, ws))) + 2 * pad for r in rows]
        z = self.fit((20, 19, 18, 17, 16, 15, 14), lambda z: sum(heights(z, 5 if z < 16 else 7)[1]), room, 'таблица')
        pad = 5 if z < 16 else 7
        ws, hs = heights(z, pad)
        more = min((room - sum(hs)) / len(rows), 18)
        hs = [hs[0]] + [h + more for h in hs[1:]]
        place = next(x for x in self.slide.placeholders if x.placeholder_format.idx == 13)
        got = place.insert_table(len(rows) + 1, len(head))
        got.left, got.top, got.width, got.height = emu(LEFT), emu(TOP), emu(WIDE), emu(sum(hs))
        got.element.find(f'.//{P}cNvPr').set('name', 'Таблица')
        got.element.find(f'.//{P}cNvPr').set('descr', 'Таблица: ' + self.s['title'])
        tbl = got.table._tbl
        tbl.find(A + 'tblPr').find(A + 'tableStyleId').text = '{2D5ABB26-0587-4C30-8999-92F81FD0307C}'
        tbl.find(A + 'tblPr').attrib.pop('bandRow', None)
        for col, w in zip(got.table.columns, ws):
            col.width = emu(w)
        rule = f'<a:lnB w="{emu(1)}">{color(RULE)}</a:lnB>'
        none = ''.join(f'<a:{x} w="0"><a:noFill/></a:{x}>' for x in ('lnL', 'lnR', 'lnT'))
        for i, row in enumerate(got.table.rows):
            row.height = emu(hs[i])
            for j, cell in enumerate(row.cells):
                tc = cell._tc
                for old in list(tc):
                    tc.remove(old)
                text = head[j] if i == 0 else rows[i - 1][j]
                body = para(run(text, SMALL if i == 0 else z, i == 0 or j == 0, INK2 if i == 0 else INK))
                tc.append(parse_xml(f'<a:txBody {NS}><a:bodyPr/><a:lstStyle/>{body}</a:txBody>'))
                tc.append(parse_xml(f'<a:tcPr {NS} marL="{emu(pad_x)}" marR="{emu(pad_x)}" marT="{emu(3)}" marB="{emu(3)}" anchor="ctr">{none}{rule}{color(SOFT) if i == 0 else "<a:noFill/>"}</a:tcPr>'))

    def scheme(self):
        """Схема – картинка с описанием: на ней сходятся линии, перебирать их фигурами в PowerPoint неудобно."""
        self.title(close=True)
        top = TITLE_Y + self.title_lines * self.title_size * LINE * TIGHT + 18
        box = (WIDE, BOTTOM + 4 - top)
        png, (w, h), alt = self.deck.pictures.get(self.s['scheme'], box, self.where)
        place = next(x for x in self.slide.placeholders if x.placeholder_format.idx == 13)
        pic = place.insert_picture(io.BytesIO(png))
        pic.crop_left = pic.crop_right = pic.crop_top = pic.crop_bottom = 0
        pic.left, pic.top, pic.width, pic.height = emu(LEFT + (WIDE - w) / 2), emu(top + min((box[1] - h) / 2, 24)), emu(w), emu(h)
        pic._element.find(P + 'spPr').append(parse_xml(f'<a:prstGeom {NS} prst="rect"><a:avLst/></a:prstGeom>'))
        name = pic._element.find(f'.//{P}cNvPr')
        name.set('name', 'Схема')
        name.set('descr', alt)

    def process(self):
        s = self.s
        self.title(room=WIDE - 126)
        self.chip('Номер процесса', s['n'], LEFT + WIDE - 104, TITLE_Y - 2, 104, 52, 30, BLUE)
        day, example = self.deck.example(s['n'], self.where)
        example = t(example)
        w = (WIDE - GAP) / 2
        cells = [('Документ', s['doc'], SOFT, BLUE), ('Запись', s['record'], SOFT, BLUE), ('О чём спросят', s['ask'], tint(BLUE), BLUE), ('Пример замечания', s['remark'], tint(RED), RED)]
        cells = [(a, t(b), c, d) for a, b, c, d in cells]
        label = 14 * LINE + 5 + 28
        gap = 10
        pair = lambda z, i: max(M.high(x[1], z, w - 40) for x in cells[i:i + 2]) + label
        wide = lambda z: M.high(example, z, WIDE - 40) + label
        room = BOTTOM - TOP - 2 * gap
        z = self.fit((20, 19, 18, 17, 16, 15, 14), lambda z: pair(z, 0) + pair(z, 2) + wide(z), room)
        hs = [pair(z, 0), pair(z, 2), wide(z)]
        more = min((room - sum(hs)) / 3, 18)
        hs = [h + more for h in hs]
        for i, (name, text, back, col) in enumerate(cells):
            y = TOP + (hs[0] + gap if i > 1 else 0)
            self.add(shape, name, LEFT + (i % 2) * (w + GAP), y, w, hs[i // 2], para(run(name, 14, True, col), after=5) + para(run(text, z, None, INK)), fill=back, inset=(20, 13, 20, 8))
        self.add(shape, 'Учебный пример', LEFT, TOP + hs[0] + hs[1] + 2 * gap, WIDE, hs[2], para(run('В примере «Щита»', 14, True, INK2) + run('\t' + t(day), 14, None, INK2), after=5, tab=WIDE - 40) + para(run(example, z, None, INK)),
                 line=RULE, line_w=1.25, inset=(20, 13, 20, 8))

    def task(self):
        s = self.s
        self.title(room=WIDE - 126)
        self.chip('Время на задание', f'{s["time"]} мин', LEFT + WIDE - 104, TITLE_Y - 2, 104, 44, 22, AMBER)
        goal, do = t(s['goal']), [t(x) for x in s['do']]
        side = [('Что получится', t(s['out']), GREEN)] + ([('Подсказка', t(s['hint']), AMBER)] if s.get('hint') else [])
        g = self.fit((20, 18, 16), lambda z: M.high(goal, z, WIDE), 60, 'цель задания')
        top = TOP + M.high(goal, g, WIDE) + 24
        self.fill(13, para(run(goal, g if g != 20 else None)), box=(LEFT, TOP, WIDE, M.high(goal, g, WIDE) + 6))
        room, right = BOTTOM - top, 312
        left = WIDE - right - 28
        inner = left - 50
        list_h = lambda z: sum(max(32, M.high(x, z, inner)) + 12 for x in do) - 12
        side_h = lambda z: sum(M.high(x[1], z, right - 36) + 14 * LINE + 5 + 30 for x in side) + GAP * (len(side) - 1)
        z = self.fit((22, 20, 19, 18, 17, 16, 15, 14), list_h, room, 'задание')
        q = self.fit(tuple(x for x in (20, 19, 18, 17, 16, 15, 14) if x <= z), side_h, room, 'итог и подсказка')
        rows = [max(32, M.high(x, z, inner)) for x in do]
        more = min((room - sum(rows)) / max(1, len(do) - 1), 26) if len(do) > 1 else 0
        y = top
        for i, (x, h) in enumerate(zip(do, rows), 1):
            self.chip(f'Номер действия {i}', str(i), LEFT, y, 36, 32, 16, AMBER, solid=False)
            drop = max(0, (32 - z * LINE) / 2)  # первая строка – на одной линии с номером
            self.add(shape, f'Действие {i}', LEFT + 50, y, inner, h + drop, para(run(x, z, None, INK)), kind='rect', box=True, inset=(0, drop, 0, 0))
            y += h + max(12, more)
        y = top
        for name, text, col in side:
            h = M.high(text, q, right - 36) + 14 * LINE + 5 + 30
            self.add(shape, name, LEFT + WIDE - right, y, right, h, para(run(name, 14, True, col), after=5) + para(run(text, q, None, INK)), fill=tint(col), inset=(18, 14, 18, 10))
            y += h + GAP

    def row_high(self, z, text, back=None):
        return max(30, M.high(text, z, WIDE - 60 - (18 if back else 0))) + (20 if back else round(z * .7))

    def rows(self, items, col, room, sizes, back=None):
        """Нумерованные строки во всю ширину. Возвращает нижний край."""
        gap = 10 if back else 0
        high = lambda z, x: self.row_high(z, x, back)
        free = room - gap * (len(items) - 1)
        z = self.fit(sizes, lambda z: sum(high(z, x) for x in items), free)
        hs = [high(z, x) for x in items]
        more = min((free - sum(hs)) / len(hs), 22)
        y = TOP
        for i, (x, h) in enumerate(zip(items, hs), 1):
            h += more
            if back:
                self.add(shape, f'Пункт {i}', LEFT, y, WIDE, h, para(run(x, z, None, INK)), fill=back, inset=(66, 0, 18, 0), anchor='ctr')
                self.chip(f'Номер {i}', str(i), LEFT + 14, y + (h - 32) / 2, 36, 32, 16, col)
            else:
                if i > 1:
                    self.add(segment, f'Черта {i}', LEFT, y, LEFT + WIDE, y, RULE, .75)
                self.chip(f'Номер {i}', str(i), LEFT, y + (h - 30) / 2, 34, 30, 16, col)
                self.add(shape, f'Пункт {i}', LEFT + 54, y, WIDE - 54, h, para(run(x, z, None, INK)), kind='rect', anchor='ctr', box=True)
            y += h + gap
        return y - gap

    def answer(self):
        self.title()
        note, items = self.s.get('note'), [t(x) for x in self.s['items']]
        q, room = self.strip_size(note, lambda z: sum(self.row_high(z, x) for x in items))
        y = self.rows(items, GREEN, room, (22, 21, 20, 19, 18, 17, 16, 15, 14))
        if note:
            self.strip('Пояснение к ответу', note, y + GAP, GREEN, q)

    def final(self):
        self.title()
        self.rows([t(x) for x in self.s['items']], BLUE, BOTTOM - TOP, (24, 22, 20, 18, 16, 14), back=PAPER)


LAYOUTS = {'cover': 'Обложка занятия', 'part': 'Раздел занятия', 'question': 'Вопрос группе', 'thesis': 'Главная мысль', 'quote': 'Цитата', 'list': 'Заголовок и карточки',
           'cards': 'Заголовок и карточки', 'steps': 'Заголовок и карточки', 'compare': 'Сравнение двух сторон', 'numbers': 'Числа', 'table': 'Таблица', 'scheme': 'Схема',
           'process': 'Процесс по ГОСТ Р 56939-2024', 'task': 'Задание', 'answer': 'Ответ по пунктам', 'final': 'Итог занятия'}


# ---------- схемы ----------

SCHEME_CSS = '''body{margin:0;background:#fff}svg{display:block;font-family:Arial,"Liberation Sans",sans-serif;--k:#586480}
.c-mask{fill:#fff;stroke:none}.halo{stroke:#fff;fill:none}
[class*=c-frontend],.t-frontend,.s-frontend{--k:#3b3fb6}[class*=c-backend],.t-backend,.s-backend{--k:#166a40}[class*=c-database],.t-database,.s-database{--k:#0a6580}
[class*=c-security],.t-security,.s-security{--k:#b3281a}[class*=c-messagebus],.t-messagebus,.s-messagebus,[class*=c-cloud],.t-cloud{--k:#7d5200}[class*=c-external],.t-external,.s-external{--k:#586480}
:is(.c-frontend,.c-backend,.c-database,.c-security,.c-messagebus,.c-cloud,.c-external){fill:color-mix(in srgb,var(--k) 9%,#fff);stroke:var(--k)}
.c-region,.c-lane{fill:#eef1ee;fill-opacity:.8;stroke:#9fabac;stroke-dasharray:6 5}
text{fill:#14213a}.t-muted{fill:#3f4c66}:is(.t-frontend,.t-backend,.t-database,.t-security,.t-messagebus,.t-cloud,.t-external){fill:var(--k)}
:is(.a-default,.a-emphasis,.a-security,.a-dashed){fill:none;stroke:var(--k)}:is(.a-emphasis,.m-emphasis,.c-pill-emphasis,.t-edge-emphasis){--k:#166a40}:is(.a-security,.m-security,.c-pill-security,.t-edge-security){--k:#b3281a}:is(.a-dashed,.m-dashed,.c-pill-dashed,.t-edge-dashed){--k:#0a6580}
.a-security,.a-dashed{stroke-dasharray:5 4}[class^=m-]{fill:var(--k)}.c-pill{stroke:var(--k);stroke-opacity:.5;stroke-width:.8}text[class^=t-edge]{fill:var(--k);font-weight:600}
.semantic-sigil{fill:none;stroke:var(--k);stroke-width:1.5}.sigil-badge{fill:none;stroke:none}.sigil-fill{fill:var(--k);stroke:none}'''

# Кадр – по рисунку без пустых полей; подписи – не мельче заданного на слайде, плашки на линиях растут вместе с подписью.
SCHEME_JS = '''([boxW, boxH, least]) => {
  const svg = document.querySelector('svg'), pad = 2, bad = [];
  svg.querySelectorAll('.legend').forEach(x => x.remove());
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const frame = () => { x0 = y0 = 1e9; x1 = y1 = -1e9; svg.querySelectorAll('rect,text,path:not(.halo)').forEach(e => { if (e.closest('defs')) return; const b = e.getBBox(); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); }); };
  frame();
  let scale = Math.min(boxW / (x1 - x0 + 2 * pad), boxH / (y1 - y0 + 2 * pad));
  const min = least / scale;
  const wide = t => t.getComputedTextLength();
  const points = [];
  svg.querySelectorAll('path:not(.halo)').forEach(p => { if (p.closest('defs')) return; for (let d = 0, n = p.getTotalLength(); d <= n; d += 2) { const q = p.getPointAtLength(d); points.push({ x: q.x, y: q.y }); } });
  const at = (t, z) => { t.setAttribute('font-size', z.toFixed(2)); t.querySelectorAll('tspan[font-size]').forEach(s => s.setAttribute('font-size', z.toFixed(2))); };
  svg.querySelectorAll('text').forEach(t => {
    const was = parseFloat(t.getAttribute('font-size') || 11), node = t.closest('.node');
    const before = t.previousElementSibling;
    if (!node && before && before.matches('rect.c-mask:not(.c-pill)')) before.remove();
    let size = Math.max(was, min);
    at(t, size);
    if (node) {
      const r = node.querySelector('rect').getBBox(), b = t.getBBox();
      const room = t.getAttribute('text-anchor') === 'middle' ? r.width - 12 : r.x + r.width - b.x - 6;
      while (wide(t) > room && size > min) { size = Math.max(min, size - .1); at(t, size); }
      if (wide(t) > room) bad.push(t.textContent + ': нужно ' + wide(t).toFixed(0) + ', есть ' + room.toFixed(0));
    } else if (before && before.classList.contains('c-pill')) {
      const r = before.getBBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2, w = Math.max(r.width, wide(t) + 12), h = Math.max(r.height, size + 5);
      // Плашка растёт от линии, а не на неё: край, у которого проходит линия, остаётся на месте.
      const near = points.filter(p => p.y > r.y - 6 && p.y < r.y + r.height + 6 && p.x > r.x - 12 && p.x < r.x + r.width + 12);
      const inside = near.some(p => p.x > r.x + 1 && p.x < r.x + r.width - 1 && p.y > r.y + 1 && p.y < r.y + r.height - 1);
      const has = f => !inside && near.some(f);
      const right = has(p => p.x >= r.x + r.width - 1 && p.y > r.y && p.y < r.y + r.height), left = has(p => p.x <= r.x + 1 && p.y > r.y && p.y < r.y + r.height);
      const below = has(p => p.y >= r.y + r.height - 1 && p.x > r.x && p.x < r.x + r.width), above = has(p => p.y <= r.y + 1 && p.x > r.x && p.x < r.x + r.width);
      const X = right && !left ? r.x + r.width - w : left && !right ? r.x : cx - w / 2, Y = below && !above ? r.y + r.height - h : above && !below ? r.y : cy - h / 2;
      before.setAttribute('x', X); before.setAttribute('width', w); before.setAttribute('y', Y); before.setAttribute('height', h); before.setAttribute('rx', h / 2);
      t.setAttribute('x', X + w / 2); t.setAttribute('text-anchor', 'middle'); t.setAttribute('y', Y + h / 2 + size * .36);
    }
  });
  frame();
  scale = Math.min(boxW / (x1 - x0 + 2 * pad), boxH / (y1 - y0 + 2 * pad));
  const w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad;
  svg.setAttribute('viewBox', [x0 - pad, y0 - pad, w, h].join(' '));
  svg.style.width = w * scale + 'px'; svg.style.height = h * scale + 'px';
  const small = Math.min(...[...svg.querySelectorAll('text')].map(t => parseFloat(getComputedStyle(t).fontSize) * scale));
  return { w: w * scale, h: h * scale, small, texts: svg.querySelectorAll('text').length, bad };
}'''


class Pictures:
    """Схемы из SVG в PNG. Браузер открывается один раз на все занятия."""

    def __init__(self):
        self.done, self.play, self.browser = {}, None, None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        if self.browser:
            self.browser.close()
        if self.play:
            self.play.stop()

    def get(self, name, box, where):
        """Возвращает PNG, размер на слайде в пунктах и описание."""
        key = (name, round(box[1]))
        if key in self.done:
            return self.done[key]
        base = SRC / 'schemes'
        svg = next((p for p in (base / f'{name}-s.svg', base / f'{name}.svg') if p.exists()), None)
        if svg is None:
            raise BuildError(f'{where}: нет файла схемы {base / (name + "-s.svg")}')
        info = read_json(base / f'{name}.json')
        alt = f'{info["alt"].rstrip()} {" ".join(info["text"])}'
        if not self.browser:
            from playwright.sync_api import sync_playwright
            self.play = sync_playwright().start()
            self.browser = self.play.chromium.launch()
        factor = SCHEME_PX / box[0]
        page = self.browser.new_page(viewport={'width': 1000, 'height': 700}, device_scale_factor=factor)
        try:
            page.set_content(f'<style>{SCHEME_CSS}</style>' + schemes.inline(read_text(svg), 'p'))
            got = page.evaluate(SCHEME_JS, [box[0], box[1], SCHEME_MIN])
            if got['bad'] or not got['texts'] or got['small'] < 12:
                raise BuildError(f'{where}: схема {svg.name}: подпись не помещается кеглем 12 на слайде: {"; ".join(got["bad"]) or got["small"]}')
            png = page.locator('svg').first.screenshot()
        finally:
            page.close()
        self.done[key] = png, (got['w'], got['h']), alt
        return self.done[key]


# ---------- занятие ----------

class Deck:
    def __init__(self, n, pictures):
        self.lesson = read_json(SRC / 'lessons' / f'lesson-{n}.json')
        self.pictures = pictures
        self.sources = Sources(load('sources.json'))
        self.route = load('route.json')['route']
        self.heading = t(f'Занятие {n}. {self.lesson["title"]}')
        self.blocks = {b['id']: b['t'].split(': ')[0] for b in self.lesson['plan']}
        self.total = len(self.lesson['slides'])
        order = [p for x in self.route for p in x['main']]
        if len(order) != 25 or len(set(order)) != 25:
            raise BuildError(f'route.json: на обложке должно быть 25 процессов по одному разу, а их {len(order)}')
        self.prs = template(self.heading, order)

    def example(self, n, where):
        x = next((x for x in self.route if n in x['main']), None)
        if x is None:
            raise BuildError(f'{where}: процесса {n} нет в route.json')
        return ('день ' + x['day'] if x['day'][0].isdigit() else x['day']), x['s']

    def build(self):
        starts = []
        for i, s in enumerate(self.lesson['slides'], 1):
            if s['b'] not in self.blocks:
                raise BuildError(f'занятие {self.lesson["n"]}, слайд {s["id"]}: части «{s["b"]}» нет в плане')
            slide = Slide(self, s, i)
            getattr(slide, s['kind'])()
            slide.finish()
            starts.append((s['b'], slide.slide.slide_id))
        self.sections(starts)
        core = self.prs.core_properties
        now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0, tzinfo=None)
        core.title, core.author, core.subject, core.last_modified_by = self.heading.replace('\u00a0', ' '), AUTHOR, SUBJECT, AUTHOR
        core.keywords, core.comments, core.language, core.revision, core.created, core.modified = 'ГОСТ Р 56939-2024; приказ ФСТЭК России № 240; безопасная разработка', '', 'ru-RU', 1, now, now
        return self

    def sections(self, starts):
        """Разделы PowerPoint – части занятия из плана."""
        parts = []
        for block, sid in starts:
            if not parts or parts[-1][0] != block:
                parts.append((block, []))
            parts[-1][1].append(sid)
        ns = 'xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"'
        items = ''.join(f'<p14:section name="{escape(self.blocks[b])}" id="{{{i:08X}-0000-4000-8000-{self.lesson["n"]:012X}}}"><p14:sldIdLst>{"".join(f"<p14:sldId id={chr(34)}{x}{chr(34)}/>" for x in ids)}</p14:sldIdLst></p14:section>' for i, (b, ids) in enumerate(parts, 1))
        root = self.prs.part._element
        old = root.find(P + 'extLst')
        if old is not None:
            root.remove(old)
        root.append(parse_xml(f'<p:extLst {NS}><p:ext uri="{{521415D9-36F7-43E2-AB2F-B90AF26B5E84}}"><p14:sectionLst {ns}>{items}</p14:sectionLst></p:ext></p:extLst>'))


# ---------- сохранение в PowerPoint ----------

OFFICE = r'''param([string]$List)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if (@(Get-Process | Where-Object { $_.Name -eq 'POWERPNT' }).Count) { 'ЗАНЯТО'; exit 5 }
$app = New-Object -ComObject PowerPoint.Application
try {
    $app.DisplayAlerts = 1
    foreach ($file in Get-Content -LiteralPath $List -Encoding UTF8) {
        $doc = $app.Presentations.Open($file, 0, 0, 0)
        try { $doc.Saved = 0; $doc.Save(); "СОХРАНЕНО $($doc.Slides.Count) $file" } finally { $doc.Close() }
    }
} finally {
    if ($app.Presentations.Count -eq 0 -and $app.ProtectedViewWindows.Count -eq 0 -and -not $app.Visible) { $app.Quit() } else { 'ОСТАВЛЕНО: в PowerPoint открыто чужое окно, сборщик его не закрыл' }
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
'''


def resave(files, folder):
    """Открыть и сохранить каждый файл в PowerPoint. Чужой открытый PowerPoint не трогаем: приложение одно на всех."""
    script, names = folder / 'save.ps1', folder / 'files.txt'
    script.write_text(OFFICE, encoding='utf-8-sig')
    names.write_text('\n'.join(str(f) for f in files), encoding='utf-8')
    try:
        r = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(script), '-List', str(names)], capture_output=True, encoding='utf-8', errors='replace', timeout=600)
    except subprocess.TimeoutExpired as x:
        raise BuildError(f'PowerPoint не ответил за {x.timeout:.0f} с. Сборщик его не закрывал: в нём могли открыть чужой файл. Проверьте, закройте его и повторите. Без него: --no-office') from x
    except OSError as x:
        raise BuildError(f'PowerPoint не запустился: {x}. Без него: --no-office') from x
    if r.returncode == 5:
        raise BuildError('PowerPoint уже открыт. Сохраните свою работу, закройте его и повторите; чужие окна сборщик не трогает')
    if r.returncode or r.stdout.count('СОХРАНЕНО') != len(files):
        raise BuildError(f'PowerPoint не сохранил файлы (код {r.returncode}):\n{r.stdout}{r.stderr}')
    for line in re.findall(r'(?m)^ОСТАВЛЕНО.*$', r.stdout):
        print(line)


def save(path, data):
    tmp = path.with_name(f'{path.name}.{os.getpid()}.tmp')
    try:
        tmp.write_bytes(data)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def sign(path):
    """После PowerPoint в свойствах остаются имя пользователя компьютера и организация: вернуть автора."""
    out = path.with_suffix('.tmp')
    with zipfile.ZipFile(path) as src, zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename == 'docProps/core.xml':
                text, n = re.subn(r'(<cp:lastModifiedBy>).*?(</cp:lastModifiedBy>)', lambda m: m.group(1) + AUTHOR + m.group(2), data.decode('utf-8'), flags=re.S)
                if n != 1:
                    raise BuildError(f'{path.name}: в свойствах нет поля о последнем изменении')
                data = text.encode('utf-8')
            elif item.filename == 'docProps/app.xml':
                data = re.sub(r'<Company>.*?</Company>|<Manager>.*?</Manager>', '', data.decode('utf-8'), flags=re.S).encode('utf-8')
            dst.writestr(item, data)
    os.replace(out, path)


def main(argv=None):
    ap = argparse.ArgumentParser(description='Презентации занятий для PowerPoint')
    ap.add_argument('lessons', nargs='*', type=int, metavar='N', help='номера занятий, без них – все')
    ap.add_argument('--out', type=Path, default=ROOT / 'files')
    ap.add_argument('--no-office', action='store_true', help='не сохранять в PowerPoint')
    a = ap.parse_args(argv)
    numbers = a.lessons or [1, 2, 3, 4]
    if set(numbers) - {1, 2, 3, 4}:
        ap.error('занятия – от 1 до 4')
    try:
        a.out.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='pptx-', ignore_cleanup_errors=True) as tmp, Pictures() as pictures:
            made = []
            for n in numbers:
                deck = Deck(n, pictures).build()
                path = Path(tmp).resolve() / f'lesson-{n}.pptx'
                deck.prs.save(str(path))
                made.append((path, deck.total))
            if not a.no_office:
                resave([p for p, _ in made], Path(tmp).resolve())
                for p, _ in made:
                    sign(p)
            for p, total in made:
                save(a.out / p.name, p.read_bytes())
                print(f'{a.out / p.name}: слайдов {total}, {p.stat().st_size / 1048576:.1f} МБ')
    except (BuildError, OSError, KeyError) as x:
        print(f'НЕ СОБРАНО: {type(x).__name__ + ": " if not isinstance(x, BuildError) else ""}{x}', file=sys.stderr)
        return 3
    return 0


if __name__ == '__main__':
    sys.exit(main())
