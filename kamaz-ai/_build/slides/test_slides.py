# -*- coding: utf-8 -*-
"""Тесты сборщика слайдов на своей маленькой колоде во временной папке: python -m unittest test_slides
Нужны Calibri и Consolas (как и сборке) и Chromium из Playwright; запуск только без channel.
"""
import datetime, json, os, pathlib, re, shutil, subprocess, sys, tempfile, unittest, zipfile
from PIL import Image
import build_all
import engine
import props
HERE = os.path.dirname(os.path.abspath(__file__))
NB = '\u00a0'

SCHEME = {'gap_x': 1, 'heads': [['red', 'Слева'], ['teal', 'Справа']], 'rows': [
    {'head': 'Без проверки', 'tone': 'red', 'nodes': [{'id': 'a', 'label': 'Запрос', 'sub': 'данные', 'tone': 'orange'}, {'id': 'b', 'label': 'Ответ', 'sub': 'черновик', 'tone': 'teal'}]},
    {'nodes': [{'legend': [['orange', 'инженер']]}, {'id': 'c', 'cap': 'Инженер', 'label': 'Проверка', 'sub': 'по ТЗ', 'tone': 'red'}]}],
    'edges': [{'from': 'a', 'to': 'b', 'label': 'вызов'}, {'from': 'b', 'to': 'a', 'tone': 'red'}, {'from': 'b', 'to': 'c'}, {'from': 'c', 'to': 'b'},
              {'from': 'a', 'to': 'c', 'route': 'corner', 'label': 'сразу'},
              {'from': 'c', 'to': 'a', 'route': 'under', 'label': 'заново'}]}
DECK = {'file': 'k', 'title': 'Колода', 'footer': 'низ', 'slides': [
    {'kind': 'bullets', 'title': 'Формула', 'items': ['Сечение S_{min} = 1,75 мм²', 'Верных ответов 45–63 %']},
    {'kind': 'image', 'title': 'Схема картинкой', 'src': '../08-Схемы/s1.png'},
    {'kind': 'image', 'title': 'Схема фигурами', 'src': '../08-Схемы/s1.png'},
    {'kind': 'table', 'title': 'Таблица', 'head': ['Сервис', 'Что сказано'],
     'rows': [[f'Сервис {i}', 'Файлы DOCX, PDF и TXT, запрос до 10 000 знаков, данные хранятся в России, отказ от обучения в настройках'] for i in range(1, 10)]},
    {'kind': 'bullets', 'title': 'Много текста', 'items': ['Модель пишет программу, считает интерпретатор – точнее, чем рассуждение, а итог проверяет инженер в утверждённой расчётной программе'] * 5}]}


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix='slides-test-')
        cls.addClassCleanup(shutil.rmtree, cls.tmp)
        t = cls.tmp
        cls.day = os.path.join(t, 'День-04-учебный')
        for d in ('02-Слайды', '08-Схемы'):
            os.makedirs(os.path.join(cls.day, d))
        for d in ('decks', 'viz', '_work/d41'):
            os.makedirs(os.path.join(t, d))
        Image.new('RGB', (900, 400), 'white').save(os.path.join(cls.day, '08-Схемы', 's1.png'))
        open(os.path.join(cls.day, '08-Схемы', 's1.html'), 'w').close()
        shutil.copy(os.path.join(HERE, 'check.py'), t)
        cls.viz = {'1': {'stats': [{'v': '45–63 %', 'l': 'задач модели решили верно'}]}, '3': {'scheme': cls.put('s.scheme.json', SCHEME)}}
        cls.html = os.path.join(t, '_work', 'd41', 'k.html')
        cls.scene_path = os.path.join(t, '_work', 'd41', 'k.scene.json')
        cls.scene = engine.build(cls.put('decks/deck_41.json', DECK), cls.put('viz/deck_41.json', cls.viz), cls.day, cls.html, cls.scene_path)

    @classmethod
    def put(cls, name, obj):
        p = os.path.join(cls.tmp, name)
        with open(p, 'w', encoding='utf-8') as f:
            json.dump(obj, f, ensure_ascii=False)
        return p


