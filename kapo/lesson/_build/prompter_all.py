"""Общий суфлёр: слайды, вопросы, нормы, план дня и материалы всех занятий на одной странице.

Extra читает и проверяет _src/qa.json, norms.json, norm-texts.json и перечень файлов в day.json, body собирает разметку. Шапку страницы и файл без сети делает build-lesson.py.
norm-texts.json – полные тексты цитируемых пунктов, номера пунктов и приложений документа (points) и страницы справочника о нём (pages): с ними сверяются цитаты и ссылки на нормы.
"""
import json
import re
from collections import Counter
from html import escape
from urllib.parse import urljoin

import content
import slides
from core import SRC, BuildError, nbsp, pack, read_fragment, read_json, read_text, soup_of, text

QA = {'id', 'lesson', 'slide', 'q', 'short', 'more', 'basis'}
NORM = {'id', 'group', 'doc', 'p', 'quote', 'note', 'ref', 'slides'}
FILE = {'slide', 'folder', 'names', 'sheet', 't'}
BRIEF = {'slide', 't'}                                                            # необязательное поле short: на каком слайде варианта на 45 минут выдать то же самое
DOCS = {'workbook': ('Рабочая тетрадь', ('docx', 'pdf')), 'blanks': ('Бланки', ('docx',)), 'teacher-plan': ('План преподавателя', ('docx', 'pdf'))}
KINDS = {'task': 'задание', 'answer': 'разбор', 'question': 'вопрос залу'}
CHECK = 'Проверьте себя'                                                         # подзаголовок с ответами в плане преподавателя
e = lambda t: escape(nbsp(str(t)), quote=False)
q = lambda t: escape(nbsp(str(t)), quote=True)


# ---------- данные ----------

def same(t):
    """Вопрос без знаков и регистра – чтобы узнать повтор."""
    return ' '.join(re.findall(r'\w+', t.lower().replace('ё', 'е')))


def tight(t):
    """Текст для сверки цитаты: пробелы, маркеры списка и вид тире различием не считаются."""
    return re.sub(r'\s+', '', re.sub(r'(?m)^\s*- ', '', t).replace('–', '-'))


def records(name, fields):
    """Записи файла и найденные в нём ошибки, общие для вопросов и норм."""
    items, bad = read_json(SRC / name), []
    if not isinstance(items, list) or not items or not all(isinstance(x, dict) for x in items):
        raise BuildError(f'{name}: нужен непустой список записей')
    for i, x in enumerate(items, 1):
        if not text(x.get('id')):
            raise BuildError(f'{name}: у записи {i} нет id')
        off = [f'нет поля {k}' for k in sorted(fields - set(x))] + [f'незнакомое поле {k}' for k in sorted(set(x) - fields)]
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


def documents():
    """Нормативные документы: номера пунктов и тексты тех, что цитируются."""
    name = 'norm-texts.json'
    docs = read_json(SRC / name)
    if not isinstance(docs, dict) or not docs:
        raise BuildError(f'{name}: нужна непустая запись «документ: пункты и тексты»')
    for doc, x in docs.items():
        if not isinstance(x, dict) or set(x) != {'points', 'texts', 'pages'} or not all(isinstance(x[k], list) and all(map(text, x[k])) for k in ('points', 'pages')) or not x['points'] or not isinstance(x['texts'], dict) or not all(map(text, x['texts'].values())):
            raise BuildError(f'{name}, «{doc}»: нужны points – непустой список номеров, pages – список страниц справочника и texts – непустые тексты пунктов')
        off = [p for p in x['texts'] if point_wrong(docs, doc, p)]
        if off:
            raise BuildError(f'{name}, «{doc}»: есть текст, а в points пункта нет: {"; ".join(off)}')
    return docs


def point_wrong(docs, doc, p):
    """Почему в документе нет такого пункта; None – пункт есть. Раздел годится, если есть его пункты: 5.16.2 – это 5.16.2.1 и дальше."""
    known = {k[0].upper() + k[1:]: v for k, v in docs.items()}.get(doc[:1].upper() + doc[1:]) if text(doc) else None
    if known is None:
        return f'документа {doc!r} нет в norm-texts.json'
    place = re.sub(r'(?:абзац\w*|приложени\w+) \d+', '', p) if text(p) else ''
    named = re.findall(r'П\.\d+|\d+(?:\.\d+)*¹?', place) + [f'приложение {n}' for n in re.findall(r'приложени\w+ (\d+)', p if text(p) else '')]
    lost = [x for x in named if x not in known['points'] and not any(y.startswith(x + '.') for y in known['points'])]
    return f'{"" if lost[0].startswith("п") else "пункта "}{", ".join(lost)} нет в документе «{doc}»' if lost else None if named else f'в «{doc}» не назван пункт'


def quote_wrong(docs, x):
    """Почему цитаты нет в документе; None – она дословна. Многоточие – пропуск, куски между ними идут в том же порядке."""
    texts = docs.get(x['doc'], {}).get('texts', {})
    keys = [k for k in texts if re.match(re.escape(k) + r'(?!\w|\.\w)', x['p'])]
    if not keys:
        return f'текста пункта {x["p"]!r} нет в norm-texts.json, цитату не сверить'
    whole = texts[max(keys, key=len)]
    source, at, parts = tight(whole), 0, []
    if not re.fullmatch(r'«.+»', x['quote'].strip(), re.S):
        return 'цитата без кавычек «»'
    for part in x['quote'].strip()[1:-1].split('…'):
        k = source.find(tight(part), at) if part.strip() else -1
        if k < 0:
            return f'цитаты нет в тексте пункта: {part.strip()[:60]!r}'
        parts.append((k, k + len(tight(part))))
        at = parts[-1][1]
    for (_, a), (b, _) in zip(parts, parts[1:]):
        if re.match(r'не(?![а-я])', loose := gap(whole, a, b)) or re.search(r'(?<![а-я])не$', loose):
            return f'многоточие скрывает «не»: пропущено {loose[:60]!r}'
    return place_wrong(whole, x['p'], parts)


