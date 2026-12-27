"""Проверка раздаточных файлов в files/: полнота, числа, шапки, формулы, свойства, запрещённые слова.

  python -X utf8 _build/test_files.py

Нужны Word и Excel: формулы самопроверки считает сам Excel, а «чужие» экземпляры в пробах закрытия – настоящие, но свои.
Пока идёт проверка, не открывайте документы Word и Excel. SDLC_FILES – другая папка с файлами,
SDLC_PRIVATE_WORDS – список слов, которых в файлах быть не должно, по одному в строке.
"""
import contextlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from collections import Counter
from unittest import mock
import zipfile
from html.parser import HTMLParser
from pathlib import Path

import pymupdf
from docx import Document
from docx.oxml.ns import qn
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / '_build'))
FILES = Path(os.environ.get('SDLC_FILES') or ROOT / 'files')
KIT, DATA = ROOT / '_src' / 'kit', ROOT / '_src' / 'data'
DOCX, PDF = ('workbook', 'blanks', 'teacher-plan'), ('workbook', 'teacher-plan', 'selfcheck')
SLIDES = [f'slides-{n}.pdf' for n in (1, 2, 3, 4)]
ALL = [f'{n}.docx' for n in DOCX] + ['processes.xlsx'] + sorted({f'{n}.pdf' for n in PDF} | {*SLIDES} | {p.name for p in FILES.glob('*.pdf')})  # каждый PDF папки, лишний тоже
TASKS = ['З-1.1', 'З-2.1', 'З-2.2', 'З-4.1', 'З-4.2', 'З-4.3']
SHEETS = ['Как пользоваться', '25 процессов', '118 требований', '98 артефактов', '51 документ', 'Самопроверка', 'Мой продукт']
LEAVES = {'h2', 'h3', 'h4', 'summary', 'p', 'li', 'td', 'th'}


def bare(text):
    """Без пробелов любого вида: переносы и неразрывные пробелы сравнению не мешают."""
    return re.sub(r'[\s\u00a0\u202f\u00ad]+', '', text).replace('\u2011', '-')


class Kit(HTMLParser):
    """Абзацы, ячейки и таблицы исходника своим разбором, без функций сборщика."""
    def __init__(self, name):
        super().__init__()
        self.leaves, self.tables, self.stack, self.section, self.count = [], [], [], '', 0
        self.feed((KIT / f'{name}.html').read_text(encoding='utf-8'))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'section':
            self.section, self.count = a.get('id', ''), self.count + 1
        elif tag == 'table':
            self.tables.append([])
        elif tag == 'tr':
            self.tables[-1].append([])
        elif tag == 'ref' and self.stack:
            self.stack[-1]['refs'] += re.findall(r'\d+(?:\.\d+)*', a.get('p', ''))
        if tag in LEAVES:
            leaf = {'tag': tag, 'text': '', 'refs': [], 'section': self.section, 'at': self.count}
            if tag in ('td', 'th'):
                leaf['col'] = len(self.tables[-1][-1])
                self.tables[-1][-1].append(leaf)
            self.stack.append(leaf)
            self.leaves.append(leaf)

    def handle_endtag(self, tag):
        if tag in LEAVES:
            self.stack.pop()

    def handle_data(self, data):
        if self.stack:
            self.stack[-1]['text'] += data


def paragraphs(name):
    """(текст без ссылок на источники, весь текст) каждого абзаца по порядку, вместе с таблицами."""
    out = []
    for p in Document(FILES / f'{name}.docx').element.body.iter(qn('w:p')):
        full = own = ''
        for r in p.iter(qn('w:r')):
            style = r.find(f'{qn("w:rPr")}/{qn("w:rStyle")}')
            text = ''.join(t.text or '' for t in r.iter(qn('w:t')))
            full += text
            own += '' if style is not None and style.get(qn('w:val')) in REF_IDS[name] else text
        if bare(full):
            out.append((bare(own), bare(full)))
    return out


def ref_ids(name):
    return {s.style_id for s in Document(FILES / f'{name}.docx').styles if s.name == 'Источник в тексте'}


REF_IDS = {n: ref_ids(n) for n in DOCX}


def data(name):
    return json.loads((DATA / f'{name}.json').read_text(encoding='utf-8'))


def docx_blocks(path):
    """Абзацы DOCX по порядку: (текст, пункт списка?, шапка таблицы, если абзац стоит в строке под ней)."""
    words, out = lambda el: bare(''.join(t.text or '' for t in el.iter(qn('w:t')))), []
    for p in Document(path).element.body.iter(qn('w:p')):
        if words(p):
            row = next(p.iterancestors(qn('w:tr')), None)
            top = None if row is None else row.getparent().find(qn('w:tr'))
            under = top is not None and row is not top and top.find(f'{qn("w:trPr")}/{qn("w:tblHeader")}') is not None
            out.append((words(p), p.find(f'{qn("w:pPr")}/{qn("w:numPr")}') is not None, words(top) if under else ''))
    return out


def pdf_pages(path):
    """Текст страниц PDF без колонтитулов и без точек, которыми Word ведёт строку оглавления к номеру."""
    with pymupdf.open(path) as doc:
        return [re.sub(r'\.{4,}', '', bare(p.get_text(clip=(0, 50, p.rect.width, p.rect.height - 45)))) for p in doc]


