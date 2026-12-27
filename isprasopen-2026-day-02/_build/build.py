#!/usr/bin/env python3
"""Сборка сайта isprasopen-2026-day-02.pikov.expert.

Вход: _build/site.json (доклады, тезисы, сроки, словарь, ссылки), _build/slides.json (описания слайдов),
_build/talks/<slug>.md (речь с маркерами <!-- slide:NNN -->), slides/NNN.webp, files/*.pdf.
Выход: index.html, <slug>.html, assets/search-data.js, files/<slug>.md, files/isprasopen-2026-day-02.zip.

    python build.py          собрать
    python build.py --check  проверить, что собранное совпадает с исходниками (zip не сверяется)
    python build.py --zip    собрать только архив для скачивания (в git его нет)
"""
import html, json, re, sys, zipfile
from pathlib import Path

B = Path(__file__).resolve().parent
ROOT = B.parent
sys.path.append(str(ROOT.parent / '_PROJECT'))
import related_materials
SITE = json.loads((B / 'site.json').read_text(encoding='utf8'))
SLIDES = {s['n']: s for s in json.loads((B / 'slides.json').read_text(encoding='utf8'))}
URL = 'https://isprasopen-2026-day-02.pikov.expert/'
ZIP = 'files/isprasopen-2026-day-02.zip'
esc = lambda t: html.escape(str(t), quote=True)
sys.stdout.reconfigure(encoding='utf8')
OUT = {}


def inline(t):
    """Строчный Markdown: ссылки, код, жирный, курсив."""
    keep = []
    def hold(x):
        keep.append(x); return f'\x00{len(keep) - 1}\x00'
    t = re.sub(r'`([^`]+)`', lambda m: hold(f'<code>{esc(m[1])}</code>'), t)
    t = re.sub(r'\\\*', lambda m: hold('*'), t)
    def link(m):
        ext = ' rel="noopener"' if m[2].startswith('http') else ''
        return hold(f'<a href="{esc(m[2])}"{ext}>') + m[1] + hold('</a>')
    t = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', link, t)
    t = esc(t)
    t = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', t)
    t = re.sub(r'(?<![\w*])\*([^*\n]+)\*(?![\w*])', r'<em>\1</em>', t)
    return re.sub('\x00(\\d+)\x00', lambda m: keep[int(m[1])], t)


