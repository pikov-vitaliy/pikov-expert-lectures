"""Готовые таблицы и карточки из данных: процессы, сквозной пример, документы, матрица, самопроверка, тренировка, источники."""
import re
from html import escape

from core import KINDS, BuildError

GROUPS = ['Основа', 'Замысел', 'Компоненты', 'Код', 'Сборка', 'Проверка', 'Выпуск', 'Эксплуатация']
DIRS = ['Руководство', 'Подтверждения по процессам', 'Средства разработки и анализа', 'Соответствие работы Руководству', 'Инструментальный контроль', 'Сотрудники']
SCHEME = {'5.10': 'sast', '5.11': 'fuzz', '5.13': 'build', '5.16': 'component', '5.20': 'risk', '5.24': 'vuln'}   # схема внутри карточки процесса
e = lambda t: escape(str(t), quote=False)
q = lambda t: escape(str(t), quote=True)


def anchor(n):
    return 'p' + n.replace('.', '-')


def low(t):
    return t.lower().replace('ё', 'е')


def order(n):
    return tuple(int(x) for x in n.split('.'))


def chips(name, items, label):
    b = ''.join(f'<button class="chip" type="button" data-value="{q(v)}" aria-pressed="{"true" if not v else "false"}">{e(t)}</button>' for v, t in items)
    return f'<div class="chips" role="group" aria-label="{q(label)}" data-filter="{name}">{b}</div>'


def tools(target, total, word, search, *groups):
    return (f'<div class="tools" data-tools="{target}"><input type="search" placeholder="{q(search)}" aria-label="{q(search)}">'
            f'{"".join(groups)}<span class="count" aria-live="polite" data-total="{total}" data-word="{word}">{total}</span></div>')


def processes(ctx, page):
    procs, ev = ctx.processes, {x['id']: x for x in ctx.route['route']}
    out = [tools('procs', len(procs), 'процессов', 'Номер, название или документ', chips('group', [('', 'Все')] + [(g, g) for g in GROUPS], 'Группа процессов')), '<div id="procs">']
    for p in procs:
        pid, S = anchor(p['n']), ctx.sources
        def ref(refs):
            return f' <span class="refs">({S.many(refs, p["n"])})</span>' if refs else ''
        def art(items, title):
            if not items:
                return ''
            rows = ''.join(f'<li>{e(x["t"])} <span class="kind">{e(x["p"])}{", " + KINDS.get(x["kind"], x["kind"]) if x.get("kind") else ""}</span></li>' for x in items)
            return f'<h4>{title}</h4><ul>{rows}</ul>'
        asks = ''.join(f'<tr><td>{e(a["q"])}<br><span class="kind">{e(a["who"])}</span></td><td>{e(a["show"])}</td><td>{e(a["enough"])}{ref(a["ref"])}<br><span class="kind">{e(a["layer"])}</span></td></tr>' for a in p['ask'])
        events = p['example']['event'] if isinstance(p['example']['event'], list) else [p['example']['event']]
        steps = ''
        for x in events:
            if x not in ev:
                raise BuildError(f'процесс {p["n"]}: события «{x}» нет в route.json')
            day = ev[x]['day']
            steps += f'<p><b>{e(ev[x]["title"])}</b>{", день " + e(day) if day[0].isdigit() else ", " + e(day)}. {e(ev[x]["t"])}</p>'
        rm = p['remark']
        std = ''.join(f'<li><b>{e(x["name"])}</b> – {e(x["why"])}</li>' for x in p['std'])
        more = ''.join(f'<li><a href="{q(x["u"])}" rel="noopener">{e(x["t"])}</a></li>' for x in p['more'])
        words = low(' '.join([p['n'], p['name'], p['short'], p['group'], p['why']] + [x['t'] + ' ' + x['p'] for x in p['docs'] + p['records']]))
        out.append(f'''<details class="proc" id="{pid}" data-group="{q(p['group'])}" data-text="{q(words)}">
<summary><span class="n">{p['n']}</span><h3>{e(p['name'])}</h3><span class="g">{e(p['group'])}</span><p class="w">{e(p['why'])}</p></summary>
<div class="in">{art(p['docs'], 'Документы')}{art(p['records'], 'Записи')}
<h4>О чём спросят</h4>
<div class="table-wrap" tabindex="0" role="region" aria-label="Вопросы по процессу {p['n']}"><table><thead><tr><th scope="col">Вопрос и кому</th><th scope="col">Что показать</th><th scope="col">Чего достаточно</th></tr></thead><tbody>{asks}</tbody></table></div>
<div class="pair"><div class="bad"><h4>Пример замечания</h4><p>{e(rm['t'])}{ref(rm['ref'])}</p></div><div class="good"><h4>Рекомендация</h4><p>{e(p['tip'])}</p></div></div>
<h4>В учебном примере</h4>{steps}{ctx.scheme(SCHEME[p['n']], page.slug) if p['n'] in SCHEME else ''}
{f'<h4>Оговорка</h4><p>{e(p["soft"])}</p>' if p['soft'] else ''}{f'<h4>Какие стандарты уточняют</h4><ul>{std}</ul>' if std else ''}{f'<h4>Подробнее на pikov.expert</h4><ul>{more}</ul>' if more else ''}
</div></details>''')
    out.append('</div><p class="none" id="procs-none" hidden>Ничего не нашлось. Попробуйте номер процесса или другое слово.</p>')
    return '\n'.join(out)


