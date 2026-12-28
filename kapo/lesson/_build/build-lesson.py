"""Собирает занятие КАПО: день с расписанием, страницы занятий, слайды и суфлёр.

    python -X utf8 build-lesson.py            собрать и записать
    python -X utf8 build-lesson.py --check    сравнить с диском и со справочником, ничего не менять
    python -X utf8 build-lesson.py --ready    проверить данные, с диском не сравнивать, ничего не менять
    python -X utf8 build-lesson.py --accept   слайды перечитаны: запомнить нынешние редакции заметок

Коды выхода: 0 готово, 1 найдено нарушение или расхождение, 2 неверный вызов, 3 собрать не удалось.
"""
import base64
import hashlib
import importlib.util
import json
import os
import re
import sys
from html import escape, unescape
from itertools import groupby
from pathlib import Path

from bs4 import BeautifulSoup

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]                                                          # папка сайта kapo, занятие лежит в kapo/lesson
BUILD = ROOT / '_build'
sys.path[:0] = [str(HERE), str(BUILD)]
import content
import prompter_all
import schemes                                                                    # schemes, slides, core – движок занятий, файлы без правок
import slide_scheme
import slides
from core import BuildError, nbsp, size_text
from shared import SetupError, load, read, records

OUT, LESSONS, LOCK = 'lesson', HERE.parent / '_src', HERE / 'read-notes.json'
SITE = 'https://kapo.pikov.expert/'
SIZE = '{размер общего суфлёра}'                                                       # подставит assemble: файл собирается позже страницы преподавателя
TIMES = {1: ('09:30', '11:00'), 2: ('11:10', '12:40'), 3: ('13:30', '15:00'), 4: ('15:10', '16:40')}
e = lambda t: escape(nbsp(str(t)), quote=False)


def module(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), BUILD / f'{name}.py')
    found = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(found)
    return found


# --- справочник ------------------------------------------------------------------------------------------------------
PARTS = {'00': 'карта', '01': 'конспект', '02': 'план', '03': 'практика', '04': 'вопросы', '05': 'проект'}
NAMED = {'Лаборатория': '03 Практикум/Лаборатория проверки состава', 'Методика': '05 Нормативка/Методика ФСТЭК России 2026 и состав ППК', 'ГОСТ 56939': '05 Нормативка/ГОСТ Р 56939-2024',
         'Проект КАПО': '05 Нормативка/Проект ГОСТ Р КАПО', 'Поля ППК': '08 Шаблоны/Минимальный набор полей ППК', 'Контракт поставки': '08 Шаблоны/Контракт поставки SBOM от соисполнителя',
         'Неопознанная библиотека': '08 Шаблоны/Порядок работы с неопознанной библиотекой', 'Сравнение': '00 Карты/Сравнение AppSec Solutions и CodeScoring', 'Путеводитель': '00 Карты/Путеводитель по нормативным документам',
         'Почему различаются': '02 Справочник/Почему результаты генерации SBOM различаются', 'AppSec Solutions': '07 AppSec Solutions/00 AppSec Solutions', 'CodeScoring': '07 CodeScoring/00 CodeScoring'}
OUTSIDE = {'Главная': ('_build/home-data.json', '../index.html', 'Главная страница справочника'),
           'Схема приёмки': ('diagrams/supply-acceptance.html', '../diagrams/supply-acceptance.html', 'Схема «Приёмка поставки и возврат поставщику»')}


