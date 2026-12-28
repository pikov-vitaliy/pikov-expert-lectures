"""Проверки сборщика занятия на копии сайта с пробным занятием из fixture: каждая лазейка закрыта отказом с понятным текстом.

    python -X utf8 test_lesson.py [Lesson.test_words …] [папка образца fstec-sdlc]

Содержание настоящих занятий сверяют build-lesson.py --check и _PROJECT/test-kapo-lesson.mjs. Здесь на настоящих данных проверяется полнота общего суфлёра (класс Real): всё, что есть в исходниках, дошло до обеих копий.
"""
import functools
import importlib.util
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

HERE = Path(__file__).resolve().parent
SITE = HERE.parents[1]
ENGINE = next((Path(a) for a in sys.argv[1:] if Path(a).is_dir()), SITE.parent / 'fstec-sdlc')
USED = ('П01', 'П02', 'Лаборатория проверки состава', 'ГОСТ Р 56939-2024', 'Методика ФСТЭК России 2026', 'М01 ', 'М05 ')      # заметки, на которые ссылаются пробное занятие и тесты
PRACTICE = ('calc/calc.py gate/bom.json gate/check.py gate/gate.sh gate/licenses.py gate/pravka-license.json gate/pravka-purl.json lab/bom.json lab/check.py lab/pravka-1.json lab/pravka-2.json '
            'lab/pravka-3.json lab/pravka-4.json lab/schema_check.py p23/run.sh p23/run2.sh p30/expiry.py p35/openvex.json p41/catalog-a.json p41/catalog-b.json syft/demo/node_modules/semver/package.json syft/package-lock.json').split()


def read(path):
    return path.read_text(encoding='utf-8')


@functools.cache                                                          # сборщик подменяет классы движка, второй раз поверх себя его загружать нельзя
def builder(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), HERE / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def crlf(data):
    """Файл с переводами строк Windows. Рабочая копия уже могла прийти с CRLF, второй CR был бы порчей."""
    return data.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')


def tool(path, *keys, cwd=None):
    r = subprocess.run([sys.executable, '-X', 'utf8', '-B', str(path), *keys], capture_output=True, encoding='utf-8', cwd=cwd)
    return r.returncode, r.stdout + r.stderr


