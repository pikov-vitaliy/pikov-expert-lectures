"""Проверка общего суфлёра занятия в браузере: разделы на всех ширинах в обеих темах, поиск, время и пересчёт, память, клавиши, связь двух окон, телефон, пометки занятия КАПО,
обращения наружу и политика CSP. Обе копии: с сайта и та, что открывают без сети.

    python -X utf8 test_prompter_all.py [--shots ПАПКА] [имя проверки …]

Без имён идут все проверки, около десяти минут: так её запускают перед каждым выпуском. На GitHub после каждого изменения идёт короткий набор own brief search time keys asks field (.github/workflows/site-checks.yml).
Браузер – chromium.launch() без channel. Коды выхода: 0 – всё сошлось, 1 – есть нарушения, 2 – неверный вызов, 3 – проверить не удалось.
"""
import functools
import http.server
import json
import re
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / '_build'), str(ROOT.parent / '_build')]                       # prompter_all.py и модули справочника, которые он берёт
KEY = 'kapo-theme'
OUTSIDE = re.compile(r'^(?:https?|wss?)://(?!127\.0\.0\.1[:/])')
COUNTER = 'https://mc.yandex.ru/'  # наружу сайт обращается только к счётчику
CSP = re.search(r'Header always set Content-Security-Policy "([^"]+)"', (ROOT.parent / '.htaccess').read_text(encoding='utf-8'))
# номер единственного слайда, который виден на своём месте целиком; пусто, несколько сразу или мимо – 0
SHOWN = """(all => { const place = document.querySelector('.show .screen, body:not(.show) .thumb, .stage'); if (!place) return 0; const box = place.getBoundingClientRect(), seen = all.filter(s => s.checkVisibility({visibilityProperty: true, opacityProperty: true}));
    const r = seen.length === 1 && seen[0].getBoundingClientRect(); return r && r.width > 100 && r.height > 50 && r.left > box.left - 2 && r.top > box.top - 2 && r.right < box.right + 2 && r.bottom < box.bottom + 2 ? all.indexOf(seen[0]) + 1 : 0; })([...document.querySelectorAll('.slide')])"""
THEME = 'document.documentElement.dataset.theme'
# причина: общий суфлёр помнит место ещё и в памяти вкладки; браузер, который закрывает память, закрывает обе
NO_STORAGE = "for (const x of ['localStorage', 'sessionStorage']) Object.defineProperty(window, x, {get() { throw new DOMException('нет доступа', 'SecurityError') }})"
# пока window.held – список, сообщения копятся в нём: обработчик стоит раньше обработчиков страницы – и у окна, и у каждого общего канала
HOLD = """{ const keep = e => { if (window.held) { held.push(e); e.stopImmediatePropagation(); } }, Channel = window.BroadcastChannel;
    addEventListener('message', keep); window.BroadcastChannel = class extends Channel { constructor(name) { super(name); this.addEventListener('message', keep); } }; }"""
WAYS = "[held.some(e => e.target === window), held.some(e => e.target instanceof BroadcastChannel)]"
# задерживается только то, что подходит под TEST, остальное проходит сразу
ONLY = "window.held = []; held.push = e => { if (TEST) return Array.prototype.push.call(held, e); const all = held; held = null; e.target.dispatchEvent(new MessageEvent('message', {data: e.data, source: e.source})); held = all; };"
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


class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # браузер закрыл страницу, не дочитав файл
            super().handle_error(request, client_address)


def hold(*pages):
    """Сообщения между окнами – прямые и через общий канал – задерживаются в пути, пока не отпустит release()."""
    for p in pages:
        p.evaluate('window.held = []')


def release(*pages):
    for p in pages:
        p.evaluate("() => { const all = held; held = null; all.forEach(e => e.target.dispatchEvent(new MessageEvent('message', {data: e.data, source: e.source}))); }")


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
    c.add_init_script(HOLD)
    if clock:
        c.clock.install(time=clock)
        c.clock.pause_at(clock)                                                          # без паузы часы страницы идут вместе с настоящими, и медленная загрузка сдвигает границу 7:00
    else:
        c.add_init_script(f"if (!localStorage.getItem('{KEY}')) localStorage.setItem('{KEY}', JSON.stringify({{theme: '{'dark' if dark else 'light'}', until: Date.now() + 8e7}}))")
    return c


def foreign(urls):
    """Всё, что не с этого сайта и не с диска, включая счётчик."""
    return sorted(u for u in urls if OUTSIDE.match(u))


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


ALL_KEY = 'kapo-prompter-all'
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
    for w, h in ((320, 640), (390, 844), (820, 1180), (1024, 768), (1100, 800), (1440, 900), (1920, 1080)):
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
    qa, norms = (json.loads((src / f'{n}.json').read_text(encoding='utf-8')) for n in ('qa', 'norms'))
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
    page.keyboard.press('Tab')                                                           # причина: теперь курсор стоит в поле, и цифра набралась бы в него
    # место в списке: ушли к слайду из середины и вернулись туда же
    page.locator('#v-questions .x-q[data-s]').nth(40).locator('summary').click()
    page.wait_for_timeout(50)
    y = page.evaluate('scrollY')
    page.locator('#v-questions .x-q[data-s]').nth(40).locator('.x-go').evaluate('b => b.click()')
    page.keyboard.press('ArrowRight')
    page.click('[data-act=return]')
    page.focus('.a-pos')
    check(y > 500 and abs(page.evaluate('scrollY') - y) < 3, f'возврат к вопросу: прокрутка {page.evaluate("scrollY")}, а была {y}')

    page.keyboard.press('3')
    check(found('norms') == len(norms), f'норм видно {found("norms")}, а нужно {len(norms)}')
    head = lambda: page.locator('#v-norms .x-norm:visible').evaluate_all("a => a.map(x => x.dataset.qa)")
    page.evaluate("document.querySelectorAll('#v-norms .x-norm').forEach((x, k) => { x.dataset.qa = k; })")
    # номера ставим свои: проверка правила не должна зависеть от того, какие выписки лежат в данных; кнопки – как у настоящих карточек
    c2 = context(browser)
    two = c2.new_page()
    html = (ROOT / 'files/prompter-all.html').read_text(encoding='utf-8')
    fake = (('ГОСТ', 'п. 3.1', 'сказано в п. 7, 19 и 5.10'), ('ГОСТ', 'п. 5.1', 'текст'), ('ГОСТ', 'п. 5.1.2', 'текст'), ('ГОСТ', 'п. 5.10', 'текст'), ('ГОСТ', 'примечание к п. 5.10.2.2', 'текст'), ('ГОСТ', 'п. 15.1', 'текст'), ('приказ № 240', 'п. 7', 'текст'), ('приказ № 240', 'пп. 17, 71.1', 'текст'),
            ('ГОСТ 2', 'п. 4.1.2, усиление 3', 'текст'), ('доклад органа', 'доклад, слайд 35', 'текст'), ('ГОСТ 2', 'сноска 11', 'текст'))
    cards = ''.join(f'<article class="x-norm" data-item data-point="{p}" data-s="6 16"><h4>{d}, {p}</h4><blockquote>{t}</blockquote><div class="gos"><button type="button" class="x-go" data-go="6">К слайду: занятие 1, слайд 7</button><button type="button" class="x-go" data-go="16">К слайду: занятие 1, слайд 17</button><a href="#">Источник</a></div></article>' for d, p, t in fake)
    html, put = re.subn(r'(<section class="view" id="v-norms".*?<div class="x-found"></div>).*?</section>', lambda m: m.group(1) + f'<div class="group" data-group="а">{cards}</div></section>', html, count=1, flags=re.S)
    check(put == 1, 'поиск норм: свои карточки не подставились')
    two.set_content(html)
    two.click('[data-view=norms]')
    # причина: порядок изменён по решению – сначала карточки, где номер стоит в реквизитах, точный номер выше вложенных; «п.» и «пункт» ищут только в реквизитах
    # причина: у «ГОСТ» и «слайду» ожидание дополнено, потому что добавлены выписки 8–10: слово «слайд» у девятой стоит в самих реквизитах, а кнопка «К слайду» есть у всех
    for ask, want in (('5.1', [1, 2]), ('5.10', [3, 4, 0]), ('п. 5.10', [3, 4]), ('п. 5.10.2', [4]), ('7', [6, 0]), ('п.7', [6]), ('п. 7', [6]), ('пункт 7', [6]), ('в пункте 7', [6]), ('п. 19', []), ('19', [0]), ('17', [7]), ('п. 17', [7]), ('пп. 17, 71.1', [7]), ('пункты 17 и 71.1', [7]), ('71.1', [7]),
                      ('п. 3', [0]), ('пункт 11', []), ('п. 35', []), ('пп. 35', []), ('п. 4.1', [8]), ('35', [9]), ('11', [10]), ('3', [0, 8]), ('240', [6, 7]), ('240 17', [7]), ('17 приказа 240', [7]),
                      ('гост 5.10.', [3, 4, 0]), ('5.1 текст', [1, 2]), ('ГОСТ', [0, 1, 2, 3, 4, 5, 8, 10]), ('1', []), ('источник', []), ('слайду', [9])):
        two.fill('#f-norms', ask)
        got = two.locator('#v-norms .x-norm:visible').evaluate_all("a => { const all = [...document.querySelectorAll('#v-norms .group')].length; return a.map(x => x.dataset.point); }")
        points = [x[1] for x in fake]
        check([points.index(x) for x in got] == want and 'слов сразу нет' not in two.inner_text('#v-norms .x-count'), f'поиск норм «{ask}»: найдены {[points.index(x) for x in got]}, а нужны {want}')
    two.fill('#f-norms', 'пп. 4.1 и 3')                                                  # «и» перечня не прерывает: 3 – тоже пункт, а не усиление 3 к п. 4.1.2
    got = two.locator('#v-norms .x-norm:visible').evaluate_all('a => a.map(x => x.dataset.point)')
    check(sorted(got) == ['п. 3.1', 'п. 4.1.2, усиление 3'] and 'всех слов сразу нет' in two.inner_text('#v-norms .x-count'), f'поиск норм «пп. 4.1 и 3»: {got}, {two.inner_text("#v-norms .x-count")}')
    two.fill('#f-norms', '')
    check(two.locator('#v-norms .group .x-norm').evaluate_all('a => a.map(x => x.dataset.point)') == [x[1] for x in fake], 'после поиска нормы не вернулись на свои места')
    c2.close()
    flat = lambda t: re.sub(r'\s', ' ', t)                                              # обычный и неразрывный пробел – одно и то же
    groups = list(dict.fromkeys(flat(x['group']) for x in norms))
    check(page.locator('#v-norms .chip').count() == len(groups) + 1, f'кнопок отбора норм {page.locator("#v-norms .chip").count()}, а документов {len(groups)}')
    # настоящие выписки: «п.» и «пункт» находят только пункты и разделы, а усиления, сноски, слайды доклада и номера примечаний – нет
    clause = lambda p, n: any(x == n or x.startswith(n + '.') for x in re.findall(r'(?:\bпп?\.|раздел\w*)\s*(\d+(?:\.\d+)*)', p))
    check([clause(p, n) for p, n in (('п. 4.1.2, усиление 3', '3'), ('п. 4.1.2, усиление 3', '4'), ('доклад, слайд 35', '35'), ('сноска 11', '11'), ('примечание 2 к п. 5.24.2.3', '2'), ('примечание 2 к п. 5.24.2.3', '5.24'))] == [False, True, False, False, False, True], 'проверка номеров пунктов сама ошибается')
    cards = [x for g in groups for x in norms if flat(x['group']) == g]                  # порядок страницы: по документам
    for n in ('1', '2', '3', '4', '4.1.2', '5.1', '5.16.2', '5.24.2.2', '6', '19'):
        want = [k for k, x in enumerate(cards) if clause(x['p'], n)]
        for word in ('п.', 'пункт', 'пп.'):
            page.fill('#f-norms', f'{word} {n}')
            check(sorted(int(x) for x in head()) == want, f'поиск норм «{word} {n}»: найдены {[cards[int(x)]["p"] for x in head()]}, а нужны {[cards[k]["p"] for k in want]}')
        page.fill('#f-norms', n)
        got = [int(x) for x in head()]
        check(set(got[:len(want)]) == set(want), f'поиск норм «{n}»: первыми стоят не пункты: {[cards[k]["p"] for k in got[:len(want) + 1]]}')
    for ask in ('таблица П.6', 'таблицу п. 6'):                                          # у таблицы свой номер: пункт 6 тут ни при чём, а сама таблица находится
        page.fill('#f-norms', ask)
        want = [k for k, x in enumerate(cards) if 'таблица П.6' in flat(x['p'])]
        check(want and [int(x) for x in head()][:len(want)] == want, f'поиск норм «{ask}»: найдены {[cards[int(x)]["p"] for x in head()]}')
    page.fill('#f-norms', '')
    page.locator('#v-norms .chip').nth(1).click()
    check(len(head()) == sum(flat(x['group']) == groups[0] for x in norms), f'отбор норм «{groups[0]}»: {len(head())}')
    page.locator('#v-norms .x-go:visible').first.click()
    first = next(x for x in norms if flat(x['group']) == groups[0] and x['slides'])['slides'][0]
    want = sum(len(x['slides']) for x in lessons[:first['lesson'] - 1]) + [s['id'] for s in lessons[first['lesson'] - 1]['slides']].index(first['slide']) + 1
    check(page.evaluate(SHOWN) == want and page.locator('[data-act=return]').inner_text() == '‹ К норме' and page.locator('.s-norms').is_visible(), f'из нормы попали на слайд {page.evaluate(SHOWN)}, а нужен {want}')

    page.click('[data-view=plan]')
    check(found('plan') == 133 and page.locator('#v-plan .pause:visible').count() == 3, f'в плане слайдов {found("plan")}, перерывов {page.locator("#v-plan .pause:visible").count()}')
    marked = page.locator('#v-plan .row').evaluate_all("a => { const c = a.map(x => getComputedStyle(x).backgroundColor); return a.flatMap((x, k) => c[k] !== c[(k + 5) % 133] && c[k] !== c[(k + 9) % 133] ? [k + 1] : []); }")
    check(marked == [int(page.locator('.a-pos b').inner_text())] == [k + 1 for k, x in enumerate(page.locator('#v-plan .row').evaluate_all("a => a.map(x => x.getAttribute('aria-current'))")) if x], f'в плане выделены строки {marked}, а открыт слайд {page.locator(".a-pos b").inner_text()}')
    page.fill('#f-plan', 'пустой список')
    check(0 < found('plan') < 20 and page.locator('#v-plan .pause:visible').count() == 0, f'поиск в плане: {found("plan")}')
    page.locator('#v-plan .row:visible').first.click()
    check(page.locator('#v-slides').is_visible() and page.locator('[data-act=return]').is_hidden(), 'из плана слайд не открылся')

    page.click('[data-view=plan]')
    for ask in ('сейчас по плану', 'слайд 12', 'пройден'):                               # служебные подписи строк: в названиях и речи таких слов подряд нет
        page.fill('#f-plan', ask)
        heard = sum(all(re.search(rf'(?<!\w){w}', ' '.join([s['title'], *s['say']]).lower()) for w in ask.split()) for x in lessons for s in x['slides'])
        check(found('plan') <= heard + 30 and found('plan') < 100, f'поиск в плане «{ask}» нашёл служебную подпись: строк {found("plan")}, а слова есть в {heard}')
    page.click('[data-view=materials]')
    total = found('materials')
    page.fill('#f-materials', 'критерии')
    some = found('materials')
    page.fill('#f-materials', '')
    page.click('#v-materials .chip[data-value="workbook"]')
    check(0 < some < total and 0 < found('materials') < total, f'материалы: всего {total}, по слову {some}, тетрадь {found("materials")}')
    page.click('#v-materials .chip[data-value="1"]')
    page.locator('#v-materials summary:visible').first.click()
    page.locator('#v-materials .x-go:visible').first.click()
    check(lessons[0]['slides'][page.evaluate(SHOWN) - 1]['title'].startswith('Задание 1') and page.locator('[data-act=return]').inner_text() == '‹ К материалам', f'раздатка ведёт на слайд {page.evaluate(SHOWN)}')
    check(not errors, f'общий суфлёр, поиск: ошибки {errors[:2]}')
    c.close()


def common_time(browser, base):
    """Московское время, ход занятий, пересчёт. Слайды занятий идут подряд: 33, 34, 33, 33."""
    want = {'08:00': ('8:00', 'занятие 1 начнётся в 9:30', 'занятие 1 через 1 ч 30 мин', None, None), '09:30': ('9:30', 'по плану', 'идёт занятие 1, ещё 1 ч 30 мин', (1, 33), None), '10:59': ('10:59', 'отстаём', 'идёт занятие 1, ещё 1 мин', (1, 33), None),
            '11:00': ('11:00', 'занятие 1 закончилось в 11:00', 'перерыв, занятие 2 через 10 мин', None, 'Перерыв'), '11:10': ('11:10', 'закончилось', 'идёт занятие 2', (34, 67), None), '13:00': ('13:00', 'закончилось', 'обед, занятие 3 через 30 мин', None, 'Обед'),
            '14:59': ('14:59', 'закончилось', 'идёт занятие 3, ещё 1 мин', (68, 100), None), '16:39': ('16:39', 'закончилось', 'идёт занятие 4, ещё 1 мин', (101, 133), None), '16:40': ('16:40', 'закончилось', 'занятия дня закончились', None, None)}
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
                                (first * 60000 + 40000, 'идёт занятие 1', [2], 'отстаём на минуту'), (first * 60000 + 125000, 'идёт занятие 1', [2, 3], 'отстаём на 2 мин'), (90 * 60000 - 1, 'идёт занятие 1, ещё 1 мин', [33], 'отстаём на 1 ч'), (90 * 60000, 'перерыв, занятие 2 через 10 мин', [], 'занятие 1 закончилось в 11:00')):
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
    plan = [row(k) for k in range(1, 134)]
    mins = [s['min'] for n in range(1, 5) for s in json.loads((ROOT / f'_src/lessons/lesson-{n}.json').read_text(encoding='utf-8'))['slides']]
    hand, at = [], 0
    for start, count in ((570, 33), (670, 34), (810, 33), (910, 33)):
        run = start
        for m in mins[at:at + count]:
            hand.append(f'{int(run + 1e-6) // 60}:{int(run + 1e-6) % 60:02}')
            run += m
        at += count
    check(plan == hand, f'время слайдов в плане: {[(k + 1, a, b) for k, (a, b) in enumerate(zip(plan, hand)) if a != b][:4]}')
    check('отстаём на' in state() and page.locator('[data-act=reset]').is_hidden(), f'в 10:00 на первом слайде: {state()}')
    page.keyboard.press('ArrowRight')
    page.click('[data-act=fit]')
    check('Пересчитано до 11:00' in told() and 'осталось 1 ч, слайдов 32' in told().replace('\u00a0', ' '), f'пересчёт: {told()}')
    left = 60 / sum(mins[1:33])
    check(row(1) == 'пройден' and row(2) == '10:00' and row(33) == (lambda x: f'{int(x) // 60}:{int(x) % 60:02}')(660 - mins[32] * left + 1e-6) and row(34) == '11:10' and 'по плану' in state(), f'после пересчёта: {row(1)}, {row(2)}, {row(33)}, {row(34)}, {state()}')
    page.reload()
    check(row(1) == 'пройден' and row(2) == '10:00' and page.locator('.a-pos b').inner_text() == '2', 'пересчёт или место не пережили перезагрузку')
    page.click('[data-act=reset]')
    check([row(k) for k in range(1, 134)] == plan and page.locator('[data-act=reset]').is_hidden() and page.evaluate('document.activeElement.className') == 's-head', '«Сброс» не вернул план или потерял фокус')
    check(told().replace('\u00a0', ' ') == 'Занятие 1 снова по расписанию: 9:30–11:00.', f'сброс: {told()}')
    page.click('[data-view=plan]')
    page.locator('#v-plan .row').nth(33).click()                                        # занятие 2 ещё не началось
    page.click('[data-act=fit]')
    check('Занятие 2 начнётся в 11:10' in told() and 'Начинаем сейчас' in told() and page.locator('[data-act=reset]').is_hidden(), f'пересчёт до начала: {told()}')
    page.click('[data-act=start]')
    check('Занятие 2 идёт с 10:00 до 11:30' in told() and row(34) == '10:00' and row(68) == '13:30' and 'идёт занятие 2, ещё 1 ч 30 мин' in page.locator('.a-day').inner_text() and page.evaluate(look)['due'] == [34], f'«Начинаем сейчас»: {told()}, {page.evaluate(look)}')
    check(page.locator('[data-act=start]').is_hidden() and page.evaluate('document.activeElement.className') == 's-head', 'после «Начинаем сейчас» нет «Сброса» или потерян фокус')
    c.clock.fast_forward(20 * 60000)
    check('отстаём' in state(), f'через 20 минут на том же слайде: {state()}')
    page.click('[data-act=fit]')
    check('Пересчитано до 11:30' in told() and row(34) == '10:20', f'пересчёт своего занятия: {told()}')
    page.click('[data-act=on]')
    check(page.locator('.a-told').is_hidden() and page.locator('.a-pos b').inner_text() == '35', 'сообщение о пересчёте висит и на следующем слайде')
    c.clock.fast_forward(6 * 3600 * 1000)
    page.reload()
    check(row(34) == '11:10' and page.locator('[data-act=reset]').is_hidden(), 'пересчёт, который закончился раньше расписания, не забылся')
    check(not errors, f'общий суфлёр, время: ошибки {errors[:2]}')
    c.close()


