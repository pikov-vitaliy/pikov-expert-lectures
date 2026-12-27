"""Проверка сборщика сайта: что обещает build.py и на чём он обязан остановиться.

  python _build/test_build.py

Каждая проба идёт в своей копии сайта во временной папке, рабочая папка не меняется.
"""
import contextlib
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from html.parser import HTMLParser
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import build
import core
import schemes
import tables

ROOT = Path(__file__).resolve().parents[1]
FILES = {f'files/{n}' for n in ('processes.xlsx', 'selfcheck.pdf', 'blanks.docx', 'workbook.docx', 'workbook.pdf', 'teacher-plan.docx', 'teacher-plan.pdf', 'student.zip', 'teacher.zip',
                                *[f'slides-{n}.pdf' for n in (1, 2, 3, 4)], *[f'lesson-{n}.pptx' for n in (1, 2, 3, 4)])}
PAGES = {'index', 'path', 'guide', 'processes', 'audit', 'prepare', 'after', 'lessons', 'teacher', 'sources'} | {f'{k}-{n}' for k in ('lesson', 'slides', 'prompter') for n in (1, 2, 3, 4)}


class Marks(HTMLParser):
    """Метки готовой страницы – своим разбором, а не функциями сборщика."""
    def __init__(self, page):
        super().__init__()
        self.classes, self.ids, self.tags = {}, [], {}
        self.feed(page)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags[tag] = self.tags.get(tag, 0) + 1
        for c in (a.get('class') or '').split():
            self.classes[c] = self.classes.get(c, 0) + 1
        if a.get('id'):
            self.ids.append(a['id'])


def marks(root, name):
    return Marks((root / name).read_text(encoding='utf-8'))


class Copy(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='fstec-sdlc-')
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / 'fstec-sdlc'
        shutil.copytree(ROOT, self.root, ignore=shutil.ignore_patterns('__pycache__', '*.tmp', '*.pptx', '*.docx', '*.pdf', '*.zip', '*.xlsx'))
        # Блок «Что дальше» первая страница берёт из общего сценария сайта.
        shared = Path(self.tmp.name) / '_PROJECT'
        shared.mkdir()
        for name in ('related_materials.py', 'related-materials.json'):
            shutil.copy(ROOT.parent / '_PROJECT' / name, shared / name)

    def build(self, *keys):
        p = subprocess.run([sys.executable, '-X', 'utf8', str(self.root / '_build/build.py'), *keys], capture_output=True, text=True, encoding='utf-8')
        self.assertNotIn('Traceback', p.stderr, p.stderr[-900:])
        return p.returncode, p.stdout

    def text(self, name, old, new):
        f = self.root / name
        t = f.read_text(encoding='utf-8')
        self.assertIn(old, t, f'{name}: проба устарела, такого места больше нет')
        f.write_text(t.replace(old, new, 1), encoding='utf-8', newline='\n')

    def data(self, name, change):
        f = self.root / name
        d = json.loads(f.read_text(encoding='utf-8'))
        d = change(d) or d
        f.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')

    def pages(self):
        """Готовые страницы: сумма содержимого и время записи."""
        return {p.relative_to(self.root).as_posix(): (hashlib.sha256(p.read_bytes()).hexdigest(), p.stat().st_mtime_ns) for p in [*self.root.glob('*.html'), *self.root.glob('files/*.html')]}

    def refuses(self, *words, keys=('--draft',)):
        """Сборка называет причину сама, а не проходит в списке недостающих файлов, и готовые страницы не трогает."""
        before = self.pages()
        self.assertEqual(len(before), 26)
        got, out = self.build(*keys)
        self.assertEqual(self.pages(), before, 'после отказа страницы те же')
        self.assertEqual(got, 1 if re.search('(?m)^НАРУШЕНИЕ: ', out) else 3, out[-600:])
        told = '\n'.join(re.findall(r'(?m)^(?:НАРУШЕНИЕ|ОШИБКА): .*', out))
        for w in words:
            self.assertIn(w, told, out[-900:])


