"""Проверка собранного сайта в браузере: ширина страниц, ошибки, расписание, схемы крупно, самопроверка, тренировка, фильтры, слайды и суфлёр в двух окнах,
общий суфлёр (разделы, поиск, время, пересчёт, контраст), смена темы по часам, клавиатура, испорченная память браузера, обращения наружу и политика CSP.

  python _build/qa_site.py [--shots ПАПКА]

Браузер – chromium.launch() без channel. Коды выхода: 0 – всё сошлось, 1 – есть нарушения, 3 – проверить не удалось.
"""
import functools
import json
import http.server
import re
import sys
import threading
from pathlib import Path

from playwright.sync_api import TimeoutError, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
KEY = 'fstec-sdlc-theme'
OUTSIDE = re.compile(r'^(?:https?|wss?)://(?!127\.0\.0\.1[:/])')
COUNTER = 'https://mc.yandex.ru/'  # наружу сайт обращается только к счётчику
CSP = re.search(r'Header always set Content-Security-Policy "([^"]+)"', (ROOT / '.htaccess').read_text(encoding='utf-8'))
PROBE = '''<!DOCTYPE html><title>Проба</title><img src="https://example.invalid/a.png" alt=""><script src="https://mc.yandex.ru/ok.js"></script>
<script>fetch('https://mc.yandex.com/a').catch(() => 0); new WebSocket('wss://mc.yandex.com/b')</script>'''
# номер единственного слайда, который виден на своём месте целиком; пусто, несколько сразу или мимо – 0
SHOWN = """(all => { const place = document.querySelector('.show .screen, body:not(.show) .thumb, .stage'); if (!place) return 0; const box = place.getBoundingClientRect(), seen = all.filter(s => s.checkVisibility({visibilityProperty: true, opacityProperty: true}));
    const r = seen.length === 1 && seen[0].getBoundingClientRect(); return r && r.width > 100 && r.height > 50 && r.left > box.left - 2 && r.top > box.top - 2 && r.right < box.right + 2 && r.bottom < box.bottom + 2 ? all.indexOf(seen[0]) + 1 : 0; })([...document.querySelectorAll('.slide')])"""
THEME = 'document.documentElement.dataset.theme'
NO_STORAGE = "Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('нет доступа', 'SecurityError') }})"
bad, done, outside, broken_csp = [], 0, [], []


def check(ok, what):
    global done
    done += 1
    if not ok:
        bad.append(what)
        print('НАРУШЕНИЕ:', what)


class Files(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'          # одно соединение на много файлов: иначе за прогон их тысячи, и Windows отвечает браузеру ERR_NO_BUFFER_SPACE

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', CSP.group(1))
        super().end_headers()

    def do_GET(self):
        if self.path != '/qa-probe.html':
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(PROBE.encode())))
        self.end_headers()
        self.wfile.write(PROBE.encode())


class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # браузер закрыл страницу, не дочитав файл
            super().handle_error(request, client_address)


def gone(page, selector):
    # событие close у окна приходит отдельной задачей браузера, поэтому сразу после нажатия окно ещё может быть в странице
    try:
        page.locator(selector).wait_for(state='detached', timeout=2000)
    except TimeoutError:
        return False
    return True


def hold(*pages):
    """Сообщения между окнами задерживаются в пути, пока не отпустит release()."""
    for p in pages:
        p.evaluate('window.held = []')


def release(*pages):
    for p in pages:
        p.evaluate("() => { const all = held; held = null; all.forEach(e => dispatchEvent(new MessageEvent('message', {data: e.data, source: e.source}))); }")


def out(url):
    if not url.startswith(COUNTER):
        outside.append(url)


def context(browser, w=1440, h=900, dark=False, clock=None, **more):
    """clock – часы страницы: тема не задана заранее, время идёт только по run_for."""
    c = browser.new_context(viewport={'width': w, 'height': h}, **more)
    c.route(OUTSIDE, lambda r: (out(r.request.url), r.abort()))
    c.route_web_socket(OUTSIDE, lambda s: out(s.url))  # без connect_to_server соединения наружу нет
    c.expose_binding('qaCsp', lambda _, what: broken_csp.append(what))
    c.add_init_script("addEventListener('securitypolicyviolation', e => qaCsp(location.pathname + ': ' + e.effectiveDirective + ' ' + e.blockedURI))")
    c.add_init_script("addEventListener('message', e => { if (window.held) { held.push(e); e.stopImmediatePropagation(); } })")
    if clock:
        c.clock.install(time=clock)
    else:
        c.add_init_script(f"if (!localStorage.getItem('{KEY}')) localStorage.setItem('{KEY}', JSON.stringify({{t: '{'dark' if dark else 'light'}', u: Date.now() + 8e7}}))")
    return c


def foreign(urls):
    """Всё, что не с этого сайта и не с диска, включая счётчик."""
    return sorted(u for u in urls if OUTSIDE.match(u))


def probe(browser, base):
    """Проверка обращений наружу сама видит заведомо плохую страницу."""
    c, asked = context(browser), []
    c.on('request', lambda r: asked.append(r.url))
    page = c.new_page()
    page.goto(base + 'qa-probe.html')
    page.wait_for_timeout(300)
    c.close()
    got = sorted(outside), list(broken_csp), foreign(asked)
    outside.clear()
    broken_csp.clear()
    return got == (['https://mc.yandex.com/a', 'wss://mc.yandex.com/b'], ['/qa-probe.html: img-src https://example.invalid/a.png'], ['https://example.invalid/a.png', 'https://mc.yandex.com/a', 'https://mc.yandex.ru/ok.js']), got


def probe_shown(browser, base):
    """Проверка слайда сама видит заведомо плохой показ: класс у слайда верный, а на экране не то."""
    c = context(browser)
    got = []
    for name, slide in (('lesson-1.html', '.deck .slide'), ('slides-1.html', '.deck .slide'), ('prompter-1.html', '.thumb .slide'), ('prompter-1.html#show-0', '.screen .slide')):
        for css in ('', f'{slide}.on{{visibility:hidden}}', f'{slide}{{visibility:visible}}', f'{slide}.on{{left:3000px}}', f'{slide}.on{{display:none}}', f'{slide}.on{{opacity:0}}', f'{slide}.on{{width:0;padding:0}}'):
            page = c.new_page()
            page.goto(base + name)
            page.evaluate("css => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); }", css.replace('}', '!important}'))
            got.append((name, css, page.evaluate(SHOWN)))
            page.close()
    c.close()
    return all(n == (0 if css else 1) for _, css, n in got), got


def until(page, js, what):
    # page.wait_for_function внутри страницы вызывает eval, а политика CSP сайта его запрещает
    for _ in range(40):
        if page.evaluate(js):
            break
        page.wait_for_timeout(50)
    check(page.evaluate(js), what)


def watch(page, errors):
    # причина: на странице, открытой с диска, браузер не даёт загрузить шрифт заранее и пишет об этом в консоль; сам показ от этого не зависит
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and not page.url.startswith('file:') and not m.location['url'].startswith(COUNTER) else None)


def layout(browser, base, pages, shots):
    for w, h in ((1440, 900), (768, 1024), (390, 844)):
        for dark in (False, True):
            c = context(browser, w, h, dark)
            for name in pages:
                page, errors = c.new_page(), []
                watch(page, errors)
                page.goto(base + name)
                page.evaluate('document.fonts.ready.then(() => 1)')
                got = page.evaluate('''() => ({over: document.documentElement.scrollWidth - document.documentElement.clientWidth, theme: document.documentElement.dataset.theme, h1: document.querySelectorAll('h1').length,
                    alt: [...document.images].filter(i => !i.hasAttribute('alt')).length, dead: [...document.images].filter(i => i.complete && !i.naturalWidth).length,
                    small: [...document.querySelectorAll('main p, main li, main td, main th, main dd')].filter(x => x.offsetParent && !x.closest('.slide,svg') && x.textContent.trim() && parseFloat(getComputedStyle(x).fontSize) < 13).length,
                    cut: [...document.querySelectorAll('main td, main th, .card, .btn, .chip')].filter(x => x.offsetParent && !x.closest('.slide') && x.scrollWidth > x.clientWidth + 2).map(x => x.textContent.trim().slice(0, 40)).slice(0, 3)})''')
                at = f'{name} {w}' + (' тёмная' if dark else '')
                check(got['over'] <= 0, f'{at}: прокрутка вбок {got["over"]} px')
                check(got['theme'] == ('dark' if dark else 'light'), f'{at}: тема {got["theme"]}')
                check(got['h1'] == 1, f'{at}: заголовков h1 {got["h1"]}')
                check(not got['alt'] and not got['dead'], f'{at}: картинок без alt {got["alt"]}, не открылось {got["dead"]}')
                check(not got['small'], f'{at}: мельче 13 px элементов {got["small"]}')
                check(not got['cut'], f'{at}: текст шире своего места: {got["cut"]}')
                check(not errors, f'{at}: ошибки {errors[:2]}')
                if shots:
                    page.screenshot(path=str(shots / f'{name[:-5]}-{w}{"-dark" if dark else ""}.png'), full_page=True)
                page.close()
            c.close()


def timetable(browser, base):
    want = {'08:00': ('before', None, None, 'начало в 09:30'), '09:45': ('now', 0, None, 'ещё 1 ч 15 мин'), '11:05': ('now', None, 'Перерыв · продолжим в 11:10, через 5 мин', ''), '13:00': ('now', None, 'через 30 мин', ''),
            '16:39': ('now', 3, None, 'ещё 1 мин'), '16:40': ('after', None, None, 'занятия дня закончились')}
    c = context(browser)
    for t, (state, on, gap, words) in want.items():
        page = c.new_page()
        page.goto(f'{base}lessons.html?now={t}')
        got = page.evaluate('''() => { const l = document.querySelector('[data-live]'), items = [...l.querySelectorAll('[data-from]')]; return {state: l.dataset.state, on: items.findIndex(x => x.classList.contains('is-now')),
            gap: l.querySelector('.live-gap')?.textContent || '', text: l.previousElementSibling.textContent + ' ' + l.textContent, head: l.previousElementSibling.hidden}; }''')
        check(got['state'] == state and got['on'] == (-1 if on is None else on) and (gap in got['gap'] if gap else not got['gap']) and words in got['text'] and not got['head'], f'расписание в {t}: {got["state"]}, идёт {got["on"]}, перерыв «{got["gap"]}»')
        page.close()
    c.close()
    for zone in ('America/New_York', 'Asia/Vladivostok'):
        for utc, clock, on in (('2026-01-15T07:00:00Z', 'Сейчас 10:00 МСК', 0), ('2026-01-15T22:30:00Z', 'Сейчас 01:30 МСК', -1)):
            c = context(browser, clock=utc, timezone_id=zone)
            page = c.new_page()
            page.goto(base + 'lessons.html')
            got = page.evaluate("[document.querySelector('.live-clock').textContent, [...document.querySelectorAll('[data-live] [data-from]')].findIndex(x => x.classList.contains('is-now'))]")
            check(got[0].startswith(clock) and got[1] == on, f'расписание, пояс {zone}, {utc}: {got}, а нужно «{clock}» и занятие {on}')
            c.close()