def difference(docx, pdf):
    """Первое место, где PDF расходится с DOCX, или None. Лишними в PDF могут быть только знак пункта списка и шапка таблицы, повторённая на новой странице."""
    pages, rest, blocks = pdf_pages(pdf), '', docx_blocks(docx)
    for text, item, head in blocks:
        if not rest and pages:
            rest = pages.pop(0)
            if head and rest.startswith(head):
                rest = rest[len(head):]
        if item:
            rest = re.sub(r'^(?:–|\uf0a8|\d+\.)', '', rest)
        while len(rest) < len(text) and pages:  # абзац переходит на следующую страницу
            rest += pages.pop(0)
        if not rest.startswith(text):
            return f'в DOCX «{text[:80]}», в PDF «{rest[:80]}»'
        rest = rest[len(text):]
    return f'в PDF лишнее: «{(rest + "".join(pages))[:80]}»' if rest or pages else None


DIRS = Counter(sorted(x['dir'] for x in data('selfcheck')))  # направление: число вопросов


def pdf_text(name):
    with pymupdf.open(FILES / f'{name}.pdf') as doc:
        return [p.get_text() for p in doc]


def book(**keys):
    return load_workbook(FILES / 'processes.xlsx', **keys)


def column(ws, n):
    out, r = [], 5
    while ws.cell(r, 1).value is not None:
        out.append(ws.cell(r, n).value)
        r += 1
    return out


class Docs(unittest.TestCase):
    def test_text_complete_and_in_order(self):
        """Каждый заголовок, абзац и ячейка исходника стоит в DOCX отдельным абзацем и в том же порядке."""
        for name in DOCX:
            leaves = [x for x in Kit(name).leaves if bare(x['text'])]
            self.assertGreater(len(leaves), 100, name)
            rows, at, lost = paragraphs(name), 0, []
            for x in leaves:
                want = bare(x['text'])
                hit = next((i for i in range(at, len(rows)) if rows[i][0] == want), None)
                if hit is None:
                    lost.append(f'{x["section"]} <{x["tag"]}> {x["text"].strip()[:90]}')
                    continue
                missing = [n for n in x['refs'] if n not in rows[hit][1]]
                self.assertFalse(missing, f'{name}: в абзаце нет пунктов {missing}: {x["text"][:90]}')
                at = hit + 1
            self.assertEqual(lost, [], f'{name}: не дошло {len(lost)} из {len(leaves)}')

    def test_no_mark_before_bracket(self):
        for name in DOCX:
            found = [m for _, full in paragraphs(name) for m in re.findall(r'.{0,25}[,;:]\((?:приказ|ГОСТ|п\.|пп\.|приложение|Положение).{0,20}', full)]
            self.assertEqual(found, [], name)

    def test_tables(self):
        """Строк, столбцов и пустых полей столько же, сколько в исходнике; шапка повторяется, строки не рвутся."""
        for name in DOCX:
            want = [(len(t), len(t[0]), sum(not bare(c['text']) and not c['refs'] for r in t for c in r)) for t in Kit(name).tables]
            got = []
            if name == 'workbook':
                want.insert(0, (2, 2, 2))  # «Чья тетрадь» и дата: строку добавляет сборщик
            for t in Document(FILES / f'{name}.docx').tables:
                trs = t._tbl.tr_lst
                if trs[0].find(f'{qn("w:trPr")}/{qn("w:tblHeader")}') is None:
                    self.assertEqual(len(t.columns), 1, f'{name}: таблица без повторяемой шапки: {t.cell(0, 0).text[:60]}')
                    continue
                self.assertTrue(all(tr.find(f'{qn("w:trPr")}/{qn("w:cantSplit")}') is not None for tr in trs), f'{name}: строка может разорваться: {t.cell(0, 0).text[:60]}')
                got.append((len(trs), len(t.columns), sum(not bare(c.text) for r in t.rows for c in r.cells)))
            self.assertEqual(got, want, name)

    def test_answer_rows_height(self):
        """Строка, где надо писать, не ниже 8 мм."""
        seen = 0
        for name in ('workbook', 'blanks'):
            for t in Document(FILES / f'{name}.docx').tables:
                for r in t.rows[1:]:
                    if any(not c.text.strip() for c in r.cells):
                        seen += 1
                        self.assertGreaterEqual((r.height.mm if r.height else 0), 8, f'{name}: {r.cells[0].text[:60]}')
        self.assertGreater(seen, 50)

    def test_headings_contents_and_running_titles(self):
        for name in DOCX:
            doc = Document(FILES / f'{name}.docx')
            styles = {p.style.style_id for p in doc.paragraphs}
            self.assertTrue({'Heading1', 'Heading2'} <= styles, f'{name}: {styles}')
            xml = doc.element.xml
            self.assertEqual('TOC \\' in xml, name != 'blanks', f'{name}: оглавление')
            if name != 'blanks':
                heads = [bare(p.text) for p in doc.paragraphs if p.style.name == 'Heading 1']
                toc = [re.sub(r'\d+$', '', bare(p.text)) for p in doc.paragraphs if p.style.name.lower() == 'toc 1' and bare(p.text)]
                self.assertEqual(toc, heads, f'{name}: оглавление расходится с заголовками')
            foot = ''.join(p._p.xml for s in doc.sections for part in (s.header, s.footer, s.first_page_header, s.first_page_footer) for p in part.paragraphs)
            self.assertIn('fstec-sdlc.pikov.expert', foot)
            self.assertIn('PAGE', foot)
            size = doc.sections[0]
            self.assertEqual((round(size.page_width.mm), round(size.page_height.mm)), (210, 297))

    def test_tasks_in_workbook(self):
        heads = [p.text for p in Document(FILES / 'workbook.docx').paragraphs if p.style.name == 'Heading 1']
        for task in TASKS:
            self.assertTrue(any(h.replace('\u2011', '-').startswith(task) for h in heads), f'{task} нет среди {heads}')

    def test_blanks_on_own_pages(self):
        own = [p.text for p in Document(FILES / 'blanks.docx').paragraphs if p.style.name == 'Heading 1' and p.paragraph_format.page_break_before]
        want = [bare(x['text']) for x in Kit('blanks').leaves if x['tag'] == 'h2'][1:]  # первый раздел – как пользоваться
        self.assertEqual([bare(h) for h in own][:len(want)], want, 'бланк начинается не с новой страницы')
        kit = Kit('blanks')
        forms = {c['section'] + str(c['at']) for t in kit.tables for r in t for c in r if not bare(c['text']) and not c['refs']}
        self.assertEqual(len(forms), 8, 'бланков с пустыми полями')

    def test_blank_pages_are_filled(self):
        """Бланк не начинается с почти пустой страницы: если он продолжается дальше, лист занят больше чем наполовину."""
        from office import run
        with tempfile.TemporaryDirectory() as tmp:
            pdf = Path(tmp) / 'blanks.pdf'
            run('word', [{'path': FILES / 'blanks.docx', 'check': True, 'pdf': pdf}])
            with pymupdf.open(pdf) as doc:
                pages = []
                for p in doc:
                    lines = [(l['bbox'][3], max(s['size'] for s in l['spans'])) for b in p.get_text('dict')['blocks'] for l in b.get('lines', []) if 50 < l['bbox'][3] < p.rect.height - 50]
                    pages.append((min(lines)[1] > 15, max(lines)[0] / p.rect.height))
        self.assertGreater(len(pages), 8)
        self.assertGreater(sum(new for new, _ in pages), 8, 'разделы с новой страницы')
        thin = [i for i, (_, fill) in enumerate(pages[:-1], 1) if not pages[i][0] and fill < 0.5]
        self.assertEqual(thin, [], 'страницы заняты меньше чем наполовину, хотя бланк продолжается')

    def test_no_answers_in_workbook(self):
        """Ответы из плана преподавателя не попали в тетрадь."""
        cells = {x['text'].strip() for x in Kit('teacher-plan').leaves if x['tag'] == 'td' and x['col'] and re.match(r'z-|chain', x['section']) and len(x['text'].strip()) > 25}
        # таблицы тетради без пустых полей – исходные данные задания, их выдают слушателю намеренно
        cells -= {c['text'].strip() for t in Kit('workbook').tables if all(bare(x['text']) or x['refs'] for r in t for x in r) for r in t for c in r}
        self.assertGreater(len(cells), 30)
        for source, text in (('docx', bare(''.join(f for _, f in paragraphs('workbook')))), ('pdf', bare(''.join(pdf_text('workbook'))))):
            found = [c for c in cells if bare(c) in text]
            self.assertEqual(found, [], f'ответы в тетради, {source}')