def gap(whole, a, b):
    """Пропущенный в цитате текст с пробелами: a и b – места в тексте без пробелов."""
    ends = [len(tight(whole[:k])) for k in range(len(whole) + 1)]
    return whole[ends.index(a) if a in ends else 0:len(ends) - 1 - ends[::-1].index(b) if b in ends else None].strip().lower()


def place_wrong(whole, p, parts):
    """Абзац и подпункт в ссылке – те, из которых взята цитата. Подпункт цитаты – чей знак «а)» в неё попал, а если знака нет – где начинается её последний кусок."""
    m = re.search(r'абзац (\d+)', p)
    if m:
        lines, at = [len(tight(x)) for x in whole.split('\n')], int(m[1])
        a = sum(lines[:at - 1])
        if at < 1 or at > len(lines) or not all(a <= b and c <= a + lines[at - 1] for b, c in parts):
            return f'в абзаце {at} этой цитаты нет'
    named = re.findall(r'(?<![\w.])([а-я])\)', p)
    if named:
        marks = [(len(tight(whole[:m.start()])), m[1]) for m in re.finditer(r'(?<![\w(])([а-я])\) ', whole)]
        inside = [c for k, c in marks if any(a <= k < b for a, b in parts)] or [c for k, c in marks if k <= parts[-1][0]][-1:]
        if inside != named:
            return f'цитата взята из подпункта {", ".join(c + ")" for c in inside) or "без буквы"}, а назван {", ".join(c + ")" for c in named)}'
    return None


def load_extra(lessons, sources):
    """Вопросы и нормы. У каждой записи есть слайд, источник и дословная цитата, иначе сборка останавливается."""
    known, docs = {x['n']: {s['id'] for s in x['slides']} for x in lessons}, documents()
    tag = lambda t: ['разметка HTML'] if re.search(r'</?[A-Za-z][^<>]*>', re.sub('`[^`]*`', '', t)) else []        # на странице она вышла бы буквами: «<b>да</b>»
    style = lambda *parts: [f'{why} в тексте {t[:60]!r}' for t in parts for why in content.wrong(t) + tag(t)]

    def note(ref, where):
        try:
            sources.href(ref, where)
        except BuildError as error:
            return str(error).removeprefix(where + ': ')
    qa, bad = records('qa.json', QA)
    asked = {same(x['q']): f'занятие {n["n"]}' for n in lessons for x in [y for s in n['slides'] for y in s.get('qa', [])] + n['questions']}
    for x in qa:
        where = f'qa.json, {x["id"]}'
        off = [where_wrong(x, known)] + [f'пустое поле {k}' for k in ('q', 'short') if not text(x[k])]
        if not isinstance(x['more'], list) or not all(map(text, x['more'])):
            off.append('поле more – список непустых абзацев')
        if not isinstance(x['basis'], list) or not x['basis']:
            off.append('нет основания ответа')
        else:
            for b in x['basis']:
                if text(b):
                    off.append(note(b, where))
                elif isinstance(b, dict) and set(b) == {'norm', 'p'}:
                    off.append(point_wrong(docs, b['norm'], b['p']))
                elif not isinstance(b, dict) or set(b) != {'advice'} or b['advice'] is not True:       # 1 и 1.0 Python считает равными True
                    off.append(f'основание {b!r}: нужна заметка, norm и p или advice')
            if all(isinstance(b, dict) and 'advice' in b for b in x['basis']):
                off.append('в основании только совет, источника нет')
        if not any(off):
            off = style(x['q'], x['short'], *x['more']) + [f'непарная квадратная скобка в тексте {t[:60]!r}' for t in (x['q'], x['short'], *x['more']) if re.search(r'[\[\]]', re.sub(r'\[[^\[\]]+\]', '', t))]
            own = re.match(r'k(\d+)-', x['id'])
            if own and int(own[1]) != x['lesson']:
                off.append(f'по номеру это вопрос занятия {own[1]}, а записан в занятие {x["lesson"]}')
            if same(x['q']) in asked:
                off.append(f'такой вопрос уже есть: {asked[same(x["q"])]}')
            asked[same(x['q'])] = where
        bad += [f'{where}: {t}' for t in off if t]
    norms, more = records('norms.json', NORM)
    bad += more
    for x in norms:
        where = f'norms.json, {x["id"]}'
        off = [f'пустое поле {k}' for k in sorted(NORM - {'slides', 'note'}) if not text(x[k])] + ([] if isinstance(x['note'], str) else ['поле note – не строка'])
        if not isinstance(x['slides'], list) or not x['slides'] or not all(isinstance(at, dict) and set(at) == {'lesson', 'slide'} for at in x['slides']):
            off.append('поле slides – непустой список пар lesson и slide')
        else:
            off += [where_wrong(at, known) for at in x['slides']]
            off += [f'слайд {s} занятия {n} назван дважды' for (n, s), k in Counter((str(at['lesson']), str(at['slide'])) for at in x['slides']).items() if k > 1]
        if not any(off):
            of = x['group'].split(':')[0]
            off = [point_wrong(docs, x['doc'], x['p']) or quote_wrong(docs, x), note(x['ref'], where)]
            if not nbsp(x['doc']).startswith(nbsp(of)):
                off.append(f'группа «{of}» – про другой документ, а выписка из «{x["doc"]}»')
            if x['doc'] in docs and x['ref'].partition(':')[0] not in docs[x['doc']]['pages']:
                off.append(f'страница «{x["ref"]}» не об этом документе. Есть: {"; ".join(docs[x["doc"]]["pages"])}')
            off += style(x['group'], x['doc'], x['note'])      # в цитате знаки – как в документе
        bad += [f'{where}: {t}' for t in off if t]
    if bad:
        raise BuildError('; '.join(bad[:12]) + (f'; и ещё {len(bad) - 12}' if len(bad) > 12 else ''))
    return qa, norms


