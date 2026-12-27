"""Общее для сборщика: данные, ссылки на нормы, разметка авторов, шапка и подвал страницы."""
import json
import math
import re
from html import escape
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / '_src'
HOST = 'https://fstec-sdlc.pikov.expert/'
VERSION = '2026-12-27'
METRIKA = '109116119'

NAV = [('path', 'Путь заявителя'), ('guide', 'Руководство'), ('processes', '25 процессов'), ('audit', 'Проверка'),
       ('prepare', 'Подготовка'), ('after', 'После сертификата'), ('lessons', 'Занятия'), ('sources', 'Источники')]
NOTES = {'norm': 'Норма', 'practice': 'На практике', 'advice': 'Рекомендация', 'example': 'Учебный пример', 'gap': 'Открытый вопрос'}
KINDS = {'постоянно': 'действует постоянно', 'запись': 'запись об изменении', 'расписание': 'по расписанию', 'событие': 'по событию', 'развилка': 'развилка'}
MIME = {'.pdf': 'PDF', '.docx': 'DOCX', '.pptx': 'PPTX', '.xlsx': 'XLSX', '.zip': 'ZIP', '.html': 'HTML'}


class BuildError(Exception):
    """Исходник нельзя собрать. В тексте – файл, что не так и что сделать."""


def read_text(path):
    try:
        return Path(path).read_text(encoding='utf-8')
    except FileNotFoundError:
        raise BuildError(f'{path}: нет файла') from None
    except UnicodeDecodeError as e:
        raise BuildError(f'{path}: не UTF-8, байт {e.start}. Сохраните файл в UTF-8') from None
    except OSError as e:
        raise BuildError(f'{path}: не читается – {e.strerror}. Проверьте доступ и закройте файл в других программах') from None


def endless(v, at=()):
    """Где в прочитанном JSON лежит NaN или бесконечность: путь из ключей и id записей. None – таких чисел нет."""
    if isinstance(v, float) and not math.isfinite(v):
        return ', '.join(map(str, at)) or 'весь файл'
    if isinstance(v, dict):
        at = (*at, v['id']) if isinstance(v.get('id'), str) else at
        inside = v.items()
    else:
        inside = enumerate(v, 1) if isinstance(v, list) else ()
    return next((found for k, x in inside if (found := endless(x, at if isinstance(x, dict) and 'id' in x else (*at, k)))), None)


def read_json(path, text=None):
    """Любой JSON проекта. text – если JSON лежит внутри другого файла и уже прочитан.

    json.loads сам принимает NaN и Infinity, которых нет в JSON и которых не прочтёт браузер, а из двух одинаковых ключей молча берёт последний."""
    def record(pairs):
        out = dict(pairs)
        if len(out) < len(pairs):
            keys = [k for k, _ in pairs]
            raise BuildError(f'{path}: в одной записи повторяется ключ {", ".join(sorted({k for k in keys if keys.count(k) > 1}))}; запись начинается с {json.dumps(dict(pairs[:2]), ensure_ascii=False)[:120]}. Оставьте один')
        return out
    text = read_text(path) if text is None else text
    try:
        value = json.loads(text, object_pairs_hook=record)
    except json.JSONDecodeError as e:
        raise BuildError(f'{path}, строка {e.lineno}, столбец {e.colno}: ошибка в JSON – {e.msg}') from None
    except ValueError as e:                                       # целое длиннее, чем Python согласен читать
        raise BuildError(f'{path}: ошибка в JSON – {e}') from None
    lost = endless(value)
    if lost:
        raise BuildError(f'{path}: {lost}: NaN и бесконечность – не числа для JSON. Впишите обычное число')
    return value


def pack(value, where):
    """JSON внутрь страницы: без NaN и Infinity, на которых в браузере остановится весь сценарий, и без закрывающих тегов."""
    try:
        return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).replace('</', '<\\/')
    except ValueError as e:
        raise BuildError(f'{where}: данные для страницы не записать в JSON – {e}') from None


def load(name, folder='data'):
    return read_json(SRC / folder / name)


def text(v):
    return isinstance(v, str) and bool(v.strip())