def common_memory(browser, base):
    good = {'i': 50, 'view': 'norms', 'fs': 30, 'only': True, 'shift': {}}
    for junk, i, view in ((json.dumps(good), 51, 'norms'), ('{', 1, 'slides'), ('null', 1, 'slides'), ('[]', 1, 'slides'), ('7', 1, 'slides'), (json.dumps({**good, 'i': 133}), 1, 'norms'), (json.dumps({**good, 'i': '5', 'view': 'x'}), 1, 'slides'),
                          (json.dumps({**good, 'shift': {'1': {'from': 99, 't': 1, 'k': 1, 'end': 2}, '2': None, '3': 5}}), 51, 'norms'), (json.dumps({**good, 'shift': 'x', 'fs': 1e9}), 51, 'norms'), (json.dumps({**good, 'shift': None}), 51, 'norms'), (json.dumps({**good, 'i': 132, 'fs': 60}), 133, 'norms'), (json.dumps({**good, 'shift': {'2': {'from': 34, 't': 'x', 'k': -1, 'end': None}}}), 51, 'norms')):
        c = context(browser)
        c.add_init_script(f"localStorage.setItem('{ALL_KEY}', {json.dumps(junk)})")
        page, errors = c.new_page(), []
        watch(page, errors)
        page.goto(base + 'prompter-all.html')
        got = page.locator('.a-pos b').inner_text(), page.locator('.view:visible').get_attribute('id'), page.locator('#v-plan .row time').first.text_content(), page.evaluate("parseInt(getComputedStyle(document.body).getPropertyValue('--fs')) <= 60")
        check(got == (str(i), 'v-' + view, '9:30', True) and not errors, f'общий суфлёр, память {junk[:60]}: {got}, ошибки {errors[:1]}')
        c.close()
    noon = 1768460400000                                                                 # 10:00 по Москве; свой ход занятия берётся, только если он возможен
    # причина: коэффициент больше не хранится – негодное k в старой записи ничего не значит; ход, который закончился раньше расписания, забывается сразу, а не через три часа
    for own, want in (({}, '10:00'), ({'k': 0}, '10:00'), ({'k': 1e300}, '10:00'), ({'end': noon}, '9:30'), ({'end': noon + 36000000}, '9:30'), ({'end': 'x'}, '9:30'), ({'t': noon + 120000}, '9:30'), ({'from': -1}, '9:30'), ({'begin': noon + 1000}, '9:30'), ({'begin': None}, '9:30'), ({'begin': noon - 1200000}, '10:00'), ({'begin': noon - 1860000}, '10:00'), ({'begin': noon - 1920000}, '9:30'), ({'begin': noon - 84000000, 'end': noon + 5400000}, '9:30'),
                      ({'t': noon - 14400000, 'end': noon - 60000}, '9:30'), ({'t': noon - 86400000, 'end': noon - 82800000}, '9:30')):
        c = context(browser, clock='2026-01-15T07:00:00Z')
        c.add_init_script(f"localStorage.setItem('{ALL_KEY}', {json.dumps(json.dumps({**good, 'shift': {'1': {'from': 0, 't': noon, 'k': 1, 'end': noon + 3600000, **own}}}))})")
        page = c.new_page()
        page.goto(base + 'prompter-all.html')
        got, last = page.locator('#v-plan .row time').first.text_content(), page.locator('#v-plan .row time').nth(32).text_content()
        check(got == want and re.fullmatch(r'10:5\d', last), f'общий суфлёр, свой ход занятия из памяти {own}: первый слайд в {got}, а нужно {want}; последний в {last}, а занятие кончается в 11:00')
        c.close()
    # в записи два ручных старта, которые накладываются: главный – последний; старт, который к новому уже закончился, остаётся
    at = lambda h, m: noon + ((h - 10) * 60 + m) * 60000
    run = lambda start, t, t0, end: {'from': start, 't': t, 'end': end, **({} if t0 is None else {'begin': t0})}
    for what, now, one, two, day, due, rows in (
            ('прежний вид записи', '08:10', run(0, at(10, 0), None, at(11, 30)), run(33, at(11, 10), None, at(12, 40)), 'идёт занятие 2', [34], ('9:30', '11:10')),
            ('первое пересчитали позже второго старта', '08:15', run(5, at(11, 12), at(10, 0), at(11, 30)), run(33, at(11, 10), at(11, 10), at(12, 40)), 'идёт занятие 2', None, ('9:30', '11:10')),
            ('второе начали раньше первого', '07:35', run(0, at(10, 30), at(10, 30), at(12, 0)), run(33, at(10, 0), at(10, 0), at(11, 30)), 'идёт занятие 1', None, ('10:30', '11:10')),
            ('первое закончилось, второе пересчитали', '08:30', run(0, at(9, 50), at(9, 50), at(11, 20)), run(33, at(11, 25), at(11, 10), at(12, 40)), 'идёт занятие 2', None, ('9:50', '11:25'))):
        c = context(browser, clock=f'2026-01-15T{now}:00Z')
        c.add_init_script(f"for (const x of [localStorage, sessionStorage]) x.setItem('{ALL_KEY}', {json.dumps(json.dumps({'i': 0, 'shift': {'1': one, '2': two}}))})")
        page = c.new_page()
        page.goto(base + 'prompter-all.html')
        got = page.locator('.a-day').inner_text().replace('\u00a0', ' '), page.locator('#v-plan .row').evaluate_all("a => a.flatMap((r, k) => r.querySelector('strong').hidden ? [] : [k + 1])"), tuple(page.locator('#v-plan .row time').nth(k).text_content() for k in (0, 33))
        check(got[0].startswith(day) and (due is None or got[1] == due) and got[2] == rows, f'два старта в памяти, {what}: {got}, а нужны «{day}», {due}, {rows}')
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
    for key, want in (('End', 133), ('ArrowRight', 133), ('PageUp', 132), ('Home', 1), ('ArrowLeft', 1), ('PageDown', 2), ('ArrowRight', 3), ('Space', 4), ('ArrowLeft', 3), ('Control+ArrowRight', 3)):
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
        page.focus('.a-pos')                                                             # причина: в разделах с поиском курсор теперь стоит в поле, там цифра – это текст
        page.keyboard.press(str(k))
        check(page.locator('.view:visible').get_attribute('id') == 'v-' + v and page.locator('.a-tabs [aria-current]').get_attribute('data-view') == v, f'клавиша {k}: открыт не раздел {v}')
        page.keyboard.press('ArrowRight')
        check(page.locator('.a-pos b').inner_text() == '2', f'раздел {v}: стрелка сменила слайд')
        if v in ('questions', 'norms'):
            page.focus('.a-pos')
            page.keyboard.press('ArrowRight')
            check(page.locator('.a-pos b').inner_text() == '2', f'раздел {v}: стрелка вне поля сменила слайд')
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
    page.keyboard.press('ArrowRight')                                                    # первым листает сам суфлёр: окно слушателей ещё ничего не нажимало
    both(101, 'после перезагрузки листает суфлёр')
    page.reload()
    page.wait_for_timeout(700)
    page.keyboard.press('ArrowLeft')
    both(100, 'после перезагрузки листает суфлёр, назад')
    screen.keyboard.press('ArrowLeft')
    both(99, 'после перезагрузки листает окно слушателей')
    page.keyboard.press('2')
    screen.keyboard.press('ArrowLeft')
    until(screen, f'{SHOWN} === 98', f'общий суфлёр {name}: в разделе вопросов окно слушателей не листается')
    page.click('[data-view=slides]')                                                     # причина: курсор стоит в поле поиска вопросов, цифра набралась бы в него
    both(98, 'возврат к слайдам')
    page.evaluate("postMessage({kind: 'kapo-all', from: 'show', id: 'a', at: 5, step: 1}, '*')")
    screen.evaluate("""() => { const say = {kind: 'kapo-all', from: 'show', id: 'a', at: 5, step: 0}; for (const x of [{kind: 'fstec-sdlc', n: 1, step: 1}, {...say, step: 5}, {...say, step: 1, at: 999}, {...say, step: 1, id: 7}, {...say, step: 1, from: 'talk'}, {step: 1}]) opener.postMessage(x, '*');
        const ok = {kind: 'kapo-all', from: 'talk', host: 'b', to: 7}; postMessage(ok, '*'); window.moved = false;
        for (const x of [null, 5, {...ok, kind: 'fstec-sdlc', n: 1}, {...ok, to: 999}, {...ok, to: '7'}, {...ok, to: -1}, {...ok, from: 'show'}]) { dispatchEvent(new MessageEvent('message', {source: opener, data: x})); window.moved = window.moved || !document.querySelectorAll('.screen .slide')[97].classList.contains('on'); } }""")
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


def flat_text(t):
    return re.sub(r'\s+', ' ', t.replace('\u2011', '-')).lower().replace('ё', 'е').strip()


def common_asks(browser, base):
    """Живые запросы слушателей: нужный вопрос стоит в первых трёх."""
    c = context(browser)
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(base + 'prompter-all.html')
    page.click('[data-view=questions]')
    titles = '#v-questions .x-q > summary > span'
    home = page.locator(titles).all_text_contents()
    known, order = [flat_text(x) for x in home], lambda: page.locator(titles).all_text_contents()

    def place(ask, want):
        lost = [w for w in want if not any(flat_text(w) in x for x in known)]
        check(not lost, f'запрос «{ask}»: в вопросах нет слов {lost}, поправьте NAMED и LIVE')
        page.fill('#f-questions', ask)
        got = [flat_text(x) for x in page.locator('#v-questions .x-found .x-q:visible > summary > span').all_text_contents()]
        return next((k for k, x in enumerate(got, 1) if any(flat_text(w) in x for w in want)), 0)
    named = rows(NAMED)
    for ask, want in named:
        k = place(ask, want)
        check(0 < k <= 3, f'запрос «{ask}»: нужный вопрос на месте {k}, а должен быть в первых трёх')
    words = rows(WORDS)
    for ask, want in words:
        k = place(ask, want)
        check(0 < k <= 5, f'запрос «{ask}»: нужный вопрос на месте {k}, а должен быть в первых пяти')
    same = re.findall(r'^    \[(.+)\],?$', re.search(r'const SAME = \[(.*?)\n  \];', (ROOT / 'assets/prompter-all.js').read_text('utf-8'), re.S)[1], re.M)
    asked = flat_text(' ' + ' ; '.join(ask for ask, _ in named + words))
    bare = [x for x in same if not any(f' {t[:max(2, len(t) - 2)]}' in asked for t in re.findall(r"'([^']+)'", x))]
    check(len(same) > 50 and not bare, f'замен слов {len(same)}, без запроса в NAMED и WORDS: {bare}')
    print(f'поиск: слов слушателя {len(words)}, строк замен {len(same)}, у каждой есть свой запрос')
    live = rows(LIVE)
    missed = [ask for ask, want in live if not 0 < place(ask, want) <= 3]
    print(f'поиск: названных запросов {len(named)}, живых {len(live)}, из них нужное в первых трёх у {len(live) - len(missed)}; мимо: {"; ".join(missed)}')
    for spoil, what in ((live[:-7], 'семь запросов убрали'), (live[:-1] + live[:1], 'запрос повторили'), (live[:-1] + [(live[0][0].upper() + '?', live[0][1])], 'повторили другими буквами'), (live[:-1] + [('???', live[-1][1])], 'вместо запроса одни знаки')):
        check(live_wrong(spoil), f'проверка набора живых запросов не заметила: {what}')
    check(not live_wrong(live), f'живые запросы: {live_wrong(live)}')
    check(len(live) - len(missed) >= LEAST, f'живых запросов {len(live)}, нужное нашли {len(live) - len(missed)}, а надо не меньше {LEAST}')

    # слово набирают по буквам: вопрос, где есть слово с таким началом, не пропадает ни на одном шаге
    found = lambda: {flat_text(x) for x in page.locator('#v-questions .x-found .x-q:visible > summary > span').all_text_contents()}
    page.fill('#f-questions', '')                                                        # карточки снова в порядке home
    texts = page.locator('#v-questions .x-q[data-item]').evaluate_all("a => a.map(x => x.querySelector('summary > span').textContent + ' ' + x.querySelector('.x-ans').textContent)")
    whole = {flat_text(title): flat_text(t) for title, t in zip(home, texts)}
    for ask in ('орган', 'сбор'):                                                         # а карточки с самим словом стоят выше тех, где есть только длинные слова с таким началом
        page.fill('#f-questions', ask)
        got = [flat_text(x) for x in page.locator('#v-questions .x-found .x-q:visible > summary > span').all_text_contents()]
        word = [re.search(rf'(?<![а-я]){ask}(?![а-я])', whole[x]) is not None for x in got]
        far = [re.search(rf'(?<![а-я]){ask}[а-я]{{0,4}}(?![а-я])', whole[x]) is None and re.search(rf'(?<![а-я]){ask}', whole[x]) is not None for x in got]
        check(any(word) and any(far) and max(k for k, x in enumerate(word) if x) < min(k for k, x in enumerate(far) if x), f'запрос «{ask}»: длинное слово выше самого слова; со словом {sum(word)}, с длинным {sum(far)}')
    for word, least in (('лицензия', 'лицен'), ('уязвимость', 'уязви'), ('зависимость', 'завис'), ('проверяющий', 'прове')):
        for k in range(len(least), len(word) - 1):
            begun = {x for x in known if re.search(rf'(?<![а-я]){word[:k]}', x)}
            page.fill('#f-questions', word[:k])
            check(begun and begun <= found(), f'начало слова «{word[:k]}»: вопросов с ним {len(begun)}, потеряны {sorted(begun - found())[:3]}')

    page.fill('#f-questions', 'цена')
    check(not any('сценари' in flat_text(x) and 'стоит' not in flat_text(x) for x in page.locator('#v-questions .x-found .x-q').all_text_contents()), '«цена» нашла «сценарий»')
    count, shown = lambda: page.locator('#v-questions .x-count').inner_text().replace('\u00a0', ' '), lambda: page.locator('#v-questions .x-found .x-q:visible').count()
    page.fill('#f-questions', 'python ыыыы')                                            # второго слова нет нигде
    check('всех слов сразу нет' in count() and 0 < shown() <= 30 and 'Python' in page.locator('#v-questions .x-found .x-q').first.inner_text(), f'неполное совпадение: {count()}')
    page.fill('#f-questions', 'какой сканер лицензий бесплатный')                               # полных совпадений мало: ниже под заголовком стоят похожие
    parts = page.locator('#v-questions .x-found > *').evaluate_all("a => a.map(x => x.matches('.x-alike') ? '' : x.querySelector('summary > span:last-child').textContent.replace(/\\u00a0/g, ' '))")
    line = parts.index('') if '' in parts else 0
    check(0 < line < 5 and len(parts) - line > 2 and any('бесплатный сканер лицензий' in x for x in parts[:line]) and count() == f'найдено {line} из {len(home)}, ниже похожее: {len(parts) - line - 1}', f'похожее под найденным: {count()}, заголовок на месте {line} из {len(parts)}')
    page.fill('#f-questions', 'python')
    check(page.locator('#v-questions .x-alike').count() == 0, 'заголовок «Похожее» остался от прежнего запроса')
    check('всех слов' not in count() and count().startswith(f'найдено {shown()} из'), f'полное совпадение: {count()}')
    alone = shown()
    page.fill('#f-questions', 'а можно ли нам это на python')                          # служебные слова не обязаны стоять в карточке
    check(shown() == alone and count().startswith('найдено'), f'служебные слова мешают поиску: {count()}, а без них {alone}')
    page.fill('#f-questions', 'как')                                                     # запрос из одного служебного слова тоже ищется
    check(0 < shown() < len(home), f'служебное слово: {count()}')
    page.fill('#f-questions', 'уязвим')                                                  # слово ещё не дописали
    check(shown() > 10, f'начало слова: {count()}')
    first = page.locator('#v-questions .x-found .x-q').first
    page.fill('#f-questions', 'сколько лет всё это хранить')
    of = first.evaluate("x => getComputedStyle(x.querySelector('summary'), '::before').content")
    check('занятие 4' in of, f'в списке найденного не видно, из какого занятия вопрос: {of}')
    page.fill('#f-questions', '')
    check(order() == home and page.locator('#v-questions .x-found > *').count() == 0, 'после поиска вопросы не вернулись на свои места')

    # В-10: отбор и «Очистить»
    page.click('#v-questions .chip[data-value="1"]')
    page.fill('#f-questions', 'qmake')                                                    # такой вопрос есть только в занятии 4
    none = page.locator('#v-questions .x-none')
    said = none.inner_text().replace('\u00a0', ' ')
    check(none.is_visible() and '«Занятие 1»: ничего не найдено. В остальных: ' in said and page.locator('#v-questions [data-act=all]').is_visible(), f'пусто в выбранном занятии: {said}')
    page.click('#v-questions [data-act=all]')
    check(shown() >= 1 and page.input_value('#f-questions') == 'qmake' and page.get_attribute('#v-questions .chip[data-value=""]', 'aria-pressed') == 'true' and none.is_hidden(), f'«Показать все»: {count()}')
    page.click('#v-questions .chip[data-value="1"]')
    page.click('#v-questions [data-act=clear]')
    check(page.locator('#v-questions [data-item]:visible').count() == len(home) and page.get_attribute('#v-questions .chip[data-value=""]', 'aria-pressed') == 'true' and page.input_value('#f-questions') == '', '«Очистить» не сняла отбор')
    page.fill('#f-questions', 'ыыыы')
    check('Ничего не найдено' in none.inner_text() and page.locator('#v-questions [data-act=all]').is_hidden(), f'пусто везде: {none.inner_text()}')
    check(not errors, f'общий суфлёр, запросы: ошибки {errors[:2]}')
    c.close()