class Paper(unittest.TestCase):
    def test_pages_have_text(self):
        for name, low in (('workbook', 10), ('teacher-plan', 10), ('selfcheck', 3)):
            pages = pdf_text(name)
            self.assertGreaterEqual(len(pages), low, name)
            for i, text in enumerate(pages, 1):
                self.assertGreater(len(bare(text)), 150, f'{name}.pdf: страница {i} почти пустая')

    def test_pdf_same_as_docx(self):
        """PDF сделан из того же текста: каждый заголовок DOCX есть в PDF."""
        for name in ('workbook', 'teacher-plan'):
            text = bare(''.join(pdf_text(name)))
            heads = [bare(p.text) for p in Document(FILES / f'{name}.docx').paragraphs if p.style.name.startswith('Heading')]
            self.assertGreater(len(heads), 5)
            self.assertEqual([h for h in heads if h not in text], [], name)
            docx = FILES / f'{name}.docx'
            self.assertGreater(len(docx_blocks(docx)), 300, name)
            self.assertIsNone(difference(docx, FILES / f'{name}.pdf'), name)

    def test_difference_sees_changes(self):
        """Проба сверки: заголовки прежние, а изменён один абзац, переставлены строки таблицы, пропал абзац в середине, пропала последняя строка."""
        def other_text(doc):
            run = next(p for p in doc.paragraphs if p.style.name == 'Normal' and len(p.text) > 80).runs[0]
            run.text = 'Иначе' + run.text

        def rows(doc):
            t = next(t for t in doc.tables if len(t.rows) > 3 and t.cell(1, 0).text != t.cell(2, 0).text)
            t.rows[1]._tr.addprevious(t.rows[2]._tr)

        def middle(doc):
            p = [p for p in doc.paragraphs if p.style.name == 'Normal' and p.text][3]._p
            p.getparent().remove(p)

        def last(doc):
            tr = [r for r in doc.tables[-1].rows if any(c.text.strip() for c in r.cells)][-1]._tr
            tr.getparent().remove(tr)
        heads = lambda doc: [p.text for p in doc.paragraphs if p.style.name.startswith('Heading')]
        with tempfile.TemporaryDirectory() as tmp:
            for change, says in ((other_text, 'в DOCX «Иначе'), (rows, 'в DOCX «'), (middle, 'в DOCX «'), (last, 'в PDF лишнее')):
                doc = Document(FILES / 'workbook.docx')
                was = heads(doc)
                change(doc)
                self.assertEqual(heads(doc), was, change.__name__)
                doc.save(Path(tmp) / 'x.docx')
                self.assertIn(says, difference(Path(tmp) / 'x.docx', FILES / 'workbook.pdf') or 'расхождения нет', change.__name__)

    def test_no_heading_at_page_end(self):
        """Заголовок не стоит последней строкой страницы: под ним есть текст или таблица."""
        seen = 0
        for name in ('workbook', 'teacher-plan', 'selfcheck'):
            with pymupdf.open(FILES / f'{name}.pdf') as doc:
                for i, page in enumerate(doc, 1):
                    lines = sorted((l['bbox'][3], max(s['size'] for s in l['spans'] if bare(s['text']) and 'Wingdings' not in s['font']), ''.join(s['text'] for s in l['spans']))
                                   for b in page.get_text('dict')['blocks'] for l in b.get('lines', []) if any(bare(s['text']) and 'Wingdings' not in s['font'] for s in l['spans']))
                    body = [l for l in lines if l[0] < page.rect.height - 50]
                    seen += sum(size > 11.5 for _, size, _ in body)
                    self.assertLess(body[-1][1], 11.5, f'{name}.pdf, стр. {i}: заголовок внизу страницы: {body[-1][2]}')
        self.assertGreater(seen, 40)

    def test_selfcheck(self):
        text = bare(''.join(pdf_text('selfcheck')))
        items = data('selfcheck')
        self.assertEqual(len(items), 30)
        for x in items:
            self.assertIn(bare(x['q']), text, x['id'])
            self.assertIn(bare(x['show']), text, x['id'])
        with pymupdf.open(FILES / 'selfcheck.pdf') as doc:
            boxes = sum('Wingdings' in s['font'] and bare(s['text']) != '' for p in doc for b in p.get_text('dict')['blocks'] for l in b.get('lines', []) for s in l['spans'])
            links = {l.get('uri') for p in doc for l in p.get_links()}
        self.assertEqual(boxes, 90, 'клеток для ответа должно быть по три на вопрос')
        self.assertTrue(any((u or '').startswith('https://fstec-sdlc.pikov.expert') for u in links), links)
        total = ''.join(pdf_text('selfcheck')).rpartition('Итог по шести')[2]
        for d, n in DIRS.items():
            self.assertRegex(total, rf'{d}\. [^:]{{5,60}}: {n}\s', f'итог по направлению {d}')