def lasts(v):
    """Длительность: обычное число больше нуля и меньше суток. True – не число, хотя Python и считает его единицей."""
    return type(v) in (int, float) and 0 < v < 1440


def load_lesson(n):
    """Занятие, в котором целы номер, обозначения слайдов и все длительности: по ним суфлёр ведёт время.

    Движок общий для нескольких сайтов, а список раздаток kit есть не у каждого: здесь проверяется только его вид, требует его сам сайт."""
    name = f'lesson-{n}.json'
    x = load(name, 'lessons')
    lists = ('slides', 'plan', 'kit') if isinstance(x, dict) and 'kit' in x else ('slides', 'plan')
    if not isinstance(x, dict) or not all(isinstance(x.get(k), list) and x[k] and all(isinstance(y, dict) for y in x[k]) for k in lists):
        raise BuildError(f'{name}: нужна запись, в которой {", ".join(lists)} – непустые списки записей')
    if type(x.get('n')) is not int or x['n'] != n:
        raise BuildError(f'{name}: внутри номер занятия {x.get("n")!r}, а в имени файла {n}')
    for i, s in enumerate(x['slides'], 1):
        if not isinstance(s.get('id'), str) or not re.fullmatch('[a-z0-9-]+', s['id']):
            raise BuildError(f'{name}: у слайда {i} обозначение id {s.get("id")!r}, а нужны латинские буквы и цифры')
    bad = [] if lasts(x.get('min')) else [f'занятие: min {x.get("min")!r}']
    bad += [f'{what} {y.get("id")}: {k} {y.get(k)!r}' for what, key, k in (('часть плана', 'plan', 'min'), ('слайд', 'slides', 'min'), ('слайд', 'slides', 'time')) for y in x[key] if not lasts(y.get(k)) and (k == 'min' or k in y or y.get('kind') == 'task')]
    if bad:
        raise BuildError(f'{name}: длительность – число минут больше нуля, а здесь {"; ".join(bad[:8])}')
    parts, total = [b.get('id') for b in x['plan']], lambda items: sum(y['min'] for y in items)
    bad = [f'у слайда {s["id"]} часть {s.get("b")!r}, а в плане есть {", ".join(map(str, parts))}' for s in x['slides'] if s.get('b') not in parts]
    pairs = [('у занятия', x['min'], 'части плана', total(x['plan'])), ('у занятия', x['min'], 'слайды', total(x['slides']))]
    pairs += [(f'у части плана {b.get("id")}', b['min'], 'её слайды', total(s for s in x['slides'] if s.get('b') == b.get('id'))) for b in x['plan']]
    bad += [f'{who} min {have}, а {what} вместе занимают {want:g}' for who, have, what, want in pairs if abs(have - want) > 1e-6]      # 0.1 + 0.2 в памяти не равно 0.3
    if bad:
        raise BuildError(f'{name}: минуты не сходятся: {"; ".join(bad[:8])}. Исправьте min, чтобы они совпали')
    return x


def nbsp(text):
    """Неразрывные пробелы там, где перенос строки мешает чтению."""
    text = re.sub(r'№ (?=[\dA-ZА-Я])', '№\u00a0', text)
    text = re.sub(r'\b(пп?|ст|гл|рис|табл|стр|с)\. (?=[\d«])', lambda m: m.group(1) + '.\u00a0', text)
    text = re.sub(r'(?<=\d) (?=(?:мин|ч|дн|дней|дня|день|лет|года?|МБ|ГБ|КБ|кг|%|₽)\b)', '\u00a0', text)
    text = re.sub(r'(?<=\d) (?=(?:рабочих|рабочего|календарных|календарного) (?:дн|дня|дней))', '\u00a0', text)
    text = re.sub(r'\bГОСТ Р (?=\d)', 'ГОСТ\u00a0Р\u00a0', text)
    text = re.sub(r'\bГОСТ (?=\d)', 'ГОСТ\u00a0', text)
    text = re.sub(r'\bФСТЭК России', 'ФСТЭК\u00a0России', text)
    text = re.sub(r'(?<=\d{5})-(?=20\d\d\b)', '\u2011', text)
    text = re.sub(r'(?<![\w-])(в|и|к|о|с|у|а|на|не|по|до|за|из|от|об|со|ко|ни|но|то|же|ли|бы) (?=[\w«„(])', lambda m: m.group(1) + '\u00a0', text, flags=re.I)
    return re.sub(r' –', '\u00a0–', text)


