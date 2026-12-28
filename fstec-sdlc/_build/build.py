"""Сборка сайта fstec-sdlc.pikov.expert.

  python build.py            собрать и записать; если не хватает файла для скачивания, ничего не записывать
  python build.py --check    собрать и сравнить с диском; расхождение – код 1 и имя файла
  python build.py --draft    то же, но записать страницы и без файлов для скачивания и с пробными строками; остальные нарушения не прощаются
  python build.py --ready files/…    ничего не записать и с диском не сравнивать: годятся ли данные к выпуску, если общая сборка сделает названные файлы

Коды выхода: 0 – готово; 1 – найдено нарушение или расхождение, ничего не записано; 2 – неверный вызов;
3 – страницы не собраны или не записаны: ошибка в исходнике, отказ диска, без --draft не хватает файла для скачивания, с --ready его и не сделают;
4 – с --draft: страницы готовы, не хватает только файлов для скачивания.
"""
import base64
import hashlib
import os
import re
import sys
from collections import Counter
from html import escape
from pathlib import Path
from urllib.parse import unquote

sys.path.insert(0, str(Path(__file__).resolve().parent))
import core
import prompter_all
import route_svg
import schemes
import slides
import tables
from core import ROOT, SRC, BuildError, Page, Sources, head, load, nbsp, read_fragment, shell, size_text, soup_of

sys.path.append(str(ROOT.parent / '_PROJECT'))
import related_materials

PAGES = ['index', 'path', 'guide', 'processes', 'audit', 'prepare', 'after', 'lessons', 'teacher', 'sources']
SCRIPTS = {'index': ['route.js']}
HIDDEN = {'teacher', 'prompter-all'} | {f'prompter-{n}' for n in range(1, 5)} | {f'slides-{n}' for n in range(1, 5)}
SCHEMES = ['process', 'path', 'exchange', 'scope', 'check', 'levels', 'remarks', 'contractor', 'build', 'component', 'sast', 'fuzz', 'vuln', 'risk', 'year', 'evidence']
TIMES = {1: ('09:30', '11:00'), 2: ('11:10', '12:40'), 3: ('13:30', '15:00'), 4: ('15:10', '16:40')}
BAD = {'fuzz', 'bug', 'watch'}
NARROW = 600
SIZE = '@@размер@@'
OLD = {'why': 'path.html#who', 'npb': 'sources.html#norms', 'roadmap': 'path.html', 'assessments': 'audit.html#six', 'guide': 'guide.html', 'regulations': 'guide.html#docs', 'matrix': 'processes.html#matrix',
       'tooling': 'audit.html#tools', 'idef0': 'guide.html#card', 'instr': 'audit.html#tools', 'compiler': 'processes.html#p5-12', 'people': 'prepare.html#people', 'readiness': 'prepare.html#selfcheck',
       'additional': 'path.html#gaps', 'caveats': 'path.html#gaps', 'tabletop': 'lesson-4.html', 'contacts': 'https://pikov.expert/ru/#contacts'}
LEFT = re.compile(r'<ref[ >]|data-scheme=|data-table=|<ol class="route"|<table class="t"')
e = lambda t: escape(nbsp(str(t)), quote=False)


def repeated(items):
    return sorted(str(k) for k, n in Counter(items).items() if n > 1)


def handouts(draft):
    """Файлы для скачивания из записи о сборке. None – записи ещё нет или она неполная: страницы собираются раньше самих файлов, поэтому черновику хватает вида пути."""
    path = ROOT / prompter_all.RECORD
    record = core.read_json(path) if path.exists() else {}
    if not isinstance(record, dict) or not all(isinstance(x, dict) and isinstance(x.get('файлы'), dict) for x in record.values()):
        raise BuildError(f'{prompter_all.RECORD} повреждён. Удалите его и запустите python _build/make_all.py --force')
    if 'страницы' in record:                                     # последний шаг общей сборки: перечислены все файлы
        return {f for x in record.values() for f in x['файлы'] if f.startswith('files/')}
    if 'архивы' in record:                                       # первая сборка дошла до страниц: всё, кроме суфлёров, уже сделано, а их пишет этот же сборщик
        return {f for x in record.values() for f in x['файлы'] if f.startswith('files/')} | {f'files/prompter-{n}.html' for n in (*TIMES, 'all')}
    if not draft:
        raise BuildError(f'{prompter_all.RECORD}: нет полного перечня готовых файлов. Запустите python _build/make_all.py')
    return None