class Table(unittest.TestCase):
    def test_sheets_and_counts(self):
        wb = book()
        self.assertEqual(wb.sheetnames, SHEETS)
        points = lambda name, col, rx: [str(v) for v in column(wb[name], col) if re.fullmatch(rx, str(v))]
        ps = points('25 процессов', 1, r'5\.\d+')
        self.assertEqual(ps, [f'5.{i}' for i in range(1, 26)])
        reqs = points('118 требований', 1, r'5\.\d+\.2\.\d+')
        self.assertEqual((len(reqs), len(set(reqs))), (118, 118))
        arts = points('98 артефактов', 1, r'5\.\d+\.3\.\d+')
        self.assertEqual((len(arts), len(set(arts))), (98, 98))
        self.assertEqual([int(v) for v in column(wb['51 документ'], 1)], list(range(1, 52)))
        self.assertEqual(sorted(int(v) for v in column(wb['Самопроверка'], 1)), list(range(1, 31)))
        self.assertEqual([str(v) for v in column(wb['Мой продукт'], 1)], ps)

    def test_content_from_data(self):
        """Тексты в листах – из данных, целиком."""
        wb = book()
        matrix, procs = data('matrix'), data('processes')
        ws = wb['118 требований']
        got = dict(zip(column(ws, 1), zip(column(ws, 3), column(ws, 7), column(ws, 4), column(ws, 6))))
        for r in matrix['requirements']:
            text, proof, must, given = got[r['req']]
            self.assertEqual(text, r['text'])
            self.assertEqual((given or '').split(), r['inputs'], r['req'])
            self.assertTrue(must.startswith(r['must']) and r['scope'] in must, r['req'])
            for p in r['evidence']:
                self.assertIn(bare(p).lower(), bare(proof).lower(), r['req'])
        source = {x['p']: x['t'] for p in procs for x in p['docs'] + p['records']}
        ws = wb['98 артефактов']
        used = {p for r in matrix['requirements'] for p in r['evidence'] if re.fullmatch(r'[\d.]+', p)}
        self.assertEqual(set(column(ws, 1)), used)
        letters = lambda s: re.sub(r'[\W_]+', '', s).lower()
        for p, name, rest in zip(column(ws, 1), column(ws, 3), column(ws, 4)):
            self.assertEqual(letters(name + rest), letters(source[p]), p)
        ws = wb['25 процессов']
        for r, p in enumerate(procs, 5):
            row = ' '.join(str(ws.cell(r, c).value) for c in range(1, 9))
            for part in [p['name'], p['why'], p['tip'], *(x['t'] for x in p['docs'] + p['records']), *(a['q'] for a in p['ask']), *(a['enough'] for a in p['ask'])]:
                self.assertIn(bare(part).lower(), bare(row).lower(), p['n'])
        ws = wb['Самопроверка']
        got = dict(zip(column(ws, 1), zip(column(ws, 3), column(ws, 4), column(ws, 7), column(ws, 8))))
        for x in data('selfcheck'):
            self.assertEqual(got[x['id']][:3], (x['q'], x['show'], x['if_no']))
            for n in re.findall(r'\d+(?:\.\d+)*', ' '.join(r.partition(':')[2] for r in x['ref'])):
                self.assertIn(n, got[x['id']][3], f'вопрос {x["id"]}: в источнике нет пункта')
        self.assertEqual([(a, b) for a, b in zip(column(wb['51 документ'], 3), column(wb['51 документ'], 4))], [(x['short'], x['name']) for x in data('docs51')])

    def test_first_sheet_says_who_made_the_column(self):
        text = ' '.join(str(c.value) for row in book()['Как пользоваться'].iter_rows() for c in row if c.value)
        self.assertRegex(text, r'«Чем подтвердить»[^.]*составил автор сайта по смыслу стандарта')
        self.assertIn('стандарт называет сам в 78 требованиях из 118', text)
        for name in SHEETS[1:]:
            self.assertIn(name, text)

    def test_formulas_only_where_builder_writes_them(self):
        found = {(ws.title, c.coordinate) for ws in book() for row in ws.iter_rows() for c in row if c.data_type == 'f'}
        self.assertEqual(found, {('Самопроверка', f'{c}{r}') for r in range(37, 44) for c in 'CDEFG'} | {('Мой продукт', 'A2')})

    def test_text_is_never_formula(self):
        """Текст из данных Excel показывает как есть, а не считает."""
        from make_xlsx import Book
        from office import run
        texts = ['=1+1', '+1+1', '-1+1', '@СУММ(1;1)', '=', '5.10']
        made, cols = Book(), [('Текст', 30, False)]
        made.rows(made.sheet('Проба', 'Проба', 'Проба', cols), cols, [[x] for x in texts])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'x.xlsx'
            made.wb.save(path)
            got = run('excel', [{'path': path, 'set': [{'sheet': 1, 'cells': [], 'read': [f'A{5 + i}' for i in range(len(texts))]}]}])
            self.assertEqual(got[0]['values'], [texts])
            self.assertEqual([c.data_type for c in load_workbook(path)['Проба']['A'][4:]], ['s'] * len(texts))

    def test_print_and_filters(self):
        for ws in book():
            self.assertEqual(ws.print_title_rows, '$4:$4', ws.title)
            self.assertTrue(ws.sheet_properties.pageSetUpPr.fitToPage, ws.title)
            self.assertEqual((int(ws.page_setup.paperSize), int(ws.page_setup.fitToWidth or 1)), (9, 1), ws.title)
            self.assertTrue(ws.freeze_panes and ws.freeze_panes.endswith('5'), ws.title)
            self.assertEqual(bool(ws.auto_filter.ref), ws.title != SHEETS[0], ws.title)
            for r in range(5, 5 + len(column(ws, 1))):
                self.assertTrue(ws.row_dimensions[r].height and ws.row_dimensions[r].height <= 409, f'{ws.title}, строка {r}: высота {ws.row_dimensions[r].height}')
                self.assertTrue(ws.cell(r, 2).alignment.wrap_text, f'{ws.title}, строка {r}')

    def test_lists_and_empty_fields(self):
        wb = book()
        lists = lambda name: {str(d.sqref): d.formula1 for d in wb[name].data_validations.dataValidation if d.type == 'list'}
        self.assertEqual(lists('Самопроверка'), {'E5:E34': '"да,частично,нет"'})
        self.assertEqual(list(lists('Мой продукт')), ['E5:E29'])
        self.assertEqual(list(lists('118 требований')), ['J5:J122'])
        for name, cols in (('Мой продукт', range(3, 9)), ('118 требований', range(8, 11)), ('98 артефактов', range(7, 9)), ('51 документ', range(6, 8)), ('Самопроверка', range(5, 7))):
            for c in cols:
                self.assertEqual({v for v in column(wb[name], c)}, {None}, f'{name}, столбец {c}: поле для записи не пустое')

    def test_formulas_in_excel(self):
        """Excel считает итог для трёх наборов ответов, ожидаемое посчитано здесь."""
        from office import run
        dirs = [d for d, n in DIRS.items() for _ in range(n)]
        self.assertEqual((len(dirs), sorted(DIRS)), (30, [1, 2, 3, 4, 5, 6]))
        kinds = ('да', 'частично', 'нет')
        sets = [['да'] * 30, [kinds[i % 3] for i in range(30)], ['нет' if d == 2 else 'частично' if d == 6 else 'да' if d == 4 and i % 2 else None for i, d in enumerate(dirs)]]
        read = [f'{c}{r}' for r in range(37, 44) for c in 'CDEFG']
        jobs = [{'sheet': 6, 'cells': [{'at': f'E{5 + i}', 'value': v} for i, v in enumerate(s)], 'read': read} for s in sets]
        product = {'sheet': 7, 'cells': [{'at': 'E5', 'value': 'документ и запись есть'}, {'at': 'E6', 'value': 'есть только запись'}], 'read': ['A2']}
        values = run('excel', [{'path': FILES / 'processes.xlsx', 'check': True, 'set': [*jobs, product]}])[0]['values']
        self.assertEqual(len(values), 4)
        for s, got in zip(sets, values):
            rows = [got[i:i + 5] for i in range(0, 35, 5)]
            for d, (say, of, *count) in enumerate(rows, 1):
                mine = [v for v, k in zip(s, dirs) if d == 7 or k == d]
                yes, part, no = (mine.count(k) for k in kinds)
                self.assertEqual(count, [str(yes), str(part), str(no)], f'направление {d}')
                self.assertEqual(of, f'{yes + part + no} из {len(mine)}')
                want = 'Ответов ещё нет' if not yes + part + no else f'Начать с ответов «нет»: {no}' if no else f'Дополнить записи: {part}' if part else 'Ответить на остальные вопросы' if yes < len(mine) else 'Записи есть по всем вопросам'
                self.assertEqual(say, want, f'направление {d}')
        self.assertIn('отмечено у 2 из 25 процессов, документ и запись есть у 1.', values[3][0])