class Sources:
    def __init__(self, items):
        self.items = {x['id']: x for x in items}
        if len(self.items) < len(items):
            ids = [x['id'] for x in items]
            raise BuildError(f'sources.json: источники повторяются: {", ".join(sorted({k for k in ids if ids.count(k) > 1}))}')

    def get(self, key, where):
        if key not in self.items:
            raise BuildError(f'{where}: источника «{key}» нет в sources.json')
        return self.items[key]

    @staticmethod
    def point(p):
        p = p.strip()
        return 'п. ' + p if re.match(r'\d+(\.\d+)*(?!\d*\.\d*\.\d{4})', p) and not re.match(r'\d{2}\.\d{2}\.\d{4}', p) else p

    def text(self, key, p, where, short=False):
        x, p = self.get(key, where), self.point(p or '')
        return p if short and p else x['short'] + (', ' + p if p else '')

    def link(self, key, p, where, short=False, base=''):
        x = self.get(key, where)
        t = self.text(key, p, where, short)
        title = x['title'] + (', ' + self.point(p) if p else '')
        wide = ' long' if len(t) > 26 else ''
        return f'<a class="ref{wide}" href="{base}sources.html#{key}" title="{escape(title, quote=True)}">{escape(nbsp(t), quote=False)}</a>'

    def line(self, refs, where):
        """То же простым текстом: пункты одного документа собраны вместе."""
        groups = {}
        for r in refs:
            key, _, p = r.partition(':')
            groups.setdefault(key, []).append(self.point(p))
        out = []
        for key, ps in groups.items():
            ps = [re.sub(r'^пп?\. ', '', p) if i else p for i, p in enumerate(p for p in ps if p)]
            if len(ps) > 1 and ps[0].startswith('п. '):
                ps[0] = 'пп. ' + ps[0][3:]
            out.append(self.get(key, where)['short'] + (', ' + ', '.join(ps) if ps else ''))
        return '; '.join(out)

    def many(self, refs, where, base=''):
        """Список строк «источник:пункт» – в одну скобку, повторный источник не называется дважды."""
        out, last = [], None
        for r in refs:
            key, _, p = r.partition(':')
            out.append(self.link(key, p, where, short=key == last and bool(p), base=base))
            last = key
        return '; '.join(out)


def soup_of(html):
    return BeautifulSoup(html, 'html.parser')


# что бывает во фрагменте автора; остальное – опечатка или разметка, для которой у сайта нет оформления
TAGS = set('a article aside b dd details div dl dt figure h2 h3 h4 li ol p ref section span strong summary table tbody td th thead tr ul'.split())
ATTRS = {'class', 'data-date', 'data-ref', 'data-scheme', 'data-table', 'href', 'id', 'p', 's'}


def read_fragment(path):
    """Фрагмент автора: первая строка – комментарий с JSON, дальше только разделы из известных тегов."""
    text = read_text(path)
    m = re.match(r'\s*<!--(\{.*?\})-->', text, re.S)
    if not m:
        raise BuildError(f'{path}: первая строка – комментарий с JSON о странице, его нет')
    meta = read_json(path, re.sub(r'[^\n]', ' ', text[:m.start(1)]) + m.group(1))      # пробелы вместо начала – чтобы строка и столбец были от начала файла
    for t in soup_of(text[m.end():]).find_all(True):
        alien = [f'<{t.name}>'] if t.name not in TAGS else [f'<{t.name} {a}="…">' for a in t.attrs if a not in ATTRS]
        if alien:
            raise BuildError(f'{path}, строка {text.count(chr(10), 0, m.end()) + t.sourceline}: незнакомая разметка {alien[0]}. Исправьте опечатку или добавьте в TAGS и ATTRS в core.py')
    return meta, text[m.end():]


def size_text(n):
    return f'{n / 1048576:.1f}'.replace('.', ',') + ' МБ' if n >= 1048576 else f'{max(1, round(n / 1024))} КБ'