class Whole(Copy):
    def test_everything_reaches_the_pages(self):
        for name in self.pages():
            (self.root / name).unlink()
        code, out = self.build('--draft')
        self.assertEqual(code, 4, 'черновик записан, файлов для скачивания нет')
        self.assertIn('нарушений 0', out)
        self.assertEqual(set(re.findall(r'(?m)^НЕ ХВАТАЕТ: нет файла (\S+)$', out)), FILES)
        self.assertEqual(len(self.pages()), 26)
        made = {p.stem for p in self.root.glob('*.html')}
        self.assertEqual(made, PAGES)
        p = marks(self.root, 'processes.html')
        self.assertEqual(p.classes['proc'], 25)
        self.assertEqual([i for i in p.ids if re.fullmatch(r'p5-\d+', i)], [f'p5-{n}' for n in range(1, 26)])
        page = (self.root / 'processes.html').read_text(encoding='utf-8')
        points = re.findall(r'<td class="p-no">(5\.\d+\.2\.\d+)</td>', page)
        self.assertEqual((len(points), len(set(points))), (118, 118))
        self.assertEqual(len(re.findall(r'<tr data-kind=', (self.root / 'guide.html').read_text(encoding='utf-8'))), 51)
        self.assertEqual(marks(self.root, 'prepare.html').classes['q'], 30)
        self.assertEqual(len(re.findall(r'type="radio"', (self.root / 'prepare.html').read_text(encoding='utf-8'))), 90)
        self.assertEqual(marks(self.root, 'audit.html').classes['ask'], 100)
        slides = {n: len(json.loads((self.root / f'_src/lessons/lesson-{n}.json').read_text(encoding='utf-8'))['slides']) for n in (1, 2, 3, 4)}
        self.assertEqual(sum(slides.values()), 148)
        for n, count in slides.items():
            for name in (f'lesson-{n}.html', f'slides-{n}.html', f'prompter-{n}.html', f'files/prompter-{n}.html'):
                self.assertEqual(marks(self.root, name).classes['slide'], count, name)

    def test_second_build_is_the_same_and_check_sees_one_letter(self):
        self.build('--draft')
        first = {p.relative_to(self.root).as_posix(): p.read_bytes() for p in self.root.rglob('*') if p.is_file() and '_' not in p.relative_to(self.root).parts[0]}
        self.build('--draft')
        for name, data in first.items():
            self.assertEqual((self.root / name).read_bytes(), data, name)
        self.assertGreater(len(first), 40)
        self.assertNotIn('РАСХОДИТСЯ', self.build('--check', '--draft')[1])
        self.text('guide.html', 'Руководство', 'Руковотство')
        code, out = self.build('--check', '--draft')
        self.assertEqual(code, 1)
        self.assertIn('РАСХОДИТСЯ: guide.html', out)
        self.assertNotIn('РАСХОДИТСЯ: path.html', out)
        (self.root / 'guide.html').unlink()
        self.assertIn('НЕТ НА ДИСКЕ: guide.html', self.build('--check', '--draft')[1])
        self.assertFalse((self.root / 'guide.html').exists(), '--check ничего не записывает')

    def test_missing_files_are_all_named_and_nothing_is_written(self):
        (self.root / 'guide.html').unlink()
        code, out = self.build()
        self.assertEqual(code, 3)
        for name in ('student.zip', 'teacher.zip', 'workbook.docx', 'processes.xlsx', 'slides-4.pdf', 'lesson-1.pptx'):
            self.assertIn(f'НЕ ХВАТАЕТ: нет файла files/{name}', out)
        self.assertIn('НИЧЕГО НЕ ЗАПИСАНО', out)
        self.assertFalse((self.root / 'guide.html').exists())

    def test_with_all_files_the_build_is_clean(self):
        for name in FILES:
            (self.root / name).write_bytes(b'x' * 2048)
        code, out = self.build()
        self.assertEqual(code, 0, out[-600:])
        self.assertEqual(self.build('--check')[0], 0)
        self.assertEqual(self.build('--draft')[0], 0)

    def test_a_violation_writes_nothing_in_any_mode(self):
        for name in FILES:
            (self.root / name).write_bytes(b'x' * 2048)
        self.text('_src/pages/guide.html', 'id="docs"', 'id="dox"')
        for keys in ((), ('--draft',)):
            with self.subTest(keys):
                self.refuses('guide.html#docs', 'якоря нет', keys=keys)
                self.assertIn('НИЧЕГО НЕ ЗАПИСАНО: сначала исправьте нарушения', self.build(*keys)[1])

    def test_no_access_is_told_in_words(self):
        """Папка на месте файла – отказ, одинаковый на любой системе."""
        (self.root / 'guide.html').unlink()
        (self.root / 'guide.html/x').mkdir(parents=True)
        code, out = self.build('--draft')
        self.assertEqual(code, 3, out)
        self.assertRegex(out, r'ОШИБКА: .*guide\.html: .+\. Проверьте доступ')
        self.assertEqual(list(self.root.rglob('*.tmp')), [])
        with mock.patch.object(build, 'Ctx', side_effect=OSError(28, 'No space left on device')), contextlib.redirect_stdout(io.StringIO()) as told:
            self.assertEqual(build.main([]), 3)
        self.assertIn('ОШИБКА: диск: No space left on device. ', told.getvalue())
        (self.root / '_src/data/route.json').unlink()
        (self.root / '_src/data/route.json').mkdir()
        code, out = self.build('--draft')
        self.assertEqual(code, 3, out)
        self.assertRegex(out, r'ОШИБКА: .*route\.json: не читается – .+\. Проверьте доступ')

    def test_wrong_key(self):
        code, out = self.build('--chek')
        self.assertEqual(code, 2)
        self.assertIn('build.py --draft', out)

    def test_prompter_file_needs_nothing_nearby(self):
        self.build('--draft')
        page = (self.root / 'files/prompter-2.html').read_text(encoding='utf-8')
        self.assertNotRegex(page, r'<script[^>]+src=|<link[^>]+rel="stylesheet"|url\((?!["\']?(?:data:|#))')
        self.assertNotIn('mc.yandex', page)

    def test_no_temporary_files_left(self):
        self.build('--draft')
        self.assertEqual(list(self.root.rglob('*.tmp')), [])


