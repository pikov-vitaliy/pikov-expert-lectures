"""Общий суфлёр: слайды, вопросы, нормы, план дня и материалы всех занятий на одной странице.

load_extra проверяет _src/data/qa.json и norms.json, body собирает разметку. Шапку страницы и файл без сети делает build.py.
"""
import re
from collections import Counter
from html import escape

import slides
from core import HOST, SRC, BuildError, Page, load, nbsp, pack, read_fragment, soup_of, text

QA = {'id', 'lesson', 'slide', 'q', 'short', 'more', 'basis'}
NORM = {'id', 'group', 'src', 'p', 'quote', 'note', 'slides'}
STYLE = re.compile(r'—|→|ФСТЭК(?!\sРоссии)')
TRIAL = 'proba-'                      # так помечены пробные строки: с ними собирается только черновик
RECORD = '_build/files.json'          # запись общей сборки о готовых файлах
KIT = {'file', 'pages', 'tasks', 'input', 'answers'}
FILES = {'workbook': ('Рабочая тетрадь', ('docx', 'pdf')), 'blanks': ('Бланки', ('docx',)), 'teacher-plan': ('План преподавателя', ('docx', 'pdf'))}
KINDS = {'task': 'задание', 'answer': 'разбор', 'question': 'вопрос залу'}
e = lambda t: escape(nbsp(str(t)), quote=False)
q = lambda t: escape(nbsp(str(t)), quote=True)


# ---------- данные ----------

def same(t):
    """Вопрос без знаков и регистра – чтобы узнать повтор."""
    return ' '.join(re.findall(r'\w+', t.lower().replace('ё', 'е')))


def records(name, fields):
    """Записи файла и найденные в нём ошибки, общие для вопросов и норм."""
    items, bad = load(name), []
    if not isinstance(items, list) or not items or not all(isinstance(x, dict) for x in items):
        raise BuildError(f'{name}: нужен непустой список записей')
    for i, x in enumerate(items, 1):
        if not text(x.get('id')):
            raise BuildError(f'{name}: у записи {i} нет id')
        off = [f'нет поля {k}' for k in sorted(fields - set(x))] + [f'незнакомое поле {k}' for k in sorted(set(x) - fields - {'old'})]
        if off:
            raise BuildError(f'{name}, {x["id"]}: {", ".join(off)}')
    bad += [f'{name}, {k}: id повторяется' for k, n in Counter(x['id'] for x in items).items() if n > 1]
    return items, bad


def where_wrong(at, known):
    """Почему нет такого слайда; None – слайд есть."""
    n, s = at.get('lesson'), at.get('slide')
    if type(n) is not int or n not in known:
        return f'занятия {n!r} нет'
    return None if isinstance(s, str) and s in known[n] else f'в занятии {n} нет слайда {s!r}'


def load_extra(lessons, sources):
    known = {x['n']: {s['id'] for s in x['slides']} for x in lessons}
    src = lambda key: None if isinstance(key, str) and key in sources.items else f'источника {key!r} нет в sources.json'
    style = lambda *parts: [f'в тексте «{m.group(0)}»' for t in parts for m in [STYLE.search(t)] if m]
    qa, bad = records('qa.json', QA)
    asked = {same(x['q']): f'занятие {n["n"]}' for n in lessons for x in [y for s in n['slides'] for y in s.get('qa', [])] + n.get('questions', [])}
    for x in qa:
        off = [where_wrong(x, known)]
        off += [f'пустое поле {k}' for k in ('q', 'short') if not text(x[k])]
        if not isinstance(x['more'], list) or not all(text(t) for t in x['more']):
            off.append('поле more – список непустых абзацев')
        if not isinstance(x['basis'], list) or not x['basis']:
            off.append('нет основания ответа')
        else:
            for b in x['basis']:
                if isinstance(b, dict) and set(b) == {'advice'} and b['advice'] is True:       # 1 и 1.0 Python считает равными True
                    continue
                if not isinstance(b, dict) or not {'src'} <= set(b) <= {'src', 'p'} or not isinstance(b.get('p', ''), str):
                    off.append(f'основание {b!r}: нужно src и p или advice')
                else:
                    off.append(src(b['src']))
        if not any(off):
            off = style(x['q'], x['short'], *x['more'])
            if same(x['q']) in asked:
                off.append(f'такой вопрос уже есть: {asked[same(x["q"])]}')
            asked[same(x['q'])] = f'qa.json, {x["id"]}'
        bad += [f'qa.json, {x["id"]}: {t}' for t in off if t]
    norms, more = records('norms.json', NORM)
    bad += more
    for x in norms:
        off = [src(x['src'])] + [f'пустое поле {k}' for k in ('group', 'quote') if not text(x[k])] + [f'поле {k} – не строка' for k in ('p', 'note') if not isinstance(x[k], str)]
        if not isinstance(x['slides'], list) or not all(isinstance(at, dict) and set(at) == {'lesson', 'slide'} for at in x['slides']):
            off.append('поле slides – список пар lesson и slide')
        else:
            off += [where_wrong(at, known) for at in x['slides']]
        if not any(off):
            off = style(x['group'], x['note'])                     # в цитате знаки – как в документе
        bad += [f'norms.json, {x["id"]}: {t}' for t in off if t]
    if bad:
        raise BuildError('; '.join(bad[:12]) + (f'; и ещё {len(bad) - 12}' if len(bad) > 12 else ''))
    return qa, norms