class Ctx:
    def __init__(self, draft=False, coming=None):
        self.draft, self.missing, self.coming = draft, [], coming or set()          # coming – файлы, которые общая сборка ещё сделает
        self.sources = Sources(load('sources.json'))
        self.route = load('route.json')
        self.processes = sorted(load('processes.json'), key=lambda p: tables.order(p['n']))
        self.matrix = load('matrix.json')
        self.selfcheck = load('selfcheck.json')
        self.docs51 = load('docs51.json')
        self.lessons = [core.load_lesson(n) for n in range(1, 5)]
        self.names = {p['n']: p['name'] for p in self.processes}
        for n in (f'5.{i}' for i in range(1, 26)):
            self.names.setdefault(n, route_svg.SHORT[n])
        self.shorts = {n: next((p['short'] for p in self.processes if p['n'] == n), route_svg.SHORT[n]) for n in self.names}
        self.hero, self.geo = route_svg.both(self.names)
        ring = route_svg.svg(route_svg.SLIM, self.names)[0]
        ring = re.sub(r'<title>.*?</title>', '', ring).replace('<a class="st"', '<g class="st done"').replace('</a>', '</g>')
        ring = re.sub(r' href="[^"]*"', '', re.sub(r'<g class="tag".*?</g></g>', '', ring, flags=re.S))
        ring = ring.replace('</svg>', '<text class="cov-n" x="180" y="262">25</text><text class="cov-t" x="180" y="296">процессов</text><text class="cov-t" x="180" y="318">ГОСТ Р 56939-2024</text></svg>')
        self.cover_art = ring.replace('route-svg route-slim', 'cover-ring').replace('role="group"', 'aria-hidden="true"')
        self.images = {}
        self.count = 0
        self.drawn = set()
        self.handouts = coming or handouts(draft)
        self.verify()
        self.qa, self.norms = prompter_all.load_extra(self.lessons, self.sources)          # после занятий: при ошибке в занятии причина в нём, а не в вопросах

    def lack(self, what):
        if what not in self.missing and what not in {f'нет файла {f}' for f in self.coming}:
            self.missing.append(what)

    def verify(self):
        """Данные целы: сколько чего должно быть и на что они ссылаются."""
        wants = [(len(self.processes), 25, 'процессов'), (len(self.matrix['requirements']), 118, 'требований'), (len(self.selfcheck), 30, 'вопросов самопроверки'), (len(self.docs51), 51, 'документов подборки')]
        for got, want, what in wants:
            if got != want:
                raise BuildError(f'{what}: {got}, а нужно {want}')
        main = {p: [x['id'] for x in self.route['route'] if p in x['main']] for p in self.names}
        for p, ids in main.items():
            if len(ids) != 1:
                raise BuildError(f'route.json: у процесса {p} главных событий {len(ids)}, а нужно одно')
        known = {p['n'] for p in self.processes}
        reqs = [r['req'] for r in self.matrix['requirements']]
        for r in reqs:
            m = re.fullmatch(r'(5\.[1-9][0-9]*)\.2\.[1-9][0-9]*', r)
            if not m or m.group(1) not in known:
                raise BuildError(f'matrix.json: номер требования {r}, а нужен вид 5.N.2.M с номером процесса из processes.json')
        for x in self.selfcheck:
            if type(x['id']) is not int:
                raise BuildError(f'selfcheck.json: номер вопроса {x["id"]!r} – не целое число')
            if type(x['dir']) is not int or x['dir'] not in range(1, len(tables.DIRS) + 1):
                raise BuildError(f'selfcheck.json: у вопроса {x["id"]} направление {x["dir"]}, а нужно от 1 до {len(tables.DIRS)}')
        own = [(f'lesson-{n}.json: id слайдов', [s['id'] for s in x['slides']]) for n, x in enumerate(self.lessons, 1)]
        for what, items in (('matrix.json: номера требований', reqs), ('selfcheck.json: номера вопросов', [x['id'] for x in self.selfcheck]), *own):
            if repeated(items):
                raise BuildError(f'{what} повторяются: {", ".join(repeated(items))}')
        for n, x in enumerate(self.lessons, 1):
            if 'kit' not in x:
                raise BuildError(f'lesson-{n}.json: нет раздаток: нужен kit – непустой список записей')
            prompter_all.check_kit(x, self.handouts)
            lost = [a for k in x['kit'] for a in k['answers'] if a not in own[n - 1][1]]
            if lost:
                raise BuildError(f'lesson-{n}.json: ответы к заданиям ссылаются на слайды, которых нет: {", ".join(lost)}')

    def process_example(self, n):
        x = next(x for x in self.route['route'] if n in x['main'])
        return ('день ' + x['day'] if x['day'][0].isdigit() else x['day'], x['s'])

    def scheme_files(self, name, where):
        if name not in SCHEMES:
            raise BuildError(f'{where}: схемы «{name}» нет в списке')
        base = SRC / 'schemes'
        self.drawn.add(name)
        if not all((base / f'{name}{s}').exists() for s in ('.svg', '.json')):
            raise BuildError(f'{where}: нет файлов схемы {name}')
        info = core.read_json(base / f'{name}.json')
        for key, tail in (('wide', ''), ('slim', '-m'), ('show', '-s')):
            f = base / f'{name}{tail}.svg'
            info[key] = schemes.clean(core.read_text(f), name + tail) if f.exists() else None
        if info['show'] and schemes.size(info['wide'])[0] < NARROW:          # схема-столбик: на широком экране берётся вариант для слайда
            info['slim'], info['wide'] = info['slim'] or info['wide'], info['show']
        return info

    def draw(self, svg, label=None, cls='sc', crop=False):
        self.count += 1
        return schemes.inline(svg, f's{self.count}', label, cls, crop)

    def scheme(self, name, where):
        info = self.scheme_files(name, where)
        art = self.draw(info['wide'], info['alt'], 'sc wide' if info['slim'] else 'sc')
        if info['slim']:
            art += self.draw(info['slim'], info['alt'], 'sc slim')
        words = ''.join(f'<p>{e(p)}</p>' for p in info['text'])
        return (f'<figure class="scheme" id="scheme-{name}"><div class="plate-img">{art}</div>'
                f'<figcaption>{e(info["title"])}</figcaption><div class="scheme-more"><button type="button" class="btn small" data-zoom>Крупно</button><details class="more"><summary>То же словами</summary>{words}</details></div></figure>')

    def slide_scheme(self, name):
        info = self.scheme_files(name, 'слайд')
        return self.draw(info['show'] or info['wide'], info['alt'], 'sc', crop=True)

    def table(self, name, page):
        return tables.make(self, name, page)


