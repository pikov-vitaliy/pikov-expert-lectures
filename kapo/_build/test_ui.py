"""Проверки library.js в браузере: python -X utf8 test_ui.py

Нужен Playwright со своей сборкой Chromium (chromium.launch() без channel). Сайт – образец из test_build.py,
стили и сценарии – настоящие. Сеть не используется.
"""
import functools
import http.server
import json
import shutil
import threading
import unittest

from playwright.sync_api import sync_playwright

import test_build
from test_build import M11, Site, library, note, run

PRACTICE, LAB = '03 Практикум/П01. Стенд.md', '03 Практикум/Лаборатория проверки состава.md'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        """Журнал запросов не нужен."""


class Http(http.server.ThreadingHTTPServer):
    request_queue_size = 128          # при обычных пяти Windows отказывает в подключении, и страница остаётся без стилей


class Interface(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        holder = unittest.TestCase()
        cls.addClassCleanup(holder.doCleanups)
        many = {f'04 Инструменты/Пила {i:02}.md': note(f'Пила {i:02}', 'Лобзик, жесть.' + ' Дюжина.' * (i < 12), category='sbom-gen') for i in range(70)}
        many['04 Инструменты/Имена.md'] = note('Проверка C++ и CVE-2021-23337, пункт 5.16.3', category='sbom-gen')
        cls.site = Site(holder, notes=many)
        for name in ('library.js', 'library.css', 'tokens.css', 'theme.js'):
            shutil.copy(test_build.HERE.parent / 'assets' / name, cls.site.root / 'assets' / name)
        shutil.copytree(test_build.HERE.parent / 'assets/fonts', cls.site.root / 'assets/fonts', dirs_exist_ok=True)
        code, text = run(library, '--root', cls.site.root)
        assert code == 0, text
        cls.site.build()
        server = Http(('127.0.0.1', 0), functools.partial(Quiet, directory=str(cls.site.root)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)
        cls.address = f'http://127.0.0.1:{server.server_port}/library/'
        player = sync_playwright().start()
        cls.addClassCleanup(player.stop)
        cls.browser = player.chromium.launch()
        cls.addClassCleanup(cls.browser.close)

    def open(self, path='index.html', width=1440, cut=None, **options):
        context = self.browser.new_context(viewport={'width': width, 'height': 900}, **options)
        self.addCleanup(context.close)
        context.set_default_timeout(5000)
        context.route(lambda url: '127.0.0.1' not in url, lambda route: route.abort())
        page = context.new_page()
        self.errors = []
        page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.addCleanup(lambda: self.assertEqual(self.errors, []))
        lost = []
        page.on('requestfailed', lambda r: lost.append(f'{r.url} {r.failure}') if '127.0.0.1' in r.url else None)
        if cut:
            page.route(f'**/{cut}', lambda r: r.abort())
        page.goto(self.address + (self.site.index[path]['href'] if path in self.site.index else path))
        self.assertEqual(lost, [], 'страница открылась не со всеми файлами')
        return page

    def test_open_names_lost_file(self):
        with self.assertRaisesRegex(AssertionError, 'library.css'):
            self.open(cut='library.css')

    def search(self, page, text, scope='main'):
        page.fill(f'{scope} input[type=search]', text)
        self.answered(page, scope)
        return page.inner_text(f'{scope} .found')

    def answered(self, page, scope='main'):
        """Ждёт, пока список ответит запросу в поле: aria-busy ставится сразу при вводе и снимается вместе с выдачей."""
        page.wait_for_function('s => !document.querySelector(s + " .results").hasAttribute("aria-busy")', arg=scope)

    def test_library_search(self):
        page = self.open()
        self.assertEqual(self.search(page, 'лобзик'), 'Найдено: 70 страниц')
        self.assertEqual(page.locator('.results a:not(.btn)').count(), 60)
        self.assertFalse(page.is_visible('.specs'))
        page.click('text=Показать ещё')
        self.assertEqual(page.locator('.results a').count(), 70)
        self.assertEqual(page.evaluate('[...document.querySelectorAll(".results a")].indexOf(document.activeElement)'), 60)
        self.assertEqual(self.search(page, 'дюжина'), 'Найдено: 12 страниц')
        self.assertEqual(self.search(page, 'цветочек'), 'Ничего не найдено. Попробуйте одно слово, номер пункта или другое написание.')
        self.assertEqual(self.search(page, 'сбом'), 'Найдено: 2 страницы')
        self.assertEqual(page.locator('.results mark').first.inner_text(), 'SBOM')
        self.assertEqual(page.locator('.r-kind').first.inner_text(), 'Термин')
        self.assertTrue(page.url.endswith('?q=%D1%81%D0%B1%D0%BE%D0%BC'))
        self.assertEqual(self.search(page, 'ж'), 'Ничего не найдено. Попробуйте одно слово, номер пункта или другое написание.')
        page.fill('main input[type=search]', '')
        self.answered(page)
        self.assertEqual([page.is_visible('.specs'), page.is_visible('.results'), page.inner_text('main .found')], [True, False, ''])

    def test_library_filters(self):
        page = self.open('index.html?q=стенд&section=03 Практикум')
        page.wait_for_selector('.results li')
        self.assertEqual([page.locator('.results a').count(), page.locator('.r-kind').first.inner_text()], [1, 'Практика · сложность базовая · Python 3 · 30 мин'])
        page.fill('main input[type=search]', '')
        page.select_option('[name=level]', '2')
        page.wait_for_function('document.querySelectorAll(".results a").length === 1')
        self.assertIn('Чтение полей', page.inner_text('.results'))
        page.press('main input[type=search]', 'Enter')           # запрос пуст, список – от фильтра: переходить некуда
        self.answered(page)
        self.assertEqual(page.evaluate('document.activeElement.type'), 'search')
        page.select_option('[name=work]', 'Python')
        page.wait_for_function('/Ничего/.test(document.querySelector("main .found").textContent)')
        page.select_option('[name=section]', '')
        page.wait_for_selector('.specs')
        self.assertFalse(page.is_visible('[name=level]'))
        self.assertEqual(page.locator('.spec:visible').count(), 11)

    def test_section_and_anchor(self):
        page = self.open('index.html?section=07 CodeScoring')
        self.assertEqual(page.locator('.spec:visible').count(), 1)
        self.assertEqual(page.locator('.spec[open]').count(), 1)
        page = self.open('index.html?section=99')
        self.assertEqual([page.locator('.spec:visible').count(), page.evaluate('document.querySelector("[name=section]").selectedIndex')], [11, 0])
        self.assertEqual(self.open('index.html#s04').locator('#s04[open]').count(), 1)

    def test_index_loads_only_when_needed(self):
        page = self.open()
        self.assertEqual(page.evaluate('performance.getEntriesByType("resource").filter(x => /search-index/.test(x.name)).length'), 0)

    def test_failed_index_is_explained(self):
        page = self.open()
        page.route('**/search-index.json', lambda route: route.fulfill(status=500))
        self.assertEqual(self.search(page, 'SBOM'), 'Поиск не загрузился. Проверьте соединение и повторите или откройте список по разделам.')
        self.assertTrue(page.is_visible('.specs'))
        page.unroute('**/search-index.json')
        self.assertEqual(self.search(page, 'сбом'), 'Найдено: 2 страницы')

    def test_damaged_index_can_be_loaded_again(self):
        page = self.open()
        good = json.loads(self.site.outputs['assets/search-index.json'])
        page.route('**/search-index.json', lambda route: route.fulfill(json={**good, 'lists': '?' + good['lists'][1:]}))
        self.assertIn('Поиск не загрузился', self.search(page, 'SBOM'))
        page.unroute('**/search-index.json')
        self.assertEqual(self.search(page, 'сбом'), 'Найдено: 2 страницы')

    def test_found_words_are_marked(self):
        page = self.open()
        for query, marks in (('C++', ['C++']), ('cve-2021-23337', ['CVE-2021-23337']), ('23337', ['23337']), ('5.16', ['5.16']), ('cve пункт', ['CVE', 'пункт']), ('cve cve-2021', ['CVE-2021']), ('проверка', ['Проверка'])):
            with self.subTest(query):
                self.search(page, query)
                name = page.locator('.r-name', has_text='Проверка C++ и CVE-2021-23337, пункт 5.16.3')
                self.assertEqual((name.count(), name.locator('mark').all_inner_texts()), (1, marks))

    def slow(self, path):
        """Страница, где указатель поиска приходит только по команде release()."""
        page = self.open(path)
        page.evaluate("""() => { const real = window.fetch; window.fetch = (...a) => new Promise(done => { window.release = () => done(real(...a)); }); }""")
        return page

    def test_enter_belongs_to_its_query(self):
        """Enter нажат, а пока указатель грузился, запрос изменили или окно закрыли: перехода по старому запросу нет."""
        change = 's => { const field = document.querySelector(s + " input[type=search]"); field.value = "лобзик"; field.dispatchEvent(new Event("input", { bubbles: true })); }'
        page = self.slow('index.html')
        page.fill('main input[type=search]', 'SBOM')
        page.keyboard.press('Enter')
        page.evaluate(change, 'main')
        page.evaluate('window.release()')
        self.answered(page)
        self.assertEqual([page.evaluate('document.activeElement.type'), page.inner_text('main .found')], ['search', 'Найдено: 70 страниц'])
        for act in ('change', 'later', 'close', 'none'):
            with self.subTest(act):
                page = self.slow(PRACTICE)
                page.keyboard.press('/')
                page.fill('dialog input', 'SBOM')
                page.keyboard.press('Enter')
                if act == 'none':                       # тот же порядок без помех: переход есть
                    page.evaluate('window.release()')
                    page.wait_for_url('**/' + self.site.index['02 Справочник/Глоссарий/SBOM.md']['href'])
                    continue
                if act in ('change', 'later'):
                    page.evaluate(change, 'dialog')
                    if act == 'later':                  # новый поиск тоже успел начаться и ждёт указатель
                        page.wait_for_timeout(200)
                    page.evaluate('window.release()')
                else:
                    page.evaluate('() => { document.querySelector("dialog").close(); window.release(); }')
                    page.wait_for_timeout(300)
                    page.keyboard.press('/')            # окно открыли снова: выдача отвечает тому, что в поле
                self.answered(page, 'dialog')
                self.assertEqual([page.url.rsplit('/', 1)[1], page.inner_text('dialog .found')], [self.site.index[PRACTICE]['href'], 'Найдено: 2 страницы' if act == 'close' else 'Найдено: 70 страниц'])

    def test_finder(self):
        page = self.open(PRACTICE)
        page.keyboard.press('/')
        page.wait_for_selector('dialog[open]')
        self.assertEqual(self.search(page, 'лобзик', 'dialog'), 'Найдено: 70 страниц')
        self.assertEqual(page.locator('dialog .results a:not(.btn)').count(), 12)
        self.assertEqual(page.locator('dialog .more a').get_attribute('href'), self.address + 'index.html?q=%D0%BB%D0%BE%D0%B1%D0%B7%D0%B8%D0%BA')
        self.search(page, 'дюжина', 'dialog')
        self.assertEqual([page.locator('dialog .results li').count(), page.locator('dialog .more').count()], [12, 0])
        self.search(page, 'лобзик', 'dialog')
        page.keyboard.press('ArrowDown')
        page.keyboard.press('ArrowDown')
        place = 'x => [...document.querySelectorAll("dialog .results a")].indexOf(document.activeElement)'
        self.assertEqual(page.evaluate(place), 1)
        page.keyboard.press('ArrowUp')
        page.keyboard.press('ArrowUp')
        self.assertEqual(page.evaluate('document.activeElement.type'), 'search')
        page.keyboard.type('/')
        self.assertEqual(page.input_value('dialog input'), 'лобзик/')
        page.keyboard.press('ArrowDown')
        page.keyboard.press('Escape')
        page.wait_for_function('!document.querySelector("dialog").open')
        page.click('[data-find]')
        self.search(page, 'SBOM', 'dialog')
        page.keyboard.press('Enter')
        page.wait_for_url('**/' + self.site.index['02 Справочник/Глоссарий/SBOM.md']['href'])

    def test_escape_returns_to_field(self):
        page = self.open()
        self.search(page, 'SBOM')
        page.keyboard.press('Enter')
        page.wait_for_function('document.activeElement.tagName === "A"')
        page.keyboard.press('Escape')
        self.assertEqual(page.evaluate('document.activeElement.type'), 'search')

    def test_done_mark(self):
        page = self.open(PRACTICE)
        self.assertEqual(page.inner_text('.done p'), 'Работа П01. Отметка хранится только в этом браузере, на другом устройстве её не будет.')
        page.click('.done button')
        page.reload()
        self.assertEqual([page.locator('.menu .is-done').count(), page.inner_text('.done button'), page.get_attribute('.done button', 'aria-pressed')], [1, 'Пройдено. Снять отметку', 'true'])
        page.click('.done button')
        self.assertEqual([page.locator('.is-done').count(), page.evaluate('localStorage.getItem("kapo-done")')], [0, '[]'])

    def test_checkboxes(self):
        page = self.open(LAB)
        boxes = page.locator('.check input')
        self.assertEqual([boxes.nth(0).is_checked(), boxes.nth(1).is_checked(), boxes.nth(0).is_enabled()], [False, True, True])
        boxes.nth(0).check()
        page.reload()
        self.assertEqual([boxes.nth(0).is_checked(), boxes.nth(1).is_checked()], [True, True])
        page.click('text=Снять все')
        page_id = page.get_attribute('article', 'data-page')
        self.assertEqual([boxes.nth(0).is_checked(), page.evaluate('localStorage.getItem("kapo-checks")'), page.is_visible('text=Снять все')], [False, '{"%s":[]}' % page_id, False])
        page.reload()                                   # второй пункт отмечен в самой заметке: снятая отметка не возвращается
        self.assertEqual([boxes.nth(0).is_checked(), boxes.nth(1).is_checked(), page.is_visible('text=Снять все')], [False, False, False])
        boxes.nth(0).check()
        page.reload()
        self.assertEqual([boxes.nth(0).is_checked(), boxes.nth(1).is_checked()], [True, False])

    def test_theme_choice(self):
        """Выбор темы держится до 20:00 при любом состоянии хранилища и не держится после."""
        old = 'localStorage.setItem("kapo-theme", JSON.stringify({theme: "light", until: 1}));'
        deny = 'Storage.prototype.setItem = () => { throw new Error("нет места"); };'
        cases = {'хранилище работает': '', 'просроченная запись': old, 'запись запрещена': deny, 'просроченная запись и запрет': old + deny, 'чужая тема': 'localStorage.setItem("kapo-theme", JSON.stringify({theme: "сепия", until: 4e12}));' + deny, 'испорченная запись': 'localStorage.setItem("kapo-theme", "{");' + deny,
                 'хранилище закрыто': 'Storage.prototype.getItem = () => { throw new Error("закрыто"); };' + deny}
        for name, start in cases.items():
            with self.subTest(name):
                page = self.open(PRACTICE)
                page.clock.install(time='2026-12-26T12:00:00')
                page.add_init_script(start or '0')
                page.reload()
                theme = lambda: page.evaluate('document.documentElement.dataset.theme')
                self.assertEqual(theme(), 'light')
                page.click('[data-theme-toggle]')
                page.clock.run_for(61000)
                self.assertEqual(theme(), 'dark')
                page.click('[data-theme-toggle]')
                page.clock.run_for(61000)
                self.assertEqual(theme(), 'light')
                page.clock.run_for(8 * 3600 * 1000 + 61000)          # после 20:00 – снова по часам
                self.assertEqual(theme(), 'dark')

    def test_copy(self):
        page = self.open('04 Инструменты/Syft.md', permissions=['clipboard-read', 'clipboard-write'])
        page.click('.code button')
        page.wait_for_selector('text=Скопировано')
        self.assertEqual(page.evaluate('navigator.clipboard.readText()'), 'syft [[не ссылка]] | jq "**"')

    def test_menu_on_phone(self):
        page = self.open(PRACTICE, 390)
        self.assertFalse(page.is_visible('.menu'))
        page.click('[data-menu-open]')
        self.assertTrue(page.is_visible('.menu'))
        page.keyboard.press('Shift+Tab')
        self.assertEqual(page.evaluate('document.activeElement === [...document.querySelectorAll(".menu a")].pop()'), True)
        page.keyboard.press('Tab')
        self.assertEqual(page.inner_text(':focus'), 'Закрыть')
        page.keyboard.press('Tab')
        page.keyboard.press('Tab')
        page.keyboard.press('Shift+Tab')
        self.assertEqual(page.evaluate('[...document.querySelectorAll(".menu a")].indexOf(document.activeElement)'), 1)
        page.click('.menu .grp >> nth=0')
        self.assertTrue(page.is_visible('.menu'))
        page.mouse.click(385, 500)
        self.assertFalse(page.is_visible('.menu'))
        page.click('[data-menu-open]')
        page.keyboard.press('Escape')
        self.assertEqual([page.is_visible('.menu'), page.inner_text(':focus')], [False, 'Разделы'])

    def test_menu_opened_by_address(self):
        """Адрес с #menu открывает меню, а закрыть его можно кнопкой и клавишей Escape."""
        page = self.open(self.site.index[PRACTICE]['href'] + '#menu', 390)
        self.assertEqual([page.is_visible('.menu'), page.inner_text(':focus')], [True, 'Закрыть'])
        page.click('[data-menu-close]')
        self.assertEqual([page.is_visible('.menu'), page.url], [False, self.address + self.site.index[PRACTICE]['href']])
        page.evaluate('location.hash = "#menu"')
        page.wait_for_selector('.menu')
        page.keyboard.press('Escape')
        self.assertFalse(page.is_visible('.menu'))
        page.reload()
        self.assertFalse(page.is_visible('.menu'))
        wide = self.open(self.site.index[PRACTICE]['href'] + '#menu')
        self.assertEqual([wide.is_visible('.menu'), wide.locator('.menu.is-open').count()], [True, 0])

    def test_menu_shows_current_page(self):
        page = self.open('04 Инструменты/Пила 60.md')
        self.assertTrue(page.evaluate('(() => { const m = document.querySelector(".menu").getBoundingClientRect(), a = document.querySelector(".menu [aria-current=page]").getBoundingClientRect(); return a.top > m.top && a.bottom < m.bottom; })()'))

    def test_contents_follow_reading(self):
        page = self.open('05 Нормативка/ГОСТ Р.md')
        self.assertEqual(page.locator('.toc').count(), 0)          # один заголовок – оглавление ни к чему
        page = self.open(M11 + '00 Карта модуля.md')
        page.wait_for_function('document.querySelector(".toc [aria-current]")')
        self.assertEqual(page.inner_text('.toc [aria-current]'), 'Ситуация')

    def test_print_opens_answers(self):
        page = self.open(M11 + '04 Контрольные вопросы.md')
        self.assertEqual(page.locator('details.callout[open]').count(), 0)
        page.evaluate('dispatchEvent(new Event("beforeprint"))')
        self.assertEqual(page.locator('details.callout[open]').count(), 1)
        page.evaluate('dispatchEvent(new Event("afterprint"))')
        self.assertEqual(page.locator('details.callout[open]').count(), 0)

    def test_fits_every_width(self):
        for width in (1440, 1100, 1000, 820, 768, 390, 320):
            for path in ('index.html', PRACTICE, '05 Нормативка/ГОСТ Р.md', M11 + '00 Карта модуля.md'):
                with self.subTest(width=width, path=path):
                    self.assertEqual(self.open(path, width).evaluate('document.documentElement.scrollWidth - innerWidth'), 0)

    def test_without_scripts(self):
        page = self.open(PRACTICE + '', 390, java_script_enabled=False)
        page.goto(page.url + '#menu')
        self.assertTrue(page.is_visible('.menu'))
        self.assertIn('Что сдать', page.inner_text('main'))


if __name__ == '__main__':
    unittest.main()
