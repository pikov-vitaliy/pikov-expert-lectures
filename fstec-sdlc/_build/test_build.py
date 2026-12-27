"""Проверка сборщика сайта: что обещает build.py и на чём он обязан остановиться.

  python _build/test_build.py

Каждая проба идёт в своей копии сайта во временной папке, рабочая папка не меняется.
"""
import ast
import contextlib
import copy
import hashlib
import io
import json
import math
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

from bs4 import BeautifulSoup

import build
import core
import prompter_all
import schemes
import tables

ROOT = Path(__file__).resolve().parents[1]
FILES = {f'files/{n}' for n in ('processes.xlsx', 'selfcheck.pdf', 'blanks.docx', 'workbook.docx', 'workbook.pdf', 'teacher-plan.docx', 'teacher-plan.pdf', 'student.zip', 'teacher.zip',
                                *[f'slides-{n}.pdf' for n in (1, 2, 3, 4)], *[f'lesson-{n}.pptx' for n in (1, 2, 3, 4)])}
PAGES = {'index', 'path', 'guide', 'processes', 'audit', 'prepare', 'after', 'lessons', 'teacher', 'sources'} | {f'{k}-{n}' for k in ('lesson', 'slides', 'prompter') for n in (1, 2, 3, 4)} | {'prompter-all'}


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

    def fresh(self, code=4):
        """Черновик с пустого места: дальше проба читает только то, что записала эта сборка, а не страницы, которые приехали вместе с исходниками."""
        for name in self.pages():
            (self.root / name).unlink()
        got, out = self.build('--draft')
        self.assertEqual(got, code, out[-900:])
        self.assertEqual(set(self.pages()), {f'{n}.html' for n in PAGES} | {f'files/prompter-{n}.html' for n in (1, 2, 3, 4, 'all')})
        return out

    def refuses(self, *words, keys=('--draft',)):
        """Сборка называет причину сама, а не проходит в списке недостающих файлов, и готовые страницы не трогает."""
        before = self.pages()
        self.assertEqual(len(before), 28)
        got, out = self.build(*keys)
        self.assertEqual(self.pages(), before, 'после отказа страницы те же')
        self.assertEqual(got, 1 if re.search('(?m)^НАРУШЕНИЕ: ', out) else 3, out[-600:])
        told = '\n'.join(re.findall(r'(?m)^(?:НАРУШЕНИЕ|ОШИБКА): .*', out))
        for w in words:
            self.assertIn(w, told, out[-900:])


class Whole(Copy):
    def test_everything_reaches_the_pages(self):
        out = self.fresh()
        self.assertIn('нарушений 0', out)
        self.assertEqual(set(re.findall(r'(?m)^НЕ ХВАТАЕТ: нет файла (\S+)$', out)), FILES)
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
        self.fresh()
        first = {p.relative_to(self.root).as_posix(): p.read_bytes() for p in self.root.rglob('*') if p.is_file() and '_' not in p.relative_to(self.root).parts[0]}
        self.assertEqual(self.build('--draft')[0], 4)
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
        for name in self.pages():
            (self.root / name).unlink()
        code, out = self.build()
        self.assertEqual(code, 0, out[-600:])
        self.assertEqual(len(self.pages()), 28)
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

    def test_draft_does_not_need_the_record(self):
        """Запись о сборке удаляют, когда она повреждена: черновик обязан собраться и без неё, выпуск – нет."""
        (self.root / '_build/files.json').unlink()
        self.fresh()
        self.refuses('files.json: нет полного перечня готовых файлов', keys=())
        self.data('_src/lessons/lesson-1.json', lambda d: d['kit'][0].update(file='files/workbook.docx" onclick="x()'))
        self.refuses('lesson-1.json, раздатка 1: файла')

    def test_wrong_key(self):
        for keys in (['--chek'], ['--ready'], ['--ready', '--draft'], ['--ready', 'files/workbook.docx', '--check'], ['files/workbook.docx']):
            with self.subTest(keys):
                code, out = self.build(*keys)
                self.assertEqual(code, 2)
                self.assertIn('build.py --draft', out)

    def test_ready_for_release(self):
        """--ready: те же строгости, что при выпуске, но файлы для скачивания могут быть ещё не сделаны, а на диске ничего не меняется."""
        (self.root / '_build/files.json').unlink()
        coming = sorted(FILES) + [f'files/prompter-{n}.html' for n in (1, 2, 3, 4, 'all')]
        before = self.pages()
        code, out = self.build('--ready', *coming)
        self.assertEqual((code, self.pages()), (0, before), out[-600:])
        self.assertIn('нарушений 0, не хватает 0', out)
        coming.remove('files/workbook.pdf')                          # ссылка ведёт на файл, который никакой шаг не делает
        code, out = self.build('--ready', *coming)
        self.assertEqual(code, 3, out[-600:])
        self.assertIn('НЕ ХВАТАЕТ: нет файла files/workbook.pdf', out)
        coming.append('files/workbook.pdf')
        self.data('_src/data/qa.json', lambda d: d[0].update(id='proba-1'))
        self.refuses('в qa.json и norms.json пробных строк 1: proba-1.', keys=('--ready', *coming))
        shutil.copy(ROOT / '_src/data/qa.json', self.root / '_src/data/qa.json')
        self.data('_src/lessons/lesson-1.json', lambda d: d['kit'][0].update(file='files/workbok.docx'))
        self.refuses("lesson-1.json, раздатка 1: файла 'files/workbok.docx' нет в перечне", keys=('--ready', *coming))

    def test_prompter_file_needs_nothing_nearby(self):
        self.fresh()
        for name in ('files/prompter-2.html', 'files/prompter-all.html'):
            with self.subTest(name):
                page = (self.root / name).read_text(encoding='utf-8')
                self.assertNotRegex(page, r'<script[^>]+src=|<link[^>]+rel="stylesheet"|url\((?!["\']?(?:data:|#))')
                self.assertNotRegex(page, r'<a [^>]*href="(?!https://)', 'без сети относительная ссылка ведёт в никуда')
                self.assertNotIn('mc.yandex', page)

    def test_no_temporary_files_left(self):
        self.fresh()
        self.assertEqual(list(self.root.rglob('*.tmp')), [])