def themes(browser, base):
    day = lambda t: f'2026-01-15T{t}+03:00'
    names = ('index.html', 'slides-1.html', 'prompter-1.html')
    for name in names:
        for start, was, now in (('19:59:30', 'light', 'dark'), ('06:59:30', 'dark', 'light')):
            for blocked in (False, True):
                c = context(browser, clock=day(start), timezone_id='Europe/Moscow')
                if blocked:
                    c.add_init_script(NO_STORAGE)
                page, errors, got = c.new_page(), [], []
                watch(page, errors)
                page.goto(base + name)
                for ms in (0, 29000, 2000):
                    c.clock.run_for(ms)
                    got.append(page.evaluate(THEME))
                check(got == [was, was, now] and not errors, f'{name}, с {start}, память браузера {"закрыта" if blocked else "открыта"}: темы {got}, ошибки {errors[:2]}')
                if name == 'index.html':
                    check(page.get_attribute('#theme', 'aria-label') == ('Включить светлую тему' if now == 'dark' else 'Включить тёмную тему'), f'{name}, с {start}: подпись кнопки темы не сменилась')
                c.close()
    for name, button in (('index.html', '#theme'), ('prompter-1.html', '[data-act=theme]')):
        for again in (False, True):
            c = context(browser, clock=day('19:30:00'), timezone_id='Europe/Moscow')
            page = c.new_page()
            page.goto(base + name)
            got = []
            for _ in range(2):  # днём выбрана светлая: в 20:00 этот выбор должен кончиться
                page.click(button)
                got.append(page.evaluate(THEME))
                if again:
                    page.reload()
                    got.append(page.evaluate(THEME))
            for ms in (29 * 60000, 2 * 60000):
                c.clock.fast_forward(ms)
                got.append(page.evaluate(THEME))
            check(got == (['dark', 'dark', 'light', 'light'] if again else ['dark', 'light']) + ['light', 'dark'], f'{name}: выбор темы кнопкой{" с перезагрузкой" if again else ""} и 20:00: {got}')
            c.close()
    for name, button in (('lesson-1.html', 'window'), ('prompter-1.html', 'screen')):  # память закрыта: о выборе второе окно узнаёт только от первого
        c = context(browser, clock=day('19:30:00'), timezone_id='Europe/Moscow')
        c.add_init_script(NO_STORAGE)
        page = c.new_page()
        page.goto(base + name)
        page.click('#theme, [data-act=theme]')
        with c.expect_page() as win:
            page.click(f'[data-act={button}]')
        until(win.value, f"{THEME} === 'dark'", f'{name}: второе окно открылось не в теме первого')
        page.click('#theme, [data-act=theme]')
        until(win.value, f"{THEME} === 'light'", f'{name}: второе окно не сменило тему за первым')
        c.clock.fast_forward(31 * 60000)
        for p in (page, win.value):
            until(p, f"{THEME} === 'dark'", f'{name}: после 20:00 одно из двух окон осталось светлым')
        c.close()
    c = context(browser, clock=day('12:00:00'), timezone_id='Europe/Moscow')
    page = c.new_page()
    for name in names:
        page.goto(base + name)
        for state in ('"abc"', '5', '{', '{"t":"dark","u":1e300}', '{"t":"dark","u":-1}', '{"t":7,"u":"x"}'):
            page.evaluate('([k, v]) => localStorage.setItem(k, v)', [KEY, state])
            page.reload()
            check(page.evaluate(THEME) == 'light', f'{name}: запись темы {state} сломала тему дня')
        page.evaluate('k => localStorage.removeItem(k)', KEY)
        c.clock.set_system_time(day('20:30:00'))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        check(page.evaluate(THEME) == 'dark', f'{name}: при возвращении на вкладку вечером тема осталась дневной')
        c.clock.set_system_time(day('12:00:00'))
    c.close()


def memory(browser, base):
    c = context(browser)
    page, errors = c.new_page(), []
    watch(page, errors)
    junk = ('"abc"', '5', 'true', '[1]', 'null', '{', '{"i":"abc","fs":"abc","t":"abc","at":"abc","only":"abc"}', '{"i":-3,"fs":-5,"t":-9,"at":-1}', '{"i":1e9,"fs":1e9,"t":1e300,"at":1e300}', '{"i":1.5,"fs":null,"t":[],"at":{}}')
    put = lambda key, state: (page.evaluate('([k, v]) => localStorage.setItem(k, v)', [key, state]), page.reload())
    page.goto(base + 'prompter-1.html')
    look = "[document.querySelector('.p-pos').textContent.split(' ')[0], document.querySelector('.clock b').textContent, document.querySelector('[data-act=time]').textContent, getComputedStyle(document.querySelector('.p-say')).fontSize, document.body.classList.contains('only')]"
    for state in junk:
        put('fstec-sdlc-prompter-1', state)
        got = page.evaluate(look)
        page.keyboard.press('ArrowRight')
        got.append(page.locator('.p-pos').inner_text().split(' ')[0])
        check(got == ['1', '0:00', 'Старт', '27px', False, '2'] and not errors, f'суфлёр с записью {state}: {got}, ошибки {errors[:1]}')
        errors.clear()
    put('fstec-sdlc-prompter-1', '{"i":4,"fs":31,"only":true,"t":2.5,"at":0}')
    got = page.evaluate(look)
    check(got == ['5', '2:30', 'Продолжить', '31px', True], f'суфлёр не вспомнил место, часы и размер: {got}')
    for size in (17, 60):
        put('fstec-sdlc-prompter-1', f'{{"fs":{size}}}')
        check(page.evaluate(look)[3] == f'{size}px', f'суфлёр не вспомнил крайний размер речи {size}')
    page.evaluate("localStorage.setItem('fstec-sdlc-prompter-1', JSON.stringify({at: Date.now() - 60000}))")
    page.reload()
    check(page.locator('.clock b').inner_text().startswith('1:0') and page.locator('[data-act=time]').inner_text() == 'Пауза', 'после перезагрузки часы суфлёра не идут дальше')
    page.goto(base + 'prepare.html')
    for state in junk[:6]:
        put('fstec-sdlc-selfcheck', state)
        page.check('input[name=q1][value="1"]')
        page.reload()
        check('Отвечено 1 из 30' in page.locator('#check-form .state').inner_text() and not errors, f'самопроверка с записью {state} не сохранила ответ, ошибки {errors[:1]}')
        errors.clear()
    c.close()
    c = context(browser, clock='2026-01-15T12:00:00Z')
    c.add_init_script(NO_STORAGE)
    page = c.new_page()
    watch(page, errors)
    page.goto(base + 'prepare.html')
    page.check('input[name=q1][value="1"]')
    check('Отвечено 1 из 30' in page.locator('#check-form .state').inner_text() and not errors, f'самопроверка без памяти браузера: ошибки {errors[:1]}')
    c.close()


def pictures(browser, base, pages):
    c = context(browser)
    page = c.new_page()
    seen = 0
    for name in pages:
        page.goto(base + name)
        page.evaluate('document.querySelectorAll("details").forEach(d => { d.open = true })')
        for i in range(page.locator('[data-zoom]').count()):
            seen += 1
            page.locator('[data-zoom]').nth(i).click()
            got = page.evaluate('''() => { const d = document.querySelector('dialog.zoom'), s = d.querySelector('svg'), ids = [...document.querySelectorAll('[id]')].map(x => x.id); const lost = [...s.querySelectorAll('*')].flatMap(x => [...x.attributes]).flatMap(a => [...a.value.matchAll(/url\\(#([\\w-]+)\\)/g)]).filter(m => !document.getElementById(m[1])).length;
                return {open: d.open, wide: s.getBoundingClientRect().width, twice: ids.length - new Set(ids).size, lost}; }''')
            check(got['open'] and got['wide'] > 600 and not got['twice'] and not got['lost'], f'{name}: схема крупно {got}')
            page.keyboard.press('Escape')
            check(gone(page, 'dialog.zoom'), f'{name}: окно схемы не закрылось клавишей Escape за 2 с')
    check(seen >= 10, f'кнопок «Крупно» {seen}, а нужно не меньше 10')
    c.close()