def task_no(title):
    """Номер задания из названия слайда или раздела: «Задание 1, шаг 2. …» и «Задание 1. …» – одно задание, «Задание 10» – другое."""
    m = re.match(r'Задание (\d+)', title)
    return m and int(m[1])


def folders_in(t, folders):
    """Какие папки «Практики» названы в тексте или в пути к файлу. Программа syft и папка `syft` пишутся одинаково, поэтому папка – это слово в коде."""
    return {f for f in folders if re.search(rf'(?:`|<code>){re.escape(f)}(?:`|</code>)|(?<![\w./-]){re.escape(f)}/[\w.-]', t)}


def names_in(t):
    """Имена файлов в тексте. «pravka-1.json … pravka-4.json» – это все четыре."""
    out = set(re.findall(r'[\w-]+\.\w+', t))
    for a, b, tail, c, d, end in re.findall(r'([\w-]*?)(\d+)(\.\w+) … ([\w-]*?)(\d+)(\.\w+)', t):
        if (a, tail) == (c, end):
            out |= {f'{a}{k}{tail}' for k in range(int(b), int(d) + 1)}
    return out


def step(title, inside):
    """Текст того шага задания, который назван в заголовке слайда: «Задание 1, шаг 2. …» – от абзаца «Шаг 2.» до следующего шага. Шагов в тетради нет – всё задание."""
    m = re.match(r'Задание \d+, шаг (\d+)', title)
    own = [x for x in re.split(r'(?=<p>Шаг \d+\.)', inside) if m and x.startswith(f'<p>Шаг {m[1]}.')]
    return ''.join(own) or inside


def strange(f, slide, inside, folder):
    """Что в записи не подтверждают ни слайд, ни задание тетради: переставленный лист или чужой файл. inside – текст задания в тетради, folder – все файлы папки."""
    own = json.dumps({k: v for k, v in slide.items() if k != 'src'}, ensure_ascii=False)
    out = [f'лист «{f["sheet"]}» на этом слайде не назван'] if f['sheet'] and f'«{f["sheet"]}»' not in own else []
    lost = [x for x in f['names'] if x.split('/')[-1] not in names_in(own) | names_in(inside)]
    whole = set(f['names']) == folder and re.search(rf'(?<![\w-]){re.escape(f["folder"])}(?![\w-])', own)        # названа только папка – тогда перечислены все её файлы
    return out + ([f'ни на слайде, ни в задании тетради не названы {", ".join(lost)}'] if lost and not whole else [])


def check_brief(x, own, items):
    """Вариант на 45 минут: лист, который он обещает раздать, выдают на последнем его слайде перед пропущенным заданием – после уже показан разбор; своя речь есть только у его слайдов."""
    at, ids, short = f'day.json, занятие {x["n"]}, короткий вариант', [s['id'] for s in x['slides']], own['short']
    there = {ids[i - 1] for i in short['slides']}
    bad = []
    for f in items:
        if 'short' in f:
            b = f['short']
            if not isinstance(b, dict) or set(b) != BRIEF or not all(map(text, b.values())):
                raise BuildError(f'{at}: в записи files к слайду {f["slide"]} поле short – это slide и t, непустые строки')
            bad += [f'{at}: слайда {b["slide"]!r} в нём нет'] if b['slide'] not in there else []
            bad += [f'{at}: слайд {f["slide"]} в нём есть, вторая карточка не нужна'] if f['slide'] in there else []
            before = [s for s in ids[:ids.index(f['slide'])] if s in there][-1:] if f['slide'] in ids else []
            if b['slide'] in there and f['slide'] in ids and f['slide'] not in there and before != [b['slide']]:
                bad.append(f'{at}: слайд {f["slide"]} пропускают, его файлы и лист выдают на последнем слайде перед ним, это {"".join(before) or "никакой"}, а записан {b["slide"]}')
        elif f['sheet'] and f'«{f["sheet"]}»' in short['t'] and f['slide'] not in there:
            bad.append(f'{at}: лист «{f["sheet"]}» обещан, а слайда {f["slide"]} в нём нет. Добавьте в запись files поле short')
    say = short.get('say', {})
    if not isinstance(say, dict) or not all(isinstance(v, list) and v and all(map(text, v)) for v in say.values()):
        raise BuildError(f'{at}: say – запись «слайд: непустой список абзацев речи»')
    return bad + [f'{at}: речь записана к слайду {k!r}, а его в варианте нет' for k in say if k not in there]