def route(ctx, page):
    rows = []
    for x in ctx.route['route']:
        day = x['day']
        ps = ' '.join(f'<a class="p-no" href="#{anchor(p)}">{p}</a>' for p in x['p']) or ('<span class="kind">сертификация средства</span>' if x['track'] == 'средство' else '<span class="kind">развилка</span>')
        more = ''.join(f'<li><b>{e(o["answer"])}</b> – {e(o["do"])}</li>' for o in x['out'])
        refs = f' <span class="refs">({ctx.sources.many(x["ref"], x["id"])})</span>' if x['ref'] else ''
        rows.append(f'<tr data-track="{q(x["track"])}" data-kind="{q(x["kind"])}"><td><span class="p-no">{e(day)}</span></td><td>{ps}</td><td><b>{e(x["title"])}</b><p>{e(x["t"])}{refs}</p>{f"<ul>{more}</ul>" if more else ""}</td><td><span class="kind">{KINDS[x["kind"]]}</span></td></tr>')
    return ('<div class="tools" data-tools="route-rows">' + chips('track', [('', 'Всё'), ('процессы', '25 процессов'), ('средство', 'Сертификация средства')], 'Что показать')
            + f'<span class="count" aria-live="polite" data-total="{len(rows)}" data-word="событий">{len(rows)}</span></div>'
            '<div class="table-wrap" tabindex="0" role="region" aria-label="Маршрут запроса № 142"><table><thead><tr><th scope="col">День</th><th scope="col">Процесс</th><th scope="col">Что произошло и что осталось</th><th scope="col">Вид</th></tr></thead>'
            f'<tbody id="route-rows">{"".join(rows)}</tbody></table></div>')


def docs51(ctx, page):
    d = ctx.docs51

    def full(x):
        return '' if low(x['short']) == low(x['name']) else f'<p>{e(x["name"])}</p>'
    kinds = sorted({x['kind'] for x in d}, key=lambda k: (-sum(1 for x in d if x['kind'] == k), k))
    rows = ''.join(f'<tr data-kind="{q(x["kind"])}" data-text="{q(low(x["name"] + " " + x["short"] + " " + x["p"]))}"><td class="p-no">{x["n"]}</td><td><b>{e(x["short"])}</b>{full(x)}</td>'
                   f'<td><a class="p-no" href="processes.html#{anchor(".".join(x["p"].split(".")[:2]))}">{e(x["p"])}</a></td><td><span class="kind">{e(x["kind"])}</span></td></tr>' for x in d)
    options = ''.join(f'<option value="{q(k)}">{e(k)} – {sum(1 for x in d if x["kind"] == k)}</option>' for k in kinds)
    return (tools('docs-rows', len(d), 'документов', 'Название или пункт стандарта', f'<label class="unseen" for="docs-kind">Вид документа</label><select id="docs-kind" data-filter="kind"><option value="">Все виды</option>{options}</select>')
            + '<div class="table-wrap tall" tabindex="0" role="region" aria-label="Учебная подборка из 51 документа"><table><thead><tr><th scope="col">№</th><th scope="col">Документ</th><th scope="col">Пункт</th><th scope="col">Вид</th></tr></thead>'
            f'<tbody id="docs-rows">{rows}</tbody></table></div>')