def day_text(day):
    return 'день ' + day if day[0].isdigit() else {'до начала': 'до начала', 'отдельно': 'отдельно'}.get(day, day)


def hero(ctx, meta):
    steps = [dict(id=x['id'], when=day_text(x['day']), p=x['p'], title=x['title'], s=nbsp(x['s']), kind=x['kind'], label=core.KINDS[x['kind']], **({'bad': 1} if x['id'] in BAD else {}))
             for x in ctx.route['route'] if x['track'] == 'процессы']
    geo = {}
    for k, g in ctx.geo.items():
        ring = sorted((p for p, q in g['stations'].items() if q['side'] in ('hub', 'right', 'left')), key=lambda p: g['stations'][p]['s'])
        geo[k] = dict(g, order=ring)
    still = next(i for i, x in enumerate(steps) if x['id'] == 'accept')
    data = core.pack(dict(base='processes.html', names=ctx.shorts, steps=steps, geo=geo, still=still), 'route.json')
    s = steps[still]
    links = ' '.join(f'<a href="processes.html#{tables.anchor(p)}">{p}</a>' for p in s['p'])
    done = {p for x in steps[:still + 1] for p in x['p']}
    picture = re.sub(r'<a class="st" data-p="([\d.]+)"', lambda m: f'<a class="st{" done" if m.group(1) in done else ""}{" cur" if m.group(1) in s["p"] else ""}" data-p="{m.group(1)}"', ctx.hero)
    return f'''<header class="hero"><div class="wrap">
<div class="hero-text">
<p style="margin:0 0 14px"><a class="brand-back" href="https://pikov.expert/ru/">Все материалы</a></p>
<dl class="form"><div><dt>что проверяют</dt><dd>процессы</dd></div><div><dt>порядок</dt><dd>приказ № 240</dd></div><div><dt>требования</dt><dd>ГОСТ Р 56939-2024</dd></div><div><dt>сертификат</dt><dd>до 5 лет</dd></div></dl>
<h1>{e(meta['h1'])}</h1>
<p class="lead">{e(meta['lead'])}</p>
<div class="btns"><a class="btn main" href="path.html">Готовлю организацию</a><a class="btn" href="lessons.html">Провожу или прохожу занятие</a></div>
<p class="by">Виталий Пиков, преподаватель и практик безопасной разработки</p>
</div>
<div class="route" role="region" aria-label="Живая картинка: запрос № 142 проходит 25 процессов"><div class="route-box">
{picture}
<div class="route-card"><div class="rc-top"><span class="rc-day">{e(s['when'])}</span><span>запрос № 142</span></div>
<p class="rc-proc">{links}</p><h2 class="rc-title">{e(s['title'])}</h2><p class="rc-text">{e(s['s'])}</p>
<p class="rc-kind">{e(s['label'])}</p><div class="rc-bar"></div>
<div class="rc-ctl"><button class="rc-prev" type="button" aria-label="Предыдущий шаг"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11 2 4 8l7 6z"/></svg></button><button class="rc-play" type="button" aria-pressed="false" aria-label="Остановить движение"><svg class="i-stop" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg><svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2l10 6-10 6z"/></svg></button><button class="rc-next" type="button" aria-label="Следующий шаг"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2l7 6-7 6z"/></svg></button><span class="rc-pos"></span></div></div></div>
<p class="route-note">{nbsp('Учебный пример: продукт, номера и дни выдуманы. Станция – это процесс ГОСТ Р 56939-2024, по ней можно перейти к описанию.')}</p>
</div>
</div></header>
<script type="application/json" id="route-data">{data}</script>'''