class Runs(unittest.TestCase):
    def test_subscript(self):
        self.assertEqual(engine.runs_of('S_{min} = 2'), [
            {'text': 'S', 'b': False, 'm': False}, {'text': 'min', 'b': False, 'm': False, 'sub': True}, {'text': ' = 2', 'b': False, 'm': False}])
        self.assertEqual(engine.plain('**t_{до}** и `код`'), 'tдо и код')

    def test_code_keeps_braces(self):
        self.assertEqual(engine.runs_of('`a_{b}`'), [{'text': 'a_{b}', 'b': False, 'm': True}])


class Scene(Base):
    def test_html_subscript_and_link(self):
        h = pathlib.Path(self.html).read_text(encoding='utf-8')
        self.assertIn('S<sub>min</sub>', h)
        self.assertEqual(h.count('<a href="../08-Схемы/s1.html" target="_blank" rel="noopener">Открыть интерактивную схему</a>'), 2)
        self.assertNotIn('Интерактивная версия', h)

    def test_no_interactive_file_stops_build(self):
        els = []
        ctx = {'slides_dir': os.path.join(self.day, '02-Слайды'), 'day': 4}
        with self.assertRaisesRegex(SystemExit, r'нет интерактивной схемы 08-Схемы/net\.html'):
            engine.scheme_link(els, '../08-Схемы/net.png', ctx, 5)
        engine.scheme_link(els, '../08-Схемы/s1.png', ctx, 5)
        self.assertEqual(els[1]['paras'][0][0]['url'], 'https://kamaz-ai.pikov.expert/materials/day-04/diagrams/s1.html')

    def test_scheme_arrows(self):
        heads = [(e['head'], round(e['y1'], 2) == round(e['y2'], 2)) for e in self.scene[2]['els'] if e['t'] == 'line']
        self.assertEqual(heads, [('end', True), ('begin', True), ('end', False), ('begin', False), (None, False), ('end', True),
                                 (None, False), (None, True), ('begin', False)])
        for e in self.scene[2]['els']:
            if e['t'] == 'line':
                self.assertLessEqual((e['x1'], e['y1']), (e['x2'], e['y2']))

    def test_html_arrow_points_at_target(self):
        def tip(x1, y1, x2, y2, head):
            h = engine.h_el({'t': 'line', 'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2, 'color': 'red', 'width': 1, 'dash': False, 'head': head}, set())
            pts = re.search(r'<polygon points="([^"]+)"', h)[1].split()
            return pts[0], pts[1]
        self.assertEqual(tip(1, 1, 2, 1, 'end'), ('192.0,96.0', '179.0,89.5'))
        self.assertEqual(tip(1, 1, 2, 1, 'begin'), ('96.0,96.0', '109.0,89.5'))
        self.assertEqual(tip(1, 1, 1, 2, 'end'), ('96.0,192.0', '89.5,179.0'))
        self.assertEqual(tip(1, 1, 1, 2, 'begin'), ('96.0,96.0', '89.5,109.0'))

    def test_legend_has_colour_sample(self):
        self.assertEqual([e['fill'] for e in self.scene[2]['els'] if e['t'] == 'rect' and e['w'] < 1], ['orange_t'])

    def test_scheme_text_is_large_and_inside(self):
        texts = [e for e in self.scene[2]['els'] if e['t'] == 'text' and e['origin'] == 'diagram']
        self.assertEqual(sorted(e['paras'][0][0]['text'] for e in texts),
                         sorted(['Запрос', 'данные', 'Ответ', 'черновик', 'инженер', 'Инженер', 'Проверка', 'по ТЗ', 'вызов', 'сразу', 'заново', 'Слева', 'Справа', 'Без проверки']))
        for e in texts:
            self.assertGreaterEqual(e['pt'], 14)
            self.assertLessEqual(e['x'] + e['w'], 12.74)
        nodes = [e for e in self.scene[2]['els'] if e['t'] == 'rect' and e['w'] > 1]
        self.assertEqual(len(nodes), 3)
        inside = lambda e, n: n['x'] <= e['x'] and e['x'] + e['w'] <= n['x'] + n['w'] and n['y'] <= e['y'] and e['y'] + e['h'] <= n['y'] + n['h']
        self.assertEqual([sum(inside(e, n) for e in texts) for n in nodes], [2, 2, 3])

    def test_tree_slide_has_link(self):
        ctx = {'slides_dir': os.path.join(self.day, '02-Слайды'), 'day': 4, 'img_dir': self.tmp, 'topic_icon': 'cpu'}
        sl = engine.build_slide(DECK['slides'][1], {'tree': 'img_variants/d5-pasport.tree.json'}, ctx)
        self.assertEqual([r['href'] for e in sl['els'] if e['t'] == 'text' for p in e['paras'] for r in p if 'href' in r], ['../08-Схемы/s1.html'])

    def test_scheme_that_does_not_fit_stops_build(self):
        big = {'rows': [{'nodes': [{'id': str(i), 'label': 'Очень длинная подпись узла схемы', 'sub': 'и длинное пояснение к нему', 'tone': 'teal'} for i in range(9)]}] * 6, 'edges': []}
        with self.assertRaisesRegex(SystemExit, 'схема не помещается: Очень длинная'):
            engine.lay_scheme([], big, 1.5, 6.4)


    def test_plain_picture(self):
        """Обычная иллюстрация: интерактивной версии у неё нет, пояснение остаётся под рисунком."""
        os.makedirs(os.path.join(self.day, '02-Слайды', 'img'), exist_ok=True)
        Image.new('RGB', (900, 400), 'white').save(os.path.join(self.day, '02-Слайды', 'img', 'p.png'))
        ctx = {'slides_dir': os.path.join(self.day, '02-Слайды'), 'day': 4, 'img_dir': self.tmp, 'topic_icon': 'cpu'}
        sl = engine.build_slide({'kind': 'image', 'title': 'Фото', 'src': 'img/p.png', 'note': 'Стенд ночью'}, {}, ctx)
        runs = [r for e in sl['els'] if e['t'] == 'text' for p in e['paras'] for r in p]
        self.assertEqual([r['text'] for r in runs if 'href' in r], [])
        note = next(e for e in sl['els'] if e['t'] == 'text' and e['paras'][0][0]['text'] == 'Стенд ночью')
        icon = next(e for e in sl['els'] if e['t'] == 'icon')
        picture = next(e for e in sl['els'] if e['t'] == 'image')
        self.assertTrue(icon['x'] < note['x'] and note['x'] + note['w'] <= 12.74 and note['y'] >= picture['y'] + picture['h'], (icon, note, picture))
        self.assertEqual([os.path.basename(e['src']) for e in sl['els'] if e['t'] == 'image'], ['p.png'])

    def test_unreadable_viz(self):
        """Файла оформления нет – колода собирается без него; файл не читается – остановка."""
        deck, out = os.path.join(self.tmp, 'decks', 'deck_41.json'), os.path.join(self.tmp, 'n')
        self.assertEqual(len(engine.build(deck, os.path.join(self.tmp, 'viz', 'нет.json'), self.day, out + '.html', out + '.json')), 5)
        with self.assertRaises(PermissionError):
            engine.build(deck, os.path.join(self.tmp, 'viz'), self.day, out + '.html', out + '.json')


class Clear(unittest.TestCase):
    def test_only_own_folder(self):
        """Скобки в имени папки – не шаблон: чистится она сама, а не соседняя с подходящим именем."""
        with tempfile.TemporaryDirectory() as t:
            for folder in ('d[41]', 'd4'):
                os.mkdir(os.path.join(t, folder))
                for f in ('pg-01.png', 'sheet-1.png', 'k.html', 'my-pg-1.png'):
                    open(os.path.join(t, folder, f), 'w').close()
            build_all.clear_pages(os.path.join(t, 'd[41]'))
            self.assertEqual([sorted(os.listdir(os.path.join(t, x))) for x in ('d[41]', 'd4')], [['k.html', 'my-pg-1.png'], ['k.html', 'my-pg-1.png', 'pg-01.png', 'sheet-1.png']])


class Check(Base):
    def run_check(self):
        r = subprocess.run([sys.executable, '-X', 'utf8', os.path.join(self.tmp, 'check.py'), '41'], capture_output=True, encoding='utf-8',
                           env={**os.environ, 'SLIDES_WORK': os.path.join(self.tmp, '_work')})
        return r.returncode, r.stdout + r.stderr

    def tamper(self, scene=None, viz=None):
        old = {p: pathlib.Path(p).read_text(encoding='utf-8') for p in (self.scene_path, os.path.join(self.tmp, 'viz', 'deck_41.json'))}
        for p, fn in zip(old, (scene, viz)):
            if fn:
                d = json.loads(old[p]); fn(d)
                with open(p, 'w', encoding='utf-8') as f:
                    json.dump(d, f, ensure_ascii=False)
        try:
            return self.run_check()
        finally:
            for p, t in old.items():
                with open(p, 'w', encoding='utf-8') as f:
                    f.write(t)

    @staticmethod
    def retext(slide, old, new):
        def fn(d):
            hit = [r for e in d['slides'][slide]['els'] if e['t'] == 'text' for p in e['paras'] for r in p if r['text'].replace(NB, ' ') == old]
            assert len(hit) == 1, (old, len(hit))
            hit[0]['text'] = new
        return fn

    def test_clean(self):
        code, out = self.run_check()
        self.assertEqual((code, out.strip().splitlines()), (0, ['41 проверено 5 слайдов', 'ОШИБОК 0']))

    def test_caption_number_must_be_on_slide(self):
        for cap, want in (('решено 5 из 9 задач', 'НЕТ В ТЕКСТЕ СЛАЙДА: 9'), ('решено 45 из 63 задач', None)):
            def viz(d, cap=cap): d['1']['stats'][0]['l'] = cap
            code, out = self.tamper(self.retext(0, 'задач модели решили верно', cap), viz)
            self.assertEqual(code, 1 if want else 0, out)
            self.assertIn(want or 'ОШИБОК 0', out)

    def test_other_text_is_still_checked(self):
        code, out = self.tamper(self.retext(0, 'задач модели решили верно', 'подпись не из viz'))
        self.assertEqual(code, 1); self.assertIn('НОВЫЙ ТЕКСТ (stat)', out)
        code, out = self.tamper(self.retext(0, '45–63 %', '40–63 %'))
        self.assertEqual(code, 1); self.assertIn('НОВЫЙ ТЕКСТ (stat): 40–63 %', out)

    def test_lost_scheme_label_and_link(self):
        code, out = self.tamper(self.retext(2, 'черновик', ''))
        self.assertEqual(code, 1); self.assertIn('ПОТЕРЯНА ПОДПИСЬ СХЕМЫ: черновик', out)

        def drop(d):
            for e in d['slides'][1]['els']:
                if e.get('origin') == 'link':
                    e['paras'][0][0]['href'] = '../08-Схемы/other.html'
        code, out = self.tamper(drop)
        self.assertEqual(code, 1); self.assertIn('НЕТ ССЫЛКИ НА ИНТЕРАКТИВНУЮ СХЕМУ: s1', out)

        def extra(d): d['slides'][0]['els'][2]['paras'] = [[{'text': 'Формула', 'href': 'x.html'}]]
        code, out = self.tamper(extra)
        self.assertEqual(code, 1); self.assertIn('ЛИШНЯЯ ССЫЛКА: x.html', out)

        def nodes(d): d['1']['stats'][0]['l'] = 'другая подпись'
        code, out = self.tamper(viz=nodes)
        self.assertEqual(code, 1); self.assertIn('НОВЫЙ ТЕКСТ (stat): задач модели решили верно', out)


class Pptx(Base):
    def test_subscript_link_arrows(self):
        out = os.path.join(self.tmp, 'k.pptx')
        r = subprocess.run(['node', os.path.join(HERE, 'build_pptx.js'), self.scene_path, out], capture_output=True, encoding='utf-8')
        self.assertEqual(r.returncode, 0, r.stderr)
        with zipfile.ZipFile(out) as z:
            s1, s3 = (z.read(f'ppt/slides/slide{n}.xml').decode('utf-8') for n in (1, 3))
            rel = z.read('ppt/slides/_rels/slide3.xml.rels').decode('utf-8')
        self.assertRegex(s1, r'baseline="-25000"[^>]*>(?:(?!</a:r>).)*<a:t>min</a:t>')
        self.assertEqual((s3.count('<a:tailEnd type="triangle"'), s3.count('<a:headEnd type="triangle"')), (3, 3))
        # первая стрелка схемы: от узла «Запрос» до узла «Ответ», размеры в EMU (914400 на дюйм)
        a = [e for e in self.scene[2]['els'] if e['t'] == 'line'][0]
        x, y, w, h = (int(n) for n in re.search(r'<a:off x="(\d+)" y="(\d+)"/><a:ext cx="(\d+)" cy="(\d+)"/></a:xfrm><a:prstGeom prst="line">', s3).groups())
        self.assertEqual((round(x / 9144), round(w / 9144), h < 2000), (round(a['x1'] * 100), 88, True))
        self.assertIn('Target="https://kamaz-ai.pikov.expert/materials/day-04/diagrams/s1.html"', rel)


class Props(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.tmp = t.name

    def run_props(self, *args):
        r = subprocess.run([sys.executable, '-X', 'utf8', props.__file__, *args], capture_output=True, encoding='utf-8')
        return r.returncode, r.stdout

    def test_command(self):
        good, bad = self.pptx(), os.path.join(self.tmp, 'б.pptx')
        self.assertEqual(self.run_props(good), (0, 'свойства.pptx свойства в порядке\n'))
        os.replace(self.pptx(author='python'), bad)
        good = self.pptx()
        self.assertEqual(self.run_props(bad, good), (1, 'б.pptx автор: python\nсвойства.pptx свойства в порядке\n'))
        self.assertEqual(self.run_props('--title', 'Т', good), (2, ''))

    def pptx(self, **kw):
        from pptx import Presentation
        p = Presentation()
        p.slides.add_slide(p.slide_layouts[6])
        c = p.core_properties
        c.author = c.last_modified_by = 'Виталий Пиков'
        c.title, c.created = 'Тема', datetime.datetime(2026, 12, 26)
        for k, v in kw.items():
            setattr(c, k, v)
        path = os.path.join(self.tmp, 'свойства.pptx')
        p.save(path)
        return path

    def test_office(self):
        path = self.pptx()
        self.assertEqual(props.problems(path), ['название программы: Microsoft Macintosh PowerPoint'])
        with zipfile.ZipFile(path) as z:
            before = {n: z.read(n) for n in z.namelist()}
        self.assertEqual(props.clean(path), [])
        with zipfile.ZipFile(path) as z:
            self.assertEqual({n for n in before if z.read(n) != before[n]}, {'docProps/app.xml'})
            self.assertEqual(z.namelist(), list(before))
        for field, value, want in [('author', 'python', 'автор: python'), ('last_modified_by', '', 'кто изменил: пусто'), ('title', '2026-11-16-Тема', 'название: 2026-11-16-Тема'),
                                   ('created', datetime.datetime(2013, 1, 27), 'дата создания: 2013-01-27T00:00:00Z')]:
            with self.subTest(field=field):
                self.assertEqual(props.clean(self.pptx(**{field: value})), [want])

    def test_date(self):
        now = datetime.datetime.now(datetime.timezone.utc)
        for text, want in ((now.strftime('%Y-%m-%dT%H:%M:%SZ'), True), ('2027-01-15T10:00:00Z', now >= datetime.datetime(2027, 1, 15, 10, tzinfo=datetime.timezone.utc)), ('2025-03-01T10:00:00Z', True),
                           ((now + datetime.timedelta(days=2)).strftime('%Y-%m-%dT%H:%M:%SZ'), False), ('2026-13-45T00:00:00Z', False), ('', False),
                           ('2013-01-27T00:00:00Z', False), ('2013-12-23T23:15:00Z', False)):
            with self.subTest(text):
                self.assertEqual(props.real_date(text), want)

    def test_pdf(self):
        import pymupdf
        path = os.path.join(self.tmp, 'свойства.pdf')
        d = pymupdf.open()
        d.new_page().insert_link({'kind': pymupdf.LINK_URI, 'from': pymupdf.Rect(9, 9, 50, 50), 'uri': 'https://pikov.expert/'})
        d.set_metadata({'title': '2026-11-16-Тема', 'creator': 'SomeMaker', 'producer': 'SomeMaker', 'creationDate': "D:20261226120000+01'00'"})
        d.set_xml_metadata('<x>SomeMaker</x>')
        d.save(path)
        self.assertEqual(props.problems(path), ['название программы: SomeMaker'] * 2 + ['остался блок XMP', 'автор: пусто', 'название: 2026-11-16-Тема'])
        self.assertEqual(props.clean(path), ['автор: пусто', 'название: 2026-11-16-Тема'])
        self.assertEqual(props.clean(path, 'День 1. Источники'), [])
        with open(path, 'rb') as f:
            self.assertNotIn(b'SomeMaker', f.read())
        with pymupdf.open(path) as d:
            self.assertEqual((d.metadata['title'], d.metadata['author'], d.metadata['creationDate']), ('День 1. Источники', 'Виталий Пиков', "D:20261226120000+01'00'"))
            self.assertEqual([x['uri'] for x in d[0].get_links()], ['https://pikov.expert/'])


class Page(Base):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        from playwright.sync_api import sync_playwright
        p = sync_playwright().start()
        cls.addClassCleanup(p.stop)
        cls.browser = p.chromium.launch()
        cls.addClassCleanup(cls.browser.close)
        cls.url = pathlib.Path(cls.html).as_uri()

    def page(self, hour=12, width=1280, height=772, saved=None, font=None):
        c = self.browser.new_context(viewport={'width': width, 'height': height}, timezone_id='UTC')
        self.addCleanup(c.close)
        pg = c.new_page()
        pg.clock.install(time=f'2030-05-10T{hour:02d}:00:00Z')
        if saved is not None:
            pg.add_init_script(f"if(!sessionStorage.x){{sessionStorage.x=1;localStorage.setItem('kamaz-theme-manual',{json.dumps(saved)})}}")
        if font:
            pg.add_init_script("document.addEventListener('DOMContentLoaded',function(){var s=document.createElement('style');"
                               f"s.textContent='.slide *{{font-family:{font}!important}}';document.head.appendChild(s)}})")
        pg.goto(self.url)
        return pg

    theme = staticmethod(lambda pg: pg.evaluate("document.documentElement.getAttribute('data-theme')"))

    def test_theme_by_hour_and_saved_choice(self):
        ms = 1000 * 3600
        noon = 1904644800000            # 2030-05-10 12:00 UTC
        self.assertEqual([self.theme(self.page(h)) for h in (6, 7, 19, 20)], ['dark', 'light', 'light', 'dark'])
        self.assertEqual(self.theme(self.page(saved=json.dumps({'theme': 'dark', 'until': noon + ms}))), 'dark')
        self.assertEqual(self.theme(self.page(saved=json.dumps({'theme': 'dark', 'until': noon - ms}))), 'light')
        self.assertEqual(self.theme(self.page(saved='{битое')), 'light')

    def test_theme_button_writes_shared_key(self):
        for hour, theme, until in ((12, 'dark', 1904673600000), (22, 'light', 1904713200000), (3, 'light', 1904626800000)):
            pg = self.page(hour)
            pg.click('#theme')
            self.assertEqual(self.theme(pg), theme)
            self.assertEqual(json.loads(pg.evaluate("localStorage.getItem('kamaz-theme-manual')")), {'theme': theme, 'until': until})

    def test_theme_follows_other_tab(self):
        pg = self.page()
        other = pg.context.new_page()
        other.goto(self.url)
        other.evaluate("localStorage.setItem('kamaz-theme-manual',JSON.stringify({theme:'dark',until:Date.now()*2}))")
        pg.wait_for_function("document.documentElement.getAttribute('data-theme')==='dark'")
        self.assertEqual(pg.text_content('#theme'), '☀')
        other.evaluate("localStorage.removeItem('kamaz-theme-manual')")
        pg.wait_for_function("document.documentElement.getAttribute('data-theme')==='light'")

    def test_space_on_button_does_one_thing(self):
        pg = self.page()
        pg.focus('#theme'); pg.keyboard.press(' ')
        self.assertEqual((self.theme(pg), pg.text_content('#cnt')), ('dark', '1 / 5'))
        pg.focus('#next'); pg.keyboard.press(' ')
        self.assertEqual(pg.text_content('#cnt'), '2 / 5')
        pg.evaluate('document.activeElement.blur()'); pg.keyboard.press(' ')
        self.assertEqual(pg.text_content('#cnt'), '3 / 5')
        pg.focus('#next'); pg.keyboard.press('ArrowLeft')
        self.assertEqual(pg.text_content('#cnt'), '2 / 5')

    def test_browser_shortcuts(self):
        """Alt и Ctrl со стрелкой – клавиши браузера, кадр не меняется."""
        pg = self.page()
        pg.keyboard.press('ArrowRight')
        for mod in ('altKey', 'ctrlKey', 'metaKey'):
            pg.evaluate("m=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',[m]:true,bubbles:true,cancelable:true}))", mod)
            self.assertEqual(pg.text_content('#cnt'), '2 / 5', mod)

    def fonts(self, pg, n):
        """Для слайда n: (кегль сейчас, кегль из сборки, на сколько пикселей экрана текст вышел за своё место)."""
        pg.evaluate("n=>{location.hash='#'+n}", n)
        pg.wait_for_function("n=>document.getElementById('cnt').textContent.startsWith(n+' ')", arg=n)
        return pg.evaluate("""()=>{var s=document.querySelector('.slide.on'),k=s.getBoundingClientRect().height/720,b=x=>x.getBoundingClientRect();
            return [...s.querySelectorAll('.tx,.tb')].map(x=>[parseFloat(x.style.fontSize),parseFloat(x.dataset.fs),
              x.matches('.tb')?b(x).bottom-b(s).top-x.dataset.bottom*k:b(x.lastElementChild).bottom-b(x.firstElementChild).top-b(x).height])}""")

    def test_wide_font_shrinks_only_when_needed(self):
        for n in range(1, 6):
            for now, was, over in self.fonts(self.page(), n):
                self.assertEqual(now, was)
                self.assertLess(over, 4)
        for n in (4, 5):
            got = self.fonts(self.page(font='Verdana'), n)
            self.assertTrue(any(now < was for now, was, _ in got), got)
            for now, was, over in got:
                self.assertLess(over, 4)
                self.assertGreater(now, was * 0.6)
            self.assertEqual(len({now for now, was, _ in got}), len({was for _, was, _ in got}))

    def test_phone(self):
        pg = self.page(width=390, height=844)
        self.assertTrue(pg.is_visible('.turn'))
        gap = pg.evaluate("document.querySelector('.turn').getBoundingClientRect().top-document.querySelector('.slide.on').getBoundingClientRect().bottom")
        self.assertTrue(0 < gap < 40, gap)
        for b in ('#prev', '#next', '#theme'):
            box = pg.locator(b).bounding_box()
            self.assertGreaterEqual(min(box['width'], box['height']), 44)
        self.assertFalse(self.page(width=844, height=390).is_visible('.turn'))
        self.assertFalse(self.page(width=600, height=320).is_visible('.turn'))
        self.assertFalse(self.page().is_visible('.turn'))

    def test_fullscreen_button(self):
        pg = self.page()
        self.assertTrue(pg.is_visible('#full'))
        pg.click('#full'); pg.wait_for_function("document.fullscreenElement&&document.getElementById('full').getAttribute('aria-label')==='Выйти из полного экрана'")
        c = self.browser.new_context(); self.addCleanup(c.close)
        off = c.new_page()
        off.add_init_script("Object.defineProperty(document,'fullscreenEnabled',{value:false})")
        off.goto(self.url)
        self.assertFalse(off.is_visible('#full'))

    def test_dark_theme_dims_only_pictures(self):
        pg = self.page(hour=22)
        self.assertEqual(pg.evaluate("[...document.querySelectorAll('.slide img')].map(x=>getComputedStyle(x).filter)"), ['brightness(0.86)'])
        self.assertEqual(self.page().evaluate("getComputedStyle(document.querySelector('.slide img')).filter"), 'none')


if __name__ == '__main__':
    unittest.main()