def mini_md(t):
    """Markdown описания слайда: заголовки, списки (с вложенностью), таблицы, абзацы."""
    out, lines, i = [], t.split('\n'), 0
    while i < len(lines):
        l = lines[i]
        if not l.strip():
            i += 1; continue
        if l.lstrip().startswith('```'):
            code = []; i += 1
            while i < len(lines) and not lines[i].lstrip().startswith('```'):
                code.append(lines[i]); i += 1
            i += 1
            out.append('<pre tabindex="0"><code>' + esc('\n'.join(code)) + '</code></pre>')
        elif l.lstrip().startswith('>'):
            q = []
            while i < len(lines) and lines[i].lstrip().startswith('>'):
                q.append(lines[i].lstrip().lstrip('>').strip()); i += 1
            out.append('<blockquote>' + ''.join(f'<p>{inline(x)}</p>' for x in q if x) + '</blockquote>')
        elif l.strip() == '---':
            out.append('<hr>'); i += 1
        elif re.match(r'#+ ', l):
            out.append(f'<p class="st-h">{inline(re.sub(r"^#+ ", "", l))}</p>'); i += 1
        elif l.lstrip().startswith('|') and i + 1 < len(lines) and re.match(r'^\s*\|?[\s:|-]+\|[\s:|-]*$', lines[i + 1]):
            cells = lambda r: [c.strip() for c in re.split(r'(?<!\\)\|', r.strip().strip('|'))]
            out.append('<div class="tw"><table><thead><tr>' + ''.join(f'<th scope="col">{inline(c)}</th>' for c in cells(l)) + '</tr></thead><tbody>')
            i += 2
            while i < len(lines) and lines[i].lstrip().startswith('|'):
                out.append('<tr>' + ''.join(f'<td>{inline(c)}</td>' for c in cells(lines[i])) + '</tr>'); i += 1
            out.append('</tbody></table></div>')
        elif re.match(r'\s*([-*]|\d+[.)])\s+', l):
            items = []
            while i < len(lines) and (re.match(r'\s*([-*]|\d+[.)])\s+', lines[i]) or (lines[i].startswith('  ') and lines[i].strip())):
                m = re.match(r'(\s*)([-*]|\d+[.)])\s+(.*)', lines[i])
                if m: items.append([len(m[1]) // 2, m[2], m[3]])
                else: items[-1][2] += ' ' + lines[i].strip()
                i += 1
            depth = -1; buf = []; stack = []
            base = min(x[0] for x in items)
            for d, mark, txt in items:
                d = min(d - base, depth + 1)
                while depth > d:
                    buf.append('</li></' + stack.pop() + '>'); depth -= 1
                if depth < d:
                    tag = 'ul' if mark in '-*' else 'ol'
                    start = '' if tag == 'ul' or re.match(r'1[.)]', mark) else f' start="{int(re.match(chr(92) + "d+", mark)[0])}"'
                    buf.append(f'<{tag}{start}>'); stack.append(tag); depth += 1
                else:
                    buf.append('</li>')
                buf.append('<li>' + inline(txt))
            while stack: buf.append('</li></' + stack.pop() + '>')
            out.append(''.join(buf))
        else:
            para = []
            while i < len(lines) and lines[i].strip() and not re.match(r'#+ |\s*([-*]|\d+[.)])\s+|\s*\||\s*>|\s*---\s*$', lines[i]):
                para.append(lines[i].strip()); i += 1
            if not para:
                para.append(lines[i].strip()); i += 1
            out.append(f'<p>{inline(" ".join(para))}</p>')
    return '\n'.join(out)


def mdsafe(t):
    """Для выгрузки в Markdown: идентификаторы вида <clinit> и __reduce__ – в обратные кавычки."""
    return re.sub(r'(?<!`)(<[A-Za-z_][\w$]*>|__\w+__)(?!`)', r'`\1`', t)


def parse(md):
    """Речь: список блоков ('h2'|'h3'|'p'|'note'|'list'|'slide', данные)."""
    blocks = []
    for b in re.split(r'\n\s*\n', md.strip()):
        b = b.strip()
        if not b: continue
        marks = re.findall(r'<!--\s*slide:(\d+)\s*-->', b)
        rest = re.sub(r'<!--.*?-->', '', b, flags=re.S).strip()
        for m in marks: blocks.append(('slide', int(m)))
        if not rest: continue
        while (m := re.match(r'(#{2,3}) (.+?)(?:\n|$)', rest)):
            blocks.append(('h' + str(len(m[1])), m[2].strip())); rest = rest[m.end():].strip()
            if not rest: break
        if not rest: continue
        if rest.startswith('>'): blocks.append(('note', ' '.join(x.lstrip('> ').strip() for x in rest.split('\n'))))
        elif re.match(r'([-*]|\d+[.)])\s', rest): blocks.append(('list', rest))
        else: blocks.append(('p', ' '.join(x.strip() for x in rest.split('\n'))))
    return blocks


THEME = "(function(){var K='ispras-theme',r=document.documentElement;function n(){var h=new Date().getHours();return h>=20||h<7}function u(){var d=new Date(),h=d.getHours();if(h>=20){d.setDate(d.getDate()+1);d.setHours(7,0,0,0)}else if(h<7)d.setHours(7,0,0,0);else d.setHours(20,0,0,0);return d.getTime()}var mem=null;function m(){try{var c=JSON.parse(localStorage.getItem(K)||'null');if(c&&(c.t==='dark'||c.t==='light')&&c.u>Date.now())return c.t}catch(e){}return mem&&mem.u>Date.now()?mem.t:null}window.isprasTheme={paint:function(){r.dataset.theme=m()||(n()?'dark':'light');var b=document.getElementById('theme');if(b){var d=r.dataset.theme==='dark';b.textContent=d?'\\u2600':'\\u263E';b.setAttribute('aria-label',d?'Включить светлую тему':'Включить тёмную тему');b.title=b.getAttribute('aria-label')}},flip:function(){mem={t:r.dataset.theme==='dark'?'light':'dark',u:u()};try{localStorage.setItem(K,JSON.stringify(mem))}catch(e){}this.paint()}};window.isprasTheme.paint();try{if(localStorage.getItem('ispras-mode'))r.dataset.mode=localStorage.getItem('ispras-mode')}catch(e){}})();"
METRIKA = "if(/(^|\\.)pikov\\.expert$/.test(location.hostname)){(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();for(var j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r){return}}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,'script','https://mc.yandex.ru/metrika/tag.js','ym');ym(109116119,'init',{clickmap:true,trackLinks:true,accurateTrackBounce:true,webvisor:false});}"


def page(name, title, desc, body, active=None, ld=None):
    url = URL + ('' if name == 'index.html' else name)
    items = ''.join(f'<li><a href="{t["slug"]}.html"{" aria-current=page" if t["slug"] == active else ""}><b>{i + 1}</b><span>{esc(t["short"])}<small>{esc(", ".join(t["people"]))}</small></span></a></li>' for i, t in enumerate(SITE['talks']))
    n = len(SITE['talks'])
    home_cur = ' aria-current="page"' if name == 'index.html' else ''
    nav = (f'<details class="prog" id="prog"><summary>Программа дня<span class="prog-n"> · {n} выступлений</span></summary>'
           f'<div class="prog-p"><ol>{items}</ol><a class="prog-home" href="index.html"{home_cur}>Главная страница дня: главное, сроки, словарь, файлы</a></div></details>')
    ld = ld or {}
    data = {'@context': 'https://schema.org', '@type': 'CreativeWork', 'name': title, 'description': desc, 'inLanguage': 'ru', 'url': url,
            'image': URL + 'assets/og.png', 'isAccessibleForFree': True,
            'editor': {'@type': 'Person', 'name': 'Виталий Пиков', 'url': 'https://pikov.expert/'},
            'about': {'@type': 'Event', 'name': 'Открытая конференция ИСП РАН им. В. П. Иванникова', 'startDate': '2026-12-09', 'endDate': '2026-12-11',
                      'url': 'https://www.isprasopen.ru/', 'location': {'@type': 'Place', 'name': 'НИТУ МИСИС', 'address': 'Москва'},
                      'organizer': {'@type': 'Organization', 'name': 'ИСП РАН'}}}
    data.update(ld)
    OUT[name] = f'''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<meta name="author" content="Виталий Пиков">
<meta name="robots" content="index,follow">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article"><meta property="og:locale" content="ru_RU"><meta property="og:site_name" content="Виталий Пиков">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{URL}assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="assets/mark.svg" type="image/svg+xml">
<script>{THEME}</script>
<link rel="stylesheet" href="assets/site.css?v={SITE['version']}">
<script type="application/ld+json">{json.dumps(data, ensure_ascii=False)}</script>
<script>{METRIKA}</script>
</head>
<body id="top">
<a class="skip" href="#main">К содержанию</a>
<header class="bar"><div class="bar-in">
<a class="brand" href="index.html"><img src="assets/mark.svg" width="30" height="30" alt=""><span>ИСП РАН Open 2026<small>день второй</small></span></a>
<nav class="nav" aria-label="Выступления">{nav}</nav>
<a class="brand-back" href="https://pikov.expert/ru/" title="Все материалы на pikov.expert">Все материалы</a>
<button id="theme" type="button" aria-label="Сменить тему">☾</button>
</div></header>
{body}
<footer class="foot"><div>
<p>{inline(SITE['footer'])}</p>
<p>Материал для студентов и специалистов подготовил <a href="https://pikov.expert/ru/">Виталий Пиков</a>. Права на доклады и презентации принадлежат их авторам и организаторам конференции. Речь приведена в литературной обработке; официальная позиция ведомств и организаций – в их документах.</p>
</div></footer>
<dialog id="box" aria-label="Слайд крупно"><div class="box-bar"><span id="box-t"></span><span class="box-b"><button type="button" data-d="-1" aria-label="Предыдущий слайд">‹</button><button type="button" data-d="1" aria-label="Следующий слайд">›</button><button type="button" data-x aria-label="Закрыть">×</button></span></div><div class="box-v"><img id="box-i" alt=""></div></dialog>
<script src="assets/site.js?v={SITE['version']}"></script>
</body>
</html>
'''


SEARCH = []


def figure(n, k, total, talk):
    s = SLIDES[n]
    w, h = s['size']
    pdf = f'<a href="{talk["pdf"]}#page={k}">Страница {k} презентации (PDF)</a>' if talk.get('pdf') else ''
    links = ''.join(f'<a href="{esc(l["url"])}" rel="noopener">{esc(l["label"])}</a>' for l in s.get('links', []))
    warn = f'<p class="warn"><b>Примечание.</b> {inline(s["warn"])}</p>' if s.get('warn') else ''
    SEARCH.append([talk['slug'], f'slide-{n:03d}', f'Слайд {k}. {s["title"]}', re.sub(r'[#*|`>\[\]]|\(https?[^)]*\)', ' ', s['caption'] + ' ' + s['text'])])
    return f'''<figure class="slide" id="slide-{n:03d}">
<button class="zoom" type="button" data-src="slides/{n:03d}.webp" data-title="Слайд {k} из {total}. {esc(s["title"])}" aria-label="Открыть слайд {k} крупно"><img src="slides/{n:03d}.webp" width="{w}" height="{h}" loading="lazy" decoding="async" alt="{esc(s["alt"])}"></button>
<figcaption><p class="cap"><a class="num" href="#slide-{n:03d}">Слайд {k} из {total}</a> <b>{esc(s["title"])}</b></p><p>{inline(s["caption"])}</p>{warn}<div class="acts"><details><summary>Текст слайда</summary><div class="st">{mini_md(s["text"])}</div></details>{pdf}{links}</div></figcaption>
</figure>'''


def slug(t, used):
    tr = dict(zip('абвгдеёжзийклмнопрстуфхцчшщъыьэюя', 'a b v g d e e zh z i y k l m n o p r s t u f h c ch sh sch  y  e yu ya'.split(' ')))
    s = re.sub(r'[^a-z0-9]+', '-', ''.join(tr.get(c, c) for c in t.lower())).strip('-')[:60] or 'r'
    k, i = s, 2
    while k in used: k = f'{s}-{i}'; i += 1
    used.add(k); return k


def render_talk(t, idx):
    md = (B / 'talks' / f'{t["slug"]}.md').read_text(encoding='utf8')
    blocks = parse(md)
    lo, hi = t['slides'] or (0, -1)
    nums = list(range(lo, hi + 1))
    got = [d for k, d in blocks if k == 'slide']
    assert got == nums, f'{t["slug"]}: ожидаются слайды {nums}, найдены {got}'
    used, toc, out, mdout = {'top', 'main', 'glavnoe', 'toc'}, [], [], [f'# {t["title"]}', '', t['who'], '', SITE['where'], '']
    cur = ['', t['title'], [], None]; pn = [0]
    def flush():
        if cur[2]: SEARCH.append([t['slug'], cur[3] or cur[0] or 'main', cur[1], ' '.join(cur[2])])
        cur[2] = []; cur[3] = None
    words = 0
    for k, d in blocks:
        if k in ('h2', 'h3'):
            flush(); a = slug(d, used); toc.append((k, a, d)); cur[0], cur[1] = a, d
            out.append(f'<{k} id="{a}">{inline(d)}<a class="anc" href="#{a}" aria-label="Ссылка на раздел">#</a></{k}>')
            mdout += [mdsafe(f'{"##" if k == "h2" else "###"} {d}'), '']
        elif k == 'slide':
            flush(); out.append(figure(d, d - lo + 1, hi - lo + 1, t))
            s = SLIDES[d]; mdout += [mdsafe(f'> **Слайд {d - lo + 1}. {s["title"]}{"" if s["title"][-1:] in ".!?…" else "."}** {s["caption"]}'), '']
        elif k == 'note':
            out.append(f'<p class="warn say">{inline(d)}</p>'); cur[2].append(re.sub(r'\*\*', '', d)); mdout += [mdsafe(f'> {d}'), '']
        elif k == 'list':
            out.append(f'<div class="say">{mini_md(d)}</div>'); cur[2].append(d); mdout += [mdsafe(d), '']; words += len(d.split())
        else:
            pid = ''
            if not cur[2] and out and out[-1].startswith('<figure'):
                pn[0] += 1; cur[3] = f'p{pn[0]}'; pid = f' id="p{pn[0]}"'
            words += len(d.split()); plain = re.sub(r'\*\*', '', d); cur[2].append(plain); mdout += [mdsafe(d), '']
            m = re.match(r'\*\*([^*]{2,60}?)[.:]?\*\*[.:]?\s*(.*)$', d, re.S)
            out.append(f'<p class="say turn"{pid}><b class="who">{esc(m[1])}</b> {inline(m[2])}</p>' if m else f'<p class="say"{pid}>{inline(d)}</p>')
    flush()
    mins = max(1, round(words / 170))
    prev = SITE['talks'][idx - 1] if idx else None
    nxt = SITE['talks'][idx + 1] if idx + 1 < len(SITE['talks']) else None
    tocs = ''.join(f'<li class="{k}"><a href="#{a}">{inline(d)}</a></li>' for k, a, d in toc)
    main = ''.join(f'<li>{inline(x)}</li>' for x in t['main'])
    anchors = used | {f'slide-{n:03d}' for n in nums}
    for a in re.findall(r'\]\(#([^)]+)\)', ' '.join(t['main'])): assert a in anchors, (t['slug'], a)
    t['anchors'] = anchors
    files = f'<a href="files/{t["slug"]}.md" download>Текст (Markdown)</a>' + (f'<a href="{t["pdf"]}" download="{esc(t["pdfname"])}">Презентация автора (PDF)</a>' if t.get('pdf') else '')
    pager = (f'<a href="{prev["slug"]}.html"><small>Назад</small>{esc(prev["short"])}</a>' if prev else '<a href="index.html"><small>Назад</small>К содержанию дня</a>') + (f'<a class="r" href="{nxt["slug"]}.html"><small>Дальше</small>{esc(nxt["short"])}</a>' if nxt else '<a class="r" href="index.html"><small>Дальше</small>К содержанию дня</a>')
    body = f'''<main id="main" class="talk">
<div class="thead"><p class="eyebrow"><a href="index.html">Второй день</a> · выступление {idx + 1} из {len(SITE['talks'])}</p>
<h1>{esc(t["title"])}</h1>
<p class="who-line">{inline(t["who"])}</p>
<p class="meta">{f'{len(nums)} {t["slides_word"]}' if nums else 'без слайдов'} · около {mins} мин чтения</p>{f'<p class="warn tnote">{inline(t["note"])}</p>' if t.get('note') else ''}
<div class="files">{files}</div></div>
<section class="key" aria-labelledby="glavnoe"><h2 id="glavnoe">Главное</h2><ul>{main}</ul></section>
<div class="cols">
<aside class="toc" id="toc"><details open><summary>Содержание</summary><ol>{tocs}</ol></details></aside>
<article class="text{'' if nums else ' noslides'}">{'<div class="modes" role="group" aria-label="Что показывать"><button type="button" data-m="all">Слайды и речь</button><button type="button" data-m="slides">Только слайды</button><button type="button" data-m="text">Только речь</button></div>' if nums else ''}
{chr(10).join(out)}
</article></div>
<nav class="pager" aria-label="Соседние выступления">{pager}</nav>
</main>'''
    OUT[f'files/{t["slug"]}.md'] = re.sub(r'\n{3,}', '\n\n', '\n'.join(mdout + ['---', '', f'{"Слайды и оглавление" if nums else "Страница выступления и оглавление"}: {URL}{t["slug"]}.html', f'Сайт конференции: https://www.isprasopen.ru/', '']))
    t['mins'] = mins
    page(f'{t["slug"]}.html', f'{t["title"]} | ИСП РАН Open 2026', t['desc'], body, t['slug'], {'isPartOf': {'@type': 'CreativeWork', 'name': SITE['title'], 'url': URL},
         'contributor': [{'@type': 'Person', 'name': n} for n in t['people']]})


def cover(t):
    if not t.get('cover'):
        return f'<span class="ph" aria-hidden="true">{esc(t["short"])}</span>'
    c = t['cover']
    return f'<img src="slides/{c:03d}.webp" width="{SLIDES[c]["size"][0]}" height="{SLIDES[c]["size"][1]}" loading="lazy" alt="">'


def render_index():
    T = SITE['talks']
    cards = ''.join(f'''<a class="card" href="{t["slug"]}.html">{cover(t)}<span class="cb"><span class="cn">{i + 1}</span><b>{esc(t["title"])}</b><span class="cw">{inline(t["who"])}</span><span class="cs">{esc(t["lead"])}</span><span class="cm">{f'{t["slides"][1] - t["slides"][0] + 1} {t["slides_word"]} · ' if t["slides"] else ''}{t["mins"]} мин</span></span></a>''' for i, t in enumerate(T))
    def chk(s):
        for pg, a in re.findall(r'\]\(([a-z-]+)\.html#([^)]+)\)', s):
            tt = next(x for x in T if x['slug'] == pg); assert a in tt['anchors'], (pg, a)
        return inline(s)
    facts = ''.join(f'<li><b>{chk(f["t"])}</b><span>{chk(f["d"])}</span></li>' for f in SITE['facts'])
    later = ('Срок не назван', 'Ближайшее время', 'Сразу после конференции')
    rows = lambda ps: ''.join(f'<tr><th scope="row">{chk(p["when"])}</th><td>{chk(p["what"])}</td><td>{chk(p["who"])}</td></tr>' for p in ps)
    plans = rows([p for p in SITE['plans'] if p['when'] not in later])
    rest = [p for p in SITE['plans'] if p['when'] in later]
    gl = ''.join(f'<div><dt>{esc(g["t"])}</dt><dd>{chk(g["d"])}</dd></div>' for g in sorted(SITE['glossary'], key=lambda g: g['t'].lower()))
    links = ''.join(f'<section><h3>{esc(g["group"])}</h3><ul>{"".join(f"<li>{chk(x)}</li>" for x in g["items"])}</ul></section>' for g in SITE['links'])
    files = ''.join(f'<li><a href="{f["href"]}"{" download" if not f.get("name") else f" download={chr(34)}{esc(f[chr(110)+chr(97)+chr(109)+chr(101)])}{chr(34)}"}><b>{esc(f["t"])}</b><span>{esc(f["d"])}</span></a></li>' for f in SITE['files'])
    body = f'''<div class="hero"><div><p class="eyebrow">{esc(SITE["where"])}</p><h1>{esc(SITE["title"])}</h1><p class="lead">{inline(SITE["lead"])}</p>{f'<p class="other">{inline(SITE["other_day"])}</p>' if SITE.get('other_day') else ''}
<form class="find" role="search" onsubmit="return false"><label for="q">Поиск по слайдам и речи</label><input id="q" type="search" autocomplete="off" placeholder="Например: SBOM, фаззинг JVM, период охлаждения"><div id="hits" aria-live="polite"></div></form></div></div>
<main id="main" class="home">
<section id="programma"><h2>Программа дня</h2><div class="cards">{cards}</div></section>
<section id="glavnoe"><h2>Главное за день</h2><ul class="facts">{facts}</ul></section>
<section id="sroki"><h2>Сроки и планы</h2><p>{inline(SITE["plans_note"])}</p><div class="tw"><table><thead><tr><th scope="col">Когда</th><th scope="col">Что</th><th scope="col">Кто сказал</th></tr></thead><tbody>{plans}</tbody></table></div><details class="more"><summary>Планы без точной даты ({len(rest)})</summary><div class="tw"><table><thead><tr><th scope="col">Когда</th><th scope="col">Что</th><th scope="col">Кто сказал</th></tr></thead><tbody>{rows(rest)}</tbody></table></div></details></section>
<section id="fayly"><h2>Презентации и файлы</h2><p>{inline(SITE["files_note"])}</p><ul class="dl">{files}</ul></section>
<section id="slovar"><h2>Словарь</h2><dl class="gl">{gl}</dl></section>
<section id="ssylki"><h2>Документы и ссылки</h2><div class="links">{links}</div></section>
</main>
<script src="assets/search-data.js?v={SITE['version']}" defer></script>'''
    page('index.html', f'{SITE["title"]} – Открытая конференция ИСП РАН 2026, день второй', SITE['desc'], body)


def main():
    for i, t in enumerate(SITE['talks']): render_talk(t, i)
    render_index()
    OUT['index.html'] = related_materials.apply(OUT['index.html'], 'isprasopen-2026-day-02/index.html')
    titles = {t['slug']: t['short'] for t in SITE['talks']}
    OUT['assets/search-data.js'] = 'window.ISPRAS=' + json.dumps({'t': titles, 'd': [[a, b, c, re.sub(r'\s+', ' ', d).strip()] for a, b, c, d in SEARCH]}, ensure_ascii=False, separators=(',', ':')) + ';\n'
    bad = []
    for n, text in OUT.items():
        p = ROOT / n; data = text.encode('utf8')
        if '--check' in sys.argv:
            if not p.exists() or p.read_bytes().replace(b'\r\n', b'\n') != data: bad.append(n)
        elif '--zip' not in sys.argv:
            p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(data)
    if '--check' in sys.argv:
        if bad: sys.exit('устарело: ' + ', '.join(bad))
        print('CHECK OK', len(OUT)); return
    want = ['assets/mark.svg', 'assets/og.png', 'assets/site.css', 'assets/site.js'] + list(OUT) + [f'slides/{n:03d}.webp' for n in SLIDES] + [t['pdf'] for t in SITE['talks'] if t.get('pdf')]
    pub = sorted(set(want))
    extra = {str(p.relative_to(ROOT)).replace('\\', '/') for d in ('assets', 'files', 'slides') for p in (ROOT / d).iterdir() if p.suffix != '.zip'} - set(pub)
    assert not extra, f'лишние файлы: {extra}'
    with zipfile.ZipFile(ROOT / ZIP, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in pub:
            zi = zipfile.ZipInfo('isprasopen-2026-day-02/' + n, (2026, 12, 14, 0, 0, 0)); zi.compress_type = zipfile.ZIP_DEFLATED; zi.external_attr = 0o644 << 16
            data = (ROOT / n).read_bytes()
            if n == 'index.html': data = re.sub(rb'<li><a href="files/isprasopen-2026-day-02\.zip".*?</li>', b'', data, flags=re.S)
            z.writestr(zi, data)
    print('ZIP OK' if '--zip' in sys.argv else 'BUILD OK', len(OUT), 'zip', (ROOT / ZIP).stat().st_size, 'public', len(pub))
    if '--zip' in sys.argv: return
    (B / 'public-files.txt').write_text('\n'.join(sorted(pub + ['.htaccess', 'robots.txt', 'sitemap.xml', ZIP])) + '\n', encoding='utf8')


main()