def words(t):
    """Текст без разницы в пробелах: сборщик ставит неразрывные."""
    return re.sub(r'\s+', ' ', t.replace('\u2011', '-')).strip()


class Common(Copy):
    """Общий суфлёр: всё, что есть в исходниках, дошло до страницы и стоит у своего слайда. Сверяется с самими исходниками, а не с функциями сборщика."""

    CUE = r'\[([^\[\]]+)\]'

    def heard(self, t):
        """Ответ без скобок. причина: требование изменилось – подсказка ведущему в квадратных скобках теперь выделена видом, а скобки не печатаются."""
        return words(re.sub(self.CUE, r'\1', t))

    def read(self, name):
        return json.loads((self.root / name).read_text(encoding='utf-8'))

    def test_everything_is_there(self):
        for name in ('qa', 'norms'):
            self.data(f'_src/data/{name}.json', lambda d: [{**x, 'old': f'ПРЕЖНИЙ-{i}'} for i, x in enumerate(d)])
        self.fresh()
        lessons, qa, norms = [self.read(f'_src/lessons/lesson-{n}.json') for n in (1, 2, 3, 4)], self.read('_src/data/qa.json'), self.read('_src/data/norms.json')
        slides = [(x['n'], i, s) for x in lessons for i, s in enumerate(x['slides'], 1)]
        place = {(n, s['id']): k for k, (n, i, s) in enumerate(slides)}
        for name in ('prompter-all.html', 'files/prompter-all.html'):
            with self.subTest(name):
                raw = (self.root / name).read_text(encoding='utf-8')
                self.assertNotIn('ПРЕЖНИЙ', raw)
                self.assertIn('content="noindex', raw)
                doc = BeautifulSoup(raw, 'html.parser')
                ids = [x['id'] for x in doc.select('[id]')]
                self.assertEqual(len(ids), len(set(ids)))
                self.assertEqual(len(doc.select('h1')), 1)
                self.assertEqual([x['data-id'] for x in doc.select('.thumb .slide')], [s['id'] for _, _, s in slides])
                talk = json.loads(doc.find(id='talk').string)
                self.assertEqual([(x['n'], x['i'], words(x['title']), x['min']) for x in talk['slides']], [(n, i, words(s['title']), s['min']) for n, i, s in slides])
                self.assertEqual([(x['start'], x['end']) for x in talk['lessons']], [(570, 660), (670, 760), (810, 900), (910, 1000)])
                self.assertEqual([(x['after'], x['start'], x['end'], x['name']) for x in talk['pauses']], [(1, 660, 670, 'перерыв'), (2, 760, 810, 'обед'), (3, 900, 910, 'перерыв')])
                for x, (_, _, s) in zip(talk['slides'], slides):
                    self.assertEqual([words(t) for t in x['say'][:len(s['say'])]], [words(t) for t in s['say']])
                    self.assertEqual(words(x['warn']), words(s.get('warn') or ''))

                got = sorted((words(d.summary.span.get_text()), words(d.select_one('.short').get_text()), d.get('data-s', '')) for d in doc.select('#v-questions .x-q'))
                want = [(q['q'], q['a'], str(place[n, s['id']])) for n, _, s in slides for q in s.get('qa', [])] + [(q['q'], q['a'], '') for x in lessons for q in x['questions']] + [(q['q'], self.heard(q['short']), str(place[q['lesson'], q['slide']])) for q in qa]
                self.assertEqual(got, sorted((words(a), words(b), c) for a, b, c in want))
                self.assertIn(f'{len(want)} с ответами', doc.select_one('[data-view=questions]').get_text())
                asked = {words(d.summary.span.get_text()): d for d in doc.select('#v-questions .x-q')}
                for q in qa:
                    d = asked[words(q['q'])]
                    self.assertEqual([words(p.get_text()) for p in d.select('.x-ans p:not(.short):not(.basis)')], [self.heard(t) for t in q['more']])
                    self.assertEqual([words(c.get_text()) for c in d.select('.x-cue')], [words(c) for t in (q['short'], *q['more']) for c in re.findall(self.CUE, t)], 'подсказка ведущему отличается от слов ответа')
                    self.assertEqual('совет автора' in d.select_one('.basis').get_text(), {'advice': True} in q['basis'])
                    self.assertEqual(d.select_one('.x-go')['data-go'], d['data-s'])
                    self.assertEqual(d.find_parent(class_='group')['data-group'], str(q['lesson']))

                # причина: требование изменилось – название документа с обычным и с неразрывным пробелом теперь одна группа
                self.assertEqual([words(x.get_text()).strip('«»') for x in doc.select('#v-norms blockquote')], [words(x['quote']).strip('«»') for g in dict.fromkeys(words(x['group']) for x in norms) for x in norms if words(x['group']) == g])
                cards = {words(x.blockquote.get_text()).strip('«»'): x for x in doc.select('.x-norm')}
                for x in norms:
                    card = cards[words(x['quote']).strip('«»')]
                    self.assertEqual([int(b['data-go']) for b in card.select('.x-go')], [place[y['lesson'], y['slide']] for y in x['slides']])
                    self.assertIn(x['p'], words(card.h4.get_text()))
                    self.assertTrue(card.select_one('.gos > a')['href'].endswith(f'sources.html#{x["src"]}'))
                    self.assertIn(words(x['note']), words(card.get_text()))
                self.assertNotRegex(' '.join(x.get_text() for x in doc.select('.x-norm h4, #v-norms h3, #v-norms .chip')), r'(?i)приказ\w*\s№')

                rows = doc.select('#v-plan .row')
                self.assertEqual([(r.b.get_text(), r['data-go']) for r in rows], [(str(k + 1), str(k)) for k in range(148)])
                self.assertEqual([words(r.span.find(string=True)) for r in rows], [words(s['title']) for _, _, s in slides])
                self.assertEqual([words(p.get_text(' ')) for p in doc.select('.pause')], ['11:00–11:10 Перерыв, 10 минут сейчас', '12:40–13:30 Обед, 50 минут сейчас', '15:00–15:10 Перерыв, 10 минут сейчас'])

                view = doc.find(id='v-materials')
                text, checked = words(view.get_text(' ')), 0
                flat = lambda x: re.sub(r'\s', '', x)
                for kit in ('teacher-plan', 'workbook', 'blanks'):
                    source = BeautifulSoup((self.root / f'_src/kit/{kit}.html').read_text(encoding='utf-8'), 'html.parser')
                    for x in source.select('section h2, section p, section li, section td, section th'):
                        if x.find(['ref', 'p', 'li', 'td']) is None and x.get_text(strip=True):
                            self.assertIn(flat(x.get_text()), flat(text), kit)
                            checked += 1
                self.assertGreater(checked, 400)
                for x in lessons:
                    box = view.select_one(f'[data-group="{x["n"]}"]')
                    self.assertEqual([a['href'].split('/')[-1] for a in box.select('.hand .file')], [k['file'].split('/')[-1] for k in x['kit']])
                    for t in x['teacher']:
                        self.assertIn(words(t), words(box.get_text()))
                    for b in box.select('.hand .x-go'):
                        self.assertEqual(slides[int(b['data-go'])][0], x['n'])
                    self.assertEqual([slides[int(b['data-go'])][2]['title'].startswith(t) for b, t in zip(box.select('.hand .x-go'), [t for k in x['kit'] for t in k['tasks']], strict=True)], [True] * sum(len(k['tasks']) for k in x['kit']))
                self.assertTrue(all(a['target'] == '_blank' and 'noopener' in a['rel'] for a in doc.select('body a')), 'ссылка не уводит со страницы посреди занятия')

    def test_teacher_page_offers_it_first(self):
        self.fresh()
        first = BeautifulSoup((self.root / 'teacher.html').read_text(encoding='utf-8'), 'html.parser').select_one('main section[id]')
        self.assertEqual(words(first.h2.find(string=True)), 'Общий суфлёр на все занятия')
        one, two = first.select('.btn')
        self.assertEqual((one['href'], words(one.get_text())), ('prompter-all.html', 'Открыть'))
        self.assertEqual((two['href'], two.has_attr('download')), ('files/prompter-all.html', True))
        size = (self.root / 'files/prompter-all.html').stat().st_size / 2 ** 20
        self.assertIn(f'{size:.1f}'.replace('.', ',') + ' МБ', words(two.get_text()))
        self.assertEqual([a['href'] for a in first.select('p a')], [f'prompter-{n}.html' for n in (1, 2, 3, 4)])

    def test_bad_row_stops_the_build(self):
        self.data('_src/data/qa.json', lambda d: d[3].update(slide='s99'))
        self.refuses(f'qa.json, {self.read("_src/data/qa.json")[3]["id"]}: в занятии', "нет слайда 's99'")

    def test_lost_section_for_the_buttons(self):
        self.text('_src/pages/teacher.html', '<section id="common">', '<section id="commmon">')
        self.refuses('teacher', 'id="common"')

    def test_trial_rows_are_told(self):
        """Черновик о пробных строках напоминает, а выпуск и --check с ними не проходят. причина: требование изменилось, раньше хватало напоминания."""
        def trial(d):
            for i, x in enumerate(d):
                x['id'] = f'{"proba" if i < 2 else "row"}-{i}'
        for name in ('qa', 'norms'):
            self.data(f'_src/data/{name}.json', trial)
        for name in FILES:
            (self.root / name).write_bytes(b'x' * 2048)
        self.assertIn('ВНИМАНИЕ: в qa.json и norms.json пробных строк 4,', self.fresh(code=0))
        self.assertEqual(self.build('--check', '--draft')[0], 0)
        for keys in ((), ('--check',)):
            with self.subTest(keys):
                self.refuses('в qa.json и norms.json пробных строк 4: proba-0, proba-1, proba-0, proba-1.', keys=keys)
        for name in ('qa', 'norms'):
            self.data(f'_src/data/{name}.json', lambda d: [x.update(id=x['id'].replace('proba', 'row')) for x in d] and None)
        for keys in ((), ('--check',)):
            code, out = self.build(*keys)
            self.assertEqual((code, 'пробных строк' in out), (0, False), out[-600:])