class Page:
    """Одна страница: переводит разметку авторов в готовую."""

    def __init__(self, ctx, slug, base=''):
        self.ctx, self.slug, self.base = ctx, slug, base

    def refs(self, doc):
        for ref in list(doc.find_all('ref')):
            if ref.parent is None:
                continue
            group, nxt = [ref], ref.next_sibling
            while nxt is not None and (getattr(nxt, 'name', None) == 'ref' or (isinstance(nxt, NavigableString) and not nxt.strip())):
                following = nxt.next_sibling
                if getattr(nxt, 'name', None) == 'ref':
                    group.append(nxt)
                elif getattr(following, 'name', None) != 'ref':
                    break
                nxt = following
            block = ref.find_parent(['p', 'li', 'dd', 'dt', 'td', 'th', 'h3', 'figcaption', 'summary', 'span', 'div'])
            last = getattr(block, '_last_source', None)
            parts = []
            for r in group:
                key = r.get('s', '')
                parts.append(self.ctx.sources.link(key, r.get('p', ''), self.slug, short=key == last and bool(r.get('p')), base=self.base))
                last = key
            if block is not None:
                block._last_source = last
            box = soup_of('<span class="refs"> (' + '; '.join(parts) + ')</span>')
            prev = ref.previous_sibling
            if isinstance(prev, NavigableString) and prev.endswith(' '):
                prev.replace_with(NavigableString(prev.rstrip()))
            ref.insert_before(box)
            for r in group:
                r.decompose()

    def blocks(self, doc):
        for box in doc.select('aside.note'):
            kind = next((k for k in box.get('class', []) if k in NOTES), None)
            if not kind:
                raise BuildError(f'{self.slug}: плашка без вида: {box.get("class")}')
            box.insert(0, soup_of(f'<p class="tagline">{NOTES[kind]}</p>'))
        for t in doc.select('table.t'):
            if t.find_parent(class_='table-wrap') is None:
                h = t.find_previous(['h2', 'h3', 'h4'])
                t.wrap(doc.new_tag('div', attrs={'class': 'table-wrap', 'tabindex': '0', 'role': 'region', 'aria-label': 'Таблица: ' + (h.get_text(' ', strip=True) if h else self.slug)}))
                for th in t.select('thead th'):
                    th['scope'] = 'col'
            del t['class']
        for ol in doc.select('ol.route'):
            ol['class'] = ['route-steps']
        for d in doc.select('.facts > div'):
            key, _, p = d.get('data-ref', '').partition(':')
            date = d.get('data-date', '')
            d.append(soup_of(f'<small>{self.ctx.sources.link(key, p, self.slug, base=self.base)}{", " + date if date else ""}</small>'))
            del d['data-ref'], d['data-date']
        for f in doc.select('figure.scheme'):
            f.replace_with(soup_of(self.ctx.scheme(f['data-scheme'], self.slug)))
        for d in doc.select('[data-table]'):
            d.replace_with(soup_of(self.ctx.table(d['data-table'], self)))
        for a in doc.select('a[href^="files/"]'):
            f = ROOT / a['href']
            kind = MIME.get(f.suffix.lower())
            if a.find_parent('nav') is None and f.suffix.lower() != '.html':
                a['download'] = ''
            if 'btn' in a.get('class', []) and kind and a.find('small') is None:
                text = a.get_text().replace(', ' + kind, '')
                a.string = text
                a.append(soup_of(f'<small>{kind}{", " + size_text(f.stat().st_size) if f.exists() else ""}</small>'))
        for a in doc.select('a[href^="http"]'):
            a['rel'] = 'noopener'

    def heads(self, doc):
        toc = []
        for s in doc.find_all('section', recursive=False):
            h = s.find('h2')
            if h is None or not s.get('id'):
                raise BuildError(f'{self.slug}: раздел без id или без h2: {str(s)[:80]}')
            toc.append((s['id'], h.get_text(' ', strip=True)))
            h.append(soup_of(f'<a class="link" href="#{s["id"]}" aria-label="Ссылка на раздел «{escape(h.get_text(" ", strip=True), quote=True)}»">#</a>'))
        return toc

    def polish(self, doc):
        for t in doc.find_all(string=True):
            if t.parent.name in ('script', 'style', 'code', 'pre', 'title', 'desc') or type(t) is not NavigableString:
                continue
            new = nbsp(str(t))
            if new != t:
                t.replace_with(NavigableString(new))

    def build(self, html):
        doc = soup_of(html)
        self.blocks(doc)
        self.refs(doc)
        toc = self.heads(doc)
        self.polish(doc)
        return str(doc).strip(), toc