class Refusals(Copy):
    def test_unknown_source(self):
        self.text('_src/pages/path.html', '<ref s="o240"', '<ref s="o241"')
        self.refuses('o241', 'path')

    def test_unknown_scheme(self):
        self.text('_src/pages/path.html', 'data-scheme="path"', 'data-scheme="puth"')
        self.refuses('puth')

    def test_unknown_table(self):
        self.text('_src/pages/prepare.html', 'data-table="selfcheck"', 'data-table="selfchek"')
        self.refuses('selfchek')

    def test_dead_link(self):
        self.text('_src/pages/index.html', 'href="path.html', 'href="puth.html')
        self.refuses('puth.html', 'index.html')

    def test_dead_anchor(self):
        self.text('_src/pages/guide.html', 'id="docs"', 'id="dox"')
        self.refuses('guide.html#docs', 'якоря нет')

    def test_link_to_a_slide_that_is_not_there(self):
        self.text('_src/pages/teacher.html', '</section>', '<p><a href="lesson-1.html#slide-99">дальше</a></p></section>')
        self.refuses('slide-99')

    def test_twice_the_same_id(self):
        self.text('_src/pages/after.html', '</section>', '<p id="kopiya">а</p><p id="kopiya">б</p></section>')
        self.refuses('kopiya')

    def test_source_key_in_the_text(self):
        self.text('_src/pages/after.html', '</section>', '<p>Подробности – запись o240.</p></section>')
        self.refuses('o240', 'after')

    def test_lost_process(self):
        self.data('_src/data/processes.json', lambda d: [p for p in d if p['n'] != '5.16'])
        self.refuses('процессов: 24, а нужно 25')

    def test_lost_requirement(self):
        def cut(d):
            d['requirements'] = [r for r in d['requirements'] if r['req'] != '5.10.2.4']
        self.data('_src/data/matrix.json', cut)
        self.refuses('требований: 117, а нужно 118')

    def test_what_the_standard_tells_to_consider(self):
        """Артефакты, которые называет сам стандарт, стоят у своих требований, и их число посчитано."""
        self.build('--draft')
        page = (self.root / 'processes.html').read_text(encoding='utf-8')
        cells = dict(re.findall(r'<tr><td class="p-no">(5\.\d+\.2\.\d+)</td><td>(.*?)</td>', page))
        self.assertEqual(len(cells), 118)
        self.assertIn('учесть: 5.1.3.1, 5.1.3.2<', cells['5.1.2.3'])
        self.assertNotIn('учесть', cells['5.1.2.5'])
        self.assertEqual(sum('учесть: 5.' in c for c in cells.values()), 78)
        self.assertRegex(page, r'в\s78 требованиях из\s118')

    def test_lost_question(self):
        self.data('_src/data/selfcheck.json', lambda d: d[:-1])
        self.refuses('вопросов самопроверки: 29, а нужно 30')

    def test_lost_document(self):
        self.data('_src/data/docs51.json', lambda d: d[:-1])
        self.refuses('документов подборки: 50, а нужно 51')

    def test_scheme_with_a_foreign_colour(self):
        for paint in ('fill="#ff00aa"', 'stroke="red"', 'style="fill:red"', 'fill="var(--surface)"'):
            with self.subTest(paint):
                shutil.copy(ROOT / '_src/schemes/path.svg', self.root / '_src/schemes/path.svg')
                self.text('_src/schemes/path.svg', 'class="c-frontend"', paint)
                self.refuses('схема path', 'чужие стили')

    def test_scheme_line_without_an_arrowhead(self):
        f = self.root / '_src/schemes/path.svg'
        t = f.read_text(encoding='utf-8')
        f.write_text(re.sub(r'<marker id="@@-1".*?</marker>', '', t), encoding='utf-8')
        self.refuses('схема path', 'наконечников')

    def test_lost_scheme(self):
        (self.root / '_src/schemes/path.svg').unlink()
        self.refuses('схемы path')

    def test_broken_json_names_the_place(self):
        for name, old, new, place in (('_src/schemes/path.json', '{\n "title"', '{\n, "title"', 'path.json, строка 2, столбец 1'), ('_src/pages/after.html', '"title"', ',"title"', 'after.html, строка 1, столбец 21'),
                                      ('_src/data/sources.json', '[', '[,', 'sources.json, строка 1, столбец 2')):
            with self.subTest(name):
                self.text(name, old, new)
                self.refuses(place, 'ошибка в JSON')
                shutil.copy(ROOT / name, self.root / name)

    def test_not_utf8(self):
        for name in ('_src/pages/after.html', '_src/schemes/path.svg', 'assets/prompter.js'):
            with self.subTest(name):
                (self.root / name).write_bytes('Привет'.encode('cp1251'))
                self.refuses(Path(name).name, 'не UTF-8')
                shutil.copy(ROOT / name, self.root / name)

    def test_unknown_markup(self):
        for markup, told in (('<custom>текст</custom>', '<custom>'), ('<reff s="o240"></reff>', '<reff>'), ('<div data-tabel="route"></div>', '<div data-tabel="…">'), ('<p onclick="x()">а</p>', '<p onclick="…">')):
            with self.subTest(markup):
                self.text('_src/pages/after.html', '</section>', f'\n{markup}</section>')
                line = (self.root / '_src/pages/after.html').read_text(encoding='utf-8').split(markup)[0].count('\n') + 1
                self.refuses(f'after.html, строка {line}: незнакомая разметка {told}')
                shutil.copy(ROOT / '_src/pages/after.html', self.root / '_src/pages/after.html')

    def test_requirement_number(self):
        def number(new):
            return lambda d: d['requirements'][7].update(req=new)
        for new, told in (('5.26.2.1', 'номер требования 5.26.2.1'), ('5.1.3.1', 'номер требования 5.1.3.1'), ('5.1.2', 'номер требования 5.1.2'), ('5.1.2.1', 'номера требований повторяются: 5.1.2.1')):
            with self.subTest(new):
                self.data('_src/data/matrix.json', number(new))
                self.refuses('matrix.json: ' + told)
                shutil.copy(ROOT / '_src/data/matrix.json', self.root / '_src/data/matrix.json')

    def test_question_that_would_vanish(self):
        for change, told in ((dict(dir=7), 'у вопроса 1 направление 7'), (dict(dir=0), 'у вопроса 1 направление 0'), (dict(id=2), 'номера вопросов повторяются: 2')):
            with self.subTest(change):
                self.data('_src/data/selfcheck.json', lambda d: d[0].update(change))
                self.refuses('selfcheck.json: ' + told)
                shutil.copy(ROOT / '_src/data/selfcheck.json', self.root / '_src/data/selfcheck.json')

    def test_lesson_data(self):
        name = '_src/lessons/lesson-2.json'
        for change, told in ((lambda d: d['slides'][-1].update(id='s16'), 'lesson-2.json: id слайдов повторяются: s16'), (lambda d: d['kit'][1].update(answers=['s16', 's999']), 'lesson-2.json: ответы к заданиям ссылаются на слайды, которых нет: s999'),
                             (lambda d: d.update(n=1), 'lesson-2.json: внутри номер занятия 1, а в имени файла 2')):
            with self.subTest(told):
                self.data(name, change)
                self.refuses(told)
                shutil.copy(ROOT / name, self.root / name)

    def test_proof_that_is_not_in_the_cards(self):
        def spoil(d):
            d['requirements'][0]['evidence'] = ['5.1.3.99']
        self.data('_src/data/matrix.json', spoil)
        self.refuses('5.1.2.1', '5.1.3.99')

    def test_lost_page(self):
        (self.root / '_src/pages/after.html').unlink()
        self.refuses('after.html')

    def test_broken_json_is_not_silence(self):
        f = self.root / '_src/data/processes.json'
        f.write_text(f.read_text(encoding='utf-8')[:-40], encoding='utf-8')
        self.refuses('processes.json')


