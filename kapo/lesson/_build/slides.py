"""Слайды занятий: каждый вид слайда – готовый HTML на листе 1280×720."""
from html import escape
from pathlib import Path

import schemes
from core import BuildError, nbsp

FONT = Path(__file__).parents[1] / 'assets' / 'fonts' / 'golos-text.woff2'
MONO = .6                                          # ширина знака JetBrains Mono в долях кегля

e = lambda t: escape(nbsp(str(t)), quote=False)


def weight(s):
    """Сколько знаков на слайде: от этого зависит кегль."""
    n = 0
    for k in ('text', 'items', 'rows', 'points', 'left', 'right', 'do', 'goal', 'out', 'hint', 'note', 'end', 'foot', 'doc', 'record', 'ask', 'remark', 'notes', 'hints'):
        v = s.get(k)
        n += len(str(v)) if v else 0
    return n


def dense(s, a, b):
    n = weight(s)
    return ' d2' if n > b else ' d1' if n > a else ' d0' if n < a * .62 else ''


def span(text, size, bold=False):
    return schemes.width(nbsp(str(text)), size, FONT, bold)


def lines(text, size, room, bold=False):
    """Сколько строк займёт текст: слова раскладываются по ширинам букв шрифта, как это делает браузер."""
    n, used, gap = 1, 0, span(' ', size, bold)
    for word in nbsp(str(text)).split(' '):
        w = schemes.width(word, size, FONT, bold)
        if used and used + gap + w > room:
            n, used = n + 1, w
        else:
            used += w + (gap if used else 0)
    return n


def columns(head, rows, size, pad, total):
    """Ширины столбцов по правилу автоматической таблицы: каждому – самое длинное слово, остаток – по длине текста."""
    least, most = [], []
    for i, h in enumerate(head):
        cells = [str(r[i]) for r in rows]
        words = [span(w, size, i == 0) for c in cells for w in nbsp(c).split(' ')] + [len(w) * 17 * MONO for w in h.split(' ')]
        whole = [span(c, size, i == 0) for c in cells] + [len(h) * 17 * MONO]
        least.append(max(words) + pad)
        most.append(max(whole) + pad)
    if sum(most) <= total:
        return [m + (total - sum(most)) * m / sum(most) for m in most]
    extra = [b - a for a, b in zip(least, most)]
    return [a + max(0, total - sum(least)) * x / (sum(extra) or 1) for a, x in zip(least, extra)]


