"""Проверки главной страницы, чертежа, схем и страницы 404.

    python -X utf8 test_home.py

Браузерные проверки идут через Playwright (Chromium без окна) на встроенном сервере с заголовком CSP сайта.
Каждая проверка сначала находит ошибку в заведомо плохом образце.
"""
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
import zipfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urldefrag, urlsplit

from bs4 import BeautifulSoup

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SITE = 'https://kapo.pikov.expert/'
MINE = ('home.html', 'home-data.json', 'build-home.py', 'hero_svg.py', 'scheme_svg.py', 'shared.py', 'library-index.json', 'counts.json', 'diagrams/schemes.json')
# Чертёж: какие детали видит каждый источник и сколько их вместе с предыдущими.
SEES = {'manifest': ('2 из 10', '2 из 10', {1, 2}, 'Лаборатория проверки состава'), 'lock': ('4 из 10', '4 из 10', {1, 2, 3, 4}, 'П03'),
        'image': ('8 из 10', '8 из 10', {1, 2, 3, 4, 5, 6, 7, 8}, 'П38'), 'build': ('1 из 10', '9 из 10', {9}, 'П23'),
        'code': ('1 из 10', '10 из 10', {10}, 'П11'), 'all': ('10 из 10', '10 из 10', set(range(1, 11)), 'П36')}
SPEC = [('semver 7.3.7', 'уязвимость'), ('lodash 4.17.19', 'уязвимость'), ('lru-cache 6.0.0', 'известна'), ('yallist 4.0.0', 'известна'), ('node', 'известна'),
        ('openssl', 'известна'), ('zlib1g', 'известна'), ('libc6', 'известна'), ('libz.a', 'версия не установлена'), ('moment.min.js', 'вопрос по лицензии')]
CSP = ("default-src 'self'; base-uri 'self'; object-src 'none'; img-src 'self' data: https://mc.yandex.ru; script-src 'self' 'unsafe-inline' https://mc.yandex.ru; "
       "style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' https://mc.yandex.ru; form-action 'self'")
BANNED = {'длинное тире': '—', 'стрелка': '[→←⇒➜]', 'ФСТЭК без «России»': r'ФСТЭК(?! России)', 'Obsidian': r'obsidian|хранилищ[а-я]* obsidian|\bvault\b|вольт',
          'след подготовки': r'в новой редакции|сгенерирован|claude|codex|chatgpt|нейросет|\bTODO\b|scratch' + 'pad', 'локальный путь': r'\b[A-Z]:[\\/]|file://',
          'штамп': r'важно отметить|стоит подчеркнуть|таким образом|не просто\b', 'дата «август 2025»': 'август[а-я]* 2025'}


def read(path):
    return path.read_text(encoding='utf-8')


def words(html):
    """Видимый текст страницы и подписи, которые увидит читатель или поисковик."""
    soup = BeautifulSoup(html, 'html.parser')
    for item in soup(['script', 'style']):
        item.extract()
    extra = [i[a] for a in ('alt', 'aria-label', 'placeholder', 'data-l', 'data-stamp') for i in soup.find_all(attrs={a: True})]
    return ' '.join([soup.get_text(' ')] + [m['content'] for m in soup.find_all('meta', content=True)] + extra)


def banned(text):
    return [name for name, pattern in BANNED.items() if re.search(pattern, text, re.I if name not in ('локальный путь', 'ФСТЭК без «России»') else 0)]


def skeleton(html, canonical):
    """Обязательные части страницы. Возвращает список того, чего нет."""
    soup, miss = BeautifulSoup(html, 'html.parser'), []

    def need(name, ok):
        if not ok:
            miss.append(name)

    def meta(**attrs):
        found = soup.find('meta', attrs=attrs)
        return found.get('content', '') if found else ''
    need('doctype', html.lower().startswith('<!doctype html>'))
    need('lang', soup.html and soup.html.get('lang') == 'ru')
    need('один h1', len(soup.find_all('h1')) == 1)
    need('title', soup.title and soup.title.get_text(strip=True))
    need('description', len(meta(name='description')) > 50)
    need('author', meta(name='author') == 'Виталий Пиков')
    need('canonical', (soup.find('link', rel='canonical') or {}).get('href') == canonical)
    need('og', all(meta(property=f'og:{key}') for key in ('title', 'description', 'url')))
    need('og:image', meta(property='og:image') == SITE + 'assets/og.png')
    need('метрика', "ym(109116119, 'init'" in html and 'webvisor:false' in html and 'https://mc.yandex.ru/watch/109116119' in html)
    need('brand-back', (soup.select_one('a.brand-back') or {}).get('href') == 'https://pikov.expert/ru/')
    skip = soup.select_one('a.skip')
    need('skip', skip and soup.find(id=skip['href'][1:]))
    need('тема', soup.select_one('header button.theme[data-theme-toggle]'))
    need('меню', [a.get_text() for a in soup.select('header nav a')] == ['Справочник', 'Курс', 'Занятия', 'Практика', 'Нормативка', 'Скачать'])
    need('без onclick', not [i for i in soup.find_all(True) if any(a.startswith('on') for a in i.attrs)])
    outside = [i.get('src') or i.get('href') for i in soup.find_all(['script', 'link', 'img', 'iframe'])]
    need('без сторонних файлов', not [u for u in outside if u and re.match(r'(https?:)?//', u) and not u.startswith(('https://mc.yandex.ru/', SITE))])
    ids = [i['id'] for i in soup.find_all(id=True)]
    need('уникальные id', len(ids) == len(set(ids)))
    heads = [int(h.name[1]) for h in soup.find_all(re.compile('^h[1-6]$'))]
    need('порядок заголовков', all(b - a <= 1 for a, b in zip(heads, heads[1:])))
    return miss


def broken(html, root, page='index.html'):
    """Ссылки на файлы и якоря сайта, которых нет. Второе число – сколько ссылок просмотрено."""
    soup, bad, seen = BeautifulSoup(html, 'html.parser'), [], 0
    cache = {}

    def ids(file):
        if file not in cache:
            cache[file] = {i['id'] for i in BeautifulSoup(read(file), 'html.parser').find_all(id=True)}
        return cache[file]
    for item in soup.find_all(['a', 'link', 'script', 'img', 'form']):
        link = item.get('href') or item.get('src') or item.get('action')
        if not link or re.match(r'(https?|mailto|data):', link):
            continue
        seen += 1
        address, anchor = urldefrag(link)
        local = unquote(urlsplit(address).path)
        file = root / page if not local else root / local.lstrip('/') if not local.endswith('/') else root / local.lstrip('/') / 'index.html'
        if not file.is_file():
            bad.append(link)
        elif anchor and unquote(anchor) not in ids(file):
            bad.append(link)
    return bad, seen


def plural(number, forms):
    one, few, many = forms
    if number % 10 == 1 and number % 100 != 11:
        return one
    return few if number % 10 in (2, 3, 4) and number % 100 not in (12, 13, 14) else many