def timetable(ctx):
    rows = ''
    for x in ctx.lessons:
        a, b = TIMES[x['n']]
        rows += (f'<li data-from="{a}" data-to="{b}"><time>{a}–{b}</time><div class="what"><h3><a href="lesson-{x["n"]}.html">Занятие {x["n"]}. {e(x["title"])}</a></h3><p>{e(x["kind"])}, {x["min"]} минут. {e(x["goal"][0].upper() + x["goal"][1:])}</p></div>'
                 f'<a class="btn go" href="slides-{x["n"]}.html">Слайды</a></li>')
    return ('<div class="live-head" hidden><span class="live-clock"></span><span class="live-day-bar" aria-hidden="true"></span></div>'
            f'<ol class="timetable" data-live>{rows}</ol><p class="kind">Время московское. Обед с 12:40 до 13:30.</p>')


ICONS = {k: f'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="{d}"/></svg>' for k, d in {
    'prev': 'M15 5l-7 7 7 7', 'next': 'M9 5l7 7-7 7', 'full': 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', 'grid': 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', 'window': 'M4 6h11v11H4zM9 6V3h12v12h-6'}.items()}


def viewer(lesson, ctx, solo=False):
    first, seen = [], set()
    for i, s in enumerate(lesson['slides'], 1):
        if s['b'] not in seen:
            seen.add(s['b'])
            first.append((i, next(b['t'] for b in lesson['plan'] if b['id'] == s['b'])))
    opts = ''.join(f'<option value="{i}">{escape(t, quote=False)}</option>' for i, t in first)
    b = lambda a, t, extra='': f'<button type="button" data-act="{a}" aria-label="{t}" title="{t}"{extra}>{ICONS[a]}</button>'
    n = lesson['n']
    side = f'<a class="btn" href="lesson-{n}.html">К занятию</a>' if solo else b('window', 'Открыть слайды в отдельном окне')
    return (f'<div class="deck{" solo" if solo else ""}" data-deck="slides-{n}.html" role="group" aria-label="Слайды занятия {n}"><div class="stage" tabindex="0"><div class="mat">{slides.deck(lesson, ctx)}</div></div>'
            f'<div class="d-bar">{b("prev", "Предыдущий слайд")}<span class="d-pos" aria-live="polite">1 / {len(lesson["slides"])}</span>{b("next", "Следующий слайд")}<label class="unseen" for="part-{n}">Часть занятия</label><select id="part-{n}">{opts}</select><span class="d-gap"></span>'
            f'{b("grid", "Все слайды", " aria-pressed=" + chr(34) + "false" + chr(34))}{b("full", "Во весь экран", " aria-pressed=" + chr(34) + "false" + chr(34))}{side}</div></div>')


def said(s):
    """Речь к слайду; пояснения к схеме на самом слайде не печатаются и переходят сюда подсказкой."""
    notes = s.get('notes', []) if s['kind'] == 'scheme' else []
    return s['say'] + (['[На схеме показать. ' + ' '.join(n.rstrip('.') + '.' for n in notes) + ']'] if notes else [])


def say_html(s):
    out = ''
    for t in s['say']:
        m = re.fullmatch(r'\[(.*)\]', t, re.S)
        if not m:
            out += f'<p>{e(t)}</p>'
    if s['kind'] == 'scheme' and s.get('notes'):
        out += '<ul>' + ''.join(f'<li>{e(n)}</li>' for n in s['notes']) + '</ul>'
    return out