class Links(unittest.TestCase):
    """Проверка ссылок на маленьких страницах: рядом с каждым отказом – почти такой же верный адрес."""
    DECK = '<div data-deck="slides-1.html"><p class="slide">1</p><p class="slide">2</p></div><p id="goal">цель</p>'

    def told(self, markup, name='page.html'):
        lost = []
        ctx = SimpleNamespace(sources=SimpleNamespace(items={'o240': 0}), lack=lost.append)
        out = {name: markup.encode('utf-8'), 'lesson-1.html': self.DECK.encode('utf-8'), 'prompter-1.html': '<p class="slide">1</p>'.encode('utf-8')}
        return build.check_links(ctx, out), lost

    def check(self, good, bad):
        for markup in good:
            with self.subTest(markup):
                self.assertEqual(self.told(markup), ([], []))
        for markup, why in bad:
            with self.subTest(markup):
                problems, lost = self.told(markup)
                self.assertEqual((len(problems), lost), (1, []), problems)
                self.assertIn(why, problems[0])
                self.assertTrue(problems[0].startswith('page.html: '), problems[0])

    def test_links(self):
        a = lambda url: f'<a href="{url}">дальше</a>'
        self.check([a(x) for x in ('https://pikov.expert/', 'mailto:a@example.org', 'lesson-1.html', 'lesson-1.html#goal', 'lesson-1.html?now=10:00#slide-2', 'lesson-1.html#slide-1', 'lesson-1.html#slide-%32', 'assets/site.css', 'page.html')] + ['<p id="a">а</p>' + a('#a')],
                   [(a(''), 'ссылка без адреса'), (a('#'), 'ссылка без адреса'), (a(' '), 'ссылка без адреса'), ('<a>дальше</a>', 'ссылка без адреса'), (a('#b'), 'якоря нет'), (a('lesson-1.html#gaol'), 'якоря нет'),
                    (a('lesson-1.html#slide-0'), 'слайдов на этой странице 2'), (a('lesson-1.html#slide-3'), 'слайдов на этой странице 2'), (a('#slide-1'), 'слайдов на этой странице 0'), (a('prompter-1.html#slide-1'), 'слайдов на этой странице 0'),
                    (a('path.html'), 'такой страницы в сборке нет'), (a('path.html#absent'), 'такой страницы в сборке нет'), (a('files/prompter-1.html'), 'такой страницы в сборке нет'), (a('assets'), 'такого файла нет'), (a('assets/no.css'), 'такого файла нет'),
                    (a('assets/Site.css'), 'такого файла нет'), (a('lesson-1.HTML'), 'такой страницы в сборке нет'), (a('files/Prompter-1.HTML#a'), 'такой страницы в сборке нет'), (a('lesson-1.html#slide-%33'), 'слайдов на этой странице 2'), (a('lesson-1.html#slide-%zz'), 'якоря нет'),
                    (a('../fstec-sdlc/assets/site.css'), 'такого файла нет'), (a('//example.org/x.css'), 'такого файла нет'), (a('javascript:go()'), 'такого файла нет')])

    def test_missing_download_is_not_a_violation(self):
        self.assertEqual(self.told('<a href="files/no.pdf">PDF</a>'), ([], ['нет файла files/no.pdf']))
        self.assertEqual(self.told('<img src="files/no.png">')[1], [], 'картинка – не файл для скачивания')
        self.assertEqual(len(self.told('<img src="files/no.png">')[0]), 1)

    def test_old_pages_on_the_disk(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(build, 'ROOT', Path(tmp)):
            (Path(tmp) / 'files').mkdir()
            for name in ('old.html', 'old2.HTML', 'old3.htm', 'files/a.PDF', 'files/b.pdf'):
                (Path(tmp) / name).touch()
            a = lambda url: f'<a href="{url}">дальше</a>'
            self.check([a('files/a.PDF'), a('files/b.pdf')], [(a(x), 'такой страницы в сборке нет') for x in ('old.html', 'old2.HTML#absent', 'old2.HTML', 'old3.htm')])
            problems, lost = self.told(a('files/B.pdf'))          # Windows такой файл открывает, хостинг – нет
            self.assertEqual(len(problems) + len(lost), 1)

    def test_resources(self):
        far = 'https://example.org/x'
        self.check(['<script src="assets/site.js?v=1"></script>', '<img src="data:image/png;base64,AA">', '<link rel="canonical" href="https://fstec-sdlc.pikov.expert/">', '<link rel="stylesheet" href="assets/site.css">',
                    '<img srcset="assets/og.png 1x, assets/og.png 2x">', '<iframe src="lesson-1.html"></iframe>', '<style>a{background:url(data:image/png;base64,AA)}</style>', '<p style="background:url(\'assets/og.png\')">а</p>', core.COUNTER],
                   [(m, 'адрес не на этом сайте') for m in (f'<script src="{far}.js"></script>', f'<img src="{far}.png">', f'<link rel="stylesheet" href="{far}.css">', f'<link rel="preload" href="{far}.woff2">', f'<link rel="icon" href="{far}.ico">',
                    f'<iframe src="{far}"></iframe>', f'<video src="{far}.mp4"></video>', f'<video poster="{far}.png"></video>', f'<audio src="{far}.mp3"></audio>', f'<video><source src="{far}.mp4"></video>', f'<img srcset="assets/og.png 1x, {far}.png 2x">',
                    f'<img srcset="assets/og.png 1x,{far}.png 2x">', f'<svg><image xlink:href="{far}.png"/></svg>', f'<style>@import "{far}.css";</style>', f'<style>a{{background:url({far}.png)}}</style>', f'<p style="background:url({far}.png)">а</p>',
                    '<img src="//example.org/x.png">', '<img src="HTTP://example.org/x.png">', '<img src="https://mc.yandex.ru/watch/1">')]
                   + [('<img src="">', 'пустой адрес'), ('<img srcset="">', 'пустой адрес'), ('<img src="assets/no.png">', 'такого файла нет'), ('<iframe src="path.html"></iframe>', 'такой страницы в сборке нет')])

    def test_style_sheets(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(build, 'ROOT', Path(tmp)):
            (Path(tmp) / 'assets').mkdir()
            sheet = Path(tmp) / 'assets/a.css'
            (Path(tmp) / 'assets/a.woff2').write_bytes(b'x')
            for css, why in (("a{src:url('a.woff2')}", ''), ("a{src:url('b.woff2')}", 'такого файла нет'), ('a{src:url(https://example.org/a.woff2)}', 'адрес не на этом сайте'),
                             ("a{src:URL('a.woff2')}", ''), ('a{src:URL(https://example.org/a.woff2)}', 'адрес не на этом сайте'), ('a{src:Url( "https://example.org/a.woff2")}', 'адрес не на этом сайте'), ('@IMPORT "https://example.org/a.css";', 'адрес не на этом сайте'), ('@Import "a.woff2";', '')):
                with self.subTest(css):
                    sheet.write_text(css, encoding='utf-8')
                    problems, _ = self.told('<p>а</p>')
                    self.assertEqual(len(problems), 1 if why else 0, problems)
                    self.assertTrue(not why or problems[0].startswith('assets/a.css: ') and why in problems[0], problems)


class Schemes(unittest.TestCase):
    def test_every_scheme_passes(self):
        files = sorted((ROOT / '_src/schemes').glob('*.svg'))
        self.assertGreater(len(files), 40)
        for f in files:
            text = f.read_text(encoding='utf-8')
            self.assertEqual(schemes.clean(text, f.stem), text)
            self.assertIn('<svg class="sc"', schemes.inline(text, 's1'))

    def test_foreign_markup(self):
        good = (ROOT / '_src/schemes/path.svg').read_text(encoding='utf-8')
        first = 'class="c-frontend"'
        self.assertIn(first, good)
        schemes.inline(good.replace(first, "class='c-frontend'", 1), 's1')
        spoiled = [good.replace(first, x, 1) for x in ("fill='red'", 'fill="#ff00aa"', "style='fill:red'", 'onclick="x()"', 'class="a:b"', 'xmlns:q="u" q:x="1"', 'fill="none"')]
        spoiled += [good.replace('</svg>', x + '</svg>') for x in ('<script>x()</script>', '<foreignObject/>', '<image href="https://example.org/x.png"/>', '<a href="#x"/>', '<use href="#x"/>', '<style>a{}</style>', '<g onload="x()"/>', '<!-- а -->',
                                                                '<path d="M0 0" marker-end="url(https://example.org/#a)"/>', '<path d="M0 0" fill="var(--ink)"/>', '<marker id="x"/>', '<g xmlns="http://www.w3.org/1999/xhtml"/>')]
        for text in spoiled:
            for name, use in (('clean', schemes.clean), ('inline', schemes.inline)):
                with self.subTest(name, scheme=[x for x in text.split('<') if x not in good.split('<')]):
                    with self.assertRaisesRegex(core.BuildError, 'схема x: чужие стили или разметка: .*ALLOWED'):
                        use(text, 'x')
        with self.assertRaisesRegex(core.BuildError, 'схема x: разметка не читается'):
            schemes.inline(good.replace('</svg>', '<g></svg>'), 'x')


class Inside(unittest.TestCase):
    """То, что проверка данных не пропускает раньше: таблицы и набор страниц проверяют себя сами."""
    @classmethod
    def setUpClass(cls):
        cls.ctx = build.Ctx()

    def test_every_row_is_shown(self):
        self.assertIn('в 78 требованиях из 118', tables.matrix(self.ctx, None))
        with mock.patch.dict(self.ctx.matrix['requirements'][5], req='5.26.2.1'), self.assertRaisesRegex(core.BuildError, 'требований 118, а в таблицу попало 117'):
            tables.matrix(self.ctx, None)
        self.assertEqual(tables.selfcheck(self.ctx, None).count('class="q"'), 30)
        with mock.patch.dict(self.ctx.selfcheck[0], dir=7), self.assertRaisesRegex(core.BuildError, 'вопросов 30, а в самопроверку попало 29'):
            tables.selfcheck(self.ctx, None)

    def test_exact_set_of_pages(self):
        first = self.ctx.lessons[0]
        with mock.patch.object(self.ctx, 'lessons', [first, first, *self.ctx.lessons[2:]]), self.assertRaisesRegex(core.BuildError, 'страниц 22, а нужно 26; расходятся: files/prompter-2.html, lesson-2.html, prompter-2.html, slides-2.html'):
            build.assemble(self.ctx)

    def test_temporary_file_has_its_own_name_and_is_removed(self):
        names, replace = [], os.replace
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(build.os, 'replace', lambda a, b: (names.append(Path(a).name), replace(a, b))):
                build.write(Path(tmp) / 'a.html', b'1')
            self.assertEqual(names, [f'a.html.{os.getpid()}.tmp'])
            self.assertEqual([p.name for p in Path(tmp).iterdir()], ['a.html'])


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    unittest.main(verbosity=2)
