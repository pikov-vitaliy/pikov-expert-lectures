"""Проверка общей сборки: порядок шагов, что считается устаревшим, на чём сборка обязана остановиться.

  python _build/test_make_all.py

Сайт поддельный: исходники из одной строки, сборщики пишут в файл то, из чего он собран, и отмечаются в журнале.
"""
import ast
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
import zipfile
from pathlib import Path
from unittest import mock

import make_all

REAL = Path(__file__).resolve().parents[1]
SOURCES = ['_src/lessons/lesson-1.json', '_src/lessons/lesson-2.json', '_src/schemes/path.svg', '_src/schemes/path.json', '_src/data/sources.json', '_src/data/route.json', '_src/data/docs51.json', '_src/data/matrix.json', '_src/data/processes.json', '_src/data/selfcheck.json', '_src/data/qa.json', '_src/data/norms.json',
           '_src/kit/workbook.html', '_src/pages/prepare.html', '_src/pages/index.html', 'assets/site.css', 'assets/site.js', 'assets/fonts/a.woff2',
           '_build/schemes.py', '_build/slides.py', '_build/tables.py', '_build/route_svg.py', '_build/prompter_all.py', '_build/make_docs.py', '_build/make_xlsx.py', '_build/office.py', '_build/office.ps1', '_build/make_all.py']
SLIDES = [f'files/slides-{n}.pdf' for n in (1, 2, 3, 4)] + ['assets/og.png']
DECKS = [f'files/lesson-{n}.pptx' for n in (1, 2, 3, 4)]
KIT = ['files/workbook.docx', 'files/workbook.pdf', 'files/blanks.docx', 'files/teacher-plan.docx', 'files/teacher-plan.pdf', 'files/processes.xlsx', 'files/selfcheck.pdf']
PROMPTER = [f'files/prompter-{n}.html' for n in (1, 2, 3, 4, 'all')]
PAGES = [f'{n}.html' for n in ('index', 'path', 'guide', 'processes', 'audit', 'prepare', 'after', 'lessons', 'teacher', 'sources')] + [f'{k}-{n}.html' for k in ('lesson', 'slides', 'prompter') for n in (1, 2, 3, 4)] + ['prompter-all.html']
STUDENT = ['25 процессов, 118 требований, 51 документ.xlsx', 'Бланки.docx', 'Прочитайте.txt', 'Рабочая тетрадь.docx', 'Рабочая тетрадь.pdf', 'Самопроверка.pdf',
           'Слайды/Занятие 1.pdf', 'Слайды/Занятие 2.pdf', 'Слайды/Занятие 3.pdf', 'Слайды/Занятие 4.pdf']
TEACHER = ['План преподавателя.docx', 'План преподавателя.pdf', *[f'Презентации/Занятие {n}.pptx' for n in (1, 2, 3, 4)], 'Прочитайте.txt',
           *[f'Слушателям/{n}' for n in STUDENT if n != 'Прочитайте.txt'], 'Суфлёр/Все занятия.html', *[f'Суфлёр/Занятие {n}.html' for n in (1, 2, 3, 4)]]
# что лежит в архивах под каждым именем: написано отдельно от таблиц упаковщика
FOR_ALL = {'25 процессов, 118 требований, 51 документ.xlsx': 'processes.xlsx', 'Бланки.docx': 'blanks.docx', 'Рабочая тетрадь.docx': 'workbook.docx', 'Рабочая тетрадь.pdf': 'workbook.pdf', 'Самопроверка.pdf': 'selfcheck.pdf',
           'Слайды/Занятие 1.pdf': 'slides-1.pdf', 'Слайды/Занятие 2.pdf': 'slides-2.pdf', 'Слайды/Занятие 3.pdf': 'slides-3.pdf', 'Слайды/Занятие 4.pdf': 'slides-4.pdf'}
INSIDE = {'student': FOR_ALL,
          'teacher': {'План преподавателя.docx': 'teacher-plan.docx', 'План преподавателя.pdf': 'teacher-plan.pdf', 'Суфлёр/Все занятия.html': 'prompter-all.html',
                      'Презентации/Занятие 1.pptx': 'lesson-1.pptx', 'Презентации/Занятие 2.pptx': 'lesson-2.pptx', 'Презентации/Занятие 3.pptx': 'lesson-3.pptx', 'Презентации/Занятие 4.pptx': 'lesson-4.pptx',
                      'Суфлёр/Занятие 1.html': 'prompter-1.html', 'Суфлёр/Занятие 2.html': 'prompter-2.html', 'Суфлёр/Занятие 3.html': 'prompter-3.html', 'Суфлёр/Занятие 4.html': 'prompter-4.html', **{f'Слушателям/{k}': v for k, v in FOR_ALL.items()}}}