def check_files(lessons, day, practice, book):
    """Файлы «Практики» к слайдам (day.json): слайд, файл и лист тетради существуют и названы в том же задании; у каждого листа «Откройте после прогноза» и у каждой папки, названной в задании, есть запись."""
    bad, folders = [], sorted(p.name for p in practice.iterdir() if p.is_dir())
    for x in lessons:
        ids, items, seen = [s['id'] for s in x['slides']], day['lessons'][str(x['n'])].get('files'), []
        parts = book.get(f'lesson-{x["n"]}', [])
        sheets = [m[1] for t, _ in parts for m in [re.match(r'Лист «(.+?)»', t)] if m]
        if not isinstance(items, list) or not items:
            raise BuildError(f'day.json, занятие {x["n"]}: нужен непустой список files – какие файлы открывают на каких слайдах')
        for i, f in enumerate(items, 1):
            at = f'day.json, занятие {x["n"]}, files, запись {i}'
            if not isinstance(f, dict) or set(f) - {'short'} != FILE:
                raise BuildError(f'{at}: нужны поля {", ".join(sorted(FILE))}')
            if not all(map(text, (f['slide'], f['folder'], f['t']))) or not isinstance(f['sheet'], str) or not isinstance(f['names'], list) or not f['names'] or not all(map(text, f['names'])):
                raise BuildError(f'{at}: slide, folder и t – непустые строки, sheet – строка, names – непустой список имён')
            bad += [f'{at}: в занятии нет слайда {f["slide"]!r}'] if f['slide'] not in ids else [f'{at}: слайд {f["slide"]} уже описан'] if f['slide'] in seen else []
            bad += [f'{at}: в «Практике» нет файла {f["folder"]}/{name}' for name in f['names'] if not (practice / f['folder'] / name).is_file()]
            if f['sheet'] and f['sheet'] not in sheets:
                bad.append(f'{at}: в тетради нет листа «{f["sheet"]}»')
            elif f['slide'] in ids:
                s, home = x['slides'][ids.index(f['slide'])], practice / f['folder']
                no = task_no(s['title']) if s['kind'] == 'task' else None
                bad += [f'{at}, слайд {f["slide"]}: {why}' for why in strange(f, s, step(s['title'], ''.join(inside for t, inside in parts if no and task_no(t) == no)), {p.relative_to(home).as_posix() for p in home.rglob('*') if p.is_file()})]
            seen.append(f['slide'])
        given = Counter(f['sheet'] for f in items if f['sheet'])
        bad += [f'day.json, занятие {x["n"]}: лист тетради «{s}» выдают {given[s]} раз, а нужно один' for s in sheets if given[s] != 1]
        bad += check_brief(x, day['lessons'][str(x['n'])], items)
        tasks = {}
        for s in x['slides']:
            if s['kind'] == 'task':
                tasks.setdefault(task_no(s['title']), []).append(s)
        for no, group in tasks.items():
            told = json.dumps([{k: v for k, v in s.items() if k != 'src'} for s in group], ensure_ascii=False) + ''.join(inside for t, inside in parts if task_no(t) == no)
            named, own = folders_in(told, folders), {f['folder'] for f in items if f['slide'] in {s['id'] for s in group}}
            if named and not own:
                bad.append(f'day.json, занятие {x["n"]}: в задании {no} названа папка {", ".join(sorted(named))}, а записи в files нет')
            elif named and own - named:
                bad.append(f'day.json, занятие {x["n"]}: к заданию {no} записана папка {", ".join(sorted(own - named))}, а в нём названа {", ".join(sorted(named))}')
    if bad:
        raise BuildError('; '.join(bad))


# ---------- разметка ----------

def minutes(t):
    h, m = t.split(':')
    return int(h) * 60 + int(m)


def clock(t):
    return t.lstrip('0') if not t.startswith('00') else t[1:]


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
        return f'<button type="button" class="x-go" data-go="{k}">К слайду: занятие {lesson}, слайд {self.rows[k][1]}</button>'


class Site:
    """Что собирают: данные дня и адреса. base – адрес занятия на сайте, если файл открывают без сети, иначе пусто."""

    def __init__(self, ctx, qa, norms, times, said, rich, practice, base):
        self.ctx, self.qa, self.norms, self.times, self.said, self.rich, self.practice, self.base = ctx, qa, norms, {x['n']: times[x['n']] for x in ctx.lessons}, said, rich, practice, base
        self.deck = Deck(ctx.lessons)

    def url(self, href):
        return urljoin(self.base, href) if self.base else href

    def note(self, ref, where):
        """Ссылка на страницу справочника, после названия – раздел."""
        key, _, head = ref.partition(':')
        return f'<a href="{self.url(self.ctx.sources.href(ref, where))}">{e(self.ctx.sources.get(key, where)["title"])}{f", «{e(head)}»" if head else ""}</a>'

    def of_day(self, n, key):
        """Номера слайдов из day.json: late – можно пропустить, short – вариант на 45 минут."""
        return self.ctx.day['lessons'][str(n)][key]['slides']


def spoken(t, short=False):
    """Абзац ответа. Часть в квадратных скобках – подсказка ведущему, вслух её не читают: вид как у подсказок в речи."""
    whole = re.fullmatch(r'\[([^\[\]]+)\]', t.strip())
    if whole:
        return f'<p class="x-cue">{e(whole.group(1))}</p>'
    return ('<p class="short">' if short else '<p>') + re.sub(r'\[([^\[\]]+)\]', r'<span class="x-cue">\1</span>', e(t)) + '</p>'


def finder(view, hint, total, chips=()):
    b = ''.join(f'<button type="button" class="chip" data-value="{q(v)}" aria-pressed="{"false" if v else "true"}">{e(t)}</button>' for v, t in chips)
    return (f'<div class="a-find"><label class="unseen" for="f-{view}">{e(hint)}</label><input type="search" id="f-{view}" placeholder="{q(hint)}" autocomplete="off"><button type="button" data-act="clear">Очистить</button><p class="x-key">Клавиша <kbd>/</kbd> – сразу в это поле</p></div>'
            + (f'<div class="picks" role="group" aria-label="Отбор">{b}</div>' if b else '') + f'<p class="x-count" role="status" data-total="{total}">всего {total}</p><div class="x-none" hidden><span></span><button type="button" data-act="all" hidden>Показать все</button></div><div class="x-found"></div>')