class Rows(unittest.TestCase):
    """Проверка записей qa.json и norms.json: рядом с каждым отказом – почти такая же верная запись."""
    LESSONS = [{'n': 1, 'slides': [{'id': 's1', 'qa': [{'q': 'Кто подаёт заявку?', 'a': 'а'}]}, {'id': 's2'}], 'questions': [{'q': 'Что дальше?', 'a': 'а'}]}, {'n': 2, 'slides': [{'id': 's3'}], 'questions': []}]
    SOURCES = SimpleNamespace(items={'o240': {}})
    Q = dict(id='a1', lesson=1, slide='s2', q='Сколько ждать?', short='До 15 дней.', more=['Подробно.'], basis=[{'src': 'o240', 'p': 'п. 7'}, {'advice': True}])
    N = dict(id='n1', group='Приказ ФСТЭК России № 240', src='o240', p='п. 7', quote='слово — слово', note='', slides=[{'lesson': 2, 'slide': 's3'}])

    def told(self, qa=None, norms=None):
        with mock.patch.object(prompter_all, 'load', {'qa.json': [self.Q] if qa is None else qa, 'norms.json': [self.N] if norms is None else norms}.get):
            try:
                prompter_all.load_extra(self.LESSONS, self.SOURCES)
            except core.BuildError as e:
                return str(e)
        return ''

    def test_good(self):
        self.assertEqual(self.told(), '')
        self.assertEqual(self.told([{**self.Q, 'old': 'x', 'more': [], 'basis': [{'src': 'o240'}]}, {**self.Q, 'id': 'a2', 'q': 'Сколько ждать решения?', 'basis': [{'advice': True}]}], [{**self.N, 'slides': [], 'old': 'x', 'p': ''}, {**self.N, 'id': 'n2'}]), '')

    def test_bad_question(self):
        for change, why in ((dict(slide='s3'), "в занятии 1 нет слайда 's3'"), (dict(lesson=5), 'занятия 5 нет'), (dict(lesson='1'), "занятия '1' нет"), (dict(lesson=True), 'занятия True нет'), (dict(lesson=1.0), 'занятия 1.0 нет'), (dict(lesson=[1]), 'занятия [1] нет'), (dict(slide=['s2']), "в занятии 1 нет слайда ['s2']"), (dict(slide={'id': 's2'}), 'в занятии 1 нет слайда {'), (dict(slide=None), 'в занятии 1 нет слайда None'), (dict(q=' '), 'пустое поле q'), (dict(short=''), 'пустое поле short'),
                            (dict(short=None), 'пустое поле short'), (dict(more=['а', ' ']), 'поле more'), (dict(more='текст'), 'поле more'), (dict(basis=[]), 'нет основания'), (dict(basis=[{'src': 'o241', 'p': 'п. 1'}]), "источника 'o241' нет"), (dict(basis=[{'advice': False}]), 'основание'),
                            (dict(basis=[{'advice': 1}]), "основание {'advice': 1}"), (dict(basis=[{'advice': 1.0}]), "основание {'advice': 1.0}"), (dict(basis=[{'advice': 'да'}]), 'основание'), (dict(basis=[{'advice': True, 'src': 'o240'}]), 'основание'), (dict(basis=[{'src': ['o240']}]), "источника ['o240'] нет"),
                            (dict(basis=[{'src': 'o240', 'pp': 'п. 1'}]), 'основание'), (dict(basis=['o240']), 'основание'), (dict(basis=[{'src': 'o240', 'p': 7}]), 'основание'), (dict(short='Да — можно.'), 'в тексте «—»'), (dict(more=['а → б']), 'в тексте «→»'),
                            (dict(q='Что решает ФСТЭК?'), 'в тексте «ФСТЭК»'), (dict(q='кто подает заявку'), 'такой вопрос уже есть: занятие 1'), (dict(q='Что дальше?'), 'такой вопрос уже есть: занятие 1')):
            with self.subTest(change):
                self.assertRegex(self.told([{**self.Q, 'id': 'a7', **change}]), '^qa\\.json, a7: .*' + re.escape(why))
        self.assertIn('qa.json, a1: id повторяется', self.told([self.Q, {**self.Q, 'q': 'Другой?'}]))
        self.assertIn('qa.json, a2: такой вопрос уже есть: qa.json, a1', self.told([self.Q, {**self.Q, 'id': 'a2'}]))
        self.assertIn('a1: нет поля short, незнакомое поле shrot', self.told([{('shrot' if k == 'short' else k): v for k, v in self.Q.items()}]))
        self.assertIn('у записи 2 нет id', self.told([self.Q, {**self.Q, 'id': ' '}]))

    def test_bad_norm(self):
        for change, why in ((dict(src='o241'), "источника 'o241' нет"), (dict(quote=' '), 'пустое поле quote'), (dict(group=''), 'пустое поле group'), (dict(p=None), 'поле p – не строка'), (dict(note=None), 'поле note – не строка'), (dict(slides=[{'lesson': 1, 'slide': 's3'}]), "в занятии 1 нет слайда 's3'"),
                            (dict(slides=['s3']), 'поле slides'), (dict(slides=[{'lesson': 2, 'slide': ['s3']}]), "в занятии 2 нет слайда ['s3']"), (dict(slides=[{'lesson': 2, 'slide': {}}]), 'в занятии 2 нет слайда {}'), (dict(slides=[{'lesson': [2], 'slide': 's3'}]), 'занятия [2] нет'), (dict(src=['o240']), "источника ['o240'] нет"), (dict(slides=[{'lesson': 2, 'slide': 's3', 'x': 1}]), 'поле slides'), (dict(slides=None), 'поле slides'), (dict(note='а — б'), 'в тексте «—»'), (dict(group='Приказ ФСТЭК № 240'), 'в тексте «ФСТЭК»')):
            with self.subTest(change):
                self.assertRegex(self.told(norms=[{**self.N, 'id': 'n7', **change}]), '^norms\\.json, n7: .*' + re.escape(why))
        self.assertIn('norms.json, n1: id повторяется', self.told(norms=[self.N, self.N]))

    def test_empty_file_is_not_silence(self):
        for name in ('qa', 'norms'):
            for value in ([], {}, [1]):
                with self.subTest(name, value=value):
                    self.assertEqual(self.told(**{name: value}), f'{name}.json: нужен непустой список записей')

    def test_all_faults_at_once(self):
        told = self.told([{**self.Q, 'slide': 's9'}, {**self.Q, 'id': 'a2', 'q': 'Другой?', 'short': ''}], [{**self.N, 'src': 'x'}])
        self.assertEqual(told, "qa.json, a1: в занятии 1 нет слайда 's9'; qa.json, a2: пустое поле short; norms.json, n1: источника 'x' нет в sources.json")
        self.assertRegex(self.told([{**self.Q, 'id': f'b{i}', 'short': ''} for i in range(20)]), 'b11: пустое поле short; и ещё 8$')

    def test_source_names_are_said_in_full(self):
        for short, long in (('приказ № 240, п. 4', 'приказ ФСТЭК России № 240, п. 4'), ('Приказ № 240', 'Приказ ФСТЭК России № 240'), ('Методика, п. 5', 'Методика ФСТЭК России, п. 5'), ('Методика ФСТЭК России, п. 5', 'Методика ФСТЭК России, п. 5'), ('ГОСТ Р 56939-2024, 5.1', 'ГОСТ Р 56939-2024, 5.1'),
                            ('Положение (приказ ФСТЭК России № 55)', 'Положение (приказ ФСТЭК России № 55)')):
            self.assertEqual(words(prompter_all.full(core.nbsp(short))), long)


