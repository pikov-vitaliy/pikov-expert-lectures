"""DOCX из разметки _src/kit и лист самопроверки из selfcheck.json. Тексты берутся из исходников при каждой сборке."""
import datetime
import re
from collections import Counter
from typing import NamedTuple
from urllib.parse import urljoin

import pymupdf
from bs4 import Comment, NavigableString
from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_ROW_HEIGHT_RULE, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Mm, Pt, RGBColor

import core
from core import HOST, NOTES, SRC, BuildError, Sources, load, read_fragment, soup_of
from office import AUTHOR, run
from tables import DIRS

SITE = HOST.split('//')[1].strip('/')
INK, SOFT, STAMP, LINE, PALE = '1D2126', '555B63', '2B2F8F', 'A9AEB6', 'ECEDF6'
FONT = 'Arial'
PAGE_W, LEFT, RIGHT = 210, 24, 18
WIDTH = PAGE_W - LEFT - RIGHT
LOW = 8.6
SHORT = re.compile(r'^(№|\w+ или \w+|день|дата|срок|пункт|минут\w*|рабочий день|сборка|занятие|кто( отвечает| займётся)?|процесс)$', re.I)

# что собирать: page – разделы с новой страницы, toc – уровни оглавления, cards – часть с карточкой и листом для записей на своей странице, sources – список источников после первого раздела, а не в конце
KIT = {
    'workbook': dict(page=lambda i, s: i > 1, cards=True, toc=1, sources=True, owner=True),
    'blanks': dict(page=lambda i, s: i > 0, cards=False, toc=0, sources=False, owner=False),
    'teacher-plan': dict(page=lambda i, s: i == 0 or re.match(r'lesson-|questions|short', s) is not None, cards=False, toc=2, sources=False, owner=False),
}


def nbsp(text):
    """Как на сайте, плюс случаи, которые заметны в узких столбцах на бумаге."""
    text = re.sub(r'(?<=\d) (?=(?:минут|слайд|рабоч|предупрежд|план|регламент|вопрос)\w*)', '\u00a0', core.nbsp(text))
    text = re.sub(r'\b(д|ул|г)\. (?=[\dА-ЯЁ])', lambda m: m[1] + '.\u00a0', text)
    text = re.sub(r'(?<=[а-яё]) (?=\d+(?:[–.,]\d+)*(?:\)|$))', '\u00a0', text)
    return re.sub(r'(?<=\d)-(?=ст\b)|(?<=, З)-(?=\d)', '\u2011', text)


def el(tag, **attrs):
    e = OxmlElement(tag)
    for k, v in attrs.items():
        e.set(qn('w:' + k), str(v))
    return e


def border(ppr, **sides):
    box = el('w:pBdr')
    for side in ('top', 'left', 'bottom', 'right'):
        if side in sides:
            size, space, color = sides[side]
            box.append(el('w:' + side, val='single', sz=size, space=space, color=color))
    ppr.insert_element_before(box, 'w:shd', 'w:tabs', 'w:suppressAutoHyphens', 'w:spacing', 'w:ind', 'w:jc', 'w:outlineLvl')


class Fit(NamedTuple):
    """tight – самые низкие строки для записей, add – прибавка к ним в мм, split – последняя таблица с новой страницы."""
    tight: bool = False
    add: float = 0
    split: bool = False


class Part:
    """Кусок документа от одной новой страницы до следующей: заголовок и число строк для записей."""

    def __init__(self, title):
        self.title, self.rows, self.split = title, 0, False