def tools(browser, base):
    c = context(browser)
    page = c.new_page()
    page.goto(base + 'processes.html')
    page.fill('[data-tools=procs] input', 'фаззинг')
    n = page.locator('#procs > .proc:visible').count()
    check(0 < n < 25, f'поиск «фаззинг» показал процессов: {n}')
    page.fill('[data-tools=procs] input', 'абракадабра')
    check(page.locator('#procs-none').is_visible(), 'на пустой поиск нет сообщения')
    page.fill('[data-tools=procs] input', '')
    page.click('[data-tools=procs] .chip[data-value="Сборка"]')
    check(page.locator('#procs > .proc:visible').count() == 2, 'в группе «Сборка» не два процесса')
    page.goto(base + 'processes.html#p5-10')
    check(page.evaluate("document.getElementById('p5-10').open"), 'карточка 5.10 не открылась по ссылке')
    look = "[...document.querySelectorAll('#procs > .proc')].filter(x => !x.hidden).length + '|' + document.querySelector('[data-tools=procs] .count').textContent + '|' + document.querySelector('#procs-none').hidden + '|' + document.querySelector('[data-tools=procs] input').value + '|' + document.querySelector('[data-tools=procs] .chip[aria-pressed=true]').textContent"
    page.click('[data-tools=procs] .chip[data-value="Сборка"]')
    page.evaluate("location.hash = document.querySelector('#procs > .proc:not([hidden])').id")
    page.wait_for_timeout(100)
    check(page.evaluate(look) == '2|найдено 2 из 25|true||Сборка', f'переход к видимой карточке сбросил фильтр: {page.evaluate(look)}')
    for words, go in (('абракадабра', "location.hash = '#p5-10'"), ('фаззинг абракадабра', """document.querySelector('a[href="#p5-10"]').click()""")):
        page.fill('[data-tools=procs] input', words)
        page.evaluate(go)
        page.wait_for_timeout(100)
        got = page.evaluate(look)
        check(got == '25|процессов: 25|true||Все' and page.evaluate("document.getElementById('p5-10').open"), f'переход к скрытой карточке ({go}): {got}')
    page.goto(base + 'prepare.html#selfcheck')
    for i in range(1, 31):  # без force: страница ещё плавно прокручивается, и нажатие наугад изредка мимо
        page.check(f'input[name=q{i}][value="{"0" if i <= 6 else "2"}"]')
    check('Отвечено 30 из 30' in page.locator('#check-form .state').inner_text(), 'самопроверка не сосчитала 30 ответов')
    check(page.locator('#check-form .first li').count() == 5, 'самопроверка не назвала пять первых дел')
    page.reload()
    check('Отвечено 30 из 30' in page.locator('#check-form .state').inner_text(), 'ответы самопроверки не сохранились')
    page.click('#check-form [data-act=reset]')
    check('Ответьте на вопросы' in page.locator('#check-form .state').inner_text(), 'самопроверка не сбросилась')
    page.goto(base + 'audit.html#practice')
    seen = set()
    total = int(page.locator('#drill').get_attribute('data-total'))
    for _ in range(total):
        seen.add(page.locator('#drill .ask:visible h3').inner_text() + page.locator('#drill .ask:visible .kind').first.inner_text())
        page.click('#drill [data-act=next]')
    check(total == 100 and len(seen) == total, f'тренировка: показано разных вопросов {len(seen)} из {total}')
    page.click('#drill [data-act=open]')
    check(page.locator('#drill .ask:visible .a').is_visible(), 'ответ в тренировке не открылся')
    page.goto(base + 'index.html')
    a = page.locator('.rc-pos').inner_text()
    page.click('.rc-next')
    page.wait_for_timeout(300)
    check(page.locator('.rc-pos').inner_text() != a, 'живой маршрут не идёт вперёд по кнопке')
    for old, new in (('npb', 'sources.html#norms'), ('compiler', 'processes.html#p5-12'), ('tabletop', 'lesson-4.html')):
        page.goto('about:blank')
        page.goto(base + 'index.html#' + old)
        page.wait_for_load_state()
        check(new in page.url, f'старая ссылка #{old} ведёт на {page.url}')
    c.close()


def show(browser, base, lessons):
    c = context(browser)
    for n in lessons:
        page, errors = c.new_page(), []
        watch(page, errors)
        page.goto(f'{base}lesson-{n}.html')
        page.click('.deck [data-act=next]')
        page.locator('.stage').press('ArrowRight')
        check(page.locator('.deck .d-pos').inner_text().startswith('3 /') and page.locator('[data-say]:visible').get_attribute('data-say') == '3', f'занятие {n}: слайд и рассказ разошлись')
        with c.expect_page() as win:
            page.click('.deck [data-act=window]')
        two = win.value
        watch(two, errors)
        check('slides-' in two.url and two.url.endswith('#slide-3'), f'занятие {n}: окно слайдов {two.url}')

        def both(k, what):
            for p, name in ((page, 'первое'), (two, 'второе')):
                until(p, f'{SHOWN} === {k}', f'занятие {n}, {what}: {name} окно не на слайде {k}')
            check(page.locator('[data-say]:visible').get_attribute('data-say') == str(k), f'занятие {n}, {what}: рассказ не к слайду {k}')

        def same(what):
            page.wait_for_timeout(1200)  # два напоминания окна: дальше обмен ничего не меняет
            a, b, say = page.evaluate(SHOWN), two.evaluate(SHOWN), page.locator('[data-say]:visible').get_attribute('data-say')
            check(a == b == int(say) and a > 0, f'занятие {n}, почти одновременно {what}: страница на {a}, окно на {b}, рассказ к {say}')
        two.wait_for_load_state()
        two.focus('[data-act=grid]')
        page.click('.deck [data-act=next]')
        both(4, 'вперёд из первого')
        check(two.evaluate("document.activeElement.dataset.act") == 'grid', f'занятие {n}: слайд со страницы занятия увёл фокус в окне')
        page.click('.deck [data-act=prev]')
        both(3, 'назад из первого')
        two.keyboard.press('ArrowRight')
        both(4, 'вперёд из второго')
        two.keyboard.press('ArrowLeft')
        both(3, 'назад из второго')
        turned = 'light' if page.evaluate(THEME) == 'dark' else 'dark'  # выбор прошлого занятия уже в памяти браузера
        page.click('#theme')
        for p in (page, two):
            until(p, f"{THEME} === '{turned}'", f'занятие {n}: тема второго окна не пошла за первым')
        # номер последней просьбы окна страница повторяет в каждом ответе: с ним отказ возможен только по самому полю
        last = two.evaluate("new Promise(ready => { addEventListener('message', e => ready(e.data.id), {once: true}); setTimeout(ready, 2000, 0); })")
        two.evaluate(f"""() => {{ const ok = {{kind: 'fstec-sdlc-deck', deck: 'slides-{n}.html', to: 6, wait: true, id: 5}}; window.same = true;
            for (const x of [null, 'x', 5, {{...ok, to: 999}}, {{...ok, to: -1}}, {{...ok, to: 1.5}}, {{...ok, to: '6'}}, {{...ok, kind: 'x'}}, {{...ok, deck: 'slides-9.html'}}]) opener.postMessage(x, '*');
            const own = {{...ok, id: {last}}}; window.moved = false;
            for (const x of [null, 'x', 5, {{...own, to: 999}}, {{...own, to: -1}}, {{...own, to: 1.5}}, {{...own, to: '6'}}, {{...own, kind: 'x'}}, {{...own, deck: 'slides-9.html'}}, ok]) {{
                dispatchEvent(new MessageEvent('message', {{source: opener, data: x}})); window.moved = window.moved || !document.querySelector('.slide:nth-child(3).on'); }} }}""")
        check(two.evaluate('window.moved') is False, f'занятие {n}: окно слайдов послушалось негодного сообщения')
        for p in (page, two):  # данные верные, а отправитель – сама страница, не соседнее окно
            p.evaluate(f"postMessage({{kind: 'fstec-sdlc-deck', deck: 'slides-{n}.html', to: 6, wait: true, id: {last if p is two else 0}}}, '*')")
        page.wait_for_timeout(150)
        both(3, 'негодные сообщения')
        count = len(c.pages)
        page.click('.deck [data-act=window]')
        page.wait_for_timeout(150)
        check(len(c.pages) == count and two.evaluate('window.same') is True, f'занятие {n}: повторное нажатие открыло другое окно или перезагрузило прежнее')
        page.reload()
        page.click('.deck [data-act=next]')
        both(4, 'после перезагрузки листает первое')
        page.reload()
        two.keyboard.press('ArrowLeft')
        both(3, 'после перезагрузки листает второе')
        page.reload()
        page.wait_for_timeout(700)
        both(3, 'после перезагрузки никто не листал')
        page.click('.deck [data-act=next]')
        both(4, 'вперёд после перезагрузки')
        for first, second in ((page, two), (two, page)):  # нажатие в каждом окне до того, как дошло сообщение другого
            turn = lambda p, act: p.evaluate(f"document.querySelector('.deck [data-act={act}]').click()")
            for a, b in (('next', 'prev'), ('prev', 'next'), ('next', 'next')):
                hold(page, two)
                turn(first, a)
                turn(second, b)
                check(page.evaluate('held.length') > 0, f'занятие {n}: проба не задержала сообщения')
                release(page, two)
                same(a + ' и ' + b)
        page.evaluate("location.hash = '#slide-3'")
        both(3, 'переход по ссылке плана')
        hold(page)
        two.keyboard.press('ArrowRight')
        page.wait_for_timeout(1200)  # не дождавшись ответа, окно повторяет просьбу; повтор приходит уже после нажатия на странице
        got = page.evaluate("""() => { const all = held, give = e => dispatchEvent(new MessageEvent('message', {data: e.data, source: e.source})), k = all.findIndex(e => e.data.wait) + 1; held = null; all.slice(0, k).forEach(give);
            document.querySelector('.deck [data-act=next]').click(); all.slice(k).forEach(give); return k > 0 && all.length > k; }""")
        check(got, f'занятие {n}: окно не повторило просьбу')
        both(5, 'повтор старой просьбы')
        page.evaluate("location.hash = '#slide-%34'")
        both(4, 'номер слайда в адресе закодирован')
        page.evaluate("location.hash = '#slide-%zz'")
        both(4, 'испорченный номер слайда в адресе')
        page.goto(base + 'lessons.html')
        two.keyboard.press('ArrowRight')  # страница занятия закрыта, а показ продолжается
        until(two, f'{SHOWN} === 5', f'занятие {n}: окно не листается, когда страница занятия закрыта')
        page.goto(f'{base}lesson-{n}.html')
        both(5, 'страница занятия открыта снова')
        page.goto(base + 'lessons.html')
        page.goto(f'{base}lesson-{n}.html#slide-4')
        both(4, 'страница занятия открыта на другом слайде')
        two.close()
        page.click('.deck [data-act=next]')
        until(page, f'{SHOWN} === 5', f'занятие {n}: без второго окна первое не листается')
        with c.expect_page() as win:  # пока второе окно открывается, первое успевает уйти дальше
            page.evaluate("['window', 'next'].forEach(a => document.querySelector(`.deck [data-act=${a}]`).click())")
        two = win.value
        watch(two, errors)
        both(6, 'повторное открытие')
        two.close()
        page.close()
        check(not errors, f'занятие {n}: ошибки {errors[:2]}')
    for address in ('lesson-1.html', 'lesson-1.html#plan'):
        page = c.new_page()
        page.goto(base + address)
        url, k = page.evaluate('location.href'), page.evaluate(SHOWN)  # page.url узнаёт о возврате прежнего адреса с опозданием
        check(url == base + address and k == 1, f'{address}: просмотр слайдов сменил адрес на {url}, слайд {k}')
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(base + 'slides-1.html#slide-3')
    page.keyboard.press('ArrowRight')
    check(page.evaluate(SHOWN) == 4 and page.url.endswith('#slide-4') and not errors, f'слайды без первого окна: слайд {page.evaluate(SHOWN)}, {page.url}, ошибки {errors[:2]}')
    c.close()