class Lesson(unittest.TestCase):
    """Проверка файла занятия на маленьком примере: рядом с каждым отказом – почти такая же верная запись."""
    GOOD = {'n': 1, 'min': 10, 'plan': [{'id': 'b1', 'min': 4}, {'id': 'b2', 'min': 6.0}],
            'slides': [{'id': 's1', 'b': 'b1', 'kind': 'cover', 'title': 'Начало', 'min': 4}, {'id': 's2', 'b': 'b2', 'kind': 'task', 'title': 'З-1.1. Заявка', 'min': 2.5, 'time': 2}, {'id': 's3', 'b': 'b2', 'kind': 'answer', 'title': 'З-1.10. Другая', 'min': 3}, {'id': 's4', 'b': 'b2', 'kind': 'cards', 'title': 'З-1.2, шаг 1', 'min': .5}],
            'kit': [{'file': 'files/workbook.docx', 'pages': '', 'tasks': ['З-1.1'], 'input': 'Тетрадь', 'answers': ['s3']}]}
    READY = {'files/workbook.docx', 'files/slides-1.pdf'}

    def told(self, change=None, raw=None):
        x = copy.deepcopy(self.GOOD)
        if change:
            change(x)
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(core, 'SRC', Path(tmp)):
            (Path(tmp) / 'lessons').mkdir()
            (Path(tmp) / 'lessons/lesson-1.json').write_text(raw(json.dumps(x)) if raw else json.dumps(x), encoding='utf-8')
            try:
                self.assertEqual(core.load_lesson(1), x)
            except core.BuildError as e:
                return str(e).replace(tmp, '')
        return ''

    def test_durations(self):
        self.assertEqual(self.told(), '')
        for v in (0, 0.0, -1, True, '2', None, [2], 1440, 10 ** 400):
            with self.subTest(v):
                def shift(x):                                     # сумма прежняя: её проверка такую правку не видит
                    x['slides'][1]['min'] = v
                    if type(v) in (int, float) and abs(v) < 2:
                        x['slides'][0]['min'] = 6.5 - v
                self.assertEqual(self.told(shift), f'lesson-1.json: длительность – число минут больше нуля, а здесь слайд s2: min {v!r}')
        self.assertIn('слайд s2: min None', self.told(lambda x: x['slides'][1].pop('min')))
        self.assertIn('слайд s2: time 0', self.told(lambda x: x['slides'][1].update(time=0)))
        self.assertIn('часть плана b2: min 0', self.told(lambda x: x['plan'][1].update(min=0)))
        self.assertIn('занятие: min True', self.told(lambda x: x.update(min=True)))
        self.assertIn('слайд s1: min 0; слайд s4: min -1', self.told(lambda x: [x['slides'][0].update(min=0), x['slides'][3].update(min=-1)]))

    def test_task_has_its_time(self):
        self.assertEqual(self.told(lambda x: x['slides'][1].pop('time')), 'lesson-1.json: длительность – число минут больше нуля, а здесь слайд s2: time None')
        self.assertEqual(self.told(lambda x: x['slides'][1].update(kind='answer') or x['slides'][1].pop('time')), '')

    def test_minutes_agree(self):
        """Каждое число само по себе годится, а вместе они называют разную длительность."""
        def both(x):                                              # занятие, план и слайды удлинили вместе
            x.update(min=11)
            x['plan'][0]['min'] = x['slides'][0]['min'] = 5
        def tenths(x):                                            # 0.1 + 0.2 в памяти компьютера не равно 0.3
            x.update(min=6.3)
            x['plan'][0]['min'] = .3
            x['slides'][0]['min'] = .1
            x['slides'].insert(1, {**x['slides'][0], 'id': 's5', 'min': .2})
        for good in (both, tenths):
            self.assertEqual(self.told(good), '')
        for change, told in ((lambda x: x.update(min=60), 'у занятия min 60, а части плана вместе занимают 10; у занятия min 60, а слайды вместе занимают 10'),
                             (lambda x: x['plan'][0].update(min=5), 'у занятия min 10, а части плана вместе занимают 11; у части плана b1 min 5, а её слайды вместе занимают 4'),
                             (lambda x: [x['plan'][0].update(min=5), x['plan'][1].update(min=5)], 'у части плана b1 min 5, а её слайды вместе занимают 4; у части плана b2 min 5, а её слайды вместе занимают 6'),
                             (lambda x: x['slides'][3].update(min=1.25), 'у занятия min 10, а слайды вместе занимают 10.75; у части плана b2 min 6.0, а её слайды вместе занимают 6.75'),
                             (lambda x: x['slides'][3].update(min=.51), 'у занятия min 10, а слайды вместе занимают 10.01; у части плана b2 min 6.0, а её слайды вместе занимают 6.01'),
                             (lambda x: x['slides'][3].update(b='b9'), "у слайда s4 часть 'b9', а в плане есть b1, b2; у части плана b2 min 6.0, а её слайды вместе занимают 5.5"),
                             (lambda x: x['slides'][3].pop('b'), "у слайда s4 часть None, а в плане есть b1, b2; у части плана b2 min 6.0, а её слайды вместе занимают 5.5")):
            with self.subTest(told):
                self.assertEqual(self.told(change), f'lesson-1.json: минуты не сходятся: {told}. Исправьте min, чтобы они совпали')

    def test_numbers_json_does_not_have(self):
        for v in ('NaN', 'Infinity', '-Infinity', '1e999'):
            for old, place in (('2.5', 'slides, s2, min'), ('6.0', 'plan, b2, min')):
                with self.subTest(v, place=place):
                    told = self.told(raw=lambda t: t.replace(old, v, 1))
                    self.assertRegex(told, 'lesson-1\\.json: ' + place + ': NaN и бесконечность')
        self.assertRegex(self.told(raw=lambda t: t.replace('2.5', '1' * 5000)), 'lesson-1\\.json: ошибка в JSON')

    def test_same_key_twice(self):
        told = self.told(raw=lambda t: t.replace('"min": 2.5', '"min": 2.5, "min": 1'))
        self.assertRegex(told, 'lesson-1\\.json: в одной записи повторяется ключ min; запись начинается с .*"s2"')

    def test_shape(self):
        for change, why in ((lambda x: x.update(n=True), 'внутри номер занятия True'), (lambda x: x.update(n=2), 'внутри номер занятия 2'), (lambda x: x.update(slides=[]), 'непустые списки'), (lambda x: x.update(kit={}), 'непустые списки'), (lambda x: x.pop('plan'), 'непустые списки'), (lambda x: x.update(kit=[]), 'непустые списки'), (lambda x: x.update(kit=None), 'непустые списки'), (lambda x: x.update(kit=['а']), 'непустые списки'),
                            (lambda x: x['slides'].append('s5'), 'непустые списки'), (lambda x: x['slides'][2].update(id=['s3']), "у слайда 3 обозначение id ['s3']"), (lambda x: x['slides'][2].update(id='s3" x="'), 'у слайда 3 обозначение id'), (lambda x: x['slides'][2].pop('id'), 'у слайда 3 обозначение id None')):
            with self.subTest(why):
                told = self.told(change)
                self.assertTrue(told.startswith('lesson-1.json: ') and why in told, told)
        self.assertEqual(self.told(lambda x: x.pop('kit')), '', 'движок общий: раздаток у занятия может не быть, для этого сайта их требует build.py')

    def kit(self, ready=READY, **change):
        x = copy.deepcopy(self.GOOD)
        k = x['kit'][0]
        k.update(change)
        x['kit'] = [{f: v for f, v in k.items() if v is not ...}]
        try:
            prompter_all.check_kit(x, ready)
        except core.BuildError as e:
            self.assertTrue(str(e).startswith('lesson-1.json, раздатка 1'), e)
            return str(e)
        return ''

    def test_every_task_has_its_slide(self):
        for good in ([], ['З-1.1'], ['З-1.10', 'З-1.2'], ['З-1.2, шаг 1'], ['Начало']):
            self.assertEqual(self.kit(tasks=good), '', good)
        for tasks, name in ((['З-1.9'], '«З-1.9»'), (['З-1.1', 'З-1.9'], '«З-1.9»'), (['З-1'], '«З-1»'), (['З-1.'], '«З-1.»'), (['Нача'], '«Нача»'), (['.*'], '«.*»')):
            with self.subTest(tasks):
                self.assertIn(f'files/workbook.docx: ни один слайд не называется как задание {name}', self.kit(tasks=tasks))
        self.assertEqual([prompter_all.task_slide(self.GOOD, t) for t in ('З-1.1', 'З-1.10', 'З-1.2')], ['s2', 's3', 's4'])

    def test_fields_of_a_handout(self):
        for change in (dict(tasks='З-1.1'), dict(tasks=['']), dict(tasks=[1]), dict(tasks=None), dict(answers='s3'), dict(input=''), dict(input=None), dict(pages=None)):
            with self.subTest(change):
                self.assertIn('input – непустая строка', self.kit(**change))
        self.assertIn('расходятся: tasks', self.kit(tasks=...))
        self.assertIn('расходятся: taks', self.kit(taks=[]))

    def test_file_is_from_the_list(self):
        for f in ('files/workbook.docx', 'files/slides-1.pdf'):
            self.assertEqual((self.kit(file=f), self.kit(None, file=f)), ('', ''))
        for f in ('files/workbook.docx" onclick="x()', 'files/a&b.docx', 'files/../index.html', 'workbook.docx', 'assets/og.png', 'files/Workbook.docx', 'https://example.org/files/workbook.docx', '', None, ['files/workbook.docx']):
            with self.subTest(f):
                for ready in (self.READY, None):
                    self.assertIn(f'файла {f!r} нет в перечне _build/files.json', self.kit(ready, file=f))
        self.assertIn('нет в перечне', self.kit(file='files/blanks.docx'))

    def test_list_of_files(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(build, 'ROOT', Path(tmp)):
            path = Path(tmp) / '_build/files.json'
            path.parent.mkdir()
            part, last = {'раздатки': {'из': {}, 'файлы': {'files/a.pdf': '1', 'assets/og.png': '2'}}}, {'страницы': {'из': {}, 'файлы': {'files/b.html': '1', 'c.html': '1'}}}
            for record in (None, {}, part):
                if record is not None:
                    path.write_text(json.dumps(record), encoding='utf-8')
                self.assertIsNone(build.handouts(True))
                with self.assertRaisesRegex(core.BuildError, 'files.json: нет полного перечня'):
                    build.handouts(False)
            # первая сборка: архивы готовы, а страницы ещё только собираются; суфлёры, которые кладёт рядом сам build.py, известны заранее
            path.write_text(json.dumps({**part, 'архивы': {'из': {}, 'файлы': {'files/student.zip': '1'}}}), encoding='utf-8')
            self.assertEqual([build.handouts(d) for d in (True, False)], [{'files/a.pdf', 'files/student.zip', *(f'files/prompter-{n}.html' for n in (1, 2, 3, 4, 'all'))}] * 2)
            path.write_text(json.dumps({**part, **last}), encoding='utf-8')
            self.assertEqual([build.handouts(d) for d in (True, False)], [{'files/a.pdf', 'files/b.html'}] * 2)
            for bad in ('[]', '{"страницы": 5}', '{"страницы": {"файлы": []}}', '{"страницы": {}}'):
                path.write_text(bad, encoding='utf-8')
                for draft in (True, False):
                    with self.assertRaisesRegex(core.BuildError, 'files.json повреждён'):
                        build.handouts(draft)


class Strict(unittest.TestCase):
    def test_page_data(self):
        self.assertEqual(core.pack({'а': '</script>', 'b': [1.5]}, 'x'), '{"а":"<\\/script>","b":[1.5]}')
        for v in (math.nan, math.inf, -math.inf):
            with self.assertRaisesRegex(core.BuildError, '^lesson-3.json: данные для страницы'):
                core.pack({'slides': [{'min': v}]}, 'lesson-3.json')

    def test_no_loose_json_in_the_builders(self):
        """Читают JSON только две строгие функции, а пишут его всюду с отказом на NaN."""
        seen, loose = 0, []
        for f in sorted((ROOT / '_build').glob('*.py')):
            if f.name.startswith(('test_', 'qa_')):          # проверки, а не сборка
                continue
            for x in ast.walk(ast.parse(f.read_text(encoding='utf-8'))):
                if isinstance(x, ast.Call) and isinstance(x.func, ast.Attribute) and getattr(x.func.value, 'id', '') == 'json':
                    seen += 1
                    keys = {k.arg: ast.unparse(k.value) for k in x.keywords}
                    message = f.name == 'core.py' and 'pairs' in ast.unparse(x)              # начало записи внутри сообщения об ошибке
                    if not ('object_pairs_hook' in keys if x.func.attr in ('load', 'loads') else keys.get('allow_nan') == 'False' or message):
                        loose.append(f'{f.name}, строка {x.lineno}')
        self.assertEqual(loose, [])
        self.assertGreaterEqual(seen, 6)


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
        self.fresh()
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
        for change, told in ((dict(dir=7), 'у вопроса 1 направление 7'), (dict(dir=0), 'у вопроса 1 направление 0'), (dict(dir=True), 'у вопроса 1 направление True'), (dict(id=True), 'номер вопроса True – не целое число'), (dict(id=2), 'номера вопросов повторяются: 2')):
            with self.subTest(change):
                self.data('_src/data/selfcheck.json', lambda d: d[0].update(change))
                self.refuses('selfcheck.json: ' + told)
                shutil.copy(ROOT / '_src/data/selfcheck.json', self.root / '_src/data/selfcheck.json')

    def test_lesson_data(self):
        name = '_src/lessons/lesson-2.json'
        for change, told in ((lambda d: d['slides'][-1].update(id='s16'), 'lesson-2.json: id слайдов повторяются: s16'), (lambda d: d['kit'][1].update(answers=['s16', 's999']), 'lesson-2.json: ответы к заданиям ссылаются на слайды, которых нет: s999'),
                             (lambda d: d.update(n=1), 'lesson-2.json: внутри номер занятия 1, а в имени файла 2'), (lambda d: d.pop('kit') and None, 'lesson-2.json: нет раздаток: нужен kit – непустой список записей'),
                             (lambda d: d.update(min=60), 'lesson-2.json: минуты не сходятся: у занятия min 60, а части плана вместе занимают 90')):
            with self.subTest(told):
                self.data(name, change)
                self.refuses(told)
                shutil.copy(ROOT / name, self.root / name)

    def test_lesson_numbers_and_handouts(self):
        """Те же отказы, что в классе Lesson, доходят до выпуска и до презентаций."""
        name = '_src/lessons/lesson-1.json'
        def shift(d, v):
            d['slides'][0]['min'] += d['slides'][1]['min'] - v
            d['slides'][1]['min'] = v
        for change, told in ((lambda d: d['slides'][1].update(min=math.nan), 'lesson-1.json: slides, s2, min: NaN'), (lambda d: shift(d, 0), 'lesson-1.json: длительность – число минут больше нуля, а здесь слайд s2: min 0'), (lambda d: shift(d, -1), 'слайд s2: min -1'),
                             (lambda d: d['kit'][0].update(tasks=['З-1.9']), 'lesson-1.json, раздатка 1, files/workbook.docx: ни один слайд не называется как задание «З-1.9»'), (lambda d: d['kit'][0].update(file='files/workbook.docx" onclick="x()'), 'lesson-1.json, раздатка 1: файла')):
            with self.subTest(told):
                self.data(name, change)
                self.refuses(told)
                if 'раздатка' not in told:
                    p = subprocess.run([sys.executable, '-X', 'utf8', str(self.root / '_build/make_pptx.py'), '1', '--no-office', '--out', str(self.root / 'pptx')], capture_output=True, text=True, encoding='utf-8')
                    self.assertEqual((p.returncode, told in p.stderr, list((self.root / 'pptx').glob('*'))), (3, True, []), p.stderr)
                shutil.copy(ROOT / name, self.root / name)

    def test_loose_json_in_other_files(self):
        for name, old, new, told in (('_src/data/route.json', '"route"', '"extra": NaN, "route"', 'route.json: extra: NaN'), ('_src/data/qa.json', '"lesson"', '"lesson": 9, "lesson"', 'qa.json: в одной записи повторяется ключ lesson'), ('_src/pages/after.html', '"title"', '"title": "а", "title"', 'after.html: в одной записи повторяется ключ title')):
            with self.subTest(name):
                self.text(name, old, new)
                self.refuses(told)
                shutil.copy(ROOT / name, self.root / name)
        self.data('_src/data/sources.json', lambda d: d.append({**d[0], 'title': 'Другой'}))
        self.refuses('sources.json: источники повторяются: o240')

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

    def test_quotes_in_a_handout_stay_inside_the_address(self):
        """Проверка данных такой путь не пропустит; разметка всё равно обязана его удержать."""
        first = copy.deepcopy(self.ctx.lessons[0])
        first['kit'] = [dict(first['kit'][0], file='files/a"&b.pdf', pages='1<b>2')]
        deck = prompter_all.Deck(self.ctx.lessons)
        for html, base in ((build.lesson_page(first, self.ctx, ''), ''), (prompter_all.handout(first, deck, core.HOST, build.file_title), core.HOST)):
            a = [x for x in BeautifulSoup(html, 'html.parser').select('#practice a, .hand a') if 'files/' in x['href']]
            self.assertEqual([(x['href'], set(x.attrs) - {'class', 'download'}, words(x.get_text())) for x in a], [(base + 'files/a"&b.pdf', {'href'}, 'a"&b, PDF')])
        self.assertIn('с. 1<b>2', words(BeautifulSoup(build.lesson_page(first, self.ctx, ''), 'html.parser').select_one('#practice').get_text()))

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
