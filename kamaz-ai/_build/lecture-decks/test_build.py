# -*- coding: utf-8 -*-
"""Тесты сборки колод лекций: повторы рисунков, id на кадрах, тема, клавиши, кнопка полного экрана, подсказка на телефоне.

  python -X utf8 -m unittest test_build      # из папки lecture-decks; браузер – Chromium из Playwright без channel
"""
import base64, json, os, re, tempfile, unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

from playwright.sync_api import sync_playwright

import build

PX = 'data:image/png;base64,'
RED = PX + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='
SVG = 'data:image/svg+xml;base64,' + base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>').decode()
MARK = '<svg><defs><marker id="ar"></marker></defs><line marker-end="url(#ar)"></line><use href="#ar"></use><g style="fill:url(&quot;#ar&quot;)"></g><use href="#i-x"></use></svg>'


def slide(inner, n=1):
    return f'<section class="slide" data-at="{n}"><h2>Кадр {n}</h2><div class="body">{inner}</div></section>'


class SameImages(unittest.TestCase):
    def test_repeats_lose_source(self):
        got = build.same_images(f'<img src="{RED}" alt="А"><img src="{SVG}" alt="Б"><img src="{RED}" alt="В"><img src="{RED}">')
        self.assertEqual(got, f'<img src="{RED}" data-img="1" alt="А"><img src="{SVG}" alt="Б"><img data-same="1" alt="В"><img data-same="1">')

    def test_two_pictures(self):
        got = build.same_images(f'<img src="{RED}"><img src="{SVG}"><img src="{SVG}"><img src="{RED}">')
        self.assertEqual(re.findall(r'data-(?:img|same)="\d"', got), ['data-img="1"', 'data-img="2"', 'data-same="2"', 'data-same="1"'])

    def test_nothing_to_do(self):
        page = f'<img src="{RED}"><img src="a.png"><img src="a.png">'
        self.assertEqual(build.same_images(page), page)


class OwnIds(unittest.TestCase):
    def test_second_frame_gets_number(self):
        first, plain, third = slide(MARK, 1), slide('<p>без рисунка</p>', 2), slide(MARK, 3)
        self.assertEqual(build.repeated_ids(first + plain + third), ['ar'])
        got = build.own_ids(first + plain + third)
        self.assertTrue(got.startswith(first + plain))
        self.assertEqual(got[len(first + plain):], third.replace('id="ar"', 'id="ar-3"').replace('#ar', '#ar-3'))
        self.assertEqual(build.repeated_ids(got), [])

    def test_similar_name_is_kept(self):
        self.assertIn('url(#ar2)', build.own_ids(slide('<i id="ar"></i>') + slide('<i id="ar"></i><b style="fill:url(#ar2)"></b>', 2)))


class WholeDeck(unittest.TestCase):
    """Сборка целиком на колоде из одного слайда с двумя шагами."""
    def run_main(self, inner):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp, 'src', '99')
            src.mkdir(parents=True)
            Path(tmp, 'day').mkdir()
            Path(tmp, 'day', 'a.png').write_bytes(base64.b64decode(RED[len(PX):]))
            Path(tmp, 'lecdeck.css').write_text(Path(build.HERE, 'lecdeck.css').read_text(encoding='utf-8'), encoding='utf-8')
            (src / 'timed.tsv').write_text('1\t0\t00:00\tРаз\n2\t10\t00:10\tДва\n', encoding='utf-8')
            (src / 'timed.json').write_text('{"total": 20}', encoding='utf-8')
            (src / '01.html').write_text(f'<section class="slide" data-steps="1,2"><h2>Проба</h2><div class="body"><img src="@day/a.png" alt="">{inner}'
                                         '<p class="st">один</p><p class="st">два</p></div></section>', encoding='utf-8')
            decks = {'99': {'day': 'day', 'file': 'Проба', 'title': 'Проба', 'footer': 'подвал'}}
            with mock.patch.multiple(build, HERE=tmp, COURSE=tmp, WORK=os.path.join(tmp, 'w'), DECKS=decks), \
                    mock.patch('sys.argv', ['build.py', '99', '--no-png']), self.assertRaises(SystemExit) as end:
                build.main()
            return end.exception.code, Path(tmp, 'w', 'd99', 'Проба.html').read_text(encoding='utf-8'), Path(tmp, 'w', 'd99', 'report.txt').read_text(encoding='utf-8')

    def test_steps_share_picture(self):
        code, page, report = self.run_main('<svg width="9" height="9"><marker id="m"></marker><path marker-end="url(#m)"></path></svg>')
        self.assertEqual((code, page.count(RED), page.count('data-same="1"')), (0, 1, 1), report)
        self.assertEqual(re.findall(r'(?:id="|url\(#)(m[-\d]*)', page), ['m', 'm', 'm-2', 'm-2'])

    def test_repeat_inside_frame_stops_build(self):
        code, _, report = self.run_main('<i id="m"></i><i id="m"></i>')
        self.assertEqual(code, 1)
        self.assertIn('id «m» повторяется в готовой колоде', report)


class InBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        cls.browser = cls.pw.chromium.launch()
        cls.addClassCleanup(cls.browser.close)
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        body = build.same_images(slide(f'<img src="{RED}" alt="">', 1) + slide('<a href="#1">ссылка</a>', 2) + slide(f'<img src="{RED}" alt="">', 3))
        css = Path(build.HERE, 'lecdeck.css').read_text(encoding='utf-8')
        Path(cls.tmp.name, 'deck.html').write_text(build.page('Проба', body, '', css), encoding='utf-8')
        Path(cls.tmp.name, 'frame.html').write_text('<iframe src="deck.html" style="width:900px;height:600px"></iframe>', encoding='utf-8')

    def open(self, tail='', hour=12, size=(1280, 772), saved=None, name='deck.html'):
        ctx = self.browser.new_context(viewport={'width': size[0], 'height': size[1]})
        self.addCleanup(ctx.close)
        now = datetime(2026, 12, 26, hour)
        ctx.clock.install(time=now)
        if saved:
            theme, left = saved
            ctx.add_init_script('localStorage.getItem("kamaz-theme-manual")||localStorage.setItem("kamaz-theme-manual",%s)'
                                % json.dumps(json.dumps({'theme': theme, 'until': (now.timestamp() + left) * 1000})))
        pg = ctx.new_page()
        pg.goto(Path(self.tmp.name, name).as_uri() + tail)
        return pg

    def theme(self, pg):
        return pg.evaluate('document.documentElement.dataset.theme')

    def test_link_to_repeated_frame_shows_picture(self):
        pg = self.open('#3')
        self.assertEqual(pg.locator('#cnt').inner_text(), '3 / 3')
        img = pg.locator('.slide.on img')
        img.evaluate('e=>e.decode()')
        self.assertEqual(img.evaluate('e=>[e.naturalWidth,e.naturalHeight]'), [1, 1])

    def test_theme_by_clock_and_by_choice(self):
        for hour, saved, want in ((6, None, 'dark'), (7, None, 'light'), (19, None, 'light'), (20, None, 'dark'),
                                  (12, ('dark', 60), 'dark'), (21, ('light', 60), 'light'),
                                  (12, ('dark', -60), 'light'), (12, ('синяя', 60), 'light')):
            with self.subTest(hour=hour, saved=saved):
                self.assertEqual(self.theme(self.open(hour=hour, saved=saved)), want)

    def test_button_saves_choice_until_switch(self):
        for hour, day, until in ((7, 26, 20), (12, 26, 20), (20, 27, 7), (22, 27, 7), (3, 26, 7)):
            with self.subTest(hour=hour):
                pg = self.open(hour=hour)
                was = self.theme(pg)
                pg.click('#theme')
                want = {'light': 'dark', 'dark': 'light'}[was]
                self.assertEqual(self.theme(pg), want)
                self.assertEqual(json.loads(pg.evaluate('localStorage.getItem("kamaz-theme-manual")')),
                                 {'theme': want, 'until': datetime(2026, 12, day, until).timestamp() * 1000})
                self.assertEqual(pg.locator('#theme').inner_text(), {'dark': '☀', 'light': '☾'}[want])

    def test_other_page_changes_theme(self):
        pg = self.open()
        say = """([k, v]) => { v === null ? localStorage.clear() : localStorage.setItem('kamaz-theme-manual', v);
                               dispatchEvent(new StorageEvent('storage', {key: k})) }"""
        dark = json.dumps({'theme': 'dark', 'until': datetime(2026, 12, 26, 20).timestamp() * 1000})
        pg.evaluate(say, ['другой ключ', dark])
        self.assertEqual(self.theme(pg), 'light')
        pg.evaluate(say, ['kamaz-theme-manual', dark])
        self.assertEqual((self.theme(pg), pg.locator('#theme').inner_text()), ('dark', '☀'))
        pg.evaluate(say, [None, None])
        self.assertEqual((self.theme(pg), pg.locator('#theme').inner_text()), ('light', '☾'))

    def test_space_presses_focused_button(self):
        pg = self.open()
        pg.keyboard.press('Space')
        self.assertEqual(pg.locator('#cnt').inner_text(), '2 / 3')
        pg.focus('#theme')
        pg.keyboard.press('Space')
        self.assertEqual((pg.locator('#cnt').inner_text(), self.theme(pg)), ('2 / 3', 'dark'))
        for key, want in (('ArrowRight', 3), ('Home', 1), ('End', 3), ('PageUp', 2), ('PageDown', 3), ('ArrowLeft', 2)):
            pg.keyboard.press(key)
            self.assertEqual(pg.locator('#cnt').inner_text(), f'{want} / 3', key)

    def test_full_screen_button(self):
        pg = self.open()
        self.assertTrue(pg.locator('#full').is_visible())
        pg.click('#full')
        pg.wait_for_function('document.fullscreenElement!==null')
        pg.click('#full')
        pg.wait_for_function('document.fullscreenElement===null')
        self.assertFalse(self.open(name='frame.html').frame_locator('iframe').locator('#full').is_visible())

    def test_phone(self):
        pg = self.open(size=(390, 844))
        turn, stage = pg.locator('.turn'), pg.locator('.slide.on')
        self.assertEqual(turn.inner_text(), 'Поверните телефон – слайд станет крупнее')
        a, b, nav = stage.bounding_box(), turn.bounding_box(), pg.locator('.navb').bounding_box()
        self.assertTrue(0 < b['y'] - (a['y'] + a['height']) < 30, (a, b))
        self.assertLess(b['y'] + b['height'], nav['y'])
        for sel in ('#prev', '#next', '#theme', '#full'):
            box = pg.locator(sel).bounding_box()
            self.assertGreaterEqual(min(box['width'], box['height']), 44, sel)
        for size in ((844, 390), (1280, 772)):
            self.assertFalse(self.open(size=size).locator('.turn').is_visible(), size)

    def test_dark_picture_is_dimmed(self):
        for hour, want in ((12, 'none'), (22, 'brightness(0.86)')):
            self.assertEqual(self.open(hour=hour).locator('.slide.on img').evaluate('e=>getComputedStyle(e).filter'), want)


if __name__ == '__main__':
    unittest.main()