def whole(browser, base):
    look = """() => { const d = document.querySelector('.deck'), r = d.getBoundingClientRect(), s = d.querySelector('.stage').getBoundingClientRect(), z = d.querySelector('.slide.on').getBoundingClientRect(); return {deck: [r.x, r.y, r.width, r.height].map(Math.round).join(), stage: Math.round(s.height),
        slide: Math.round(z.width), top: d.contains(document.elementFromPoint(innerWidth / 2, 5)), on: d.querySelector('[data-act=full]').getAttribute('aria-pressed')}; }"""
    want = {'deck': '0,0,1280,720', 'stage': 720, 'slide': 1280, 'top': True, 'on': 'true'}
    for how, code in (('есть', ''), ('нет', 'Element.prototype.requestFullscreen = undefined'), ('отказ', "Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('нельзя'))")):
        for name in ('lesson-1.html', 'slides-1.html'):
            c = context(browser, 1280, 720)
            c.add_init_script(code)
            page, errors = c.new_page(), []
            watch(page, errors)
            page.goto(base + name)
            was = page.evaluate(look)
            for leave in ('кнопка',) if how == 'есть' else ('Escape', 'кнопка'):  # настоящий полный экран клавишей Escape закрывает сам браузер, странице она не приходит
                page.click('.deck [data-act=full]')
                page.wait_for_timeout(100)
                got = page.evaluate(look)
                check(got == want, f'{name}, полный экран: {how}: {got}')
                for key in ('Tab', 'Shift+Tab'):
                    seen = []
                    for _ in range(12):  # кнопок и списков в панели меньше: проходим через оба края
                        page.keyboard.press(key)
                        seen.append(page.evaluate("(a => a === document.body || a.closest('.deck') ? a.dataset.act || a.localName : 'ПОД ПОКАЗОМ: ' + a.outerHTML.slice(0, 60))(document.activeElement)"))
                    check(len(set(seen)) > 4 and not [x for x in seen if x.startswith('ПОД')], f'{name}, полный экран: {how}, {key}: фокус {seen}')
                page.keyboard.press('Escape') if leave == 'Escape' else page.click('.deck [data-act=full]')
                page.wait_for_timeout(100)
                got = page.evaluate(look)
                check({**got, 'deck': 0, 'top': 0} == {**was, 'deck': 0, 'top': 0} and got['on'] == 'false' and page.evaluate("!document.querySelector('[inert]') && !!document.activeElement.closest('.deck')"), f'{name}, полный экран: {how}, выход – {leave}: {got}, а было {was}')
            check(not errors, f'{name}, полный экран: {how}: ошибки {errors[:2]}')
            c.close()
    c = context(browser, 390, 844, is_mobile=True, has_touch=True)
    c.add_init_script('Element.prototype.requestFullscreen = undefined')
    page = c.new_page()
    page.goto(base + 'lesson-1.html')
    page.tap('.deck [data-act=full]')
    page.tap('.deck .stage')
    page.wait_for_timeout(300)
    got = page.evaluate("[getComputedStyle(document.querySelector('.d-bar')).opacity, document.querySelector('[data-act=full]').getBoundingClientRect().bottom <= innerHeight, document.querySelector('.deck').getBoundingClientRect().height === innerHeight]")
    check(got == ['1', True, True], f'полный экран на телефоне: видна ли кнопка выхода – {got}')
    c.close()


def keyboard(browser, base):
    c = context(browser)
    page = c.new_page()
    focus = "(a => a.id || a.dataset.act || a.className)(document.activeElement)"
    for name in ('slides-1.html', 'prompter-1.html'):
        page.goto(base + name)
        last = page.locator('.slide').count()
        for key, want in (('End', last), ('PageUp', last - 1), ('Home', 1), ('PageDown', 2), ('ArrowRight', 3), ('Space', 4), ('ArrowLeft', 3), ('Control+ArrowRight', 3)):
            page.keyboard.press(key)
            check(page.evaluate(SHOWN) == want, f'{name}: после {key} слайд {page.evaluate(SHOWN)}, а нужен {want}')
    page.keyboard.press('End')  # текущий слайд – в самом низу списка
    page.focus('[data-act=list]')
    for key in ('Escape', 'Enter'):
        page.keyboard.press('Enter')
        got = page.evaluate("[document.activeElement.id, document.elementFromPoint(100, document.activeElement.getBoundingClientRect().y + 20) === document.activeElement]")
        check(got == ['p-find', True], f'список суфлёра открыт, а фокус и видимость поиска {got}')
        if key == 'Enter':
            page.keyboard.type('заявитель')
            page.keyboard.press('ArrowLeft')
            check(page.evaluate(SHOWN) == last, 'стрелка в поле поиска листает слайды')
            page.keyboard.press('Tab')
            page.keyboard.press('Enter')
        else:
            page.keyboard.press('Escape')
        check(page.locator('.p-list').is_hidden() and page.evaluate(focus) == 'list' and page.get_attribute('[data-act=list]', 'aria-expanded') == 'false', f'список суфлёра после {key}: фокус на «{page.evaluate(focus)}»')
    total = page.locator('.p-list [data-i]').count()
    page.goto(base + 'lesson-1.html')
    for at, button, back in ((total - 1, 'next', 'ArrowLeft'), (2, 'prev', 'ArrowRight')):
        page.evaluate(f"location.hash = '#slide-{at}'")
        until(page, f'{SHOWN} === {at}', f'переход к слайду {at}')
        page.focus(f'.deck [data-act={button}]')
        page.keyboard.press('Enter')
        page.wait_for_timeout(100)
        check(page.locator(f'.deck [data-act={button}]').is_disabled() and page.evaluate(focus) == 'stage', f'край презентации, кнопка {button}: фокус на «{page.evaluate(focus)}»')
        page.keyboard.press(back)
        check(page.evaluate(SHOWN) == at, f'край презентации: {back} не листает обратно')
    c.close()

    c = context(browser, clock='2026-01-15T12:00:00Z')
    page = c.new_page()
    page.goto(base + 'index.html')
    step = "document.querySelector('.rc-pos').textContent"
    page.focus('.rc-proc a')
    page.evaluate('window.held = document.activeElement')
    was = page.evaluate(step)
    c.clock.run_for(40000)
    check(page.evaluate('held.isConnected && held === document.activeElement') and page.evaluate(step) == was, 'маршрут сменил шаг, пока фокус был на ссылке карточки')
    page.focus('.brand')
    c.clock.run_for(20000)
    check(page.evaluate(step) != was, 'маршрут не пошёл дальше, когда фокус ушёл из карточки')
    page.click('.rc-play')
    page.click('.rc-play')
    page.mouse.move(5, 5)
    was = page.evaluate(step)
    c.clock.run_for(20000)
    check(page.evaluate(step) != was, 'маршрут не продолжился после кнопки, нажатой мышью')
    page.click('.rc-play')
    page.click('.rc-play')  # показ пущен, а мышь осталась на карточке
    was = page.evaluate(step)
    c.clock.run_for(40000)
    check(page.evaluate(step) == was, 'маршрут сменил шаг под мышью')
    page.click('.rc-play')
    page.mouse.move(5, 5)
    c.clock.run_for(20000)
    check(page.evaluate(step) == was and page.get_attribute('.rc-play', 'aria-pressed') == 'true', 'маршрут идёт, хотя остановлен кнопкой')
    c.close()

    c = context(browser, 390, 420)
    page = c.new_page()
    page.goto(base + 'index.html')
    page.click('#burger')
    got = page.evaluate("(n => ({low: n.getBoundingClientRect().bottom <= innerHeight, roll: n.scrollHeight > n.clientHeight}))(document.getElementById('nav'))")
    check(got == {'low': True, 'roll': True}, f'меню телефона в низком окне: {got}')
    page.locator('#nav a').last.focus()
    check(page.evaluate("document.activeElement.getBoundingClientRect().bottom <= innerHeight + 1"), 'последний пункт меню телефона за краем окна')
    page.keyboard.press('Tab')
    check(page.evaluate(focus) == 'theme' and page.locator('#nav').is_visible(), 'меню телефона закрылось, хотя фокус ещё в шапке')
    page.keyboard.press('Tab')
    check(page.locator('#nav').is_hidden() and page.get_attribute('#burger', 'aria-expanded') == 'false', 'меню телефона не закрылось, когда фокус ушёл из шапки')
    c.close()


def narrow(browser, base):
    """Панель суфлёра; последние два размера – окна 1440 и 768 при увеличении 200 %."""
    for w, h, zoom in ((320, 640, 1), (360, 740, 1), (390, 844, 1), (768, 1024, 1), (720, 450, 2), (384, 512, 2)):
        c = context(browser, w, h, device_scale_factor=zoom)
        page = c.new_page()
        page.goto(base + 'prompter-1.html')
        page.click('[data-act=list]')
        page.wait_for_timeout(100)
        got = page.evaluate("""() => { const box = s => document.querySelector(s).getBoundingClientRect(), bar = box('.p-bar').bottom, f = box('#p-find');
            return {list: box('.p-list').top >= bar, find: f.top >= bar && document.elementFromPoint(f.x + f.width / 2, f.y + f.height / 2).id === 'p-find', head: box('.p-head h1').top >= bar, side: document.documentElement.scrollWidth <= innerWidth}; }""")
        check(all(got.values()), f'панель суфлёра {w}x{h}, масштаб {zoom}: {got}')
        c.close()