def question(q_, short, more, basis, at, deck, of_slide=False):
    """at – (занятие, id слайда) или None, если вопрос задают после занятия. basis – готовая разметка: основание ответа или, если его не писали, источники слайда."""
    data = f' data-s="{deck.index[at]}"' if at else ''
    tag = f'<i class="x-tag">слайд {deck.rows[deck.index[at]][1]}</i>' if at else ''
    return (f'<details class="x-q" data-item{data}><summary>{tag}<span>{e(q_)}</span></summary><div class="x-ans">{spoken(short, True)}' + ''.join(spoken(t) for t in more)
            + (f'<p class="basis{" of-slide" if of_slide else ""}">{"Источники слайда" if of_slide else "Основание"}: {basis}</p>' if basis else '') + (deck.go(*at) if at else '') + '</div></details>')


def basis_line(site, basis, where):
    out = [site.note(b, where) if isinstance(b, str) else f'{e(b["norm"])}, {e(b["p"])}' for b in basis if isinstance(b, str) or 'norm' in b]
    return '; '.join(out + (['совет автора'] if {'advice': True} in basis else []))


def questions(site):
    out, total, deck = '', 0, site.deck
    for x in site.ctx.lessons:
        n, rows = x['n'], []
        for i, s in enumerate(x['slides'], 1):
            rows += [(i, question(y['q'], y['a'], [], basis_line(site, s.get('src', []), f'занятие {n}, слайд {s["id"]}'), (n, s['id']), deck, True)) for y in s.get('qa', [])]
        rows += [(deck.rows[deck.index[n, y['slide']]][1], question(y['q'], y['short'], y['more'], basis_line(site, y['basis'], f'qa.json, {y["id"]}'), (n, y['slide']), deck)) for y in site.qa if y['lesson'] == n]
        rows.sort(key=lambda r: r[0])                            # порядок слайдов; вопросы одного слайда – как в исходниках
        after = [question(y['q'], y['a'], [], basis_line(site, [y['src']] if isinstance(y['src'], str) else y['src'], f'занятие {n}, вопрос {i}'), None, deck) for i, y in enumerate(x['questions'], 1)]
        total += len(rows) + len(after)
        out += f'<div class="group" data-group="{n}" data-of="занятие {n}"><h3>Занятие {n}. {e(x["title"])}</h3>{"".join(r for _, r in rows)}</div>'
        out += f'<div class="group" data-group="{n}" data-of="занятие {n}, самопроверка"><h3>Занятие {n}. Вопросы для самопроверки</h3>{"".join(after)}</div>'
    chips = [('', 'Все занятия')] + [(str(x['n']), f'Занятие {x["n"]}') for x in site.ctx.lessons]
    return total, finder('questions', 'Слова из вопроса или ответа', total, chips) + out


def norms(site):
    deck, groups, out = site.deck, list(dict.fromkeys(nbsp(x['group']) for x in site.norms)), ''          # «№ 240» с обычным и с неразрывным пробелом – один документ
    for g in groups:
        out += f'<div class="group" data-group="{q(g)}"><h3>{e(g)}</h3>'
        for x in (x for x in site.norms if nbsp(x['group']) == g):
            at = [(y['lesson'], y['slide']) for y in x['slides']]
            out += (f'<article class="x-norm" data-item data-point="{q(x["p"])}" data-s="{" ".join(str(deck.index[y]) for y in at)}"><h4>{e(x["doc"])}, {e(x["p"])}</h4><blockquote>{e(x["quote"].strip())}</blockquote>' + (f'<p>{e(x["note"])}</p>' if x['note'].strip() else '')
                    + f'<div class="gos">{"".join(deck.go(*y) for y in at)}<a href="{site.url(site.ctx.sources.href(x["ref"], "norms.json, " + x["id"]))}">В справочнике</a></div></article>')
        out += '</div>'
    return finder('norms', 'Слова или номер пункта, например 5.16.2', len(site.norms), [('', 'Все документы')] + [(g, g) for g in groups]) + out


def plan(site):
    out, breaks, deck = '', {b['after']: b for b in day(site.times)}, site.deck
    for x in site.ctx.lessons:
        n, (a, b), last, rows = x['n'], site.times[x['n']], None, ''
        blocks, late, short = {y['id']: y for y in x['plan']}, site.of_day(x['n'], 'late'), site.of_day(x['n'], 'short')
        for i, s in enumerate(x['slides'], 1):
            if s['b'] != last:
                last = s['b']
                rows += f'<li class="x-part">{e(blocks[last]["t"])}</li>'
            k = deck.index[n, s['id']]
            kind = f'<em>{KINDS[s["kind"]]}</em>' if s['kind'] in KINDS else ''
            marks = ('<i class="x-late">можно пропустить</i>' if i in late else '') + ('' if i in short else '<i>нет в варианте на 45 минут</i>')
            rows += f'<li data-item data-s="{k}"><button type="button" class="row" data-go="{k}"><b>{k + 1}</b><time></time><span>{e(s["title"])}<small>слайд {i}</small>{marks}</span>{kind}<strong hidden>сейчас по плану</strong></button></li>'
        out += f'<div class="group" data-lesson="{n}"><h3><time>{clock(a)}–{clock(b)}</time><small></small> Занятие {n}. {e(x["title"])}</h3><ol class="rows-list">{rows}</ol></div>'
        if n in breaks:
            z = breaks[n]
            out += f'<p class="pause" data-pause="{n}"><time>{clock(z["start"])}–{clock(z["end"])}</time> {z["name"]}, {minutes(z["end"]) - minutes(z["start"])} минут<strong hidden>сейчас</strong><em hidden></em></p>'
    return finder('plan', 'Слова из названия слайда или речи', len(deck.rows)) + out