class Library:
    """Ссылки занятия на справочник: «П02», «М06 практика», короткое имя из NAMED или OUTSIDE, путь заметки; после двоеточия – заголовок раздела."""

    def __init__(self):
        self.sha = {x['path']: x['sha256'] for x in records(BUILD / 'course-sources.json', path=str, sha256=str)}
        self.pages, self.used, self.ids = {}, {}, {}
        for x in records(BUILD / 'library-index.json', path=str, href=str, title=str):
            self.pages[x['path']] = x
            work = re.fullmatch(r'03 Практикум/(П\d\d)\. .*\.md', x['path'])
            part = re.fullmatch(r'01 Курс/(М\d\d) [^/]+/(\d\d) [^/]+\.md', x['path'])
            key = work and work[1] or part and f'{part[1]} {PARTS[part[2]]}'
            if key:
                self.pages[key] = x
        for key, path in NAMED.items():
            if f'{path}.md' not in self.pages:
                raise BuildError(f'короткое имя «{key}»: страницы {path}.md нет в справочнике. Поправьте NAMED в build-lesson.py')
            self.pages[key] = self.pages[f'{path}.md']
        for key, (path, href, title) in OUTSIDE.items():                              # страницы вне library: следим за их исходником так же, как за заметкой
            self.pages[key] = {'path': path, 'href': href, 'title': title, 'outside': True}
            self.sha[path] = hashlib.sha256(read(ROOT / path).encode()).hexdigest()

    def get(self, key, where):
        x = self.pages.get(key) or self.pages.get(key + '.md')
        if x is None:
            raise BuildError(f'{where}: страницы «{key}» нет в справочнике. Проверьте имя по library-index.json')
        self.used.setdefault(x['path'], set()).add(where)
        return x

    def text(self, key, where):
        x = self.get(key, where)
        if x.get('outside'):
            raise BuildError(f'{where}: «{key}» – не заметка, фрагмента кода и схемы mermaid в ней нет')
        return read(BUILD / 'course-source' / x['path'])

    def href(self, ref, where):
        key, _, head = ref.partition(':')
        x = self.get(key, where)
        if x.get('outside'):
            if head:
                raise BuildError(f'{where}: у «{key}» разделов нет, уберите «:{head}»')
            return x['href']
        if not head:
            return f'../library/{x["href"]}'
        if x['href'] not in self.ids:
            page = read(ROOT / 'library' / x['href'])
            self.ids[x['href']] = {unescape(re.sub('<[^>]+>', '', t)).strip(): i for i, t in re.findall(r'<h[234][^>]* id="([^"]+)"[^>]*>(.*?)</h[234]>', page, re.S)}
        if head not in self.ids[x['href']]:
            raise BuildError(f'{where}: на странице «{x["title"]}» нет раздела «{head}». Есть: {"; ".join(self.ids[x["href"]])}')
        return f'../library/{x["href"]}#{self.ids[x["href"]][head]}'

    def line(self, refs, where):
        """Строка внизу слайда – её вызывает движок."""
        names = []
        for ref in refs:
            key = ref.partition(':')[0]
            self.href(ref, where)
            names.append(key if len(key) < 14 else self.get(key, where)['title'])
        return 'Справочник: ' + ', '.join(dict.fromkeys(names)) if names else ''

    def links(self, refs, where):
        return '; '.join(f'<a href="{self.href(r, where)}">{e(self.get(r.partition(":")[0], where)["title"])}{", «" + e(r.partition(":")[2]) + "»" if ":" in r else ""}</a>' for r in refs)

    def changed(self):
        """Заметки, которые после чтения автором изменились: какие слайды перечитать."""
        kept = load(LOCK) if LOCK.exists() else {}
        now = {p: self.sha[p] for p in sorted(self.used)}
        return now, [f'{p}: заметка справочника {"изменилась" if p in kept else "ещё не отмечена прочитанной"} – перечитать: {", ".join(sorted(self.used[p]))}' for p in now if kept.get(p) != now[p]]



# --- дополнение к движку: слайд с кодом -----------------------------------------------------------------
def lines_of(row, width):
    """Сколько строк займёт строка кода, если её переносить только по пробелам. Слово длиннее строки рвётся."""
    count, at = 1, 0
    for word in re.findall(r'\s*\S+', row):
        if at and at + len(word) > width:
            count, at, word = count + 1, 0, word.lstrip()
        at += len(word)
        count, at = count + (at - 1) // width, (at - 1) % width + 1
    return count


def code_row(row, width):
    """Длинная строка переносится по пробелам: браузер иначе рвёт её после дефиса, и ключ команды читается как два."""
    if len(row) <= width:
        return escape(row, quote=False)
    return ''.join(f'<span class="nw">{escape(x, quote=False)}</span>' if '-' in x and len(x) <= width else escape(x, quote=False) for x in re.split(r'(\s+)', row))


def code_body(s, ctx, lesson, less=0):
    """Фрагмент из заметки – дословно: каждый кусок между строками «…» ищется в исходнике."""
    where = f'занятие {lesson["n"]}, слайд {s["id"]}'
    source = ctx.sources.text(s['from'], where)
    for piece in re.split(r'(?m)^\s*…\s*$\n?', s['code']):
        if not piece.strip() or piece.strip('\n') not in source:
            raise BuildError(f'{where}: этого фрагмента нет в заметке «{s["from"]}»: {piece.strip()[:70]!r}. Скопируйте его из справочника')
    rows = s['code'].rstrip('\n').split('\n')
    room = 470 - less - 46 * (slides.lines(s['title'], 42, 1120, True) - 1) - (26 + slides.lines(s['note'], 23, 1056) * 32 if s.get('note') else 0)      # те же поправки, что у движка для таблиц и ответов
    size = next((z for z in (25, 22, 20, 18, 16.5) if sum(lines_of(r, int(1096 / z / slides.MONO)) for r in rows) * z * 1.42 + 44 <= room), None)
    if size is None:
        raise BuildError(f'{where}: {len(rows)} строк кода не помещаются на слайд. Сократите фрагмент или разделите слайд')
    text = [code_row(r, int(1096 / size / slides.MONO)) for r in rows]
    lines = '\n'.join(f'<span class="hot-l">{t}</span>' if i in s.get('mark', []) else t for i, t in enumerate(text, 1))
    note = f'<p class="end">{e(s["note"])}</p>' if s.get('note') else ''
    return f'<h2>{e(s["title"])}</h2><pre class="cd" style="--fs-code:{size}px">{lines}</pre>{note}'


plain_body = slides.body
def whole_keys(html):
    """Ключ команды в тексте слайда («spdx-json=файл») переносится целиком, а не по дефису."""
    return re.sub(r'(?<=[\s>])([\w./]+-[\w./-]*=[\w./-]+)(?=[\s<,;])', r'<span class="nw">\1</span>', html)


slides.body = lambda s, ctx, lesson, less=0: code_body(s, ctx, lesson, less) if s['kind'] == 'code' else whole_keys(plain_body(s, ctx, lesson, less))