def common_field(browser, base):
    """Курсор в поле поиска, клавиша «/», план у текущего слайда, подсказки ведущему, знак раскрытия у норм."""
    c = context(browser)
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(base + 'prompter-all.html')
    active, view = lambda: page.evaluate('document.activeElement.id'), lambda: page.locator('.view:visible').get_attribute('id')
    for v in ('norms', 'questions'):
        page.click(f'[data-view={v}]')
        page.keyboard.type('5.10.2')
        check(view() == 'v-' + v and page.input_value(f'#f-{v}') == '5.10.2', f'{v}: номер набран не в поле, открыт {view()}, в поле «{page.input_value(f"#f-{v}")}»')
        page.click('[data-view=slides]')
        page.keyboard.press({'norms': '3', 'questions': '2'}[v])
        page.keyboard.type('7')                                                          # прежний запрос выделен и заменяется целиком
        check(page.input_value(f'#f-{v}') == '7', f'{v}: прежний запрос не выделен, в поле «{page.input_value(f"#f-{v}")}»')
        page.click(f'[data-act=clear]:visible')
        page.click('[data-view=slides]')
    for v in ('plan', 'materials'):
        page.click(f'[data-view={v}]')
        check(active() != f'f-{v}', f'{v}: курсор встал в поле сам')
        page.evaluate('scrollTo(0, 900)')
        page.keyboard.press('/')
        check(active() == f'f-{v}' and page.input_value(f'#f-{v}') == '' and page.evaluate('scrollY') == 0, f'{v}: «/» не поставила курсор в поле')
    page.click('[data-view=slides]')
    page.keyboard.press('/')
    check(view() == 'v-questions' and active() == 'f-questions' and page.input_value('#f-questions') == '', '«/» из слайдов не открыла вопросы с курсором в поле')
    page.keyboard.type('5/6')
    check(page.input_value('#f-questions') == '5/6', '«/» внутри поля не набирается')
    page.keyboard.press('Escape')
    page.keyboard.press('Escape')
    check(view() == 'v-slides', f'два раза Esc из поиска: открыт {view()}')
    page.evaluate("document.body.dispatchEvent(new KeyboardEvent('keydown', {key: '.', code: 'Slash', bubbles: true, cancelable: true}))")     # русская раскладка
    check(view() == 'v-questions' and active() == 'f-questions', 'та же клавиша в русской раскладке не открыла вопросы')
    check(page.locator('#v-questions .x-key').is_visible() and '/' in page.locator('#v-questions .x-key').inner_text(), 'у поля не сказано о клавише «/»')
    page.click('[data-view=slides]')

    # план открывается у текущего слайда каждый раз
    seen = lambda k: page.locator('#v-plan .row').nth(k - 1).evaluate("x => { const r = x.getBoundingClientRect(); return r.top >= document.querySelector('.a-top').offsetHeight && r.bottom <= innerHeight - document.querySelector('.a-nav').offsetHeight; }")
    page.click('[data-view=plan]')
    check(seen(1), 'план: первого слайда не видно')
    page.click('[data-view=slides]')
    for _ in range(60):
        page.keyboard.press('ArrowRight')
    page.click('.a-pos')
    check(view() == 'v-plan' and seen(61), 'план открылся не у текущего слайда')
    page.fill('#f-plan', 'библиотека')
    page.evaluate('scrollTo(0, 300)')
    y = page.evaluate('scrollY')
    page.click('.a-pos')
    page.click('.a-pos')
    check(abs(page.evaluate('scrollY') - y) < 3, 'план с запросом в поле открылся не там, где его оставили')
    page.click('[data-view=slides]')

    # часть ответа в квадратных скобках – подсказка ведущему, вид как в речи
    import prompter_all
    page.evaluate("html => { document.querySelector('.s-say').innerHTML = '<p class=\"x-cue\">Показать схему</p>'; document.querySelector('.s-qa').hidden = false; document.querySelector('.s-qa div').innerHTML = '<details class=\"x-q\" open><summary>В</summary><div class=\"x-ans\">' + html + '</div></details>'; }",
                  prompter_all.spoken('Да. [Показать приказ.] Срок назван в п. 7.', True) + prompter_all.spoken('[Дальше – только если спросят.]') + prompter_all.spoken('Без подсказок.'))
    look = page.evaluate("[...document.querySelectorAll('.s-say .x-cue, .s-qa .x-cue')].map(x => { const s = getComputedStyle(x); return [x.textContent.replace(/\\s/g, ' '), s.color, s.backgroundColor, s.fontWeight].join('|'); })")
    check([x.split('|')[0] for x in look] == ['Показать схему', 'Показать приказ.', 'Дальше – только если спросят.'] and len({x.split('|', 1)[1] for x in look}) == 1, f'подсказки ведущему в ответах выглядят не так, как в речи: {look}')
    check('[' not in page.locator('.s-qa').inner_text() and page.locator('.s-qa .short').inner_text().startswith('Да.'), 'в ответе остались квадратные скобки')
    c.close()

    c = context(browser)
    page = c.new_page()
    page.goto(base + 'prompter-all.html')
    for _ in range(150):
        if page.locator('.s-norms').is_visible() and page.locator('.s-qa').is_visible():
            break
        page.keyboard.press('ArrowRight')
    sign = "x => [getComputedStyle(x, '::after').content, getComputedStyle(x).borderTopWidth, getComputedStyle(x).borderTopColor]"
    box = lambda css: page.locator(css).first.evaluate("x => { const s = getComputedStyle(x), f = x.localName === 'details' ? getComputedStyle(x.querySelector('summary'), '::after').content : getComputedStyle(x, '::after').content; return [f, s.borderTopWidth, s.borderTopColor, s.borderTopStyle]; }")
    check(box('.s-norms > summary') == box('.s-qa .x-q') and '+' in box('.s-norms > summary')[0], f'«Нормы к слайду» выглядит не как вопросы: {box(".s-norms > summary")}, {box(".s-qa .x-q")}')
    page.click('.s-norms > summary')
    check('–' in box('.s-norms > summary')[0], 'у раскрытых норм знак не сменился')
    c.close()

    c = context(browser, 820, 1180, has_touch=True)                                      # пальцем: клавиатура сама не выскакивает
    page = c.new_page()
    page.goto(base + 'prompter-all.html')
    for v in ('questions', 'norms'):
        page.locator(f'[data-view={v}]').tap()
        check(page.locator(f'#v-{v}').is_visible() and page.evaluate('document.activeElement.localName') != 'input', f'{v}: касание поставило курсор в поле')
    c.close()
    check(not errors, f'общий суфлёр, поле поиска: ошибки {errors[:2]}')


def common_place(browser, base):
    """Место, с которого ушли к чужому слайду, и строка сообщения."""
    c = context(browser, clock='2026-01-15T07:00:00Z')                                   # 10:00 по Москве
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(base + 'prompter-all.html')
    at, back = lambda: page.locator('.a-pos b').inner_text(), page.locator('[data-act=place]')
    c.clock.run_for(2000)

    def from_norm(ask, n=0):
        page.click('[data-view=norms]')
        page.fill('#f-norms', ask)
        page.locator('#v-norms .x-found .x-go').nth(n).click()
        return at()
    for _ in range(19):
        page.keyboard.press('ArrowRight')
    check(at() == '20' and back.is_hidden(), 'кнопка возврата к слайду есть до ухода')
    far = from_norm('5.17.2')
    check(far != '20' and back.inner_text() == '‹ Вернуться на слайд 20' and page.locator('[data-act=return]').inner_text() == '‹ К норме', f'ушли на слайд {far}: {back.inner_text()}')
    page.click('[data-act=return]')
    check(page.locator('#v-norms').is_visible() and back.inner_text() == '‹ Вернуться на слайд 20', 'возврат к норме стёр место')
    page.click('[data-view=slides]')
    page.keyboard.press('ArrowRight')
    from_norm('5.24.2.2')
    check(back.inner_text() == '‹ Вернуться на слайд 20', f'второй переход сменил место: {back.inner_text()}')
    back.click()
    check(at() == '20' and page.locator('#v-slides').is_visible() and back.is_hidden() and page.locator('[data-act=return]').is_hidden() and page.evaluate('document.activeElement.className') == 's-head', f'возврат на место: слайд {at()}')
    from_norm('5.17.2')
    page.click('[data-act=forget]')
    check(at() == far and back.is_hidden() and page.evaluate("document.activeElement !== document.body"), 'крестик не убрал кнопку возврата или потерял фокус')
    page.keyboard.press('Home')
    for _ in range(19):
        page.keyboard.press('ArrowRight')
    from_norm('5.17.2')
    page.click('[data-view=plan]')
    check(back.is_visible(), 'в другом разделе кнопки возврата не видно')
    page.locator('#v-plan .row').nth(18).click()
    check(back.is_visible() and at() == '19', 'переход из плана стёр место')
    page.keyboard.press('ArrowRight')
    check(at() == '20' and back.is_hidden(), 'дошли до места сами, а кнопка осталась')
    page.click('[data-view=plan]')
    page.locator('#v-plan .row').nth(100).click()
    check(back.is_hidden(), 'обычный переход из плана оставил кнопку возврата')

    # место возврата переживает перезагрузку и убирается теми же действиями
    def away():
        page.keyboard.press('Home')
        for _ in range(19):
            page.keyboard.press('ArrowRight')
        return from_norm('5.17.2')
    for what, leave in (('вернулись кнопкой', back.click), ('нажали крестик', lambda: page.click('[data-act=forget]')), ('дошли сами', lambda: (page.keyboard.press('Home'), [page.keyboard.press('ArrowRight') for _ in range(19)]))):
        far = away()
        page.reload()
        check(at() == far and back.is_visible() and back.inner_text() == '‹ Вернуться на слайд 20', f'после перезагрузки: слайд {at()}, а был {far}; кнопки возврата {"нет" if back.is_hidden() else back.inner_text()}')
        if back.is_hidden():
            break                                                                        # нажимать нечего, о пропаже уже сказано
        leave()
        now = at()
        check(now == (far if what == 'нажали крестик' else '20') and back.is_hidden(), f'после перезагрузки {what}: слайд {now}, кнопка видна: {back.is_visible()}')
        page.reload()
        check(at() == now and back.is_hidden(), f'{what} и ещё раз перезагрузили: слайд {at()}, а был {now}; кнопка возврата видна: {back.is_visible()}')
    far = away()
    near = c.new_page()                                                                  # соседняя вкладка чужое место возврата не показывает
    near.goto(base + 'prompter-all.html')
    check(near.locator('.a-pos b').inner_text() == far and near.locator('[data-act=place]').is_hidden(), 'новая вкладка показала место возврата соседней')
    near.close()
    for spoiled in (133, -1, '5', 1.5, int(far) - 1):
        page.evaluate("([key, place]) => sessionStorage.setItem(key, JSON.stringify({...JSON.parse(sessionStorage.getItem(key)), place}))", [ALL_KEY, spoiled])
        page.reload()
        check(at() == far and back.is_hidden(), f'негодное место возврата {spoiled!r}: слайд {at()}, кнопка видна: {back.is_visible()}')

    # сообщение живёт до смены слайда, каким бы способом он ни сменился
    told = page.locator('.a-told')
    page.keyboard.press('Home')
    swipe = '''() => { const at = document.querySelector('.s-say'), t = x => new Touch({identifier: 1, target: at, clientX: x, clientY: 300});
        at.dispatchEvent(new TouchEvent('touchstart', {bubbles: true, touches: [t(400)]})); at.dispatchEvent(new TouchEvent('touchend', {bubbles: true, changedTouches: [t(200)]})); }'''
    for name, move in (('стрелка', lambda: page.keyboard.press('ArrowRight')), ('End', lambda: page.keyboard.press('End')), ('палец', lambda: page.evaluate(swipe)), ('кнопка', lambda: page.click('[data-act=on]'))):
        page.keyboard.press('Home')
        page.click('[data-act=fit]')
        check(told.is_visible(), f'сообщения о пересчёте нет ({name})')
        c.clock.run_for(3000)
        check(told.is_visible(), f'сообщение пропало само ({name})')
        move()
        check(told.is_hidden(), f'сообщение осталось после смены слайда: {name}')
    check(not errors, f'общий суфлёр, возврат к слайду: ошибки {errors[:2]}')
    c.close()