class Kit:
    """Тексты раздаток и плана преподавателя, разрезанные по заданиям: {раздел: [(заголовок, разметка), …]}. Первый кусок раздела называется как сам раздел."""

    def __init__(self, site):
        self.site = site

    def sections(self, name):
        where, out = f'раздатка {name}.html', {}
        doc = soup_of(read_fragment(SRC / 'kit' / f'{name}.html')[1])
        for ref in doc.find_all('ref'):
            ref.replace_with(soup_of(f'<span class="refs"> ({self.site.note(ref["s"] + (":" + ref["p"] if ref.get("p") else ""), where)})</span>'))
        for pre in doc.find_all('pre'):
            new = doc.new_tag('pre', tabindex='0')
            new.string = content.listing(pre, where, self.site.ctx.sources, self.site.practice)
            pre.replace_with(new)
        for f in doc.find_all('figure'):
            f.replace_with(soup_of('<figure class="x-fig">' + read_text(SRC / 'kit' / f'{f["data-scheme"]}.svg').replace('#1D2126', 'currentColor').replace('<svg ', '<svg role="img" ', 1) + '</figure>'))
        for t in doc.find_all('table'):
            t['class'] = ['t']
            t.wrap(doc.new_tag('div', attrs={'class': 't-wrap', 'tabindex': '0'}))
        for a in doc.select('a[href]'):
            a['href'] = self.site.url(a['href'])
        for node in doc.find_all(string=lambda t: t.find_parent(['pre', 'code', 'svg', 'a']) is None):
            node.replace_with(nbsp(str(node)))
        for s in doc.find_all('section', recursive=False):
            parts = out[s['id']] = []
            for node in list(s.children):
                if node.name in ('h2', 'h3') or node.name == 'h4' and node.get_text().startswith(CHECK):
                    parts.append((node.get_text(' ', strip=True), []))
                elif parts:
                    parts[-1][1].append(str(node))
                elif str(node).strip():
                    raise BuildError(f'{where}, раздел {s["id"]}: текст до заголовка h2 в общий суфлёр не попадёт')
        return {k: [(t, ''.join(b).strip()) for t, b in v if ''.join(b).strip()] for k, v in out.items()}


def doc_box(title, inside, tag=''):
    return f'<details class="x-doc" data-item><summary>{f"<i class=x-tag>{e(tag)}</i>" if tag else ""}<span>{e(title)}</span></summary><div class="doc-in">{inside}</div></details>'


def links(name, base):
    title, kinds = DOCS[name]
    return ''.join(f'<a class="file" href="{base}files/{name}.{k}">{title}, {k.upper()}</a>' for k in kinds)


def handout(site, x, book):
    """К каким слайдам что открыть и раздать. Время ставит сценарий – оно меняется после пересчёта; к своему слайду карточку он показывает ещё раз."""
    rows, n, items = '', x['n'], site.ctx.day['lessons'][str(x['n'])]['files']
    files = {f['slide']: f for f in items}
    where = lambda f: f'<p>Папка <code>Практика/{e(f["folder"])}</code>: {", ".join(f"<code>{e(name)}</code>" for name in f["names"])}</p>'
    for s in x['slides']:
        f, k, no = files.get(s['id']), site.deck.index[n, s['id']], task_no(s['title']) if s['kind'] == 'task' else None
        for b in (b for b in items if b.get('short', {}).get('slide') == s['id']):                    # на самом слайде эту карточку видно только в варианте на 45 минут
            rows += (f'<div class="x-take" data-s="{k}" data-brief><h4>{e(s["title"])}</h4>{where(b)}' + (f'<p class="x-sheet">Вариант на 45 минут, после прогноза: лист «{e(b["sheet"])}»</p>' if b['sheet'] else '<p class="x-sheet">Вариант на 45 минут</p>')
                     + f'<p>{site.rich(b["short"]["t"])}</p><p class="when">Когда: только в варианте на 45 минут, на слайде {k + 1} {site.deck.go(n, s["id"])}</p></div>')
        if not f and no is None:
            continue
        said = where(f) if f else ''
        if no is not None:
            said += f'<p>Тетрадь, занятие {n}: {", ".join(f"«{e(t)}»" for t, _ in book[f"lesson-{n}"] if task_no(t) == no)}</p>'
        if f and f['sheet']:
            said += f'<p class="x-sheet">После прогноза: лист «{e(f["sheet"])}»</p>'
        said += f'<p>{site.rich(f["t"])}</p>' if f else ''
        rows += f'<div class="x-take" data-s="{k}"><h4>{e(s["title"])}</h4>{said}<p class="when">Когда: к слайду {k + 1}, <time data-at="{k}"></time> {site.deck.go(n, s["id"])}</p></div>'
    return f'<div class="hand">{rows}</div>'