FAKE = '''import sys, os, pathlib
root = pathlib.Path(__file__).resolve().parents[1]
if '--ready' in sys.argv:
    with open(root / 'ready.txt', 'a', encoding='utf-8') as f: f.write(' '.join(sys.argv[2:]) + '\\n')
    sys.exit(int((root / 'unfit.txt').read_text()) if (root / 'unfit.txt').exists() else 0)
with open(root / 'runs.txt', 'a', encoding='utf-8') as f: f.write({name!r} + ' ' + ' '.join(sys.argv[1:]) + '\\n')
fail = (root / 'fail.txt').read_text().split() if (root / 'fail.txt').exists() else ['']
if fail[0] == {name!r}: sys.exit(int(fail[1]))
skip = (root / 'skip.txt').read_text() if (root / 'skip.txt').exists() else ''
text = ''.join(p.read_text(encoding='utf-8') for p in sorted((root / '_src').rglob('*')) if p.is_file())
for n in {files!r}:
    path, new, was = root / n, root / (n + '.new'), (root / n).stat().st_mtime_ns if (root / n).exists() else 1
    if n != skip:
        new.write_bytes((n + '\\n' + text).encode('utf-8'))
        if (root / 'clock.txt').exists(): os.utime(new, ns=(was, was))
        os.replace(new, path)
    elif (root / 'clock.txt').exists():
        os.utime(path, ns=(was + 10**10, was + 10**10))
if (root / 'edit.txt').exists():
    who, what = (root / 'edit.txt').read_text(encoding='utf-8').split('|')
    if who == ' '.join([{name!r}, *sys.argv[1:]]):
        (root / 'edit.txt').unlink()
        (root / what).write_text('правка во время сборки', encoding='utf-8')
sys.exit(4 if '--draft' in sys.argv and not (root / 'files/teacher.zip').exists() else 0)
'''


def same_inside(test, root):
    """Каждый файл архива побайтно равен своему источнику, лишних и забытых нет."""
    for kind, files in INSIDE.items():
        with zipfile.ZipFile(root / f'files/{kind}.zip') as z:
            test.assertEqual(sorted(z.namelist()), sorted([*files, 'Прочитайте.txt']))
            for name, file in files.items():
                data = (root / 'files' / file).read_bytes()
                test.assertTrue(z.read(name) == (data.replace(b'\r\n', b'\n') if file.endswith('.html') else data), f'{kind}.zip: {name} – не files/{file}')


class Site(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='make-all-')
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / 'fstec-sdlc'
        self.shared = Path(tmp.name) / '_PROJECT'            # блок «Что дальше» берётся из общих файлов сайта
        self.shared.mkdir()
        for name in ('related_materials.py', 'related-materials.json'):
            shutil.copy(REAL.parent / '_PROJECT' / name, self.shared / name)
        for name in SOURCES:
            self.write(name, f'{name}\nвторая строка\n')
        self.write('_build/core.py', "VERSION = '2027-01-05'\n")
        (self.root / 'files').mkdir()
        for name, files in {'build.py': PAGES + PROMPTER, 'make_media.py': SLIDES, 'make_pptx.py': DECKS, 'make_files.py': KIT}.items():
            self.write(f'_build/{name}', FAKE.format(name=name, files=files))

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8', newline='\n')

    def call(self, *argv):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = make_all.main(list(argv), self.root)
        return code, out.getvalue()

    def runs(self):
        path = self.root / 'runs.txt'
        lines = path.read_text(encoding='utf-8').split('\n')[:-1] if path.exists() else []
        path.unlink(missing_ok=True)
        return [x.strip() for x in lines]

    def built(self):
        code, out = self.call()
        self.assertEqual(code, 0, out)
        self.runs()

    def says(self, *want):
        """--check: код 1 и ровно эти строки."""
        code, out = self.call('--check')
        got = [x.removeprefix('УСТАРЕЛО: ') for x in out.splitlines() if x.startswith('УСТАРЕЛО: ')]
        self.assertEqual((code, got), (1 if want else 0, list(want)), out)
        self.assertIn(f'шагов 5, файлов 46, замечаний {len(want)}', out)