def lesson_page(lesson, ctx, stamp):
    n, S = lesson['n'], ctx.sources
    meta = {'title': f'Занятие {n}. {lesson["title"]} – сертификация процессов безопасной разработки', 'h1': f'Занятие {n}. {lesson["title"]}', 'lead': lesson['goal'][0].upper() + lesson['goal'][1:],
            'desc': f'{lesson["kind"]}, {lesson["min"]} минут: слайды, рассказ к каждому слайду, задания и ответы. Сертификация процессов по приказу ФСТЭК России № 240.'}
    says = ''.join(f'<div class="say-box" data-say="{i}"{"" if i == 1 else " hidden"}><h3>{e(s["title"])}</h3>{say_html(s)}</div>' for i, s in enumerate(lesson['slides'], 1))
    at, rows = {}, ''
    for i, s in enumerate(lesson['slides'], 1):
        at.setdefault(s['b'], i)
    for b in lesson['plan']:
        rows += f'<li><b>{b["min"]} мин</b><span>{e(b["t"])}</span><a href="#slide-{at[b["id"]]}">слайд {at[b["id"]]}</a></li>'
    ids = {s['id']: (i, s) for i, s in enumerate(lesson['slides'], 1)}
    tasks = ''
    for k in lesson.get('kit', []):
        names = ', '.join(k.get('tasks', []))
        ans = ''.join(f'<li><a href="#slide-{ids[a][0]}">Слайд {ids[a][0]}. {e(ids[a][1]["title"])}</a></li>' for a in k.get('answers', []))
        page = f', с. {e(k["pages"])}' if k['pages'] else ''
        tasks += f'<article class="card"><h3>{e(names) if names else "Материал к занятию"}</h3><p>{e(k["input"])}</p><p><a href="{escape(k["file"], quote=True)}">{e(file_title(k["file"]))}</a>{page}</p>{f"<details><summary>Где разобран ответ</summary><ul>{ans}</ul></details>" if ans else ""}</article>'
    refs = lambda r: f' <span class="refs">({S.many(r, "занятие " + str(n))})</span>' if r else ''
    qs = ''.join(f'<details class="qa"><summary>{e(x["q"])}</summary><p>{e(x["a"])}{refs(x.get("ref"))}</p></details>' for x in lesson.get('questions', []))
    act = lesson['action']
    body = f'''<section id="slides"><h2>Слайды и рассказ</h2>
{viewer(lesson, ctx)}
{says}</section>
<section id="goal"><h2>Чему вы научитесь</h2>
<dl><dt>После занятия вы сами</dt><dd>{e(act['t'])}</dd><dt>Как понять, что получилось</dt><dd>{e(act['check'])}</dd><dt>Что нужно заранее</dt><dd>{e(lesson['need'])}</dd></dl></section>
<section id="plan"><h2>План на {lesson['min']} минут</h2><ol class="blocks">{rows}</ol></section>
<section id="practice"><h2>Задания и материалы</h2><div class="cards">{tasks}</div></section>
<section id="questions"><h2>Вопросы после занятия</h2>{qs}</section>
<section id="files"><h2>Скачать</h2><div class="btns"><a class="btn" href="files/slides-{n}.pdf">Слайды, PDF</a><a class="btn" href="files/workbook.docx">Рабочая тетрадь, DOCX</a><a class="btn" href="files/student.zip">Всё для слушателя, ZIP</a></div></section>'''
    page = Page(ctx, f'lesson-{n}')
    html, toc = page.build(body)
    deck_css = f'<link rel="stylesheet" href="assets/deck.css{stamp}">\n'
    return shell(meta, f'lesson-{n}', html, toc, scripts=['deck.js'], stamp=stamp, extra=deck_css)


def file_title(path):
    names = {'prompter-all': 'Общий суфлёр', 'workbook': 'Рабочая тетрадь', 'blanks': 'Бланки', 'processes': 'Рабочая таблица', 'selfcheck': 'Самопроверка', 'teacher-plan': 'План занятий', 'student': 'Всё для слушателя', 'teacher': 'Всё для преподавателя'}
    p = Path(path)
    title = names.get(p.stem) or re.sub(r'(slides|lesson|prompter)-(\d)', lambda m: {'slides': 'Слайды занятия ', 'lesson': 'Презентация занятия ', 'prompter': 'Суфлёр занятия '}[m.group(1)] + m.group(2), p.stem)
    return f'{title}, {core.MIME.get(p.suffix, p.suffix[1:].upper())}'


def slides_page(lesson, ctx, stamp):
    n = lesson['n']
    meta = {'title': f'Слайды занятия {n}. {lesson["title"]}', 'desc': f'Слайды занятия {n} о сертификации процессов безопасной разработки для показа на экране.'}
    extra = f'<link rel="stylesheet" href="assets/deck.css{stamp}">\n'
    return f'''{head(meta, f'slides-{n}', noindex=True, extra=extra, stamp=stamp)}
<body class="solo-page">
<h1 class="unseen">{escape(meta['title'], quote=False)}</h1>
{viewer(lesson, ctx, solo=True)}
<script src="assets/deck.js{stamp}" defer></script>
</body>
</html>
'''


def around(ctx, stamp, offline, slug, title, desc, name, html):
    """Шапка и сценарий суфлёра, name – имя его стилей и сценария. Без сети всё нужное лежит в самом файле, на сайте – рядом."""
    if not offline:
        extra = f'<link rel="stylesheet" href="assets/deck.css{stamp}">\n<link rel="stylesheet" href="assets/{name}.css{stamp}">\n'
        return head({'title': title, 'desc': desc}, slug, noindex=True, extra=extra, stamp=stamp), f'<script src="assets/{name}.js{stamp}" defer></script>', html
    css = ''.join(core.read_text(ROOT / 'assets' / f) for f in ('site.css', 'deck.css', f'{name}.css'))
    for f in ('golos-text', 'jetbrains-mono-400', 'jetbrains-mono-700'):
        css = css.replace(f"url('fonts/{f}.woff2')", 'url(data:font/woff2;base64,' + base64.b64encode((ROOT / 'assets/fonts' / f'{f}.woff2').read_bytes()).decode() + ')')
    for path, data_svg in sorted(ctx.images.items()):
        html = html.replace(f'src="{path}"', 'src="data:image/svg+xml;base64,' + base64.b64encode(data_svg).decode() + '"')
    top = (f'<!DOCTYPE html>\n<html lang="ru">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="robots" content="noindex, nofollow">\n<script>{core.THEME}</script>\n'
           f'<title>{escape(title, quote=False)}</title>\n<meta name="author" content="Виталий Александрович Пиков">\n<link rel="icon" href="{core.ICON}">\n<style>{css}</style>\n</head>')
    return top, f'<script>{core.read_text(ROOT / f"assets/{name}.js")}</script>', html