def prompter(browser, where, n):
    c, asked = context(browser), []
    c.on('request', lambda r: asked.append(r.url))
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(where)
    with c.expect_page() as win:
        page.click('[data-act=screen]')
    screen = win.value
    screen.wait_for_load_state()
    page.keyboard.press('ArrowRight')
    page.keyboard.press('ArrowRight')

    def both(k, what):
        for p, name in ((page, 'суфлёр'), (screen, 'окно слушателей')):
            until(p, f'{SHOWN} === {k}', f'суфлёр {n}, {what}: {name} не на слайде {k}')
        check(page.locator('.p-pos').inner_text().startswith(f'{k} /'), f'суфлёр {n}, {what}: речь не к слайду {k}')
    both(3, 'вперёд')
    check(screen.evaluate("document.querySelector('.p-say').offsetParent === null && document.querySelector('.p-bar').offsetParent === null"), f'суфлёр {n}: слушатели видят речь')
    screen.keyboard.press('ArrowRight')
    both(4, 'вперёд из окна слушателей')
    page.reload()
    page.keyboard.press('ArrowRight')
    both(5, 'после перезагрузки листает суфлёр')
    page.reload()
    page.wait_for_timeout(700)
    screen.keyboard.press('ArrowLeft')
    both(4, 'после перезагрузки листает окно слушателей')
    screen.evaluate("opener.postMessage({kind: 'fstec-sdlc', n: 9, step: 1}, '*')")
    page.evaluate("postMessage({kind: 'fstec-sdlc', n: JSON.parse(document.getElementById('talk').textContent).n, step: 1}, '*')")
    screen.evaluate("""() => { const ok = {kind: 'fstec-sdlc', n: JSON.parse(document.getElementById('talk').textContent).n, to: 7}; postMessage(ok, '*');
        for (const x of [null, 5, {...ok, kind: 'x'}, {...ok, n: 9}, {...ok, to: 999}, {...ok, to: '7'}]) { dispatchEvent(new MessageEvent('message', {source: opener, data: x})); window.moved = window.moved || !document.querySelector('.screen .slide:nth-child(4).on'); } }""")
    page.wait_for_timeout(150)
    check(screen.evaluate('window.moved') is False, f'суфлёр {n}: окно слушателей послушалось негодного сообщения')
    both(4, 'чужие сообщения')
    page.click('[data-act=theme]')
    screen.wait_for_timeout(200)
    check(screen.evaluate('document.documentElement.dataset.theme') == page.evaluate('document.documentElement.dataset.theme') == 'dark', f'суфлёр {n}: темы окон разные')
    page.click('[data-act=time]')
    # часы обновляются раз в секунду и округляют: первое «0:01» приходит между 0,5 и 1,5 с после пуска
    until(page, "document.querySelector('.clock b').textContent !== '0:00'", f'суфлёр {n}: часы не идут')
    check(not errors, f'суфлёр {n}: ошибки {errors[:2]}')
    c.close()
    return foreign(asked)


ALL_KEY = 'fstec-sdlc-prompter-all'
VIEWS = ('slides', 'questions', 'norms', 'plan', 'materials')
# видимый текст бледнее 4.5:1 (крупный – 3:1), кнопки ниже 44 px, текст мельче 13 px и текст, который не помещается на своей кнопке
FAULTS = """() => { const rgb = c => { const m = c.match(/[\\d.]+/g).map(Number); return {c: m.slice(0, 3), a: m.length > 3 ? m[3] : 1}; }, lum = c => { const [r, g, b] = c.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const back = x => { for (; x; x = x.parentElement) { const b = rgb(getComputedStyle(x).backgroundColor); if (b.a === 1) return b.c; if (b.a) return null; } return [255, 255, 255]; }, all = [...document.querySelectorAll('.a-top *, .a-nav *, main *')].filter(x => x.checkVisibility() && !x.closest('.thumb') && x.getClientRects().length), out = [];
    let seen = 0; for (const x of all) { const s = getComputedStyle(x), name = x.localName + ' «' + x.textContent.trim().slice(0, 30) + '»';
      if ([...x.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && !x.closest('.unseen,:disabled')) { seen++; const b = back(x), f = rgb(s.color), z = parseFloat(s.fontSize); if (!b || f.a !== 1) { out.push('цвет не посчитать: ' + name); continue; }
        const [p, q] = [lum(f.c), lum(b)].sort((a, b) => b - a), k = (p + .05) / (q + .05); if (k < (z >= 24 || z >= 18.7 && +s.fontWeight >= 700 ? 3 : 4.5)) out.push('контраст ' + k.toFixed(2) + ': ' + name); if (z < 13) out.push('мельче 13 px: ' + name); }
      if (x.placeholder) { const h = getComputedStyle(x, '::placeholder'), [p, q] = [lum(rgb(h.color).c), lum(back(x))].sort((a, b) => b - a), k = (p + .05) / (q + .05); if (k < 4.5 || h.opacity !== '1') out.push('бледная подсказка ' + k.toFixed(2) + ': ' + x.placeholder); }
      if (x.matches('button, summary, input, .file, .a-tools a')) { const r = x.getBoundingClientRect(); if (r.height < 44 || r.width < 44) out.push('мелкая цель ' + Math.round(r.width) + 'x' + Math.round(r.height) + ': ' + name); if (x.scrollWidth > x.clientWidth + 1 && x.localName !== 'input') out.push('не помещается: ' + name); } }
    return {seen, out: [...new Set(out)]}; }"""


def common_layout(browser, base, shots):
    """Все разделы общего суфлёра на всех ширинах, в обеих темах, с раскрытыми ответами."""
    c = context(browser)
    page = c.new_page()
    page.goto(base + 'prompter-all.html')
    page.click('[data-view=norms]')
    page.evaluate("document.head.append(Object.assign(document.createElement('style'), {textContent: '::placeholder{color:#999!important}'}))")
    check('бледная подсказка' in ' '.join(page.evaluate(FAULTS)['out']), 'проверка вида общего суфлёра не узнала бледную подсказку')
    page.click('[data-view=slides]')
    page.evaluate("document.head.append(Object.assign(document.createElement('style'), {textContent: '.s-time{color:#999!important}.a-tabs button{min-height:20px!important;height:20px}.s-block{font-size:9px!important}'}))")
    told = ' '.join(page.evaluate(FAULTS)['out'])
    check(all(x in told for x in ('контраст', 'мелкая цель', 'мельче 13')), f'проверка вида общего суфлёра не узнала плохую страницу: {told}')
    c.close()
    for w, h in ((320, 640), (390, 844), (820, 1180), (1100, 800), (1440, 900), (1920, 1080)):
        for dark in (False, True):
            c = context(browser, w, h, dark)
            page, errors = c.new_page(), []
            watch(page, errors)
            page.goto(base + 'prompter-all.html?now=11:05')
            page.evaluate('document.fonts.ready.then(() => 1)')
            for _ in range(13):
                page.keyboard.press('ArrowRight')
            room = page.evaluate("document.querySelector('.a-nav').getBoundingClientRect().top - document.querySelector('.a-top').getBoundingClientRect().bottom")
            check(room > h * .55, f'общий суфлёр {w}x{h}: для речи осталось {room:.0f} px')
            if w <= 700:
                page.click('[data-act=tools]')
            for v in VIEWS:
                page.click(f'[data-view={v}]')
                page.evaluate("v => document.querySelectorAll('#v-' + v + ' details').forEach((d, k) => { d.open = k < 60; })", v)
                at = f'общий суфлёр {w}{" тёмный" if dark else ""}, {v}'
                got = page.evaluate(FAULTS)
                check(got['seen'] > 20 and not got['out'], f'{at}: текстов {got["seen"]}, {got["out"][:5]}')
                over = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
                check(over <= 0, f'{at}: прокрутка вбок {over} px')
                if shots:
                    page.evaluate("document.querySelectorAll('details[open]').forEach((d, k) => { d.open = k < 2; }); scrollTo(0, 0)")
                    page.screenshot(path=str(shots / f'prompter-all-{v}-{w}{"-dark" if dark else ""}.png'))
            check(page.evaluate(THEME) == ('dark' if dark else 'light') and not errors, f'общий суфлёр {w}: тема или ошибки {errors[:2]}')
            c.close()