def shorter(site, x):
    """Слайды, которые пропускают при отставании, и вариант на 45 минут – кнопками."""
    n, own = x['n'], site.ctx.day['lessons'][str(x['n'])]
    go = lambda key: '<p class="x-jumps">' + ' '.join(f'<button type="button" class="x-go" data-go="{k}">{k + 1}<small>слайд {i}</small></button>' for i in site.of_day(n, key) for k in [site.deck.index[n, x['slides'][i - 1]['id']]]) + '</p>'
    return (f'<h3>Отстаёте на 5–10 минут</h3><p>Пропустите эти слайды, освободится {own["late"]["min"]} мин.</p>{go("late")}'
            f'<h3>Есть только 45 минут</h3><p>{site.rich(own["short"]["t"])}</p><p>Откройте слайд, с которого начинаете, и нажмите «Начинаем сейчас», а если занятие уже идёт – «Пересчитать». Под сообщением появится кнопка «Вариант на 45 минут»: «Вперёд» пойдёт только по этим слайдам, и время разложится на них.</p>{go("short")}')


def materials(site):
    kit, base = Kit(site), site.base
    plan_, book, blanks = (kit.sections(n) for n in ('teacher-plan', 'workbook', 'blanks'))
    out, total, used = '', 0, set()

    def group(key, title, boxes, extra=''):
        nonlocal out, total
        total += len(boxes)
        of = {'common': 'ко всем занятиям', 'workbook': 'тетрадь', 'blanks': 'бланки'}.get(key, f'занятие {key}')          # подпись в общем списке найденного
        out += f'<div class="group" data-group="{key}" data-of="{of}"><h3>{e(title)}</h3>{extra}{"".join(boxes)}</div>'
    check_files(site.ctx.lessons, site.ctx.day, site.practice, book)
    for x in site.ctx.lessons:
        n = x['n']
        for name, parts in (('teacher-plan', plan_), ('workbook', book)):
            have = {task_no(t) for t, _ in parts.get(f'lesson-{n}', [])}
            lost = sorted({task_no(s['title']) or 0 for s in x['slides'] if s['kind'] == 'task'} - have)
            if lost:
                raise BuildError(f'{name}.html, раздел lesson-{n}: нет подзаголовков «Задание {", ".join(map(str, lost))}. …», а в слайдах такие задания есть. Номер 0 – название слайда не начинается со слова «Задание»')
        (_, course), *rest = plan_[f'lesson-{n}']
        if task_no(plan_[f'lesson-{n}'][0][0]):
            raise BuildError(f'teacher-plan.html, раздел lesson-{n}: под заголовком h2 нет хода занятия')
        used.add(f'lesson-{n}')
        boxes = [doc_box('Что открыть и раздать', handout(site, x, book), 'раздать')]
        boxes += [doc_box(t, inside, 'ответы') for t, inside in rest if task_no(t) or t.startswith(CHECK)]
        boxes += [doc_box('Ход занятия по минутам', course, 'ход'), doc_box('Если времени мало', shorter(site, x), 'время')]
        boxes += [doc_box(t, inside, 'совет') for t, inside in rest if not task_no(t) and not t.startswith((CHECK, 'Если времени мало'))]
        group(n, f'Занятие {n}. {x["title"]}', boxes)
    group('common', 'Ко всем занятиям', [doc_box(*part) for k, parts in plan_.items() if k not in used for part in parts], f'<p class="files">{links("teacher-plan", base)}</p>')
    group('workbook', 'Рабочая тетрадь слушателя', [doc_box(t, inside, k.replace('lesson-', 'занятие ') if '-' in k else '') for k, parts in book.items() for t, inside in parts], f'<p class="files">{links("workbook", base)}</p>')
    group('blanks', 'Бланки', [doc_box(*part) for parts in blanks.values() for part in parts], f'<p class="files">{links("blanks", base)}</p>')
    chips = [('', 'Всё')] + [(str(x['n']), f'Занятие {x["n"]}') for x in site.ctx.lessons] + [('common', 'Ко всем'), ('workbook', 'Тетрадь'), ('blanks', 'Бланки')]
    return finder('materials', 'Слова из ответов, тетради или бланков', total, chips) + out


def talk(site):
    rows, lessons = [], []
    for x in site.ctx.lessons:
        n, blocks = x['n'], {b['id']: b['t'] for b in x['plan']}
        brief = site.ctx.day['lessons'][str(n)]['short'].get('say', {})                  # речь слайда в варианте на 45 минут, если она другая
        marks = {key: [site.deck.index[n, x['slides'][i - 1]['id']] for i in site.of_day(n, key)] for key in ('late', 'short')}
        rows += [dict(n=n, i=i, title=nbsp(s['title']), min=s['min'], block=nbsp(blocks[s['b']]), say=[nbsp(t) for t in site.said(s)], warn=nbsp(s.get('warn') or ''), **({'brief': [nbsp(t) for t in site.said({**s, 'say': brief[s['id']]})]} if s['id'] in brief else {})) for i, s in enumerate(x['slides'], 1)]
        lessons.append(dict(n=n, title=nbsp(x['title']), start=minutes(site.times[n][0]), end=minutes(site.times[n][1]), **marks))
    return dict(lessons=lessons, pauses=[dict(after=b['after'], start=minutes(b['start']), end=minutes(b['end']), name=b['name'].lower()) for b in day(site.times)], slides=rows)