class Order(Site):
    def test_first_build_makes_everything_pages_last(self):
        self.says('слайды PDF: ещё не собирали', 'презентации: ещё не собирали', 'раздатки: ещё не собирали', 'архивы: ещё не собирали', 'страницы: ещё не собирали',)
        code, out = self.call()
        self.assertEqual(code, 0, out)
        self.assertEqual(self.runs(), ['build.py --draft', 'make_media.py', 'make_pptx.py', 'make_files.py', 'build.py --draft', 'build.py'])
        # причина: требование изменилось – до первого шага сборка один раз спрашивает build.py --ready, годятся ли данные к выпуску; сам отчёт об этом пишет заглушка
        self.assertEqual((self.root / 'ready.txt').read_text(encoding='utf-8').splitlines(), [' '.join([*SLIDES[:4], *DECKS, *KIT, 'files/student.zip', 'files/teacher.zip', *PROMPTER])])
        (self.root / 'ready.txt').unlink()
        made = {p.relative_to(self.root).as_posix() for p in self.root.rglob('*') if p.is_file()} - {*SOURCES} - {f'_build/{n}.py' for n in ('core', 'build', 'make_media', 'make_pptx', 'make_files')}
        self.assertEqual(made, {*SLIDES, *DECKS, *KIT, *PROMPTER, *PAGES, 'files/student.zip', 'files/teacher.zip', '_build/files.json'})
        self.says()

    def test_nothing_to_do(self):
        self.built()
        before = {p: p.stat().st_mtime_ns for p in self.root.rglob('*') if p.is_file()}
        code, out = self.call()
        self.assertEqual((code, self.runs(), out.count(': свежие')), (0, [], 5))
        self.assertEqual(len((self.root / 'ready.txt').read_text(encoding='utf-8').splitlines()), 1, 'собирать нечего – и данные проверять незачем')
        self.assertEqual({p: p.stat().st_mtime_ns for p in self.root.rglob('*') if p.is_file()}, before)

    def test_force(self):
        self.built()
        self.assertEqual(self.call('--force')[0], 0)
        self.assertEqual(len(self.runs()), 6)

    def test_lesson_changed(self):
        self.built()
        self.write('_src/lessons/lesson-2.json', 'новый текст\n')
        why = 'после сборки изменился _src/lessons/lesson-2.json'
        self.says(f'слайды PDF: {why}', f'презентации: {why}', f'архивы: {why}', f'страницы: {why}')
        self.assertEqual(self.call()[0], 0)
        self.assertEqual(self.runs(), ['build.py --draft', 'make_media.py', 'make_pptx.py', 'build.py --draft', 'build.py'])
        self.says()

    def test_workbook_changed(self):
        self.built()
        self.write('_src/kit/workbook.html', 'новое задание\n')
        why = 'после сборки изменился _src/kit/workbook.html'
        self.says(f'раздатки: {why}', f'архивы: {why}', f'страницы: {why}')          # тексты раздаток есть и в общем суфлёре

    def test_source_appeared_and_vanished(self):
        self.built()
        self.write('_src/schemes/new.svg', 'схема\n')
        (self.root / '_src/schemes/path.svg').unlink()
        self.says(*[f'{step}: после сборки {what}' for step in ('слайды PDF', 'презентации', 'архивы', 'страницы') for what in ('появился _src/schemes/new.svg', 'пропал _src/schemes/path.svg')])

    def test_line_ends_do_not_matter(self):
        self.built()
        for p in self.root.rglob('*'):
            if p.is_file() and p.suffix in {'.json', '.html', '.svg', '.css', '.js', '.py', '.ps1'} and p.name != 'files.json':
                p.write_bytes(p.read_bytes().replace(b'\n', b'\r\n'))
        self.says()

    def test_who_depends_on_what(self):
        slides, decks, kit, zips, pages = 'слайды PDF', 'презентации', 'раздатки', 'архивы', 'страницы'
        self.built()
        for name, steps in (('_src/data/route.json', (slides, decks, kit, zips, pages)), ('_build/build.py', (slides, zips, pages)), ('_build/prompter_all.py', (slides, zips, pages)), ('_src/data/qa.json', (slides, zips, pages)), ('_src/data/norms.json', (slides, zips, pages)), ('_build/route_svg.py', (slides, zips, pages)),
                            ('_build/tables.py', (slides, kit, zips, pages)), ('assets/fonts/a.woff2', (slides, decks, zips, pages)), ('_build/make_all.py', (zips,)), ('_src/pages/index.html', (zips, pages))):
            with self.subTest(name):
                good = (self.root / name).read_bytes()
                self.write(name, 'другое\n')
                self.says(*[f'{step}: после сборки изменился {name}' for step in steps])
                (self.root / name).write_bytes(good)
        self.says()

    def test_block_from_the_shared_files(self):
        """Поменялась только подпись соседнего материала: страница устарела. Чужая страница – нет."""
        self.built()
        path = self.shared / 'related-materials.json'
        good = path.read_text(encoding='utf-8')
        config = json.loads(good)
        first = config['pages']['fstec-sdlc/index.html']['next'][0]
        save = lambda: path.write_text(json.dumps(config, ensure_ascii=False), encoding='utf-8')
        save()
        self.says()                                        # другая запись того же самого ничего не меняет
        stranger = next(x for x in config['materials'] if x not in config['pages']['fstec-sdlc/index.html']['next'])
        config['materials'][stranger]['why'] += ' Правка.'
        save()
        self.says()
        config['materials'][first]['why'] += ' Правка.'
        save()
        why = f'страницы: после сборки изменился {make_all.BLOCK}'
        self.says(why)
        code, out = self.call()
        self.assertEqual((code, self.runs()), (0, ['build.py']), out)
        self.says()
        script = self.shared / 'related_materials.py'
        text = script.read_text(encoding='utf-8')
        self.assertIn("'head': 'Что дальше'", text)
        script.write_text(text.replace("'head': 'Что дальше'", "'head': 'Куда дальше'"), encoding='utf-8')
        self.says(why)

    def test_block_that_cannot_be_read(self):
        self.built()
        path = self.shared / 'related-materials.json'
        good = path.read_text(encoding='utf-8')
        config = json.loads(good)
        del config['pages']['fstec-sdlc/index.html']
        for text, words in (('{', 'не прочитать'), (json.dumps(config), "нет записи 'fstec-sdlc/index.html'")):
            path.write_text(text, encoding='utf-8')
            for argv in (['--check'], []):
                code, out = self.call(*argv)
                self.assertEqual((code, self.runs()), (3, []), out)
                self.assertIn(words, out)
        path.write_text(good, encoding='utf-8')
        (self.shared / 'related_materials.py').unlink()
        code, out = self.call('--check')
        self.assertEqual(code, 3)
        self.assertIn('related_materials.py', out)

    def test_only_the_prompter_changed(self):
        """Один запуск – и в архиве преподавателя уже новый суфлёр."""
        self.built()
        code = (self.root / '_build/build.py').read_text(encoding='utf-8')
        self.write('_build/build.py', code.replace("(n + '\\n' + text)", "(n + (' новая разметка' if 'files/prompter' in n else '') + '\\n' + text)"))
        self.assertEqual(self.call()[0], 0)
        with zipfile.ZipFile(self.root / 'files/teacher.zip') as z:
            self.assertIn('files/prompter-3.html новая разметка', z.read('Суфлёр/Занятие 3.html').decode('utf-8'))
        self.says()

    def test_readme_and_date_reach_the_archives(self):
        self.built()
        self.write('_build/make_all.py', 'другой текст письма\n')
        with mock.patch.dict(make_all.README, student='Новый текст от {date}\n'):
            self.assertEqual(self.call()[0], 0)
            self.says()
            self.write('_build/core.py', "VERSION = '2027-02-06'\n")
            self.assertEqual(self.call()[0], 0)
            self.says()
        with zipfile.ZipFile(self.root / 'files/student.zip') as z:
            self.assertEqual(z.read('Прочитайте.txt').decode('utf-8'), 'Новый текст от 06.02.2027\r\n')
            self.assertEqual({i.date_time for i in z.infolist()}, {(2027, 2, 6, 0, 0, 0)})

    def test_temporary_files_are_not_sources(self):
        self.built()
        for name in ('_src/schemes/path.svg.4242.tmp', 'assets/fonts/a.woff2.4242.tmp'):
            self.write(name, 'обрывок')
        self.says()