def sample(root):
    """Копия сайта без лишних страниц справочника, занятие – пробное."""
    skip = shutil.ignore_patterns('__pycache__', 'files', 'library', 'downloads', 'release', 'search-index.json', 'og.png', 'obsidian', 'course-source', 'course-diagrams', 'test_*.py')
    shutil.copytree(SITE, root, ignore=skip)
    (root / 'library').mkdir()
    index = [x for x in json.loads(read(SITE / '_build/library-index.json')) if any(u in x['path'] for u in USED)]
    for x in index:
        shutil.copy(SITE / 'library' / x['href'], root / 'library')
    notes = {x['path'] for x in index} | {x['note'] for x in json.loads(read(SITE / '_build/lab-files.json'))} | {'00 Карты/Файлы практикума.md'}
    for name in (x for x in notes if (SITE / '_build/course-source' / x).is_file()):                    # остальные заметки пробному занятию не нужны, а копия на каждый тест
        (root / '_build/course-source' / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(SITE / '_build/course-source' / name, root / '_build/course-source' / name)
    src, own = root / 'lesson/_src', root / 'lesson/_build/fixture'
    for name in ('lessons', 'kit'):
        shutil.rmtree(src / name)
        shutil.copytree(own / name, src / name)
    for name in ('day.json', 'qa.json', 'norms.json', 'norm-texts.json'):
        shutil.copy(own / name, src / name)
    for file in (own / 'schemes').iterdir():
        shutil.copy(file, src / 'schemes')
    (root / 'lesson/_build/files.json').unlink(missing_ok=True)
    build = root / 'lesson/_build/build-lesson.py'
    text = read(build)
    if "1: ('09:30', '11:00')" not in text:
        raise AssertionError('в build-lesson.py нет времени занятия 1: поправьте пробное расписание')
    build.write_text(text.replace("1: ('09:30', '11:00')", "1: ('09:30', '09:40')"), encoding='utf-8', newline='\n')      # пробное занятие длится 10 минут, общий суфлёр сверяет слайды с расписанием
    code, said = tool(build, '--accept')
    if code:
        raise AssertionError(said)


# Что открывают и раздают на слайде: занятие, слайд, папка «Практики», файлы, лист тетради, слайд варианта на 45 минут. Выписано вручную по слайдам и заданиям тетради, а не из day.json.
HANDED = (
    ('1', 's14', 'lab', ('bom.json',), '', ''),
    ('1', 's19', 'lab', ('bom.json', 'check.py', 'pravka-1.json', 'pravka-2.json', 'pravka-3.json', 'pravka-4.json'), '', ''),
    ('2', 's08', 'syft', ('demo/node_modules/semver/package.json',), 'Шаг 1', 's07'),
    ('2', 's10', 'syft', ('package-lock.json',), 'Шаг 2', 's09'),
    ('2', 's16', 'calc', ('calc.py',), '', ''),
    ('2', 's24', 'p23', ('run.sh',), '', ''),
    ('2', 's25', 'p23', ('run.sh', 'run2.sh'), 'Задание 4', ''),
    ('3', 's11', 'p35', ('openvex.json',), '', ''),
    ('3', 's25', 'gate', ('gate.sh',), '', ''),
    ('3', 's26', 'gate', ('bom.json', 'check.py', 'licenses.py', 'pravka-purl.json', 'pravka-license.json'), '', ''),
    ('3', 's29', 'p30', ('expiry.py',), '', ''),
    ('4', 's33', 'p41', ('catalog-a.json', 'catalog-b.json'), '', ''))
# Слайды варианта на 45 минут, где полная речь просит то, чего в нём нет, и слова, по которым это видно. Выписано при чтении речи всех слайдов варианта.
ONLY_IN_FULL = {
    ('1', 's01'): ('За полтора часа', 'Компьютер понадобится один раз'), ('1', 's07'): ('который был на схеме',), ('1', 's18'): ('Компьютеры пока не трогаем',), ('1', 's20'): ('вы увидели Traceback',),
    ('1', 's32'): ('Суммы архивов разные', 'Считаем долю записей', 'в другом GHSA'),
    ('2', 's01'): ('сами построим', 'Syft нужен один на двоих'), ('2', 's06'): ('у каждой пары открыта папка syft', 'к концу пары вы увидите'), ('2', 's07'): ('убедитесь, что вы стоите', 'Есть вопросы по команде'),
    ('2', 's09'): ('Если у вас semver', 'с соседом версию Syft'), ('2', 's11'): ('Если у соседа строк больше', 'ваша фраза'), ('2', 's15'): ('На этом шаге', 'программа понадобится позже'),
    ('2', 's17'): ('Кто предположил',), ('2', 's33'): ('Первый, про два отчёта',),
    ('3', 's01'): ('За полтора часа', 'остановим учебный выпуск', 'нужен Python'), ('3', 's15'): ('сегодня он нам ещё встретится',), ('3', 's20'): ('дорисуете сами',), ('3', 's33'): ('незаметно не пройти', 'gate.sh', 'На варианте в 45 минут правки для CI не спрашивать'),
    ('4', 's01'): ('За полтора часа',)}


def misplaced(day):
    """Чем записи day.json отличаются от выписанных вручную: чужой файл, чужой лист, другой слайд короткого варианта."""
    got = {(n, f['slide'], f['folder'], tuple(sorted(f['names'])), f['sheet'], f.get('short', {}).get('slide', '')) for n, x in day.items() for f in x['files']}
    return sorted(got ^ {(*x[:3], tuple(sorted(x[3])), *x[4:]) for x in HANDED})


class Real(unittest.TestCase):
    """Настоящий общий суфлёр против настоящих исходников. Функции сборщика не вызываются: потерянное при сборке здесь и видно."""

    @staticmethod
    def flat(t):
        return re.sub(r'[\s`]', '', t.replace('\u2011', '-'))

    def test_nothing_is_lost(self):
        from bs4 import BeautifulSoup
        flat, load = self.flat, lambda name: json.loads(read(SITE / 'lesson/_src' / name))
        lessons, qa, norms, day = [load(f'lessons/lesson-{n}.json') for n in range(1, 5)], load('qa.json'), load('norms.json'), load('day.json')['lessons']
        slides = [(x['n'], i, s) for x in lessons for i, s in enumerate(x['slides'], 1)]
        place = {(n, s['id']): k for k, (n, _, s) in enumerate(slides)}
        self.assertGreater(len(slides), 130)
        self.assertEqual({f['folder'] for x in day.values() for f in x['files']}, {x.split('/')[0] for x in PRACTICE}, 'папка «Практики» не названа ни у одного слайда')
        for name in ('prompter-all.html', 'files/prompter-all.html'):
            with self.subTest(name):
                doc = BeautifulSoup(read(SITE / 'lesson' / name), 'html.parser')
                self.assertEqual([x['data-id'] for x in doc.select('.thumb .slide')], [s['id'] for _, _, s in slides])
                talk = json.loads(doc.find(id='talk').string)['slides']
                for x, (n, i, s) in zip(talk, slides, strict=True):
                    said = [flat(t) for t in x['say']]
                    self.assertEqual((x['n'], x['i'], flat(x['title']), x['min'], flat(x['warn'])), (n, i, flat(s['title']), s['min'], flat(s.get('warn') or '')))
                    self.assertEqual(said[:len(s['say'])], [flat(t) for t in s['say']])

                heard = lambda t: flat(re.sub(r'\[([^\[\]]+)\]', r'\1', t))
                cards = [(flat(d.summary.span.get_text()), d) for d in doc.select('#v-questions .x-q')]
                asked = dict(cards)
                want = [(q['q'], q['a'], [], str(place[n, s['id']])) for n, _, s in slides for q in s.get('qa', [])] + [(q['q'], q['a'], [], '') for x in lessons for q in x['questions']] + [(q['q'], q['short'], q['more'], str(place[q['lesson'], q['slide']])) for q in qa]
                self.assertEqual(sorted(k for k, _ in cards), sorted(flat(x[0]) for x in want))
                for title, short, more, at in want:
                    d = asked[flat(title)]
                    self.assertEqual((''.join(flat(p.get_text()) for p in d.select('.x-ans > p:not(.basis)')), d.get('data-s', '')), (heard(short + ''.join(more)), at))
                    self.assertTrue(d.select('.basis a') or re.search(r'пп?\. \d|приложени', d.select_one('.basis').get_text().replace('\u00a0', ' ')), f'у ответа нет источника: {title}')
                for q in qa:
                    line = asked[flat(q['q'])].select_one('.basis')
                    basis = flat(line.get_text())
                    self.assertEqual((basis.startswith('Основание:'), 'советавтора' in basis, len(line.select('a'))), (True, {'advice': True} in q['basis'], sum(isinstance(b, str) for b in q['basis'])), q['id'])
                    for b in q['basis']:
                        if isinstance(b, dict) and 'norm' in b:
                            self.assertIn(flat(f'{b["norm"]}, {b["p"]}'), basis, q['id'])
                order = [int(d['data-s']) for _, d in cards if d.get('data-s')]
                self.assertEqual(order, sorted(order), 'вопросы стоят не в порядке слайдов')

                groups = dict.fromkeys(flat(x['group']) for x in norms)
                got = [(flat(x.h4.get_text()), flat(x.blockquote.get_text()), ''.join(flat(p.get_text()) for p in x.find_all('p', recursive=False)), [int(b['data-go']) for b in x.select('.x-go')]) for x in doc.select('#v-norms .x-norm')]
                self.assertEqual(got, [(flat(f'{x["doc"]}, {x["p"]}'), flat(x['quote']), flat(x['note']), [place[y['lesson'], y['slide']] for y in x['slides']]) for g in groups for x in norms if flat(x['group']) == g])

                rows = [(int(r['data-go']), flat(r.span.find(string=True)), bool(r.select('.x-late')), 'нетввариантена45минут' in flat(r.span.get_text())) for r in doc.select('#v-plan .row')]
                self.assertEqual(rows, [(k, flat(s['title']), i in day[str(n)]['late']['slides'], i not in day[str(n)]['short']['slides']) for k, (n, i, s) in enumerate(slides)])
                self.assertEqual([flat(p.get_text(' ')) for p in doc.select('.pause')], [flat(t) for t in ('11:00–11:10 Перерыв, 10 минут сейчас', '12:40–13:30 Обед, 50 минут сейчас', '15:00–15:10 Перерыв, 10 минут сейчас')])

                text, checked, own = flat(doc.find(id='v-materials').get_text()), 0, 0
                for kit in ('teacher-plan', 'workbook', 'blanks'):
                    skip = False
                    for x in BeautifulSoup(read(SITE / f'lesson/_src/kit/{kit}.html'), 'html.parser').select('section :is(h2, h3, h4, p, li, td, th)'):
                        if x.name in ('h2', 'h3', 'h4'):                                   # единственное исключение: раздел «Если времени мало» суфлёр собирает из day.json, кнопками к слайдам
                            skip = kit == 'teacher-plan' and x.get_text().startswith('Если времени мало')
                            own += skip
                        if skip or x.name == 'h2' or x.find(['p', 'li', 'td', 'pre']):
                            continue
                        for ref in x.select('ref'):
                            ref.replace_with('\x00')                                       # на месте отметки стоят ссылки на справочник
                        for part in filter(None, map(flat, x.get_text().split('\x00'))):
                            self.assertIn(part, text, f'{kit}.html')
                            checked += 1
                self.assertGreater(checked, 400)
                self.assertEqual(own, 4)
                for x in day.values():
                    for t in (x['short']['t'], *(f['t'] for f in x['files']), *(f['short']['t'] for f in x['files'] if 'short' in f)):
                        self.assertIn(flat(t), text)
                brief = {(str(x['n']), slides[k][2]['id']): x['brief'] for k, x in enumerate(talk) if 'brief' in x}
                extra = {(str(x['n']), slides[k][2]['id']): x['say'][len(slides[k][2]['say']):] for k, x in enumerate(talk)}      # описание схемы, которое сборщик дописывает к любой речи
                self.assertEqual({k: [flat(t) for t in v] for k, v in brief.items()}, {(n, s): [flat(t) for t in v + extra[n, s]] for n, x in day.items() for s, v in x['short'].get('say', {}).items()})

    def test_files_and_sheets_are_where_they_are_used(self):
        """Файлы, листы и слайды сверяются со списком, который выписан отдельно, и в day.json, и на готовой странице; обмен файлами и лист после разбора список замечает."""
        from bs4 import BeautifulSoup
        load = lambda: json.loads(read(SITE / 'lesson/_src/day.json'))['lessons']
        self.assertEqual(misplaced(load()), [])
        find = lambda day, slide: next(f for f in day['2']['files'] if f['slide'] == slide)
        day = load()
        a, b = find(day, 's08'), find(day, 's10')
        a['names'], b['names'] = b['names'], a['names']
        self.assertEqual({x[1] for x in misplaced(day)}, {'s08', 's10'}, 'обмен файлами s08 и s10 не замечен')
        day = load()
        find(day, 's10')['short']['slide'] = 's11'
        self.assertEqual([x[5] for x in misplaced(day)], ['s09', 's11'], 'лист «Шаг 2» после разбора не замечен')

        place = {(str(n), s['id']): k for k, (n, s) in enumerate((n, s) for n in range(1, 5) for s in json.loads(read(SITE / f'lesson/_src/lessons/lesson-{n}.json'))['slides'])}
        for name in ('prompter-all.html', 'files/prompter-all.html'):
            with self.subTest(name):
                doc = BeautifulSoup(read(SITE / 'lesson' / name), 'html.parser')
                cards = {(int(x['data-s']), x.has_attr('data-brief'), *(c.get_text() for c in x.p.select('code')), *re.findall('лист «(.+?)»', ''.join(y.get_text() for y in x.select('.x-sheet')).replace('\u00a0', ' '))) for x in doc.select('#v-materials .x-take') if x.p.select('code')}
                self.assertEqual(cards, {(place[n, at], brief, f'Практика/{folder}', *names, *filter(None, [sheet])) for n, slide, folder, names, sheet, short in HANDED for at, brief in ((slide, False), (short, True)) if at})

    def test_short_speech_fits_the_short_variant(self):
        """Речь каждого слайда варианта на 45 минут: своя ровно там, где полная зовёт к пропущенному; ни одна такая просьба в варианте не звучит."""
        load = lambda name: json.loads(read(SITE / 'lesson/_src' / name))
        day, heard = load('day.json')['lessons'], 0
        self.assertEqual({(n, k) for n, x in day.items() for k in x['short'].get('say', {})}, set(ONLY_IN_FULL))
        for n, x in day.items():
            slides, short = load(f'lessons/lesson-{n}.json')['slides'], x['short']
            for s in (slides[i - 1] for i in short['slides']):
                full, own, gone = ' '.join(s['say']), short['say'].get(s['id']), ONLY_IN_FULL.get((n, s['id']), ())
                self.assertEqual([w for w in gone if w not in full], [], f'занятие {n}, {s["id"]}: слов уже нет и в полной речи, проверять нечего')
                said = ' '.join(own or s['say'])
                self.assertNotEqual(own, s['say'], (n, s['id']))
                self.assertEqual([w for w in {w for k in ONLY_IN_FULL.values() for w in k} if w in said], [], f'занятие {n}, {s["id"]}: просят то, чего в варианте нет')
                heard += 1
        self.assertEqual(heard, 70)
        said = ' '.join(t for k in ('s07', 's09') for t in day['2']['short']['say'][k])       # прогноз и раздача листа заданий 1.1 и 1.2, которые в варианте пропущены
        for t in ('Сколько компонентов найдёт Syft?', 'раздать лист «Шаг 1» каждому', 'Сколько компонентов будет на этот раз?', 'раздать лист «Шаг 2» каждому'):
            self.assertIn(t, said)

    def test_short_speech_asks_only_what_is_left(self):
        """Где в варианте на 45 минут задают не все вопросы, речь называет их номера и ответы повторяет дословно; ответов на остальные в ней нет."""
        load = lambda name: json.loads(read(SITE / 'lesson/_src' / name))
        day, seen = load('day.json')['lessons'], 0
        for n, x in day.items():
            m = re.search(r'На слайде (\d+) задают вопросы (\d)(–| и )(\d)', x['short']['t'])
            if not m:
                self.assertNotIn('задают вопрос', x['short']['t'])
                continue
            slide = load(f'lessons/lesson-{n}.json')['slides'][int(m[1]) - 1]
            left = {*range(int(m[2]), int(m[4]) + 1)}
            self.assertTrue(m[3] == '–' or len(left) == 2)
            asked = [t for t in slide['say'] if not t.startswith('[')][1:6]               # после вступления – пять ответов по порядку
            self.assertEqual(len(slide['items']), len(asked))
            said = x['short']['say'][slide['id']]
            self.assertIn(f'[Задать вопросы {m[2]}{m[3]}{m[4]}', ' '.join(said))
            self.assertEqual([i for i, t in enumerate(asked, 1) if t in said], sorted(left))
            seen += 1
        self.assertEqual(seen, 2)


class Lesson(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        box = tempfile.TemporaryDirectory(prefix='kapo-lesson-', ignore_cleanup_errors=True)
        cls.addClassCleanup(box.cleanup)
        cls.model = Path(box.name) / 'model'
        sample(cls.model)

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='kapo-lesson-', ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / 'kapo'
        shutil.copytree(self.model, self.root)
        self.src = self.root / 'lesson/_src'
        self.file = self.src / 'lessons/lesson-1.json'

    def run_it(self, *keys):
        return tool(self.root / 'lesson/_build/build-lesson.py', *keys)

    def edit(self, path, a, b):
        text = read(path)
        self.assertIn(a, text)
        path.write_text(text.replace(a, b, 1), encoding='utf-8', newline='\n')

    def change(self, make):
        data = json.loads(self.file.read_text(encoding='utf-8'))
        make(data)
        self.file.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')

    def refuse(self, make, code, text):
        self.change(make)
        self.stop(code, text)

    def stop(self, code, text):
        before = (self.root / 'lesson/slides-1.html').read_bytes()
        got, said = self.run_it()
        self.assertEqual(got, code, said)
        self.assertIn(text, said)
        self.assertNotIn('Traceback', said)                                   # Python после исключения тоже выходит с кодом 1
        self.assertEqual((self.root / 'lesson/slides-1.html').read_bytes(), before, 'при отказе готовая страница не меняется')

    def test_good(self):
        code, said = self.run_it('--check')
        self.assertEqual(code, 0, said)
        self.assertIn('слайдов 3, страниц 8, раздаток 3, заметок справочника 4; нарушений 0', said)

    def test_five_minutes(self):
        def longer(d):
            d['slides'][0]['min'], d['slides'][1]['min'] = 5, 1                  # ровно пять минут – можно
            self.day(lambda day: (day['lessons']['1']['late'].update(min=1), day['lessons']['1']['short'].update(min=5)))
        self.change(longer)
        self.assertEqual(self.run_it()[0], 0)

        def too_long(d):
            d['slides'][0]['min'], d['slides'][1]['min'] = 5.5, .5
        self.refuse(too_long, 1, 'слайд put: 5.5 мин на экране, а нужно не больше 5')

    def test_plan_sum(self):
        self.refuse(lambda d: d['slides'][2].update(min=3, time=3), 1, 'часть b: слайды занимают 3 мин, а по плану 4')

    def test_lesson_length(self):
        self.refuse(lambda d: d.update(min=90), 1, 'в плане 10 мин, а длится оно 90')

    def test_every_slide_is_told(self):
        """Рассказ есть у каждого слайда: пустой список, пустые строки и одни ремарки слушателю ничего не дают."""
        good = json.loads(read(self.file))['slides'][1]['say']
        for say in ([], [''], ['  ', '[Показать схему.]'], ['[Показать\nсхему.] ']):
            with self.subTest(say):
                self.refuse(lambda d: d['slides'][1].update(say=say), 1, 'занятие 1, слайд kod: нет рассказа для слушателя')
        self.change(lambda d: d['slides'][1].update(say=['[Показать схему.]', good[0]]))
        self.assertEqual(self.run_it()[0], 0)

    def test_blocks_go_in_a_row(self):
        """Слайд другой части посреди своей сдвинул бы номера слайдов в плане преподавателя, хотя минуты и число слайдов сходятся."""
        good = json.loads(read(self.file))
        self.refuse(lambda d: d['slides'].insert(0, d['slides'].pop()), 1, 'занятие 1: части слайдов идут в порядке b, a, а по плану a, b')
        self.change(lambda d: d.update(good))
        self.refuse(lambda d: d['slides'].insert(1, d['slides'].pop()), 1, 'части слайдов идут в порядке a, b, a, а по плану a, b')
        self.change(lambda d: d.update(good))
        self.change(lambda d: d['slides'].insert(0, d['slides'].pop(1)))          # внутри части переставлять можно
        self.assertNotIn('части слайдов', self.run_it()[1])

    def test_part_code_is_text(self):
        """Код части числом, списком или без кавычек – отказ с названным местом, а не трассировка."""
        good = json.loads(read(self.file))
        for make, why in ((lambda d: d['slides'][1].update(b=1), 'занятие 1, слайд kod, поле b: нужен код части строкой, а записано 1'), (lambda d: d['slides'][1].update(b=None), 'слайд kod, поле b: нужен код части строкой, а записано null'),
                          (lambda d: d['slides'][1].update(b=['a']), 'слайд kod, поле b: нужен код части строкой, а записано ["a"]'), (lambda d: d['slides'][1].update(b=''), 'слайд kod, поле b: нужен код части строкой, а записано ""'),
                          (lambda d: d['plan'][1].update(id=2), 'занятие 1, часть 2 плана, поле id: нужен код части строкой, а записано 2'), (lambda d: d['plan'][0].pop('id'), 'часть 1 плана, поле id: нужен код части строкой, а записано null')):
            with self.subTest(why):
                self.refuse(make, 1, why)
                self.change(lambda d: (d.clear(), d.update(good)))
        self.change(lambda d: [x.update({k: '1'}) for k, group in (('id', d['plan']), ('b', d['slides'])) for x in group if x[k] == 'a'])      # цифра строкой – верный код
        self.assertEqual(self.run_it()[0], 0)

    def test_words(self):
        for text, why in (('Состав — это', 'длинное тире'), ('пакет → сборка', 'стрелка'), ('приказ ФСТЭК № 240', '«ФСТЭК» без «России»'), ('Как в прошлой части', 'отсылка к другой паре'),
                          ('На следующем занятии разберём', 'отсылка к другой паре'), ('После обеда разберём', 'отсылка к другой паре'), ('Откройте C:\\\\work', 'путь к файлу'), ('файл /home/ivan/bom.json', 'путь к файлу'), ('Проверил Codex', 'след подготовки')):
            with self.subTest(why):
                self.refuse(lambda d: d['slides'][0]['say'].__setitem__(0, text), 1, why)

    def test_source_is_named(self):
        self.refuse(lambda d: d['slides'][0].pop('src'), 1, 'слайд put: не назван источник')

    def test_page_and_heading(self):
        self.refuse(lambda d: d['slides'][2].update(src=['П99']), 3, 'страницы «П99» нет в справочнике')
        self.refuse(lambda d: d['slides'][2].update(src=['П02:Нет такого']), 3, 'нет раздела «Нет такого»')

    def test_code_is_verbatim(self):
        self.refuse(lambda d: d['slides'][1].update(code=d['slides'][1]['code'].replace('"dep-b"', '"dep-c"')), 3, 'этого фрагмента нет в заметке')

    def test_note_changed(self):
        path = self.root / '_build/course-sources.json'
        data = json.loads(path.read_text(encoding='utf-8'))
        next(x for x in data if x['path'].startswith('03 Практикум/П02.'))['sha256'] = '0' * 64
        path.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
        code, said = self.run_it()
        self.assertEqual(code, 1)
        self.assertIn('заметка справочника изменилась – перечитать: занятие 1, вопрос 2, занятие 1, слайд kod, занятие 1, слайд rabota, раздатка teacher-plan.html, раздатка workbook.html', said)
        self.assertEqual(self.run_it('--accept')[0], 0)
        self.assertEqual(self.run_it('--check')[0], 0)

    def test_disk(self):
        page = self.root / 'lesson/index.html'
        page.write_text(page.read_text(encoding='utf-8').replace('Расписание', 'расписание', 1), encoding='utf-8')
        code, said = self.run_it('--check')
        self.assertEqual(code, 1)
        self.assertIn('lesson/index.html: расходится со сборкой', said)

    def test_scheme_label(self):
        path = self.root / 'lesson/_src/schemes/decision.json'
        path.write_text(path.read_text(encoding='utf-8').replace('"cols": 2, "row": 1', '"cols": 3, "row": 1'), encoding='utf-8')
        code, said = self.run_it()
        self.assertEqual(code, 3)
        self.assertIn('подпись «Учесть» шире просвета', said)

    def test_drawn_by_hand(self):
        def drawn(d):
            d['slides'][0]['scheme'] = 'accuracy'
        self.change(drawn)
        self.assertEqual(self.run_it()[0], 0)
        self.assertIn('C: пропущен', (self.root / 'lesson/slides-1.html').read_text(encoding='utf-8'))
        path = self.root / 'lesson/_src/schemes/accuracy.svg'
        good = path.read_text(encoding='utf-8')
        for bad, why in ((good.replace('class="c-cloud"', 'fill="#f00"'), 'чужие стили'), (good.replace('1152 360', '1152 449'), 'высотой не больше 448'), (good.replace('<g><circle', '<g class="node"><circle', 1), 'в группе node с надписью «Эталон')):
            path.write_text(bad, encoding='utf-8', newline='\n')
            code, said = self.run_it()
            self.assertEqual(code, 3, said)
            self.assertIn(why, said)

    def test_names_from_plan(self):
        def named(d):
            d['slides'][2].update(src=['М01 конспект', 'Методика', 'ГОСТ 56939', 'Главная', 'Схема приёмки'])
        self.change(named)
        self.assertEqual(self.run_it('--accept')[0], 0)
        page = (self.root / 'lesson/lesson-1.html').read_text(encoding='utf-8')
        self.assertIn('href="../index.html"', page)
        self.assertIn('href="../diagrams/supply-acceptance.html"', page)
        path = self.root / '_build/home-data.json'
        path.write_text(path.read_text(encoding='utf-8') + ' ', encoding='utf-8')
        code, said = self.run_it()
        self.assertEqual(code, 1, said)
        self.assertIn('home-data.json: заметка справочника изменилась', said)

    def test_outside_has_no_heading(self):
        self.refuse(lambda d: d['slides'][2].update(src=['Главная:Раздел']), 3, 'у «Главная» разделов нет')

    def test_words_in_drawing(self):
        def drawn(d):
            d['slides'][0]['scheme'] = 'accuracy'
        self.change(drawn)
        path = self.root / 'lesson/_src/schemes/accuracy.svg'
        good = path.read_text(encoding='utf-8')
        for word, why in (('ФСТЭК', '«ФСТЭК» без «России»'), ('C — нет', 'длинное тире')):
            path.write_text(good.replace('C: пропущен', word), encoding='utf-8', newline='\n')
            code, said = self.run_it()
            self.assertEqual(code, 3, said)
            self.assertIn(why, said)

    def test_parts_table(self):
        def parts(d):
            d['slides'][0]['scheme'] = 'g1-parts'
        self.change(parts)
        self.assertEqual(self.run_it()[0], 0)
        page = (self.root / 'lesson/slides-1.html').read_text(encoding='utf-8')
        for count in ('2 из 10', '4 из 10', '8 из 10'):
            self.assertIn(count, page)
        self.assertEqual(page.count('1 из 10'), 2)
        self.assertEqual(page.count('r="13"'), 16)                       # 2 + 4 + 8 + 1 + 1 увиденных частей

    def day(self, make):
        path = self.src / 'day.json'
        data = json.loads(read(path))
        make(data)
        path.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')

    def test_fields(self):
        """Поле с опечаткой движок пропустил бы молча, а без обязательного поля упал бы с трассировкой."""
        for make, why in ((lambda d: d['slides'][2].update(hints=['раз']), 'вид «task» не показывает поля hints'), (lambda d: d['slides'][2].pop('out'), 'нет полей out'),
                          (lambda d: d['slides'][0].update(kind='shema'), 'вид «shema» неизвестен'), (lambda d: d['slides'][1].update(id='put'), 'такой id уже есть'),
                          (lambda d: d.pop('goal'), 'lesson-1.json: нет полей goal'), (lambda d: d.update(n=2), 'файл должен называться lesson-2.json'),
                          (lambda d: d['questions'][0].update(a=''), 'вопрос 1: нужны вопрос q, ответ a и источник src'), (lambda d: d.update(questions=[]), 'нет вопросов для самопроверки'),
                          (lambda d: d['slides'].pop(2), 'нет ни одного задания'), (lambda d: d.pop('slides'), 'lesson-1.json: нет полей slides')):
            with self.subTest(why):
                keep = read(self.file)
                self.refuse(make, 1, why)
                self.file.write_text(keep, encoding='utf-8')

    def test_task_clock(self):
        self.refuse(lambda d: d['slides'][2].update(time=5), 1, 'на слайде написано 5 мин, а отведено 4')

    def test_refused_accept_keeps_the_record(self):
        lock = self.root / 'lesson/_build/read-notes.json'
        before = lock.read_bytes()
        self.change(lambda d: (d['slides'][0].update(src=['П02']), d['slides'][1]['say'].__setitem__(0, 'Состав — это')))
        code, said = self.run_it('--accept')
        self.assertEqual(code, 1, said)
        self.assertEqual(lock.read_bytes(), before)

    def test_lesson_page(self):
        page = read(self.root / 'lesson/lesson-1.html').replace('\u00a0', ' ')
        tasks, asked = page.split('<section id="tasks">')[1].split('</section>')[0], page.split('<section id="questions">')[1].split('</section>')[0]
        self.assertEqual(tasks.count('<article'), 1)
        for text in ('Составьте таблицу связей', '4 мин, <a href="#slide-3">слайд 3</a>', 'Выпишите обе библиотеки: bom-ref, имя, версию.', '<b>Что получится.</b> Таблица связей', '<summary>Подсказка</summary><p>Ищите поле'):
            self.assertIn(text, tasks)
        self.assertNotIn('Не называйте ответ до проверки', page)                  # поле warn видит только преподаватель
        self.assertNotIn('Через четыре минуты попросить', page)
        self.assertEqual(asked.count('<details class="qa">'), 2)
        self.assertNotIn('<details class="qa" open', asked)
        self.assertIn('<summary>Проверка файла прошла. Полон ли перечень?</summary><p>Неизвестно: эталона сборки в файле нет.</p>', asked)
        self.assertRegex(asked, r'href="\.\./library/doc-\w+\.html#[^"]+">П?.*«Что сдать»</a>')
        for file in ('slides-1.pdf', 'workbook.docx', 'workbook.pdf', 'blanks.docx', 'student.zip'):
            self.assertIn(f'href="files/{file}" download', page)
        self.assertNotIn('.pptx', page)

    def test_menu_leads_to_the_library(self):
        """Меню общее со справочником: на странице занятия «Справочник» и «Поиск» ведут в library, а не в папку занятия."""
        for name in ('index', 'lesson-1', 'teacher'):
            page = read(self.root / f'lesson/{name}.html')
            self.assertIn('<a href="../library/index.html">Справочник</a>', page)
            self.assertIn('<a class="find" href="../library/index.html" data-find>', page)

    def test_second_window_only_from_the_lesson(self):
        lesson, solo = read(self.root / 'lesson/lesson-1.html'), read(self.root / 'lesson/slides-1.html')
        self.assertIn('data-act="window"', lesson)
        self.assertNotIn('data-act="window"', solo)
        self.assertIn('<a class="btn" href="lesson-1.html">К занятию</a>', solo)
        self.assertNotIn('К занятию</a>', lesson)

    def test_question_source(self):
        self.refuse(lambda d: d['questions'][1].update(src='П02:Нет такого'), 3, 'занятие 1, вопрос 2: на странице')

    def test_day_and_teacher_pages(self):
        day, teacher = (read(self.root / f'lesson/{x}.html').replace('\u00a0', ' ') for x in ('index', 'teacher'))
        self.assertIn('<li>Распакуйте <code>student.zip</code> заранее.</li>', day)
        self.assertIn('href="teacher.html"', day)
        self.assertNotIn('content="noindex"', day)
        self.assertIn('<meta name="robots" content="noindex">', teacher)
        for text in ('href="files/lesson-1.pptx" download', 'href="files/prompter-1.html" download', 'href="files/teacher.zip" download', 'href="files/teacher-plan.pdf" download', '<td>1 на 4 мин</td>', '09:30–09:40',
                     '<td><a href="lesson-1.html#slide-2">2</a>. Строки графа связывают приложение с библиотеками</td><td>3 мин</td>', 'Слайды <a href="lesson-1.html#slide-1">1</a>. Всего 3 мин.', '<code>python check.py</code>'):
            self.assertIn(text, teacher)

    def test_commands_can_be_copied(self):
        self.day(lambda d: d['check'].append('Выполнить `cp a в b` и `x < 1`'))
        self.assertEqual(self.run_it()[0], 0)
        self.assertIn('<code>cp a в b</code> и <code>x &lt; 1</code>', read(self.root / 'lesson/teacher.html'))

    def test_day_data(self):
        for make, why in ((lambda d: d['lessons']['1']['late'].update(min=4), 'написано 4 мин, а слайды занимают 3'), (lambda d: d['lessons']['1']['short'].update(slides=[1, 2], min=6), '6 мин – больше половины занятия'),
                          (lambda d: d['lessons']['1']['late'].update(slides=[4]), 'нужны номера по порядку от 1 до 3'), (lambda d: d['lessons']['1']['late'].update(slides=[]), 'нужны номера по порядку'),
                          (lambda d: d['lessons']['1']['late'].update(slides=[2, 1], min=6), 'нужны номера по порядку'), (lambda d: d['lessons'].update({'2': d['lessons']['1']}), 'описаны занятия 1, 2, а собираются 1'),
                          (lambda d: d['lessons'].clear(), 'описаны занятия , а собираются 1'), (lambda d: d.pop('fallback'), 'нет списка fallback'), (lambda d: d['programs'][0].pop('who'), 'programs, запись 1: нет полей who'),
                          (lambda d: d['lessons']['1']['short'].pop('t'), 'короткий вариант: нет полей t'), (lambda d: d['notes'].append('Приказ ФСТЭК № 240'), '«ФСТЭК» без «России»')):
            with self.subTest(why):
                keep = read(self.src / 'day.json')
                self.day(make)
                self.stop(1, why)
                (self.src / 'day.json').write_text(keep, encoding='utf-8')

    def test_kit_words(self):
        """Слова раздатки проверяются так же, как слайды; план преподавателя может говорить о других парах, тетрадь – нет."""
        good = 'Здесь исходные данные и место для ответа.'
        for text, why in (('Состав — это', 'длинное тире'), ('методика ФСТЭК от мая', '«ФСТЭК» без «России»'), ('методика <strong>ФСТЭК</strong> от мая', '«ФСТЭК» без «России»'), ('Как в прошлой паре', 'отсылка к другой паре'), ('Откройте D:\\bom.json', 'путь к файлу')):
            with self.subTest(text):
                self.edit(self.src / 'kit/workbook.html', good, text)
                self.stop(1, f'workbook.html: {why}')
                self.edit(self.src / 'kit/workbook.html', text, good)
        self.edit(self.src / 'kit/workbook.html', good, 'Методика <strong>ФСТЭК</strong> России.')
        self.assertEqual(self.run_it()[0], 0)
        for name, a in (('blanks', 'Чистые формы для своей работы.'), ('teacher-plan', 'Минуты, ответы и критерии.')):
            self.edit(self.src / f'kit/{name}.html', a, 'Раз → два')
            self.stop(1, f'{name}.html: стрелка')
            self.edit(self.src / f'kit/{name}.html', 'Раз → два', a)

    def test_kit_sources(self):
        self.edit(self.src / 'kit/workbook.html', 'p="Прочитайте ведомость без сканера"', 'p="Нет такого"')
        self.stop(3, 'раздатка workbook.html: на странице')

    def test_kit_listings(self):
        """Листинг раздатки – файл «Практики» или дословный фрагмент заметки, а не похожий пересказ."""
        page = self.src / 'kit/workbook.html'
        good = '<pre p="lab/check.py"></pre>'
        for bad, code, why in (('<pre p="lab/net.py"></pre>', 3, 'net.py'), ('<pre>print(1)</pre>', 3, 'у <pre> укажите одно'), ('<pre p="lab/check.py">своё</pre>', 3, 'уберите текст внутри'),
                               ('<pre s="Лаборатория">print("нет такого")</pre>', 3, 'этого фрагмента нет в заметке «Лаборатория»'), ('<pre class="own"> </pre>', 3, 'пустой блок'),
                               ('<pre class="own">Состав — это</pre>', 1, 'workbook.html: длинное тире'), ('<figure data-scheme="net"></figure>', 3, 'net.svg')):
            with self.subTest(bad):
                self.edit(page, good, bad)
                self.stop(code, why)
                self.edit(page, bad, good)
        self.edit(self.src / 'kit/graf.svg', '>dep-a<', '>dep-a →<')
        self.stop(1, 'workbook.html: стрелка')

    def test_practice(self):
        folder, found = self.src / 'practice', sorted(p.relative_to(SITE / 'lesson/_src/practice').as_posix() for p in (SITE / 'lesson/_src/practice').rglob('*') if p.is_file())
        self.assertEqual(found, sorted(PRACTICE))
        for name, why in (('lab/check.py', 'расходится с кодом в заметке «03 Практикум/Лаборатория'), ('p30/expiry.py', 'расходится с кодом в заметке «03 Практикум/П30'), ('calc/calc.py', 'расходится с кодом в заметке «М05 практика»')):
            keep = (folder / name).read_bytes()
            (folder / name).write_bytes(keep.replace(b'if ', b'if  ', 1))
            self.stop(1, f'практика, {name}: {why}')
            (folder / name).write_bytes(crlf(keep))              # git в Windows может записать CRLF, это тот же файл
            self.assertEqual(self.run_it()[0], 0)
            (folder / name).write_bytes(keep)
        (folder / 'lab/extra.py').write_text('print(1)', encoding='utf-8')
        self.stop(1, 'практика, lab/extra.py: такого файла нет')
        self.edit(self.src / 'kit/workbook.html', '<pre p="lab/check.py"></pre>', '')      # иначе первым откажет листинг
        shutil.rmtree(folder)
        self.stop(3, 'папка «Практика» пуста или её нет')

    def test_ready_edits_give_the_planned_answers(self):
        """Готовые правки bom.json: ответ скрипта на каждую записан в плане преподавателя."""
        box = Path(self.tmp.name)
        want = {'lab/bom.json': ('check.py', 0, 'OK'), 'lab/pravka-1.json': ('check.py', 1, 'нет координат dep-b'), 'lab/pravka-2.json': ('check.py', 1, 'ссылка на неизвестный компонент'),
                'lab/pravka-3.json': ('check.py', 0, 'OK'), 'lab/pravka-4.json': ('check.py', 0, 'OK'), 'gate/pravka-purl.json': ('check.py', 1, 'нет координат dep-b'), 'gate/pravka-license.json': ('licenses.py', 1, 'Нужен разбор лицензий: dep-a')}
        self.assertEqual({x for x in PRACTICE if 'pravka' in x} - set(want), set())
        for name, (script, code, text) in want.items():
            with self.subTest(name):
                folder = self.src / 'practice' / name.split('/')[0]
                shutil.copy(self.src / 'practice' / name, box / 'bom.json')
                shutil.copy(folder / script, box)
                got, said = tool(box / script, cwd=box)
                self.assertEqual(got, code, said)
                self.assertIn(text, said)

    def test_archives(self):
        """В архивах всё, что обещано; у слушателя нет презентаций с речью и плана с ответами."""
        files = self.root / 'lesson/files'
        for name in ('workbook.docx', 'workbook.pdf', 'blanks.docx', 'teacher-plan.docx', 'teacher-plan.pdf', 'slides-1.pdf', 'lesson-1.pptx'):
            (files / name).write_bytes(name.encode())
        sh = self.src / 'practice/p23/run.sh'
        sh.write_bytes(crlf(sh.read_bytes()))
        code, said = tool(self.root / 'lesson/_build/lesson-all.py', '--zip')
        self.assertEqual(code, 0, said)
        inside = {}
        for kind in ('student', 'teacher'):
            with zipfile.ZipFile(io.BytesIO((files / f'{kind}.zip').read_bytes())) as z:
                inside[kind] = {i.filename: z.read(i) for i in z.infolist()}
        own = {'Прочитайте.txt', 'Рабочая тетрадь.docx', 'Рабочая тетрадь.pdf', 'Бланки.docx', 'После занятия/Слайды занятия 1.pdf', *(f'Практика/{x}' for x in PRACTICE)}
        self.assertEqual(set(inside['student']), own)
        self.assertEqual(set(inside['teacher']), {'Прочитайте.txt', 'План преподавателя.docx', 'План преподавателя.pdf', 'Презентации/Занятие 1.pptx', 'Суфлёр/Все занятия.html', 'Суфлёр/Занятие 1.html', *(f'Слушателям/{x}' for x in own - {'Прочитайте.txt'})})
        self.assertNotIn(b'\r', inside['student']['Практика/p23/run.sh'])
        self.assertEqual(inside['student']['Практика/lab/check.py'].decode().replace('\r', ''), read(self.src / 'practice/lab/check.py'))
        self.assertIn('Практика – файлы для заданий', inside['student']['Прочитайте.txt'].decode())
        self.assertIn('После занятия – слайды с разборами заданий.', inside['student']['Прочитайте.txt'].decode())
        (files / 'blanks.docx').unlink()
        code, said = tool(self.root / 'lesson/_build/lesson-all.py', '--zip')
        self.assertEqual(code, 3)
        self.assertIn('blanks.docx', said)

    def ready(self):
        """Готовые файлы, которые делают Word и PowerPoint, подменены заглушками: проверяется порядок сборки, а не они."""
        files = self.root / 'lesson/files'
        for name in ('workbook.docx', 'workbook.pdf', 'blanks.docx', 'teacher-plan.docx', 'teacher-plan.pdf', 'slides-1.pdf', 'lesson-1.pptx'):
            (files / name).write_bytes(name.encode())
        code, said = tool(self.root / 'lesson/_build/lesson-all.py', '--zip')
        self.assertEqual(code, 0, said)
        return files

    def drive(self, text):
        """Выполнить строки в загруженном lesson-all.py копии: own – он сам, engine – движок, root – папка занятия."""
        path = self.root / 'drive.py'
        path.write_text('import importlib.util, sys\nfrom pathlib import Path\nroot = Path(sys.argv[1])\nsys.path.insert(0, str(root / "_build"))\n'
                        'spec = importlib.util.spec_from_file_location("own", root / "_build/lesson-all.py")\nown = importlib.util.module_from_spec(spec)\nspec.loader.exec_module(own)\nengine = own.engine\n' + text, encoding='utf-8')
        return tool(path, str(self.root / 'lesson'))

    def test_lost_prompter_comes_back(self):
        """Суфлёр для архива пропал, остальное свежее: шаг «архивы» сначала собирает страницы."""
        files = self.ready()
        with zipfile.ZipFile(files / 'teacher.zip') as z:
            want = z.read('Суфлёр/Занятие 1.html')
        (files / 'prompter-1.html').unlink()
        (files / 'teacher.zip').unlink()
        code, said = self.drive("engine.STEPS = {'архивы': engine.STEPS['архивы']}\nsys.exit(engine.main([]))")
        self.assertEqual(code, 0, said)
        self.assertIn('Окно слушателей', read(files / 'prompter-1.html'))
        with zipfile.ZipFile(files / 'teacher.zip') as z:
            self.assertEqual(z.read('Суфлёр/Занятие 1.html'), want)

    def test_shared_drawing_code_is_watched(self):
        """Обложку и схемы рисуют модули справочника: после их правки готовые слайды устарели."""
        self.ready()
        code, said = self.drive('engine.write_record(root, {step: (engine.sums(root, s[2]), {f: engine.digest(root / f) for f in s[3]}) for step, s in engine.STEPS.items()})')
        self.assertEqual(code, 0, said)
        check = lambda: tool(self.root / 'lesson/_build/lesson-all.py', '--check')
        code, said = check()
        self.assertEqual((code, 'замечаний 0' in said), (0, True), said)
        for name in ('hero_svg.py', 'scheme_svg.py', 'shared.py'):
            with self.subTest(name):
                path = self.root / '_build' / name
                keep = path.read_bytes()
                path.write_bytes(keep + b'# new\n')
                code, said = check()
                self.assertEqual(code, 1, said)
                changed = {m[1] for m in re.finditer(rf'УСТАРЕЛО: ([^:]+): после сборки изменился \S*{name}', said)}
                self.assertEqual(changed, {'слайды PDF', 'презентации', 'раздатки', 'страницы'})
                path.write_bytes(keep)
                self.assertEqual(check()[0], 0)

    def test_incomplete_set_is_refused(self):
        """Потерян файл «Практики» или целое занятие, появился файл не из описи: архивы не собираются и прежние целы."""
        files = self.ready()
        pack = lambda: tool(self.root / 'lesson/_build/lesson-all.py', '--zip')
        before = [(files / f'{kind}.zip').read_bytes() for kind in ('student', 'teacher')]
        lost, extra = self.src / 'practice/p23/run2.sh', self.src / 'practice/lab/notes.txt'
        keep = lost.read_bytes()
        for spoil, repair, text in ((lost.unlink, lambda: lost.write_bytes(keep), 'в «Практике» нет файлов: p23/run2.sh. Верните'),
                                    (lambda: extra.write_text('a', encoding='utf-8'), extra.unlink, 'в «Практике» лишние файлы: lab/notes.txt. Уберите'),
                                    (lambda: self.day(lambda d: d['lessons'].update({'2': d['lessons']['1']})), lambda: self.day(lambda d: d['lessons'].pop('2')), 'описаны занятия [1, 2], а файлы lesson-N.json есть для [1]'),
                                    (lambda: self.day(lambda d: d.update(lessons=None)), lambda: None, 'комплект не прочитать: TypeError')):
            with self.subTest(text):
                spoil()
                code, said = pack()
                self.assertEqual(code, 3, said)
                self.assertRegex(said, r'^ОШИБКА: [^\n]+\n$')
                self.assertIn(text, said)
                self.assertEqual([(files / f'{kind}.zip').read_bytes() for kind in ('student', 'teacher')], before)
                repair()

    def test_unreadable_folder_is_not_empty(self):
        """Отказ в доступе к папке «Практики» – это ошибка с её именем, а не «файлов нет»."""
        code, said = self.drive("""
import os
real = os.scandir
def scandir(path):
    if str(path).endswith('p23'):
        raise PermissionError(13, 'Отказано в доступе', str(path))
    return real(path)
os.scandir = scandir
try:
    print(own.gaps())
except PermissionError as x:
    print('ОТКАЗ', x.filename)
""")
        self.assertEqual(code, 0, said)
        self.assertRegex(said, r'ОТКАЗ .*p23\n$')

    def test_one_edition(self):
        """Дата редакции в архивах и внизу страниц одна: последняя правка справочника."""
        files, index = self.root / 'lesson/files', self.root / '_build/library-index.json'
        for name in ('workbook.docx', 'workbook.pdf', 'blanks.docx', 'teacher-plan.docx', 'teacher-plan.pdf', 'slides-1.pdf', 'lesson-1.pptx'):
            (files / name).write_bytes(name.encode())
        pages = json.loads(read(index))
        pages[len(pages) // 2]['updated'] = '2027-02-03'
        pages[0].pop('updated', None)                                         # у служебных страниц даты правки нет
        index.write_text(json.dumps(pages, ensure_ascii=False), encoding='utf-8')
        self.assertEqual(self.run_it()[0], 0)
        self.assertIn('Редакция от 3 февраля 2027 года', read(self.root / 'lesson/index.html').replace('\u00a0', ' '))
        code, said = tool(self.root / 'lesson/_build/lesson-all.py', '--zip')
        self.assertEqual(code, 0, said)
        for kind in ('student', 'teacher'):
            with zipfile.ZipFile(io.BytesIO((files / f'{kind}.zip').read_bytes())) as z:
                self.assertIn('Редакция от 03.02.2027.', z.read('Прочитайте.txt').decode())
                self.assertEqual({i.date_time for i in z.infolist()}, {(2027, 2, 3, 0, 0, 0)})

    def test_command_is_not_torn(self):
        """Длинная команда на слайде переносится по пробелам: ключ не рвётся после дефиса, а лишняя строка учтена в высоте."""
        own = builder('build-lesson')
        self.assertEqual(own.code_row('syft -o spdx-json=a.json', 24), 'syft -o spdx-json=a.json')              # помещается, обёртка не нужна
        self.assertEqual(own.code_row('syft  -o spdx-json=a.json', 24), 'syft  <span class="nw">-o</span> <span class="nw">spdx-json=a.json</span>')
        self.assertEqual(own.code_row('a<b ' + 'x-' * 13, 24), 'a&lt;b ' + 'x-' * 13)                             # слово длиннее строки рвать приходится
        self.assertEqual(own.code_row('a<b x-y ' + 'z' * 20, 24), 'a&lt;b <span class="nw">x-y</span> ' + 'z' * 20)
        self.assertEqual(own.code_row('a<b ' + 'x-' * 12, 24), 'a&lt;b <span class="nw">' + 'x-' * 12 + '</span>')          # ровно строка
        self.assertEqual([own.code_row('"b-c"', w) for w in (5, 4)], ['"b-c"', '"b-c"'])                          # кавычки остаются кавычками
        self.assertEqual(own.code_row('a "b-c"', 5), 'a <span class="nw">"b-c"</span>')
        for row, width, want in (('', 10, 1), ('aaaa bbbbb', 10, 1), ('aaaaa bbbbb', 10, 2), ('aaaaaa bbbbbb ccc', 10, 2), ('aaaaaa bbbbbb cccc', 10, 3), ('a' * 20, 10, 2), ('a' * 21, 10, 3), ('a ' + 'b' * 11, 10, 3)):
            with self.subTest(row):
                self.assertEqual(own.lines_of(row, width), want)
        self.assertRegex(read(self.root / 'lesson/assets/lesson.css'), r'\.slide \.nw\{white-space:nowrap\}')
        self.assertIn('--fs-code:18px', read(self.root / 'lesson/slides-1.html'))                                 # 12 строк и вывод под ними: крупнее не войдёт
        self.assertEqual(own.whole_keys('<li data-i="1">syft -o spdx-json=a.json\u00a0-o x-y=b, a-b и a=b</li>'),
                         '<li data-i="1">syft -o <span class="nw">spdx-json=a.json</span>\u00a0-o <span class="nw">x-y=b</span>, a-b и a=b</li>')
        self.change(lambda d: d['slides'][2]['do'].__setitem__(0, 'Выполните syft -o spdx-json=a.json'))
        self.assertEqual(self.run_it()[0], 0)
        self.assertIn('-o <span class="nw">spdx-json=a.json</span>', read(self.root / 'lesson/slides-1.html'))

    def test_code_size_counts_title_and_sources(self):
        """Кегль кода учитывает длинный заголовок, длинный вывод и вторую строку источников: ничего не наезжает на низ слайда."""
        from playwright.sync_api import sync_playwright
        long = 'Строки графа связывают приложение с библиотеками, а пустой список значит больше'
        bold = 'Строки графа связывают приложение и обе библиотеки'                  # вторая строка нужна только жирному начертанию
        note = 'Пустой dependsOn: составитель указал, что зависимостей нет. Пропущенная строка такого свидетельства не даёт.'
        many = ['Лаборатория', 'Методика', 'Неопознанная библиотека', 'Почему различаются']
        size = lambda: re.search(r'--fs-code:([\d.]+)px', read(self.root / 'lesson/slides-1.html'))[1]
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={'width': 1280, 'height': 720})
            for change, want in ((dict(note=note), '18'), (dict(title=bold), '16.5'), (dict(title=long), '16.5'), (dict(src=many), None)):
                self.change(lambda d: d['slides'][1].update(change))
                code, said = self.run_it('--accept')
                if want is None:                                               # места нет даже мелкому кеглю: отказ, а не обрезанный слайд
                    self.assertEqual(code, 3, said)
                    self.assertIn('строк кода не помещаются на слайд', said)
                    break
                self.assertEqual((code, size()), (0, want), said)
                page.goto((self.root / 'lesson/slides-1.html').as_uri() + '#slide-2')
                gap = page.evaluate("""() => { const s = document.querySelectorAll('.slide')[1], b = s.querySelector('.s-body');
                    return s.querySelector('.s-foot').getBoundingClientRect().top - b.lastElementChild.getBoundingClientRect().bottom }""")
                self.assertGreaterEqual(gap, 0, change)
            browser.close()

    def test_nothing_to_build(self):
        shutil.rmtree(self.src / 'practice')
        code, said = tool(self.root / 'lesson/_build/lesson-all.py', '--zip')
        self.assertEqual(code, 3)
        self.assertRegex(said, r'^ОШИБКА: [^\n]*файлов «Практики» 0, собирать нечего[^\n]*\n$', 'после отказа сборка не продолжается')

    def test_messages_in_any_console(self):
        """Консоль Windows не в UTF-8: сообщения сборщиков всё равно читаются, а не роняют сборку."""
        shutil.rmtree(self.src / 'practice')
        for name, keys, text in (('build-lesson.py', (), 'папка «Практика»'), ('lesson-all.py', ('--zip',), 'собирать нечего'), ('lesson-docs.py', ('--no-office',), 'НЕ СОБРАНО')):
            with self.subTest(name):
                r = subprocess.run([sys.executable, '-B', str(self.root / 'lesson/_build' / name), *keys], capture_output=True, env={**os.environ, 'PYTHONUTF8': '0', 'PYTHONIOENCODING': 'ascii'})
                self.assertEqual(r.returncode, 3)
                self.assertRegex((r.stdout + r.stderr).decode('utf-8'), text if name != 'build-lesson.py' else 'практика|practice|Практика')

    def test_scheme_notes_for_the_speaker(self):
        self.change(lambda d: (d['slides'][0].update(notes=['Начните с приложения.', 'Затем библиотеки']), d['slides'][2].update(src=['П02'])))
        self.assertEqual(self.run_it('--accept')[0], 0)
        page = read(self.root / 'lesson/prompter-1.html').replace('\u00a0', ' ')
        self.assertEqual(page.count('[На схеме показать. Начните с приложения. Затем библиотеки.]'), 1)
        self.assertEqual(page.count('На схеме показать'), 1)
        self.assertNotIn('На схеме показать', read(self.root / 'lesson/lesson-1.html').replace('\u00a0', ' '))

    def test_prompter(self):
        """Суфлёр: PageDown и пробел не пролистывают недочитанную речь, стрелки листают сразу, слайды для пропуска названы. Обе версии: с сайта и из архива."""
        from playwright.sync_api import sync_playwright
        words = ['Слово ' * 60] * 12 + ['Конец речи.']
        self.change(lambda d: d['slides'][0].update(say=words))
        self.assertEqual(self.run_it()[0], 0)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for name in ('prompter-1.html', 'files/prompter-1.html'):
                with self.subTest(name):
                    page = browser.new_page(viewport={'width': 1280, 'height': 720})
                    faults = []
                    page.on('pageerror', lambda e: faults.append(str(e)))
                    page.goto((self.root / 'lesson' / name).as_uri())
                    at, top = lambda: page.inner_text('.p-pos').strip(), lambda: page.evaluate('scrollY')
                    more = page.locator('.p-more')
                    self.assertEqual(page.evaluate('getComputedStyle(document.documentElement).scrollBehavior'), 'auto')      # иначе быстрый PageDown пропускает речь
                    seen = lambda: page.evaluate("document.querySelector('.p-say p:last-child').getBoundingClientRect().bottom <= document.querySelector('.p-next').getBoundingClientRect().top")
                    self.assertEqual((at(), more.is_visible(), seen()), ('1 / 3', True, False))
                    self.assertEqual(page.inner_text('.p-skip').replace('\u00a0', ' ') if page.locator('.p-skip').is_visible() else '', '')      # слайд 1 входит в короткий вариант, пропускать его нельзя
                    for key in ('PageDown', ' '):
                        was = top()
                        page.keyboard.press(key)
                        self.assertEqual(at(), '1 / 3')
                        step = top() - was
                        self.assertGreater(step, 200)
                        self.assertLess(step, page.evaluate("document.querySelector('.p-next').getBoundingClientRect().top - document.querySelector('.p-bar').getBoundingClientRect().bottom") - 30, 'последние строки остаются на виду')
                    page.keyboard.press('Shift+ ')
                    self.assertEqual((at(), top() < was + step), ('1 / 3', True))
                    more.click()
                    presses = 0
                    while not seen():
                        page.keyboard.press('PageDown')
                        presses += 1
                        self.assertEqual(at(), '1 / 3')
                        self.assertLess(presses, 40)
                    page.wait_for_function("document.querySelector('.p-more').hidden")
                    page.keyboard.press('PageDown')                               # речь прочитана: теперь следующий слайд
                    self.assertEqual((at(), top()), ('2 / 3', 0))
                    page.wait_for_function("!document.querySelector('.p-skip').hidden")
                    self.assertEqual(page.inner_text('.p-skip').replace('\u00a0', ' '), 'можно пропустить, если отстаёте · нет в варианте на 45 минут')
                    page.keyboard.press('PageUp')
                    self.assertEqual(at(), '1 / 3')
                    page.keyboard.press('PageDown')
                    self.assertEqual(at(), '1 / 3')
                    page.keyboard.press('PageUp')                                  # сначала речь к началу
                    self.assertEqual((at(), top()), ('1 / 3', 0))
                    page.keyboard.press('ArrowRight')                              # стрелка не ждёт конца речи
                    self.assertEqual(at(), '2 / 3')
                    page.add_style_tag(content='.p-left{min-height:3000px}')       # речь короткая, длинный только левый столбец: ждать нечего
                    self.assertFalse(more.is_visible())
                    page.keyboard.press('PageDown')
                    self.assertEqual(at(), '3 / 3')
                    page.keyboard.press('ArrowLeft')
                    page.keyboard.press('Shift+ ')
                    self.assertEqual(at(), '1 / 3')
                    for key in ('Control+PageDown', 'Alt+PageDown', 'Meta+PageDown'):      # сочетания принадлежат браузеру
                        page.evaluate("k => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'PageDown', bubbles: true, cancelable: true, [k]: true}))", key.split('+')[0].lower().replace('control', 'ctrl') + 'Key')
                        self.assertEqual((at(), top()), ('1 / 3', 0), key)
                    page.focus('[data-act=only]')                                 # пробел на кнопке нажимает кнопку
                    page.keyboard.press(' ')
                    self.assertEqual((page.get_attribute('[data-act=only]', 'aria-pressed'), top()), ('true', 0))
                    page.keyboard.press(' ')
                    page.evaluate('document.activeElement.blur()')
                    marks = [x.replace('\u00a0', ' ') for x in page.locator('.p-list li[data-i]').evaluate_all("x => x.map(li => (li.className.includes('late') ? '!' : '') + (li.querySelector('small')?.textContent ?? ''))")]
                    self.assertEqual(marks, ['', '!можно пропустить · нет в варианте на 45 минут', 'нет в варианте на 45 минут'])
                    page.click('[data-act=list]')
                    page.fill('#p-find', 'конец')
                    page.keyboard.press(' ')                                       # в поле поиска пробел – это пробел
                    self.assertEqual((page.input_value('#p-find'), at(), top()), ('конец ', '1 / 3', 0))
                    page.keyboard.press('Escape')
                    self.assertFalse(page.locator('.clock small').is_visible())
                    page.evaluate("localStorage.setItem('fstec-sdlc-prompter-1', JSON.stringify({i: 0, t: 5}))")      # прошло пять минут, а на экране первый слайд
                    page.reload()
                    page.wait_for_function("!document.querySelector('.clock small').hidden")
                    self.assertEqual(page.inner_text('.clock small'), 'можно пропустить: 2')
                    page.set_viewport_size({'width': 390, 'height': 844})          # на узком экране подсказка делает панель выше, заголовок остаётся на виду
                    page.reload()
                    page.wait_for_function("!document.querySelector('.clock small').hidden")
                    page.wait_for_timeout(200)
                    self.assertEqual(top(), 0)
                    page.set_viewport_size({'width': 1280, 'height': 720})
                    page.keyboard.press('ArrowRight')                              # слайд 2 на экране: его ещё можно пропустить
                    page.evaluate("localStorage.setItem('fstec-sdlc-prompter-1', JSON.stringify({i: 1, t: 30}))")
                    page.reload()
                    page.wait_for_function("!document.querySelector('.clock small').hidden")
                    self.assertEqual((at(), page.inner_text('.clock small')), ('2 / 3', 'можно пропустить: 2'))
                    page.evaluate("localStorage.setItem('fstec-sdlc-prompter-1', JSON.stringify({i: 0, t: 0}))")      # нижняя полоса закрыла конец речи, а страница уже прокручена до конца: клавиша не застревает
                    page.reload()
                    page.add_style_tag(content='.p-next{padding-bottom:300px!important}')
                    for presses in range(1, 41):
                        page.keyboard.press('PageDown')
                        if at() != '1 / 3':
                            break
                    self.assertEqual(at(), '2 / 3')
                    self.assertGreater(presses, 3)
                    page.evaluate("localStorage.setItem('fstec-sdlc-prompter-1', JSON.stringify({i: 2, t: 30}))")     # слайд 2 уже позади, пропускать нечего
                    page.reload()
                    self.assertTrue(page.locator('.clock.late').is_visible())
                    self.assertFalse(page.locator('.clock small').is_visible())
                    page.evaluate('localStorage.clear()')
                    page.goto('about:blank')
                    page.goto((self.root / 'lesson' / name).as_uri() + '#show-0')  # окно слушателей: ни речи, ни пометок
                    self.assertFalse(more.is_visible())
                    self.assertEqual(faults, [])
                    page.close()
            browser.close()

    def data(self, name, make):
        path = self.src / name
        items = json.loads(read(path))
        make(items)
        path.write_text(json.dumps(items, ensure_ascii=False), encoding='utf-8')

    def refuse_data(self, name, make, why, code=3):
        keep = read(self.src / name)
        self.data(name, make)
        self.stop(code, why)
        (self.src / name).write_text(keep, encoding='utf-8')

    def test_common_prompter_content(self):
        """В общем суфлёре всё, что есть в исходниках: слайды, вопросы, нормы, план с пометками, файлы «Практики» и раздатки. Обе копии."""
        from bs4 import BeautifulSoup
        clean = lambda x: ' '.join(x.get_text(' ').replace('\u00a0', ' ').replace('\u2011', '-').split())
        for name, base in (('prompter-all.html', ''), ('files/prompter-all.html', 'https://kapo.pikov.expert/lesson/')):
            with self.subTest(name):
                doc = BeautifulSoup(read(self.root / 'lesson' / name), 'html.parser')
                self.assertEqual([x['id'] for x in doc.select('.thumb .slide')], ['a1-1', 'a1-2', 'a1-3'])
                self.assertEqual([clean(x) for x in doc.select('.a-tabs button')], ['Слайды речь', 'Вопросы 5 с ответами', 'Нормы 2 выписок', 'План весь день', 'Материалы ответы, раздатки'])
                asked = [clean(x.summary) for x in doc.select('#v-questions .x-q')]
                self.assertEqual(asked, ['слайд 1 Кто решает, можно ли выпускать?', 'слайд 2 Что означает номер version в начале файла?', 'слайд 2 Можно читать файл без сканера?', 'Что означает пустой список dependsOn?', 'Проверка файла прошла. Полон ли перечень?'])
                first = doc.select_one('#v-questions .x-q')
                self.assertEqual(clean(first.select_one('.x-cue')), 'Показать решение на схеме.')
                self.assertRegex(clean(first.select_one('.basis')), r'^Основание: Лаборатория.*«1\. Восстановите состав» ?; ГОСТ Р 56939-2024, п\. 4\.14; совет автора$')
                self.assertRegex(clean(doc.select('#v-questions .x-q')[1].select_one('.basis')), r'^Источники слайда: .+')
                self.assertTrue(first.select_one('.basis a')['href'].startswith((base or '../lesson/').replace('lesson/', 'library/')), first.select_one('.basis a')['href'])
                self.assertEqual([x['data-point'].replace('\u00a0', ' ') for x in doc.select('.x-norm')], ['п. 5.16.1.1', 'п. 5.16.2.1'])
                self.assertEqual([x['data-go'] for x in doc.select('.x-norm')[0].select('.x-go')], ['0', '2'])
                self.assertEqual([[clean(y) for y in x.select('span > i')] for x in doc.select('#v-plan .row')], [[], ['можно пропустить', 'нет в варианте на 45 минут'], ['нет в варианте на 45 минут']])
                take = doc.select('#v-materials .x-take')
                self.assertEqual([(x['data-s'], x.has_attr('data-brief')) for x in take], [('0', True), ('1', False), ('2', False)])
                for text in ('Папка Практика/lab : bom.json , check.py', 'Вариант на 45 минут, после прогноза: лист «Шаг 1»', 'Запустите python check.py сами и раздайте лист каждому.', 'только в варианте на 45 минут, на слайде 1'):
                    self.assertIn(text, clean(take[0]))
                take = take[1:]
                for text in ('Папка Практика/lab : bom.json , check.py', 'После прогноза: лист «Шаг 1»', 'Запустить python check.py .'):
                    self.assertIn(text, clean(take[0]))
                self.assertIn('Тетрадь, занятие 1: «Задание 1. Таблица связей»', clean(take[1]))
                titles = [clean(x.summary) for x in doc.select('#v-materials .x-doc')]
                for text in ('ответы Задание 1. Таблица связей. Ответ', 'ход Ход занятия по минутам', 'время Если времени мало', 'занятие 1 Задание 1. Таблица связей', 'занятие 1 Лист «Шаг 1». Откройте после прогноза'):
                    self.assertIn(text, titles)
                jumps = next(x for x in doc.select('#v-materials .x-doc') if clean(x.summary) == 'время Если времени мало').select('.x-jumps')
                self.assertEqual([[y['data-go'] for y in x.select('button')] for x in jumps], [['1'], ['0']])
                self.assertIn(read(self.src / 'practice/lab/check.py').strip()[:200], doc.select_one('#v-materials pre').get_text())
                self.assertEqual(len(doc.select('#v-materials figure svg')), 1)
                talk = json.loads(doc.select_one('#talk').string)
                self.assertEqual([talk['lessons'][0][k] for k in ('late', 'short', 'start', 'end')], [[1], [0], 570, 580])
                self.assertIn('[На схеме показать. ', talk['slides'][0]['say'][-1].replace('\u00a0', ' '))
                self.assertEqual([[t.replace('\u00a0', ' ') for t in x.get('brief', [])][:1] for x in talk['slides']], [['Проследим за одним компонентом коротко.'], [], []])
                self.assertIn('[На схеме показать. ', talk['slides'][0]['brief'][-1].replace('\u00a0', ' '))
                self.assertEqual(talk['slides'][2]['warn'].replace('\u00a0', ' '), 'Не называйте ответ до проверки.')
                ids = [x['id'] for x in doc.select('[id]')]
                self.assertEqual(len(ids), len(set(ids)))
                self.assertTrue(all(x.get('target') == '_blank' or x.has_attr('download') for x in doc.select('a[href]') if not x['href'].startswith('#')))
                if base:
                    self.assertEqual([x['href'] for x in doc.select('a[href]') if not x['href'].startswith(('https://', '#'))], [])

    def test_common_prompter_minutes_fit_the_timetable(self):
        self.edit(self.root / 'lesson/_build/build-lesson.py', "1: ('09:30', '09:40')", "1: ('09:30', '09:45')")
        self.stop(1, 'занятие 1: длится 10 мин, а по расписанию 15')

    def test_common_prompter_on_the_teacher_page(self):
        teacher = read(self.root / 'lesson/teacher.html').replace('\u00a0', ' ')
        self.assertLess(teacher.index('id="common"'), teacher.index('id="lead"'))
        self.assertIn('<a class="btn main" href="prompter-all.html">Открыть</a>', teacher)
        size = (self.root / 'lesson/files/prompter-all.html').stat().st_size
        self.assertIn(f'<small>HTML, {round(size / 1024)} КБ</small>', teacher)
        self.assertLess(size, 2 ** 20)
        self.assertNotIn('{размер', teacher)
        self.assertIn('href="files/prompter-1.html" download', teacher)

    def test_common_prompter_has_its_own_names(self):
        """Суфлёры двух сайтов и суфлёры к занятиям не мешают друг другу: ключ памяти, вид сообщений и имя окна у каждого свои."""
        ours, theirs = read(self.root / 'lesson/assets/prompter-all.js'), read(ENGINE / 'assets/prompter-all.js')
        names = lambda t: re.search(r"KEY = '([^']+)', KIND = '([^']+)'", t).groups() + (re.search(r"'_blank' : '([^']+)'", t)[1],)
        self.assertEqual(names(ours), ('kapo-prompter-all', 'kapo-all', 'kapo-show-all'))
        self.assertFalse(set(names(ours)) & set(names(theirs)))
        self.assertNotIn('fstec', ours)

    def test_questions_are_checked(self):
        put = lambda **k: lambda d: d[0].update(k)
        for make, why in ((lambda d: d.clear(), 'нужен непустой список записей'), (lambda d: d[0].pop('more'), 'qa.json, q-01: нет поля more'), (put(hint='а'), 'q-01: незнакомое поле hint'), (put(id='q-02'), 'q-02: id повторяется'), (put(id=''), 'у записи 1 нет id'),
                          (put(slide='net'), "в занятии 1 нет слайда 'net'"), (put(lesson=2), 'занятия 2 нет'), (put(lesson=True), 'занятия True нет'), (put(q=' '), 'пустое поле q'), (put(short=''), 'пустое поле short'), (put(more=['']), 'поле more'), (put(more='текст'), 'поле more'),
                          (put(basis=[]), 'нет основания ответа'), (put(basis=[{'advice': True}]), 'только совет, источника нет'), (put(basis=[{'advice': 1}, 'Лаборатория']), 'нужна заметка, norm и p или advice'), (put(basis=['П99']), 'страницы «П99» нет'), (put(basis=['Лаборатория:Нет такого']), 'нет раздела «Нет такого»'),
                          (put(basis=[{'norm': 'ГОСТ Р 1', 'p': 'п. 1'}]), "документа 'ГОСТ Р 1' нет"), (put(basis=[{'norm': 'ГОСТ Р 56939-2024', 'p': 'п. 5.16.9'}]), 'пункта 5.16.9 нет'), (put(basis=[{'norm': 'ГОСТ Р 56939-2024', 'p': 'раздел'}]), 'не назван пункт'), (put(basis=[{'norm': 'ГОСТ Р 56939-2024', 'p': 'п. 4.1'}]), 'пункта 4.1 нет'),
                          (put(q='можно читать файл БЕЗ сканера'), 'такой вопрос уже есть: qa.json, q-01'), (put(q='Что означает пустой список dependsOn'), 'такой вопрос уже есть: занятие 1'), (put(short='[Показать схему. Ответ такой.'), 'непарная квадратная скобка'), (put(more=['Ответ] такой.']), 'непарная квадратная скобка'), (put(id='k2-01'), 'по номеру это вопрос занятия 2, а записан в занятие 1'),
                          (put(basis=[{'norm': 'ГОСТ Р 56939-2024', 'p': 'пп. 4.14, 4.95'}]), 'пункта 4.95 нет'), (put(basis=[{'norm': 'ГОСТ Р 56939-2024', 'p': 'приложение 9, п. 4.14'}]), 'приложение 9 нет'),
                          (put(short='Ответ <b>да</b>.'), 'разметка HTML в тексте'), (put(more=['Строка.<br/>Ещё строка.']), 'разметка HTML в тексте'), (put(short='Состав — это'), 'длинное тире'), (put(more=['Приказ ФСТЭК № 240']), '«ФСТЭК» без «России»')):
            with self.subTest(why):
                self.refuse_data('qa.json', make, why)
        self.data('qa.json', put(basis=[{'norm': 'ГОСТ Р 56939-2024', 'p': 'п. 5.16.1'}, {'norm': 'ГОСТ Р 56939-2024', 'p': 'п. 5.16'}]))      # раздел стандарта назвать можно
        self.assertEqual(self.run_it()[0], 0)

    def test_norms_are_checked(self):
        put = lambda **k: lambda d: d[0].update(k)
        quote = json.loads(read(self.src / 'norms.json'))[0]['quote']
        for make, why in ((lambda d: d[0].pop('note'), 'norms.json, n-01: нет поля note'), (put(doc='ГОСТ Р 1'), "документа 'ГОСТ Р 1' нет"), (put(p='п. 5.16.1.2'), 'пункта 5.16.1.2 нет'), (put(p='п. 5.1'), 'текста пункта'), (put(p='п. 5.16.1.1, п. 5.16.9.9'), 'пункта 5.16.9.9 нет'), (put(group='Приказ ФСТЭК России № 240'), 'про другой документ'), (put(ref='П01'), 'страница «П01» не об этом документе'),
                          (lambda d: d[0]['slides'].append(dict(d[0]['slides'][0])), 'слайд put занятия 1 назван дважды'), (put(quote=quote.replace('при использовании', 'не при использовании')), 'цитаты нет в тексте пункта'), (put(quote=quote.replace('рисков', 'риска')), 'цитаты нет в тексте пункта'),
                          (put(quote='«при использовании заимствованного кода … Создание условий»'), 'цитаты нет в тексте пункта'), (put(quote='«Создание условий … »'), 'цитаты нет в тексте пункта'), (put(quote='Создание условий'), 'цитата без кавычек'), (put(slides=[]), 'поле slides'),
                          (put(slides=[{'lesson': 1, 'slide': 'net'}]), "нет слайда 'net'"), (put(ref='П99'), 'страницы «П99» нет'), (put(note='Приказ ФСТЭК'), '«ФСТЭК» без «России»'), (put(note=5), 'поле note')):
            with self.subTest(why):
                self.refuse_data('norms.json', make, why)
        self.refuse_data('norm-texts.json', lambda d: d.clear(), 'нужна непустая запись')
        self.refuse_data('norm-texts.json', lambda d: d['ГОСТ Р 56939-2024'].update(points=[]), 'непустой список номеров')
        self.refuse_data('norm-texts.json', lambda d: d['ГОСТ Р 56939-2024']['points'].remove('5.16.2.1'), 'есть текст, а в points пункта нет: п. 5.16.2.1')
        for name in ('qa.json', 'norms.json', 'norm-texts.json'):                 # файла нет или он испорчен – это не «вопросов нет»
            keep = (self.src / name).read_bytes()
            (self.src / name).unlink()
            self.stop(3, name)
            (self.src / name).write_bytes(b'\xff\xfe[')
            self.stop(3, name)
            (self.src / name).write_bytes(keep)

    def test_quote_stands_where_it_is_said_to(self):
        """Абзац и подпункт сверяются с самим текстом. Выписки и тексты настоящие, слайд и страница – из пробного занятия."""
        docs, real = (json.loads(read(SITE / 'lesson/_src' / name)) for name in ('norm-texts.json', 'norms.json'))
        kept = [{**x, 'ref': 'Лаборатория', 'slides': [{'lesson': 1, 'slide': 'put'}]} for x in real]
        placed = [x['id'] for x in kept if re.search(r'абзац|подпункт|перечисление', x['p'])]
        self.assertGreater(len(placed), 6)
        (self.src / 'norm-texts.json').write_text(json.dumps({k: {**v, 'pages': ['Лаборатория']} for k, v in docs.items()}, ensure_ascii=False), encoding='utf-8')
        self.data('norms.json', lambda d: d.__setitem__(slice(None), kept))
        code, said = self.run_it()
        self.assertEqual(code, 0, said)
        for key, change, why in (('kn44', {'p': 'п. 19, абзац 7'}, 'в абзаце 7 этой цитаты нет'), ('kn44', {'p': 'п. 19, абзац 99'}, 'в абзаце 99 этой цитаты нет'), ('kn45', {'p': 'п. 19, абзац 3'}, 'в абзаце 3 этой цитаты нет'),
                                 ('kn37', {'p': 'п. 4.1.2, данные разработчика, подпункт ж)'}, 'взята из подпункта а), а назван ж)'), ('kn36', {'p': 'п. 4.1.2, источники, подпункт а)'}, 'взята из подпункта а), б), а назван а)'), ('kn35', {'p': 'п. 2.3, подпункт д)'}, 'взята из подпункта е), а назван д)'),
                                 ('kn13', {'p': 'п. 5.16.3.5, перечисление а)'}, 'взята из подпункта б), а назван а)'), ('kn39', {'p': 'приложение 9, вводный абзац и таблица П.1'}, 'приложение 9 нет в документе'), ('kn39', {'p': 'приложение 1, вводный абзац и таблица П.77'}, 'пункта П.77 нет')):
            with self.subTest(key=key, why=why):
                self.assertTrue(any(x['id'] == key for x in kept))
                self.refuse_data('norms.json', lambda d: next(x for x in d if x['id'] == key).update(change), why)
        hidden = 0
        for x in kept:                                                            # «не» подменили многоточием: цитата дословна, а смысл обратный
            if ' не ' in x['quote'] and x['id'] != 'kn38':
                self.refuse_data('norms.json', lambda d: next(y for y in d if y['id'] == x['id']).update(quote=x['quote'].replace(' не ', ' … ', 1)), 'многоточие скрывает «не»')
                hidden += 1
        self.assertGreater(hidden, 1)

    def test_every_part_of_the_kit_has_its_card(self):
        """В разделе занятия и в разделе бланков может быть несколько подразделов: в «Материалах» есть каждый."""
        from bs4 import BeautifulSoup
        clean = lambda x: ' '.join(x.get_text(' ').replace('\u00a0', ' ').split())
        self.edit(self.src / 'kit/teacher-plan.html', '<h3>Задание 1. Таблица связей. Ответ</h3>', '<h3>Как рассадить группу</h3><p>По двое за компьютер.</p><h3>Задание 1. Таблица связей. Ответ</h3>')
        self.edit(self.src / 'kit/blanks.html', '</table>', '</table><h3>Обратная сторона</h3><p>Место для схемы.</p>')
        code, said = self.run_it()
        self.assertEqual(code, 0, said)
        for name in ('prompter-all.html', 'files/prompter-all.html'):
            doc = BeautifulSoup(read(self.root / 'lesson' / name), 'html.parser')
            cards = {clean(x.summary): clean(x.select_one('.doc-in')) for x in doc.select('#v-materials .x-doc')}
            self.assertEqual({k: v for k, v in cards.items() if 'рассадить' in k or 'сторона' in k}, {'совет Как рассадить группу': 'По двое за компьютер.', 'Обратная сторона': 'Место для схемы.'})

    def test_files_of_the_day_match_the_tasks(self):
        """Лист тетради выдают один раз, папка задания названа и на слайде или в тетради, и в списке файлов."""
        one = lambda **k: lambda d: d['lessons']['1']['files'][0].update(k)
        self.refuse_data('day.json', one(sheet=''), 'лист тетради «Шаг 1» выдают 0 раз')
        self.refuse_data('day.json', lambda d: d['lessons']['1']['files'].append({**d['lessons']['1']['files'][0], 'slide': 'put'}), 'лист тетради «Шаг 1» выдают 2 раз')
        path = self.src / 'kit/workbook.html'
        self.edit(path, '<h3>Задание 1. Таблица связей</h3>', '<h3>Задание 1. Таблица связей</h3><p>Откройте папку <code>gate</code>.</p>')
        self.stop(3, 'в задании 1 названа папка gate, а записи в files нет')
        extra = lambda folder, name: lambda d: d['lessons']['1']['files'].append({'slide': 'rabota', 'folder': folder, 'names': [name], 'sheet': '', 't': 'Открыть.'})
        self.refuse_data('day.json', extra('lab', 'bom.json'), 'к заданию 1 записана папка lab, а в нём названа gate')
        self.data('day.json', extra('gate', 'bom.json'))
        self.assertEqual(self.run_it()[0], 0)

    def test_sheet_and_files_belong_to_the_slide(self):
        """Настоящий день: переставленный лист и чужой, хотя и существующий, файл не проходят. Проверка сверяет запись с текстом слайда и тетради, а не с самой собой."""
        shutil.copytree(SITE / 'lesson/_src', self.src, dirs_exist_ok=True)
        code = '''
import json
sys.path.insert(0, str(root.parent / '_build'))
import prompter_all as p
from bs4 import BeautifulSoup
src = root / '_src'
lessons = [json.loads((src / f'lessons/lesson-{n}.json').read_text(encoding='utf-8')) for n in range(1, 5)]
book = {}
for s in BeautifulSoup((src / 'kit/workbook.html').read_text(encoding='utf-8'), 'html.parser').find_all('section'):
    for x in s.children:
        if x.name in ('h2', 'h3'):
            book.setdefault(s['id'], []).append((x.get_text(' ', strip=True), ''))
        elif s['id'] in book:
            t, inside = book[s['id']][-1]
            book[s['id']][-1] = (t, inside + str(x))
sys.stdout.reconfigure(encoding='utf-8')
for change in json.loads(sys.stdin.read()):
    day = json.loads((src / 'day.json').read_text(encoding='utf-8'))
    for n, slide, field, value in change:
        next(f for f in day['lessons'][n]['files'] if f['slide'] == slide)[field] = value
    try:
        p.check_files(lessons, day, src / 'practice', book)
        print('ПРИНЯТО')
    except p.BuildError as x:
        print(x)
'''
        cases = (([], r'^ПРИНЯТО$'), ([['2', 's08', 'sheet', 'Шаг 2'], ['2', 's10', 'sheet', 'Шаг 1']], r'слайд s08: лист «Шаг 2» на этом слайде не назван; .*слайд s10: лист «Шаг 1»'),
                 ([['2', 's08', 'slide', 's09']], r'слайд s09: лист «Шаг 1» на этом слайде не назван'),
                 ([['2', 's08', 'names', ['package-lock.json']], ['2', 's10', 'names', ['demo/node_modules/semver/package.json']]], r'слайд s08: .*не названы package-lock\.json; .*слайд s10: .*не названы demo/node_modules/semver/package\.json$'),
                 ([['2', 's10', 'names', ['demo/node_modules/semver/package.json']]], r'^[^;]*слайд s10: .*не названы demo/node_modules/semver/package\.json$'),
                 ([['2', 's10', 'short', {'slide': 's11', 't': 'Раздать.'}]], r'слайд s10 пропускают, .* это s09, а записан s11$'), ([['2', 's08', 'short', {'slide': 's06', 't': 'Раздать.'}]], r'это s07, а записан s06$'), ([['1', 's14', 'names', ['pravka-1.json']]], r'слайд s14: ни на слайде, ни в задании тетради не названы pravka-1\.json$'),
                 ([['1', 's19', 'names', ['bom.json', 'schema_check.py']]], r'не названы schema_check\.py$'), ([['4', 's33', 'names', ['catalog-a.json']]], r'слайд s33: .*не названы catalog-a\.json$'),
                 ([['3', 's25', 'names', ['licenses.py']]], r'слайд s25: .*не названы licenses\.py$'))
        path = self.root / 'drive.py'
        path.write_text('import sys\nfrom pathlib import Path\nroot = Path(sys.argv[1])\nsys.path.insert(0, str(root / "_build"))\n' + code, encoding='utf-8')
        r = subprocess.run([sys.executable, '-X', 'utf8', '-B', str(path), str(self.root / 'lesson')], input=json.dumps([c for c, _ in cases]), capture_output=True, encoding='utf-8')
        self.assertEqual(r.returncode, 0, r.stderr)
        for (change, why), line in zip(cases, r.stdout.splitlines(), strict=True):
            with self.subTest(change):
                self.assertRegex(line, why)

    def test_short_variant_is_complete(self):
        """Вариант на 45 минут: обещанный лист выдают на одном из его слайдов, своя речь – только у его слайдов."""
        day = lambda make: lambda d: make(d['lessons']['1'])
        for make, why in ((lambda x: x['files'][0].pop('short'), 'лист «Шаг 1» обещан, а слайда kod в нём нет'), (lambda x: x['files'][0]['short'].update(slide='rabota'), "слайда 'rabota' в нём нет"),
                          (lambda x: x['files'][0]['short'].update(t=' '), 'поле short – это slide и t'), (lambda x: x['files'][0].update(short='put'), 'поле short – это slide и t'), (lambda x: x['files'][0]['short'].update(note='а'), 'поле short – это slide и t'),
                          (lambda x: (x['late'].update(slides=[3], min=4), x['short'].update(slides=[2]), x['files'][0]['short'].update(slide='kod'), x['short'].pop('say')), 'слайд kod в нём есть, вторая карточка не нужна'),
                          (lambda x: x['short'].update(say={'kod': ['Речь.']}), "речь записана к слайду 'kod', а его в варианте нет"), (lambda x: x['short'].update(say={'put': []}), 'непустой список абзацев речи'), (lambda x: x['short'].update(say={'put': 'Речь.'}), 'непустой список абзацев речи'),
                          (lambda x: x['short'].update(say=['Речь.']), 'непустой список абзацев речи')):
            with self.subTest(why):
                self.refuse_data('day.json', day(make), why)

    def test_files_of_the_day_are_checked(self):
        one = lambda **k: lambda d: d['lessons']['1']['files'][0].update(k)
        for make, why in ((lambda d: d['lessons']['1'].pop('files'), 'нужен непустой список files'), (lambda d: d['lessons']['1'].update(files=[]), 'нужен непустой список files'), (one(slide='net'), "нет слайда 'net'"), (one(names=['net.json']), 'нет файла lab/net.json'), (one(folder='net'), 'нет файла net/bom.json'),
                          (one(sheet='Шаг 9'), 'в тетради нет листа «Шаг 9»'), (one(names=[]), 'names – непустой список'), (one(t=''), 'непустые строки'), (one(note='а'), 'нужны поля'), (lambda d: d['lessons']['1']['files'].append(dict(d['lessons']['1']['files'][0])), 'слайд kod уже описан')):
            with self.subTest(why):
                self.refuse_data('day.json', make, why)

    def test_kit_matches_the_tasks(self):
        """У задания на слайде есть лист в тетради и ответ в плане; текст раздатки вне заголовков не теряется."""
        for name, a, b, why in (('workbook', '<h3>Задание 1. Таблица связей</h3>', '<h3>Таблица связей</h3>', 'workbook.html, раздел lesson-1: нет подзаголовков «Задание 1.'), ('teacher-plan', '<h3>Задание 1. Таблица связей. Ответ</h3>', '<h3>Задание 10. Таблица связей. Ответ</h3>', 'teacher-plan.html, раздел lesson-1: нет подзаголовков «Задание 1.'),
                                ('teacher-plan', '<p>Десять минут: шесть на разбор ведомости, четыре на задание.</p>', '', 'нет хода занятия'), ('teacher-plan', '<h2>Занятие 1</h2>', '<p>Потерянный абзац.</p><h2>Занятие 1</h2>', 'текст до заголовка h2')):
            with self.subTest(why):
                path = self.src / f'kit/{name}.html'
                keep = read(path)
                self.edit(path, a, b)
                self.stop(3, why)
                path.write_text(keep, encoding='utf-8', newline='\n')
        self.refuse(lambda d: d['slides'][2].update(title='Составьте таблицу связей'), 3, 'нет подзаголовков «Задание 0.')

    def test_common_prompter_is_rebuilt_after_its_data(self):
        """Вопросы, нормы и «Практика» меняют страницы, но не презентации и не раздатки с Word."""
        self.ready()
        code, said = self.drive('engine.write_record(root, {step: (engine.sums(root, s[2]), {f: engine.digest(root / f) for f in s[3]}) for step, s in engine.STEPS.items()})')
        self.assertEqual(code, 0, said)
        code, said = self.drive("print('files/prompter-all.html' in engine.STEPS['архивы'][2])")          # страницу без сети кладут в архив преподавателя: сменилась она – архив собирают заново
        self.assertEqual(said.strip().splitlines()[-1], 'True')
        for name, steps in (('qa.json', {'страницы', 'архивы'}), ('norms.json', {'страницы', 'архивы'}), ('norm-texts.json', {'страницы', 'архивы'}), ('practice/lab/check.py', {'страницы', 'раздатки', 'архивы'})):
            with self.subTest(name):
                path = self.src / name
                keep = path.read_bytes()
                path.write_bytes(keep + b'\n')
                code, said = tool(self.root / 'lesson/_build/lesson-all.py', '--check')
                self.assertEqual(code, 1, said)
                self.assertEqual({m[1] for m in re.finditer(rf'УСТАРЕЛО: ([^:]+): после сборки изменился \S*{path.name}', said)}, steps, said)
                path.write_bytes(keep)

    STUBS = '''
def fake(names):
    def action(root):
        for n in names:
            engine.save(root / n, f'{n}: новая редакция'.encode())
    return action
for step in ('слайды PDF', 'презентации', 'раздатки'):
    before, _, patterns, files = engine.STEPS[step]
    engine.STEPS[step] = (before, fake(files), patterns, files)
'''

    def fresh(self):
        """Всё собрано и записано; шаги с Word и PowerPoint дальше подменяет STUBS."""
        files = self.ready()
        code, said = self.drive('engine.write_record(root, {step: (engine.sums(root, s[2]), {f: engine.digest(root / f) for f in s[3]}) for step, s in engine.STEPS.items()})')
        self.assertEqual(code, 0, said)
        return files

    def test_teacher_archive_is_fresh_after_one_pass(self):
        """Правка вопроса, выписки или значка сайта: после одной сборки в архиве преподавателя тот же суфлёр, что в files/."""
        files = self.fresh()
        self.data('qa.json', lambda d: d[0].update(short='Ответ новой редакции.'))
        for change, word in ((lambda: None, 'Ответ новой редакции.'), (lambda: self.data('norms.json', lambda d: d[0].update(note='Пояснение новой редакции.')), 'Пояснение новой редакции.'),
                             (lambda: self.edit(self.root / '_build/build-library.py', 'ICON =', "ICON = 'data:,new' or"), 'data:,new')):
            change()
            code, said = self.drive(self.STUBS + 'sys.exit(engine.main([]))')
            self.assertEqual(code, 0, said)
            with zipfile.ZipFile(files / 'teacher.zip') as z:
                inside = z.read('Суфлёр/Все занятия.html').decode()
            self.assertIn(word, inside.replace('\u00a0', ' '))
            self.assertEqual(inside, read(files / 'prompter-all.html'))

    def test_bad_data_stops_the_build_before_the_first_file(self):
        """Тетрадь изменили, а в данных ошибка: отказ приходит до первой записи, ни один готовый файл и запись о сборке не меняются."""
        self.fresh()
        self.edit(self.src / 'kit/workbook.html', 'Здесь исходные данные и место для ответа.', 'Здесь условия и место для ответа.')
        ready = lambda: {p.relative_to(self.root).as_posix(): p.read_bytes() for p in (*(self.root / 'lesson/files').iterdir(), *(self.root / 'lesson').glob('*.html'), self.root / 'lesson/_build/files.json')}
        before = ready()
        self.assertGreater(len(before), 15)
        long = 'Очень длинный заголовок слайда, который не помещается ни в две, ни в три строки, ' * 4
        for name, make, why in (('qa.json', lambda d: d[0].update(short=''), 'пустое поле short'), ('norms.json', lambda d: d[0].update(p='п. 5.16.1.2'), 'пункта 5.16.1.2 нет'), ('day.json', lambda d: d['lessons']['1']['late'].update(min=4), 'написано 4 мин'),
                                ('lessons/lesson-1.json', lambda d: d['slides'][0].update(title=long), 'заголовок не помещается'), ('kit/blanks.html', '</table>', 'в строках разное число ячеек')):
            with self.subTest(name):
                keep = read(self.src / name)
                if callable(make):
                    self.data(name, make)
                else:
                    self.edit(self.src / name, make, make + '<table class="t"><thead><tr><th>Кто</th><th>Когда</th></tr></thead><tbody><tr><td>Один столбец</td></tr></tbody></table>')
                code, said = self.drive(self.STUBS + 'sys.exit(engine.main([]))')
                self.assertEqual(code, 3, said)
                self.assertIn(why, said)
                self.assertIn('готовые файлы не тронуты', said)
                self.assertEqual({k for k, v in ready().items() if before.get(k) != v}, set())
                self.assertEqual(set(ready()), set(before))
                (self.src / name).write_text(keep, encoding='utf-8')
        code, said = self.drive(self.STUBS + 'sys.exit(engine.main([]))')                  # те же правки без ошибок проходят
        self.assertEqual(code, 0, said)
        self.assertNotEqual(ready()['lesson/files/workbook.docx'], before['lesson/files/workbook.docx'])

    def test_slides_pdf(self):
        """PDF слайдов: лист на слайд, свои свойства, фон ровный – линейка фона в PDF ложится полосами поверх строк."""
        import pymupdf
        code, said = tool(self.root / 'lesson/_build/lesson-media.py')
        self.assertEqual(code, 0, said)
        with pymupdf.open(self.root / 'lesson/files/slides-1.pdf') as doc:
            self.assertEqual((len(doc), doc.metadata['subject']), (3, 'Композиционный анализ программного обеспечения'))
            for page in doc:
                shot = page.get_pixmap(dpi=96)
                self.assertEqual(len({shot.pixel(6, y) for y in range(8, shot.height - 8)}), 1, f'лист {page.number + 1}: поле слева не одного цвета')

    def test_docs(self):
        """DOCX из раздатки: три файла, раздел занятия с новой страницы, ссылки на справочник, автор вместо имени учётной записи."""
        from docx import Document
        self.edit(self.src / 'kit/workbook.html', '<ref s="П02"', '<ref s="04 Инструменты/Syft"></ref> <ref s="П02"')      # заметка по пути, как на слайдах: сборщик страниц такую ссылку принимает, значит, и документы должны
        code, said = tool(self.root / 'lesson/_build/lesson-docs.py', '--no-office')
        self.assertEqual(code, 0, said)
        files = self.root / 'lesson/files'
        self.assertEqual(sorted(p.name for p in files.glob('*.docx')), ['blanks.docx', 'teacher-plan.docx', 'workbook.docx'])
        doc = Document(str(files / 'workbook.docx'))
        head = next(p for p in doc.paragraphs if p.text.startswith('Занятие 1.'))
        self.assertTrue(head.paragraph_format.page_break_before)
        self.assertEqual((doc.core_properties.author, doc.core_properties.last_modified_by), ('Виталий Пиков', 'Виталий Пиков'))
        code = [p.text for p in doc.paragraphs if p.style.name == 'Код']
        self.assertEqual(code[0], read(self.src / 'practice/lab/check.py').strip('\n'))
        lead = {p.text: p.paragraph_format.keep_with_next for p in doc.paragraphs}
        self.assertTrue(lead['Скрипт check.py целиком:'])                         # подводка остаётся на одном листе с листингом и с рисунком
        self.assertTrue(lead['Связи из\u00a0этого файла на\u00a0рисунке:'])
        self.assertFalse(any(p.paragraph_format.keep_with_next for p in doc.paragraphs if p.style.name == 'Код'))
        self.assertEqual([[c.text.replace('\u00a0', ' ') for c in t.rows[0].cells] for t in doc.tables], [['Кто', 'От кого зависит', 'Поле']])
        self.assertEqual([p.text.replace('\u00a0', ' ') for p in doc.paragraphs if p.style.name == 'Heading 1'], ['Как пользоваться тетрадью', 'Занятие 1. Таблица связей', 'Источники'])
        low = Document(str(files / 'blanks.docx')).tables[0].rows[-1]
        self.assertEqual((round(low.height.mm), round(doc.tables[0].rows[-1].height.mm)), (9, 16))
        self.assertEqual(len(doc.inline_shapes), 1)
        self.assertEqual(doc.inline_shapes[0]._inline.docPr.get('descr'), 'Приложение зависит от двух библиотек')
        self.assertTrue(any(r.style.name == 'Код в строке' and r.text == 'check.py' for p in doc.paragraphs for r in p.runs))
        self.assertEqual(str(doc.styles['Heading 1'].font.color.rgb), '0A5F73')
        links = {r.target_ref for r in doc.part.rels.values() if r.is_external}
        page = next(x['href'] for x in json.loads(read(SITE / '_build/library-index.json')) if x['path'].startswith('03 Практикум/П02.'))
        self.assertIn(f'https://kapo.pikov.expert/library/{page}', links)
        page = next(x['href'] for x in json.loads(read(SITE / '_build/library-index.json')) if x['path'] == '04 Инструменты/Syft.md')
        self.assertIn(f'https://kapo.pikov.expert/library/{page}', links)
        self.assertTrue(any(re.search(r'Проверено.\d\d\.\d\d\.20\d\d$', p.text) for p in doc.paragraphs))
        (self.src / 'kit/blanks.html').unlink()
        keep = (files / 'workbook.docx').read_bytes()
        code, said = tool(self.root / 'lesson/_build/lesson-docs.py', '--no-office')
        self.assertEqual(code, 3, said)
        self.assertIn('blanks.html', said)
        self.assertEqual((files / 'workbook.docx').read_bytes(), keep, 'при отказе готовые файлы не меняются')

    def test_docs_tables(self):
        """Таблицы раздатки: справочная до 13 строк остаётся на одном листе, слова в узких столбцах не рвутся, ширину отдают поля для ответа."""
        from docx import Document
        from docx.shared import Mm
        path = self.src / 'kit/teacher-plan.html'
        table = lambda head, rows: '<table class="t"><thead><tr>' + ''.join(f'<th>{x}</th>' for x in head) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td>{x}</td>' for x in r) + '</tr>' for r in rows) + '</tbody></table>'
        long = 'слово ' * 40
        tables = [table(('Что', 'Как'), [('Раз', 'Два')] * n) for n in (13, 14)] + [
            table(('Минуты', 'Слайды', 'Что делать'), [('0–15', '1–7', long)]),
            table(('Средство', 'Ключ сравнения', 'Верно', 'Лишнее', 'Пропущено', 'Точность', 'Полнота'), [('Средство 1', 'Имя и версия', '', '', '', '', '')]),
            table(('Описание', 'Идентификаторы', 'Ответ'), [(long, 'а', '')]),
            table(('Идентификатор',) * 8, [('а',) * 8])]
        path.write_text(read(path).replace('</section>', '<p>Таблицы.</p>'.join(['', *tables]) + '<pre class="own">код</pre><pre class="own">' + 'а' * 100 + '</pre></section>'), encoding='utf-8')
        code, said = tool(self.root / 'lesson/_build/lesson-docs.py', '--no-office')
        self.assertEqual(code, 0, said)
        doc = Document(str(self.root / 'lesson/files/teacher-plan.docx'))
        whole, long_one, plan, count, some, tight = doc.tables[-6:]
        held = lambda t: [all(p.paragraph_format.keep_with_next for c in r.cells for p in c.paragraphs) for r in t.rows]
        self.assertEqual(held(whole), [True] * 13 + [False])
        self.assertFalse(all(held(long_one)[:-1]))
        self.assertEqual(count.rows[1].cells[0].paragraphs[0].paragraph_format.keep_with_next, None)      # таблица для ответов переходит на следующий лист
        wide = lambda t: [c.width / Mm(1) for c in t.rows[0].cells]
        self.assertGreaterEqual(wide(plan)[1], 16.5)                          # «Слайды» целиком
        self.assertGreaterEqual(wide(count)[1], 22.5)                         # «сравнения» целиком
        self.assertGreaterEqual(min(wide(count)[2:]), 18)
        self.assertGreaterEqual(wide(some)[1], 32.5)                          # «Идентификаторы» целиком
        self.assertLess(max(wide(tight)) - min(wide(tight)), 0.5)             # свободного места нет, столбцы остаются как у движка
        for t in (plan, count, some, tight):
            self.assertAlmostEqual(sum(wide(t)), sum(wide(whole)), delta=1)
        size = next(p.runs[0].font.size.pt for p in doc.paragraphs if p.text == 'а' * 100)
        self.assertLessEqual(100 * size * .55, 160 * 72 / 25.4)               # строка кода входит между рамкой и отступами по 4 мм
        self.assertGreater(size, 7)
        self.assertEqual(len(doc.styles['Код'].element.pPr.find('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}pBdr')), 4)

    def test_answer_fields_give_width(self):
        """Недостающую ширину отдают поля для ответа. Столбец с условием не сужается, даже если в нём есть запас, а поле остаётся не уже 18 мм."""
        own = builder('lesson-docs')
        heads, blank = ('Описание', 'Идентификаторы', 'Ответ', 'Да'), (False, False, True, True)
        texts = [('слово ' * 60, 'а', '', '')]
        was, now = own.engine_widths(heads, texts, blank), own.Reader.widths(heads, texts, blank)
        self.assertLess(was[1], 32.5)
        self.assertGreaterEqual(now[1], 32.5)
        self.assertAlmostEqual(now[0], was[0], delta=.01)
        self.assertGreaterEqual(min(now[2:]), min(18, *was[2:]) - .01)
        self.assertAlmostEqual(sum(now), sum(was), delta=.01)
        now = own.Reader.widths(('Идентификатор',) * 3 + ('Да',) * 4, [('Идентификаторы',) * 3 + ('',) * 4], (False,) * 3 + (True,) * 4)      # запаса на всех не хватает
        self.assertEqual([round(x, 2) for x in now], [32.0] * 3 + [18.0] * 4)

    def test_code_stays_in_its_frame(self):
        """Строка кода на слайде презентации не переносится: кегль подобран по самой длинной, слишком длинная – отказ."""
        own = builder('lesson-pptx')
        e = own.engine

        class Fake(e.Slide):
            def __init__(self, code):
                self.s, self.where, self.boxes = {'code': code, 'note': 'Вывод'}, 'слайд', []

            title = strip = lambda self, *a: None
            add = lambda self, make, name, x, y, w, h, body, **k: self.boxes.append((w, h, body))
        for length, size in ((20, 18), (83, 18), (84, 17), (90, 16), (107, 14)):
            slide = Fake('а' * length + '\n' + 'b')
            slide.code()
            (w, h, body), = slide.boxes
            self.assertEqual({int(x) / 100 for x in re.findall(r'sz="(\d+)"', body)}, {size}, length)
            self.assertLessEqual(length * size * .55, w - 36)
            self.assertGreaterEqual(h, 2 * size * e.LINE + 28)
        with self.assertRaisesRegex(own.BuildError, 'строка кода из 108 знаков не помещается'):
            Fake('а' * 108).code()
        rows = int((e.BOTTOM - e.TOP - 28) // (14 * e.LINE)) + 1           # на строку больше, чем входит даже кеглем 14
        with self.assertRaisesRegex(own.BuildError, 'код не помещается'):
            slide = Fake('\n'.join('а' * rows))
            slide.s['note'] = None
            slide.code()

    def test_code_is_copied_as_is(self):
        """Код из рамки презентации копируется в редактор: пробелы обычные, строки и отступы те же, что в справочнике, и сами не переносятся."""
        from pptx import Presentation
        code, said = tool(self.root / 'lesson/_build/lesson-pptx.py', '1', '--no-office')
        self.assertEqual(code, 0, said)
        source = next(s['code'] for s in json.loads(read(self.file))['slides'] if s['kind'] == 'code')
        slide = Presentation(self.root / 'lesson/files/lesson-1.pptx').slides[1]
        frame = next(x for x in slide.shapes if x.name == 'Фрагмент файла').text_frame
        self.assertEqual(frame.text.split('\n'), source.rstrip('\n').split('\n'))
        self.assertIn('      "ref": "app",', frame.text)
        self.assertIs(frame.word_wrap, False)
        text = read(self.src / 'practice/calc/calc.py')
        at = text.index('\n\n')
        piece = text[text.rfind('\n', 0, at) + 1:].split('\n')[:3]          # пустая строка внутри фрагмента
        self.assertEqual(piece[1], '')
        self.change(lambda d: d['slides'][1].update({'from': 'М05 практика', 'code': '\n'.join(piece), 'mark': []}))
        code, said = tool(self.root / 'lesson/_build/lesson-pptx.py', '1', '--no-office')
        self.assertEqual(code, 0, said)
        frame = next(x for x in Presentation(self.root / 'lesson/files/lesson-1.pptx').slides[1].shapes if x.name == 'Фрагмент файла').text_frame
        self.assertEqual([p.text for p in frame.paragraphs], piece)

    def test_circles_are_not_cut(self):
        """Окружность у края рисунка целиком попадает на картинку презентации."""
        from PIL import Image
        own = builder('lesson-pptx')
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1152 400" data-cut="400"><circle class="c-database" cx="190" cy="200" r="178" stroke-width="2"/>'
               '<text class="t-primary" x="190" y="200" font-size="40" font-weight="700" text-anchor="middle">C</text><g class="node"><rect class="c-external" x="640" y="100" width="500" height="160" rx="5" stroke-width="2"/></g></svg>')
        keep, own.context = own.context, lambda: type('Ctx', (), {'art': lambda self, name, where: ({'alt': 'Круг'}, svg)})()
        try:
            with own.Pictures() as pictures:
                png, (w, h), _ = pictures.get('circle', (864, 370), 'слайд')
        finally:
            own.context = keep
        self.assertAlmostEqual(w / h, 1128 / 356, delta=.12)              # от левого края круга до правого края рамки, по высоте круг целиком
        shot = Image.open(io.BytesIO(png)).convert('RGB')
        self.assertEqual(len({shot.getpixel((x, 0)) for x in range(shot.width)}), 1, 'верх круга срезан')

    def test_letters_are_not_merged(self):
        """Шрифты сайта сливают «--» и «<=» в один знак: в командах это другой текст."""
        page = read(self.root / 'lesson/assets/lesson.css')
        self.assertRegex(page, r'\.slide \*,[^{]*\bpre,code\{font-variant-ligatures:none!important\}')

    def test_engine_is_untouched(self):
        pairs = [(SITE / 'lesson/_build' / n, ENGINE / '_build' / n) for n in ('core.py', 'slides.py', 'schemes.py', 'make_pptx.py', 'make_docs.py', 'make_media.py', 'make_all.py', 'office.py', 'office.ps1')]
        pairs += [(SITE / 'lesson/assets' / n, ENGINE / 'assets' / n) for n in ('deck.js', 'deck.css', 'prompter.js', 'prompter.css')]
        for ours, theirs in pairs:
            self.assertEqual(ours.read_bytes().replace(b'\r\n', b'\n'), theirs.read_bytes().replace(b'\r\n', b'\n'), f'{ours.name}: копия движка разошлась с образцом')


if __name__ == '__main__':
    unittest.main(argv=[sys.argv[0], *(a for a in sys.argv[1:] if not Path(a).is_dir())], verbosity=1)