def body(site):
    ctx, base, deck, kit = site.ctx, site.base, site.deck, materials(site)                   # раздатки первыми: здесь проверяются данные дня, из них же берётся короткий вариант
    show = '\n'.join(re.sub(r' id="s(\d+)" data-id=', rf' id="a{x["n"]}-\1" data-id=', slides.deck(x, ctx)) for x in ctx.lessons)
    data = pack(talk(site), 'общий суфлёр')
    total, asked = questions(site)
    tab = lambda key, name, small: f'<button type="button" data-view="{key}">{name}<small>{small}</small></button>'
    home = f'<a href="{base}teacher.html" aria-label="Страница преподавателя" title="Страница преподавателя">⌂</a>'
    where = ('Ссылки на DOCX и PDF ведут на сайт. В архиве преподавателя раздатки и папка «Практика» лежат в соседней папке «Слушателям».' if base else f'Рядом с текстами – ссылки на файлы для печати. Папка «Практика» лежит в <a href="files/student.zip" download>student.zip</a>.')
    here = ('Тексты открываются без сети.' if base else 'Тексты открываются здесь же.') + ' В них номер слайда – внутри занятия, как на самом слайде.'
    view = lambda key, title, lead, inside: f'<section class="view" id="v-{key}" hidden><h2>{title}</h2><p class="lead">{lead}</p>{inside}</section>'
    html = f'''<header class="a-top"><h1 class="unseen">Общий суфлёр на все занятия</h1>
<div class="a-bar"><button type="button" class="a-pos" data-act="where" title="Открыть план"><b>1</b><span>из {len(deck.rows)}<small></small></span></button>
<div class="a-clock"><b></b><span class="a-state"></span><span class="a-day"></span></div>
<button type="button" data-act="fit" title="Разложить оставшиеся слайды до конца занятия">Пересчитать</button><button type="button" data-act="start" title="Занятие идёт не по расписанию: считать время с этой минуты">Начинаем сейчас</button><button type="button" data-act="reset" title="Вернуть время по расписанию" hidden>Сброс</button>
<button type="button" class="a-more" data-act="tools" aria-expanded="false">Ещё<small class="a-seen" hidden></small></button></div>
<div class="a-two"><nav class="a-tabs" aria-label="Разделы суфлёра">{tab("slides", "Слайды", "речь")}{tab("questions", "Вопросы", f"{total} с ответами")}{tab("norms", "Нормы", f"{len(site.norms)} выписок")}{tab("plan", "План", "весь день")}{tab("materials", "Материалы", "ответы, раздатки")}</nav>
<div class="a-tools"><button type="button" data-act="screen" title="Слушатели видят только слайды, речь остаётся здесь">Окно для слушателей<small class="a-seen" hidden></small></button><button type="button" data-act="only" aria-pressed="false">Только речь</button><button type="button" data-act="less" aria-label="Мельче">А−</button><button type="button" data-act="more" aria-label="Крупнее">А+</button><button type="button" data-act="theme" aria-label="Сменить тему">◐</button>{home}</div></div>
<div class="a-line" aria-hidden="true"><i></i></div><p class="a-other" role="status" hidden><span></span><button type="button" data-act="take" title="Слайд в зале не сменится: на него перейдёт суфлёр">Забрать окно</button></p><p class="a-told" role="status" hidden></p><p class="a-offer" hidden><button type="button" data-act="brief" title="Оставить только слайды короткого варианта">Вариант на 45 минут</button></p></header>
<main>
<section class="view" id="v-slides"><div class="s-head" tabindex="-1"><p class="s-block"></p><h2></h2><p class="s-time"></p><p class="s-marks" hidden></p></div>
<div class="thumb">{show}</div>
<div class="s-say"></div>
<div class="s-more"><div class="s-take" hidden><h3>Что открыть и раздать</h3><div></div></div><div class="s-qa" hidden><h3>Если спросят</h3><div></div></div><div class="s-no" hidden><h3>Чего не говорить</h3><p></p></div><details class="s-norms" hidden><summary></summary><div></div></details><p class="x-key s-keys">Стрелки, PageDown, пробел и кликер сразу открывают другой слайд, поэтому длинную речь прокручивайте колесом.</p></div></section>
{view("questions", "Вопросы и ответы", "На зелёном – что сказать сразу, ниже подробности.", asked)}
{view("norms", "Нормы дословно", "Цитаты с номерами пунктов. Поиск понимает номер: 5.16 найдёт 5.16.2.2, но не 5.1.", norms(site))}
{view("plan", "План дня", "Время московское. Нажмите на строку – откроется слайд. Начали позже или отстали – откройте свой слайд и нажмите «Пересчитать»: оставшиеся слайды уложатся до конца занятия. Если занятие идёт не по расписанию, нажмите «Начинаем сейчас». «Сброс» вернёт расписание. Отмечены слайды, которые можно пропустить, и те, которых нет в варианте на 45 минут. Кнопка этого варианта появляется под сообщением после «Пересчитать» и «Начинаем сейчас».", plan(site))}
{view("materials", "Материалы", f'{here}<span class="x-wide"> {where}</span>', kit + f'<p class="lead x-slim">{where}</p>')}
</main>
<footer class="a-nav"><div class="a-next"><button type="button" data-act="return" hidden></button><span class="a-place" hidden><button type="button" data-act="place"></button><button type="button" data-act="forget" aria-label="Не возвращаться, убрать кнопку" title="Не возвращаться, убрать кнопку">×</button></span><p></p></div><button type="button" data-act="back"></button><button type="button" class="main" data-act="on"></button></footer>
<div class="screen"><div class="mat"></div><p class="lost" hidden>Связь с суфлёром потеряна. Это окно можно закрыть.</p></div>
<script type="application/json" id="talk">{data}</script>'''
    return re.sub(r'<a (?=[^>]*href="(?!#))(?![^>]*(?:target=| download>))', '<a target="_blank" rel="noopener" ', re.sub(r'(<a [^>]*?) rel="noopener"', r'\1', html))