def prompter(lesson, ctx, stamp, offline=False):
    n = lesson['n']
    blocks = {b['id']: b['t'] for b in lesson['plan']}
    talk = dict(n=n, title=lesson['title'], slides=[dict(title=nbsp(s['title']), min=s['min'], block=blocks[s['b']], say=[nbsp(t) for t in said(s)], qa=[dict(q=nbsp(x['q']), a=nbsp(x['a'])) for x in s.get('qa', [])], warn=nbsp(s.get('warn') or '')) for s in lesson['slides']])
    data = core.pack(talk, f'lesson-{n}.json')
    items, last = '', None
    for i, s in enumerate(lesson['slides']):
        if s['b'] != last:
            items += f'<li class="b">{escape(blocks[s["b"]], quote=False)}</li>'
            last = s['b']
        items += f'<li data-i="{i}"><button type="button"><i>{i + 1}</i><span>{e(s["title"])}</span><i>{str(s["min"]).replace(".", ",")}</i></button></li>'
    title = f'Суфлёр занятия {n}. {lesson["title"]}'
    deck_html = slides.deck(lesson, ctx)
    top, js, deck_html = around(ctx, stamp, offline, f'prompter-{n}', title, f'Речь к слайдам занятия {n}, часы и окно слайдов для слушателей.', 'prompter', deck_html)
    home = f'<a href="{core.HOST}teacher.html" aria-label="Страница преподавателя на сайте" title="Страница преподавателя на сайте">⌂</a>' if offline else '<a href="teacher.html" aria-label="Страница преподавателя" title="Страница преподавателя">⌂</a>'
    return f'''{top}
<body class="prompt">
<div class="p-bar">{home}<button type="button" data-act="list" aria-expanded="false" aria-label="Список слайдов">☰</button><div class="clock"><b>0:00</b><span>время не идёт</span></div><button type="button" class="go" data-act="time">Старт</button><button type="button" data-act="zero" aria-label="Сбросить время" title="Сбросить время">0</button><span class="sp"></span><button type="button" data-act="screen" title="Слушатели видят только слайды, речь остаётся здесь">Окно для слушателей</button><button type="button" data-act="only" aria-pressed="false">Только речь</button><button type="button" data-act="less" aria-label="Мельче">А−</button><button type="button" data-act="more" aria-label="Крупнее">А+</button><button type="button" data-act="prev" aria-label="Предыдущий слайд">‹</button><span class="p-pos"></span><button type="button" data-act="next" aria-label="Следующий слайд">›</button><button type="button" data-act="theme" aria-label="Сменить тему">◐</button></div>
<div class="p-list" hidden><label class="unseen" for="p-find">Поиск по слайдам и речи</label><input type="search" id="p-find" placeholder="Поиск по слайдам и речи"><ol>{items}</ol></div>
<main class="p-main"><div class="p-head"><h1></h1><p></p></div>
<div class="p-left"><div class="thumb">{deck_html}</div><p class="p-help note advice" hidden>Браузер не открыл второе окно. Разрешите всплывающие окна для этой страницы и нажмите ещё раз.</p><details class="p-qa" open><summary>Если спросят</summary><div></div></details><details class="p-no no" open><summary>Чего не говорить</summary><div></div></details></div>
<div class="p-say" aria-live="polite"></div></main>
<div class="p-next"></div><div class="screen"><div class="mat"></div></div>
<script type="application/json" id="talk">{data}</script>
{js}
</body>
</html>
'''


def common_prompter(ctx, stamp, offline=False):
    """Общий суфлёр: все слайды, вопросы, нормы, план дня и материалы на одной странице."""
    html = prompter_all.body(ctx, TIMES, said, file_title, offline)
    top, js, html = around(ctx, stamp, offline, 'prompter-all', 'Общий суфлёр на все занятия', 'Все слайды с речью, вопросы с ответами, выписки из норм, план дня и материалы занятий.', 'prompter-all', html)
    return f'''{top}
<body class="all">
{html}
{js}
</body>
</html>
'''


def stamp_of():
    h = hashlib.sha256()
    for f in sorted((ROOT / 'assets').glob('*.*')):
        if f.suffix in ('.css', '.js'):
            h.update(f.name.encode() + f.read_bytes().replace(b'\r\n', b'\n'))
    return '?v=' + h.hexdigest()[:8]