def trial(ctx):
    """Пробные строки, которые попали бы на сайт."""
    return [x['id'] for x in ctx.qa + ctx.norms if x['id'].startswith(TRIAL)]


def task_slide(x, task):
    """Слайд, к которому раздают задание: первый, чьё название начинается с задания. З-1.1 – это не З-1.10."""
    return next((s['id'] for s in x['slides'] if re.match(re.escape(task) + r'(?!\w|\.\d)', s['title'])), None)


def check_kit(x, handouts):
    """Раздатки занятия: известный файл и задания, которые есть в слайдах. handouts – перечень готовых файлов или None, если его ещё нет."""
    for i, k in enumerate(x['kit'], 1):
        at = f'lesson-{x["n"]}.json, раздатка {i}'
        if set(k) != KIT:
            raise BuildError(f'{at}: нужны поля {", ".join(sorted(KIT))}; расходятся: {", ".join(sorted(set(k) ^ KIT))}')
        if not text(k['input']) or not isinstance(k['pages'], str) or not all(isinstance(k[f], list) and all(map(text, k[f])) for f in ('tasks', 'answers')):
            raise BuildError(f'{at}: input – непустая строка, pages – строка, tasks и answers – списки непустых строк')
        f = k['file']
        if not isinstance(f, str) or not (re.fullmatch(r'files/[a-z0-9-]+\.(docx|pdf|pptx|xlsx|zip|html)', f) if handouts is None else f in handouts):
            raise BuildError(f'{at}: файла {f!r} нет в перечне {RECORD}. Исправьте путь; новый файл сначала добавьте в make_all.py и соберите, потом укажите в занятии')
        lost = [t for t in k['tasks'] if task_slide(x, t) is None]
        if lost:
            raise BuildError(f'{at}, {f}: ни один слайд не называется как задание {", ".join(f"«{t}»" for t in lost)}. Исправьте tasks или название слайда')


# ---------- разметка ----------

def full(t):
    """Подпись документа с ведомством: в этом файле её читают вслух."""
    t = re.sub(r'(?i)\b(приказ\w*) №', r'\1 ФСТЭК России №', t)
    return 'Методика ФСТЭК России' + t[8:] if re.match(r'Методика(?! ФСТЭК)\b', t) else t


def big(t):
    return t[0].upper() + t[1:]


def minutes(t):
    h, m = t.split(':')
    return int(h) * 60 + int(m)


def clock(t):
    return t.lstrip('0') if not t.startswith('00') else t


def day(times):
    """Перерывы между занятиями по расписанию; длинный – обед."""
    ns = sorted(times)
    return [dict(after=a, start=times[a][1], end=times[b][0], name='Обед' if minutes(times[b][0]) - minutes(times[a][1]) >= 30 else 'Перерыв') for a, b in zip(ns, ns[1:])]


class Deck:
    """Сквозные номера слайдов."""

    def __init__(self, lessons):
        self.rows = [(x, i, s) for x in lessons for i, s in enumerate(x['slides'], 1)]
        self.index = {(x['n'], s['id']): k for k, (x, i, s) in enumerate(self.rows)}

    def go(self, lesson, slide):
        k = self.index[lesson, slide]
        return f'<button type="button" class="x-go" data-go="{k}">{"К слайду: " if slide else ""}занятие {lesson}, слайд {self.rows[k][1]}</button>'