class Clone:
    """Копия сборщика главной во временной папке: в ней можно портить данные."""

    def __enter__(self):
        self.box = tempfile.TemporaryDirectory()
        self.root = Path(self.box.name) / 'kapo'
        for name in MINE:
            (self.root / '_build' / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(HERE / name, self.root / '_build' / name)
        shutil.copytree(ROOT / 'assets/course-diagrams', self.root / 'assets/course-diagrams')
        (self.root / 'downloads').mkdir()
        # Блок «Что дальше» главная берёт из общего сценария сайта.
        (Path(self.box.name) / '_PROJECT').mkdir()
        for name in ('related_materials.py', 'related-materials.json'):
            shutil.copy(ROOT.parent / '_PROJECT' / name, Path(self.box.name) / '_PROJECT' / name)
        return self

    def __exit__(self, *_):
        self.box.cleanup()

    def run(self, *args):
        done = subprocess.run([sys.executable, '-B', '-X', 'utf8', str(self.root / '_build/build-home.py'), *args], capture_output=True, encoding='utf-8')
        return done.returncode, done.stdout + done.stderr

    def edit(self, name, change):
        file = self.root / '_build' / name
        data = json.loads(read(file))
        change(data)
        file.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')

    def page(self):
        return read(self.root / 'index.html')


class Page(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html, cls.lost = read(ROOT / 'index.html'), read(ROOT / '404.html')
        cls.soup = BeautifulSoup(cls.html, 'html.parser')
        cls.index = json.loads(read(HERE / 'library-index.json'))
        cls.counts = json.loads(read(HERE / 'counts.json'))

    def test_skeleton(self):
        self.assertEqual(skeleton(self.html, SITE), [])
        self.assertEqual(skeleton(self.lost, SITE), [])
        spoil = {'один h1': ('<h1>', '<h1>Лишний</h1><h1>'), 'метрика': ('webvisor:false', 'webvisor:true'), 'canonical': ('rel="canonical" href="https://kapo.', 'rel="canonical" href="https://x.'),
                 'brand-back': ('class="brand-back"', 'class="back"'), 'brand-back ': ('class="brand-back" href="https://pikov.expert/ru/"', 'class="brand-back" href="https://pikov.expert/"'), 'без onclick': ('<h1>', '<h1 onclick="x()">'), 'skip': ('id="content"', 'id="main"'),
                 'og:image': ('/assets/og.png', '/photo.jpg'), 'без сторонних файлов': ('<link rel="stylesheet" href="assets/home.css">', '<link rel="stylesheet" href="//cdn.example/x.css">'),
                 'author': ('name="author" content="Виталий Пиков"', 'name="author" content=""'), 'меню': ('>Нормативка</a>', '>Документы</a>'), 'уникальные id': ('id="start"', 'id="course"'),
                 'порядок заголовков': ('<h3>Прислали', '<h5>Прислали'), 'тема': ('data-theme-toggle', 'data-x'), 'lang': ('lang="ru"', 'lang="en"')}
        for name, (old, new) in spoil.items():
            with self.subTest(name):
                self.assertIn(old, self.html)
                self.assertIn(name.strip(), skeleton(self.html.replace(old, new), SITE))

    def test_words(self):
        texts = {'index.html': words(self.html), '404.html': words(self.lost)}
        for file in sorted((ROOT / 'assets/course-diagrams').glob('*.svg')):
            texts[file.name] = words(read(file))
        for file in sorted((HERE / 'diagrams').glob('*.json')) + [HERE / 'home-data.json']:
            texts[file.name] = read(file)
        # причина: требование изменилось, 26.12.2026 на главной нужна ссылка на архив для Obsidian. Слово разрешено только в кнопке и в разделе #downloads
        page = BeautifulSoup(self.html, 'html.parser')
        for part in page.select('#downloads, .hero a[href="#downloads"]'):
            self.assertEqual([name for name in banned(words(str(part))) if name != 'Obsidian'], [])
            part.decompose()
        texts['index.html'] = words(str(page))
        self.assertGreater(len(texts), 10)
        for name, text in texts.items():
            with self.subTest(name):
                self.assertEqual(banned(text), [])
        for name, sample in {'длинное тире': 'состав — это', 'стрелка': 'А → Б', 'ФСТЭК без «России»': 'методика ФСТЭК от мая', 'Obsidian': 'откройте Obsidian', 'след подготовки': 'В новой редакции',
                             'локальный путь': 'D' + r':\tmp', 'штамп': 'Таким образом', 'дата «август 2025»': 'августа 2025'}.items():
            self.assertEqual(banned(sample), [name])
        self.assertEqual(banned('Методика ФСТЭК России – 2026'), [])

    def test_links(self):
        for name, html in {'index.html': self.html, '404.html': self.lost}.items():
            bad, seen = broken(html, ROOT, name)
            with self.subTest(name):
                self.assertEqual(bad, [])
                self.assertGreater(seen, 180 if name == 'index.html' else 8)
        bad, _ = broken(self.html.replace('href="#course"', 'href="#kurs"').replace('diagrams/component-decision.html', 'diagrams/net.html'), ROOT)
        self.assertEqual(sorted(set(bad)), ['#kurs', 'diagrams/net.html'])

    def test_numbers(self):
        def kinds(kind):
            return sum(p['kind'] == kind for p in self.index)
        modules = len({p['path'].split('/')[1] for p in self.index if p['path'].startswith('01 Курс/М') and p['path'].count('/') == 2})
        works, terms = kinds('practice'), kinds('term')
        self.assertEqual((modules, works, kinds('lab')), (18, 42, 1))
        head = f'{modules} {plural(modules, ("модуль", "модуля", "модулей"))}, {works} {plural(works, ("практика", "практики", "практик"))} и лаборатория, SCA/OSA, SBOM/ППК и C/C++'
        # причина: описание теперь начинается словами, по которым курс ищут, а числа стоят после них; сверяется вся строка.
        about = f'Курс и справочник по композиционному анализу ПО (КАПО): {head}.'
        self.assertEqual(self.soup.find('meta', attrs={'name': 'description'})['content'], about)
        self.assertEqual(self.soup.find('meta', attrs={'property': 'og:description'})['content'], about)
        self.assertEqual(json.loads(self.soup.find('script', type='application/ld+json').string)['description'], head)
        self.assertEqual(self.soup.select_one('#course h2').get_text(), f'{modules} модулей – от ориентации до аттестации')
        self.assertEqual([b.get_text() for b in self.soup.select('.tally b')], [str(modules), str(works), str(terms), str(kinds('template'))])
        self.assertEqual([r.th.get_text() for r in self.soup.select('.course tbody tr')], [f'М{n:02}' for n in range(18)])
        self.assertEqual(len(self.soup.select('.course .links a')), 72)
        listed = [i.select_one('.no').get_text() for i in self.soup.select('#works li')]
        self.assertEqual(listed, ['Лаб.'] + [f'П{n:02}' for n in range(1, 43)])
        self.assertEqual(len(self.soup.select('#plan tbody tr')), 10)
        self.assertEqual([len(c.select('li')) for c in self.soup.select('.case')], [5, 5, 5, 5])
        self.assertIn(f'документов: {kinds("norm")}.', words(self.html))

    def test_labels_match_pages(self):
        """Номер в подписи ссылки совпадает с номером страницы, на которую она ведёт."""
        by_href = {'library/' + p['href']: p for p in self.index}

        def wrong(soup):
            out, seen = [], 0
            for link in soup.select('main a[href^="library/doc-"]'):
                found = re.search(r'\b([МП]\d\d)\b', link.get_text() + ' ' + link.get('aria-label', '')) or re.search(r'Билет (\d\d)', link.get_text())
                if found:
                    seen += 1
                    page = by_href[link['href']]
                    if found[1] not in (page.get('number'), page['path'][-5:-3]):
                        out.append(link.get_text())
            return out, seen
        bad, seen = wrong(self.soup)
        self.assertEqual(bad, [])
        self.assertGreater(seen, 125)
        self.assertEqual(wrong(BeautifulSoup(self.html.replace('П02. Чтение CycloneDX руками', 'П04. Чтение CycloneDX руками'), 'html.parser'))[0], ['П04. Чтение CycloneDX руками'])

    def test_course_links_lead_to_their_parts(self):
        """В таблице курса подписи «конспект», «план», «практика» и «вопросы» ведут на эти части именно этого модуля."""
        parts = {'конспект': '01', 'план': '02', 'практика': '03', 'вопросы': '04'}
        paths = {'library/' + p['href']: p['path'] for p in self.index}

        def wrong(soup):
            out, seen = [], 0
            for row in soup.select('.course tbody tr'):
                for link in row.select('a'):
                    seen += 1
                    if not re.match(rf'01 Курс/{row.th.get_text()} [^/]+/{parts.get(link.get_text(), "00")} ', paths[link['href']]):
                        out.append((row.th.get_text(), link.get_text()))
            return out, seen
        self.assertEqual(wrong(self.soup), ([], 90))
        mixed = BeautifulSoup(self.html, 'html.parser')
        notes, plan = mixed.select('.course tbody tr')[5].select('.links a')[:2]
        notes['href'], plan['href'] = plan['href'], notes['href']
        self.assertEqual(wrong(mixed)[0], [('М05', 'конспект'), ('М05', 'план')])

    def test_drawing(self):
        rows = self.soup.select('.spec tbody tr')
        self.assertEqual([(re.sub(r'\s+', ' ', r.select('td')[1].b.get_text() + (r.select('td')[1].b.next_sibling if isinstance(r.select('td')[1].b.next_sibling, str) else '')).strip(),
                           r.select_one('.tag').find_all(string=True)[-1]) for r in rows], SPEC)
        self.assertTrue(all(r.select_one('.tag span[aria-hidden]').get_text() for r in rows))
        parts = sorted(int(g['data-n']) for g in self.soup.select('#unit g.det'))
        calls = {int(g['data-n']): g.find('text').get_text() for g in self.soup.select('#unit g.call')}
        self.assertEqual(parts, list(range(1, 11)))
        self.assertEqual(calls, {n: str(n) for n in range(1, 11)})
        by_href = {'library/' + p['href']: p for p in self.index}
        for button in self.soup.select('.srcs button'):
            see, _, numbers, target = SEES[button['data-source']]
            self.assertEqual((button.b.get_text(), set(map(int, button['data-sees'].split()))), (see, numbers))
            self.assertEqual([i for i, t in enumerate(button.select('.ticks i'), 1) if t.get('class')], sorted(numbers))
            page = by_href[self.soup.select_one(f'[data-say="{button["data-source"]}"] a')['href']]
            self.assertIn(target, (page.get('number'), page['title']))
        table = {r.th.get_text(' ', strip=True).split()[0]: [c.get_text() == 'видна' for c in r.select('td')] for r in self.soup.select('.grid tbody tr')}
        for place, source in enumerate(['manifest', 'lock', 'image', 'build', 'code']):
            self.assertEqual({int(n) for n, cells in table.items() if cells[place]}, SEES[source][2])
        self.assertIn('Ни один источник не показывает всё. Поэтому состав собирают из нескольких.', words(self.html))

    def test_obsidian(self):
        # шаги на странице должны совпадать с тем, что лежит в архиве
        self.assertEqual([a.get_text() for a in self.soup.select('.hero .actions a[href="#downloads"]')], ['Скачать для Obsidian'])
        box = self.soup.select_one('#downloads')
        self.assertTrue(box.select_one('a.btn.main[href="downloads/sca-osa-course.zip"]').has_attr('download'))
        self.assertEqual(len(box.select('ol > li')), 4)
        folder, readme = (c.get_text() for c in box.select('ol code'))
        with zipfile.ZipFile(ROOT / 'downloads/sca-osa-course.zip') as file:
            names = file.namelist()
        self.assertEqual({n.split('/')[0] for n in names}, {folder})
        for path in (readme, '00 Карты/Навигатор курса SCA OSA.md', '.obsidian/graph.json', '.obsidian/app.json'):
            self.assertIn(f'{folder}/{path}', names)

    def test_practice_files(self):
        link = self.soup.select_one('#downloads a[href="downloads/sca-lab.zip"]')
        self.assertTrue(link.has_attr('download'))
        with zipfile.ZipFile(ROOT / 'downloads/sca-lab.zip') as file:
            names = file.namelist()
            self.assertEqual({n.split('/')[0] for n in names}, {'sca-lab'})
            self.assertIn('sca-lab/lab/bom.json', names)
            self.assertEqual(json.loads(file.read('sca-lab/lab/bom.json'))['bomFormat'], 'CycloneDX')

    def test_teacher_module_is_marked(self):
        marked = [r.th.get_text() for r in self.soup.select('#course .course tbody tr') if r.select_one('small')]
        self.assertEqual(marked, ['М15'])

    def test_russian_documents(self):
        rows = {re.sub(r'\s+', ' ', r.th.get_text()): r.get_text(' ') for r in self.soup.select('.norms tbody tr')}
        self.assertEqual(len(rows), 10)
        for name, clauses in (('Положение о системе сертификации, приказ ФСТЭК России № 55 в редакции приказа № 9', ('п. 21', '52¹', 'п. 73¹', '5 календарных дней')),
                              ('Порядок сертификации процессов, приказ ФСТЭК России № 240 в редакции приказа № 230', ('5.16 и 5.17', 'п. 19'))):
            for clause in clauses:
                self.assertIn(clause, rows[name])

    def test_standard(self):
        text = re.sub(r'\s+', ' ', self.soup.select_one('#gost').get_text(' '))
        for phrase in ('Проект, окончательная редакция. Представлена 12 октября 2026 года на заседании подкомитета ПК 2 ТК 362, 65 страниц.', '«Настоящий проект стандарта не подлежит применению до его утверждения»',
                       'ссылаться на проект как на действующий стандарт нельзя', 'Первая редакция проекта, 45 страниц.', 'С пунктами, указанными в курсе, не совпадает.'):
            self.assertIn(phrase, text)
        self.assertNotIn('Автор компонента', text)
        old = [a for a in self.soup.find_all('a', href=re.compile('^downloads/composition-analysis'))]
        self.assertEqual(len(old), 2)
        self.assertTrue(all(a.find_parent('details') and 'Первая редакция' in a.get_text() for a in old))
        self.assertTrue(self.soup.select_one('#gost a.btn')['href'].startswith('https://secure-software.ru/upload/'))
        self.assertNotIn('standard-figure', self.html)


class Build(unittest.TestCase):
    def test_page_is_fresh(self):
        done = subprocess.run([sys.executable, '-B', '-X', 'utf8', str(HERE / 'build-home.py'), '--check'], capture_output=True, encoding='utf-8')
        self.assertEqual((done.returncode, done.stdout.strip()), (0, 'index.html соответствует данным'), done.stderr)

    def test_check_sees_one_letter(self):
        with Clone() as c:
            self.assertEqual(c.run()[0], 0)
            self.assertEqual(c.run('--check')[0], 0)
            file = c.root / 'index.html'
            file.write_text(read(file).replace('Из чего собран', 'Из чего сабран'), encoding='utf-8', newline='\n')
            code, said = c.run('--check')
            self.assertEqual(code, 1)
            self.assertIn('запустите build-home.py', said)
            file.unlink()
            self.assertEqual(c.run('--check')[0], 3)

    def test_wrong_call(self):
        with Clone() as c:
            self.assertEqual(c.run('--net-takogo')[0], 2)

    def test_numbers_come_from_data(self):
        with Clone() as c:
            def grow(index):
                sample = next(p for p in index if p['kind'] == 'term')
                index.append(dict(sample, path='02 Справочник/Новый термин.md', href='doc-000000000000.html'))
            c.edit('library-index.json', grow)
            code, said = c.run()
            self.assertEqual(code, 3)
            self.assertIn('Пересоберите справочник', said)
            before = json.loads(read(HERE / 'counts.json'))
            c.edit('counts.json', lambda n: n.update(terms=n['terms'] + 1, pages=n['pages'] + 1, templates=21, edition='2027-01-05'))
            self.assertEqual(c.run()[0], 0)
            page = c.page()
            self.assertIn(f'<b>{before["terms"] + 1}</b> {plural(before["terms"] + 1, ("термин", "термина", "терминов"))}', page)
            self.assertIn('<b>21</b> шаблон документов', page)
            self.assertIn('Редакция от 5 января 2027 года', page)
            c.edit('counts.json', lambda n: n.update(templates=11))
            self.assertEqual(c.run()[0], 0)
            self.assertIn('<b>11</b> шаблонов документов', c.page())
            c.edit('counts.json', lambda n: n.update(templates=22))
            self.assertEqual(c.run()[0], 0)
            self.assertIn('<b>22</b> шаблона документов', c.page())

    def refuses(self, name, change, expect):
        with Clone() as c:
            self.assertEqual(c.run()[0], 0)
            before = c.page()
            change(c)
            code, said = c.run()
            self.assertEqual(code, 3, name)
            self.assertIn(expect, said, name)
            self.assertEqual(c.page(), before, 'прежняя страница должна остаться целой')

    def test_refusals(self):
        def text(name, old, new):
            def change(c):
                file = c.root / '_build' / name
                self.assertIn(old, read(file))
                file.write_text(read(file).replace(old, new, 1), encoding='utf-8')
            return change
        cases = {
            'нет страницы': (lambda c: c.edit('library-index.json', lambda i: next(p for p in i if p['path'] == '10 Оценивание/Билет 05.md').update(path='10 Оценивание/Другой.md')), 'ссылается на «Билет 05»'),
            'неизвестная подстановка': (text('home.html', '{{hero:}}', '{{heroo:}}'), 'неизвестная подстановка {{heroo:}}'),
            'нет числа': (text('home.html', '{{n:terms}}', '{{n:termz}}'), 'нет числа termz'),
            'битый JSON': (text('counts.json', '{', '{{'), 'испорчен JSON'),
            'не та деталь': (lambda c: c.edit('home-data.json', lambda d: d['sources'][0].update(sees=[1, 11])), 'несуществующие детали'),
            'пропала деталь': (lambda c: c.edit('home-data.json', lambda d: d['parts'].pop(4)), 'номера деталей'),
            'не все источники': (lambda c: c.edit('home-data.json', lambda d: d['sources'][-1].update(sees=[1, 2])), 'последним должно идти'),
            'лишний модуль': (lambda c: c.edit('home-data.json', lambda d: d['modules'].update({'М18': 'Нет такого'})), 'М18'),
            'чужой вид работы': (lambda c: c.edit('library-index.json', lambda i: next(p for p in i if p['number'] == 'П19').update(work='на Луне')), 'на Луне'),
            'два П19': (lambda c: c.edit('library-index.json', lambda i: i.append(dict(next(p for p in i if p['number'] == 'П19'), path='03 Практикум/П19. Другая.md'))), 'имя П19 у двух'),
            'нет схемы': (lambda c: c.edit('diagrams/schemes.json', lambda s: s.__setitem__(slice(None), [i for i in s if not i['path'].endswith('.canvas')])), 'build-schemes.py'),
            'пустой указатель': (lambda c: c.edit('library-index.json', lambda i: i.clear()), 'указатель пуст'),
            'указатель не список': (text('library-index.json', '[', '{"а": ['), 'испорчен JSON'),
            'страница без адреса': (lambda c: c.edit('library-index.json', lambda i: i[2].pop('href')), 'запись 3: нет поля или негодное значение: href'),
            'строка вместо набора': (lambda c: c.edit('home-data.json', lambda d: d.update(sources=['а'])), 'Главная не собрана'),
            'сценарий в схеме': (lambda c: [f.write_text(read(f).replace('<defs>', '<script>1</script><defs>'), encoding='utf-8') for f in (c.root / 'assets/course-diagrams').glob('*.svg')], 'SVG без сценариев, лишнее: script'),
            'нет указателя': (lambda c: (c.root / '_build/library-index.json').unlink(), 'не читается'),
        }
        for name, (change, expect) in cases.items():
            with self.subTest(name):
                self.refuses(name, change, expect)

    def test_data_never_becomes_markup(self):
        """Название страницы и подписи из home-data.json остаются текстом."""
        evil = 'x" onclick="alert(1)"><img src=x onerror=alert(1)>'

        def names(index):
            for page in index:
                if page['kind'] == 'module' or page['kind'] in ('lab', 'practice'):
                    page['title'] += evil

        def labels(data):
            for source in data['sources']:
                source.update(stamp=evil, button=evil, text=evil, link=evil, column=source['column'] and evil)
            for part in data['parts']:
                part.update(name=evil, version=evil, what=evil)
            for state in data['states'].values():
                state.update(label=evil, mark=evil)
            for key in ('modules', 'work', 'difficulty'):
                data[key] = {name: evil for name in data[key]}
        with Clone() as c:
            c.edit('library-index.json', names)
            c.edit('home-data.json', labels)
            self.assertEqual(c.run()[0], 0)
            soup, clean = BeautifulSoup(c.page(), 'html.parser'), BeautifulSoup(read(ROOT / 'index.html'), 'html.parser')
            self.assertEqual([t.name for t in soup.find_all(True)], [t.name for t in clean.find_all(True)])
            self.assertEqual([t.name for t in soup.find_all(True) if any(a.startswith('on') for a in t.attrs)], [])
            self.assertEqual(soup.select_one('.srcs button')['data-stamp'], evil)
            self.assertGreater(soup.get_text().count(evil), 200)

    def test_filter_only_with_full_data(self):
        with Clone() as c:
            def fill(index):
                for p in index:
                    if p['kind'] in ('lab', 'practice'):
                        p.update(work=p['work'] or 'стенд', difficulty=p['difficulty'] or 1)
            c.edit('library-index.json', fill)
            c.edit('library-index.json', lambda i: next(p for p in i if p['number'] == 'П08').update(work='стенд'))
            self.assertEqual(c.run()[0], 0)
            soup = BeautifulSoup(c.page(), 'html.parser')
            self.assertEqual([i['value'] for i in soup.select('#pick [name=level]')], ['', '1', '2', '3'])
            self.assertEqual([i['value'] for i in soup.select('#pick [name=work]')], ['', 'на бумаге', 'Python', 'Linux', 'стенд'])
            self.assertEqual(soup.select_one('#picked').get_text(), 'Показаны все: 43')
            c.edit('library-index.json', lambda i: next(p for p in i if p['number'] == 'П07').update(work=None))
            self.assertEqual(c.run()[0], 0)
            self.assertIsNone(BeautifulSoup(c.page(), 'html.parser').select_one('#pick'))

    def test_archive_size(self):
        with Clone() as c:
            self.assertEqual(c.run()[0], 0)
            self.assertIn('>Скачать справочник, ZIP</a>', c.page())
            (c.root / 'downloads/sca-osa-course.zip').write_bytes(b'0' * 1572864)
            self.assertEqual(c.run()[0], 0)
            self.assertIn('>Скачать справочник, ZIP · 1,5 МБ</a>', c.page())
            for size, shown in ((200, '1 КБ'), (13000, '13 КБ'), (104857, '102 КБ'), (104858, '0,1 МБ')):
                (c.root / 'downloads/sca-lab.zip').write_bytes(b'0' * size)
                self.assertEqual(c.run()[0], 0)
                self.assertIn(f'>Файлы практикума, ZIP · {shown}</a>', c.page())


def node_texts(svg):
    soup = BeautifulSoup(svg, 'html.parser')
    return sorted(re.sub(r'\s+', '', ''.join(t.get_text() for t in g.find_all('text'))) for g in soup.select('g.node'))


class Schemes(unittest.TestCase):
    """Схемы заметок: подписи совпадают с текстом, имя файла содержит хеш текста."""

    def setUp(self):
        self.table = json.loads(read(HERE / 'diagrams/schemes.json'))
        self.source = HERE / 'course-source'

    def note_labels(self, text, canvas):
        if canvas:
            nodes = [re.sub(r'[*#`]', '', n['text']) for n in json.loads(text)['nodes']]
        else:
            nodes = re.findall(r'[A-Za-z]\w*(?:\["?|\("?|\{"?)([^\]\)\}"]+)', text)
        return sorted(re.sub(r'\s+', '', re.sub(r'<br\s*/?>', '', n)) for n in nodes)

    def test_schemes(self):
        self.assertEqual(len(self.table), 7)
        files = {f.name for f in (ROOT / 'assets/course-diagrams').glob('*.svg')}
        self.assertEqual({Path(i['svg']).name for i in self.table}, files)
        for item in self.table:
            with self.subTest(item['path']):
                note = read(self.source / item['path']).replace('\r\n', '\n')
                canvas = item['path'].endswith('.canvas')
                text = note if canvas else re.findall(r'^```mermaid\n(.*?)\n?```', note, re.S | re.M)[item['block']]
                sha = hashlib.sha256(text.strip().encode('utf-8')).hexdigest()
                self.assertTrue(item['text_sha'].startswith(sha[:8]) or sha.startswith(item['text_sha']), 'текст схемы изменился: запустите build-schemes.py')
                path_id = hashlib.sha256(item['path'].encode('utf-8')).hexdigest()[:12]
                self.assertEqual(Path(item['svg']).name, f'{path_id}-{sha[:8]}.svg')
                svg = read(ROOT / item['svg'])
                self.assertEqual(node_texts(svg), self.note_labels(text, canvas))
                self.assertNotEqual(node_texts(svg.replace('</text>', 'х</text>', 1)), self.note_labels(text, canvas))
                self.assertGreater(len(item['alt']), 40)

    def test_arrows(self):
        """Каждая связь текста нарисована от края своего узла до края нужного и заканчивается стрелкой."""
        def touches(point, box):
            x, y, w, h = box
            inside = x - 2 <= point[0] <= x + w + 2 and y - 2 <= point[1] <= y + h + 2
            return inside and min(abs(point[0] - x), abs(point[0] - x - w), abs(point[1] - y), abs(point[1] - y - h)) <= 2

        def lost(svg, edges):
            soup = BeautifulSoup(svg, 'html.parser')
            boxes = {g['data-id']: tuple(float(g.rect[k]) for k in ('x', 'y', 'width', 'height')) for g in soup.select('g.node')}
            tips = {f'url(#{marker["id"]})' for marker in soup.select('marker') if marker.find('path')}
            lines = [([tuple(map(float, p.split())) for p in path['d'][1:].split('L')], bool(path.get('stroke-dasharray'))) for path in soup.select('path.edge') if path.get('marker-end') in tips]
            return [(a, b) for a, b, dashed in edges if not any(touches(line[0], boxes[a]) and touches(line[-1], boxes[b]) and dash == dashed for line, dash in lines)], len(lines)
        total = 0
        for item in self.table:
            note = read(self.source / item['path'])
            if item['path'].endswith('.canvas'):
                data = json.loads(note)['edges']
                edges = [(e['fromNode'], e['toNode'], False) for e in data]
                labels = sorted(e['label'] for e in data if e.get('label'))
            else:
                block = re.findall(r'^```mermaid\s*\n(.*?)^```', note, re.S | re.M)[item['block']]
                edges = [(a, b, arrow != '-->') for a, arrow, b in re.findall(r'^\s*(\w+)(?:\[[^\]]*\])?\s*(-->|-\.->)\s*(\w+)', block, re.M)]
                labels = []
            svg = read(ROOT / item['svg'])
            with self.subTest(item['path']):
                self.assertEqual(lost(svg, edges), ([], len(edges)))
                self.assertEqual(sorted(t.get_text() for t in BeautifulSoup(svg, 'html.parser').select('text.edge-label')), labels)
                a, b, dashed = edges[0]
                self.assertEqual(lost(svg, [(b, a, dashed)])[0], [(b, a)])
                every = [(a, b) for a, b, _ in edges]
                self.assertEqual(lost(svg.replace(' marker-end=', ' data-end=', 1), edges)[0], every[:1])       # одна линия без наконечника
                self.assertEqual(lost(svg.replace('<marker id="', '<marker id="x'), edges)[0], every)           # наконечник не найден
            total += len(edges)
        self.assertGreater(total, 30)

    def run_schemes(self, change):
        """Сборщик схем в копии: сначала без правок, потом с правкой. Возвращает код, вывод и имена SVG."""
        with tempfile.TemporaryDirectory() as box:
            root = Path(box) / 'kapo'
            shutil.copytree(HERE / 'diagrams', root / '_build/diagrams')
            shutil.copytree(ROOT / 'assets/course-diagrams', root / 'assets/course-diagrams')
            for name in ('build-schemes.py', 'scheme_svg.py', 'shared.py'):
                shutil.copy(HERE / name, root / '_build' / name)
            for item in self.table:
                target = root / '_build/course-source' / item['path']
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(self.source / item['path'], target)

            def run(*args):
                done = subprocess.run([sys.executable, '-B', '-X', 'utf8', str(root / '_build/build-schemes.py'), *args], capture_output=True, encoding='utf-8')
                return done.returncode, done.stdout + done.stderr
            self.assertEqual(run('--check'), (0, 'схем 7, расхождений 0\n'))
            change(root)
            checked = run('--check')
            return checked, run(), run('--check')[0], {f.name for f in (root / 'assets/course-diagrams').glob('*')}

    def test_schemes_builder(self):
        path = '01 Курс/М13 Нормативная трассировка и доказательная база/00 Карта модуля.md'
        old = Path(next(i['svg'] for i in self.table if i['path'] == path)).name

        def edit(before, after):
            def change(root):
                file = root / '_build/course-source' / path
                self.assertIn(before, read(file))
                file.write_text(read(file).replace(before, after), encoding='utf-8')
            return change
        checked, built, again, names = self.run_schemes(edit('Применимый пункт', 'Нужный пункт'))
        self.assertEqual((checked[0], built, again), (1, (0, 'схем записано 7, старых удалено 1\n'), 0))
        self.assertIn('лишний ' + old, checked[1])
        self.assertNotIn(old, names)
        self.assertEqual(len(names), 7)
        for change, said in ((edit('Применимый пункт', 'Сверхдлиннющеесловокотороеневлезает'), 'не помещается в узел'), (edit('flowchart LR', 'sequenceDiagram'), 'первая строка схемы'),
                             (edit('```mermaid', '```text'), 'нет блока mermaid'), (edit('```mermaid', '```mermaid\nflowchart LR\n  A[Раз] --> B[Два]\n```\n\n```mermaid'), 'нет расположения для схемы'),
                             (lambda root: shutil.rmtree(root / '_build/course-source'), 'нет ни одной схемы')):
            with self.subTest(said):
                checked, built, again, names = self.run_schemes(change)
                self.assertEqual((checked[0], built[0], again), (3, 3, 3))
                self.assertIn(said, built[1])
                self.assertIn(old, names)

    def test_big_maps(self):
        for name in ('component-decision', 'supply-acceptance'):
            data, page = json.loads(read(HERE / f'diagrams/{name}.json')), read(ROOT / f'diagrams/{name}.html')
            self.assertGreater(len(data['nodes']), 5)
            for node in data['nodes']:
                self.assertIn(node['label'], page)
        self.assertEqual({f.name for f in (ROOT / 'diagrams').glob('*.html')}, {'component-decision.html', 'supply-acceptance.html'})


class Server(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'          # соединения переиспользуются: иначе на сотне страниц Windows не хватает сокетов

    def end_headers(self):
        self.send_header('Content-Security-Policy', CSP)
        super().end_headers()

    def send_error(self, code, message=None, explain=None):
        if code != 404:
            return super().send_error(code, message, explain)
        body = (ROOT / '404.html').read_bytes()
        self.send_response(404)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        return None

    def log_message(self, *_):
        pass


SMALL = '''() => [...document.querySelectorAll('button,input:not([type=radio]),summary,.btn,.pick label')].filter(e => e.offsetParent && !e.closest('.skip'))
  .map(e => [e.textContent.trim().slice(0, 30) || e.id, Math.round(e.getBoundingClientRect().height)]).filter(p => p[1] < 44)'''
TINY = '''() => { const out = []; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const e = walk.currentNode.parentElement; if (!walk.currentNode.textContent.trim() || !e.getClientRects().length || e.closest('script,style,svg')) continue;
    const s = parseFloat(getComputedStyle(e).fontSize); if (s < 13) out.push([walk.currentNode.textContent.trim().slice(0, 30), s]); }
  document.querySelectorAll('svg text').forEach(t => { const box = t.ownerSVGElement; const s = parseFloat(getComputedStyle(t).fontSize) * box.getBoundingClientRect().width / box.viewBox.baseVal.width;
    if (s < 13) out.push([t.textContent, s]); }); return out; }'''
WIDE = '''() => { const w = document.documentElement.clientWidth; const out = document.documentElement.scrollWidth > w ? ['страница'] : [];
  document.querySelectorAll('.spec-box,.ledger-box,.srcs,.stamp,.say,.case,.works,.map-in,.fields').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) out.push(e.className); }); return out; }'''
PAINT = '''() => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const g = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = c => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
  const light = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const out = []; let seen = 0; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const e = walk.currentNode.parentElement; if (!walk.currentNode.textContent.trim() || !e.getClientRects().length || e.closest('script,style,svg,.skip')) continue;
    const css = getComputedStyle(e); if (css.visibility === 'hidden') continue; let back = e, paint = [0, 0, 0, 0];
    while (back && paint[3] < 250) { paint = rgba(getComputedStyle(back).backgroundColor); back = back.parentElement; }
    const a = light(rgba(css.color)), b = light(paint), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); seen++; if (k < 4.5) out.push([walk.currentNode.textContent.trim().slice(0, 30), k.toFixed(2)]); }
  return { seen, out }; }'''


class Http(ThreadingHTTPServer):
    request_queue_size = 128          # при обычных пяти Windows отказывает в подключении, и страница остаётся без стилей


class Browser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        cls.server = Http(('127.0.0.1', 0), partial(Server, directory=str(ROOT)))
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f'http://127.0.0.1:{cls.server.server_port}/'
        cls.play = sync_playwright().start()
        cls.chrome = cls.play.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.chrome.close()
        cls.play.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def open(self, address='index.html', width=1440, theme='light', still=True, js=True, clock=False, cut=None):
        context = self.chrome.new_context(viewport={'width': width, 'height': 900}, reduced_motion='reduce' if still else 'no-preference', java_script_enabled=js)
        self.addCleanup(context.close)
        context.route('**/mc.yandex.ru/**', lambda r: r.abort())
        context.add_init_script("try{localStorage.setItem('kapo-theme',JSON.stringify({theme:'%s',until:Date.now()+9e7}))}catch(e){}" % theme)
        page = context.new_page()
        self.frozen = clock
        if clock:
            page.clock.install()
        self.errors = []
        page.on('pageerror', lambda e: self.errors.append(str(e)))
        page.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' and 'mc.yandex' not in m.text and 'ERR_FAILED' not in m.text else None)
        lost = []
        page.on('requestfailed', lambda r: lost.append(f'{r.url} {r.failure}') if r.url.startswith(self.base) else None)
        if cut:
            page.route(f'**/{cut}', lambda r: r.abort())
        page.goto(self.base + address)
        self.assertEqual(lost, [], 'страница открылась не со всеми файлами')
        return page

    def test_open_names_lost_file(self):
        with self.assertRaisesRegex(AssertionError, 'home.css'):
            self.open('404.html', cut='home.css')

    def state(self, page):
        return page.evaluate('''() => ({ src: document.querySelector('.srcs [aria-pressed=true]').dataset.source, on: document.querySelectorAll('.srcs [aria-pressed=true]').length,
          see: document.getElementById('st-see').textContent, sum: document.getElementById('st-sum').textContent,
          parts: [...document.querySelectorAll('#unit .det:not([data-off])')].map(e => +e.dataset.n), calls: [...document.querySelectorAll('#unit .call:not([data-off])')].map(e => +e.dataset.n),
          rows: [...document.querySelectorAll('.spec tbody tr')].filter(r => getComputedStyle(r.querySelector('.gone')).visibility === 'hidden' && getComputedStyle(r.querySelector('.tag')).visibility === 'visible').map(r => +r.dataset.n),
          say: [...document.querySelectorAll('[data-say]')].filter(p => getComputedStyle(p).visibility === 'visible').map(p => p.dataset.say) })''')

    def expect(self, page, source):
        see, total, numbers, _ = SEES[source]
        page.wait_for_function('s => [...document.querySelectorAll("[data-say]")].every(p => (getComputedStyle(p).visibility === "visible") === (p.dataset.say === s))', arg=source, polling=20) \
            if not self.frozen else page.wait_for_timeout(60)          # смена видимости занимает кадр
        got = self.state(page)
        self.assertEqual((got['src'], got['on'], got['see'], got['sum'], got['say']), (source, 1, see, total, [source]))
        for key in ('parts', 'calls', 'rows'):
            self.assertEqual(set(got[key]), numbers, f'{source}: {key}')

    def test_layout(self):
        for width in (1440, 820, 768, 390):
            for theme in ('light', 'dark'):
                for address in ('index.html', '404.html'):
                    with self.subTest(f'{address} {width} {theme}'):
                        page = self.open(address, width, theme)
                        page.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
                        self.assertEqual(page.evaluate('document.documentElement.dataset.theme'), theme)
                        self.assertEqual(page.evaluate(WIDE), [])
                        self.assertEqual(page.evaluate(SMALL), [])
                        self.assertEqual(page.evaluate(TINY), [])
                        paint = page.evaluate(PAINT)
                        self.assertEqual(paint['out'], [])
                        self.assertGreater(paint['seen'], 400 if address == 'index.html' else 10)
                        self.assertEqual(self.errors, [])

    def test_layout_checks_see_errors(self):
        page = self.open()
        page.add_style_tag(content='h1{width:3000px;color:#ccc}.lede{font-size:9px}.find-row .btn{min-height:0;height:20px;padding:0}')
        page.wait_for_timeout(100)
        self.assertIn('страница', page.evaluate(WIDE))
        self.assertEqual(page.evaluate(SMALL), [['Найти', 20]])
        self.assertEqual(page.evaluate(TINY)[0][1], 9)
        self.assertEqual(page.evaluate(PAINT)['out'][0][0], 'Из чего собран ваш продукт?')

    def test_every_source(self):
        page = self.open()
        self.expect(page, 'all')
        for source in SEES:
            page.click(f'[data-source={source}]')
            self.expect(page, source)
            self.assertIn(f'Видно {SEES[source][0]}', page.text_content('#live'))

    def test_height_stays(self):
        for width in (1440, 390):
            page = self.open(width=width)
            heights = set()
            for source in SEES:
                page.click(f'[data-source={source}]')
                heights.add(page.evaluate("Math.round(document.getElementById('sheet').getBoundingClientRect().height)"))
            self.assertEqual(len(heights), 1, f'{width}: лист меняет высоту {heights}')

    def test_keyboard(self):
        page = self.open()
        page.focus('[data-source=manifest]')
        page.keyboard.press('Enter')
        self.expect(page, 'manifest')
        for key, source in (('ArrowRight', 'lock'), ('ArrowDown', 'image'), ('ArrowLeft', 'lock'), ('End', 'all'), ('ArrowRight', 'manifest'), ('ArrowLeft', 'all'), ('Home', 'manifest')):
            page.keyboard.press(key)
            self.expect(page, source)
            self.assertEqual(page.evaluate('document.activeElement.dataset.source'), source)
        page = self.open()
        page.keyboard.press('Tab')
        page.wait_for_timeout(100)
        self.assertEqual(page.evaluate('document.activeElement.className'), 'skip')
        self.assertGreater(page.evaluate('document.activeElement.getBoundingClientRect().left'), 0)

    def test_show_runs_once(self):
        page = self.open(still=False, clock=True)
        self.expect(page, 'all')
        page.wait_for_timeout(300)                     # наблюдатель за видимостью работает по настоящим часам
        page.clock.run_for(2600)
        for source in list(SEES):
            self.expect(page, source)
            page.clock.run_for(4300)
        self.expect(page, 'all')
        page.clock.run_for(20000)
        self.expect(page, 'all')
        self.assertEqual(page.text_content('#play'), 'Показать по шагам')

    def test_show_waits_and_stops(self):
        page = self.open(still=False, clock=True)
        page.wait_for_timeout(300)
        page.clock.run_for(2600)
        self.expect(page, 'manifest')
        page.hover('.spec')
        page.clock.run_for(20000)
        self.expect(page, 'manifest')
        page.mouse.move(5, 5)
        page.clock.run_for(4300)
        self.expect(page, 'lock')
        page.click('#play')
        page.mouse.move(5, 5)
        page.clock.run_for(20000)
        self.expect(page, 'lock')
        page.click('#play')
        self.expect(page, 'manifest')
        page.click('[data-source=image]')
        page.mouse.move(5, 5)
        page.evaluate('document.activeElement.blur()')
        page.clock.run_for(20000)
        self.expect(page, 'image')

    def test_show_yields_to_visitor(self):
        """Сам показ не начинается, если посетитель уже занят чертежом: навёл указатель или выбрал источник."""
        def point(page): page.hover('.spec')

        def choose(page):
            page.click('[data-source=lock]')
            page.mouse.move(5, 5)
            page.evaluate('document.activeElement.blur()')
        for act, source in ((point, 'all'), (choose, 'lock')):
            with self.subTest(source):
                page = self.open(still=False, clock=True)
                page.wait_for_timeout(300)
                act(page)
                page.clock.run_for(20000)
                self.expect(page, source)

    def test_still_when_asked(self):
        """При сокращённой анимации источник не меняется ни разу. Обычный показ за то же время меняет его шесть раз и возвращается к началу."""
        watch = """() => { window.shown = []; new MutationObserver(all => all.forEach(m => { if (m.target.getAttribute('aria-pressed') === 'true' && m.oldValue === 'false') window.shown.push(m.target.dataset.source); }))
          .observe(document.querySelector('.srcs'), { subtree: true, attributeFilter: ['aria-pressed'], attributeOldValue: true }); }"""
        for still, shown in ((False, list(SEES)), (True, [])):
            with self.subTest(still=still):
                page = self.open(still=still, clock=True)
                page.evaluate(watch)
                page.wait_for_timeout(300)
                page.clock.run_for(30000)
                self.assertEqual(page.evaluate('window.shown'), shown)
                self.expect(page, 'all')

    def test_without_js(self):
        page = self.open(js=False)
        self.assertEqual(page.locator('.srcs button:visible, #play:visible, #pick:visible').count(), 0)
        self.assertEqual(page.locator('[data-say]:visible').count(), 6)
        self.assertEqual(page.locator('#works li:visible').count(), 43)
        self.assertEqual(page.locator('.how summary:visible').count(), 1)
        page.fill('#q', 'purl')
        page.click('.find-row button')
        self.assertTrue(page.url.endswith('/library/index.html?q=purl'), page.url)

    def test_script_that_did_not_load(self):
        """Сценарий одного блока не пришёл или сломался: блок остаётся читаемым, без кнопок, которые ничего не делают. Остальное работает."""
        for name, plain, alive in (('hero.js', '.srcs button, #play, #st-sum', '#pick'), ('home.js', '#pick', '.srcs')):
            for body in (None, 'throw new Error("сбой")'):
                with self.subTest(name, body=body):
                    page = self.open()
                    page.route(f'**/{name}', (lambda route: route.abort()) if body is None else (lambda route: route.fulfill(body='throw new Error("сбой")', content_type='text/javascript')))
                    page.reload()
                    self.assertEqual(sum(page.locator(item).locator('visible=true').count() for item in plain.split(', ')), 0)
                    self.assertTrue(page.is_visible(alive))
                    self.assertEqual(page.locator('[data-say]').evaluate_all('all => all.filter(p => getComputedStyle(p).visibility === "visible").length'), 6 if name == 'hero.js' else 1)
                    self.assertEqual(page.locator('#works li:visible').count(), 43)

    def test_search(self):
        page = self.open()
        page.fill('#q', 'ппк')
        page.wait_for_selector('#hits a')
        self.assertTrue(page.is_visible('#found'))
        self.assertRegex(page.locator('#hits a').first.get_attribute('href'), r'/library/doc-[0-9a-f]{12}\.html$')
        page.keyboard.press('Escape')
        self.assertFalse(page.is_visible('#found'))
        page.evaluate('document.querySelectorAll("#hits a").forEach(a => { a.dataset.old = 1; })')
        page.fill('#q', 'ппк')                         # Escape в поле поиска заодно очищает запрос
        page.wait_for_selector('#hits a:not([data-old])')   # список перерисовывается с задержкой
        self.assertTrue(page.is_visible('#found'))
        page.click('#found-status')                    # щелчок по самой панели и переход Tab внутри неё подсказки не убирают
        self.assertTrue(page.is_visible('#found'))
        page.focus('#hits a')
        self.assertTrue(page.is_visible('#found'))
        page.evaluate('document.activeElement.remove()')   # список перерисовали под фокусом: событие ухода не приходит
        page.focus('#play')
        self.assertFalse(page.is_visible('#found'))
        page.focus('#q')
        self.assertTrue(page.is_visible('#found'))
        page.click('h1')
        self.assertFalse(page.is_visible('#found'))
        self.assertEqual(self.errors, [])

    def test_practice_filter(self):
        page = self.open()
        if not page.locator('#pick').count():
            self.fail('отбора практик нет: в library-index.json у части работ не заполнены work или difficulty')
        index = json.loads(read(HERE / 'library-index.json'))
        works = sorted((p for p in index if p['kind'] in ('lab', 'practice')), key=lambda p: (p['kind'] != 'lab', p['number'] or ''))
        for work, level in (('Linux', ''), ('Linux', '3'), ('', '1'), ('Python', '2'), ('на бумаге', '3'), ('', '')):
            page.check(f'#pick [name=work][value="{work}"]')
            page.check(f'#pick [name=level][value="{level}"]')
            want = ['library/' + p['href'] for p in works if (not work or p['work'] == work) and (not level or str(p['difficulty']) == level)]
            self.assertEqual(page.locator('#works li:visible a').evaluate_all('all => all.map(a => a.getAttribute("href"))'), want)
            self.assertEqual(page.text_content('#picked'), 'Показаны все: 43' if len(want) == 43 else f'Показано: {len(want)} из 43' if want else 'Таких работ нет, снимите одно из условий')

    def test_practices_without_filter(self):
        """Пока у работ не заполнены поля отбора, список выводится без формы: сценарий не должен падать."""
        whole = read(ROOT / 'index.html')
        cut = re.sub(r'<form[^>]*id="pick".*?</form>', '', whole, flags=re.S)
        self.assertNotEqual(cut, whole)
        page = self.open()
        page.route('**/index.html', lambda r: r.fulfill(body=cut, content_type='text/html; charset=utf-8'))
        page.reload()
        self.assertEqual((page.locator('#pick').count(), page.locator('#works > li').count()), (0, 43))
        self.assertEqual(self.errors, [])

    def test_lost_page_works_in_folder(self):
        page = self.open('library/net/takoy.html')
        self.assertEqual(page.text_content('h1'), 'Страницы нет')
        self.assertNotEqual(page.evaluate("getComputedStyle(document.querySelector('.btn.main')).backgroundColor"), 'rgba(0, 0, 0, 0)')
        page.click('text=На главную')
        self.assertEqual(page.text_content('h1'), 'Из чего собран ваш продукт?')

    def test_scheme_text_fits(self):
        """Подпись не выходит за узел, подпись связи не задевает узлы, на телефоне шрифт не мельче 13 px."""
        look = '''() => { const svg = document.querySelector('#probe svg'); const box = e => e.getBoundingClientRect(); const out = []; const nodes = [...svg.querySelectorAll('.node')];
          nodes.forEach(n => { const r = box(n.querySelector('rect')); n.querySelectorAll('text').forEach(t => { const b = box(t); if (b.left < r.left || b.right > r.right || b.top < r.top || b.bottom > r.bottom) out.push(t.textContent); }); });
          svg.querySelectorAll('.edge-label').forEach(t => { const b = box(t); nodes.forEach(n => { const r = box(n.querySelector('rect')); if (b.left < r.right && r.left < b.right && b.top < r.bottom && r.top < b.bottom) out.push('связь ' + t.textContent); }); });
          return out; }'''
        page = self.open(width=390)
        files = sorted((ROOT / 'assets/course-diagrams').glob('*.svg'))
        self.assertEqual(len(files), 7)
        page.evaluate("document.body.innerHTML = '<div id=probe style=\"width:346px\"></div>'")
        for file in files:
            with self.subTest(file.name):
                page.evaluate('text => { document.getElementById("probe").innerHTML = text; document.querySelector("#probe svg").style.height = "auto"; }', read(file))
                page.evaluate('document.fonts.ready')
                self.assertEqual(page.evaluate(look), [])
                self.assertEqual(page.evaluate(TINY), [])
        page.evaluate('() => { document.querySelector("#probe .node text").textContent = "Очень длинная подпись, которая не помещается в узел"; }')
        self.assertEqual(page.evaluate(look), ['Очень длинная подпись, которая не помещается в узел'])

    def test_big_maps_open(self):
        for name, label in (('component-decision', 'Опознать'), ('supply-acceptance', 'Возврат поставщику')):
            page = self.open(f'diagrams/{name}.html')
            self.assertTrue(page.get_by_text(label, exact=True).first.is_visible())
            self.assertEqual(self.errors, [])
            page.click('text=Закрыть')
            page.wait_for_url('**/index.html#maps')


if __name__ == '__main__':
    unittest.main(verbosity=1)