THEME = ("(function(){var K='fstec-sdlc-theme',r=document.documentElement;r.classList.add('js');"
         "function night(){var h=new Date().getHours();return h>=20||h<7}"
         "function until(){var d=new Date(),h=d.getHours();if(h>=20){d.setDate(d.getDate()+1);d.setHours(7,0,0,0)}else if(h<7)d.setHours(7,0,0,0);else d.setHours(20,0,0,0);return d.getTime()}"
         "var mem=null;function chosen(){if(mem&&mem.u>Date.now())return mem.t;try{var c=JSON.parse(localStorage.getItem(K)||'null');if(c&&(c.t==='dark'||c.t==='light')&&c.u>Date.now()&&c.u-Date.now()<=864e5)return c.t}catch(e){}return null}"
         "var wait;function paint(){var t=chosen()||(night()?'dark':'light');clearTimeout(wait);wait=setTimeout(paint,Math.min(until()-Date.now(),6e4));if(t!==r.dataset.theme){r.dataset.theme=t;dispatchEvent(new Event('sitetheme'))}}"
         "window.siteTheme={paint:paint,follow:function(t){if(t==='dark'||t==='light'){mem={t:t,u:until()};paint()}},flip:function(){var c={t:r.dataset.theme==='dark'?'light':'dark',u:until()};mem=c;try{localStorage.setItem(K,JSON.stringify(c))}catch(e){}paint()}};document.addEventListener('visibilitychange',function(){if(!document.hidden)paint()});paint()})();")

COUNTER = f'''<script>(function(m,e,t,r,i,k,a){{m[i]=m[i]||function(){{(m[i].a=m[i].a||[]).push(arguments)}};m[i].l=1*new Date();for(var j=0;j<document.scripts.length;j++){{if(document.scripts[j].src===r){{return}}}}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)}})(window,document,'script','https://mc.yandex.ru/metrika/tag.js?id={METRIKA}','ym');ym({METRIKA},'init',{{ssr:true,webvisor:false,clickmap:false,ecommerce:"dataLayer",referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true}});</script>
<noscript><div><img src="https://mc.yandex.ru/watch/{METRIKA}" style="position:absolute;left:-9999px" alt=""></div></noscript>'''

LOGO = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="3" y="3" width="34" height="34" rx="6" fill="var(--paper)" stroke="var(--stamp)" stroke-width="2.4"/><path d="M11 13h18M11 20h9" stroke="var(--line-2)" stroke-width="2.4" stroke-linecap="round"/><path d="m18 26 4.4 4.6L32 19" fill="none" stroke="var(--stamp)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect x='3' y='3' width='34' height='34' rx='6' fill='%23fbfcfa' stroke='%233b3fb6' stroke-width='3'/%3E%3Cpath d='M11 13h18M11 20h9' stroke='%239fabac' stroke-width='2.6' stroke-linecap='round'/%3E%3Cpath d='m17 26 4.6 4.8L32 18.6' fill='none' stroke='%233b3fb6' stroke-width='4.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E"