def spoken(t, short=False):
    """Абзац ответа. Часть в квадратных скобках – подсказка ведущему, вслух её не читают: вид как у подсказок в речи."""
    whole = re.fullmatch(r'\[([^\[\]]+)\]', t.strip())
    if whole:
        return f'<p class="x-cue">{e(whole.group(1))}</p>'
    return ('<p class="short">' if short else '<p>') + re.sub(r'\[([^\[\]]+)\]', r'<span class="x-cue">\1</span>', e(t)) + '</p>'


def finder(view, hint, total, chips=()):
    b = ''.join(f'<button type="button" class="chip" data-value="{q(v)}" aria-pressed="{"false" if v else "true"}">{e(t)}</button>' for v, t in chips)
    return (f'<div class="finder"><label class="unseen" for="f-{view}">{e(hint)}</label><input type="search" id="f-{view}" placeholder="{q(hint)}" autocomplete="off"><button type="button" data-act="clear">Очистить</button><p class="x-key">Клавиша <kbd>/</kbd> – сразу в это поле</p></div>'
            + (f'<div class="picks" role="group" aria-label="Отбор">{b}</div>' if b else '') + f'<p class="x-count" role="status" data-total="{total}">всего {total}</p><div class="x-none" hidden><span></span><button type="button" data-act="all" hidden>Показать все</button></div><div class="x-found"></div>')


def question(q_, short, more, basis, at, deck):
    """at – (занятие, id слайда) или None, если вопрос задают после занятия."""
    data = f' data-s="{deck.index[at]}"' if at else ''
    tag = f'<i class="x-tag">слайд {deck.rows[deck.index[at]][1]}</i>' if at else ''
    return (f'<details class="x-q" data-item{data}><summary>{tag}<span>{e(q_)}</span></summary><div class="x-ans">{spoken(short, True)}' + ''.join(spoken(t) for t in more)
            + (f'<p class="basis">Основание: {e(basis)}</p>' if basis else '') + (deck.go(*at) if at else '') + '</div></details>')


def basis_line(ctx, basis, where):
    refs = [f'{b["src"]}:{b.get("p", "")}' for b in basis if 'src' in b]
    out = [full(ctx.sources.line(refs, where))] if refs else []
    return '; '.join(out + (['совет автора'] if {'advice': True} in basis else []))


def questions(ctx, deck):
    out, total = '', 0
    for x in ctx.lessons:
        n, rows = x['n'], []
        for i, s in enumerate(x['slides'], 1):
            rows += [(i, question(y['q'], y['a'], [], '', (n, s['id']), deck)) for y in s.get('qa', [])]
        rows += [(deck.rows[deck.index[n, y['slide']]][1], question(y['q'], y['short'], y['more'], basis_line(ctx, y['basis'], f'qa.json, {y["id"]}'), (n, y['slide']), deck)) for y in ctx.qa if y['lesson'] == n]
        rows.sort(key=lambda r: r[0])                            # порядок слайдов; вопросы одного слайда – как в исходниках
        after = [question(y['q'], y['a'], [], full(ctx.sources.line(y['ref'], f'занятие {n}')) if y.get('ref') else '', None, deck) for y in x.get('questions', [])]
        total += len(rows) + len(after)
        out += f'<div class="group" data-group="{n}" data-of="занятие {n}"><h3>Занятие {n}. {e(x["title"])}</h3>{"".join(r for _, r in rows)}</div>'
        if after:
            out += f'<div class="group" data-group="{n}" data-of="занятие {n}, после занятия"><h3>Занятие {n}. Вопросы после занятия</h3>{"".join(after)}</div>'
    chips = [('', 'Все занятия')] + [(str(x['n']), f'Занятие {x["n"]}') for x in ctx.lessons]
    return total, finder('questions', 'Слова из вопроса или ответа', total, chips) + out


def norms(ctx, deck, base):
    groups, out = list(dict.fromkeys(nbsp(x['group']) for x in ctx.norms)), ''          # «№ 240» с обычным и с неразрывным пробелом – один документ
    for g in groups:
        out += f'<div class="group" data-group="{q(g)}"><h3>{e(full(g))}</h3>'
        for x in (x for x in ctx.norms if nbsp(x['group']) == g):
            title = big(full(ctx.sources.text(x['src'], x['p'], f'norms.json, {x["id"]}')))
            at = [(y['lesson'], y['slide']) for y in x['slides']]
            quote = x['quote'].strip()
            quote = quote if quote[0] in '«„"' else f'«{quote}»'
            out += (f'<article class="x-norm" data-item data-point="{q(x["p"])}" data-s="{" ".join(str(deck.index[y]) for y in at)}"><h4>{e(title)}</h4><blockquote>{e(quote)}</blockquote>' + (f'<p>{e(x["note"])}</p>' if x['note'].strip() else '')
                    + f'<div class="gos">{"".join(deck.go(*y) for y in at)}<a href="{base}sources.html#{x["src"]}">Источник</a></div></article>')
        out += '</div>'
    return finder('norms', 'Слова или номер пункта, например 5.10.2', len(ctx.norms), [('', 'Все документы')] + [(g, full(g)) for g in groups]) + out