class Everything(unittest.TestCase):
    @staticmethod
    def parts(name):
        """(часть, текст) – для DOCX и XLSX все части архива, для PDF страницы, ссылки и свойства."""
        path = FILES / name
        if name.endswith('.pdf'):
            with pymupdf.open(path) as doc:
                return [('свойства', json.dumps(doc.metadata, ensure_ascii=False) + doc.get_xml_metadata())] + [(f'стр. {i}', p.get_text() + ' '.join(l.get('uri') or l.get('file') or '' for l in p.get_links())) for i, p in enumerate(doc, 1)]
        with zipfile.ZipFile(path) as z:
            return [(n, z.read(n).decode('utf-8')) for n in z.namelist() if n.endswith(('.xml', '.rels', '.vml'))]

    def test_properties(self):
        for name in ALL:
            if name.endswith('.pdf'):
                with pymupdf.open(FILES / name) as doc:
                    m = doc.metadata
                self.assertEqual((m['author'], m['creator'] or '', m['producer'] or ''), ('Виталий Пиков', '', ''), name)
                self.assertTrue(m['title'], name)
                continue
            parts = dict(self.parts(name))
            core = parts['docProps/core.xml']
            self.assertRegex(core, r'<dc:title>[^<]{10,}', name)
            self.assertIn('<dc:creator>Виталий Пиков<', core, name)
            self.assertIn('<cp:lastModifiedBy>Виталий Пиков<', core, name)
            self.assertNotRegex(parts['docProps/app.xml'], r'<(Company|Manager)>[^<]+', name)

    def test_no_traces(self):
        bad = re.compile(r'python|openpyxl|docx4j|pypdf|mupdf|playwright|chromium|skia|generated|claude|codex|chatgpt|file:///|[A-Za-z]:\\|\\Users\\|/Users/|AppData', re.I)
        for trace in ('D:\\x', '/Users/', 'AppData', 'python'):
            self.assertTrue(bad.search(trace), trace)
        for name in ALL:
            parts = self.parts(name)
            self.assertGreater(len(parts), 2, name)
            own = []
            if name in SLIDES:  # причина: слайд сам может называть язык программирования, такое слово стоит в его данных
                own = [('стр. ' + str(i), json.dumps(s, ensure_ascii=False)) for i, s in enumerate(json.loads((ROOT / f'_src/lessons/lesson-{name[7]}.json').read_text(encoding='utf-8'))['slides'], 1)]
            self.assertEqual([(n, m[0]) for n, t in parts for m in bad.finditer(t) if m[0] not in dict(own).get(n, '')], [], name)

    def test_style_rules(self):
        for name in ALL:
            text = '\n'.join(re.sub(r'<[^>]+>', '', t) for n, t in self.parts(name) if re.match(r'word/(document|header|footer)|xl/(sharedStrings|worksheets/sheet)|стр', n))
            self.assertGreater(len(text), 3000, name)
            self.assertNotRegex(text, '[—→←⇒]', name)
            self.assertEqual(re.findall(r'.{0,30}ФСТЭК(?![\s\u00a0]+России).{0,20}', text), [], name)

    def test_private_words(self):
        given = os.environ.get('SDLC_PRIVATE_WORDS')
        if not given:
            self.skipTest('причина: список запретных слов в проекте не хранится, путь к нему передают в SDLC_PRIVATE_WORDS')
        words = [w.strip() for w in Path(given).read_text(encoding='utf-8').splitlines() if w.strip()]
        self.assertGreater(len(words), 3)
        rx = re.compile('|'.join(rf'(?<!\w){re.escape(w)}(?!\w)' if len(w) < 5 else re.escape(w) for w in words), re.I)
        self.assertTrue(rx.search(f'это {words[0]} здесь'))
        for name in ALL:
            found = [(n, m[0]) for n, t in self.parts(name) for m in [rx.search(re.sub(r'<[^>]+>', '', t))] if m]
            self.assertEqual(found, [], name)