def artifact(text):
    """Название артефакта без описания его содержания."""
    name = re.split(r'[.:;]\s', text, maxsplit=1)[0]
    return re.split(r', (?=(?:должн|долж[её]н|может|могут|как минимум))', name, maxsplit=1)[0].rstrip('.')


def block(title, whose, rows):
    return (f'<details class="qa"><summary>{title} <span class="kind">требований: {rows.count("<tr>")}</span></summary><div class="table-wrap" tabindex="0" role="region" aria-label="Требования {whose}"><table><thead><tr><th scope="col">Пункт</th>'
            f'<th scope="col">Требование своими словами</th><th scope="col">Где описывают</th><th scope="col">Чем подтверждают</th></tr></thead><tbody>{rows}</tbody></table></div></details>')


def matrix(ctx, page):
    m = ctx.matrix
    names = {p['n']: p['short'] for p in ctx.processes}
    art = {x['p']: artifact(x['t']) for p in ctx.processes for x in p['docs'] + p['records']}

    def proof(r):
        lost = [p for p in r['evidence'] if p[0].isdigit() and p not in art]
        if lost:
            raise BuildError(f'matrix.json, {r["req"]}: артефакта {", ".join(lost)} нет в processes.json')
        return '<br>'.join(f'<span class="p-no">{p}</span> {e(art[p])}' if p in art else e(p) for p in r['evidence'])
    out = []
    for n in sorted(names, key=order):
        rows = ''
        for r in (x for x in m['requirements'] if x['req'].startswith(n + '.')):
            must = '' if r['must'] == 'обязательно' else f'<br><span class="kind">{e(r["must"])}</span>'
            scope = f'<br><span class="kind">{e(r["scope"])}</span>' if r['scope'] else ''
            given = f'<br><span class="kind">учесть: {e(", ".join(r["inputs"]))}</span>' if r['inputs'] else ''
            rows += f'<tr><td class="p-no">{r["req"]}</td><td>{e(r["text"])}{must}{scope}{given}</td><td>{e("; ".join(r["doc"]))}</td><td>{proof(r)}</td></tr>'
        out.append(block(f'{n} {e(names[n])}', f'процесса {n}', rows))
    shown = sum(x.count('<tr><td') for x in out)
    if shown != len(m['requirements']):
        raise BuildError(f'matrix.json: требований {len(m["requirements"])}, а в таблицу попало {shown}')
    rest = ''.join(f'<tr><td class="p-no">{r["req"]}</td><td>{e(r["text"])}<br><span class="kind">{e(r["scope"] or "все процессы")}</span></td><td>{e("; ".join(r["doc"]))}</td><td>{e(", ".join(r["evidence"]) or "стандарт не называет")}</td></tr>' for r in m['general'])
    out.append(block('Общие пункты раздела 4', 'раздела 4', rest))
    given = sum(1 for r in m['requirements'] if r['inputs'])
    out.append(f'<p class="kind">После слова «учесть» стоят артефакты, которые называет сам стандарт: они есть в {given} требованиях из {len(m["requirements"])}. Столбцы «Где описывают» и «Чем подтверждают» подобрал автор сайта по смыслу стандарта: такой таблицы в самом ГОСТ Р 56939-2024 нет.</p>')
    return '\n'.join(out)