def assemble(ctx):
    out, stamp = {}, stamp_of()
    for slug in PAGES:
        src = SRC / 'pages' / f'{slug}.html'
        if not src.exists():
            raise BuildError(f'нет _src/pages/{slug}.html')
        meta, text = read_fragment(src)
        doc = soup_of(text)
        if slug == 'lessons':
            place = doc.find('section', id='schedule')
            if place is None:
                raise BuildError(f'{src}: нет раздела id="schedule" для расписания')
            place.append(soup_of(timetable(ctx)))
        if slug == 'teacher':
            place = doc.find('section', id='common')
            if place is None or place.find('p') is None:
                raise BuildError(f'{src}: нет раздела id="common" с абзацем для кнопок общего суфлёра')
            place.find('p').insert_after(soup_of(f'<div class="btns"><a class="btn main" href="prompter-all.html">Открыть</a><a class="btn" href="files/prompter-all.html" download>Скачать, работает без сети<small>HTML, {SIZE}</small></a></div>'))
        page = Page(ctx, slug)
        html, toc = page.build(str(doc))
        extra = ''
        if slug == 'index':
            table = core.pack(OLD, 'build.py, OLD')
            extra = f'<script>(function(){{var o={table},h=location.hash.slice(1);if(Object.prototype.hasOwnProperty.call(o,h))location.replace(o[h])}})();</script>\n'
        out[f'{slug}.html'] = shell(meta, slug, html, toc if slug != 'index' else None, hero=hero(ctx, meta) if slug == 'index' else None, scripts=SCRIPTS.get(slug, []), noindex=slug in HIDDEN, stamp=stamp, extra=extra)
    try:
        out['index.html'] = related_materials.apply(out['index.html'], 'fstec-sdlc/index.html')
    except related_materials.RelatedError as error:
        raise BuildError(str(error)) from error
    for x in ctx.lessons:
        n = x['n']
        out[f'lesson-{n}.html'] = lesson_page(x, ctx, stamp)
        out[f'slides-{n}.html'] = slides_page(x, ctx, stamp)
        out[f'prompter-{n}.html'] = prompter(x, ctx, stamp)
        out[f'files/prompter-{n}.html'] = prompter(x, ctx, stamp, offline=True)
    want = {f'{p}.html' for p in PAGES} | {f'{k}-{n}.html' for k in ('lesson', 'slides', 'prompter', 'files/prompter') for n in range(1, 5)}
    if set(out) != want:
        raise BuildError(f'страниц {len(out)}, а нужно {len(want)}; расходятся: {", ".join(sorted(set(out) ^ want))}')
    out['prompter-all.html'] = common_prompter(ctx, stamp)
    out['files/prompter-all.html'] = common_prompter(ctx, stamp, offline=True)
    out['teacher.html'] = out['teacher.html'].replace(SIZE, size_text(len(out['files/prompter-all.html'].encode('utf-8'))))       # размер из этой же сборки, а не с диска
    done = {k: v.encode('utf-8') for k, v in out.items()}
    done.update(ctx.images)
    return done


COUNTER = set(re.findall(r'https://[^"\']+', core.COUNTER))          # единственное, что страница берёт не с сайта
SRCSET = re.compile(r'([^\s,](?:\S*[^\s,])?)(?:\s+[\d.]+[wxh])?\s*(?:,|$)')


def css_urls(css):
    return re.findall(r'(?i)url\(\s*["\']?([^"\')]*)', css) + re.findall(r'(?i)@import\s*["\']([^"\']*)', css)


def resources(doc):
    """Адреса всего, что страница загружает сама: сценарии, стили, шрифты, картинки, рамки, видео."""
    for t in doc.find_all(True):
        if t.name != 'a' and t.get('rel') != ['canonical']:
            yield from (t[k] for k in ('src', 'href', 'xlink:href', 'poster', 'data') if t.has_attr(k))
        if t.has_attr('srcset'):
            yield from SRCSET.findall(t['srcset']) or ['']
        yield from css_urls(t.get('style', '') + (t.get_text() if t.name == 'style' else ''))


def place(name, url):
    """Куда ведёт местный адрес со страницы name: файл от корня сайта и якорь."""
    path, _, frag = url.partition('#')
    path = unquote(path.split('?')[0])
    return os.path.normpath(os.path.join(os.path.dirname(name), path)).replace('\\', '/') if path else name, unquote(frag)


def is_page(full):
    return full.lower().endswith(('.html', '.htm'))


def on_disk(full):
    """Готовый файл сайта, имя совпадает до регистра букв: Windows откроет и другое, а хостинг – нет. Страницы сюда не относятся: на диске может лежать старая, её адрес уже не существует."""
    if re.match(r'\.\.(/|$)|/|\w+:', full) or is_page(full):
        return False
    path = ROOT / full
    return path.is_file() and str(path.resolve()) == str(ROOT.resolve() / full)