class Spoiled(Site):
    def test_file_replaced_by_hand(self):
        self.built()
        self.write('files/lesson-3.pptx', 'поправил вручную')
        self.says('презентации: files/lesson-3.pptx не тот, что собрали', 'архивы: после сборки изменился files/lesson-3.pptx', 'страницы: после сборки изменился files/lesson-3.pptx', 'архивы: в files/teacher.zip лежит не то, что в files/')

    def test_page_edited_by_hand(self):
        self.built()
        self.write('guide.html', 'правка мимо исходников')
        self.says('страницы: guide.html не тот, что собрали')

    def test_file_lost(self):
        self.built()
        (self.root / 'files/selfcheck.pdf').unlink()
        self.says('раздатки: нет файла files/selfcheck.pdf', 'архивы: нет исходника files/selfcheck.pdf', 'страницы: нет исходника files/selfcheck.pdf')

    def test_archives(self):
        self.built()
        for kind, names in (('student', STUDENT), ('teacher', TEACHER)):
            with zipfile.ZipFile(self.root / f'files/{kind}.zip') as z:
                self.assertEqual(z.namelist(), names)
                self.assertIsNone(z.testzip())
                self.assertEqual({i.date_time for i in z.infolist()}, {(2027, 1, 5, 0, 0, 0)})
                self.assertIn('Редакция от 05.01.2027', z.read('Прочитайте.txt').decode('utf-8'))
        same_inside(self, self.root)

    def test_same_files_same_archive(self):
        self.built()
        first = (self.root / 'files/teacher.zip').read_bytes()
        make_all.make_zips(self.root)
        self.assertEqual((self.root / 'files/teacher.zip').read_bytes(), first)

    def test_archives_alone(self):
        """В git архивов нет: --zip собирает их из готовых файлов, и проверка остаётся довольна."""
        self.built()
        first = (self.root / 'files/student.zip').read_bytes()
        for kind in ('student', 'teacher'):
            (self.root / f'files/{kind}.zip').unlink()
        self.assertEqual(self.call('--check')[0], 1)
        code, out = self.call('--zip')
        self.assertEqual((code, self.runs()), (0, []))
        self.assertIn('files/student.zip: файлов 10, ', out)
        self.assertIn('files/teacher.zip: файлов 21, ', out)
        self.assertEqual((self.root / 'files/student.zip').read_bytes(), first)
        self.says()
        (self.root / 'files/blanks.docx').unlink()
        code, out = self.call('--zip')
        self.assertEqual(code, 3)
        self.assertIn('blanks.docx', out)
        self.assertEqual((self.root / 'files/student.zip').read_bytes(), first, 'прежний архив цел')

    def zips(self):
        return {kind: ((self.root / f'files/{kind}.zip').read_bytes(), (self.root / f'files/{kind}.zip').stat().st_ino) for kind in ('student', 'teacher')}

    def test_archives_alone_only_from_fresh_files(self):
        """--zip сверяет остальные шаги с записью: устаревшее, подменённое и не собранное до конца в архив не попадает."""
        self.built()
        before, record = self.zips(), (self.root / '_build/files.json').read_text(encoding='utf-8')
        data = json.loads(record)
        cut = lambda *steps: self.write('_build/files.json', json.dumps({k: v for k, v in data.items() if k not in steps}, ensure_ascii=False))
        for name, spoil, told in (('исходник', lambda: self.write('_src/lessons/lesson-2.json', 'новый текст\n'), 'презентации: после сборки изменился _src/lessons/lesson-2.json'),
                                  ('черновик', lambda: self.write('files/prompter-all.html', 'пробная страница'), 'страницы: files/prompter-all.html не тот, что собрали'),
                                  ('страница', lambda: self.write('guide.html', 'пробная страница'), 'страницы: guide.html не тот, что собрали'),
                                  ('без страниц', lambda: cut('страницы'), 'страницы: ещё не собирали'), ('без записи', (self.root / '_build/files.json').unlink, 'слайды PDF: ещё не собирали')):
            with self.subTest(name):
                keep = {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
                spoil()
                code, out = self.call('--zip')
                self.assertEqual((code, self.zips(), self.runs()), (3, before, []), out)
                self.assertRegex(out, r'^ОШИБКА: архивы не собраны: ')
                self.assertIn(told, out)
                self.assertIn('Запустите python _build/make_all.py', out)
                for p, old in keep.items():
                    p.write_bytes(old)
        cut('архивы')                                            # о самих архивах запись не нужна: их и собирают
        self.write('files/student.zip', 'не архив')
        self.assertEqual(self.call('--zip')[0], 0)
        self.assertEqual({k: v[0] for k, v in self.zips().items()}, {k: v[0] for k, v in before.items()})

    def test_site_without_drafts(self):
        """Тот же движок ведёт сайт, где перед шагами нет --draft: там его сборщик строг всегда, --ready он не знает. Без записи о сборке архивы собираются, но об этом сказано."""
        steps = {k: ((['build.py'] if before else None), *rest) for k, (before, *rest) in make_all.STEPS.items()}
        with mock.patch.object(make_all, 'STEPS', steps):
            code, out = self.call()
            self.assertEqual((code, (self.root / 'ready.txt').exists()), (0, False), out)
            self.assertNotIn('ВНИМАНИЕ', self.call('--zip')[1])
            first = json.loads((self.root / '_build/files.json').read_text(encoding='utf-8'))['слайды PDF']
            (self.root / '_build/files.json').unlink()
            code, out = self.call('--zip')
            self.assertEqual(code, 0)
            self.assertIn('ВНИМАНИЕ: записи _build/files.json нет, свежесть файлов не проверена', out)
            self.write('_build/files.json', json.dumps({'слайды PDF': first}, ensure_ascii=False))
            code, out = self.call('--zip')
            self.assertEqual(code, 3)
            self.assertIn('презентации: ещё не собирали', out)

    def test_other_compression_is_the_same_archive(self):
        self.built()
        path = self.root / 'files/teacher.zip'
        with zipfile.ZipFile(path) as z:
            items = [(i, z.read(i)) for i in z.infolist()]
        size = path.stat().st_size
        with zipfile.ZipFile(path, 'w') as z:
            for i, data in items:
                info = zipfile.ZipInfo(i.filename, i.date_time)
                z.writestr(info, data, zipfile.ZIP_STORED)
        self.assertNotEqual(path.stat().st_size, size)
        self.says()

    def test_archive_spoiled(self):
        """Записи о сборке обмануть можно, содержимое – нет."""
        self.built()
        path, record = self.root / 'files/student.zip', self.root / '_build/files.json'
        good = path.read_bytes()

        def members(change):
            with zipfile.ZipFile(io.BytesIO(good)) as z:
                items = change([(i, z.read(i)) for i in z.infolist()])
            with zipfile.ZipFile(path, 'w') as z:
                for i, data in items:
                    z.writestr(i, data)
        def byte(at, change):
            i = good.index(b'PK\x01\x02') + at                      # запись о первом файле в оглавлении архива
            path.write_bytes(good[:i] + bytes([change(good[i])]) + good[i + 1:])
        for name, spoil in (('под паролем', lambda: byte(8, lambda b: b | 1)), ('другое сжатие', lambda: byte(10, lambda b: 12)), ('без файла', lambda: members(lambda x: x[1:])), ('другой текст', lambda: members(lambda x: [(i, d + b'.') for i, d in x])), ('не архив', lambda: path.write_bytes(b'PK')), ('обрывок', lambda: path.write_bytes(good[:200] + good[260:]))):
            with self.subTest(name):
                spoil()
                d = json.loads(record.read_text(encoding='utf-8'))
                d['архивы']['файлы']['files/student.zip'] = d['страницы']['из']['files/student.zip'] = make_all.digest(path)
                record.write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
                self.says('архивы: в files/student.zip лежит не то, что в files/')


class Digest(unittest.TestCase):
    def test_archive_sum_is_about_the_content(self):
        """Ожидаемая сумма посчитана отдельно: SHA-256 от списка «имя, дата, первые 16 знаков SHA-256 содержимого»."""
        def total(name='а.txt', date=(2027, 1, 5, 0, 0, 0), data=b'one', how=zipfile.ZIP_DEFLATED):
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / 'x.zip'
                with zipfile.ZipFile(path, 'w') as z:
                    z.writestr(zipfile.ZipInfo(name, date), data, how)
                    z.writestr(zipfile.ZipInfo('b.txt', (2027, 1, 5, 0, 0, 0)), b'two', how)
                return make_all.digest(path)
        self.assertEqual(total(), 'd345b3201c69fcf0')
        self.assertEqual(total(how=zipfile.ZIP_STORED), 'd345b3201c69fcf0')
        others = {total(name='в.txt'), total(date=(2027, 1, 6, 0, 0, 0)), total(data=b'one.')}
        self.assertEqual(len(others - {'d345b3201c69fcf0'}), 3)


class Refusals(Site):
    def test_unfit_data_change_nothing(self):
        """Данные не годятся к выпуску: отказ до первого шага, готовые файлы те же. С --force – даже когда всё свежее."""
        self.write('_src/lessons/lesson-1.json', 'прежний\n')
        self.built()
        for unfit in (1, 3):
            for argv, lesson in ((['--force'], 'прежний\n'), ([], 'proba\n'), (['--force'], 'proba\n')):
                with self.subTest(unfit, argv=argv, lesson=lesson):
                    self.write('_src/lessons/lesson-1.json', lesson)
                    self.write('unfit.txt', str(unfit))
                    before = {p: (p.read_bytes(), p.stat().st_ino) for p in self.root.rglob('*') if p.is_file() and p.name != 'ready.txt'}
                    code, out = self.call(*argv)
                    self.assertEqual((code, self.runs()), (3, []), out)
                    self.assertIn('ОШИБКА: данные не годятся к выпуску, готовые файлы не тронуты. Исправьте названное выше и повторите', out)
                    self.assertEqual({p: (p.read_bytes(), p.stat().st_ino) for p in self.root.rglob('*') if p.is_file() and p.name != 'ready.txt'}, before)
        (self.root / 'unfit.txt').unlink()
        self.built()
        self.says()

    def test_builder_failed(self):
        self.built()
        self.write('_src/lessons/lesson-1.json', 'новый текст\n')
        self.write('fail.txt', 'make_pptx.py 1')
        code, out = self.call()
        self.assertEqual((code, self.runs()[-1]), (3, 'make_pptx.py'))
        self.assertIn('ОШИБКА: презентации: make_pptx.py завершился с ошибкой', out)
        code, out = self.call('--check')
        self.assertEqual(code, 1)
        self.assertIn('УСТАРЕЛО: презентации: после сборки изменился _src/lessons/lesson-1.json', out)
        self.assertNotIn('УСТАРЕЛО: слайды PDF', out, 'удавшийся шаг записан')

    def test_draft_failed(self):
        for got in (1, 2, 3):                 # 3 – страниц нет вовсе, печатать со старых нельзя
            with self.subTest(got):
                self.write('fail.txt', f'build.py {got}')
                code, out = self.call()
                self.assertEqual((code, self.runs()), (3, ['build.py --draft']))
                self.assertIn('ОШИБКА: слайды PDF: сначала исправьте страницы, build.py --draft их не собрал', out)
        (self.root / 'fail.txt').unlink()
        self.built()
        self.write('_src/lessons/lesson-1.json', 'новый текст\n')
        self.write('fail.txt', 'build.py 3')
        self.assertEqual((self.call()[0], self.runs()), (3, ['build.py --draft']))
        self.assertIn('слайды PDF: после сборки изменился _src/lessons/lesson-1.json', self.call('--check')[1])

    def test_builder_forgot_a_file(self):
        self.write('skip.txt', 'files/blanks.docx')
        code, out = self.call()
        self.assertEqual((code, self.runs()[-1]), (3, 'make_files.py'))
        self.assertIn('ОШИБКА: раздатки: не появились files/blanks.docx', out)

    def test_builder_left_the_old_file(self):
        self.built()
        old = (self.root / 'files/blanks.docx').read_bytes()
        self.write('_src/kit/workbook.html', 'новое задание\n')
        self.write('skip.txt', 'files/blanks.docx')
        code, out = self.call()
        self.assertEqual((code, self.runs()[-1]), (3, 'make_files.py'))
        self.assertIn('ОШИБКА: раздатки: генератор не записал files/blanks.docx: ', out)
        self.assertEqual((self.root / 'files/blanks.docx').read_bytes(), old)
        self.assertIn('раздатки: после сборки изменился _src/kit/workbook.html', self.call('--check')[1])
        (self.root / 'skip.txt').unlink()
        self.built()
        self.says()

    def test_time_of_a_file_proves_nothing(self):
        """Часы диска стоят: у новых файлов время прежнее, а у забытого сборщиком – свежее."""
        self.built()
        self.write('clock.txt', '')
        self.write('_src/kit/workbook.html', 'новое задание\n')
        code, out = self.call()
        self.assertEqual((code, self.runs()), (0, ['make_files.py', 'build.py --draft', 'build.py']), out)
        self.assertIn('новое задание', (self.root / 'files/blanks.docx').read_text(encoding='utf-8'))
        self.write('skip.txt', 'files/blanks.docx')
        code, out = self.call('--force')
        self.assertEqual((code, self.runs()[-1]), (3, 'make_files.py'))
        self.assertIn('генератор не записал files/blanks.docx: ', out)

    def test_source_of_a_finished_step_changed(self):
        """Занятие исправили, когда слайды и презентации уже собраны, а раздатки ещё собираются."""
        self.built()
        self.write('_src/kit/workbook.html', 'новое задание\n')
        self.write('edit.txt', 'make_files.py|_src/lessons/lesson-1.json')
        code, out = self.call()
        self.assertEqual((code, self.runs()[-1]), (3, 'build.py'))
        self.assertIn('ОШИБКА: пока шла сборка, файлы изменились. Запустите python _build/make_all.py ещё раз\nслайды PDF: после сборки изменился _src/lessons/lesson-1.json\nпрезентации: ', out)
        self.built()
        self.says()

    def test_second_build_at_the_same_time(self):
        self.built()
        lock, second, real = self.root / '_build/make_all.lock', [], make_all.run
        def run(root, command):
            if not second:
                second.extend(self.call(*key) for key in ((), ('--force',), ('--zip',), ('--check',)))
            return real(root, command)
        with mock.patch.object(make_all, 'run', run):
            code, out = self.call('--force')
        self.assertEqual((code, len(self.runs())), (0, 6), out)
        self.assertEqual([c for c, _ in second], [3, 3, 3, 0])
        for _, said in second[:3]:
            self.assertEqual(said, f'ОШИБКА: другая сборка уже идёт, процесс {os.getpid()}. Дождитесь её. Если такого процесса нет, прошлую сборку оборвали: удалите _build/make_all.lock и повторите\n')
        self.assertFalse(lock.exists())
        self.write('fail.txt', 'make_media.py 1')
        self.assertEqual((self.call('--force')[0], lock.exists()), (3, False), 'после отказа сборка освобождает место')
        (self.root / 'fail.txt').unlink()
        lock.touch()
        self.assertIn('процесс неизвестен', self.call()[1])
        self.assertTrue(lock.exists(), 'чужую отметку удалили')
        lock.unlink()
        self.built()

    def test_source_changed_while_building(self):
        for who, what, step in (('make_files.py', '_src/kit/workbook.html', 'раздатки'), ('build.py --draft', '_src/lessons/lesson-2.json', 'слайды PDF'), ('build.py', '_src/pages/index.html', 'страницы')):
            with self.subTest(who):
                self.write('edit.txt', f'{who}|{what}')
                code, out = self.call('--force')
                self.assertEqual((code, self.runs()[-1]), (3, who))
                self.assertIn(f'ОШИБКА: {step}: во время сборки изменились исходники: {what}. ', out)
                self.assertIn(f'УСТАРЕЛО: {step}: ', self.call('--check')[1])
                self.built()
                self.says()

    def test_temporary_file_has_its_own_name_and_is_removed(self):
        names, replace = [], os.replace
        with mock.patch.object(make_all.os, 'replace', lambda a, b: (names.append(Path(a).name), replace(a, b))):
            make_all.save(self.root / 'a.bin', b'1')
        self.assertEqual(names, [f'a.bin.{os.getpid()}.tmp'])
        self.assertEqual((self.root / 'a.bin').read_bytes(), b'1')
        (self.root / 'busy/x').mkdir(parents=True)
        with self.assertRaises(OSError):
            make_all.save(self.root / 'busy', b'1')
        self.assertEqual(list(self.root.rglob('*.tmp')), [])

    def test_no_access_is_told_in_words(self):
        """Папка на месте файла – отказ, одинаковый на любой системе."""
        self.built()
        (self.root / 'files/teacher.zip').unlink()
        (self.root / 'files/teacher.zip/x').mkdir(parents=True)
        code, out = self.call('--zip')
        self.assertEqual(code, 3)
        self.assertRegex(out, r'ОШИБКА: .*teacher\.zip: .+\. Проверьте доступ')
        (self.root / '_build/files.json').unlink()
        (self.root / '_build/files.json').mkdir()
        for key in ((), ('--check',)):
            code, out = self.call(*key)
            self.assertEqual((code, self.runs()), (3, []))
            self.assertRegex(out, r'ОШИБКА: .*files\.json: .+\. Проверьте доступ')

    def test_source_folder_is_empty(self):
        (self.root / 'assets/fonts/a.woff2').unlink()
        code, out = self.call()
        self.assertEqual((code, self.runs()), (3, []))
        self.assertIn('ОШИБКА: слайды PDF: нет исходников: assets/fonts/*', out)

    def test_source_of_a_late_step_is_missed_before_the_first_write(self):
        """Пропал исходник последнего шага: отказ приходит до первого, готовые файлы прежние."""
        self.built()
        lost = next(p for p in reversed(make_all.STEPS['презентации'][2]) if p.endswith('.py'))
        (self.root / lost).unlink()
        ready = {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        for key in ((), ('--force',)):
            with self.subTest(key):
                code, out = self.call(*key)
                self.assertEqual((code, self.runs()), (3, []))
                self.assertIn(f'ОШИБКА: презентации: нет исходников: {lost}. Готовые файлы не тронуты', out)
                self.assertEqual({p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}, ready)

    def test_broken_record_is_not_an_empty_one(self):
        self.built()
        one = '"архивы": {"из": {}, "файлы": {}}'
        for text in (f'{{{one}, {one}}}', '{"архивы": {"из": {"a": NaN}, "файлы": {}}}', '{', '[]', '{"архивы": 5}', '{"архивы": {"из": {}}}'):
            with self.subTest(text):
                self.write('_build/files.json', text)
                for key in ((), ('--check',)):
                    code, out = self.call(*key)
                    self.assertEqual((code, self.runs()), (3, []))
                    self.assertIn('ОШИБКА: _build/files.json повреждён', out)
                    self.assertIn('make_all.py --force', out)

    def test_wrong_call(self):
        for argv in (['--chek'], ['--check', '--force'], ['x']):
            with self.subTest(argv):
                self.assertEqual(self.call(*argv)[0], 2)
        self.assertEqual(self.runs(), [])


def closure(names):
    """Местные модули, которые тянут за собой программы names, и файлы данных, названные в их коде."""
    local, seen, queue, data = {p.stem for p in (REAL / '_build').glob('*.py')}, set(), list(names), set()
    while queue:
        name = queue.pop()
        if name in seen:
            continue
        seen.add(name)
        for node in ast.walk(ast.parse((REAL / f'_build/{name}.py').read_text(encoding='utf-8'))):
            if isinstance(node, ast.Import):
                queue += [a.name for a in node.names if a.name in local]
            elif isinstance(node, ast.ImportFrom) and node.module in local:
                queue.append(node.module)
            elif isinstance(node, ast.Constant) and isinstance(node.value, str) and (REAL / '_src/data' / node.value.split('/')[-1]).is_file():
                data.add(node.value.split('/')[-1])
    return {f'_build/{n}.py' for n in seen} | {f'_src/data/{n}' for n in data}


class RealSite(unittest.TestCase):
    def test_every_step_names_all_it_is_made_of(self):
        needs = {}
        for step, (before, action, patterns, _) in make_all.STEPS.items():
            needs[step] = closure([*([before[0][:-3]] if before else []), 'make_all' if callable(action) else action[0][:-3]])
            named = {f.relative_to(REAL).as_posix() for p in patterns for f in REAL.glob(p)}
            with self.subTest(step):
                self.assertEqual(needs[step] - named, set())
        # сам разбор видит и цепочку импортов, и данные
        self.assertLessEqual({'_build/tables.py', '_build/core.py', '_build/office.py', '_src/data/matrix.json'}, needs['раздатки'])
        self.assertEqual(needs['презентации'], {'_build/make_pptx.py', '_build/core.py', '_build/schemes.py', '_src/data/sources.json', '_src/data/route.json'})
        self.assertLessEqual({'_build/build.py', '_build/route_svg.py', '_src/data/processes.json'}, needs['слайды PDF'])

    def test_real_archives(self):
        """Архивы из настоящих файлов сайта: общий суфлёр – это все 148 слайдов, отдельный – только своё занятие."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ['_build/core.py', *[f'files/{f}' for f in {f for x in INSIDE.values() for f in x.values()}]]:
                (root / name).parent.mkdir(exist_ok=True)
                shutil.copyfile(REAL / name, root / name)
            make_all.make_zips(root)
            same_inside(self, root)
            with zipfile.ZipFile(root / 'files/teacher.zip') as z:
                count = lambda name: len(re.findall('<article class="slide ', z.read(f'Суфлёр/{name}.html').decode('utf-8')))
                each = [len(json.loads((REAL / f'_src/lessons/lesson-{n}.json').read_text(encoding='utf-8'))['slides']) for n in (1, 2, 3, 4)]
                self.assertEqual((count('Все занятия'), [count(f'Занятие {n}') for n in (1, 2, 3, 4)]), (148, each))

    def test_from_nothing_with_the_real_pages(self):
        """Сборка с нуля настоящим build.py: ни записи, ни готовых файлов. Word, PowerPoint и браузер заменены готовыми файлами сайта."""
        with tempfile.TemporaryDirectory(prefix='make-all-') as tmp:
            root, shared = Path(tmp) / 'fstec-sdlc', Path(tmp) / '_PROJECT'
            shutil.copytree(REAL, root, ignore=lambda folder, names: [n for n in names if n in ('__pycache__', 'files', 'files.json', 'og.png', 'make_all.lock') or n.endswith('.tmp') or (Path(folder) == REAL and n.endswith('.html'))])
            shared.mkdir()
            for name in ('related_materials.py', 'related-materials.json'):
                shutil.copy(REAL.parent / '_PROJECT' / name, shared / name)
            for name, files in {'make_media.py': SLIDES, 'make_pptx.py': DECKS, 'make_files.py': KIT}.items():
                (root / '_build' / name).write_text(f'import os, pathlib, shutil\nroot = pathlib.Path(__file__).resolve().parents[1]\n(root / "files").mkdir(exist_ok=True)\nfor n in {files!r}:\n    shutil.copy({str(REAL)!r} + "/" + n, root / (n + ".tmp"))\n    os.replace(root / (n + ".tmp"), root / n)\n', encoding='utf-8')

            def call(name, *keys):
                p = subprocess.run([sys.executable, '-X', 'utf8', str(root / '_build' / name), *keys], capture_output=True, text=True, encoding='utf-8')
                self.assertNotIn('Traceback', p.stdout + p.stderr)
                return p.returncode, p.stdout + p.stderr

            def ready():
                return {p.relative_to(root).as_posix(): (p.read_bytes(), p.stat().st_ino) for p in root.rglob('*') if p.is_file() and (p.parent in (root, root / 'files') or p.name in ('og.png', 'files.json'))}

            made = {*SLIDES, *DECKS, *KIT, *PROMPTER, *PAGES, 'files/student.zip', 'files/teacher.zip', '_build/files.json'}
            self.assertEqual(set(ready()) & made, set(), 'проба начинается с пустого места')
            lesson, qa = root / '_src/lessons/lesson-1.json', root / '_src/data/qa.json'
            good = lesson.read_bytes()
            lesson.write_bytes(good.replace(b'"files/workbook.docx"', b'"files/workbok.docx"', 1))
            self.assertNotEqual(lesson.read_bytes(), good)
            code, out = call('make_all.py')
            self.assertEqual((code, set(ready()) & made), (3, set()), out)
            self.assertIn("файла 'files/workbok.docx' нет в перечне", out)
            lesson.write_bytes(good)

            code, out = call('make_all.py')
            self.assertEqual(code, 0, out)
            self.assertLessEqual(made, set(ready()))
            self.assertEqual(call('build.py', '--check')[0], 0)
            code, out = call('make_all.py', '--check')
            self.assertEqual((code, 'файлов 46, замечаний 0' in out), (0, True), out)
            (root / '_build/files.json').write_text('{', encoding='utf-8')       # повреждённую запись удаляют по подсказке сборщика
            self.assertIn('Удалите его и запустите python _build/make_all.py --force', call('make_all.py')[1])
            (root / '_build/files.json').unlink()
            code, out = call('make_all.py', '--force')
            self.assertEqual(code, 0, out)

            good, before = qa.read_bytes(), ready()
            rows = json.loads(good)
            rows[0].update(id='proba-1', q='Пробный вопрос?')
            qa.write_text(json.dumps(rows, ensure_ascii=False), encoding='utf-8')
            for keys in ((), ('--force',), ('--zip',)):
                with self.subTest('пробная строка', keys=keys):
                    code, out = call('make_all.py', *keys)
                    self.assertEqual(code, 3, out)
                    self.assertIn('_src/data/qa.json' if keys == ('--zip',) else 'пробных строк 1: proba-1', out)
                    self.assertTrue(ready() == before, 'готовые файлы изменились')
            self.assertEqual(call('build.py', '--draft')[0], 0)
            qa.write_bytes(good)                                                 # данные вернули, а страницы на диске от черновика
            pages = ready()
            self.assertIn('Пробный вопрос?', pages['files/prompter-all.html'][0].decode('utf-8'))
            code, out = call('make_all.py', '--zip')
            self.assertEqual((code, ready() == pages), (3, True), out)
            self.assertIn('files/prompter-all.html не тот, что собрали', out)

    def test_lists_name_every_page(self):
        self.assertEqual({p.name for p in REAL.glob('*.html')}, {*PAGES})

    def test_files_folder_has_nothing_extra(self):
        allowed = {f.split('/')[1] for f in (*SLIDES[:4], *DECKS, *KIT, *PROMPTER)} | {'student.zip', 'teacher.zip'}
        self.assertEqual({p.name for p in (REAL / 'files').iterdir()} - allowed, set())


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    unittest.main()