def plan(ctx, deck, times):
    out, breaks = '', {b['after']: b for b in day(times)}
    for x in ctx.lessons:
        n, (a, b), last, rows = x['n'], times[x['n']], None, ''
        blocks = {y['id']: y for y in x['plan']}
        for i, s in enumerate(x['slides'], 1):
            if s['b'] != last:
                last = s['b']
                rows += f'<li class="x-part">{e(blocks[last]["t"])}</li>'
            k = deck.index[n, s['id']]
            kind = f'<em>{KINDS[s["kind"]]}</em>' if s['kind'] in KINDS else ''
            rows += f'<li data-item data-s="{k}"><button type="button" class="row" data-go="{k}"><b>{k + 1}</b><time></time><span>{e(s["title"])}<small>слайд {i}</small></span>{kind}<strong hidden>сейчас по плану</strong></button></li>'
        out += f'<div class="group" data-lesson="{n}"><h3><time>{clock(a)}–{clock(b)}</time><small></small> Занятие {n}. {e(x["title"])}</h3><ol class="rows-list">{rows}</ol></div>'
        if n in breaks:
            z = breaks[n]
            out += f'<p class="pause" data-pause="{n}"><time>{clock(z["start"])}–{clock(z["end"])}</time> {z["name"]}, {minutes(z["end"]) - minutes(z["start"])} минут<strong hidden>сейчас</strong><em hidden></em></p>'
    return finder('plan', 'Слова из названия слайда или речи', len(deck.rows)) + out


class Kit:
    """Тексты раздаток и плана преподавателя: раскрывающиеся разделы."""

    def __init__(self, ctx, base):
        self.page, self.base = Page(ctx, 'prompter-all', base), base

    def sections(self, name):
        _, raw = read_fragment(SRC / 'kit' / f'{name}.html')
        doc, out = soup_of(raw), {}
        self.page.blocks(doc)
        self.page.refs(doc)
        self.page.polish(doc)
        for a in doc.select('a[href]'):
            if self.base and not a['href'].startswith('http'):
                a['href'] = self.base + a['href']
        for s in doc.find_all('section', recursive=False):
            head, key = s.find('h2').extract(), s['id']
            for t in s.find_all(id=True):
                del t['id']                                   # в трёх раздатках номера разделов одинаковые
            out[key] = (head.get_text(' ', strip=True), s.decode_contents().strip())
        return out


def doc_box(title, inside, tag=''):
    return f'<details class="x-doc" data-item><summary>{f"<i class=x-tag>{e(tag)}</i>" if tag else ""}<span>{e(title)}</span></summary><div class="doc-in">{inside}</div></details>'


def links(name, base):
    title, kinds = FILES[name]
    return ''.join(f'<a class="file" href="{base}files/{name}.{k}">{title}, {k.upper()}</a>' for k in kinds)


def handout(x, deck, base, file_title):
    """Что раздать: файл, для чего, к какому слайду. Время к слайду ставит сценарий – оно меняется после пересчёта."""
    rows = ''
    for k in x.get('kit', []):
        tasks = k.get('tasks', [])
        at = [task_slide(x, t) for t in tasks]
        when = [f'к слайду {deck.index[x["n"], a] + 1}, <time data-at="{deck.index[x["n"], a]}"></time> {deck.go(x["n"], a)}' for a in at]
        if not when:
            when = ['после занятия, если задания решают без подсказки: в слайдах есть разбор' if 'slides-' in k['file'] else 'после занятия' if 'после занятия' in k['input'] else 'до начала занятия']
        names = f'<b>{e(", ".join(tasks))}.</b> ' if tasks else ''
        rows += f'<li><a class="file" href="{escape(base + k["file"], quote=True)}">{e(file_title(k["file"]))}</a><p>{names}{e(k["input"])}</p><p class="when">Когда: {"; ".join(when)}</p></li>'
    return f'<ul class="hand">{rows}</ul>'


