"""Проверка собранного сайта в браузере: ширина страниц, ошибки, расписание, схемы крупно, самопроверка, тренировка, фильтры, слайды и суфлёр в двух окнах,
смена темы по часам, клавиатура, испорченная память браузера, обращения наружу и политика CSP.

  python _build/qa_site.py [--shots ПАПКА]

Браузер – chromium.launch() без channel. Коды выхода: 0 – всё сошлось, 1 – есть нарушения, 3 – проверить не удалось.
"""
import functools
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