def selfcheck(ctx, page):
    out = ['<form class="check" id="check-form" novalidate>']
    for d, name in enumerate(DIRS, 1):
        items = [x for x in ctx.selfcheck if x['dir'] == d]
        if not items:
            raise BuildError(f'selfcheck.json: нет вопросов по направлению {d}')
        out.append(f'<fieldset data-dir="{d}"><legend>{d}. {e(name)}</legend>')
        for x in items:
            i = x['id']
            radios = ''.join(f'<label><input type="radio" name="q{i}" value="{v}"><span>{t}</span></label>' for v, t in ((2, 'да'), (1, 'частично'), (0, 'нет')))
            refs = f' <span class="refs">({ctx.sources.many(x["ref"], "вопрос " + str(i))})</span>' if x['ref'] else ''
            out.append(f'<div class="q" role="radiogroup" aria-labelledby="q{i}-t"><p id="q{i}-t"><b class="p-no">{i}</b> {e(x["q"])}{refs}</p><p class="show">Под рукой: {e(x["show"])}</p><div class="ans">{radios}</div><p class="todo" hidden>С чего начать: {e(x["if_no"])}</p></div>')
        out.append('</fieldset>')
    shown = sum(x.startswith('<div class="q"') for x in out)
    if shown != len(ctx.selfcheck):
        raise BuildError(f'selfcheck.json: вопросов {len(ctx.selfcheck)}, а в самопроверку попало {shown}')
    bars = ''.join(f'<li data-dir="{d}"><span>{e(n)}</span><b></b><i></i></li>' for d, n in enumerate(DIRS, 1))
    out.append(f'<div class="sum" aria-live="polite"><h3>Предварительная диагностика</h3><p class="state">Ответьте на вопросы – здесь появится картина по шести направлениям.</p><ol class="bars">{bars}</ol><div class="first" hidden><h4>Начните с этого</h4><ol></ol></div>'
               '<div class="btns"><button class="btn" type="button" data-act="print">Напечатать</button><button class="btn" type="button" data-act="reset">Начать заново</button></div>'
               '<p class="kind">Ответы хранятся только в этом браузере и никуда не отправляются. Соответствие оценивает орган по сертификации, а не этот список.</p></div></form>')
    return '\n'.join(out)


def drill(ctx, page):
    cards = []
    for p in ctx.processes:
        for a in p['ask']:
            refs = f' <span class="refs">({ctx.sources.many(a["ref"], p["n"])})</span>' if a['ref'] else ''
            cards.append(f'<article class="ask" data-group="{q(p["group"])}" hidden><p class="kind"><a href="processes.html#{anchor(p["n"])}">{p["n"]} {e(p["short"])}</a> – {e(a["who"])}</p><h3>{e(a["q"])}</h3>'
                         f'<div class="a" hidden><p><b>Показать:</b> {e(a["show"])}</p><p><b>Достаточно:</b> {e(a["enough"])}{refs}</p><p class="kind">{e(a["layer"])}</p></div></article>')
    first = cards[0].replace(' hidden>', '>', 1)
    return (f'<div class="drill" id="drill" data-total="{len(cards)}">' + chips('group', [('', 'Все')] + [(g, g) for g in GROUPS], 'Группа процессов')
            + f'<div class="deck">{first}{"".join(cards[1:])}</div><div class="btns"><button class="btn main" type="button" data-act="open">Показать ответ</button><button class="btn" type="button" data-act="next">Другой вопрос</button><span class="count" aria-live="polite"></span></div></div>')


BOOKS = {'sources-norms': ['o240', 'o230', 'o55', 'o9', 'o172', 'o121', 'o148', 'o117', 'o137', 'o76'], 'sources-standards': ['g56939', 'g71207', 'g71206'],
         'sources-methods': ['metod', 'b7220', 'b7219', 'b821', 'b757'], 'sources-conference': ['conf1', 'conf2', 'reestr']}


def books(ctx, name):
    named = [k for v in BOOKS.values() for k in v]
    keys = BOOKS.get(name) or [k for k in ctx.sources.items if k not in named]
    out = []
    for k in keys:
        x = ctx.sources.get(k, name)
        url = x.get('url')
        link = f'<a href="{q(url)}" rel="noopener">{e(url if len(url) < 78 else url[:75] + "…")}</a>' if url else '<span>Открытой страницы с текстом нет</span>'
        edition = f' {e(x["edition"][0].upper() + x["edition"][1:])}.' if x.get('edition') else ''
        note = f'<p>{e(x["note"])}</p>' if x.get('note') else ''
        out.append(f'<li id="{k}"><p><b>{e(x["title"])}</b>.{edition}</p>{note}<p>{link}</p><p class="kind">проверено {e(x["checked"])}</p></li>')
    return f'<ul class="books">{"".join(out)}</ul>'


def make(ctx, name, page):
    if name in BOOKS or name == 'sources-other':
        return books(ctx, name)
    kinds = dict(processes=processes, route=route, docs51=docs51, matrix=matrix, selfcheck=selfcheck, drill=drill)
    if name not in kinds:
        raise BuildError(f'{page.slug}: таблицы «{name}» нет')
    return kinds[name](ctx, page)