def common_search(browser, base):
    """Поиск, отбор, переход к слайду и обратно. Сколько должно найтись, считается по исходникам."""
    src = ROOT / '_src'
    lessons = [json.loads((src / f'lessons/lesson-{n}.json').read_text(encoding='utf-8')) for n in range(1, 5)]
    qa, norms = (json.loads((src / f'data/{n}.json').read_text(encoding='utf-8')) for n in ('qa', 'norms'))
    by_lesson = [sum(len(s.get('qa', [])) for s in x['slides']) + len(x['questions']) + sum(q['lesson'] == x['n'] for q in qa) for x in lessons]
    c = context(browser)
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(base + 'prompter-all.html')
    found = lambda v: page.locator(f'#v-{v} [data-item]:visible').count()
    page.keyboard.press('2')
    check(found('questions') == sum(by_lesson) and page.locator('#v-questions').is_visible() and page.locator('#v-slides').is_hidden(), f'вопросов видно {found("questions")}, а нужно {sum(by_lesson)}')
    for n in (1, 2, 3, 4):
        page.click(f'#v-questions .chip[data-value="{n}"]')
        check(found('questions') == by_lesson[n - 1] and f'найдено {by_lesson[n - 1]} из {sum(by_lesson)}' in page.locator('#v-questions .x-count').inner_text(), f'занятие {n}: вопросов {found("questions")}, а нужно {by_lesson[n - 1]}')
    target = next((n, i, s) for n, x in enumerate(lessons) for i, s in enumerate(x['slides']) if n == 3 and s.get('qa'))
    k = sum(len(x['slides']) for x in lessons[:3]) + target[1]
    word = target[2]['qa'][0]['q']
    page.fill('#f-questions', word.upper().replace('Ё', 'Е'))
    check(found('questions') >= 1 and page.locator('#v-questions [data-item]:visible').first.locator('summary span').inner_text().replace('\u00a0', ' ') == word, f'поиск не нашёл вопрос «{word}»')
    page.keyboard.press('ArrowLeft')
    check(page.locator('.a-pos b').inner_text() == '1', 'стрелка в поле поиска листает слайды')
    page.locator('#v-questions summary:visible').first.click()
    page.locator('#v-questions .x-go:visible').first.click()
    check(page.evaluate(SHOWN) == k + 1 and page.locator('.a-pos b').inner_text() == str(k + 1) and page.locator('.a-pos small').inner_text() == f'занятие 4, слайд {target[1] + 1}', f'из вопроса попали на слайд {page.evaluate(SHOWN)}, а нужен {k + 1}')
    check(word in page.locator('.s-qa').inner_text().replace('\u00a0', ' ') and page.evaluate("document.activeElement.className") == 's-head', 'у слайда нет его вопроса или фокус потерян')
    check(page.locator('.s-qa details').count() >= 1 and page.locator('.s-qa details[open]').count() == 0, 'у слайда ответ уже раскрыт, хотя его ещё не спрашивали')
    page.click('[data-act=return]')
    check(page.input_value('#f-questions') != '' and page.evaluate("document.activeElement.dataset.go") == str(k) and page.locator('#v-questions .x-ans:visible').count() == 1, 'возврат к вопросу: поиск, фокус или раскрытый ответ не сохранились')
    page.keyboard.press('Escape')
    check(page.locator('#v-slides').is_visible() and page.locator('[data-act=return]').is_hidden(), 'Esc из раздела не вернул к слайду или осталась лишняя кнопка возврата')
    page.keyboard.press('2')
    page.click('#v-questions .chip[data-value=""]')
    page.fill('#f-questions', 'ыыыы')
    check(found('questions') == 0 and page.locator('#v-questions .x-none').is_visible(), 'пустой поиск ничего не говорит')
    page.keyboard.press('Escape')
    check(found('questions') == sum(by_lesson) and page.evaluate('document.activeElement.id') == 'f-questions', 'Esc в поиске не вернул все вопросы')
    # место в списке: ушли к слайду из середины и вернулись туда же
    page.locator('#v-questions .x-q[data-s]').nth(40).locator('summary').click()
    page.wait_for_timeout(50)
    y = page.evaluate('scrollY')
    page.locator('#v-questions .x-q[data-s]').nth(40).locator('.x-go').evaluate('b => b.click()')
    page.keyboard.press('ArrowRight')
    page.click('[data-act=return]')
    check(y > 500 and abs(page.evaluate('scrollY') - y) < 3, f'возврат к вопросу: прокрутка {page.evaluate("scrollY")}, а была {y}')

    page.keyboard.press('3')
    check(found('norms') == len(norms), f'норм видно {found("norms")}, а нужно {len(norms)}')
    head = lambda: page.locator('#v-norms .x-norm:visible').evaluate_all("a => a.map(x => x.dataset.qa)")
    page.evaluate("document.querySelectorAll('.x-norm').forEach((x, k) => { x.dataset.qa = k; })")
    # номера ставим свои: проверка правила не должна зависеть от того, какие выписки лежат в данных
    c2 = context(browser)
    two = c2.new_page()
    html = (ROOT / 'files/prompter-all.html').read_text(encoding='utf-8')
    cards = ''.join(f'<article class="x-norm" data-item data-s=""><h4>{x}</h4><blockquote>текст</blockquote></article>' for x in ('ГОСТ, 5.1', 'ГОСТ, 5.1.2', 'ГОСТ, 5.10', 'ГОСТ, 5.10.2.2', 'ГОСТ, 15.1', 'приказ № 240, п. 7', 'приказ № 240, пп. 17, 71.1'))
    html = re.sub(r'(<section class="view" id="v-norms".*?<p class="x-none".*?</p>).*?</section>', lambda m: m.group(1) + f'<div class="group" data-group="а">{cards}</div></section>', html, count=1, flags=re.S)
    two.set_content(html)
    two.click('[data-view=norms]')
    for ask, want in (('5.1', [0, 1]), ('5.10', [2, 3]), ('п. 5.10.2', [3]), ('7', [5]), ('п.7', [5]), ('17', [6]), ('71.1', [6]), ('240', [5, 6]), ('240 17', [6]), ('гост 5.10.', [2, 3]), ('5.1 текст', [0, 1]), ('ГОСТ', [0, 1, 2, 3, 4]), ('1', [])):
        two.fill('#f-norms', ask)
        got = two.locator('#v-norms .x-norm').evaluate_all('a => a.flatMap((x, k) => x.hidden ? [] : [k])')
        check(got == want, f'поиск норм «{ask}»: найдены {got}, а нужны {want}')
    c2.close()
    groups = list(dict.fromkeys(x['group'] for x in norms))
    page.locator('#v-norms .chip').nth(1).click()
    check(len(head()) == sum(x['group'] == groups[0] for x in norms), f'отбор норм «{groups[0]}»: {len(head())}')
    page.locator('#v-norms .x-go:visible').first.click()
    first = next(x for x in norms if x['group'] == groups[0] and x['slides'])['slides'][0]
    want = sum(len(x['slides']) for x in lessons[:first['lesson'] - 1]) + [s['id'] for s in lessons[first['lesson'] - 1]['slides']].index(first['slide']) + 1
    check(page.evaluate(SHOWN) == want and page.locator('[data-act=return]').inner_text() == '‹ К норме' and page.locator('.s-norms').is_visible(), f'из нормы попали на слайд {page.evaluate(SHOWN)}, а нужен {want}')

    page.keyboard.press('4')
    check(found('plan') == 148 and page.locator('#v-plan .pause:visible').count() == 3, f'в плане слайдов {found("plan")}, перерывов {page.locator("#v-plan .pause:visible").count()}')
    marked = page.locator('#v-plan .row').evaluate_all("a => { const c = a.map(x => getComputedStyle(x).backgroundColor); return a.flatMap((x, k) => c[k] !== c[(k + 5) % 148] && c[k] !== c[(k + 9) % 148] ? [k + 1] : []); }")
    check(marked == [int(page.locator('.a-pos b').inner_text())] == [k + 1 for k, x in enumerate(page.locator('#v-plan .row').evaluate_all("a => a.map(x => x.getAttribute('aria-current'))")) if x], f'в плане выделены строки {marked}, а открыт слайд {page.locator(".a-pos b").inner_text()}')
    page.fill('#f-plan', 'обрыв в цепочке')
    check(0 < found('plan') < 20 and page.locator('#v-plan .pause:visible').count() == 0, f'поиск в плане: {found("plan")}')
    page.locator('#v-plan .row:visible').first.click()
    check(page.locator('#v-slides').is_visible() and page.locator('[data-act=return]').is_hidden(), 'из плана слайд не открылся')

    page.keyboard.press('5')
    total = found('materials')
    page.fill('#f-materials', 'критерии')
    some = found('materials')
    page.fill('#f-materials', '')
    page.click('#v-materials .chip[data-value="workbook"]')
    check(0 < some < total and 0 < found('materials') < total, f'материалы: всего {total}, по слову {some}, тетрадь {found("materials")}')
    page.click('#v-materials .chip[data-value="1"]')
    page.locator('#v-materials summary:visible').first.click()
    page.locator('#v-materials .x-go:visible').first.click()
    check(lessons[0]['slides'][page.evaluate(SHOWN) - 1]['title'].startswith('З-1.1') and page.locator('[data-act=return]').inner_text() == '‹ К материалам', f'раздатка ведёт на слайд {page.evaluate(SHOWN)}')
    check(not errors, f'общий суфлёр, поиск: ошибки {errors[:2]}')
    c.close()