def head(meta, slug, noindex=False, extra='', stamp=''):
    url = HOST + ('' if slug == 'index' else slug + '.html')
    e = lambda t: escape(t, quote=True)
    ld = {'@context': 'https://schema.org', '@type': 'Course' if slug == 'lessons' else 'LearningResource' if slug.startswith('lesson-') else 'WebSite' if slug == 'index' else 'TechArticle',
          'name' if slug in ('index', 'lessons') or slug.startswith('lesson-') else 'headline': meta['title'], 'description': meta['desc'], 'url': url, 'inLanguage': 'ru',
          'author': {'@type': 'Person', 'name': 'Виталий Александрович Пиков', 'url': 'https://pikov.expert/'}}
    if slug == 'lessons':
        ld['provider'] = {'@type': 'Person', 'name': 'Виталий Александрович Пиков', 'url': 'https://pikov.expert/'}
    robots = '<meta name="robots" content="noindex, nofollow">\n' if noindex else ''
    return f'''<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>{THEME}</script>
<title>{e(meta['title'])}</title>
<meta name="description" content="{e(meta['desc'])}">
<meta name="author" content="Виталий Александрович Пиков">
{robots}<link rel="canonical" href="{url}">
<meta property="og:type" content="{'website' if slug == 'index' else 'article'}">
<meta property="og:locale" content="ru_RU">
<meta property="og:site_name" content="Сертификация процессов безопасной разработки">
<meta property="og:title" content="{e(meta['title'])}">
<meta property="og:description" content="{e(meta['desc'])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{HOST}assets/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{ICON}">
<link rel="preload" href="assets/fonts/golos-text.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="assets/site.css{stamp}">
{extra}<script type="application/ld+json">{pack(ld, slug)}</script>
{COUNTER}
</head>'''


def top(slug):
    links = ''.join(f'<a href="{s}.html"{chr(32) + "aria-current=" + chr(34) + "page" + chr(34) if s == slug or (s == "lessons" and slug.startswith("lesson-")) else ""}>{t}</a>' for s, t in NAV)
    return f'''<a class="skip" href="#main">К содержанию</a>
<header class="top"><div class="wrap">
<a class="brand" href="index.html">{LOGO}<span>Сертификация процессов<small>приказ ФСТЭК России № 240</small></span></a>
<button class="icon burger" id="burger" type="button" aria-expanded="false" aria-controls="nav" aria-label="Открыть меню"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
<nav class="nav" id="nav" aria-label="Разделы сайта">{links}</nav>
<button class="icon" id="theme" type="button" aria-label="Сменить тему"><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.2 8.2 0 0 1 9.5 4 8.2 8.2 0 1 0 20 14.5Z"/></svg><svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.6M12 19.4V22M2 12h2.6M19.4 12H22M4.9 4.9l1.9 1.9M17.2 17.2l1.9 1.9M19.1 4.9l-1.9 1.9M6.8 17.2l-1.9 1.9"/></svg></button>
</div></header>'''


def foot():
    return '''<footer class="foot"><div class="wrap">
<div><p><a class="brand-back" href="https://pikov.expert/ru/">Все материалы</a> на pikov.expert</p><p>Автор: Виталий Александрович Пиков</p></div>
<div><p><a href="sources.html">Источники и дата проверки</a></p><p><a href="teacher.html">Преподавателю</a></p></div>
<div><p>Учебные материалы. Официальные тексты приказов –<br>на <a href="http://publication.pravo.gov.ru/" rel="noopener">портале правовой информации</a>.</p></div>
</div></footer>'''


def toc_html(toc):
    items = ''.join(f'<li><a href="#{i}">{escape(t, quote=False)}</a></li>' for i, t in toc)
    return f'<nav class="toc" aria-label="На этой странице"><details open><summary>На этой странице</summary><p>На этой странице</p><ol>{items}</ol></details></nav>'


def shell(meta, slug, body, toc=None, hero=None, scripts=(), noindex=False, stamp='', extra=''):
    crumbs = '' if slug == 'index' else f'<p class="crumbs"><a href="index.html">Главная</a>{" / <a href=" + chr(34) + "lessons.html" + chr(34) + ">Занятия</a>" if slug.startswith("lesson-") or slug == "teacher" else ""} / {escape(meta["h1"], quote=False)}</p>'
    header = hero or f'<div class="head"><div class="wrap">{crumbs}<h1>{escape(nbsp(meta["h1"]), quote=False)}</h1><p class="lead">{escape(nbsp(meta["lead"]), quote=False)}</p></div></div>'
    side = toc_html(toc) if toc and len(toc) > 2 else ''
    tags = ''.join(f'<script src="assets/{s}{stamp}" defer></script>\n' for s in ('site.js', *scripts))
    return f'''{head(meta, slug, noindex, extra, stamp)}
<body class="p-{slug}">
{top(slug)}
{header}
<div class="wrap page{'' if side else ' solo'}">
{side}
<main id="main">
{body}
</main>
</div>
{foot()}
{tags}</body>
</html>
'''