def fonts():
    """Manrope разрезан на кириллицу и латиницу, движок меряет ширину по одному файлу: таблицы складываются."""
    slides.FONT = 'Manrope'
    a, b = (schemes.advances(ROOT / f'assets/fonts/manrope-{x}.woff2') for x in ('latin', 'cyrillic'))
    schemes._font['Manrope'] = ({**a[0], **b[0]}, .6)


class Ctx:
    """Всё, что движок слайдов спрашивает у сайта: источники, схемы, обложка."""

    def __init__(self):
        self.sources, self.count = Library(), 0
        parts = {1: 'hot', 2: 'hot', 9: 'unk', 10: 'lic', **{n: 'part' for n in (3, 4, 5, 6, 7, 8)}}
        self.cover_art = re.sub(r' id="unit"| role="img"| aria-labelledby="unit-t"|<title.*?</title>', '', module('hero_svg').draw(parts)).replace('<svg', '<svg class="cover-ring" aria-hidden="true"', 1)
        files = sorted((LESSONS / 'lessons').glob('lesson-*.json'))
        self.lessons, self.day = [load(p) for p in files], load(LESSONS / 'day.json')
        self.shape = [f for p, x in zip(files, self.lessons) for f in content.shape(x, p.name) or part_faults(x)]
        if not self.lessons:
            raise BuildError(f'{LESSONS / "lessons"}: нет ни одного файла lesson-N.json')

    def art(self, name, where):
        """Рисунок схемы; надписи внутри него проходят ту же проверку слов, что и текст слайда."""
        info, svg = self.drawing(name, where)
        said = [info['title'], info['alt'], *(unescape(x) for x in re.findall(r'<text[^>]*>(.*?)</text>', svg, re.S))]
        for t in (*said, ' '.join(said)):
            for why in content.wrong(t):
                raise BuildError(f'схема {name}: {why} в надписи {t[:60]!r}')
        return info, svg

    def drawing(self, name, where):
        """Рисунок схемы: слова из заметки или главной, места – из файла схемы. С «svg» берётся рисунок, сделанный руками: круги, шкалы, слои."""
        info = load(LESSONS / 'schemes' / f'{name}.json')
        if 'svg' in info:
            path = LESSONS / 'schemes' / info['svg']
            svg = read(path)
            if not svg.startswith(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {slide_scheme.WIDTH} ') or schemes.size(svg)[1] > slide_scheme.TALL:
                raise BuildError(f'{path}: рисунок для слайда шириной {slide_scheme.WIDTH} и высотой не больше {slide_scheme.TALL}, в первой строке xmlns, viewBox и data-cut')
            for g in BeautifulSoup(svg, 'html.parser').select('.node:has(text):not(:has(rect))'):      # по рамке rect движок проверяет ширину подписи, без неё PPTX не соберётся
                raise BuildError(f'{path}: в группе node с надписью «{g.get_text(" ", strip=True)[:40]}» нет rect. У круга class="node" уберите')
            return info, svg
        if 'parts' in info:
            return info, slide_scheme.matrix(load(BUILD / 'home-data.json'), name)
        if 'home' in info:
            data = load(BUILD / 'home-data.json')[info['home']]
            nodes, edges = data['nodes'], data['edges']
        elif 'note' in info:
            nodes, edges = module('scheme_svg').parse_mermaid(module('scheme_svg').mermaid_blocks(self.sources.text(info['note'], where), info['note'])[info.get('block', 1) - 1])
        else:
            nodes, edges = info['nodes'], info['edges']
        return info, slide_scheme.render(nodes, edges, info['place'], name)

    def slide_scheme(self, name):
        info, svg = self.art(name, 'слайд')
        self.count += 1
        return schemes.inline(svg, f's{self.count}', info['alt'], 'sc', crop=True)


# --- страницы ---------------------------------------------------------------------------------------------------------
ICONS = {k: f'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="{d}"/></svg>' for k, d in {
    'prev': 'M15 5l-7 7 7 7', 'next': 'M9 5l7 7-7 7', 'full': 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', 'grid': 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', 'window': 'M4 6h11v11H4zM9 6V3h12v12h-6'}.items()}


def rich(t):
    """Текст с командами в `обратных кавычках`: внутри команды пробелы остаются обычными, иначе её нельзя скопировать."""
    return ''.join(f'<code>{escape(x, quote=False)}</code>' if i % 2 else e(x) for i, x in enumerate(t.split('`')))


def table(head, rows):
    """Таблица страницы; ячейки – готовая разметка."""
    return ('<div class="t-wrap" tabindex="0"><table class="t"><thead><tr>' + ''.join(f'<th>{x}</th>' for x in head) + '</tr></thead><tbody>'
            + ''.join('<tr>' + ''.join(f'<td>{x}</td>' for x in r) + '</tr>' for r in rows) + '</tbody></table></div>')


def bullets(items, tag='ul'):
    return f'<{tag}>' + ''.join(f'<li>{rich(x)}</li>' for x in items) + f'</{tag}>'


def downloads(*rows):
    """Строка списка файлов: что это, пояснение, ссылки (файл, подпись)."""
    return '<ul class="filelist">' + ''.join(f'<li><div><b>{e(name)}</b><span>{e(note)}</span></div><div class="links">' + ''.join(f'<a class="btn small" href="files/{f}" download>{e(label)}</a>' for f, label in links) + '</div></li>' for name, note, links in rows) + '</ul>'


STUDENT_ZIP = ('Всё для слушателя', 'Тетрадь, бланки, папка «Практика» с файлами для заданий и слайды с разборами в папке «После занятия»', [('student.zip', 'ZIP')])
HANDOUT = [('Рабочая тетрадь', 'Исходные данные заданий и место для ответа', [('workbook.docx', 'DOCX'), ('workbook.pdf', 'PDF')]),
           ('Бланки', 'Чистые формы для своей работы', [('blanks.docx', 'DOCX')])]


def viewer(lesson, ctx, solo=False):
    first = {}
    for i, s in enumerate(lesson['slides'], 1):
        first.setdefault(s['b'], i)
    opts = ''.join(f'<option value="{first[b["id"]]}">{e(b["t"])}</option>' for b in lesson['plan'])
    b = lambda a, t, extra='': f'<button type="button" data-act="{a}" aria-label="{t}" title="{t}"{extra}>{ICONS[a]}</button>'
    n, off = lesson['n'], ' aria-pressed="false"'
    side = f'<a class="btn" href="lesson-{n}.html">К занятию</a>' if solo else b('window', 'Открыть слайды в отдельном окне')
    return (f'<div class="deck{" solo" if solo else ""}" data-deck="slides-{n}.html" role="group" aria-label="Слайды занятия {n}"><div class="stage" tabindex="0"><div class="mat">{slides.deck(lesson, ctx)}</div></div>'
            f'<div class="d-bar">{b("prev", "Предыдущий слайд")}<span class="d-pos" aria-live="polite">1 / {len(lesson["slides"])}</span>{b("next", "Следующий слайд")}<label class="unseen" for="part-{n}">Часть занятия</label><select id="part-{n}">{opts}</select><span class="d-gap"></span>'
            f'{b("grid", "Все слайды", off)}{b("full", "Во весь экран", off)}{side}</div></div>')


def timetable(ctx):
    rows = ''
    for x in ctx.lessons:
        a, b = TIMES[x['n']]
        rows += (f'<li data-from="{a}" data-to="{b}"><time>{a}–{b}</time><div class="what"><h3><a href="lesson-{x["n"]}.html">Занятие {x["n"]}. {e(x["title"])}</a></h3><p>{e(x["goal"][0].upper() + x["goal"][1:])}</p></div>'
                 f'<a class="btn go" href="slides-{x["n"]}.html">Слайды</a></li>')
    return ('<div class="live-head" hidden><span class="live-clock"></span><span class="live-day-bar" aria-hidden="true"></span></div>'
            f'<ol class="timetable" data-live>{rows}</ol><p>Время московское. Обед с 12:40 до 13:30.</p>')


def page(site, name, title, desc, h1, lead, body, edition, scripts=(), noindex=False):
    toc = ''.join(f'<li><a href="#{i}">{t}</a></li>' for i, t in re.findall(r'<section id="([^"]+)"><h2>(.*?)</h2>', body))
    crumbs = '' if name == 'index.html' else f'<p class="crumbs"><a href="index.html">Учебный день</a> / {e(h1)}</p>'
    content = (f'<main id="content"><div class="head"><div class="wrap">{crumbs}<h1>{e(h1)}</h1><p class="lead">{e(lead)}</p></div></div><div class="wrap page"><details class="toc-l" open><summary>На странице</summary><ol>{toc}</ol></details><div>{body}</div></div></main>')
    extra = '<link rel="stylesheet" href="assets/deck.css">' + ('<meta name="robots" content="noindex">' if noindex else '')
    text = site.shell(title, desc, name, content, edition, folder=OUT, current='Занятия', styles='assets/lesson.css', extra=extra)
    return text.replace('</body>', ''.join(f'<script src="assets/{s}" defer></script>\n' for s in ('lesson.js', *scripts)) + '</body>')


def tasks(lesson):
    """Задания страницы – те же слайды task: условие, шаги, что сдать, подсказка. Ответа среди этих полей нет."""
    out = ''
    for i, s in enumerate(lesson['slides'], 1):
        if s['kind'] == 'task':
            hint = f'<details><summary>Подсказка</summary><p>{e(s["hint"])}</p></details>' if s.get('hint') else ''
            out += (f'<article class="card task"><h3>{e(s["title"])}</h3><p class="when">{s["min"]} мин, <a href="#slide-{i}">слайд {i}</a></p><p>{e(s["goal"])}</p><ol>'
                    + ''.join(f'<li>{e(x)}</li>' for x in s['do']) + f'</ol><p><b>Что получится.</b> {e(s["out"])}</p>{hint}</article>')
    return out


def questions(lesson, ctx):
    n, out = lesson['n'], ''
    for i, x in enumerate(lesson['questions'], 1):
        refs = [x['src']] if isinstance(x['src'], str) else x['src']
        out += f'<details class="qa"><summary>{e(x["q"])}</summary><p>{e(x["a"])}</p><p class="from-lib">В справочнике: {ctx.sources.links(refs, f"занятие {n}, вопрос {i}")}</p></details>'
    return out


def told(s):
    """Абзацы рассказа для слушателя: ремарки в квадратных скобках видит только преподаватель."""
    return [t for t in s['say'] if t.strip() and not re.fullmatch(r'\[.*\]', t.strip(), re.S)]


def part_faults(lesson):
    """Дополнение к content.shape: код части – непустая строка и в плане, и у слайда. По нему слайды сводят к плану, число или список уронили бы сборку с трассировкой."""
    codes = [(f'часть {i} плана, поле id', b.get('id')) for i, b in enumerate(lesson['plan'], 1)] + [(f'слайд {s["id"]}, поле b', s['b']) for s in lesson['slides']]
    return [f'занятие {lesson["n"]}, {where}: нужен код части строкой, а записано {json.dumps(v, ensure_ascii=False)}' for where, v in codes if not isinstance(v, str) or not v]


def lesson_faults(lesson):
    """Дополнение к content.faults: у каждого слайда есть что рассказать, а части занятия идут подряд и в порядке плана. По этому порядку посчитаны номера слайдов в плане преподавателя."""
    n = lesson['n']
    out = [f'занятие {n}, слайд {s["id"]}: нет рассказа для слушателя, в say пусто или только ремарки' for s in lesson['slides'] if not told(s)]
    plan, order = [b['id'] for b in lesson['plan']], [b for b, _ in groupby(s['b'] for s in lesson['slides'])]
    a, b = (int(t[:2]) * 60 + int(t[3:]) for t in TIMES[n])
    if lesson['min'] != b - a:
        out.append(f'занятие {n}: длится {lesson["min"]} мин, а по расписанию {b - a}')      # по этим минутам общий суфлёр считает время
    if order != plan:
        out.append(f'занятие {n}: части слайдов идут в порядке {", ".join(order)}, а по плану {", ".join(plan)}. Верните слайд в свою часть')
    return out


def lesson_page(site, lesson, ctx, edition):
    n, at = lesson['n'], {}
    says = ''
    for i, s in enumerate(lesson['slides'], 1):
        at.setdefault(s['b'], i)
        text = ''.join(f'<p>{e(t)}</p>' for t in told(s))
        origin = f'<p class="from-lib">В справочнике: {ctx.sources.links(s["src"], "занятие %s, слайд %s" % (n, s["id"]))}</p>' if s.get('src') else ''
        says += f'<div class="say-box" data-say="{i}"{"" if i == 1 else " hidden"}><h3>{e(s["title"])}</h3>{text}{origin}</div>'
    plan = ''.join(f'<li><b>{b["min"]} мин</b><span>{e(b["t"])}</span><a href="#slide-{at[b["id"]]}">слайд {at[b["id"]]}</a></li>' for b in lesson['plan'])
    act = lesson['action']
    files = downloads((f'Слайды занятия {n}', 'Для печати и повторения', [(f'slides-{n}.pdf', 'PDF')]), *HANDOUT, STUDENT_ZIP)
    body = f'''<section id="slides"><h2>Слайды и рассказ</h2>{viewer(lesson, ctx)}{says}</section>
<section id="goal"><h2>Чему вы научитесь</h2><dl><dt>После занятия вы сами</dt><dd>{e(act["t"])}</dd><dt>Как понять, что получилось</dt><dd>{e(act["check"])}</dd><dt>Что нужно заранее</dt><dd>{e(lesson["need"])}</dd></dl></section>
<section id="plan"><h2>План на {lesson["min"]} минут</h2><ol class="blocks">{plan}</ol></section>
<section id="tasks"><h2>Задания</h2><p>Исходные данные каждого задания – в разделе «Занятие {n}» рабочей тетради, файлы – в папке «Практика».</p>{tasks(lesson)}</section>
<section id="questions"><h2>Вопросы для самопроверки</h2>{questions(lesson, ctx)}</section>
<section id="files"><h2>Скачать</h2>{files}</section>'''
    title = f'Занятие {n}. {lesson["title"]}'
    return page(site, f'lesson-{n}.html', f'{title} – КАПО', f'{lesson["min"]} минут: слайды, рассказ к каждому слайду, задания, вопросы с ответами и раздаточные материалы.', title, lesson['goal'][0].upper() + lesson['goal'][1:], body, edition, ('deck.js',))


def day_page(site, ctx, edition):
    day = ctx.day
    body = f'''<section id="schedule"><h2>Расписание дня</h2>{timetable(ctx)}</section>
<section id="prepare"><h2>Что подготовить</h2>{bullets(day["student"])}<p class="from-lib">В справочнике: {ctx.sources.links(day["src"], "страница дня, что подготовить")}</p></section>
<section id="files"><h2>Скачать</h2>{downloads(STUDENT_ZIP, *HANDOUT, ("Слайды", "По файлу на занятие", [(f"slides-{x['n']}.pdf", f"Занятие {x['n']}") for x in ctx.lessons]))}</section>
<section id="teacher"><h2>Преподавателю</h2><p>Презентации с речью в заметках, суфлёр, план по минутам с ответами и запасной ход собраны на <a href="teacher.html">странице преподавателя</a>.</p></section>'''
    return page(site, 'index.html', 'Учебный день: композиционный анализ – КАПО', 'Учебный день по композиционному анализу: расписание, слайды с рассказом, практика и раздаточные материалы.',
                'Композиционный анализ за один день', 'Четыре пары по полтора часа. Каждая понятна отдельно.', body, edition)


def teacher_page(site, ctx, edition):
    day, rows, late, short = ctx.day, [], [], ''
    link = lambda x, i, t: f'<a href="lesson-{x["n"]}.html#slide-{i}">{t}</a>'
    for x in ctx.lessons:
        n, plan = x['n'], day['lessons'][str(x['n'])]
        work = [s['min'] for s in x['slides'] if s['kind'] == 'task']
        tasks = {re.split(r', шаг \d', s['title'])[0].split('. ')[0] for s in x['slides'] if s['kind'] == 'task'}      # два шага – одно задание, как в тетради
        rows.append([f'<a href="lesson-{n}.html">{n}. {e(x["title"])}</a>', '–'.join(TIMES[n]), str(len(x['slides'])), f'{len(tasks)} на {sum(work)} мин', f'<a href="slides-{n}.html">открыть</a>', f'<a href="prompter-{n}.html">открыть</a>'])
        late.append([f'Занятие {n}', '<br>'.join(f'{link(x, i, i)}. {e(x["slides"][i - 1]["title"])}' for i in plan['late']['slides']), f'{plan["late"]["min"]} мин'])
        short += f'<h3>Занятие {n}</h3><p>Слайды {", ".join(link(x, i, i) for i in plan["short"]["slides"])}. Всего {plan["short"]["min"]} мин.</p><p>{rich(plan["short"]["t"])}</p>'
    files = downloads(('Всё для преподавателя', 'Презентации, суфлёр, план и полный комплект слушателя', [('teacher.zip', 'ZIP')]),
                      ('План преподавателя', 'Минуты, задания с ответами и критериями, ответы на вопросы', [('teacher-plan.docx', 'DOCX'), ('teacher-plan.pdf', 'PDF')]),
                      ('Презентации', 'Речь лежит в заметках к слайдам', [(f'lesson-{x["n"]}.pptx', f'Занятие {x["n"]}') for x in ctx.lessons]),
                      ('Общий суфлёр', 'Все занятия, вопросы, нормы, план дня и материалы в одном файле, открывается без сети', [('prompter-all.html', 'HTML')]),
                      ('Суфлёр', 'Один файл на занятие, открывается без сети', [(f'prompter-{x["n"]}.html', f'Занятие {x["n"]}') for x in ctx.lessons]), *HANDOUT)
    body = f'''<section id="common"><h2>Общий суфлёр на все занятия</h2><p>Один файл на весь день: {sum(len(x["slides"]) for x in ctx.lessons)} слайда с речью, вопросы слушателей с ответами, выписки из норм, план дня, ответы к заданиям и раздатка. У каждого задания написано, какую папку открыть и какой лист раздать.</p>
<div class="btns"><a class="btn main" href="prompter-all.html">Открыть</a><a class="btn" href="files/prompter-all.html" download>Скачать, работает без сети<small>HTML, {SIZE}</small></a></div>
<p>«Окно для слушателей» показывает залу одни слайды. Если отстали, суфлёр назовёт слайды, которые можно пропустить, а «Пересчитать» разложит оставшиеся до конца занятия. Там же появится кнопка «Вариант на 45 минут»: с ней «Вперёд» идёт только по слайдам короткого варианта. Стрелки и PageDown здесь листают сразу.</p></section>
<section id="lead"><h2>Четыре занятия</h2>{table(("Занятие", "Время, МСК", "Слайдов", "Заданий", "Слайды для зала", "Суфлёр"), rows)}
<p>Здесь суфлёр к каждому занятию отдельно. Слайды откройте на экране для зала, суфлёр – на своём. Кнопка «Окно слушателей» в суфлёре открывает слайды сама, дальше оба окна листаются вместе. PageDown и пробел сначала прокручивают речь, а в её конце открывают следующий слайд, стрелки листают сразу. Слайды, которые можно пропустить, помечены в списке и под заголовком, а при отставании названы под часами.</p></section>
<section id="files"><h2>Файлы</h2>{files}<p>Слушателям отдавайте PDF или <a href="files/student.zip" download>student.zip</a>: в презентациях лежит речь с ответами.</p></section>
<section id="prepare"><h2>Подготовка компьютеров</h2>{table(("Программа", "Кому", "Для чего", "Версия в справочнике"), [[rich(x[k]) for k in ("name", "who", "why", "version")] for x in day["programs"]])}{"".join(f"<p>{rich(t)}</p>" for t in day["notes"])}<h3>Проверка накануне</h3>{bullets(day["check"], "ol")}<p class="from-lib">В справочнике: {ctx.sources.links(day["src"], "страница преподавателя, подготовка")}</p></section>
<section id="fallback"><h2>Запасной ход</h2>{table(("Что случилось", "Что делать"), [[rich(x["when"]), rich(x["do"])] for x in day["fallback"]])}</section>
<section id="late"><h2>Что пропустить при отставании</h2>{table(("Занятие", "Слайды", "Освобождается"), late)}</section>
<section id="short"><h2>Вариант на 45 минут</h2>{short}</section>'''
    return page(site, 'teacher.html', 'Преподавателю: учебный день по композиционному анализу – КАПО', 'Материалы преподавателя: презентации с речью, суфлёр, подготовка компьютеров, запасной ход и короткие варианты занятий.',
                'Преподавателю', 'Презентации с речью, суфлёр, подготовка и запасной ход.', body, edition, noindex=True)


def bare(site, title, desc, name, css, body, js, offline=False):
    """Лист без шапки: окно слайдов и суфлёр. offline – всё внутри одного файла."""
    if offline:
        style = read(ROOT / 'assets/tokens.css') + ''.join(read(HERE.parent / 'assets' / f) for f in css)
        style = re.sub(r"url\('fonts/([\w-]+\.woff2)'\)", lambda m: 'url(data:font/woff2;base64,' + base64.b64encode((ROOT / 'assets/fonts' / m[1]).read_bytes()).decode() + ')', style)
        top, js = f'<script>{read(ROOT / "assets/theme.js")}</script><style>{style}</style>', ''.join(f'<script>{read(HERE.parent / "assets" / f)}</script>' for f in js)
    else:
        top = '<script src="../assets/theme.js"></script><link rel="stylesheet" href="../assets/tokens.css">' + ''.join(f'<link rel="stylesheet" href="assets/{f}">' for f in css) + f'<link rel="canonical" href="{SITE}{OUT}/{name}">{site.METRIKA}'
        js = ''.join(f'<script src="assets/{f}" defer></script>' for f in js)
    return (f'<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">\n<title>{escape(title, quote=False)}</title>'
            f'<meta name="description" content="{escape(desc)}"><meta name="author" content="Виталий Пиков"><link rel="icon" href="{site.ICON}">{top}</head>\n{body}\n{js}</body></html>\n')


def slides_page(site, lesson, ctx):
    n, title = lesson['n'], f'Слайды занятия {lesson["n"]}. {lesson["title"]}'
    return bare(site, title, f'Слайды занятия {n} для показа на экране.', f'slides-{n}.html', ('lesson.css', 'deck.css'),
                f'<body class="solo-page"><h1 class="unseen">{escape(title, quote=False)}</h1>{viewer(lesson, ctx, solo=True)}', ('deck.js',))


def said(s):
    """Речь слайда для суфлёра; у схемы последней ремаркой – что на ней показать."""
    return s['say'] + (['[На схеме показать. ' + ' '.join(t.rstrip('.') + '.' for t in s['notes']) + ']'] if s['kind'] == 'scheme' and s.get('notes') else [])


def common_prompter(site, ctx, extra, offline=False):
    """Общий суфлёр: все слайды, вопросы, нормы, план дня и материалы на одной странице."""
    body = prompter_all.body(prompter_all.Site(ctx, *extra, TIMES, said, rich, LESSONS / 'practice', f'{SITE}{OUT}/' if offline else ''))
    return bare(site, 'Общий суфлёр на все занятия', 'Все слайды с речью, вопросы с ответами, выписки из норм, план дня и материалы занятий.', 'prompter-all.html', ('lesson.css', 'deck.css', 'prompter-all.css'), f'<body class="all">{body}', ('prompter-all.js',), offline)


def prompter(site, lesson, ctx, offline=False):
    n, blocks, items, last = lesson['n'], {b['id']: b['t'] for b in lesson['plan']}, '', None
    late, short = (ctx.day['lessons'][str(n)][k]['slides'] for k in ('late', 'short'))
    talk = dict(n=n, title=lesson['title'], late=late, short=short, slides=[dict(title=nbsp(s['title']), min=s['min'], block=blocks[s['b']], say=[nbsp(t) for t in said(s)], qa=[dict(q=nbsp(x['q']), a=nbsp(x['a'])) for x in s.get('qa', [])], warn=nbsp(s.get('warn') or '')) for s in lesson['slides']])
    data = json.dumps(talk, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    for i, s in enumerate(lesson['slides']):
        if s['b'] != last:
            items, last = items + f'<li class="b">{escape(blocks[s["b"]], quote=False)}</li>', s['b']
        mark = ' · '.join(t for t, on in (('можно пропустить', i + 1 in late), ('нет в варианте на 45 минут', i + 1 not in short)) if on)
        kind = ' class="late"' if i + 1 in late else ''
        items += f'<li data-i="{i}"{kind}><button type="button"><i>{i + 1}</i><span>{e(s["title"])}{f"<small>{mark}</small>" if mark else ""}</span><i>{str(s["min"]).replace(".", ",")}</i></button></li>'
    b = lambda a, t, label, extra='': f'<button type="button" data-act="{a}" aria-label="{label}" title="{label}"{extra}>{t}</button>'
    home = f'{SITE}{OUT}/index.html' if offline else 'index.html'
    bar = (b('list', '☰', 'Список слайдов', ' aria-expanded="false"') + b('prev', '‹', 'Предыдущий слайд') + '<span class="p-pos"></span>' + b('next', 'Дальше', 'Следующий слайд', ' class="go"')
           + '<div class="clock"><b>0:00</b><span></span><small hidden></small></div>' + b('time', 'Старт', 'Пустить или остановить часы') + b('zero', '0:00', 'Обнулить часы') + '<span class="sp"></span>' + b('screen', 'Окно слушателей', 'Открыть слайды для слушателей во втором окне')
           + b('only', 'Только речь', 'Скрыть слайд, оставить речь', ' aria-pressed="false"') + b('less', 'А-', 'Мельче') + b('more', 'А+', 'Крупнее') + b('theme', '◐', 'Сменить тему') + f'<a href="{home}" aria-label="К занятию" title="К занятию">⌂</a>')
    body = f'''<body class="prompt"><div class="p-bar" role="toolbar" aria-label="Управление суфлёром">{bar}</div>
<div class="p-list" hidden><label class="unseen" for="p-find">Поиск по слайдам и речи</label><input type="search" id="p-find" placeholder="Поиск по слайдам и речи"><ol>{items}</ol></div>
<main class="p-main"><div class="p-head"><h1></h1><p></p><div class="p-skip" hidden></div></div><div class="p-left"><div class="thumb">{slides.deck(lesson, ctx)}</div><p class="p-help" hidden>Браузер не открыл второе окно. Разрешите всплывающие окна для этой страницы и нажмите ещё раз.</p><details class="p-qa" open><summary>Если спросят</summary><div></div></details><details class="p-no no" open><summary>Чего не говорить</summary><div></div></details></div><div class="p-say" aria-live="polite"></div></main>
<button type="button" class="p-more" hidden>Ниже есть ещё текст</button><div class="p-next"></div><div class="screen"><div class="mat"></div></div><script type="application/json" id="talk">{data}</script>'''
    return bare(site, f'Суфлёр занятия {n}. {lesson["title"]}', f'Речь к слайдам занятия {n} и окно слайдов для слушателей.', f'prompter-{n}.html', ('lesson.css', 'deck.css', 'prompter.css'), body, ('prompter.js', 'prompter-own.js'), offline)


def assemble(ctx):
    site, edition = module('build-library'), max(x['updated'] for x in ctx.sources.pages.values() if x.get('updated'))
    out = {'index.html': day_page(site, ctx, edition), 'teacher.html': teacher_page(site, ctx, edition)}
    for x in ctx.lessons:
        n = x['n']
        out[f'lesson-{n}.html'] = lesson_page(site, x, ctx, edition)
        out[f'slides-{n}.html'] = slides_page(site, x, ctx)
        out[f'prompter-{n}.html'] = prompter(site, x, ctx)
        out[f'files/prompter-{n}.html'] = prompter(site, x, ctx, offline=True)
    extra = prompter_all.load_extra(ctx.lessons, ctx.sources)
    out['prompter-all.html'], out['files/prompter-all.html'] = (common_prompter(site, ctx, extra, offline) for offline in (False, True))
    out['teacher.html'] = out['teacher.html'].replace(SIZE, size_text(len(out['files/prompter-all.html'].encode('utf-8'))))      # размер из этой же сборки, а не с диска
    return out


def write(path, text):
    path.parent.mkdir(exist_ok=True)
    tmp = path.with_name(f'{path.name}.{os.getpid()}.tmp')
    try:
        tmp.write_text(text, encoding='utf-8', newline='\n')
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def main(argv):
    if len(argv) > 1 or set(argv) - {'--check', '--accept', '--ready'}:
        print(__doc__)
        return 2
    try:
        fonts()
        ctx = Ctx()
        bad, out, now = ctx.shape, {}, {}
        if not bad:
            bad = content.day_faults(ctx.day, ctx.lessons)
            whole = not bad                                                       # без верных данных дня страницу преподавателя не собрать
            bad += [f for x in ctx.lessons for f in content.faults(x) + lesson_faults(x)] + content.kit_faults(LESSONS / 'kit', ctx.sources, LESSONS / 'practice')
            bad += content.practice_faults(LESSONS / 'practice', BUILD, module('build-package'), ctx.sources)
            out = assemble(ctx) if whole else {}
            now, stale = ctx.sources.changed() if whole else ({}, [])
            if '--accept' in argv and not bad:
                write(LOCK, json.dumps(now, ensure_ascii=False, indent=1) + '\n')
            else:
                bad += stale
        if '--check' in argv:
            bad += [f'{OUT}/{k}: {"расходится со сборкой" if (ROOT / OUT / k).exists() else "нет на диске"}. Запустите build-lesson.py' for k, v in sorted(out.items()) if not (ROOT / OUT / k).exists() or read(ROOT / OUT / k) != v]
        elif not bad and '--ready' not in argv:
            for k, v in out.items():
                write(ROOT / OUT / k, v)
    except (BuildError, SetupError) as error:
        print(f'СОБРАТЬ НЕ УДАЛОСЬ. {error}', file=sys.stderr)
        return 3
    for f in bad:
        print('НАРУШЕНИЕ:', f)
    print(f'вопросов к слайдам без своего основания {sum(len(s.get("qa", [])) for x in ctx.lessons for s in x.get("slides", []))}: в общем суфлёре у них источники слайда')
    print(f'занятий {len(ctx.lessons)}, слайдов {sum(len(x.get("slides", [])) for x in ctx.lessons)}, страниц {len(out)}, раздаток {len(list((LESSONS / "kit").glob("*.html")))}, заметок справочника {len(now)}; нарушений {len(bad)}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