def check_links(ctx, out):
    """Каждая ссылка ведёт на существующий файл и якорь, ресурсы только свои; от разметки авторов ничего не осталось."""
    problems, ids, docs, shown = [], {}, {}, {}
    keys = re.compile(r'(?<![\w/#.-])(?:' + '|'.join(sorted(map(re.escape, ctx.sources.items), key=len, reverse=True)) + r')(?![\w-])')
    for name, data in out.items():
        if name.endswith('.html'):
            docs[name] = soup_of(data.decode('utf-8'))
            ids[name] = Counter(t['id'] for t in docs[name].find_all(id=True))
            shown[name] = len(docs[name].select('[data-deck] .slide'))
            twice = repeated(ids[name])
            if twice:
                problems.append(f'{name}: повторяется id {", ".join(twice)}')

    def wrong(full, frag):
        if full not in out and not on_disk(full):
            return 'такого файла нет' if not is_page(full) else 'такой страницы в сборке нет'
        slide = re.fullmatch('slide-([0-9]+)', frag)
        if slide and full in docs:
            return None if 1 <= int(slide.group(1)) <= shown[full] else f'слайдов на этой странице {shown[full]}'
        return 'якоря нет' if frag and full in docs and frag not in ids[full] else None

    def own(name, url):
        """Ресурс: встроенный, счётчик или файл сайта."""
        if not re.match('data:', url, re.I) and url not in COUNTER:
            why = 'пустой адрес' if not url.strip() else 'адрес не на этом сайте' if re.match(r'//|[a-z][a-z\d+.-]*:', url, re.I) else wrong(*place(name, url))
            if why:
                problems.append(f'{name}: ресурс {url[:120]!r}: {why}')
    for name, doc in docs.items():
        raw = out[name].decode('utf-8')
        for m in keys.finditer(re.sub(r'(?s)<(script|style)\b.*?</\1>|<[^>]+>', ' ', raw)):
            problems.append(f'{name}: читателю видно служебное обозначение источника {m.group(0)!r}')
        for m in LEFT.finditer(raw):
            problems.append(f'{name}: осталась разметка автора: {raw[m.start():m.start() + 60]!r}')
        for t in doc.find_all('a'):
            url = t.get('href') or ''
            if re.match('(https?|mailto):', url, re.I):
                continue
            full, frag = place(name, url)
            if not url.split('?')[0].strip('# '):
                problems.append(f'{name}: ссылка без адреса: {str(t)[:120]}')
            elif full.startswith('files/') and not is_page(full) and not (ROOT / full).exists():
                ctx.lack(f'нет файла {full}')
            elif why := wrong(full, frag):
                problems.append(f'{name}: ссылка на {url}: {why}')
        for url in resources(doc):
            own(name, url)
    for sheet in sorted((ROOT / 'assets').glob('*.css')):
        for url in css_urls(core.read_text(sheet)):
            own(f'assets/{sheet.name}', url)
    return problems


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f'{path.name}.{os.getpid()}.tmp')
    try:
        tmp.write_bytes(data)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def deliver(ctx, check):
    out = assemble(ctx)
    problems = check_links(ctx, out)
    trial = prompter_all.trial(ctx)
    if trial and not ctx.draft:
        problems.append(f'в qa.json и norms.json пробных строк {len(trial)}: {", ".join(trial[:8])}. Замените их настоящими; посмотреть страницы с ними можно с --draft')
    for p in problems:
        print('НАРУШЕНИЕ:', p)
    if check:
        for name, data in sorted(out.items()):
            path = ROOT / name
            if not path.exists():
                problems.append(name)
                print(f'НЕТ НА ДИСКЕ: {name}')
            elif path.read_bytes().replace(b'\r\n', b'\n') != data.replace(b'\r\n', b'\n'):
                problems.append(name)
                print(f'РАСХОДИТСЯ: {name}. Запустите python _build/build.py')
    elif ctx.coming:
        pass                                   # --ready только отвечает, на диске всё остаётся как было
    elif problems:
        print('НИЧЕГО НЕ ЗАПИСАНО: сначала исправьте нарушения')
    elif ctx.missing and not ctx.draft:
        print('НИЧЕГО НЕ ЗАПИСАНО: сначала нужны файлы из списка ниже')
    else:
        for name, data in out.items():
            write(ROOT / name, data)
    for m in ctx.missing:
        print('НЕ ХВАТАЕТ:', m)
    if trial and ctx.draft:
        print(f'ВНИМАНИЕ: в qa.json и norms.json пробных строк {len(trial)}, выкладывать рано')
    print(f'страниц {sum(1 for x in out if x.endswith(".html"))}, схем {len(ctx.drawn)}, файлов {len(out)}, {size_text(sum(map(len, out.values())))}; нарушений {len(problems)}, не хватает {len(ctx.missing)}')
    return 1 if problems else 0 if not ctx.missing else 4 if ctx.draft else 3


def main(argv):
    coming = set(argv[1:]) if argv[:1] == ['--ready'] else set()
    if not all(f.startswith('files/') for f in coming) if coming else set(argv) - {'--check', '--draft'}:
        print(__doc__)
        return 2
    try:
        return deliver(Ctx('--draft' in argv, coming), '--check' in argv)
    except BuildError as x:
        print(f'ОШИБКА: {x}')
    except OSError as x:
        print(f'ОШИБКА: {x.filename2 or x.filename or "диск"}: {x.strerror}. Проверьте доступ и место на диске, закройте файл в других программах и повторите сборку')
    return 3


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