def table_size(s, less):
    """Самый крупный кегль, при котором таблица помещается под заголовком."""
    room = 470 - less - 46 * (lines(s['title'], 42, 1120, True) - 1)

    def high(size, pad_y, pad_x):
        wide = columns(s['head'], s['rows'], size, pad_x, 1150)
        top = max(-(-len(h) * 17 * MONO // (w - pad_x)) for h, w in zip(s['head'], wide)) * 22 + 23
        return top + sum(max(lines(c, size, w - pad_x, i == 0) for i, (c, w) in enumerate(zip(r, wide))) * size * 1.32 + pad_y + 1 for r in s['rows'])
    sizes = ((' d0', 25, 30, 37), ('', 23, 22, 33), (' d1', 21, 18, 29), (' d2', 19.5, 14, 27), (' d3', 18, 10, 25))
    return next((c for c, z, y, x in sizes if high(z, y, x) <= room), ' d3')


def fit(sizes, high, room):
    """Самый крупный кегль, при котором оценка высоты помещается в место на слайде."""
    return next((cls for cls, size in sizes if high(size) <= room), sizes[-1][0])


def process_size(s, example, less):
    room = 486 - less - (16 if lines(s['title'], 38, 1010, True) > 1 else 0)
    pair = lambda a, b, size: 46 + max(lines(a, size, 523), lines(b, size, 523)) * size * 1.34
    return fit(((' d0', 24.5), ('', 22.5), (' d1', 21), (' d2', 19.5), (' d3', 18.5)),
               lambda z: pair(s['doc'], s['record'], z) + pair(s['ask'], s['remark'], z) + 46 + lines(example, z, 1108) * z * 1.34 + 24, room)


def answer_size(s, less):
    room = 486 - less - 46 * (lines(s['title'], 42, 1120, True) - 1) - ((26 + lines(s['note'], 23, 1056) * 32) if s.get('note') else 0)
    return fit(((' d0', 27), ('', 25), (' d1', 23), (' d2', 21), (' d3', 19.5)),
               lambda z: sum(lines(x, z, 1092) * z * 1.36 + 13 + (6 if z > 25 else 0) for x in s['items']), room)


def points(items, tag='ul', cls=''):
    return f'<{tag} class="{cls}">' + ''.join(f'<li>{e(x)}</li>' for x in items) + f'</{tag}>' if items else ''


def body(s, ctx, lesson, less=0):
    """less – на сколько точек места меньше из-за длинной строки источников внизу."""
    k = s['kind']
    if k == 'cover':
        return f'<div class="cov"><p class="cov-no">Занятие {lesson["n"]}</p><h2>{e(s["title"])}</h2><p class="sub">{e(s.get("sub", ""))}</p><p class="cov-by">{e(lesson["kind"])} · {lesson["min"]} минут<br>Виталий Пиков</p></div><div class="cov-art">{ctx.cover_art}</div>'
    if k == 'part':
        return f'<div class="part"><span class="part-no">{e(s["no"])}</span><h2>{e(s["title"])}</h2>{points(s.get("items", []))}</div>'
    if k == 'thesis':
        return f'<h2 class="big">{e(s["title"])}</h2><p class="text">{e(s["text"])}</p>{points(s.get("points", []), cls="pts")}'
    if k == 'list':
        rows = ''.join(f'<li><b>{e(x["h"])}</b><span>{e(x["t"])}</span></li>' for x in s['items'])
        return f'<h2>{e(s["title"])}</h2><ul class="rows{dense(s, 520, 700)}">{rows}</ul>'
    if k == 'cards':
        n = len(s['items'])
        cells = ''.join(f'<li><b>{e(x["h"])}</b><span>{e(x["t"])}</span></li>' for x in s['items'])
        return f'<h2>{e(s["title"])}</h2><ul class="grid c{3 if n in (3, 5, 6) else 2}{dense(s, 560, 780)}">{cells}</ul>'
    if k == 'table':
        head = ''.join(f'<th>{e(x)}</th>' for x in s['head'])
        rows = ''.join('<tr>' + ''.join(f'<td>{e(x)}</td>' for x in r) + '</tr>' for r in s['rows'])
        return f'<h2>{e(s["title"])}</h2><table class="n{len(s["head"])}{table_size(s, less)}"><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table>'
    if k == 'steps':
        rows = ''.join(f'<li><b>{e(x["h"])}</b><span>{e(x["t"])}</span>{"<i>" + e(x["term"]) + "</i>" if x.get("term") else ""}</li>' for x in s['items'])
        return f'<h2>{e(s["title"])}</h2><ol class="steps{" two" if len(s["items"]) > 4 else ""}{dense(s, 620, 860)}" style="--rows:{(len(s["items"]) + 1) // 2}">{rows}</ol>'
    if k == 'compare':
        side = lambda x: f'<div class="{x.get("tone", "plain")}"><h3>{e(x["h"])}</h3>{points(x["items"])}</div>'
        end = f'<p class="end">{e(s["end"])}</p>' if s.get('end') else ''
        return f'<h2>{e(s["title"])}</h2><div class="cmp{dense(s, 700, 960)}">{side(s["left"])}{side(s["right"])}</div>{end}'
    if k == 'quote':
        return f'<h2>{e(s["title"])}</h2><blockquote{" class=long" if len(s["text"]) > 260 else ""}>{e(s["text"])}</blockquote><p class="from">{e(s["from"])}</p>'
    if k == 'numbers':
        cells = ''.join(f'<li><b>{e(x["v"])}</b><span>{e(x["t"])}</span></li>' for x in s['items'])
        foot = f'<p class="end">{e(s["foot"])}</p>' if s.get('foot') else ''
        return f'<h2>{e(s["title"])}</h2><ul class="nums n{len(s["items"])}{" long" if max(len(x["v"]) for x in s["items"]) > 4 else ""}">{cells}</ul>{foot}'
    if k == 'scheme':
        return f'<h2>{e(s["title"])}</h2><div class="sch">{ctx.slide_scheme(s["scheme"])}</div>'
    if k == 'process':
        ex = ctx.process_example(s['n'])
        cell = lambda c, h, t: f'<div class="{c}"><h3>{h}</h3><p>{e(t)}</p></div>'
        return (f'<div class="pr-head"><span class="pr-no">{s["n"]}</span><h2>{e(s["title"])}</h2></div><div class="prc{process_size(s, ex[1], less)}">'
                + cell('doc', 'Документ', s['doc']) + cell('rec', 'Запись', s['record']) + cell('ask', 'О чём спросят', s['ask']) + cell('rem', 'Пример замечания', s['remark'])
                + f'<div class="ex"><h3>В примере «Щита»<small>{e(ex[0])}</small></h3><p>{e(ex[1])}</p></div></div>')
    if k == 'task':
        hint = f'<p class="hint"><b>Подсказка.</b> {e(s["hint"])}</p>' if s.get('hint') else ''
        return (f'<div class="task-head"><h2>{e(s["title"])}</h2><span class="t-clock">{e(s["time"])} мин</span></div><p class="text">{e(s["goal"])}</p>'
                f'<ol class="do{dense(s, 560, 760)}">' + ''.join(f'<li>{e(x)}</li>' for x in s['do']) + f'</ol><p class="out"><b>Что получится.</b> {e(s["out"])}</p>{hint}')
    if k == 'answer':
        note = f'<p class="end">{e(s["note"])}</p>' if s.get('note') else ''
        return f'<h2>{e(s["title"])}</h2>{points(s["items"], "ol", "answ" + answer_size(s, less))}{note}'
    if k == 'question':
        return f'<div class="ques"><h2>{e(s["title"])}</h2><p class="text">{e(s["text"])}</p>{points(s.get("hints", []), cls="pts")}</div>'
    if k == 'final':
        return f'<h2>{e(s["title"])}</h2>{points(s["items"], "ol", "fin")}'
    raise BuildError(f'занятие {lesson["n"]}, слайд {s["id"]}: вид «{k}» неизвестен')


def slide(s, i, total, ctx, lesson, base=''):
    block = next((b['t'] for b in lesson['plan'] if b['id'] == s['b']), None)
    if block is None:
        raise BuildError(f'занятие {lesson["n"]}, слайд {s["id"]}: блока «{s["b"]}» нет в плане')
    src = ctx.sources.line(s.get('src', []), f'занятие {lesson["n"]}, слайд {s["id"]}')
    return (f'<article class="slide k-{s["kind"]}"'
            f' id="s{i}" data-id="{s["id"]}" aria-label="Слайд {i} из {total}">'
            f'<div class="s-top"><span>Занятие {lesson["n"]}. {e(lesson["title"])}</span><span>{e(block.split(": ")[0])}</span></div>'
            f'<div class="s-body">{body(s, ctx, lesson, 20 if len(src) * 15 * MONO > 1050 else 0)}</div>'
            f'<div class="s-foot"><span>{e(src)}</span><span>{i} / {total}</span></div></article>')


def deck(lesson, ctx, base=''):
    total = len(lesson['slides'])
    return '\n'.join(slide(s, i, total, ctx, lesson, base) for i, s in enumerate(lesson['slides'], 1))