def materials(ctx, deck, base, file_title):
    kit = Kit(ctx, base)
    plan_, book, blanks = (kit.sections(n) for n in ('teacher-plan', 'workbook', 'blanks'))
    out, total, used = '', 0, set()

    def group(key, title, boxes, extra=''):
        nonlocal out, total
        total += len(boxes)
        of = {'common': 'ко всем занятиям', 'workbook': 'тетрадь', 'blanks': 'бланки'}.get(key, f'занятие {key}')          # подпись в общем списке найденного
        out += f'<div class="group" data-group="{key}" data-of="{of}"><h3>{e(title)}</h3>{extra}{"".join(boxes)}</div>'
    order = list(plan_)
    for x in ctx.lessons:
        n = x['n']
        if f'lesson-{n}' not in plan_:
            raise BuildError(f'teacher-plan.html: нет раздела lesson-{n}')
        first = order.index(f'lesson-{n}')
        keys = [first]
        while keys[-1] + 1 < len(order) and re.fullmatch(r'z-\d-\d|chain', order[keys[-1] + 1]):
            keys.append(keys[-1] + 1)
        used |= {order[k] for k in keys}
        boxes = [doc_box('Что раздать и когда', handout(x, deck, base, file_title), 'раздать')]
        boxes += [doc_box(plan_[order[k]][0], plan_[order[k]][1], 'ответы') for k in keys[1:]]
        boxes += [doc_box('Ход занятия по минутам', plan_[order[first]][1], 'ход')]
        boxes += [doc_box('Советы ведущему', '<ul>' + ''.join(f'<li>{e(t)}</li>' for t in x['teacher']) + '</ul>', 'советы')]
        group(n, f'Занятие {n}. {x["title"]}', boxes)
    group('common', 'Ко всем занятиям', [doc_box(*plan_[k]) for k in order if k not in used], f'<p class="files">{links("teacher-plan", base)}</p>')
    group('workbook', 'Рабочая тетрадь слушателя', [doc_box(*v) for v in book.values()], f'<p class="files">{links("workbook", base)}</p>')
    group('blanks', 'Бланки', [doc_box(*v) for v in blanks.values()], f'<p class="files">{links("blanks", base)}</p>')
    chips = [('', 'Всё')] + [(str(x['n']), f'Занятие {x["n"]}') for x in ctx.lessons] + [('common', 'Ко всем'), ('workbook', 'Тетрадь'), ('blanks', 'Бланки')]
    return finder('materials', 'Слова из ответов, тетради или бланков', total, chips) + out


def talk(ctx, times, said):
    rows = []
    for x in ctx.lessons:
        blocks = {b['id']: b['t'] for b in x['plan']}
        rows += [dict(n=x['n'], i=i, title=nbsp(s['title']), min=s['min'], block=nbsp(blocks[s['b']]), say=[nbsp(t) for t in said(s)], warn=nbsp(s.get('warn') or '')) for i, s in enumerate(x['slides'], 1)]
    lessons = [dict(n=x['n'], title=nbsp(x['title']), start=minutes(times[x['n']][0]), end=minutes(times[x['n']][1])) for x in ctx.lessons]
    return dict(lessons=lessons, pauses=[dict(after=b['after'], start=minutes(b['start']), end=minutes(b['end']), name=b['name'].lower()) for b in day(times)], slides=rows)