def common_time(browser, base):
    """Московское время, ход занятий, пересчёт. Слайды занятий идут подряд: 39, 33, 46, 30."""
    want = {'08:00': ('8:00', 'занятие 1 начнётся в 9:30', 'занятие 1 через 1 ч 30 мин', None, None), '09:30': ('9:30', 'по плану', 'идёт занятие 1, ещё 1 ч 30 мин', (1, 39), None), '10:59': ('10:59', 'отстаём', 'идёт занятие 1, ещё 1 мин', (1, 39), None),
            '11:00': ('11:00', 'занятие 1 закончилось в 11:00', 'перерыв, занятие 2 через 10 мин', None, 'Перерыв'), '11:10': ('11:10', 'закончилось', 'идёт занятие 2', (40, 72), None), '13:00': ('13:00', 'закончилось', 'обед, занятие 3 через 30 мин', None, 'Обед'),
            '14:59': ('14:59', 'закончилось', 'идёт занятие 3, ещё 1 мин', (73, 118), None), '16:39': ('16:39', 'закончилось', 'идёт занятие 4, ещё 1 мин', (119, 148), None), '16:40': ('16:40', 'закончилось', 'занятия дня закончились', None, None)}
    look = """() => { const t = s => document.querySelector(s)?.textContent.replace(/\\u00a0/g, ' ') || '', due = [...document.querySelectorAll('.row')].filter(r => !r.querySelector('strong').hidden); return {clock: t('.a-clock b'), state: t('.a-state'), day: t('.a-day'), due: due.map(r => +r.querySelector('b').textContent),
        pause: [...document.querySelectorAll('.pause')].filter(x => !x.querySelector('strong').hidden).map(x => x.textContent).join()}; }"""
    c = context(browser)
    for t, (clock, state, day, due, pause) in want.items():
        page = c.new_page()
        page.goto(f'{base}prompter-all.html?now={t}')
        got = page.evaluate(look)
        ok = got['clock'] == clock + 'МСК' and state in got['state'] and day in got['day'] and (len(got['due']) == 1 and due[0] <= got['due'][0] <= due[1] if due else not got['due']) and (pause in got['pause'] if pause else not got['pause'])
        check(ok, f'общий суфлёр в {t}: {got}')
        page.close()
    page = c.new_page()
    page.goto(base + 'prompter-all.html?now=25:99')
    check(page.evaluate("Math.abs(Date.now() / 6e4 + 180 - ((s => s[0] * 60 + +s[1])(document.querySelector('.a-clock b').firstChild.data.split(':')))) % 1440 < 2"), 'негодное ?now сбило часы')
    c.close()
    for zone in ('America/New_York', 'Asia/Vladivostok'):
        c = context(browser, clock='2026-01-15T21:30:00Z', timezone_id=zone)          # по Москве уже 00:30 следующего дня
        page = c.new_page()
        page.goto(base + 'prompter-all.html')
        got = page.evaluate(look)
        check(got['clock'] == '0:30МСК' and got['day'] == 'занятие 1 через 9 ч', f'общий суфлёр, пояс {zone}: {got}')
        c.clock.fast_forward(9 * 3600 * 1000 + 60000)
        got = page.evaluate(look)
        check(got['clock'] == '9:31МСК' and got['day'].startswith('идёт занятие 1, ещё 1 ч 29') and got['due'] and got['due'][0] <= 2, f'общий суфлёр, пояс {zone}, через девять часов: {got}')
        c.close()

    first = json.loads((ROOT / '_src/lessons/lesson-1.json').read_text(encoding='utf-8'))['slides'][0]['min']
    for add, day, due, state in ((-1, 'занятие 1 через 1 мин', [], 'занятие 1 начнётся в 9:30'), (0, 'идёт занятие 1, ещё 1 ч 30 мин', [1], 'по плану, слайд до'), (first * 60000 - 1, 'идёт занятие 1', [1], 'по плану'), (first * 60000, 'идёт занятие 1', [2], 'по плану'), (first * 60000 + 20000, 'идёт занятие 1', [2], 'по плану'),
                                (first * 60000 + 40000, 'идёт занятие 1', [2], 'отстаём на минуту'), (first * 60000 + 125000, 'идёт занятие 1', [2, 3], 'отстаём на 2 мин'), (90 * 60000 - 1, 'идёт занятие 1, ещё 1 мин', [39], 'отстаём на 1 ч'), (90 * 60000, 'перерыв, занятие 2 через 10 мин', [], 'занятие 1 закончилось в 11:00')):
        c = context(browser)
        c.add_init_script(f"Date.now = () => {1768458600000 + int(add)}")                # 09:30:00,000 по Москве и ровно столько миллисекунд
        page = c.new_page()
        page.goto(base + 'prompter-all.html')
        got = page.evaluate(look)
        check(got['day'].startswith(day) and (got['due'] == due or len(due) == 2 and got['due'][0] in due) and got['state'].startswith(state), f'общий суфлёр, граница 9:30 и {add} мс: {got}')
        page.click('[data-act=fit]')
        check(('Пересчитано' in page.locator('.a-told').inner_text()) == (0 <= add < 90 * 60000) == page.locator('[data-act=reset]').is_visible(), f'общий суфлёр, пересчёт на границе {add} мс: {page.locator(".a-told").inner_text()}')
        if add == 0:
            for step, words in ((first * 60000 - 20000, 'по плану'), (first * 60000 - 40000, 'опережаем на минуту')):          # второй слайд, а время ещё первого
                page.evaluate(f"Date.now = () => {1768458600000 + int(step)}")
                page.keyboard.press('Home')
                page.keyboard.press('ArrowRight')
                got = page.evaluate(look)
                check(got['state'].startswith(words), f'общий суфлёр, слайд 2 раньше срока: {got}')
        c.close()
    c = context(browser, clock='2026-01-15T07:00:00Z')                                  # 10:00 по Москве
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(base + 'prompter-all.html')
    row = lambda k: page.locator('#v-plan .row').nth(k - 1).locator('time').text_content()
    told, state = lambda: page.locator('.a-told').inner_text(), lambda: page.locator('.a-state').inner_text()
    plan = [row(k) for k in range(1, 149)]
    mins = [s['min'] for n in range(1, 5) for s in json.loads((ROOT / f'_src/lessons/lesson-{n}.json').read_text(encoding='utf-8'))['slides']]
    hand, at = [], 0
    for start, count in ((570, 39), (670, 33), (810, 46), (910, 30)):
        run = start
        for m in mins[at:at + count]:
            hand.append(f'{int(run + 1e-6) // 60}:{int(run + 1e-6) % 60:02}')
            run += m
        at += count
    check(plan == hand, f'время слайдов в плане: {[(k + 1, a, b) for k, (a, b) in enumerate(zip(plan, hand)) if a != b][:4]}')
    check('отстаём на' in state() and page.locator('[data-act=reset]').is_hidden(), f'в 10:00 на первом слайде: {state()}')
    page.keyboard.press('ArrowRight')
    page.click('[data-act=fit]')
    check('Пересчитано до 11:00' in told() and 'осталось 1 ч, слайдов 38' in told().replace('\u00a0', ' '), f'пересчёт: {told()}')
    left = 60 / sum(mins[1:39])
    check(row(1) == 'пройден' and row(2) == '10:00' and row(39) == (lambda x: f'{int(x) // 60}:{int(x) % 60:02}')(660 - mins[38] * left + 1e-6) and row(40) == '11:10' and 'по плану' in state(), f'после пересчёта: {row(1)}, {row(2)}, {row(39)}, {row(40)}, {state()}')
    page.reload()
    check(row(1) == 'пройден' and row(2) == '10:00' and page.locator('.a-pos b').inner_text() == '2', 'пересчёт или место не пережили перезагрузку')
    page.click('[data-act=reset]')
    check([row(k) for k in range(1, 149)] == plan and page.locator('[data-act=reset]').is_hidden() and page.evaluate('document.activeElement.dataset.act') == 'start', '«Сброс» не вернул план или потерял фокус')
    check(told().replace('\u00a0', ' ') == 'Занятие 1 снова по расписанию: 9:30–11:00.', f'сброс: {told()}')
    page.click('[data-view=plan]')
    page.locator('#v-plan .row').nth(39).click()                                        # занятие 2 ещё не началось
    page.click('[data-act=fit]')
    check('Занятие 2 начнётся в 11:10' in told() and 'Начинаем сейчас' in told() and page.locator('[data-act=reset]').is_hidden(), f'пересчёт до начала: {told()}')
    page.click('[data-act=start]')
    check('Занятие 2 идёт с 10:00 до 11:30' in told() and row(40) == '10:00' and row(73) == '13:30' and 'идёт занятие 2, ещё 1 ч 30 мин' in page.locator('.a-day').inner_text() and page.evaluate(look)['due'] == [40], f'«Начинаем сейчас»: {told()}, {page.evaluate(look)}')
    check(page.locator('[data-act=start]').is_hidden() and page.evaluate('document.activeElement.dataset.act') == 'reset', 'после «Начинаем сейчас» нет «Сброса» или потерян фокус')
    c.clock.fast_forward(20 * 60000)
    check('отстаём' in state(), f'через 20 минут на том же слайде: {state()}')
    page.click('[data-act=fit]')
    check('Пересчитано до 11:30' in told() and row(40) == '10:20', f'пересчёт своего занятия: {told()}')
    page.click('[data-act=on]')
    check(page.locator('.a-told').is_hidden() and page.locator('.a-pos b').inner_text() == '41', 'сообщение о пересчёте висит и на следующем слайде')
    c.clock.fast_forward(6 * 3600 * 1000)
    page.reload()
    check(row(40) == '11:10' and page.locator('[data-act=reset]').is_hidden(), 'вчерашний пересчёт не забылся')
    check(not errors, f'общий суфлёр, время: ошибки {errors[:2]}')
    c.close()


def common_memory(browser, base):
    good = {'i': 50, 'view': 'norms', 'fs': 30, 'only': True, 'shift': {}}
    for junk, i, view in ((json.dumps(good), 51, 'norms'), ('{', 1, 'slides'), ('null', 1, 'slides'), ('[]', 1, 'slides'), ('7', 1, 'slides'), (json.dumps({**good, 'i': 148}), 1, 'norms'), (json.dumps({**good, 'i': '5', 'view': 'x'}), 1, 'slides'),
                          (json.dumps({**good, 'shift': {'1': {'from': 99, 't': 1, 'k': 1, 'end': 2}, '2': None, '3': 5}}), 51, 'norms'), (json.dumps({**good, 'shift': 'x', 'fs': 1e9}), 51, 'norms'), (json.dumps({**good, 'shift': None}), 51, 'norms'), (json.dumps({**good, 'i': 147, 'fs': 60}), 148, 'norms'), (json.dumps({**good, 'shift': {'2': {'from': 40, 't': 'x', 'k': -1, 'end': None}}}), 51, 'norms')):
        c = context(browser)
        c.add_init_script(f"localStorage.setItem('{ALL_KEY}', {json.dumps(junk)})")
        page, errors = c.new_page(), []
        watch(page, errors)
        page.goto(base + 'prompter-all.html')
        got = page.locator('.a-pos b').inner_text(), page.locator('.view:visible').get_attribute('id'), page.locator('#v-plan .row time').first.text_content(), page.evaluate("parseInt(getComputedStyle(document.body).getPropertyValue('--fs')) <= 60")
        check(got == (str(i), 'v-' + view, '9:30', True) and not errors, f'общий суфлёр, память {junk[:60]}: {got}, ошибки {errors[:1]}')
        c.close()
    noon = 1768460400000                                                                 # 10:00 по Москве; свой ход занятия берётся, только если он возможен
    for own, want in (({}, '10:00'), ({'k': 0}, '9:30'), ({'end': noon}, '9:30'), ({'t': noon + 120000}, '9:30'), ({'from': -1}, '9:30'), ({'t': noon - 14400000, 'end': noon - 179 * 60000}, '6:00'), ({'t': noon - 14400000, 'end': noon - 181 * 60000}, '9:30')):
        c = context(browser, clock='2026-01-15T07:00:00Z')
        c.add_init_script(f"localStorage.setItem('{ALL_KEY}', {json.dumps(json.dumps({**good, 'shift': {'1': {'from': 0, 't': noon, 'k': 1, 'end': noon + 3600000, **own}}}))})")
        page = c.new_page()
        page.goto(base + 'prompter-all.html')
        got = page.locator('#v-plan .row time').first.text_content()
        check(got == want, f'общий суфлёр, свой ход занятия из памяти {own}: первый слайд в {got}, а нужно {want}')
        c.close()
    c = context(browser)
    c.add_init_script(NO_STORAGE)
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(base + 'prompter-all.html')
    page.keyboard.press('ArrowRight')
    page.click('[data-act=more]')
    page.click('[data-act=start]')
    check(page.evaluate(SHOWN) == 2 and not errors, f'общий суфлёр без памяти: слайд {page.evaluate(SHOWN)}, ошибки {errors[:2]}')
    c.close()