class Paper:
    """Лист А4 со стилями, колонтитулами и блоками, из которых складывается документ."""

    def __init__(self, title, subject, sources, fit=None):
        """fit – как уложить часть: номер части – Fit."""
        self.doc, self.title, self.sources, self.used = Document(), title, sources, []
        self.fit, self.parts = fit or {}, [Part('')]
        self.gap = False
        self.setup(title, subject)
        self.styles()
        self.lists()
        self.running(title)

    # --- основа
    def setup(self, title, subject):
        p = self.doc.core_properties
        p.title, p.subject, p.author, p.last_modified_by, p.comments, p.keywords, p.language = title, subject, AUTHOR, AUTHOR, '', '', 'ru-RU'
        p.created = p.modified = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None, microsecond=0)
        p.revision = 1
        s = self.doc.sections[0]
        s.page_width, s.page_height = Mm(PAGE_W), Mm(297)
        s.left_margin, s.right_margin, s.top_margin, s.bottom_margin = Mm(LEFT), Mm(RIGHT), Mm(23), Mm(19)
        s.header_distance, s.footer_distance = Mm(11), Mm(9)
        s.different_first_page_header_footer = True
        settings = self.doc.settings.element
        compat = settings.find(qn('w:compat'))
        if compat is None:
            compat = el('w:compat')
            settings.insert_element_before(compat, 'w:docVars', 'w:rsids', 'm:mathPr', 'w:attachedSchema', 'w:themeFontLang', 'w:clrSchemeMapping', 'w:shapeDefaults', 'w:decimalSymbol', 'w:listSeparator')
        compat.append(el('w:compatSetting', name='compatibilityMode', uri='http://schemas.microsoft.com/office/word', val='15'))

    def style(self, name, base=None, size=None, bold=None, color=None, before=None, after=None, line=None, keep=None, kind=WD_STYLE_TYPE.PARAGRAPH, new=False):
        styles = self.doc.styles
        st = styles.add_style(name, kind, builtin=name.startswith('toc ')) if new else styles[name]
        if base:
            st.base_style = styles[base]
        rpr = st.element.get_or_add_rPr()
        old = rpr.find(qn('w:rFonts'))
        if old is not None:
            rpr.remove(old)
        rpr.insert(0, el('w:rFonts', ascii=FONT, hAnsi=FONT, cs=FONT, eastAsia=FONT))
        f = st.font
        if size:
            f.size = Pt(size)
        if bold is not None:
            f.bold = bold
        f.italic = False
        if color:
            f.color.rgb = RGBColor.from_string(color)
        if kind == WD_STYLE_TYPE.PARAGRAPH:
            pf = st.paragraph_format
            for key, v in (('space_before', before), ('space_after', after)):
                if v is not None:
                    setattr(pf, key, Pt(v))
            if line:
                pf.line_spacing = line
            if keep is not None:
                pf.keep_with_next = keep
        return st

    def styles(self):
        s = self.style
        normal = s('Normal', size=10.5, color=INK, before=0, after=6, line=1.16)
        normal.element.get_or_add_rPr().append(el('w:lang', val='ru-RU', eastAsia='ru-RU', bidi='ar-SA'))
        normal.paragraph_format.widow_control = True
        title = s('Title', size=27, bold=True, color=STAMP, before=0, after=6, line=1.0)
        for old in title.element.pPr.findall(qn('w:pBdr')):
            title.element.pPr.remove(old)
        s('Heading 1', size=18, bold=True, color=STAMP, before=22, after=7, line=1.05, keep=True)
        s('Heading 2', size=13, bold=True, color=INK, before=15, after=5, line=1.05, keep=True)
        s('Heading 3', size=10.5, bold=True, color=INK, before=9, after=2, line=1.1, keep=True)
        s('Подзаголовок вне оглавления', 'Heading 2', new=True)
        s('Лид', 'Normal', size=12.5, color=SOFT, after=8, line=1.2, new=True)
        s('Подпись', 'Normal', size=9.5, color=SOFT, after=4, new=True)
        s('Заголовок оглавления', 'Normal', size=13, bold=True, before=14, after=5, keep=True, new=True)
        for n, indent, bold in ((1, 0, False), (2, 6, False)):
            st = s(f'toc {n}', 'Normal', size=10.5 if n == 1 else 9.5, bold=bold, color=INK if n == 1 else SOFT, before=0, after=4.5 if n == 1 else 1.5, line=1.05, new=True)
            st.paragraph_format.left_indent, st.paragraph_format.right_indent = Mm(indent), Mm(10)
            st.paragraph_format.tab_stops.add_tab_stop(Mm(WIDTH), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
        s('Список', 'Normal', after=3.5, new=True)
        note = s('Плашка', 'Normal', size=10, after=0, line=1.14, new=True)
        note.paragraph_format.left_indent = Mm(4.5)
        border(note.element.get_or_add_pPr(), left=(24, 9, STAMP))
        s('Вид плашки', 'Плашка', size=8.5, bold=True, color=STAMP, keep=True, new=True)
        s('Ячейка', 'Normal', size=9.5, before=1.5, after=1.5, line=1.08, new=True)
        s('Шапка таблицы', 'Ячейка', size=9, bold=True, keep=True, new=True)
        s('Клетка', 'Ячейка', new=True).paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
        s('Просвет', 'Normal', size=5, after=0, line=1.0, new=True)
        for name in ('Header', 'Footer'):
            tabs = s(name, size=8.5, color=SOFT, after=0).element.pPr.find(qn('w:tabs'))
            if tabs is not None:
                tabs.getparent().remove(tabs)
        s('Источник в тексте', size=8.5, color=SOFT, kind=WD_STYLE_TYPE.CHARACTER, new=True)
        s('Ссылка', color=STAMP, kind=WD_STYLE_TYPE.CHARACTER, new=True).font.underline = True

    def lists(self):
        part = self.doc.part.numbering_part.element
        ids = [int(a.get(qn('w:abstractNumId'))) for a in part.findall(qn('w:abstractNum'))]
        self.abstract, base = {}, max(ids, default=0) + 1
        first = part.find(qn('w:num'))
        marks = {'dash': ('bullet', '–', FONT, 5), 'box': ('bullet', '\uf0a8', 'Wingdings', 6), 'number': ('decimal', '%1.', FONT, 6)}
        for i, (name, (fmt, text, font, hang)) in enumerate(marks.items(), base):
            w = Mm(hang).twips
            size = '<w:sz w:val="26"/>' if name == 'box' else ''
            a = parse_xml(f'<w:abstractNum {nsdecls("w")} w:abstractNumId="{i}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="{fmt}"/>'
                          f'<w:lvlText w:val="{text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="{w}" w:hanging="{w}"/></w:pPr><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:cs="{font}" w:hint="default"/>'
                          f'<w:color w:val="{STAMP}"/>{size}</w:rPr></w:lvl></w:abstractNum>')
            first.addprevious(a) if first is not None else part.append(a)
            self.abstract[name] = i
        self.numbering = part

    def new_list(self, kind):
        num = self.numbering.add_num(self.abstract[kind])
        if kind == 'number':
            num.add_lvlOverride(ilvl=0).add_startOverride(1)
        return num.numId

    def running(self, title):
        s = self.doc.sections[0]
        p = s.header.paragraphs[0]
        p.paragraph_format.tab_stops.add_tab_stop(Mm(WIDTH), WD_TAB_ALIGNMENT.RIGHT)
        border(p._p.get_or_add_pPr(), bottom=(4, 4, LINE))
        p.add_run(nbsp(title) + '\t')
        self.link(p, SITE, HOST, None)
        for footer in (s.footer, s.first_page_footer):
            p = footer.paragraphs[0]
            p.style = self.doc.styles['Footer']
            p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
            self.field(p, 'PAGE', '1')
            p.add_run(' из ')
            self.field(p, 'NUMPAGES', '1')

    @staticmethod
    def field(p, code, shown):
        for kind, text in (('begin', None), (None, code), ('separate', None), ('text', shown), ('end', None)):
            r = p.add_run()
            if kind == 'text':
                r.text = text
            elif kind:
                r._r.append(el('w:fldChar', fldCharType=kind))
            else:
                t = el('w:instrText')
                t.set(qn('xml:space'), 'preserve')
                t.text = f' {text} '
                r._r.append(t)

    def link(self, p, text, url, style):
        rid = p.part.relate_to(url, RELATIONSHIP_TYPE.HYPERLINK, is_external=True)
        run = p.add_run(text, style=style)
        h = el('w:hyperlink', history='1')
        h.set(qn('r:id'), rid)
        run._r.addprevious(h)
        h.append(run._r)

    # --- блоки
    def para(self, style='Normal'):
        p = self.doc.add_paragraph(style=self.doc.styles[style])
        if self.gap:
            own = p.style.paragraph_format.space_before
            if own is None or own < Pt(9):
                p.paragraph_format.space_before = Pt(9)
            self.gap = False
        return p

    def gap_line(self, size, keep=False):
        p = self.doc.add_paragraph(style=self.doc.styles['Просвет'])
        p.paragraph_format.line_spacing = Pt(size)
        p.paragraph_format.keep_with_next = keep or None
        self.gap = False

    def part_fit(self):
        return self.fit.get(len(self.parts) - 1, Fit())

    def heading(self, level, text, page=False, listed=True, part=True):
        if page and part:
            self.parts.append(Part(re.sub(r'\s+', ' ', text)))
        p = self.para(f'Heading {level}' if listed else 'Подзаголовок вне оглавления')
        p.paragraph_format.page_break_before = page or None
        if page:
            p.paragraph_format.space_before = Pt(0)
        return p

    def contents(self, levels):
        self.para('Заголовок оглавления').add_run('Содержание')
        self.field(self.para('toc 1'), rf'TOC \o "1-{levels}" \h \z', 'Обновите оглавление: клавиша F9')

    def table(self, widths, head, rows, answers=False, height=None, numbers=(), bold_first=False):
        self.parts[-1].rows += len(rows) if height else 0
        if height:
            fit, small = self.part_fit(), len(widths) == 1 or len(rows) > 20
            height = min(11 if small else height + 7, (LOW if small else LOW + 1) + fit.add if fit.tight else height + fit.add)
        """rows – строки из функций, каждая заполняет свою ячейку. answers – таблица для записей, с полной сеткой."""
        if self.gap:
            self.gap_line(9)
        t = self.doc.add_table(rows=len(rows) + 1, cols=len(widths))
        t.alignment, t.autofit = WD_TABLE_ALIGNMENT.LEFT, False
        pr = t._tbl.tblPr
        for old in pr.findall(qn('w:tblW')):
            pr.remove(old)
        pr.insert_element_before(el('w:tblW', w=sum(Mm(w).twips for w in widths), type='dxa'), 'w:jc', 'w:tblInd', 'w:tblBorders', 'w:tblLayout', 'w:tblCellMar', 'w:tblLook')
        box = el('w:tblBorders')
        grid = answers and {k: (6, '7C828B') for k in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV')} or {'top': (10, INK), 'bottom': (8, INK), 'insideH': (4, LINE)}
        for side in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
            if side in grid:
                box.append(el('w:' + side, val='single', sz=grid[side][0], space=0, color=grid[side][1]))
        pr.insert_element_before(box, 'w:shd', 'w:tblLayout', 'w:tblCellMar', 'w:tblLook')
        pr.insert_element_before(parse_xml(f'<w:tblCellMar {nsdecls("w")}><w:top w:w="28" w:type="dxa"/><w:left w:w="96" w:type="dxa"/><w:bottom w:w="28" w:type="dxa"/><w:right w:w="96" w:type="dxa"/></w:tblCellMar>'), 'w:tblLook')
        for col, w in zip(t._tbl.tblGrid.findall(qn('w:gridCol')), widths):
            col.set(qn('w:w'), str(Mm(w).twips))
        together = len(rows) <= (9 if answers else 5)
        cells = [c for r in t.rows for c in r.cells]
        n = len(widths)
        for r, row in enumerate(t.rows):
            trpr = row._tr.get_or_add_trPr()
            trpr.append(el('w:cantSplit'))
            if r == 0:
                trpr.append(el('w:tblHeader'))
            elif height:
                row.height, row.height_rule = Mm(height), WD_ROW_HEIGHT_RULE.AT_LEAST
            for c in range(n):
                cell = cells[r * n + c]
                cell.width = Mm(widths[c])
                p = cell.paragraphs[0]
                if r == 0:
                    p.style = self.doc.styles['Шапка таблицы']
                    cell._tc.get_or_add_tcPr().append(el('w:shd', val='clear', color='auto', fill=PALE))
                    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.BOTTOM
                    head[c](p, cell)
                else:
                    p.style = self.doc.styles['Клетка' if c in numbers else 'Ячейка']
                    rows[r - 1][c](p, cell)
                    if bold_first and c == 0:
                        for run in p.runs:
                            run.bold = True
                if r == 0 or (r < len(rows) and (together or r == 1 or r == len(rows) - 1)):
                    for q in cell.paragraphs:
                        q.paragraph_format.keep_with_next = True
        self.gap = True
        return t

    def refs(self, p, group, where, last, plain=False):
        """Короткие подписи, как на сайте: повторный источник в том же блоке не называется дважды."""
        if not plain:
            p.add_run(' (', style='Источник в тексте')
        for i, (key, point) in enumerate(group):
            text = nbsp(self.sources.text(key, point, where, short=key == last and bool(point)))
            if len(text) <= 26:
                text = text.replace(' ', '\u00a0').replace(',\u00a0', ', ')
            if i:
                p.add_run('; ', style='Источник в тексте')
            url = self.sources.get(key, where).get('url')
            if url:
                self.link(p, text, url, 'Источник в тексте')
            else:
                p.add_run(text, style='Источник в тексте')
            last = key
            if key not in self.used:
                self.used.append(key)
        if not plain:
            p.add_run(')', style='Источник в тексте')
        return last

    def books(self, where, level=1):
        self.heading(level, '').add_run('Источники')
        num = self.new_list('dash')
        for key in sorted(self.used, key=list(self.sources.items).index):
            x = self.sources.get(key, where)
            p = self.item(num)
            p.add_run(nbsp(x['title'] + (', ' + x['edition'] if x.get('edition') else '') + '. '))
            if x.get('url'):
                self.link(p, x['url'], x['url'], 'Ссылка')
            else:
                p.add_run('Открытой страницы с текстом нет')
            p.add_run(nbsp(f'. Проверено {x["checked"]}'))

    def item(self, num, style='Список'):
        p = self.para(style)
        ppr = p._p.get_or_add_pPr()
        pr = ppr.get_or_add_numPr()
        pr.get_or_add_ilvl().val, pr.get_or_add_numId().val = 0, num
        return p


class Reader:
    """Читает разметку автора и складывает её на лист. Незнакомый тег – ошибка, а не пропуск."""

    INLINE = {'strong', 'b', 'em', 'i', 'a', 'ref', 'br', 'span', 'code'}

    def __init__(self, paper, where, opts):
        self.p, self.where, self.opts = paper, where, opts
        self.head, self.repeats = '', Counter()

    def fail(self, node, why):
        raise BuildError(f'{self.where}: {why}: {str(node)[:120]}')

    @staticmethod
    def kids(node):
        return [k for k in node.children if not isinstance(k, Comment) and not (isinstance(k, NavigableString) and not k.strip())]

    def inline(self, p, node, bold=None, state=None, lone=False):
        state = state if state is not None else {'last': None}
        kids = [k for k in node.children if not isinstance(k, Comment)]
        i, tail = 0, ''
        while i < len(kids):
            k = kids[i]
            i += 1
            if isinstance(k, NavigableString):
                text = re.sub(r'\s+', ' ', str(k))
                if i < len(kids) and getattr(kids[i], 'name', None) == 'ref':
                    text = text.rstrip()
                    tail = re.search(r'[,;:.]?$', text)[0]  # на сайте ссылка стоит после знака, на листе скобка – перед ним
                    text = text[:len(text) - len(tail)]
                if not p.runs and not p._p.findall(qn('w:hyperlink')):
                    text = text.lstrip()
                if i == len(kids) and state.get('depth', 0) == 0:
                    text = text.rstrip()
                if text:
                    p.add_run(nbsp(text)).bold = bold
                continue
            if k.name not in self.INLINE:
                self.fail(k, f'внутри строки не ожидался тег <{k.name}>')
            if k.name == 'ref':
                group = [(k.get('s', ''), k.get('p', ''))]
                while i < len(kids) and (getattr(kids[i], 'name', None) == 'ref' or (isinstance(kids[i], NavigableString) and not kids[i].strip() and i + 1 < len(kids) and getattr(kids[i + 1], 'name', None) == 'ref')):
                    if getattr(kids[i], 'name', None) == 'ref':
                        group.append((kids[i].get('s', ''), kids[i].get('p', '')))
                    i += 1
                state['last'] = self.p.refs(p, group, self.where, state['last'], plain=lone)
                if tail:
                    p.add_run(tail).bold = bold
                    tail = ''
            elif k.name == 'br':
                p.add_run().add_break()
            elif k.name == 'a':
                self.p.link(p, nbsp(k.get_text(' ', strip=True)), urljoin(HOST, k.get('href') or self.fail(k, 'ссылка без адреса')), 'Ссылка')
            else:
                state['depth'] = state.get('depth', 0) + 1
                self.inline(p, k, True if k.name in ('strong', 'b') else bold, state)
                state['depth'] -= 1

    def cell(self, td):
        kids = self.kids(td)
        lone = bool(kids) and all(getattr(k, 'name', None) == 'ref' for k in kids)
        if any(getattr(k, 'name', None) == 'p' for k in kids):
            if any(getattr(k, 'name', None) != 'p' for k in kids):
                self.fail(td, 'в ячейке смешаны абзацы и строки')

            def fill(p, cell):
                for n, k in enumerate(kids):
                    self.inline(p if n == 0 else cell.add_paragraph(style=p.style), k)
            return fill
        return lambda p, cell: self.inline(p, td, lone=lone)

    def table(self, t):
        head = t.select('thead tr')
        if len(head) != 1:
            self.fail(t, 'в таблице нужна одна строка шапки')
        ths, rows = head[0].find_all('th', recursive=False), [r.find_all(['td', 'th'], recursive=False) for r in t.select('tbody tr')]
        if not rows or any(len(r) != len(ths) for r in rows):
            self.fail(t, 'в строках разное число ячеек')
        if t.select('[colspan], [rowspan]'):
            self.fail(t, 'объединённые ячейки не поддерживаются')
        texts = [[self.shown(c) for c in r] for r in rows]
        heads = [self.shown(h) for h in ths]
        blank = [all(not r[c] for r in texts) for c in range(len(ths))]
        answers = any(not x for r in texts for x in r)
        widths = self.widths(heads, texts, blank)
        height = self.height(texts, len(ths)) if answers else None
        first = not answers and len(ths) <= 3 and max(len(r[0]) for r in texts) <= 62
        self.p.table(widths, [self.cell(h) for h in ths], [[self.cell(c) for c in r] for r in rows], answers, height, bold_first=first)

    def shown(self, node):
        copy = soup_of(str(node))
        for r in copy.find_all('ref'):
            r.replace_with(' ' + self.p.sources.text(r.get('s', ''), r.get('p', ''), self.where))
        return re.sub(r'\s+', ' ', copy.get_text()).strip()

    @staticmethod
    def height(texts, cols):
        n = len(texts)
        if cols == 1:
            return 9.5
        return 8.6 if n > 20 else 14 if n > 11 else 15 if n > 6 else 16

    @staticmethod
    def widths(heads, texts, blank):
        """Ширина столбца: не уже самого длинного слова, остаток делится по объёму текста; поле для ответа – самое широкое."""
        low, want = [], []
        for c, h in enumerate(heads):
            col = [r[c] for r in texts]
            word = max(len(w) for x in [*col, h] for w in re.split(r'[\s\u00a0]|(?<=[-/])|(?<=\D–)', x) or [''])
            wide = 24.0 if SHORT.match(h) else 58.0 if sum(blank) < 2 else 40.0
            low.append(max(11.0, word * 1.98 + 4.2, wide if blank[c] and len(heads) > 1 else 0))
            full = max(len(x) for x in [*col, h]) * 1.85 + 4.5
            if blank[c]:
                want.append(24.0 if SHORT.match(h) else 95.0)
            else:
                mean = sum(map(len, col)) / len(col) * 1.85
                want.append(min(full, 30 + (mean * 34) ** 0.5 * 1.25))
        want = [max(a, b) for a, b in zip(want, low)]
        if sum(low) >= WIDTH:
            return [x * WIDTH / sum(low) for x in low]
        spare, extra = WIDTH - sum(low), sum(want) - sum(low)
        if extra <= 0:
            return [x + spare / len(low) for x in low]
        if extra < spare:  # столбцы уместились в одну строку: остаток – самому большому
            grow = [i for i, b in enumerate(blank) if b] or [want.index(max(want))]
            return [w + ((WIDTH - sum(want)) / len(grow) if i in grow else 0) for i, w in enumerate(want)]
        return [a + (b - a) * spare / extra for a, b in zip(low, want)]

    def block(self, k):
        if isinstance(k, NavigableString):
            self.fail(k, 'текст вне абзаца')
        cls, paper = k.get('class', []), self.p
        if k.name in ('h3', 'h4'):
            self.head = k.get_text(' ', strip=True)
            part = self.opts['cards'] and self.card(k)
            split = paper.part_fit().split and self.last_answers(k)
            paper.parts[-1].split |= split
            self.inline(paper.heading(int(k.name[1]) - 1, self.head, part or split, self.repeats[self.head] < 2, part), k)
        elif k.name == 'p':
            p = paper.para()
            self.inline(p, k)
            nxt = k.find_next_sibling()
            p.paragraph_format.keep_with_next = True if nxt is not None and (nxt.name == 'table' or (nxt.name in ('ul', 'ol', 'aside') and k.get_text().rstrip().endswith((':', '?')))) else None
        elif k.name in ('ul', 'ol'):
            num = paper.new_list('number' if k.name == 'ol' else 'box' if self.head.startswith('Проверьте') else 'dash')
            items = self.kids(k)
            for n, li in enumerate(items):
                if getattr(li, 'name', None) != 'li':
                    self.fail(li, 'в списке не ожидалось')
                p = paper.item(num)
                self.inline(p, li)
                p.paragraph_format.keep_with_next = True if n == 0 and len(items) > 1 or n == len(items) - 2 else None
        elif k.name == 'table':
            self.table(k)
        elif k.name == 'aside':
            kind = next((c for c in cls if c in NOTES), None) or self.fail(k, 'плашка без вида')
            paper.gap_line(7, keep=True)
            paper.para('Вид плашки').add_run(NOTES[kind])
            kids = self.kids(k)
            for n, q in enumerate(kids):
                if getattr(q, 'name', None) != 'p':
                    self.fail(q, 'в плашке ожидались только абзацы')
                p = paper.para('Плашка')
                self.inline(p, q)
                p.paragraph_format.keep_together = True
            paper.gap_line(9)
        elif k.name == 'div' and 'blank' in cls:
            for q in self.kids(k):
                self.block(q)
        elif k.name == 'details':
            kids = self.kids(k)
            if not kids or getattr(kids[0], 'name', None) != 'summary':
                self.fail(k, 'вопрос без summary')
            self.inline(paper.heading(3, ''), kids[0])
            for q in kids[1:]:
                self.block(q)
        else:
            self.fail(k, f'неизвестный блок <{k.name}>')

    @staticmethod
    def empty(table):
        return any(not c.get_text(strip=True) and c.find('ref') is None for c in table.find_all('td'))

    def card(self, h):
        """Верно, если под подзаголовком и готовая карточка, и лист для записей: такую часть раздают отдельной страницей."""
        under = [t for t in h.find_parent('section').find_all('table') if t.find_previous(h.name) is h]
        return len({self.empty(t) for t in under}) == 2

    @staticmethod
    def last_answers(h):
        """Верно, если под этим подзаголовком последняя из нескольких таблиц раздела: её можно начать с новой страницы."""
        tables = [t for t in h.find_parent('section').find_all('table') if Reader.empty(t)]
        return len(tables) > 1 and tables[-1].find_previous(['h3', 'h4']) is h

    def read(self, html):
        doc = soup_of(html)
        sections = self.kids(doc)
        if not sections or any(getattr(s, 'name', None) != 'section' for s in sections):
            raise BuildError(f'{self.where}: на верхнем уровне ожидались только разделы')
        times = self.times(doc)
        self.repeats = Counter(h.get_text(' ', strip=True) for h in doc.find_all('h3'))
        ids = [s.get('id', '') for s in sections]
        early = self.opts['sources']  # источники сразу после первого раздела, иначе в конце
        used_later = [r.get('s', '') for r in doc.find_all('ref')]
        for i, s in enumerate(sections):
            kids = self.kids(s)
            if not kids or getattr(kids[0], 'name', None) != 'h2':
                self.fail(s, 'раздел начинается не с h2')
            self.head = kids[0].get_text(' ', strip=True)
            h = self.p.heading(1, self.head, self.opts['page'](i, ids[i]))
            self.inline(h, kids[0])
            for name, time in times:
                if name in self.head:
                    self.p.para('Подпись').add_run(nbsp(time))
            for k in kids[1:]:
                self.block(k)
            if early and i == 0:
                self.p.used = list(dict.fromkeys(used_later))
                self.p.books(self.where, 2)
        if not early:
            self.p.books(self.where)

    def times(self, doc):
        """Время и порядок работы из первой таблицы тетради – подписью под заголовком задания."""
        t = doc.section.find('table')
        heads = [h.get_text(strip=True) for h in t.select('thead th')] if t else []
        if not t or not any(re.match(r'З-\d', r.get_text(strip=True)) for r in t.select('tbody tr')):
            return []
        out = []
        for r in t.select('tbody tr'):
            c = [x.get_text(' ', strip=True) for x in r.find_all('td')]
            m = re.match(r'З-\d\.\d\.', c[0])
            out.append((m[0] if m else c[0], '. '.join(f'{h}: {v}' for h, v in zip(heads[1:], c[1:]))))
        return out


def kit(name, out, sources, fit=None):
    opts, where = KIT[name], f'kit/{name}.html'
    meta, html = read_fragment(SRC / 'kit' / f'{name}.html')
    paper = Paper(meta['title'], meta['lead'], sources, fit)
    paper.para('Title').add_run(nbsp(meta['h1']))
    paper.para('Лид').add_run(nbsp(meta['lead']))
    p = paper.para('Подпись')
    p.add_run(f'{AUTHOR}, ')
    paper.link(p, SITE, HOST, 'Ссылка')
    if opts['owner']:
        paper.table([WIDTH * .62, WIDTH * .38], [text('Чья тетрадь'), text('Дата первого занятия')], [[text(''), text('')]], True, 11)
    if opts['toc']:
        paper.contents(opts['toc'])
    Reader(paper, where, opts).read(html)
    paper.doc.save(out)
    return paper.parts


def text(value, style=None):
    return lambda p, cell: p.add_run(nbsp(value), style=style) if value else None


def selfcheck(out, sources):
    """Самопроверка на бумаге: вопросы из selfcheck.json, вступление со страницы «Подготовка»."""
    items, where = load('selfcheck.json'), 'selfcheck.json'
    meta, html = read_fragment(SRC / 'pages' / 'prepare.html')
    part = soup_of(html).find(id='selfcheck')
    slot = part.select_one('[data-table="selfcheck"]') if part else None
    if slot is None:
        raise BuildError('pages/prepare.html: нет раздела #selfcheck с таблицей самопроверки')
    paper = Paper(part.h2.get_text(' ', strip=True), 'Сертификация процессов безопасной разработки', sources)
    reader = Reader(paper, 'prepare.html#selfcheck', {'cards': False})
    paper.para('Title').add_run(nbsp(paper.title)).font.size = Pt(21)
    for p in reversed(slot.find_previous_siblings('p')):
        reader.block(p)
    paper.table([WIDTH * .42, WIDTH * .38, WIDTH * .20], [text('Продукт'), text('Кто отвечал'), text('Дата')], [[text('')] * 3], True, 10)
    box = lambda p, cell: setattr(p.add_run('\uf0a8').font, 'size', Pt(17)) or mark(p.runs[-1])
    seen = 0
    for d, name in enumerate(DIRS, 1):
        rows = []
        for x in (x for x in items if x['dir'] == d):
            seen += 1
            rows.append([text(str(x['id'])), question(paper, x, where), box, box, box, text('')])
        if not rows:
            raise BuildError(f'{where}: нет вопросов по направлению {d}')
        paper.heading(1, '').add_run(f'{d}. {name}').font.size = Pt(14)
        w = [9, 88, 11, 18, 11]
        paper.table([*w, WIDTH - sum(w)], [text(t) for t in ('№', 'Вопрос и что держать под рукой', 'да', 'частично', 'нет', 'Заметка')], rows, True, 15, numbers=(2, 3, 4))
    if seen != len(items):
        raise BuildError(f'{where}: вопросов {len(items)}, по шести направлениям разошлось {seen}')
    paper.heading(1, '').add_run('Итог по шести направлениям').font.size = Pt(14)
    paper.table([62, 13, 19, 13, WIDTH - 107], [text(t) for t in ('Направление и число вопросов', 'да', 'частично', 'нет', 'Что сделаем первым, кто и когда')],
                [[text(f'{d}. {n}: {sum(x["dir"] == d for x in items)}')] + [text('')] * 4 for d, n in enumerate(DIRS, 1)], True, 13)
    for a in part.find_all('aside'):
        reader.block(a)
    p = paper.para()
    p.add_run(nbsp('С чего начать при ответе «нет» – на странице '))
    paper.link(p, f'{SITE}/prepare.html#selfcheck', HOST + 'prepare.html#selfcheck', 'Ссылка')
    paper.books(where)
    paper.doc.save(out)


def mark(run):
    fonts = run._r.get_or_add_rPr().get_or_add_rFonts()
    for k in ('ascii', 'hAnsi', 'cs'):
        fonts.set(qn('w:' + k), 'Wingdings')


def question(paper, x, where):
    def fill(p, cell):
        p.add_run(nbsp(x['q'])).bold = True
        q = cell.add_paragraph(style=p.style)
        q.add_run(nbsp('Под рукой: ' + x['show']))
        refs = [r.partition(':') for r in x['ref']]
        if refs:
            paper.refs(q, [(a, b) for a, _, b in refs], f'{where}, вопрос {x["id"]}', None)
    return fill


def measure(pdf, parts):
    """Для каждой части: сколько страниц заняла и сколько миллиметров занято и свободно на последней."""
    with pymupdf.open(pdf) as doc:
        marks, starts = [(re.sub(r'\s+', ' ', t).strip(), page) for _, t, page in doc.get_toc()], [1]
        at = 0
        for part in parts[1:]:
            want = re.sub(r'\s+', ' ', nbsp(part.title)).strip()
            while at < len(marks) and marks[at][0] != want:
                at += 1
            if at == len(marks):
                raise BuildError(f'{pdf.name}: в закладках PDF нет заголовка «{part.title}»')
            starts.append(marks[at][1])
            at += 1
        out = []
        for start, end in zip(starts, [*starts[1:], len(doc) + 1]):
            page, mm = doc[end - 2], 72 / 25.4
            top, bottom = 20 * mm, page.rect.height - 18 * mm
            ys = [b[3] for b in page.get_text('blocks') if b[3] <= bottom and b[1] > top] + [d['rect'].y1 for d in page.get_drawings() if top < d['rect'].y1 <= bottom]
            edge = max(ys, default=top)
            out.append((end - start, (edge - top) / mm, (bottom - edge) / mm))
        return out


def fitted(name, folder, sources):
    """Укладывает части по страницам: короткий хвост втягивает, лишнее место отдаёт полям для записей."""
    docx, pdf = folder / f'{name}.docx', folder / f'{name}.pdf'

    def attempt(fit):
        parts = kit(name, docx, sources, fit)
        run('word', [{'path': docx, 'pdf': pdf}])
        return parts, measure(pdf, parts)
    parts, base = attempt({})
    mine = [i for i, p in enumerate(parts) if p.rows]
    if not mine:
        return
    _, tight = attempt({i: Fit(tight=True) for i in mine if base[i][0] > 1})
    fit = {}
    for i in mine:
        if tight[i][0] < base[i][0]:
            fit[i] = Fit(tight=True)
        elif base[i][0] > 1 and base[i][1] < 75:
            fit[i] = Fit(split=True)
    parts, now = attempt(fit)
    useless = [i for i in fit if fit[i].split and (now[i][0] > base[i][0] or not parts[i].split)]
    if useless:
        fit = {i: f for i, f in fit.items() if i not in useless}
        parts, now = attempt(fit)
    grown = {i: fit.get(i, Fit())._replace(add=round(max(0, now[i][2] - 9) / parts[i].rows, 1)) if now[i][0] == 1 or fit.get(i, Fit()).split else fit.get(i, Fit()) for i in mine}
    _, last = attempt(grown)
    worse = [i for i in mine if last[i][0] > now[i][0]]
    if worse:
        attempt({**grown, **{i: fit.get(i, Fit()) for i in worse}})


def make(folder):
    """Собирает DOCX и PDF в папку, уже через Word. Возвращает имена: что отдать в DOCX, что в PDF."""
    sources = Sources(load('sources.json'))
    for name in KIT:
        fitted(name, folder, sources)
    selfcheck(folder / 'selfcheck.docx', sources)
    run('word', [{'path': folder / 'selfcheck.docx', 'pdf': folder / 'selfcheck.pdf'}])
    return {'docx': list(KIT), 'pdf': ['workbook', 'teacher-plan', 'selfcheck']}