def body(ctx, times, said, file_title, offline):
    base, deck = HOST if offline else '', Deck(ctx.lessons)
    for x in ctx.lessons:
        a, b = map(minutes, times[x['n']])
        if abs(sum(s['min'] for s in x['slides']) - (b - a)) > .01:
            raise BuildError(f'lesson-{x["n"]}.json: слайды занимают {sum(s["min"] for s in x["slides"]):g} мин, а по расписанию {b - a}')
    show = '\n'.join(re.sub(r' id="s(\d+)" data-id=', rf' id="a{x["n"]}-\1" data-id=', slides.deck(x, ctx)) for x in ctx.lessons)
    data = pack(talk(ctx, times, said), 'общий суфлёр')
    total, asked = questions(ctx, deck)
    tab = lambda key, name, small: f'<button type="button" data-view="{key}">{name}<small>{small}</small></button>'
    home = f'<a href="{base}teacher.html" aria-label="Страница преподавателя" title="Страница преподавателя">⌂</a>'
    where = ('Ссылки на DOCX, PDF и XLSX ведут на сайт; в архиве преподавателя раздатки лежат в соседней папке «Слушателям».' if offline else 'Рядом с текстами – ссылки на файлы для печати.')
    here = ('Тексты открываются без сети.' if offline else 'Тексты открываются здесь же.') + ' В них номер слайда – внутри занятия, как на самом слайде.'
    view = lambda key, title, lead, inside: f'<section class="view" id="v-{key}" hidden><h2>{title}</h2><p class="lead">{lead}</p>{inside}</section>'
    html = f'''<header class="a-top"><h1 class="unseen">Общий суфлёр на все занятия</h1>
<div class="a-bar"><button type="button" class="a-pos" data-act="where" title="Открыть план"><b>1</b><span>из {len(deck.rows)}<small></small></span></button>
<div class="a-clock"><b></b><span class="a-state"></span><span class="a-day"></span></div>
<button type="button" data-act="fit" title="Разложить оставшиеся слайды до конца занятия">Пересчитать</button><button type="button" data-act="start" title="Занятие идёт не по расписанию: считать время с этой минуты">Начинаем сейчас</button><button type="button" data-act="reset" title="Вернуть время по расписанию" hidden>Сброс</button>
<button type="button" class="a-more" data-act="tools" aria-expanded="false">Ещё<small class="a-seen" hidden></small></button></div>
<div class="a-two"><nav class="a-tabs" aria-label="Разделы суфлёра">{tab("slides", "Слайды", "речь")}{tab("questions", "Вопросы", f"{total} с ответами")}{tab("norms", "Нормы", f"{len(ctx.norms)} выписок")}{tab("plan", "План", "весь день")}{tab("materials", "Материалы", "ответы, раздатки")}</nav>
<div class="a-tools"><button type="button" data-act="screen" title="Слушатели видят только слайды, речь остаётся здесь">Окно для слушателей<small class="a-seen" hidden></small></button><button type="button" data-act="only" aria-pressed="false">Только речь</button><button type="button" data-act="less" aria-label="Мельче">А−</button><button type="button" data-act="more" aria-label="Крупнее">А+</button><button type="button" data-act="theme" aria-label="Сменить тему">◐</button>{home}</div></div>
<div class="a-line" aria-hidden="true"><i></i></div><p class="a-other" role="status" hidden><span></span><button type="button" data-act="take" title="Слайд в зале не сменится: на него перейдёт суфлёр">Забрать окно</button></p><p class="a-told" role="status" hidden></p></header>
<main>
<section class="view" id="v-slides"><div class="s-head" tabindex="-1"><p class="s-block"></p><h2></h2><p class="s-time"></p></div>
<div class="thumb">{show}</div>
<div class="s-say"></div>
<div class="s-more"><div class="s-qa" hidden><h3>Если спросят</h3><div></div></div><div class="s-no" hidden><h3>Чего не говорить</h3><p></p></div><details class="s-norms" hidden><summary></summary><div></div></details></div></section>
{view("questions", "Вопросы и ответы", "На зелёном – что сказать сразу, ниже подробности.", asked)}
{view("norms", "Нормы дословно", "Цитаты с номерами пунктов. Поиск понимает номер: 5.10 найдёт 5.10.2.2, но не 5.1.", norms(ctx, deck, base))}
{view("plan", "План дня", "Время московское. Нажмите на строку – откроется слайд. Начали позже или отстали – откройте свой слайд и нажмите «Пересчитать»: оставшиеся слайды уложатся до конца занятия. Если занятие идёт не по расписанию, нажмите «Начинаем сейчас». «Сброс» вернёт расписание.", plan(ctx, deck, times))}
{view("materials", "Материалы", f'{here}<span class="x-wide"> {where}</span>', materials(ctx, deck, base, file_title) + f'<p class="lead x-slim">{where}</p>')}
</main>
<footer class="a-nav"><div class="a-next"><button type="button" data-act="return" hidden></button><span class="a-place" hidden><button type="button" data-act="place"></button><button type="button" data-act="forget" aria-label="Не возвращаться, убрать кнопку" title="Не возвращаться, убрать кнопку">×</button></span><p></p></div><button type="button" data-act="back"></button><button type="button" class="main" data-act="on"></button></footer>
<div class="screen"><div class="mat"></div><p class="lost" hidden>Связь с суфлёром потеряна. Это окно можно закрыть.</p></div>
<script type="application/json" id="talk">{data}</script>'''
    return re.sub(r'<a (?=[^>]*href="(?!#))(?![^>]*target=)', '<a target="_blank" rel="noopener" ', re.sub(r'(<a [^>]*?) rel="noopener"', r'\1', html))