def common_keys(browser, base):
    c = context(browser)
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(base + 'prompter-all.html')
    for key, want in (('End', 148), ('ArrowRight', 148), ('PageUp', 147), ('Home', 1), ('ArrowLeft', 1), ('PageDown', 2), ('ArrowRight', 3), ('Space', 4), ('ArrowLeft', 3), ('Control+ArrowRight', 3)):
        page.keyboard.press(key)
        check(page.evaluate(SHOWN) == want, f'общий суфлёр: после {key} слайд {page.evaluate(SHOWN)}, а нужен {want}')
    page.keyboard.press('Home')
    page.focus('[data-act=on]')
    page.keyboard.press('Space')
    check(page.evaluate(SHOWN) == 2, f'пробел на кнопке «Вперёд» пролистал до слайда {page.evaluate(SHOWN)}, а нужен 2')
    page.focus('[data-act=back]')
    page.keyboard.press('Enter')
    check(page.evaluate(SHOWN) == 1 and page.locator('[data-act=back]').is_disabled() and page.evaluate('document.activeElement.className') == 's-head', 'на первом слайде фокус потерян')
    for k, v in enumerate(VIEWS, 1):
        page.keyboard.press(str(k))
        check(page.locator('.view:visible').get_attribute('id') == 'v-' + v and page.locator('.a-tabs [aria-current]').get_attribute('data-view') == v, f'клавиша {k}: открыт не раздел {v}')
        page.keyboard.press('ArrowRight')
        check(page.locator('.a-pos b').inner_text() == '2', f'раздел {v}: стрелка сменила слайд')
        page.focus('.a-tabs [data-view=materials]')
        for _ in range(12):                                                               # фокус не прячется под шапкой и нижней полосой
            page.keyboard.press('Tab')
            hid = page.evaluate("(x => { if (x === document.body) return ''; const r = x.getBoundingClientRect(), t = x.closest('.a-top,.a-nav') ? 0 : document.querySelector('.a-top').offsetHeight, b = x.closest('.a-top,.a-nav') ? innerHeight : innerHeight - document.querySelector('.a-nav').offsetHeight; return r.bottom > t + 8 && r.top < b - 8 && getComputedStyle(x).outlineStyle !== 'none' ? '' : x.outerHTML.slice(0, 80); })(document.activeElement)")
            check(not hid, f'раздел {v}: фокус не виден на {hid}')
    page.keyboard.press('1')
    page.click('[data-act=only]')
    page.click('[data-act=only]')
    page.keyboard.press('2')
    page.click('[data-act=only]')                                                        # из другого раздела кнопка возвращает к речи
    check(page.locator('.thumb').is_hidden() and page.locator('.s-say').is_visible() and page.get_attribute('[data-act=only]', 'aria-pressed') == 'true', '«Только речь» не убрала слайд')
    was = page.evaluate("parseFloat(getComputedStyle(document.querySelector('.s-say')).fontSize)")
    page.click('[data-act=more]')
    check(page.evaluate("parseFloat(getComputedStyle(document.querySelector('.s-say')).fontSize)") > was, 'размер текста не вырос')
    page.click('[data-act=only]')
    swipe = lambda x1, y1, x2, y2: page.evaluate('''p => { const at = document.querySelector('.s-say'), t = (x, y) => new Touch({identifier: 1, target: at, clientX: x, clientY: y});
        at.dispatchEvent(new TouchEvent('touchstart', {bubbles: true, touches: [t(p[0], p[1])]})); at.dispatchEvent(new TouchEvent('touchend', {bubbles: true, changedTouches: [t(p[2], p[3])]})); }''', [x1, y1, x2, y2])
    for way, want in (((400, 300, 200, 310), 3), ((200, 300, 400, 310), 2), ((400, 300, 350, 300), 2), ((400, 300, 200, 500), 2), ((200, 300, 380, 420), 2), ((300, 300, 300, 600), 2)):
        swipe(*way)
        check(page.evaluate(SHOWN) == want, f'общий суфлёр, движение пальцем {way}: слайд {page.evaluate(SHOWN)}, а нужен {want}')
    check(not errors, f'общий суфлёр, клавиши: ошибки {errors[:2]}')
    c.close()
    c = context(browser, 720, 450)                                                       # окно 1440 при увеличении 200 %
    page = c.new_page()
    page.goto(base + 'prompter-all.html')
    page.evaluate('scrollTo(0, 400)')
    check(page.evaluate("document.querySelector('.a-top').getBoundingClientRect().bottom <= 0 && document.querySelector('.a-nav').getBoundingClientRect().height < 110"), 'в низком окне шапка закрывает речь')
    c.close()


def common_windows(browser, where, name):
    """Два окна общего суфлёра, а рядом – суфлёр к одному занятию: друг друга они не слышат."""
    c, asked = context(browser), []
    c.on('request', lambda r: asked.append(r.url))
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(where)
    page.evaluate("open(location.href.replace('prompter-all', 'prompter-1'), 'other')")
    page.wait_for_timeout(300)
    other = next(p for p in c.pages if 'prompter-1' in p.url)
    other.wait_for_load_state()
    with c.expect_page() as win:
        page.click('[data-act=screen]')
    screen = win.value
    screen.wait_for_load_state()
    watch(screen, errors)

    def both(k, what):
        for p, who in ((page, 'суфлёр'), (screen, 'окно слушателей')):
            until(p, f'{SHOWN} === {k}', f'общий суфлёр {name}, {what}: {who} не на слайде {k}')
        check(other.evaluate(SHOWN) == 1, f'общий суфлёр {name}, {what}: перелистнул суфлёр к занятию')
    page.keyboard.press('ArrowRight')
    both(2, 'вперёд')
    screen.keyboard.press('ArrowRight')
    both(3, 'вперёд из окна слушателей')
    page.click('[data-view=plan]')
    page.locator('#v-plan .row').nth(99).click()
    both(100, 'переход из плана')
    check(screen.evaluate("[...document.body.innerText].length > 0 && !document.querySelector('.a-top').checkVisibility() && !document.querySelector('main').checkVisibility() && !document.querySelector('.a-nav').checkVisibility()"), f'общий суфлёр {name}: слушатели видят речь')
    page.reload()
    page.wait_for_timeout(700)
    screen.keyboard.press('ArrowLeft')
    both(99, 'после перезагрузки')
    page.keyboard.press('2')
    screen.keyboard.press('ArrowLeft')
    until(screen, f'{SHOWN} === 98', f'общий суфлёр {name}: в разделе вопросов окно слушателей не листается')
    page.keyboard.press('1')
    both(98, 'возврат к слайдам')
    page.evaluate("postMessage({kind: 'fstec-sdlc-all', step: 1}, '*')")
    screen.evaluate("""() => { opener.postMessage({kind: 'fstec-sdlc', n: 1, step: 1}, '*'); opener.postMessage({kind: 'fstec-sdlc-all', step: 5}, '*'); const ok = {kind: 'fstec-sdlc-all', to: 7}; postMessage(ok, '*'); window.moved = false;
        for (const x of [null, 5, {...ok, kind: 'fstec-sdlc', n: 1}, {...ok, to: 999}, {...ok, to: '7'}, {...ok, to: -1}]) { dispatchEvent(new MessageEvent('message', {source: opener, data: x})); window.moved = window.moved || !document.querySelectorAll('.screen .slide')[97].classList.contains('on'); } }""")
    page.wait_for_timeout(150)
    check(screen.evaluate('window.moved') is False, f'общий суфлёр {name}: окно слушателей послушалось негодного сообщения')
    both(98, 'чужие сообщения')
    other.keyboard.press('ArrowRight')
    page.wait_for_timeout(600)
    check(page.evaluate(SHOWN) == screen.evaluate(SHOWN) == 98 and other.evaluate(SHOWN) == 2, f'общий суфлёр {name}: суфлёр к занятию перелистнул общий')
    check(page.evaluate(f"JSON.parse(localStorage.getItem('{ALL_KEY}')).i") == 97 and 'fstec-sdlc-prompter-1' != ALL_KEY, f'общий суфлёр {name}: место не записано под своим ключом')
    page.click('[data-act=theme]')
    screen.wait_for_timeout(200)
    check(screen.evaluate(THEME) == page.evaluate(THEME) == 'dark', f'общий суфлёр {name}: темы окон разные')
    check(not errors, f'общий суфлёр {name}: ошибки {errors[:2]}')
    c.close()
    return foreign(asked)


def main(argv):
    shots = None
    if argv[:1] == ['--shots'] and len(argv) == 2:
        shots = Path(argv[1])
        shots.mkdir(parents=True, exist_ok=True)
    elif argv:
        print(__doc__)
        return 2
    pages = sorted(p.name for p in ROOT.glob('*.html') if not p.name.startswith(('slides-', 'prompter-')))
    lessons = [n for n in range(1, 5) if (ROOT / f'lesson-{n}.html').exists()]
    if len(pages) != 14 or len(lessons) != 4:
        print(f'ОШИБКА: страниц {len(pages)}, занятий {len(lessons)}; нужно 14 и 4. Сначала python _build/build.py')
        return 3
    if not CSP:
        print('ОШИБКА: в .htaccess нет строки Header always set Content-Security-Policy "…", проверять политику не по чему')
        return 3
    server = Server(('127.0.0.1', 0), functools.partial(Files, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_address[1]}/'
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ok, got = probe(browser, base)
        if not ok:
            print(f'ОШИБКА: проверка обращений наружу не узнала плохую страницу, записано {got}')
            return 3
        ok, got = probe_shown(browser, base)
        if not ok:
            print(f'ОШИБКА: проверка видимого слайда не узнала плохой показ: {got}')
            return 3
        layout(browser, base, pages, shots)
        timetable(browser, base)
        themes(browser, base)
        memory(browser, base)
        pictures(browser, base, pages)
        tools(browser, base)
        show(browser, base, lessons)
        whole(browser, base)
        keyboard(browser, base)
        narrow(browser, base)
        for n in lessons:
            prompter(browser, f'{base}prompter-{n}.html', n)
            asked = prompter(browser, (ROOT / f'files/prompter-{n}.html').as_uri(), f'{n} без сети')
            check(not asked, f'суфлёр {n} без сети обращается наружу: {asked[:3]}')
        common_layout(browser, base, shots)
        common_search(browser, base)
        common_time(browser, base)
        common_memory(browser, base)
        common_keys(browser, base)
        common_windows(browser, base + 'prompter-all.html', 'на сайте')
        asked = common_windows(browser, (ROOT / 'files/prompter-all.html').as_uri(), 'без сети')
        check(not asked, f'общий суфлёр без сети обращается наружу: {asked[:3]}')
        show(browser, ROOT.as_uri() + '/', lessons[:1])  # страницы, открытые с диска
        browser.close()
    check(not outside, f'обращения наружу, кроме {COUNTER}: {sorted(set(outside))[:5]}')
    check(not broken_csp, f'нарушения политики CSP: {sorted(set(broken_csp))[:5]}')
    server.shutdown()
    print(f'страниц {len(pages)}, проверок {done}, нарушений {len(bad)}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