def common_course(browser, base):
    """Ход занятий: последний старт главный, конец своего хода, полночь, настоящее время в плане."""
    def begin(utc, slide=1, half=False):
        """half – первый слайд занятия 3 на полминуты: в самих занятиях минуты целые, а после правки слайда такое возможно."""
        c = context(browser, clock=f'2026-01-15T{utc}:00Z')
        page = c.new_page()
        if half:
            html, put = re.subn(r'("n": ?3, ?"i": ?1,.*?"min": ?)1\b', r'\g<1>0.5', (ROOT / 'prompter-all.html').read_text(encoding='utf-8'), count=1)
            check(put == 1, 'слайд на полминуты не подставился')
            page.route('**/prompter-all.html', lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8'))
        page.goto(base + 'prompter-all.html')
        c.clock.run_for(2000)
        lead(page, slide)
        return c, page
    row = lambda page, k: page.locator('#v-plan .row').nth(k - 1).locator('time').text_content()
    text = lambda page, css: page.locator(css).first.text_content().replace('\u00a0', ' ')
    due = lambda page: page.locator('#v-plan .row').evaluate_all("a => a.flatMap((r, k) => r.querySelector('strong').hidden ? [] : [k + 1])")
    saved = lambda page: sorted(page.evaluate(f"JSON.parse(localStorage.getItem('{ALL_KEY}')).shift"))

    def lead(page, slide):
        page.click('[data-view=plan]')
        page.locator('#v-plan .row').nth(slide - 1).click()

    def head(page, n):
        return text(page, f'#v-plan [data-lesson="{n}"] h3')

    c, page = begin('07:00')                                                             # 10:00: занятие 1, потом занятие 2, пока первое по своему ходу ещё идёт
    page.click('[data-act=start]')
    c.clock.fast_forward(70 * 60000)
    lead(page, 34)
    page.click('[data-act=start]')
    check('идёт занятие 2' in text(page, '.a-day') and due(page) == [34] and saved(page) == ['2'], f'второй старт: {text(page, ".a-day")}, по плану {due(page)}, свой ход у {saved(page)}')
    page.click('[data-act=reset]')
    check(row(page, 1) == '9:30' and saved(page) == [], f'после «Сброса» остался ход прежнего занятия: {row(page, 1)}')
    c.close()

    c, page = begin('05:00')                                                             # в 8:00 прорепетировали занятие 1
    page.click('[data-act=start]')
    check(row(page, 1) == '8:00', f'репетиция в 8:00: {row(page, 1)}')
    c.clock.fast_forward(91 * 60000)
    check(text(page, '.a-day').startswith('идёт занятие 1') and row(page, 1) == '9:30' and page.locator('[data-act=reset]').is_hidden() and saved(page) == [], f'после репетиции в 9:31: {text(page, ".a-day")}, {row(page, 1)}')
    check(text(page, '.a-told') == 'Занятие 1 по вашему старту закончилось в 9:30. Время снова по расписанию: 9:30–11:00.' and page.locator('.a-told').is_visible(), f'о забытом ходе не сказано: {text(page, ".a-told")}')
    c.close()

    for utc, first, own in (('05:10', '9:30', False), ('05:20', '8:20', True)):          # кончилось в 9:40 – репетиция, в 9:50 – уже занятие
        c, page = begin(utc)
        page.click('[data-act=start]')
        c.clock.fast_forward(92 * 60000)
        check(row(page, 1) == first and page.locator('[data-act=reset]').is_visible() == own, f'граница репетиции, старт в {utc} UTC: первый слайд в {row(page, 1)}, а нужно {first}')
        c.close()

    c, page = begin('07:50', 34)                                                         # 10:50: занятие 2 начали раньше и не уложились
    page.click('[data-act=start]')
    c.clock.fast_forward(5 * 60000)
    lead(page, 60)
    c.clock.fast_forward(86 * 60000)
    check('занятие 2 закончилось в 12:20' in text(page, '.a-state') and row(page, 34) == '10:50' and page.locator('[data-act=reset]').is_visible() and saved(page) == ['2'], f'в 12:21 ход занятия 2, начатого в 10:50, забылся: {text(page, ".a-state")}, {row(page, 34)}')
    c.clock.fast_forward(20 * 60000)
    check(row(page, 34) == '11:10' and saved(page) == [] and 'по вашему старту закончилось в 12:20' in text(page, '.a-told'), f'в 12:41, после конца по расписанию, ход занятия 2 остался: {row(page, 34)}, {text(page, ".a-told")}')
    c.close()

    c, page = begin('08:10', 34)                                                         # занятие 2 начали вовремя, но не в ноль секунд
    page.click('[data-act=start]')
    notes = page.locator('#v-plan .pause em').evaluate_all('a => a.filter(x => !x.hidden || x.textContent).map(x => x.textContent)')
    check(text(page, '.a-told') == 'Занятие 2 идёт с 11:10 до 12:40.' and notes == [], f'старт вовремя, а в плане заметки: {notes}; {text(page, ".a-told")}')
    c.close()

    c, page = begin('07:00')                                                             # началось позже и закончилось позже расписания: до конца дня помним
    page.click('[data-act=start]')
    c.clock.fast_forward(105 * 60000)
    check('закончилось в 11:30' in text(page, '.a-state') and row(page, 1) == '10:00', f'свой ход, который длиннее расписания: {text(page, ".a-state")}, {row(page, 1)}')
    c.clock.fast_forward(5 * 3600000)
    check(row(page, 1) == '10:00', f'свой ход забыт в тот же день: {row(page, 1)}')
    c.clock.fast_forward(8 * 3600000)
    check(row(page, 1) == '9:30' and saved(page) == [], f'свой ход помнится на следующие сутки: {row(page, 1)}')
    c.close()

    c, page = begin('19:00')                                                             # 22:00 – 23:30, потом полночь
    page.click('[data-act=start]')
    c.clock.fast_forward(150 * 60000)
    check(text(page, '.a-day') == 'занятие 1 через 9 ч' and row(page, 1) == '9:30', f'после полуночи вчерашний ход: {text(page, ".a-day")}, {row(page, 1)}')
    c.close()
    c, page = begin('20:00')                                                             # 23:00 – 0:30: через полночь ход продолжается
    page.click('[data-act=start]')
    c.clock.fast_forward(80 * 60000)
    page.reload()
    check(text(page, '.a-day').startswith('идёт занятие 1, ещё 10 мин') or text(page, '.a-day').startswith('идёт занятие 1, ещё 11 мин'), f'через полночь ход прервался: {text(page, ".a-day")}')
    c.clock.fast_forward(12 * 60000)
    check(text(page, '.a-day').startswith('занятие 1 через') and row(page, 1) == '9:30', f'ход, закончившийся после полуночи: {text(page, ".a-day")}')
    c.close()

    c, page = begin('06:50')                                                             # 9:50: занятие 1 заходит на перерыв и на занятие 2
    pause = lambda n: text(page, f'#v-plan [data-pause="{n}"]')
    check(head(page, 1).startswith('9:30–11:00 Занятие 1') and 'расписанию' not in head(page, 1) and 'заходит' not in pause(1), f'план до пересчёта: {head(page, 1)}, {pause(1)}')
    page.click('[data-act=start]')
    told = text(page, '.a-told')
    check(told == 'Занятие 1 идёт с 9:50 до 11:20. Оно заходит на перерыв и на 10 мин занятия 2.', f'сообщение после «Начинаем сейчас»: {told}')
    check(head(page, 1).startswith('9:50–11:20, по расписанию 9:30–11:00 Занятие 1') and head(page, 2).startswith('11:10–12:40 Занятие 2'), f'заголовки плана: {head(page, 1)}; {head(page, 2)}')
    check('сюда заходит занятие 1, идёт до 11:20' in pause(1) and 'заходит' not in pause(2), f'перерывы: {pause(1)}; {pause(2)}')
    page.click('[data-act=reset]')
    check(head(page, 1).startswith('9:30–11:00 Занятие 1') and 'заходит' not in pause(1), f'план после «Сброса»: {head(page, 1)}, {pause(1)}')
    page.keyboard.press('ArrowRight')
    page.click('[data-act=fit]')
    check(head(page, 1).startswith('9:30–11:00 Занятие 1'), f'пересчёт до того же конца сменил время занятия: {head(page, 1)}')
    lead(page, 34)
    page.click('[data-act=start]')
    check(text(page, '.a-told') == 'Занятие 2 идёт с 9:50 до 11:20. Оно заходит на перерыв.', f'старт занятия 2 в 9:50: {text(page, ".a-told")}')
    c.close()
    c, page = begin('08:10')                                                             # 11:10: занятие 1 вместо второго
    page.click('[data-act=start]')
    check(text(page, '.a-told') == 'Занятие 1 идёт с 11:10 до 12:40. Оно заходит на всё занятие 2.', f'старт в 11:10: {text(page, ".a-told")}')
    c.close()
    c, page = begin('08:05')                                                             # 11:05, занятие 1: 11:05–12:35
    page.click('[data-act=start]')
    check('Оно заходит на 1 ч 25 мин занятия 2.' in text(page, '.a-told') and 'занятие 1 началось в 11:05' in pause(1), f'старт в перерыв: {text(page, ".a-told")}; {pause(1)}')
    c.close()
    c, page = begin('07:20')                                                             # 10:20–11:50; пересчёт с опозданием на 85 минут и с растяжкой начала и конца не двигает и помнится
    page.click('[data-act=start]')
    for wait, slide in ((3 * 60000, 32), (82 * 60000, 12)):
        c.clock.fast_forward(wait)
        lead(page, slide)
        page.click('[data-act=fit]')
        was = head(page, 1), row(page, slide)
        page.reload()
        check(was[0].startswith('10:20–11:50, по расписанию') and was == (head(page, 1), row(page, slide)) and page.locator('[data-act=reset]').is_visible(), f'пересчёт на слайде {slide} не пережил перезагрузку: {was}, стало {head(page, 1)}, {row(page, slide)}')
    c.close()
    c, page = begin('07:58', 3)                                                          # 10:58: занятие по расписанию, пересчитали за две минуты до конца
    page.click('[data-act=fit]')
    page.reload()
    check(row(page, 3) == '10:58' and head(page, 1).startswith('9:30–11:00') and page.locator('[data-act=reset]').is_visible(), f'пересчёт за две минуты до конца не пережил перезагрузку: {row(page, 3)}')
    c.close()
    c, page = begin('10:30', 68, True)                                                         # слайд на полминуты: срок ещё не наступил, хотя минута та же
    c.clock.run_for(13000)
    check('по плану, слайд до 13:30:30' in text(page, '.a-state') and 'по плану в 13:30' in text(page, '.s-time'), f'короткий слайд в 13:30:15: {text(page, ".a-state")}; {text(page, ".s-time")}')
    c.clock.run_for(20000)
    check(text(page, '.a-state') == 'по плану, слайд до 13:30', f'короткий слайд в 13:30:35: {text(page, ".a-state")}')
    page.keyboard.press('ArrowRight')
    check(re.fullmatch(r'по плану, слайд до 13:3[1-9]', text(page, '.a-state')), f'обычный слайд: {text(page, ".a-state")}')
    c.close()
    c, page = begin('10:20', 68, True)                                                         # 13:20, занятие 3: кончится в 14:50, раньше перерыва
    check('по плану в 13:30' in text(page, '.s-time') and '13:30–13:30' not in text(page, '.s-time'), f'короткий слайд: {text(page, ".s-time")}')
    page.click('[data-act=start]')
    check('заходит' not in text(page, '.a-told') and 'занятие 3 началось в 13:20' in pause(2), f'старт раньше расписания: {text(page, ".a-told")}; {pause(2)}')
    lead(page, 34)
    page.click('[data-act=start]')                                                       # 13:20–14:50: занятие 3 по расписанию накрыто на 1 ч 20 мин
    check('Оно заходит на 1 ч 20 мин занятия 3.' in text(page, '.a-told'), f'старт в обед: {text(page, ".a-told")}')
    c.close()


def common_phone(browser, where, name):
    """Телефон: отбор одной строкой, поле, счёт и первый результат на первом экране; самые крупные буквы не раздвигают страницу."""
    c = context(browser, 390, 844, has_touch=True)
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(where)
    page.evaluate('document.fonts.ready.then(() => 1)')
    look = """v => { const box = document.querySelector('#v-' + v), r = x => x.getBoundingClientRect(), low = r(document.querySelector('.a-nav')).top, high = r(document.querySelector('.a-top')).bottom, p = box.querySelector('.picks'), hit = box.querySelector('.x-found > *'), lead = box.querySelector('.lead'), line = parseFloat(getComputedStyle(lead).lineHeight);
        return {row: Math.round(r(p).height), rolls: p.scrollWidth > p.clientWidth, field: r(box.querySelector('input')).top >= high && r(box.querySelector('input')).bottom <= low, count: r(box.querySelector('.x-count')).bottom <= low, hit: !!hit && r(hit).top + 90 <= low, lines: Math.round(r(lead).height / line), y: scrollY}; }"""
    for v, ask in (('questions', 'подрядчик'), ('norms', '5.16.2'), ('materials', 'критерии')):
        page.locator(f'[data-view={v}]').tap()
        page.fill(f'#f-{v}', ask)
        got = page.evaluate(look, v)
        check(got['row'] < 62 and got['rolls'] and got['field'] and got['count'] and got['hit'] and got['y'] == 0 and (v != 'materials' or got['lines'] <= 2), f'телефон {name}, {v}: {got}')
        page.locator(f'#v-{v} .picks button').last.click()                               # последняя кнопка достаётся прокруткой строки
        check(page.locator(f'#v-{v} .picks button').last.get_attribute('aria-pressed') == 'true' and page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'телефон {name}, {v}: до последней кнопки отбора не добраться')
    check(not errors, f'телефон {name}: ошибки {errors[:2]}')
    c.close()
    edge = """() => { const all = [...document.querySelectorAll('.a-nav button, .a-top button')].filter(x => x.checkVisibility()), r = x => x.getBoundingClientRect(); return {seen: all.length, out: all.filter(x => r(x).left < 0 || r(x).right > innerWidth || r(x).height < 44).map(x => x.innerText + ' ' + Math.round(r(x).right))}; }"""
    high = "document.querySelector('.a-top').offsetHeight"
    for w in (320, 360, 375, 390, 412):                                                  # нижняя строка с возвратом к слайду целиком на экране, шапка не прыгает
        c = context(browser, w, 844, has_touch=True)
        page = c.new_page()
        page.goto(where)
        page.evaluate('document.fonts.ready.then(() => 1)')
        for v in ('questions', 'norms', 'materials'):
            for at in (20, 120):
                page.locator('[data-act=forget]').evaluate('b => b.click()')
                page.locator('#v-plan .row').nth(at - 1).evaluate('b => b.click()')
                page.locator('[data-act=forget]').evaluate('b => b.click()')
                page.locator(f'[data-view={v}]').tap()
                page.locator(f'#v-{v} .x-go').nth(3).evaluate('b => b.click()')
                got = page.evaluate(edge)
                check(page.locator('[data-act=forget]').is_visible() and page.locator('[data-act=return]').is_visible() and f'На слайд {at}' in page.locator('[data-act=place]').inner_text() and got['seen'] > 8 and not got['out'], f'телефон {name}, ширина {w}, {v}, слайд {at}: за краем или мелкие {got}')
        page.locator('#v-plan .row').nth(132).evaluate('b => b.click()')
        was = page.evaluate(high)
        with c.expect_page() as win:
            page.locator('[data-act=screen]').evaluate('b => b.click()')
        page.keyboard.press('ArrowLeft')
        label = lambda words: until(page, f"document.querySelector('.a-more .a-seen').textContent === '{words}'", f'телефон {name}, ширина {w}: под «Ещё» нет слова «{words}»')
        label('открыто')
        now = page.evaluate(high)
        win.value.close()
        label('закрыто')
        check(was == now == page.evaluate(high) and not page.evaluate(edge)['out'], f'телефон {name}, ширина {w}: шапка выросла: {was}, с окном {now}, без окна {page.evaluate(high)}')
        page.keyboard.press('Home')
        check(page.evaluate(high) == was, f'телефон {name}, ширина {w}: шапка на слайде 1 {page.evaluate(high)}, на слайде 133 {was}')
        c.close()
    for w in (390, 320):
        c = context(browser, w, 844)
        c.add_init_script(f"localStorage.setItem('{ALL_KEY}', JSON.stringify({{i: 0, fs: 60}}))")
        page = c.new_page()
        page.goto(where)
        page.evaluate('document.fonts.ready.then(() => 1)')
        wide = page.evaluate("""() => { const bad = [], d = document.documentElement, next = document.querySelector('[data-act=on]'); if (getComputedStyle(document.body).getPropertyValue('--fs') !== '60px') return ['размер букв не взят из памяти'];
            for (let k = 1; k <= 133; k++) { document.querySelectorAll('#v-slides details').forEach(x => { x.open = true; }); if (d.scrollWidth > d.clientWidth) bad.push(k + ': ' + d.scrollWidth); next.click(); } return bad; }""")
        check(not wide, f'{name}, ширина {w}, буквы 60 px: слайды шире экрана {wide[:5]}, всего {len(wide)}')
        for v in VIEWS[1:]:
            page.click(f'[data-view={v}]')
            over = page.evaluate("v => { document.querySelectorAll('#v-' + v + ' details').forEach(x => { x.open = true; }); return document.documentElement.scrollWidth - document.documentElement.clientWidth; }", v)
            check(over <= 0, f'{name}, ширина {w}, буквы 60 px, {v}: прокрутка вбок {over} px')
        c.close()


FREE, BUSY = 'Окно слушателей свободно, на нём слайд {}.', 'Окном слушателей управляет другая вкладка, на нём слайд {}.'


def link(browser, where, name, asked):
    """Приёмы для проверок связи двух окон. asked – куда складывать запросы страниц."""
    def pair(slide, *scripts):
        """Суфлёр и окно слушателей на слайде slide."""
        c = context(browser)
        c.on('request', lambda r: asked.append(r.url))
        for x in scripts:
            c.add_init_script(x)
        page = c.new_page()
        page.goto(where)
        check(page.locator('.a-seen').first.is_hidden(), f'{name}: окно ещё не открывали, а о нём что-то сказано')
        with c.expect_page() as win:
            page.click('[data-act=screen]')
        screen = win.value
        screen.wait_for_load_state()
        page.click('[data-view=plan]')
        page.locator('#v-plan .row').nth(slide - 1).click()
        both(page, screen, slide, 'начало')
        return c, page, screen

    def both(page, screen, k, what):
        for p, who in ((page, 'суфлёр'), (screen, 'окно слушателей')):
            until(p, f'{SHOWN} === {k}', f'связь окон {name}, {what}: {who} не на слайде {k}')

    def seen(page, words, what):
        until(page, f"document.querySelector('.a-tools .a-seen').textContent === {json.dumps(words)}", f'связь окон {name}, {what}: в шапке «{page.locator(".a-tools .a-seen").text_content()}», а нужно «{words}»')
    strip = lambda page: page.locator('.a-other span').text_content() if page.locator('.a-other').is_visible() else ''

    def told_other(page, words, what):
        until(page, f"document.querySelector('.a-other').checkVisibility() && document.querySelector('.a-other span').textContent === {json.dumps(words)}", f'связь окон {name}, {what}: о чужом окне сказано «{strip(page)}», а нужно «{words}»')

    def beside(c, slide):
        """Ещё одна вкладка суфлёра, открытая давно и на своём слайде."""
        page = c.new_page()
        page.goto(where)
        page.wait_for_timeout(1700)
        page.click('[data-view=plan]')
        page.locator('#v-plan .row').nth(slide - 1).click()
        return page
    log = "() => { window.jumps = []; new MutationObserver(() => jumps.push([...document.querySelectorAll('.slide')].findIndex(s => s.classList.contains('on')) + 1)).observe(document.querySelector('.mat'), {subtree: true, attributeFilter: ['class']}); }"
    return pair, both, seen, strip, told_other, beside, log


def common_link(browser, where, name):
    """Связь двух окон общего суфлёра: перезагрузки, закрытая и испорченная память, суфлёр, открытый заново."""
    asked = []
    pair, both, seen, strip, told_other, beside, log = link(browser, where, name, asked)
    lost = lambda screen: screen.locator('.lost').is_visible()

    c, page, screen = pair(100)
    told = page.locator('.a-told')
    seen(page, 'видят слайд 100', 'начало')
    page.keyboard.press('ArrowRight')
    seen(page, 'видят слайд 101', 'листание')
    page.keyboard.press('ArrowLeft')
    page.click('[data-act=screen]')                                                      # окно уже есть: второе не открывается, подсказка про F стоит
    check(len(c.pages) == 2 and 'нажмите в нём F: слайд займёт весь экран' in told.inner_text(), f'связь окон {name}: страниц {len(c.pages)}, сообщение «{told.inner_text()}»')
    screen.keyboard.press('ArrowRight')
    both(page, screen, 101, 'листание из окна слушателей')
    check(told.is_hidden(), f'связь окон {name}: сообщение осталось после листания из окна слушателей')
    page.keyboard.press('ArrowLeft')
    both(page, screen, 100, 'назад')

    # щелчок, которым в окно только перешли, слайд не листает, следующий – листает
    enter = "() => { const send = (t, x) => x.dispatchEvent(new PointerEvent(t, {bubbles: true})); dispatchEvent(new Event('focus')); send('pointerdown', document.body); send('click', document.body); }"
    screen.evaluate(enter)
    page.wait_for_timeout(250)
    check(page.evaluate(SHOWN) == 100, f'связь окон {name}: первый щелчок в окне перелистнул слайд')
    screen.wait_for_timeout(300)
    screen.mouse.click(400, 300)
    both(page, screen, 101, 'второй щелчок')
    page.keyboard.press('ArrowLeft')
    both(page, screen, 100, 'назад')

    # окно слушателей перезагрузили, а ответ суфлёра задержался
    steps = screen.evaluate('history.length')
    check(screen.url.endswith('#show-100'), f'связь окон {name}: в адресе окна {screen.url[-12:]}')
    check(steps <= 2, f'связь окон {name}: листание добавляет записи в историю окна, их {steps}')
    page.evaluate('window.held = []')                                                    # просьбы окна до суфлёра не доходят, сам он пока молчит: ответа нет
    screen.add_init_script("window.held = []")
    screen.reload()
    check(screen.evaluate(SHOWN) == 100, f'связь окон {name}: после перезагрузки окно слушателей показало слайд {screen.evaluate(SHOWN)}, а было 100')
    release(page, screen)
    both(page, screen, 100, 'окно слушателей перезагружено')
    page.keyboard.press('ArrowRight')
    both(page, screen, 101, 'листание после перезагрузки окна')
    page.keyboard.press('ArrowLeft')
    seen(page, 'видят слайд 100', 'после перезагрузки окна')

    # окно молчит, потом отвечает, потом закрыто
    hold(page)
    seen(page, 'окно не отвечает', 'молчание')
    check(page.locator('.a-tools .a-seen').evaluate("x => x.classList.contains('bad')"), f'связь окон {name}: молчание окна не выделено')
    release(page)
    seen(page, 'видят слайд 100', 'окно снова отвечает')
    screen.close()
    seen(page, 'окно закрыто', 'закрытие')
    with c.expect_page() as win:
        page.click('[data-act=screen]')
    both(page, win.value, 100, 'окно открыто снова')
    seen(page, 'видят слайд 100', 'окно открыто снова')
    c.close()

    # суфлёр закрыли и открыли заново: прежнее окно подключается само
    c, page, screen = pair(7)
    page.close()
    screen.wait_for_timeout(600)
    screen.keyboard.press('ArrowRight')
    check(screen.evaluate(SHOWN) == 7 and not lost(screen), f'связь окон {name}: без суфлёра окно ушло со своего слайда или поспешило с надписью')
    screen.wait_for_timeout(2500)
    until(screen, "document.querySelector('.lost').checkVisibility()", f'связь окон {name}: надписи о потере связи нет')
    check('Связь с суфлёром потеряна' in screen.locator('.lost').inner_text() and screen.evaluate(SHOWN) == 7, f'связь окон {name}: {screen.locator(".lost").inner_text()}')
    page = c.new_page()
    page.goto(where)
    both(page, screen, 7, 'суфлёр открыт заново')
    until(screen, "!document.querySelector('.lost').checkVisibility()", f'связь окон {name}: связь есть, а надпись осталась')
    page.keyboard.press('ArrowRight')
    both(page, screen, 8, 'листает суфлёр, открытый заново')
    screen.keyboard.press('ArrowRight')
    both(page, screen, 9, 'листает окно, которое подключилось заново')
    seen(page, 'видят слайд 9', 'суфлёр открыт заново')
    page.reload()
    page.keyboard.press('ArrowRight')
    both(page, screen, 10, 'и после перезагрузки')
    seen(page, 'видят слайд 10', 'и после перезагрузки')
    page.click('[data-act=screen]')
    check(len(c.pages) == 2 and 'уже открыто и показывает слайд 10' in page.locator('.a-told').inner_text(), f'связь окон {name}: вместо подсказки открылось второе окно, страниц {len(c.pages)}')
    with c.expect_page() as win:
        page.click('[data-act=screen]')
    both(page, win.value, 10, 'второе окно по просьбе')
    page.keyboard.press('ArrowRight')
    both(page, win.value, 11, 'второе окно листается')
    both(page, screen, 11, 'и первое тоже')
    win.value.close()
    screen.close()
    seen(page, 'окно закрыто', 'окно, подключённое заново, закрыто')
    c.close()

    # два суфлёра сразу: окно слушает своего
    c, page, screen = pair(5)
    second = c.new_page()
    second.goto(where)
    second.wait_for_timeout(1200)
    second.keyboard.press('End')
    second.wait_for_timeout(700)
    check(screen.evaluate(SHOWN) == 5 and page.evaluate(SHOWN) == 5 and second.locator('.a-tools .a-seen').is_hidden(), f'связь окон {name}: окно ушло к чужому суфлёру, слайд {screen.evaluate(SHOWN)}')
    told_other(second, BUSY.format(5), 'два суфлёра')
    check(strip(page) == '', f'связь окон {name}: хозяину окна сказано «{strip(page)}»')
    second.click('[data-act=screen]')
    check(len(c.pages) == 3 and 'нажмите «Забрать окно»' in second.locator('.a-told').inner_text(), f'связь окон {name}: второе окно открылось без вопроса, страниц {len(c.pages)}')
    with c.expect_page() as win:
        second.click('[data-act=screen]')
    both(second, win.value, 133, 'своё окно второй вкладки')
    both(page, screen, 5, 'а первое на месте')
    c.close()

    # причина: по решению подключение не меняет слайд в зале – раньше окно само уходило к одному из оставшихся суфлёров; теперь стоит на месте, пока его не заберут кнопкой
    c, page, screen = pair(50)
    others = [beside(c, at) for at in (20, 50)]                                          # вторая вкладка случайно стоит на том же слайде: и она без спроса окно не берёт
    others[1].wait_for_timeout(5200)
    screen.evaluate(log)
    page.close()
    for other in others:
        told_other(other, FREE.format(50), 'хозяина закрыли')
    screen.wait_for_timeout(4200)                                                        # дольше, чем окно ждёт прежнего хозяина
    others[1].keyboard.press('ArrowRight')
    others[1].wait_for_timeout(700)
    check(screen.evaluate('jumps') == [] and lost(screen), f'связь окон {name}: хозяина закрыли, и окно ушло на {screen.evaluate("jumps")[:6]}')
    others[0].click('[data-act=take]')
    both(others[0], screen, 50, 'окно забрали кнопкой')
    seen(others[0], 'видят слайд 50', 'окно забрали кнопкой')
    told_other(others[1], BUSY.format(50), 'окно забрал другой')
    check(screen.evaluate('jumps') == [] and strip(others[0]) == '' and 'не сменился: 50' in others[0].locator('.a-told').inner_text() and others[0].locator('[data-act=place]').inner_text() == '‹ Вернуться на слайд 20' and others[0].evaluate('document.activeElement.className') == 's-head',
          f'связь окон {name}: забрали окно – слайд в зале прыгал на {screen.evaluate("jumps")}, сказано «{others[0].locator(".a-told").inner_text()}»')
    screen.keyboard.press('ArrowRight')
    both(others[0], screen, 51, 'листает окно, которое забрали')
    screen.reload()                                                                      # окно помнит нового хозяина
    both(others[0], screen, 51, 'окно, которое забрали, перезагружено')
    others[1].keyboard.press('ArrowRight')
    others[0].keyboard.press('ArrowRight')
    both(others[0], screen, 52, 'листает новый хозяин')
    c.close()

    # окно забрали у живого хозяина: он это видит, листает без зала и может вернуть окно; зал всё время на своём слайде
    c, page, screen = pair(50)
    other = beside(c, 5)
    screen.evaluate(log)
    other.click('[data-act=take]')
    both(other, screen, 50, 'окно забрали у живого суфлёра')
    told_other(page, BUSY.format(50), 'окно забрали у живого суфлёра')
    check(page.locator('.a-tools .a-seen').is_hidden(), f'связь окон {name}: окно забрали, а прежний хозяин считает его своим')
    page.keyboard.press('ArrowRight')
    page.wait_for_timeout(700)
    check(screen.evaluate('jumps') == [] and page.evaluate(SHOWN) == 51, f'связь окон {name}: прежний хозяин листает чужое окно: {screen.evaluate("jumps")}')
    page.click('[data-act=take]')
    both(page, screen, 50, 'окно вернули')
    page.keyboard.press('ArrowRight')
    both(page, screen, 51, 'окно вернули, вперёд')
    told_other(other, BUSY.format(51), 'окно вернули')
    page.click('[data-act=screen]')
    check(len(c.pages) == 3 and 'нажмите в нём F' in page.locator('.a-told').inner_text(), f'связь окон {name}: вернул своё окно, а кнопка открыла ещё одно, страниц {len(c.pages)}')
    other.click('[data-act=take]')
    both(other, screen, 51, 'окно забрали ещё раз')
    screen.reload()                                                                      # открыл окно прежний хозяин, а ведёт новый
    both(other, screen, 51, 'окно перезагружено у нового хозяина')
    page.keyboard.press('Home')
    other.keyboard.press('ArrowRight')
    both(other, screen, 52, 'окно перезагружено у нового хозяина, вперёд')
    c.close()

    # суфлёр, открытый заново, перезагружен рядом с другой вкладкой: окно возвращается к нему, зал не прыгает, а место и ход занятия у каждой вкладки свои
    c, page, screen = pair(50)
    page.close()
    screen.wait_for_timeout(3200)
    page = c.new_page()
    page.goto(where)
    seen(page, 'видят слайд 50', 'открыт заново')
    other = beside(c, 5)
    page.keyboard.press('ArrowRight')
    both(page, screen, 51, 'открыт заново, вперёд')
    page.click('[data-act=start]')
    other.keyboard.press('ArrowRight')
    screen.evaluate(log)
    page.reload()
    seen(page, 'видят слайд 51', 'перезагружен рядом с другой вкладкой')
    check(page.locator('[data-act=reset]').is_visible(), f'связь окон {name}: соседняя вкладка стёрла ход занятия')
    other.wait_for_timeout(4200)
    check(screen.evaluate('jumps') == [] and page.evaluate(SHOWN) == 51 and other.evaluate(SHOWN) == 6, f'связь окон {name}: перезагрузка рядом с другой вкладкой, зал прыгал на {screen.evaluate("jumps")}, суфлёры на {page.evaluate(SHOWN)} и {other.evaluate(SHOWN)}')
    page.keyboard.press('ArrowRight')
    both(page, screen, 52, 'перезагружен рядом с другой вкладкой, вперёд')
    # вкладку скопировали вместе с её памятью: окно остаётся у первой
    copy = c.new_page()
    copy.add_init_script(f"if (!sessionStorage.length) Object.entries({json.dumps(page.evaluate('({...sessionStorage})'))}).forEach(([k, v]) => sessionStorage.setItem(k, v))")
    copy.goto(where)
    told_other(copy, BUSY.format(52), 'копия вкладки')
    copy.keyboard.press('ArrowRight')
    copy.wait_for_timeout(700)
    both(page, screen, 52, 'копия вкладки листает только себя')
    page.keyboard.press('ArrowLeft')
    both(page, screen, 51, 'рядом с копией вкладки')
    c.close()

    # суфлёр открыли заново со своим местом в памяти вкладки, и оно другое: окно не берёт, но говорит о нём; потом
    # причина: раньше своим считалось и место из общей памяти; теперь оно только подсказка, это проверяет common_late. Дальше то же место – и окно ждёт прежнего хозяина, прежде чем уйти к новому
    c, page, screen = pair(50)
    page.close()
    screen.evaluate(log)
    page = c.new_page()
    page.add_init_script(f"if (!sessionStorage.length) sessionStorage.setItem('{ALL_KEY}', JSON.stringify({{i: 4}}))")
    page.goto(where)
    told_other(page, FREE.format(50), 'открыт заново на другом слайде')
    page.wait_for_timeout(700)
    check(page.evaluate(SHOWN) == 5 and screen.evaluate('jumps') == [], f'связь окон {name}: открыт заново на слайде {page.evaluate(SHOWN)}, а зал прыгал на {screen.evaluate("jumps")}')
    page.click('[data-act=take]')
    both(page, screen, 50, 'открыт заново на другом слайде, окно забрали')
    other = c.new_page()
    other.goto(where)
    told_other(other, BUSY.format(50), 'рядом на том же слайде')
    page.close()
    other.wait_for_timeout(1200)
    check(other.locator('.a-tools .a-seen').is_hidden() and strip(other) != FREE.format(50), f'связь окон {name}: окно не стало ждать прежнего хозяина: {strip(other)}')
    c.close()

    # просьбы и слова чужого суфлёра через общий канал окно не слушает
    c, page, screen = pair(50)
    screen.evaluate(log)
    page.evaluate("""() => { const c = new BroadcastChannel('kapo-all'), say = {kind: 'kapo-all', from: 'talk', host: 'чужой'}; let id = '';
        c.onmessage = e => { if (e.data.notice && !id) { id = e.data.id; for (const x of [{to: 7}, {take: 'free'}, {bye: true}, {take: 'any', host: 5}]) c.postMessage({...say, id, ...x}); } }; c.postMessage({...say, hello: true}); }""")
    page.wait_for_timeout(700)
    check(screen.evaluate('jumps') == [], f'связь окон {name}: окно послушалось чужого суфлёра: {screen.evaluate("jumps")}')
    page.keyboard.press('ArrowRight')
    both(page, screen, 51, 'после чужих сообщений')
    c.close()

    # память не помогла: место подсказывает окно слушателей, и само оно никуда не прыгает
    for what, script, spoil in (('память закрыта', NO_STORAGE, ''), ('память испорчена', '', f"[localStorage, sessionStorage].forEach(x => x.setItem('{ALL_KEY}', '{{'))"), ('память пуста', '', f"[localStorage, sessionStorage].forEach(x => x.removeItem('{ALL_KEY}'))"), ('номер слайда негодный', '', f"[localStorage, sessionStorage].forEach(x => x.setItem('{ALL_KEY}', '{{\"i\":999}}'))")):
        c, page, screen = pair(100, *([script] if script else []))
        screen.evaluate(log)
        if spoil:
            page.evaluate(spoil)
        page.reload()
        both(page, screen, 100, what)
        page.keyboard.press('ArrowRight')
        both(page, screen, 101, f'{what}, вперёд')
        check([x for x in screen.evaluate('jumps') if x not in (100, 101)] == [], f'связь окон {name}, {what}: окно слушателей прыгало на {screen.evaluate("jumps")}')
        c.close()
    c, page, screen = pair(50)                                                           # запись перестала проходить: старый номер в памяти хуже пустой
    page.evaluate("() => { Storage.prototype.setItem = () => { throw new Error('нет места'); }; }")
    page.click('[data-view=plan]')
    page.locator('#v-plan .row').nth(119).click()
    both(page, screen, 120, 'запись в память не проходит')                               # причина: перезагрузка сразу после щелчка обгоняла сообщение окну, и проверка через раз падала и на прежнем сценарии
    page.reload()
    both(page, screen, 120, 'запись в память не проходила')
    c.close()
    c, page, screen = pair(100, NO_STORAGE)                                              # успели нажать «Вперёд», пока окно не отозвалось
    page.add_init_script('window.held = []')
    page.reload()
    page.wait_for_timeout(300)
    check(page.evaluate(SHOWN) == 1 and page.evaluate(WAYS) == [True, True], f'связь окон {name}: ответ окна не задержан, суфлёр на слайде {page.evaluate(SHOWN)}, задержано {page.evaluate(WAYS)}')
    page.keyboard.press('ArrowRight')
    release(page)
    both(page, screen, 101, 'нажали раньше, чем отозвалось окно')
    c.close()
    c = context(browser)                                                                 # первый запуск: сразу листают и открывают окно
    page = c.new_page()
    page.goto(where)
    for _ in range(5):
        page.keyboard.press('ArrowRight')
    with c.expect_page() as win:
        page.click('[data-act=screen]')
    win.value.wait_for_timeout(700)
    both(page, win.value, 6, 'первый запуск, окно открыли сразу')
    c.close()
    c = context(browser)                                                                 # окна нет: через полторы секунды суфлёр ведёт сам
    page = c.new_page()
    page.goto(where)
    page.wait_for_timeout(1700)
    check(page.evaluate(f"JSON.parse(localStorage.getItem('{ALL_KEY}')).i") == 0, f'связь окон {name}: без окна слушателей место не запоминается')
    c.close()

    # годная память главнее окна; общего канала в браузере нет – прямая связь работает
    c, page, screen = pair(30, 'delete window.BroadcastChannel')
    page.evaluate(f"[localStorage, sessionStorage].forEach(x => x.setItem('{ALL_KEY}', JSON.stringify({{i: 59}})))")
    page.reload()
    both(page, screen, 60, 'годная память главная, общего канала нет')
    page.reload()
    page.keyboard.press('ArrowRight')
    both(page, screen, 61, 'листание без общего канала')
    page.close()
    screen.wait_for_timeout(3600)
    until(screen, "document.querySelector('.lost').checkVisibility()", f'связь окон {name}: без общего канала окно не сказало о потере связи')
    check(screen.evaluate(SHOWN) == 61, f'связь окон {name}: без суфлёра окно ушло на слайд {screen.evaluate(SHOWN)}')
    c.close()
    return foreign(asked)


def common_late(browser, where, name):
    """Память вкладки или окна пропала, а рядом другая вкладка или ответ задержался: зал остаётся на своём слайде у своего ведущего."""
    asked = []
    pair, both, seen, strip, told_other, beside, log = link(browser, where, name, asked)
    HOST = ALL_KEY + '-host'
    note = "addEventListener('DOMContentLoaded', () => { window.jumps = [...document.querySelectorAll('.slide')].flatMap((s, k) => s.classList.contains('on') ? [k + 1] : []); (" + log.replace('window.jumps = []; ', '') + ")(); })"
    jumps = lambda screen, *right: [x for x in screen.evaluate('jumps') if x not in right]
    held = lambda page: page.evaluate(WAYS)

    # своя запись пропала, а в общей памяти место соседней вкладки: оно только подсказка
    for what, spoil in (('запись испорчена', f"sessionStorage.setItem('{ALL_KEY}', '{{')"), ('записи нет', f"sessionStorage.removeItem('{ALL_KEY}')"), ('память вкладки пуста', 'sessionStorage.clear()')):
        c, page, screen = pair(100)
        other = beside(c, 6)
        screen.evaluate(log)
        page.evaluate(spoil)
        page.reload()
        both(page, screen, 100, f'рядом другая вкладка, {what}')
        check(jumps(screen) == [] and other.evaluate(SHOWN) == 6, f'связь окон {name}, рядом другая вкладка, {what}: зал прыгал на {jumps(screen)}, соседняя вкладка на слайде {other.evaluate(SHOWN)}')
        page.keyboard.press('ArrowRight')
        both(page, screen, 101, f'рядом другая вкладка, {what}, вперёд')
        c.close()

    # ответ окна задержался: hint – есть ли подсказка в общей памяти, first – слайд, который суфлёр показывает у себя, пока ждёт
    for hint, first in ((False, 1), (True, 6)):
        for wait, press in ((300, None), (300, 'сразу'), (2300, None), (2300, 'сразу'), (2300, 'потом'), (5600, None)):
            what = f'ответ задержан на {wait} мс, подсказка {"есть" if hint else "нет"}, вперёд {press or "не нажимали"}'
            c, page, screen = pair(100, *([] if hint else [NO_STORAGE]))
            if hint:
                beside(c, 6)
                page.evaluate(f"sessionStorage.removeItem('{ALL_KEY}')")
            screen.evaluate(log)
            page.add_init_script('window.held = []')
            page.reload()
            if press == 'сразу':
                page.keyboard.press('ArrowRight')
            page.wait_for_timeout(wait)
            check(page.evaluate(SHOWN) == first + (press == 'сразу') and held(page) == [True, True], f'связь окон {name}, {what}: до ответа суфлёр на слайде {page.evaluate(SHOWN)}, задержано {held(page)}')
            if press == 'потом':
                page.keyboard.press('ArrowRight')
            check(jumps(screen) == [], f'связь окон {name}, {what}: место не подтверждено, а зал уже ушёл на {jumps(screen)}')
            release(page)
            want = first + 1 if press == 'потом' else 101 if press else 100                # пока ждали – шаг от слайда в зале; после ожидания листание – уже выбор места
            both(page, screen, want, what)
            page.wait_for_timeout(700)
            check(jumps(screen, want) == [] and page.evaluate(SHOWN) == want, f'связь окон {name}, {what}: зал прыгал на {jumps(screen, want)}')
            c.close()

    # перезагрузили дважды, а окно всё молчит: слайд из подсказки своим от этого не становится
    c, page, screen = pair(100)
    beside(c, 6)
    screen.evaluate(log)
    page.evaluate(f"sessionStorage.removeItem('{ALL_KEY}')")
    page.add_init_script('window.held = []')
    for _ in range(2):
        page.reload()
        page.wait_for_timeout(1700)
        check(page.evaluate(SHOWN) == 6, f'связь окон {name}, перезагружен дважды: до ответа суфлёр на слайде {page.evaluate(SHOWN)}')
    release(page)
    both(page, screen, 100, 'перезагружен дважды без своей записи')
    check(jumps(screen) == [], f'связь окон {name}, перезагружен дважды без своей записи: зал прыгал на {jumps(screen)}')
    c.close()

    # задерживается один из двух способов связи: достаточно второго
    for way, test, want in (('прямой', 'e.target === window', [True, False]), ('общий канал', 'e.target !== window', [False, True])):
        c, page, screen = pair(100, NO_STORAGE)
        screen.evaluate(log)
        page.add_init_script(ONLY.replace('TEST', test))
        page.reload()
        both(page, screen, 100, f'задержан только {way}')
        page.wait_for_timeout(1700)
        check(held(page) == want, f'связь окон {name}, задержан только {way}: на деле задержано {held(page)}')
        release(page)
        page.wait_for_timeout(700)
        check(jumps(screen) == [] and page.evaluate(SHOWN) == 100, f'связь окон {name}, задержан только {way}: зал прыгал на {jumps(screen)}, суфлёр на {page.evaluate(SHOWN)}')
        c.close()

    # от закрытой вкладки осталось свободное окно, и оно отзывается раньше своего: слайд своим делает только своё окно
    c, page, screen = pair(100, NO_STORAGE)
    other = beside(c, 6)
    other.click('[data-act=screen]')
    with c.expect_page() as win:
        other.click('[data-act=screen]')
    both(other, win.value, 6, 'свободное окно рядом')
    other.close()
    screen.evaluate(log)
    page.add_init_script(ONLY.replace('TEST', 'e.target === window'))
    page.reload()
    until(page, f'{SHOWN} === 6', f'связь окон {name}, свободное окно рядом: подсказки от него нет, суфлёр на слайде {page.evaluate(SHOWN)}')
    check(strip(page) == '', f'связь окон {name}, свободное окно рядом: своё окно ещё не отозвалось, а суфлёр говорит «{strip(page)}»')
    release(page)
    both(page, screen, 100, 'свободное окно рядом, своё отозвалось позже')
    page.wait_for_timeout(2600)
    check(jumps(screen) == [] and win.value.evaluate(SHOWN) == 6, f'связь окон {name}, свободное окно рядом: зал прыгал на {jumps(screen)}, свободное окно на слайде {win.value.evaluate(SHOWN)}')
    page.keyboard.press('ArrowRight')
    both(page, screen, 101, 'свободное окно рядом, вперёд')
    check(win.value.evaluate(SHOWN) == 6, f'связь окон {name}, свободное окно рядом, вперёд: свободное окно ушло на слайд {win.value.evaluate(SHOWN)}')
    c.close()

    # подсказка стоит у края: лишние нажатия на ней не видны, но от слайда в зале отсчитываются все
    for edge, hall, key, want in ((133, 100, 'ArrowRight', 102), (1, 100, 'ArrowLeft', 98)):
        c, page, screen = pair(hall)
        beside(c, edge)
        page.evaluate(f"sessionStorage.removeItem('{ALL_KEY}')")
        page.add_init_script('window.held = []')
        page.reload()
        page.keyboard.press(key)
        page.keyboard.press(key)
        check(page.evaluate(SHOWN) == edge, f'связь окон {name}, подсказка на краю {edge}: до ответа суфлёр на слайде {page.evaluate(SHOWN)}')
        release(page)
        both(page, screen, want, f'подсказка на краю {edge}, два нажатия')
        c.close()

    # место подтверждает не только листание
    for what, act in (('«Начинаем сейчас»', lambda p: p.click('[data-act=start]')), ('выбор в плане', lambda p: (p.click('[data-view=plan]'), p.locator('#v-plan .row').nth(5).click())), ('End', lambda p: p.keyboard.press('End'))):
        c, page, screen = pair(100)
        beside(c, 6)
        page.evaluate(f"sessionStorage.removeItem('{ALL_KEY}')")
        page.add_init_script('window.held = []')
        page.reload()
        page.wait_for_timeout(1700)
        act(page)
        release(page)
        both(page, screen, 133 if what == 'End' else 6, f'место подтвердили: {what}')
        c.close()

    # окна нет: вкладка, где ещё ничего не нажали, после перезагрузки стоит на своём слайде, а не на слайде соседней
    c = context(browser)
    page = c.new_page()
    page.goto(where)
    page.wait_for_timeout(1700)
    beside(c, 30)
    page.reload()
    check(page.evaluate(SHOWN) == 1, f'связь окон {name}: после перезагрузки вкладка перешла на слайд соседней, {page.evaluate(SHOWN)}')
    c.close()

    # суфлёр открыли заново, а в общей памяти чужое место: верен слайд в зале, окно подключается само
    c, page, screen = pair(50)
    page.evaluate(f"localStorage.setItem('{ALL_KEY}', JSON.stringify({{i: 4}}))")
    page.close()
    screen.evaluate(log)
    page = c.new_page()
    page.goto(where)
    both(page, screen, 50, 'открыт заново, в общей памяти чужое место')
    seen(page, 'видят слайд 50', 'открыт заново, в общей памяти чужое место')
    check(jumps(screen) == [], f'связь окон {name}: открыт заново, в общей памяти чужое место, зал прыгал на {jumps(screen)}')
    c.close()

    # окно забрала другая вкладка, потом его перезагрузили, а записи о ведущем нет: отвечает тот, кто ведёт, а не тот, кто открыл
    for what, script, spoil in (('записи нет', '', f"sessionStorage.removeItem('{HOST}')"), ('запись испорчена', '', f"sessionStorage.setItem('{HOST}', '{{')"), ('в записи пустой номер', '', f"sessionStorage.setItem('{HOST}', JSON.stringify({{owner: '', direct: true}}))"), ('память закрыта', NO_STORAGE, '')):
        for wait in (0, 2000):
            at = f'окно перезагружено, {what}, ответ через {wait} мс'
            c, page, screen = pair(100, *([script] if script else []))
            other = beside(c, 5)
            other.click('[data-act=take]')
            both(other, screen, 100, at + ', забрали')
            other.keyboard.press('ArrowRight')
            both(other, screen, 101, at + ', забрали, вперёд')
            if spoil:
                screen.evaluate(spoil)
            screen.add_init_script(note + ('; window.held = []' if wait else ''))
            screen.reload()
            screen.wait_for_timeout(wait)
            if wait:
                check(screen.evaluate(SHOWN) == 101 and held(screen)[1], f'связь окон {name}, {at}: до ответа в зале слайд {screen.evaluate(SHOWN)}, задержано {held(screen)}')
                release(screen)
            other.wait_for_timeout(4300)                                                 # дольше, чем окно ждёт ответа
            both(other, screen, 101, at)
            check(jumps(screen, 101) == [] and page.evaluate(SHOWN) == 100, f'связь окон {name}, {at}: зал прыгал на {jumps(screen, 101)}, прежний ведущий на {page.evaluate(SHOWN)}')
            told_other(page, BUSY.format(101), at)
            seen(other, 'видят слайд 101', at)
            other.keyboard.press('ArrowRight')
            both(other, screen, 102, at + ', вперёд')
            screen.keyboard.press('ArrowRight')
            both(other, screen, 103, at + ', листает окно')
            c.close()

    # два окна у двух ведущих: на вопрос отвечает тот, чьё это окно
    c, page, screen = pair(100, NO_STORAGE)
    other = beside(c, 5)
    other.click('[data-act=take]')
    both(other, screen, 100, 'два окна')
    other.keyboard.press('ArrowRight')
    page.click('[data-act=screen]')
    with c.expect_page() as win:
        page.click('[data-act=screen]')
    both(page, win.value, 100, 'два окна, второе')
    for _ in range(2):
        screen.reload()
        win.value.reload()
        page.wait_for_timeout(1500)
        both(other, screen, 101, 'два окна перезагружены, первое')
        both(page, win.value, 100, 'два окна перезагружены, второе')
    hold(page)                                                                           # хозяин второго окна медлит, а чужой ведущий на его вопрос не отвечает
    win.value.reload()
    page.wait_for_timeout(1500)
    check(win.value.evaluate(SHOWN) == 100, f'связь окон {name}: второе окно взял чужой ведущий, в нём слайд {win.value.evaluate(SHOWN)}')
    release(page)
    page.keyboard.press('ArrowLeft')
    both(page, win.value, 99, 'хозяин второго окна отозвался')
    both(other, screen, 101, 'первое окно на месте')
    c.close()

    # ведёт тот, кто открыл: отвечает сразу, и окно по-прежнему его
    c, page, screen = pair(100, NO_STORAGE)
    screen.reload()
    seen(page, 'видят слайд 100', 'память закрыта, окно перезагружено')
    page.keyboard.press('ArrowRight')
    both(page, screen, 101, 'память закрыта, окно перезагружено, вперёд')
    page.click('[data-act=screen]')
    check(len(c.pages) == 2 and 'нажмите в нём F' in page.locator('.a-told').inner_text(), f'связь окон {name}: после перезагрузки окна кнопка открыла ещё одно, страниц {len(c.pages)}: {page.locator(".a-told").inner_text()}')
    c.close()

    c, page, screen = pair(100)                                                          # связь с открывшим остаётся прямой, как до перезагрузки
    screen.evaluate(f"sessionStorage.removeItem('{HOST}')")
    screen.reload()
    until(screen, f"JSON.parse(sessionStorage.getItem('{HOST}'))?.direct === true", f'связь окон {name}: после перезагрузки окно говорит с открывшим не прямо')
    c.close()

    # ведущий медлит с ответом: пока окно спрашивает, вкладка, которую только что открыли, его не берёт
    c, page, screen = pair(100, NO_STORAGE)
    hold(page)
    screen.reload()
    near = c.new_page()
    near.goto(where)
    near.wait_for_timeout(1200)
    check(near.evaluate(SHOWN) == 100 and near.locator('.a-tools .a-seen').is_hidden() and strip(near) == '', f'связь окон {name}: окно ещё спрашивает, а новая вкладка его взяла или назвала свободным: слайд {near.evaluate(SHOWN)}, «{near.locator(".a-tools .a-seen").text_content()}», «{strip(near)}»')
    release(page)
    page.keyboard.press('ArrowRight')
    both(page, screen, 101, 'ведущий ответил с опозданием')
    told_other(near, BUSY.format(101), 'ведущий ответил с опозданием')
    c.close()

    # никто не отозвался: окно сначала ждёт на своём слайде, потом его ведёт открывший
    c, page, screen = pair(100, NO_STORAGE)
    other = beside(c, 5)
    other.click('[data-act=take]')
    both(other, screen, 100, 'ведущий пропал')
    other.keyboard.press('ArrowRight')
    both(other, screen, 101, 'ведущий пропал, вперёд')
    other.close()
    screen.reload()
    screen.wait_for_timeout(1500)
    check(screen.evaluate(SHOWN) == 101 and not screen.locator('.lost').is_visible(), f'связь окон {name}: окно не дождалось ответа, слайд {screen.evaluate(SHOWN)}')
    screen.wait_for_timeout(2500)
    both(page, screen, 100, 'ведущий пропал, ведёт открывший')
    page.keyboard.press('ArrowLeft')
    both(page, screen, 99, 'ведущий пропал, ведёт открывший, назад')
    c.close()

    # место возврата переживает перезагрузку и при открытом окне, и после «Забрать окно»
    c, page, screen = pair(20)
    page.click('[data-view=norms]')
    page.fill('#f-norms', '5.17.2')
    page.locator('#v-norms .x-found .x-go').first.click()
    far = page.evaluate(SHOWN)
    page.reload()
    both(page, screen, far, 'перезагрузка после «К слайду»')
    back = lambda p: p.locator('[data-act=place]').inner_text() if p.locator('.a-place').is_visible() else ''
    check(far != 20 and back(page) == '‹ Вернуться на слайд 20', f'связь окон {name}, перезагрузка после «К слайду»: кнопка возврата «{back(page)}»')
    other = beside(c, 5)
    other.click('[data-act=take]')
    both(other, screen, far, 'забрали окно')
    other.reload()
    both(other, screen, far, 'забрали окно и перезагрузили суфлёр')
    check(back(other) == '‹ Вернуться на слайд 5', f'связь окон {name}, забрали окно и перезагрузили суфлёр: кнопка возврата «{back(other)}»')
    other.click('[data-act=place]')
    both(other, screen, 5, 'вернулись на место')
    c.close()
    return foreign(asked)


def common_own(browser, where, name):
    """Пометки занятия КАПО: что можно пропустить, чего нет в коротком варианте, что открыть и раздать, что показать на схеме. Сверяется с исходниками."""
    src = ROOT / '_src'
    day = json.loads((src / 'day.json').read_text(encoding='utf-8'))['lessons']
    slides = [(n, i, s) for n in range(1, 5) for i, s in enumerate(json.loads((src / f'lessons/lesson-{n}.json').read_text(encoding='utf-8'))['slides'], 1)]
    norms = [[(y['lesson'], y['slide']) for y in x['slides']] for x in json.loads((src / 'norms.json').read_text(encoding='utf-8'))]
    plain = lambda x: x.replace('\u00a0', ' ')
    c = context(browser)
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(where + '?now=08:00')
    rows = [plain(x) for x in page.locator('#v-plan .row span').evaluate_all("a => a.map(x => [...x.querySelectorAll('i')].map(y => y.textContent).join('|'))")]
    take = 0
    for k, (n, i, s) in enumerate(slides):
        late, short = i in day[str(n)]['late']['slides'], i in day[str(n)]['short']['slides']
        want = [x for x in (late and 'можно пропустить, если отстаёте', not short and 'нет в варианте на 45 минут') if x]
        got = [plain(x) for x in page.locator('.s-marks:visible span').all_text_contents()]
        check(got == want and rows[k] == '|'.join(x.replace(', если отстаёте', '') for x in want), f'{name}, занятие {n}, слайд {i}: пометки {got}, в плане «{rows[k]}», а нужны {want}')
        near, need = page.locator('.s-norms .x-norm').count() if page.locator('.s-norms').is_visible() else 0, sum((n, s['id']) in x for x in norms)
        check(near == need, f'{name}, занятие {n}, слайд {i}: выписок под слайдом {near}, а к нему отнесены {need}')
        file = next((f for f in day[str(n)]['files'] if f['slide'] == s['id']), None)
        box = plain(page.locator('.s-take').inner_text()) if page.locator('.s-take').is_visible() else ''
        words = ([f"Практика/{file['folder']}", *file['names'], file['sheet']] if file else []) + ([f'Тетрадь, занятие {n}: «{s["title"].split(",")[0].split(".")[0]}.'] if s['kind'] == 'task' else [])
        check(bool(box) == bool(words) and all(w in box for w in words), f'{name}, занятие {n}, слайд {i}: что открыть и раздать – «{box[:90]}», а нужны {words}')
        take += bool(box)
        if s['kind'] == 'scheme' and s.get('notes'):
            cue = flat_text(page.locator('.s-say .x-cue', has_text='На схеме показать').last.inner_text())
            check(cue.startswith('на схеме показать. ') and flat_text(s['notes'][-1]).rstrip('.') in cue, f'{name}, занятие {n}, слайд {i}: ремарка к схеме «{cue[:80]}»')
        page.keyboard.press('ArrowRight')
    check(take > 30, f'{name}: слайдов с файлами или заданием {take}')
    check(page.evaluate("[...document.querySelectorAll('main *')].every(x => getComputedStyle(x).fontVariantLigatures === 'none')"), f'{name}: шрифт сливает «--» в один знак')
    c.close()

    c = context(browser, 390, 844)                                                       # телефон: слово в шапке таблицы не разорвано посередине, а страница вбок не едет
    page = c.new_page()
    page.goto(where)
    page.click('[data-view=materials]')
    page.evaluate("document.querySelectorAll('#v-materials details').forEach(x => { x.open = true; })")
    torn = """() => { const all = [...document.querySelectorAll('.doc-in th')].filter(x => /^\\S+$/.test(x.textContent.trim())); return {seen: all.length, out: all.filter(x => { const r = document.createRange(); r.selectNodeContents(x); return new Set([...r.getClientRects()].map(y => Math.round(y.top))).size > 1; }).map(x => x.textContent)}; }"""
    got = page.evaluate(torn)
    check(got['seen'] > 30 and not got['out'] and page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'{name}, телефон: слов в шапках {got["seen"]}, разорваны {got["out"][:5]}')
    page.evaluate("document.querySelectorAll('.doc-in th').forEach(x => { x.style.cssText = 'max-width:30px;overflow-wrap:anywhere'; }); document.querySelectorAll('.doc-in .t').forEach(x => { x.style.cssText = 'min-width:0;width:60px;table-layout:fixed'; })")
    check(page.evaluate(torn)['out'], f'{name}: проверка шапок таблиц не узнала разорванное слово')
    c.close()

    for clock, slide in (('09:50', 3), ('10:20', 6), ('10:50', 20), ('12:35', 40)):                    # отстали: названы оставшиеся слайды этого занятия, после пересчёта – сколько минут они освободят
        c = context(browser)
        page = c.new_page()
        page.goto(f'{where}?now={clock}')
        page.locator('#v-plan .row').nth(slide - 1).evaluate('b => b.click()')
        n, i, _ = slides[slide - 1]
        left = [(k, s['min']) for k, (m, j, s) in enumerate(slides, 1) if m == n and j > i and j in day[str(n)]['late']['slides']]
        state, tail = plain(page.locator('.a-state').inner_text()), 'можно пропустить: ' + ', '.join(str(k) for k, _ in left)
        check(state.startswith('отстаём') and (state.endswith(tail) if left else 'пропустить' not in state), f'{name}, {clock}, слайд {slide}: «{state}», а нужно «{tail if left else "без пропусков"}»')
        page.click('[data-act=fit]')
        told, rest = plain(page.locator('.a-told').inner_text()), sum(s['min'] for m, j, s in slides if m == n and j >= i)
        room = {'09:50': 70, '10:20': 40, '10:50': 10, '12:35': 5}[clock]
        need = room < rest * .7
        check(('По плану на них нужно' in told) == need and (not (need and left) or all(re.search(rf'(?<!\d){k}(?!\d)', told.split('Можно пропустить')[1]) for k, _ in left) and f'{sum(m for _, m in left)} мин' in told), f'{name}, {clock}, пересчёт: «{told}», слайды {left}, по плану {rest} мин')
        c.close()
    check(not errors, f'{name}: ошибки {errors[:2]}')


def common_edge(browser, where, name):
    """Вариант на 45 минут на границе занятия: после его конца он не предлагается и сам отсчёт не начинает, а сохранённый негодный вариант не принимается."""
    plain = lambda x: x.replace('\u00a0', ' ')
    noon = 1768460400000                                                                  # 10:00 по Москве
    at = lambda h, m, s=0: noon + ((h - 10) * 3600 + m * 60 + s) * 1000
    stored = lambda page: page.evaluate('key => JSON.parse(localStorage.getItem(key)).shift', ALL_KEY)
    for how in ('ждали', 'нажали сразу'):                                                 # предложение появилось за две секунды до конца занятия 1
        c = context(browser, clock='2026-01-15T07:59:58Z')
        page = c.new_page()
        page.goto(where)
        page.click('[data-act=fit]')
        check(page.locator('.a-offer').is_visible(), f'{name}: за две секунды до конца занятия вариант на 45 минут не предложен')
        saved = stored(page)
        if how == 'ждали':
            c.clock.fast_forward(2000)
            check(page.locator('.a-offer').is_hidden(), f'{name}: занятие кончилось, а вариант на 45 минут ещё предлагают')
            page.evaluate("document.querySelector('.a-offer').hidden = false")
        else:                                                                             # часы ушли за конец занятия, а страница ещё не обновилась
            page.evaluate("() => { const late = Date.now() + 2000; Date.now = () => late; }")
            check(page.locator('.a-offer').is_visible(), f'{name}: проверка нажатия на границе ничего не проверила')
        page.evaluate("document.querySelector('[data-act=brief]').click()")
        told, times = plain(page.locator('.a-told').inner_text()), lambda: (page.locator('#v-plan .row time').first.text_content(), plain(page.locator('.a-day').inner_text()), page.locator('#v-plan [data-lesson="1"] h3 time').text_content())
        check(told == 'Занятие 1 закончилось в 11:00. Если вы ведёте его сейчас, нажмите «Начинаем сейчас».' and page.locator('.a-offer').is_hidden() and page.locator('[data-act=start]').is_visible(), f'{name}, вариант на 45 минут после конца занятия, {how}: «{told}»')
        got = times()
        check(stored(page) == saved and got[1:] == ('перерыв, занятие 2 через 10 мин', '9:30–11:00') and 'вариант' not in page.locator('.s-time').inner_text(), f'{name}, вариант на 45 минут после конца занятия, {how}: начался новый отсчёт {got}')
        c.clock.fast_forward(3000)
        page.reload()
        check(times() == got and page.locator('.a-told').is_hidden(), f'{name}, {how}, перезагрузка после конца занятия: {times()}, а было {got}')
        page.evaluate("document.querySelector('[data-act=start]').click()")                 # новый отсчёт – только так, и вариант снова доступен до конца этого занятия
        page.click('[data-act=brief]')
        kept = page.locator('#v-plan [data-lesson="1"] h3').text_content().replace('\u00a0', ' ')
        page.reload()
        check('11:00–11:45' in kept and 'вариант на 45 минут' in kept and page.locator('#v-plan [data-lesson="1"] h3').text_content().replace('\u00a0', ' ') == kept, f'{name}: «Начинаем сейчас» и вариант на 45 минут, перезагрузка: «{kept}»')
        c.close()

    c = context(browser, clock='2026-01-15T07:15:00Z')                                    # своё начало 10:15, сокращение в 11:25: занятие кончается в 11:45, позже расписания, и вариант это помнит
    page = c.new_page()
    page.goto(where)
    page.click('[data-act=start]')
    c.clock.fast_forward(70 * 60000)
    page.click('[data-act=fit]')
    page.click('[data-act=brief]')
    head = lambda: page.locator('#v-plan [data-lesson="1"] h3').text_content().replace('\u00a0', ' ')
    kept = head()
    page.reload()
    page.click('[data-act=fit]')
    check('10:15–11:45' in kept and 'вариант на 45 минут' in kept and head() == kept, f'{name}: сокращённое занятие со своим началом после перезагрузки «{head()}», а было «{kept}»')
    c.close()

    # записи прежних версий: конца занятия в них нет, поэтому вариант не должен выходить за конец по расписанию; длиннее 45 минут он не бывает нигде
    own, late = {'from': 0, 'brief': True}, 'нажмите «Пересчитать»'
    for what, clock, one, good, button in (
            ('годный, до 10:45', '07:00', {**own, 'begin': at(9, 30), 't': at(10, 0), 'end': at(10, 45)}, True, ''),
            ('годный, ровно до 11:00', '07:30', {**own, 'begin': at(9, 30), 't': at(10, 15), 'end': at(11, 0)}, True, ''),
            ('на 60 минут', '07:10', {**own, 'begin': at(9, 30), 't': at(9, 50), 'end': at(10, 50)}, False, late),
            ('на секунду дольше 45 минут', '07:10', {**own, 'begin': at(9, 30), 't': at(10, 0), 'end': at(10, 45, 1)}, False, late),
            ('на минуту позже занятия', '07:40', {**own, 'begin': at(9, 30), 't': at(10, 30), 'end': at(11, 1)}, False, late),
            ('начатый в 11:00', '08:05', {**own, 'begin': at(11, 0), 't': at(11, 0), 'end': at(11, 45)}, False, 'нажмите «Начинаем сейчас»'),
            ('конец занятия дальше, чем занятие длится', '07:40', {**own, 'begin': at(9, 30), 't': at(10, 30), 'end': at(10, 50), 'limit': at(12, 30)}, False, late),
            ('конец занятия испорчен', '07:10', {**own, 'begin': at(9, 30), 't': at(10, 0), 'end': at(10, 45), 'limit': 'x'}, False, late),
            ('давно закончился', '07:58', {**own, 'begin': at(8, 0), 't': at(8, 0), 'end': at(9, 0)}, False, '')):
        c = context(browser, clock=f'2026-01-15T{clock}:00Z')
        page, errors = c.new_page(), []
        watch(page, errors)
        page.goto(where)
        page.evaluate("([key, one]) => { for (const x of [localStorage, sessionStorage]) x.setItem(key, JSON.stringify({i: 0, shift: {1: one}})); }", [ALL_KEY, one])
        page.reload()
        head, told = page.locator('#v-plan [data-lesson="1"] h3').text_content().replace('\u00a0', ' '), plain(page.locator('.a-told').text_content())
        check(('вариант на 45 минут' in head) == good and (good or '9:30–11:00' in head) and not errors, f'{name}, вариант из памяти, {what}: «{head}», ошибки {errors[:1]}')
        check(told.startswith('Сохранённый вариант на 45 минут для занятия 1 не принят') and '9:30–11:00' in told and button in told if button else not told, f'{name}, вариант из памяти, {what}: сказано «{told}»')
        page.reload()
        check(page.locator('.a-told').is_hidden(), f'{name}, вариант из памяти, {what}: о негодной записи говорят второй раз')
        c.close()


def common_space(browser, where, name):
    """Пробел листает дальше и после отказа: до начала занятия, ровно в момент начала и окончания, после него; на телефоне отказ открывает кнопку «Начинаем сейчас»."""
    for clock, told in (('06:15:00', 'Занятие 1 начнётся в 9:30.'), ('06:29:59', 'Занятие 1 начнётся в 9:30.'), ('06:30:00', 'Пересчитано до 11:00'), ('07:59:59', 'Пересчитано до 11:00'), ('08:00:00', 'Занятие 1 закончилось в 11:00.'), ('08:05:00', 'Занятие 1 закончилось в 11:00.')):
        for w in (390, 1440):
            for act in ('fit', 'brief'):
                c = context(browser, w=w, clock=f'2026-01-15T{clock}Z')
                page = c.new_page()
                page.goto(where)
                if act == 'brief':
                    page.evaluate("document.querySelector('.a-offer').hidden = false")
                page.locator(f'[data-act={act}]').focus()
                page.keyboard.press('Space')
                said = page.locator('.a-told').inner_text().replace('\u00a0', ' ')
                refused = told.startswith('Занятие')
                check(told in said if refused or act == 'fit' else 'в варианте на 45 минут, до ' in said, f'{name} {w}, {clock}, «{act}»: {said}')
                check(not refused or page.locator('[data-act=start]').is_visible() and page.locator('.a-offer').is_hidden(), f'{name} {w}, {clock}, «{act}»: после отказа не видна кнопка «Начинаем сейчас» или осталось предложение варианта')
                page.keyboard.press('Space')
                check(page.evaluate(SHOWN) == 2, f'{name} {w}, {clock}: пробел после «{act}» оставил слайд {page.evaluate(SHOWN)}, а нужен 2')
                c.close()


def common_brief(browser, where, name):
    """Вариант на 45 минут: «Вперёд» идёт только по его слайдам, время разложено на них, перезагрузка его помнит, «Сброс» возвращает все слайды."""
    src = ROOT / '_src'
    day = json.loads((src / 'day.json').read_text(encoding='utf-8'))['lessons']
    lessons = [json.loads((src / f'lessons/lesson-{n}.json').read_text(encoding='utf-8'))['slides'] for n in range(1, 5)]
    plain = lambda x: x.replace('\u00a0', ' ')
    walked = 0
    for n, start in enumerate((9.5, 11 + 1 / 6, 13.5, 15 + 1 / 6), 1):                       # времени осталось ровно 45 минут
        slides, short = lessons[n - 1], day[str(n)]['short']['slides']
        first, total = sum(len(x) for x in lessons[:n - 1]), len(slides)
        at = round((start - 3) * 60) + 45
        c = context(browser, clock=f'2026-01-15T{at // 60:02}:{at % 60:02}:00Z')
        page, errors = c.new_page(), []
        watch(page, errors)
        page.goto(where)
        pos, text = lambda: int(page.locator('.a-pos b').inner_text()), lambda s: plain(page.locator(s).inner_text())
        row = lambda i: page.locator('#v-plan .row').nth(first + i - 1)
        row(1).evaluate('b => b.click()')
        check(page.locator('.a-offer').is_hidden() and page.locator('[data-act=on]').is_enabled(), f'{name}, занятие {n}: вариант на 45 минут предложен без повода')
        page.click('[data-act=fit]')
        check(f'слайдов {total}' in text('.a-told') and page.locator('.a-offer').is_visible(), f'{name}, занятие {n}: осталась половина времени, а вариант на 45 минут не предложен: {text(".a-told")}')
        page.click('[data-act=brief]')
        check('в варианте на 45 минут' in text('.a-told') and f'слайдов {len(short)},' in text('.a-told') and page.locator('.a-offer').is_hidden() and page.evaluate('document.activeElement.className') == 's-head', f'{name}, занятие {n}, вариант на 45 минут: {text(".a-told")}')
        sheets = []
        for j, i in enumerate(short):
            walked += 1
            whole = slides[i - 1]['min'] * 60000
            c.clock.fast_forward(int(whole / 2))
            last = j == len(short) - 1
            after = first + short[j + 1] if not last else first + total + 1 if n < 4 else 0
            hint = text('.a-next p')
            sheets += [(slides[i - 1]['id'], x) for x in re.findall('лист «(.+?)»', ' '.join(map(plain, page.locator('.s-take .x-sheet:visible').all_inner_texts())))]
            check(pos() == first + i and text('.a-state').startswith('по плану') and 'вариант на 45 минут' in text('.s-time') and (hint.startswith(f'Дальше: {after}. ') if after else 'последний слайд' in hint), f'{name}, занятие {n}, вариант на 45 минут: слайд {pos()}, а нужен {first + i}; «{text(".a-state")}», «{hint}»')
            if j == 3:                                                                   # перезагрузка посередине
                page.reload()
                check(pos() == first + i and 'вариант на 45 минут' in text('.s-time') and page.locator('[data-act=reset]').is_visible(), f'{name}, занятие {n}: перезагрузка забыла вариант на 45 минут: {text(".s-time")}')
            c.clock.fast_forward(int(whole - whole / 2))
            if not last:
                page.keyboard.press('ArrowRight')
        promised = re.findall(r'«(Шаг \d|Задание \d+)»', day[str(n)]['short']['t'])           # листы, которые короткий вариант обещает раздать
        check([x for _, x in sheets] == promised and sheets == ([('s07', 'Шаг 1'), ('s09', 'Шаг 2')] if n == 2 else []), f'{name}, занятие {n}, вариант на 45 минут: по ходу раздали листы {sheets}, а обещаны {promised}')   # до разбора: на слайде 11 результат уже показан
        check(page.locator('[data-act=on]').is_enabled() == bool(after), f'{name}, занятие {n}: после последнего слайда варианта «Вперёд» ведёт не туда')
        for i in range(1, total + 1):                                                        # в плане у лишних слайдов вместо времени «пропуск»
            told = row(i).locator('time').text_content()
            check((told == 'пропуск') == (i not in short), f'{name}, занятие {n}, слайд {i}: в плане «{told}»')
        page.keyboard.press('ArrowLeft')
        check(pos() == first + short[-2], f'{name}, занятие {n}: «Назад» ведёт на слайд {pos()}, а нужен {first + short[-2]}')
        check(not errors, f'{name}, вариант на 45 минут: ошибки {errors[:2]}')
        c.close()
    check(walked == sum(len(day[str(n)]['short']['slides']) for n in range(1, 5)) > 60, f'{name}: пройдено слайдов варианта {walked}')

    short, out = day['1']['short']['slides'], next(i for i in range(1, 34) if i not in day['1']['short']['slides'])
    c = context(browser, clock='2026-01-15T07:15:00Z')                                    # 10:15: чужой слайд, пересчёт, сброс, испорченная память
    page = c.new_page()
    page.goto(where)
    pos, text = lambda: int(page.locator('.a-pos b').inner_text()), lambda s: plain(page.locator(s).inner_text())
    times = lambda: page.locator('#v-plan .row time').all_text_contents()
    before = times()
    page.click('[data-act=fit]')
    page.click('[data-act=brief]')
    page.locator('#v-plan .row').nth(out - 1).evaluate('b => b.click()')
    after = next(i for i in short if i > out)
    check(text('.a-state') == 'этого слайда нет в варианте на 45 минут' and 'пропускают' in text('.s-time') and text('.a-next p').startswith(f'Дальше: {after}. '), f'{name}, слайд {out} вне варианта: {text(".a-state")}, {text(".s-time")}, {text(".a-next p")}')
    page.click('[data-act=fit]')
    check(f'«Вперёд» откроет слайд {after}.' in text('.a-told') and page.locator('.a-offer').is_hidden() and 'пропускают' in text('.s-time'), f'{name}, пересчёт на слайде вне варианта: {text(".a-told")}')
    page.click('[data-act=on]')
    check(pos() == after, f'{name}: с лишнего слайда «Вперёд» ведёт на {pos()}, а нужен {after}')
    c.clock.fast_forward(20 * 60000)
    check(not set(day['1']['late']['slides']) & set(short) and text('.a-state').startswith('отстаём') and 'пропустить' not in text('.a-state'), f'{name}: в варианте на 45 минут советуют пропустить слайды, которых в нём нет: {text(".a-state")}')
    page.click('[data-act=reset]')
    check(times() == before and 'вариант' not in text('.s-time') and page.locator('[data-act=on]').is_enabled(), f'{name}: «Сброс» не вернул все слайды')
    page.click('[data-act=fit]')
    page.click('[data-act=brief]')
    page.evaluate("key => { for (const place of [localStorage, sessionStorage]) { const o = JSON.parse(place.getItem(key)); o.shift[1].brief = 'да'; place.setItem(key, JSON.stringify(o)); } }", ALL_KEY)
    page.reload()
    check('вариант' not in text('.s-time') and page.locator('[data-act=reset]').is_visible(), f'{name}: негодная пометка в памяти включила вариант на 45 минут')
    c.close()

    c = context(browser, clock='2026-01-15T12:55:00Z')                                    # 15:55, занятие 4: слайд 11 есть и в варианте, и в списке «можно пропустить»; 27 и 30 – только во втором
    page = c.new_page()
    page.goto(where)
    page.locator('#v-plan .row').nth(100).evaluate('b => b.click()')
    state = lambda: plain(page.locator('.a-state').inner_text())
    check(state().startswith('отстаём') and state().endswith('можно пропустить: 111, 127, 130'), f'{name}, занятие 4, отстали: {state()}')
    page.click('[data-act=fit]')
    page.click('[data-act=brief]')
    c.clock.fast_forward(5 * 60000)
    check(state().startswith('отстаём') and state().endswith('можно пропустить: 111'), f'{name}, занятие 4, отстали в варианте на 45 минут: {state()}')
    c.close()

    for left in (30, 44, 45, 46, 60, 63, 64, 90):                                         # сколько минут до конца занятия 1: вариант идёт до его конца, но не дольше 45 минут
        at = 11 * 60 - left - 180
        c = context(browser, clock=f'2026-01-15T{at // 60:02}:{at % 60:02}:00Z')
        page = c.new_page()
        page.goto(where)
        page.click('[data-act=fit]')
        page.click('[data-act=brief]')
        length = min(left, 45)
        end, whole = at + 180 + length, round(lessons[0][0]['min'] * 60 * length / 45)
        told, time = plain(page.locator('.a-told').inner_text()), plain(page.locator('.s-time').inner_text())
        check(f'до {end // 60}:{end % 60:02}:' in told and time.startswith(f'на слайд {whole // 60}:{whole % 60:02},') and f'ещё {length} мин' in plain(page.locator('.a-day').inner_text()), f'{name}, до конца занятия {left} мин, вариант на 45 минут: «{told}», «{time}», а нужно {length} мин')
        c.close()

    c = context(browser, clock='2026-01-15T07:15:00Z')                                    # пробел сразу после каждой кнопки времени листает дальше и ничего не отменяет
    page = c.new_page()
    page.goto(where)
    pos, own = lambda: int(page.locator('.a-pos b').inner_text()), lambda: page.locator('[data-act=reset]').is_visible()
    for act, want, mine, brief in (('fit', 2, True, False), ('brief', 4, True, True), ('reset', 5, False, False), ('start', 6, True, False), ('brief', 7, True, True)):
        if act == 'brief':
            page.evaluate("document.querySelector('.a-offer').hidden = false")            # сообщение с кнопкой ушло вместе с прежним слайдом
        page.click(f'[data-act={act}]')
        page.keyboard.press('Space')
        check((pos(), own(), 'вариант на 45 минут' in plain(page.locator('.s-time').inner_text())) == (want, mine, brief), f'{name}, пробел после «{act}»: слайд {pos()}, а нужен {want}; свой ход {own()}; {page.locator(".s-time").inner_text()}')
    page.click('[data-view=plan]')
    page.click('[data-act=reset]')
    check(page.evaluate('document.activeElement.dataset.act') == 'fit', f'{name}: в плане после «Сброса» фокус потерян')
    c.close()

    # своя речь и выдача листов меняются вместе с вариантом, на том же слайде. Слайды названы здесь, а не взяты из данных: это те, где полная речь зовёт к пропущенному
    for n, clock, own_speech in ((1, '07:15', 's01 s07 s18 s20 s32'), (2, '08:55', 's01 s06 s07 s09 s11 s15 s17 s33'), (3, '11:15', 's01 s15 s20 s33'), (4, '12:55', 's01')):
        c = context(browser, clock=f'2026-01-15T{clock}:00Z')
        page = c.new_page()
        page.goto(where)
        first, asks = sum(len(x) for x in lessons[:n - 1]), day[str(n)]['short']['say']
        spoken = lambda words: [flat_text(x) for x in page.locator('.s-say p').all_inner_texts()][:len(words)]      # после речи к схеме сборщик дописывает, что на ней показать
        check(list(asks) == own_speech.split(), f'{name}, занятие {n}: своя речь варианта на слайдах {list(asks)}, а нужна на {own_speech}')
        for key, words in asks.items():
            i = next(i for i, s in enumerate(lessons[n - 1]) if s['id'] == key)
            page.locator('#v-plan .row').nth(first + i).evaluate('b => b.click()')
            bare = lambda list_: [flat_text(re.sub(r'^\[|\]$', '', x)) for x in list_]
            full = lessons[n - 1][i]['say']
            check(spoken(full) == bare(full), f'{name}, занятие {n}, слайд {i + 1}: полная речь {spoken(full)[:2]}')
            page.locator('#v-plan .row').nth(first).evaluate('b => b.click()')
            page.click('[data-act=fit]')
            page.click('[data-act=brief]')
            page.locator('#v-plan .row').nth(first + i).evaluate('b => b.click()')
            check(spoken(words) == bare(words) and spoken(full) != bare(full), f'{name}, занятие {n}, слайд {i + 1}: речь варианта на 45 минут {spoken(words)[:2]}')
            page.reload()
            check(spoken(words) == bare(words), f'{name}, занятие {n}, слайд {i + 1}: перезагрузка вернула полную речь')
            page.click('[data-act=reset]')
            check(spoken(full) == bare(full), f'{name}, занятие {n}, слайд {i + 1}: «Сброс» не вернул полную речь')
        early = [f for f in day[str(n)]['files'] if 'short' in f]                         # лист на слайде варианта появляется сразу, без перехода, и уходит вместе с вариантом
        for f in early:
            page.locator('#v-plan .row').nth(first + next(i for i, s in enumerate(lessons[n - 1]) if s['id'] == f['short']['slide'])).evaluate('b => b.click()')
            seen = [page.locator('.s-take').is_visible()]
            page.click('[data-act=fit]')
            page.click('[data-act=brief]')
            seen.append(f'лист «{f["sheet"]}»' in plain(page.locator('.s-take').inner_text()))
            page.click('[data-act=reset]')
            seen.append(page.locator('.s-take').is_visible())
            check(seen == [False, True, False], f'{name}, занятие {n}, лист «{f["sheet"]}» в варианте на 45 минут: {seen}')
        check(len(early) == (2 if n == 2 else 0), f'{name}, занятие {n}: листов со своим местом {len(early)}')
        c.close()

    c = context(browser, clock='2026-01-15T13:00:00Z')                                    # 16:00, занятие 4: слайды варианта кончились, а время есть – «Пересчитать» берёт оставшиеся
    page = c.new_page()
    page.goto(where)
    page.locator('#v-plan .row').nth(100).evaluate('b => b.click()')
    page.click('[data-act=fit]')
    page.click('[data-act=brief]')
    page.locator('#v-plan .row').nth(129).evaluate('b => b.click()')
    check(page.locator('[data-act=on]').is_disabled(), f'{name}: после варианта занятия 4 «Вперёд» включён, а слайдов в нём нет')
    page.click('[data-act=fit]')
    check('слайдов 4,' in plain(page.locator('.a-told').inner_text()) and page.locator('[data-act=on]').is_enabled() and 'вариант' not in page.locator('.s-time').inner_text(), f'{name}, пересчёт после варианта: {page.locator(".a-told").inner_text()}')
    c.close()

    for w, h in ((320, 640), (390, 844), (1440, 900)):                                    # не по расписанию: сразу после «Начинаем сейчас»; вид кнопки на всех ширинах
        for dark in (False, True):
            c = context(browser, w, h, dark, clock='2026-01-15T05:00:00Z')
            page = c.new_page()
            page.goto(where)
            if w <= 700:
                page.click('[data-act=tools]')
            page.click('[data-act=start]')
            check(page.locator('.a-offer').is_visible(), f'{name} {w}: после «Начинаем сейчас» вариант на 45 минут не предложен')
            got, over = page.evaluate(FAULTS), page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            check(got['seen'] > 20 and not got['out'] and over <= 0, f'{name} {w}{" тёмный" if dark else ""}, кнопка варианта: {got["out"][:4]}, вбок {over}')
            page.click('[data-act=brief]')
            told = plain(page.locator('.a-told').inner_text())
            check('Занятие 1 идёт в варианте на 45 минут, до 8:45' in told and 'на этот – ' in told, f'{name} {w}, вариант сразу после старта: {told}')
            page.click('[data-view=plan]')
            words = page.locator('#v-plan .row time').evaluate_all("a => a.slice(0, 33).filter(x => x.textContent === 'пропуск').map(x => { const r = document.createRange(); r.selectNodeContents(x); const box = r.getBoundingClientRect(), next = x.nextElementSibling.getBoundingClientRect(); return r.getClientRects().length === 1 && box.right <= next.left; })")
            check(len(words) == 15 and all(words), f'{name} {w}, план: слово «пропуск» порвано или заходит на название, целых {sum(words)} из {len(words)}')
            c.close()

    c = context(browser)                                                                  # окно слушателей листает по тем же слайдам
    page = c.new_page()
    page.goto(where + '?now=10:15')
    page.click('[data-act=fit]')
    page.click('[data-act=brief]')
    with c.expect_page() as win:
        page.click('[data-act=screen]')
    screen = win.value
    screen.wait_for_load_state()
    until(screen, f'{SHOWN} === 1', f'{name}: окно слушателей не открылось на слайде 1')
    until(page, "!document.querySelector('.a-seen').hidden", f'{name}: суфлёр не увидел окна слушателей')
    for i in short[1:6]:
        screen.keyboard.press('ArrowRight')
        until(page, f'{SHOWN} === {i}', f'{name}: окно слушателей, вариант на 45 минут, суфлёр не на слайде {i}')
        until(screen, f'{SHOWN} === {i}', f'{name}: окно слушателей в варианте на 45 минут не на слайде {i}')
    c.close()


def common_quiet(browser, where, name):
    """То, что не видно в обычном проходе: экран не гаснет, печать без кнопок, схемы раздаток на тёмном фоне, слова о пропуске."""
    c = context(browser, dark=True)
    c.add_init_script("window.asked = []; Object.defineProperty(navigator, 'wakeLock', {value: {request: kind => { asked.push(kind); return Promise.reject(new Error('нет')); }}})")
    page, errors = c.new_page(), []
    watch(page, errors)
    page.goto(where + '?now=10:20')
    check(page.evaluate('asked') == ['screen'], f'{name}: не гасить экран просили {page.evaluate("asked")}, а нужно один раз при открытии')
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    check(page.evaluate('asked') == ['screen'] * 2, f'{name}: после возврата на вкладку экран не попросили держать включённым')
    page.click('[data-view=materials]')
    page.evaluate("document.querySelectorAll('#v-materials details').forEach(x => { x.open = true; })")
    faint = """() => { const rgb = c => c.match(/[\\d.]+/g).map(Number), light = c => { const [r, g, b] = c.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
        const paper = light(rgb(getComputedStyle(document.querySelector('.x-doc')).backgroundColor).slice(0, 3)), all = [...document.querySelectorAll('.x-fig svg :is(path,line,rect,polyline,polygon,circle,text)')];
        const seen = all.map(x => { const s = getComputedStyle(x), c = x.tagName === 'text' ? s.fill : s.stroke; return c.startsWith('rgb') && !(rgb(c)[3] === 0) ? light(rgb(c).slice(0, 3)) : null; }).filter(x => x !== null);
        return {seen: seen.length, out: seen.filter(x => (Math.max(x, paper) + .05) / (Math.min(x, paper) + .05) < 3).length}; }"""
    got = page.evaluate(faint)
    check(got['seen'] > 10 and not got['out'], f'{name}, тёмная тема: линий и подписей в схемах раздаток {got["seen"]}, из них не видно {got["out"]}')
    page.evaluate("document.querySelectorAll('.x-fig svg line, .x-fig svg path, .x-fig svg rect').forEach(x => { x.style.stroke = '#1D2126'; })")
    check(page.evaluate(faint)['out'] > 0, f'{name}: проверка схем не узнала тёмные линии на тёмном')
    page.click('[data-view=questions]')
    page.emulate_media(media='print')
    left = [s for s in ('.a-top', '.a-nav', '#v-questions .a-find', '#v-questions .picks', '#v-questions .x-count') if page.locator(s).is_visible()]
    check(not left and page.locator('#v-questions .x-q').first.is_visible(), f'{name}, печать: на бумагу попадают {left}')
    page.emulate_media(media='screen')
    page.click('[data-view=slides]')
    take = next(k for k in range(133) if page.evaluate('() => !document.querySelector(".s-take").hidden') or page.keyboard.press('ArrowRight'))
    check(page.locator('.s-take .x-take').count() > 0 and not page.locator('.s-take h4:visible, .s-take .when:visible').count(), f'{name}, слайд {take + 1}: карточка «Что открыть и раздать» повторяет название слайда и «Когда»')
    page.goto(where + '?now=09:35')
    for slide in (10, 20):                                                                # по часам это время слайдов раньше: опережаем, и слайды 12 и 24 пропускать незачем
        page.locator('#v-plan .row').nth(slide - 1).evaluate('b => b.click()')
        state = page.locator('.a-state').inner_text()
        check(state.startswith('опережаем') and 'пропустить' not in state, f'{name}, слайд {slide} раньше срока: {state}')
    check(not errors, f'{name}: ошибки {errors[:2]}')
    c.close()
    c = context(browser)                                                                  # впереди один слайд из списка: «Можно пропустить слайд 24», а не «слайды»
    page = c.new_page()
    page.goto(where + '?now=10:50')
    page.locator('#v-plan .row').nth(12).evaluate('b => b.click()')
    page.click('[data-act=fit]')
    told = page.locator('.a-told').inner_text().replace('\u00a0', ' ')
    check('Можно пропустить слайд 24:' in told, f'{name}, один слайд для пропуска: {told}')
    c.close()


def common_sites(browser):
    """Суфлёр сайта сертификации рядом, оба с диска: память, сообщения и окна у каждого свои."""
    theirs, ours = ROOT.parents[1] / 'fstec-sdlc/files/prompter-all.html', ROOT / 'files/prompter-all.html'
    if not theirs.exists():
        check(False, f'нет {theirs}: соседний суфлёр не с чем сверить')
        return
    c = context(browser)
    pages = []
    for path in (ours, theirs):
        page = c.new_page()
        page.goto(path.as_uri())
        with c.expect_page() as win:
            page.click('[data-act=screen]')
        win.value.wait_for_load_state()
        pages.append((page, win.value))
    (a, a2), (b, b2) = pages
    for _ in range(4):
        a.keyboard.press('ArrowRight')
    b.keyboard.press('ArrowRight')
    until(a2, f'{SHOWN} === 5', 'два сайта: окно занятия КАПО не на слайде 5')
    until(b2, f'{SHOWN} === 2', 'два сайта: окно сайта сертификации не на слайде 2')
    a.wait_for_timeout(1500)
    check([x.evaluate(SHOWN) for x in (a, a2, b, b2)] == [5, 5, 2, 2] and a2.evaluate('name') != b2.evaluate('name') and not a.locator('.a-other').is_visible() and not b.locator('.a-other').is_visible(), f'два сайта: слайды {[x.evaluate(SHOWN) for x in (a, a2, b, b2)]}, окна {a2.evaluate("name")} и {b2.evaluate("name")}')
    keys = a.evaluate("Object.keys(localStorage).filter(k => k.endsWith('prompter-all')).sort()")
    check(keys == ['fstec-sdlc-prompter-all', 'kapo-prompter-all'], f'два сайта: в общей памяти записи {keys}, а нужна своя у каждого')
    a.reload()
    b.reload()
    check([a.evaluate(SHOWN), b.evaluate(SHOWN)] == [5, 2], f'два сайта, перезагрузка: слайды {[a.evaluate(SHOWN), b.evaluate(SHOWN)]}')
    c.close()


# запрос – слова из нужного вопроса, варианты через |. NAMED обязаны дать нужное в первых трёх, WORDS – в первых пяти; из LIVE столько же находят не меньше LEAST. Состав LIVE держит live_wrong
NAMED = '''
сбом – предоставить sbom|ппк и sbom
ППК – ппк и sbom
нексус – прокси у нас нет|отдельный прокси
лицензия gpl – есть gpl
бду – смотреть в бду
эксель – вести в excel
докер – docker умеет
перечень компонентов – ппк и sbom
'''
LIVE = '''
нас мало людей – в команде пять человек|делает один человек
тестировщик – я тестировщик
поставщик не отдаёт состав – коммерческая тайна
с++ без пакетного менеджера – никакого менеджера пакетов
скопировали функцию из интернета – скопировал из открытого проекта|функцию скопировали
кто отвечает разработчики или безопасники – разработка или безопасность
сканер ничего не нашёл – сканер ничего не нашёл
бесплатные инструменты – бесплатными инструментами|бесплатное средство
контрольная сумма не совпадает – сумма каждый раз другая|хеши разные|разные контрольные суммы
большой граф зависимостей – граф на тысячу узлов
нет питона – нет python
реестр в excel – вести в excel
новый бюллетень вышел – новый бюллетень
в договоре только sbom – предоставить sbom
sbom в xml – но в xml
не знаем версию библиотеки – версию библиотеки никто не помнит|версия не установлена
мы изменили библиотеку – поправили под себя
поставщик не отвечает – поставщик молчит
trivy вместо syft – а не trivy
нет интернета в контуре – закрытый контур|контур закрытый
конвертировать spdx в cyclonedx – просто сконвертировать
пакеты для тестов – пакеты для тестов|нужен только для тестов
windows – под windows
cmake – cmake
ldd – чем плох ldd
нет символов в бинарнике – без символов
минимальный образ – образ минимальный
модель по api – по чужому api
триста уязвимостей в отчёте – триста строк
обновление ломает продукт – обновление ломает
разные оценки уязвимости – две оценки
формат vex – openvex, cyclonedx или csaf
ложное срабатывание – ложное срабатывание
исправления нет – исправления для уязвимости ещё нет|уязвимости без исправления
mit или apache – mit или apache
нужно ли открывать код из-за gpl – открыть весь наш код
agpl на сервере – agpl
подмена пакета с внутренним именем – с именем нашего внутреннего
сборка долго идёт – удлинит нам сборку
срок исключения – на какой срок давать исключение
кто подписывает исключение – почему решает владелец продукта
выбор продукта – какой продукт выбрать
сервер упал а релиз сегодня – сервер проверки лежит
сколько хранить – сколько лет всё это хранить
сертифицированный сканер – должен быть сертифицирован
отдельный регламент – регламент обязательно оформлять
root для агента – нужен root
приказ 240 – приказ фстэк россии № 240
откажут в сертификации – сразу откажут
с какого продукта начать – с какого начинать
'''
LEAST, ALL = 47, 50
# слова слушателя, которых в карточках нет: на каждую строку SAME есть запрос, который без неё своё не находит. Нужное – в первых пяти
WORDS = '''
хакеры взломали сборочный сервер ночью – на сборочном сервере стоит антивирус
с++ – у нас c++|зачем нам разбор про c
C++ – у нас c++|зачем нам разбор про c
си – у нас c++|зачем нам разбор про c
сишный код – у нас c++|зачем нам разбор про c
кодскоринг – какой продукт выбрать
codescoring – какой продукт выбрать
аппсек – какой продукт выбрать
какой продукт лучше кодскоринг или аппсек – какой продукт выбрать
какой инструмент купить – какой продукт выбрать
стартап – в команде пять человек
мы небольшая компания, нас это касается? – в команде пять человек
cvss 9.8 обязательно блокировать? – высокая оценка
нейросеть внутри продукта надо вносить в sbom? – модель у нас по чужому api|описывать модель
chatgpt – модель у нас по чужому api|описывать модель
кто принимает риск – почему решает владелец продукта
как часто делать sbom – на каждой сборке или раз в релиз
как часто пересобирать перечень – на каждой сборке или раз в релиз
тестовые библиотеки тоже считать – попали пакеты для тестов
dev зависимости – попали пакеты для тестов
пурл – purl похож на ссылку|purl мы сами сочиняем
векс – статус vex|openvex
лок – файла фиксации версий у нас нет|из файла фиксации версий
osa – композиционному анализу|лицензии – это тоже к sca
дыра – высокая оценка|одной уязвимости|уязвимостей нет
опенсорс – скопировал из открытого проекта|открытый реестр|только известные библиотеки
отпечаток – хеши разные|дайджест чего записывать|контрольные суммы
заразная лицензия – есть gpl
лицензионный – проверять лицензии|лицензии – это тоже к sca|на лицензии просто не смотреть
транзитивная – чужой пакет
distroless – образ минимальный|образ собран|лицензия образа
пайплайн – пустой перечень в конвейере|закроем ci
фолс – ложное срабатывание
банк данных угроз – номеров у одной уязвимости три
статическая линковка – статической библиотеки|статическая ли сборка
система контроля версий – github говорит|из чужого репозитория
аутсорс – поставщик
вендор – поставщик говорит
вкомпилировать – статической библиотеки|статическая ли сборка
cve в готовом выпуске – с известной уязвимостью
наша фирма – в команде пять человек
хеш не совпал – хеши разные
вендор молчит – поставщик молчит
в релиз с дырой – выпуск с известной уязвимостью|выпустили с исключением
патча ещё нет – исправления для уязвимости ещё нет
питон – нет python
джава – на java и python
линукс – нужен root|syft у меня не стоит
винда – под windows
exe – под windows
тз – договор уже подписан|средства защиты
начальник – руководителю
баг – если ошибки нет
логи – журнал
лаба – лаборатория
фирма из пяти человек – в команде пять человек
кто согласовывает – пусть безопасность подпишет
какой балл блокирует – высокая оценка
форк – поправили под себя
воздушный зазор – закрытый контур|контур закрытый|в сети без интернета
разработчик отказывается присылать состав – поставщик говорит, что состав|поставщик молчит
тайпсквоттинг – с именем нашего внутреннего
reachability – уязвимую функцию мы не вызываем|функция не вызывается|пути до уязвимой функции нет
мы этот код не используем – уязвимую функцию мы не вызываем|функция не вызывается
нет бюджета – бесплатными инструментами|бесплатное средство|бесплатный сканер
сумма не совпадает – сумма каждый раз другая|хеши разные|разные контрольные суммы
медленно собирается – удлинит нам сборку
'''


def rows(text):
    return [(a, b.split('|')) for a, b in (x.split(' – ', 1) for x in text.strip().splitlines())]


def live_wrong(live):
    """Что не так с набором живых запросов; пусто – всё в порядке. Знаки и регистр запрос другим не делают."""
    seen = {' '.join(re.findall(r'\w+', ask.lower().replace('ё', 'е'))) for ask, _ in live}
    seen.discard('')                                         # запрос из одних знаков – не запрос
    return '' if len(live) == len(seen) == ALL else f'строк {len(live)}, разных запросов {len(seen)}, а нужно {ALL}'


def main(argv):
    shots = None
    if argv[:1] == ['--shots'] and len(argv) > 1:
        shots, argv = Path(argv[1]), argv[2:]
        shots.mkdir(parents=True, exist_ok=True)
    page, disk = 'prompter-all.html', (ROOT / 'files/prompter-all.html')
    if not CSP or not disk.exists() or not (ROOT / page).exists():
        print('ОШИБКА: нет общего суфлёра или политики CSP в .htaccess. Сначала build-lesson.py')
        return 3
    server = Server(('127.0.0.1', 0), functools.partial(Files, directory=str(ROOT.parent)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base, disk = f'http://127.0.0.1:{server.server_address[1]}/lesson/', disk.as_uri()
    near = lambda run: lambda b: [x for where, name in ((base + page, 'на сайте'), (disk, 'без сети')) for x in (run(b, where, name) or []) if where == disk]      # что запросила наружу копия без сети
    steps = {'layout': lambda b: common_layout(b, base, shots), **{x.__name__[7:]: functools.partial(x, base=base) for x in (common_search, common_time, common_memory, common_keys, common_asks, common_field, common_place, common_course)},
             'own': near(common_own), 'brief': near(common_brief), 'edge': near(common_edge), 'space': near(common_space), 'quiet': near(common_quiet), 'phone': near(common_phone), 'windows': near(common_windows), 'link': near(common_link), 'late': near(common_late), 'sites': common_sites}
    if set(argv) - set(steps):
        print(f'Неизвестная проверка: {", ".join(sorted(set(argv) - set(steps)))}. Есть: {", ".join(steps)}')
        return 2
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for name in argv or steps:
            was = done
            asked = steps[name](browser)
            check(done > was, f'{name}: ничего не проверено')
            if name in ('windows', 'link', 'late'):
                check(asked == [], f'общий суфлёр без сети обращается наружу: {asked[:3]}')
        browser.close()
    check(not outside, f'обращения наружу, кроме {COUNTER}: {sorted(set(outside))[:5]}')
    check(not broken_csp, f'нарушения политики CSP: {sorted(set(broken_csp))[:5]}')
    server.shutdown()
    print(f'проверок {done}, нарушений {len(bad)}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