class Temporary(unittest.TestCase):
    """Временный файл у каждого процесса свой, лежит рядом с целевым и не остаётся после сбоя."""
    def ways(self, folder):
        import make_files
        import make_media
        import office
        with zipfile.ZipFile(folder / 'src.zip', 'w') as z:
            z.writestr('a', 'новое')
        self.enterContext(mock.patch.object(make_files, 'FILES', folder))
        return {'make_files.put': lambda p: make_files.put(folder / 'src.zip', p.name), 'make_media.save': lambda p: make_media.save(p, b'new'),
                'office.rewrite': lambda p: office.rewrite(p, lambda name, data: data + b'!')}

    def test_own_name_and_no_rest(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder, real = Path(tmp), os.replace
            for name, write in self.ways(folder).items():
                path, seen = folder / f'{name}.bin', []
                path.write_bytes((folder / 'src.zip').read_bytes())
                with mock.patch('os.replace', lambda a, b: (seen.append((Path(a), Path(b))), real(a, b))):
                    write(path)
                self.assertEqual([(a.parent, b) for a, b in seen], [(folder, path)], name)
                self.assertRegex(seen[0][0].name, rf'\b{os.getpid()}\b.*\.tmp$', name)
                good = path.read_bytes()
                with mock.patch('os.replace', side_effect=OSError('нет места')), self.assertRaisesRegex(OSError, 'нет места'):
                    write(path)
                self.assertEqual([p.name for p in folder.glob('*.tmp')], [], name)
                self.assertEqual(path.read_bytes(), good, name)

    def test_busy_file(self):
        """Готовый файл открыт в другой программе: понятный отказ, рядом ничего не остаётся."""
        from core import BuildError
        with tempfile.TemporaryDirectory() as tmp:
            write = self.ways(Path(tmp))['make_files.put']
            with mock.patch('os.replace', side_effect=PermissionError), self.assertRaisesRegex(BuildError, 'busy.bin: файл открыт в другой программе'):
                write(Path(tmp) / 'busy.bin')
            self.assertEqual([p.name for p in Path(tmp).iterdir()], ['src.zip'])


# Обёртка вокруг настоящего office.ps1: подставляет редкие положения. Все экземпляры в ней свои, их номера – в журнале.
SCENE = r'''param([string]$App, [string]$Jobs, [string]$PidFile)
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Probe -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint id);'
$old = @(Get-Process | Where-Object { $_.Name -in 'WINWORD', 'EXCEL' } | ForEach-Object Id)
function Start-Mine($role) {
    $o = Microsoft.PowerShell.Utility\New-Object -ComObject "$App.Application"
    $d = if ($App -eq 'word') { $o.Documents.Add() }
    $h = if ($d) { $d.ActiveWindow.Hwnd } else { $o.Hwnd }
    $n = [uint32]0; [void][Probe.Win]::GetWindowThreadProcessId([IntPtr]$h, [ref]$n)
    if ($d) { $d.Close(0) }
    if ($n -eq 0 -or $old -contains $n) { throw "the probe did not get its own instance: $n" }
    if ($App -eq 'excel' -and $role -ne 'own') { $o.UserControl = $true }  # иначе Excel без хозяина закрывается сам
    [IO.File]::AppendAllText($env:SDLC_LOG, "$role $n`n")
    $o
}
function Add-User {
    if ($App -eq 'word') { $d = $global:given.Documents.Add(); $d.Content.Text = 'user text' } else { $d = $global:given.Workbooks.Add(); $d.Worksheets.Item(1).Range('A1').Value2 = 'user text' }
}
$scene = $env:SDLC_SCENE
$user = if ($scene -eq 'running') { Start-Mine 'user' }
function New-Object {
    if ($args -notcontains '-ComObject') { return Microsoft.PowerShell.Utility\New-Object @args }
    if ($scene -eq 'stuck') { Start-Sleep 600 }
    $global:neighbour = Start-Mine 'neighbour'
    $global:given = if ($scene -eq 'running') { $user } else { Start-Mine 'own' }
    [void][Runtime.InteropServices.Marshal]::GetObjectForIUnknown([Runtime.InteropServices.Marshal]::GetIUnknownForObject($global:given))
    $global:given
}
& $env:SDLC_REAL @PSBoundParameters | ForEach-Object {
    $_
    if ($_ -like 'PAGES*') {
        if ($scene -like '*joined') { Add-User }
        if ($scene -like 'hang*') { Start-Sleep 600 }
    }
}
$code = $LASTEXITCODE
$left = if ($App -eq 'word') { @(foreach ($d in $global:given.Documents) { $d.Content.Text.Trim() }) } else { @(foreach ($d in $global:given.Workbooks) { $d.Worksheets.Item(1).Range('A1').Value2 }) }
[IO.File]::AppendAllText($env:SDLC_LOG, "left $($left -join '|')`nshown $($global:given.Visible) $([int]$global:given.DisplayAlerts)`n")
exit $code
'''


class Office(unittest.TestCase):
    """Сборщик закрывает только экземпляр, который точно запустил сам и в котором нет чужого. Говорит то, что случилось на деле."""
    def scene(self, app, name, limit=90):
        """Возвращает (отказ или None, предупреждения, что осталось в экземпляре, роли живых экземпляров). self.shown – виден ли экземпляр и задаёт ли он вопросы."""
        import office
        with tempfile.TemporaryDirectory() as tmp:
            script, log, err, failed = Path(tmp) / 'scene.ps1', Path(tmp) / 'log.txt', io.StringIO(), None
            script.write_text(SCENE, encoding='utf-8-sig')
            log.touch()
            env = {'SDLC_REAL': str(office.SCRIPT), 'SDLC_LOG': str(log), 'SDLC_SCENE': name}
            try:
                with mock.patch.object(office, 'SCRIPT', script), mock.patch.dict(os.environ, env), contextlib.redirect_stderr(err):
                    office.run(app, [{'path': FILES / ('blanks.docx' if app == 'word' else 'processes.xlsx'), 'check': True}], limit)
            except office.BuildError as x:
                failed = str(x)
            finally:
                notes = dict(line.split(' ', 1) for line in log.read_text(encoding='utf-8').splitlines())
                left, self.shown = notes.pop('left', None), notes.pop('shown', None)
                self.numbers = notes
                alive = {role for role, number in notes.items() if self.end(app, number)}
        return failed, err.getvalue(), left, alive

    @staticmethod
    def end(app, number):
        """Жив ли экземпляр, который запустила проба. Живой закрывает."""
        only = ['/FI', f'PID eq {number}', '/FI', f'IMAGENAME eq {"WINWORD" if app == "word" else "EXCEL"}.EXE']
        alive = number in subprocess.run(['tasklist', *only], capture_output=True, text=True, errors='replace', check=True).stdout
        if alive:
            subprocess.run(['taskkill', '/F', *only], capture_output=True, check=True)
        return alive

    def test_running_instance_is_left(self):
        """Система отдала уже работавший экземпляр, а рядом в ту же секунду запустился ещё один."""
        for app in ('word', 'excel'):
            failed, _, left, alive = self.scene(app, 'running')
            self.assertIn('ничего не закрыто', failed or 'отказа нет', app)
            self.assertEqual((left, alive), ('', {'user', 'neighbour'}), app)

    def test_document_opened_in_our_instance(self):
        for app in ('word', 'excel'):
            failed, said, left, alive = self.scene(app, 'joined')
            self.assertIsNone(failed, app)
            self.assertIn('оставлен открытым', said, app)
            self.assertEqual((left, alive), ('user text', {'own', 'neighbour'}), app)
            self.assertIn(self.shown, ('True -1', 'True 1'), f'{app}: чужой документ остался в невидимом экземпляре или закроется без вопроса')

    def test_timeout_closes_nothing(self):
        """Зависший экземпляр не скажет, есть ли в нём чужой документ, в том числе невидимый: он остаётся, а человек узнаёт его номер."""
        for app, name in (('word', 'hang'), ('excel', 'hang'), ('word', 'hang-joined'), ('excel', 'hang-joined')):
            with self.subTest(app, scene=name):
                failed, _, _, alive = self.scene(app, name, 30)
                self.assertRegex(failed or 'отказа нет', rf'^{app} не ответил за 30 с; экземпляр {app}, который запустил сборщик \(процесс {self.numbers["own"]}\), не закрыт: ')
                self.assertEqual(alive, {'own', 'neighbour'})

    def test_timeout_reaches_the_reader(self):
        """Зависший Word держит файлы сборки: ошибка уборки папки не должна заслонить отказ."""
        import make_files
        from core import BuildError
        held = []
        def hang(app, jobs):
            held.append(open(jobs[0]['path'], 'rb'))
            raise BuildError('word не ответил')
        def make(folder):
            (folder / 'a.docx').write_bytes(b'x')
            return {'docx': ['a'], 'pdf': []}
        with mock.patch.object(make_files, 'run', hang), mock.patch.object(make_files, 'clean'), mock.patch.object(make_files.make_docs, 'make', make), mock.patch.object(make_files.make_xlsx, 'make'):
            with self.assertRaisesRegex(BuildError, '^word не ответил$'):
                make_files.build()
        folder = Path(held[0].name).parent
        held[0].close()
        shutil.rmtree(folder, ignore_errors=True)

    def test_timeout_before_instance_is_known(self):
        started, real = [], subprocess.Popen
        with mock.patch('subprocess.Popen', lambda *a, **k: started.append(real(*a, **k)) or started[-1]):
            failed, _, _, alive = self.scene('word', 'stuck', 8)
        self.assertIsNotNone(started[0].returncode, 'сценарий не дождались: он мог ещё работать, когда закрывали Word')
        self.assertIn('опознать не удалось, поэтому ничего не закрыто', failed or 'отказа нет')
        self.assertEqual(alive, set())


if __name__ == '__main__':
    unittest.main()
