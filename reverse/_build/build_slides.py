#!/usr/bin/env python3
"""Колода двух лекций учебного дня и конспект преподавателя из одного файла данных.

Запуск из любой папки:
  python build_slides.py                    – собрать materials/slides.html и materials/lecture-notes.html
  python build_slides.py --pdf --node-modules ПАПКА_NODE_MODULES
                                            – напечатать materials/slides.pdf через Playwright и Chrome

Листинги, байты, хеши и защитные флаги берутся из учебных файлов в labbin/ при каждой сборке.
"""
import argparse
import hashlib
import html
import json
import os
import re
import struct
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent
LABBIN = HERE / 'labbin'
OUT = SITE / 'materials'
DATA = HERE / 'slides.json'
BASE_URL = 'https://reverse.pikov.expert/'

KINDS = {
    'norm': 'Норма',
    'ech': 'Лектор курса Учебного центра «Эшелон»',
    'sci': 'Научная работа',
    'auth': 'Вывод автора',
    'conf': 'Открытая конференция',
    'doc': 'Документация инструмента',
}
GROUPS = ['Нормативные документы', 'Научные публикации', 'Открытые материалы', 'Материалы без открытых ссылок']


# ---------------------------------------------------------------- текст

def esc(s):
    return html.escape(str(s), quote=True)


def typo(t):
    """Неразрывные пробелы там, где перенос мешает читать: «ФСТЭК России», «№ 76», «п. 12.2», «с. 37»."""
    t = t.replace('ФСТЭК России', 'ФСТЭК\u00a0России')
    t = re.sub(r'(№|пп?\.|с\.|ст\.|т\.|вып\.) (?=[\dIVXLC])', lambda m: m.group(1) + '\u00a0', t)
    t = re.sub(r'(\d) (000)\b', '\\1\u00a0\\2', t)
    return t


def fmt(s):
    """Экранирование и простая разметка: **жирный**, `код`."""
    t = typo(esc(s))
    t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t)
    t = re.sub(r'`(.+?)`', r'<code>\1</code>', t)
    return t


def inner_quotes(s):
    """Внутри цитаты в «ёлочках» вложенные кавычки – „лапки“."""
    out, depth = [], 0
    for ch in s:
        if ch == '«':
            out.append('„')
        elif ch == '»':
            out.append('“')
        else:
            out.append(ch)
    return ''.join(out)


# ---------------------------------------------------------------- учебные файлы

def lab_bytes(name):
    return (LABBIN / name).read_bytes()


def listing_lines(name, func, start, end):
    """Строки листинга objdump от адреса start до end включительно (внутри функции func)
    вместе со строками перемещений. Заголовок с путём файла не выводится."""
    text = (LABBIN / name).read_text(encoding='utf-8')
    lines = text.split('\n')
    in_func = func is None
    out, taking = [], False
    for ln in lines:
        m_head = re.match(r'^[0-9a-f]+ <([^>]+)>:$', ln)
        if m_head:
            if taking:
                break
            in_func = (func is None) or (m_head.group(1) == func)
            continue
        if not in_func:
            continue
        m_ins = re.match(r'^\s*([0-9a-f]+):\t(.*)$', ln)
        m_rel = re.match(r'^\t\t\t([0-9a-f]+): (R_\S+)\t(.*)$', ln)
        if m_rel and taking:
            out.append(('rel', '      %s: %s %s' % (m_rel.group(1), m_rel.group(2), m_rel.group(3))))
            continue
        if m_ins:
            addr = m_ins.group(1)
            if addr == start:
                taking = True
            if taking:
                out.append(('ins', ln.expandtabs(8).rstrip()))
            if addr == end and taking:
                # перемещение сразу после последней команды тоже нужно
                idx = lines.index(ln)
                nxt = lines[idx + 1] if idx + 1 < len(lines) else ''
                m2 = re.match(r'^\t\t\t([0-9a-f]+): (R_\S+)\t(.*)$', nxt)
                if m2:
                    out.append(('rel', '      %s: %s %s' % (m2.group(1), m2.group(2), m2.group(3))))
                return out
    raise SystemExit('Листинг %s: не найден диапазон %s–%s в %s' % (name, start, end, func))


def hexdump(data, off=0):
    rows = []
    for i in range(0, len(data), 16):
        chunk = data[i:i + 16]
        hx = ' '.join(chunk[j:j + 2].hex() for j in range(0, len(chunk), 2))
        asc = ''.join(chr(b) if 32 <= b < 127 else '.' for b in chunk)
        rows.append('%08x: %-39s  %s' % (off + i, hx, asc))
    return rows


class Elf:
    PT = {1: 'LOAD', 2: 'DYNAMIC', 0x6474e551: 'GNU_STACK', 0x6474e552: 'GNU_RELRO'}

    def __init__(self, name):
        self.name = name
        b = self.b = lab_bytes(name)
        if b[:4] != b'\x7fELF' or b[4] != 2 or b[5] != 1:
            raise SystemExit('%s: ожидался ELF64 little-endian' % name)
        (self.e_type, self.e_machine, _v, self.e_entry, self.e_phoff, self.e_shoff, _f,
         _eh, self.e_phentsize, self.e_phnum, self.e_shentsize, self.e_shnum, self.e_shstrndx) = \
            struct.unpack_from('<HHIQQQIHHHHHH', b, 16)
        self.ph = []
        for i in range(self.e_phnum):
            p = struct.unpack_from('<IIQQQQQQ', b, self.e_phoff + i * self.e_phentsize)
            self.ph.append({'type': p[0], 'flags': p[1], 'offset': p[2], 'filesz': p[5]})
        self.sh = []
        for i in range(self.e_shnum):
            s = struct.unpack_from('<IIQQQQIIQQ', b, self.e_shoff + i * self.e_shentsize)
            self.sh.append({'type': s[1], 'offset': s[4], 'size': s[5], 'link': s[6], 'entsize': s[9]})

    def seg(self, kind):
        return [p for p in self.ph if self.PT.get(p['type']) == kind]

    def dyn(self):
        res = {}
        for p in self.seg('DYNAMIC'):
            for off in range(p['offset'], p['offset'] + p['filesz'], 16):
                tag, val = struct.unpack_from('<qQ', self.b, off)
                if tag == 0:
                    break
                res[tag] = val
        return res

    def dynsyms(self):
        names = []
        for s in self.sh:
            if s['type'] == 11:  # SHT_DYNSYM
                strtab = self.sh[s['link']]
                for off in range(s['offset'], s['offset'] + s['size'], s['entsize'] or 24):
                    st_name = struct.unpack_from('<I', self.b, off)[0]
                    a = strtab['offset'] + st_name
                    z = self.b.index(b'\0', a)
                    names.append(self.b[a:z].decode('ascii', 'replace'))
        return names

    def protections(self):
        d = self.dyn()
        flags, flags1 = d.get(30, 0), d.get(0x6ffffffb, 0)
        pie = self.e_type == 3 and bool(flags1 & 0x08000000)
        stack = self.seg('GNU_STACK')
        nx = bool(stack) and not (stack[0]['flags'] & 1)
        relro = bool(self.seg('GNU_RELRO'))
        now = bool(flags & 0x8) or bool(flags1 & 0x1)
        canary = '__stack_chk_fail' in self.dynsyms()
        stack_txt = ''.join(c for c, bit in (('R', 4), ('W', 2), ('E', 1)) if stack and stack[0]['flags'] & bit) if stack else 'нет'
        return {
            'type': {2: 'EXEC', 3: 'DYN'}.get(self.e_type, str(self.e_type)),
            'pie': pie, 'nx': nx, 'stack': stack_txt, 'relro': relro, 'now': now, 'canary': canary,
        }


# ---------------------------------------------------------------- части слайда

def kind_chip(kind):
    return '<span class="kind k-%s">%s</span>' % (kind, esc(KINDS[kind]))


def render_quote(q):
    kind = q['kind']
    size = q.get('size', 'm')
    text = q['text']
    if q.get('q'):
        if kind == 'sci':
            shown = '“%s”' % esc(text)
            lang = ' lang="en"'
        else:
            shown = '«%s»' % typo(esc(inner_quotes(text)))
            lang = ''
    else:
        shown = fmt(text)
        lang = ''
    parts = ['<figure class="qt %s k-%s%s">' % (size, kind, '' if q.get('q') else ' para')]
    parts.append('<blockquote class="qt-text"%s>%s</blockquote>' % (lang, shown))
    if q.get('tr'):
        parts.append('<p class="qt-tr">Перевод: %s</p>' % fmt(q['tr']))
    if q.get('ctx'):
        parts.append('<p class="qt-ctx">%s</p>' % fmt(q['ctx']))
    meta = [kind_chip(kind)]
    if q.get('who'):
        meta.append('<span class="who">%s</span>' % fmt(q['who']))
    if q.get('ref'):
        meta.append('<span class="qref">%s</span>' % fmt(q['ref']))
    parts.append('<figcaption class="qt-meta">%s</figcaption></figure>' % ''.join(meta))
    return ''.join(parts)


def render_code(c):
    lines = listing_lines(c['file'], c.get('func'), c['from'], c['to'])
    hl = c.get('hl', [])
    body = []
    for kind, ln in lines:
        cls = 'ln rel' if kind == 'rel' else 'ln'
        if kind == 'ins' and any(h in ln for h in hl):
            cls += ' hl'
        if kind == 'rel' and any(h in ln for h in hl):
            cls += ' hl'
        body.append('<span class="%s">%s</span>' % (cls, esc(ln)))
    head = '%s &lt;%s&gt;' % (esc(c['file']), esc(c['func'])) if c.get('func') else esc(c['file'])
    return ('<figure class="lst"><pre class="code" tabindex="0" aria-label="Листинг %s"><span class="ln fn">%s:</span>%s</pre>'
            '<figcaption class="code-cap">%s</figcaption></figure>') % (
        esc(c['file']), head, ''.join(body), fmt(c.get('cap', '')))


def render_part(p, ctx):
    t = p['t']
    if t == 'cards':
        cols = p.get('cols', 3)
        items = []
        for it in p['items']:
            ref = '<span class="ref">%s</span>' % fmt(it['ref']) if it.get('ref') else ''
            items.append('<div class="card"><div class="c-head">%s</div><div class="c-text">%s</div>%s</div>' % (
                fmt(it['h']), fmt(it['x']), ref))
        return '<div class="grid g%d">%s</div>' % (cols, ''.join(items))
    if t == 'flow':
        n = len(p['items'])
        items = ['<div class="step"><span class="s-n">%d</span><div class="s-head">%s</div><div class="s-text">%s</div></div>' % (
            i + 1, fmt(it['h']), fmt(it['x'])) for i, it in enumerate(p['items'])]
        return '<div class="flow f%d">%s</div>' % (n, ''.join(items))
    if t == 'quote':
        return render_quote(p)
    if t == 'quotes':
        return '<div class="grid g%d qgrid">%s</div>' % (p.get('cols', 2), ''.join(render_quote(q) for q in p['items']))
    if t == 'table':
        cols = ''.join('<col style="width:%d%%"/>' % w for w in p['w'])
        head = ''.join('<th>%s</th>' % fmt(h) for h in p['head'])
        rows = ''.join('<tr>%s</tr>' % ''.join('<td>%s</td>' % fmt(c) for c in r) for r in p['rows'])
        cls = 'tbl ' + p.get('cls', '')
        return '<table class="%s"><colgroup>%s</colgroup><thead><tr>%s</tr></thead><tbody>%s</tbody></table>' % (cls.strip(), cols, head, rows)
    if t == 'compare':
        def side(s, cls):
            return '<div class="cmp %s"><div class="cmp-h">%s</div><ul>%s</ul></div>' % (
                cls, fmt(s['h']), ''.join('<li>%s</li>' % fmt(x) for x in s['items']))
        return '<div class="cmp-wrap">%s%s</div>' % (side(p['l'], 'l'), side(p['r'], 'r'))
    if t == 'list':
        tag = 'ol' if p.get('numbered') else 'ul'
        cls = ['lst-items']
        if p.get('small'):
            cls.append('small')
        if p.get('cols') == 2:
            cls.append('two')
        return '<%s class="%s">%s</%s>' % (tag, ' '.join(cls), ''.join('<li>%s</li>' % fmt(x) for x in p['items']), tag)
    if t == 'callout':
        return '<div class="callout"><b>%s</b> %s</div>' % (fmt(p['b']), fmt(p['x']))
    if t == 'qs':
        return '<div class="quiz">%s</div>' % ''.join(
            '<div class="q-item"><span class="q-badge">%d</span><span>%s</span></div>' % (i + 1, fmt(q)) for i, q in enumerate(p['items']))
    if t == 'stats':
        return '<div class="stats s%d">%s</div>' % (len(p['items']), ''.join(
            '<div class="stat"><span class="st-v">%s</span><span class="st-l">%s</span></div>' % (fmt(s['v']), fmt(s['l'])) for s in p['items']))
    if t == 'filesizes':
        items = []
        for it in p['items']:
            size = len(lab_bytes(it['file']))
            items.append('<div class="stat"><span class="st-v">%s байт</span><span class="st-l"><code>%s</code>: %s</span></div>' % (
                '{:,}'.format(size).replace(',', '\u00a0'), esc(it['file']), fmt(it['l'])))
        return '<div class="stats s%d">%s</div>' % (len(items), ''.join(items))
    if t == 'code':
        return render_code(p)
    if t == 'codes':
        return '<div class="codes c%d">%s</div>' % (len(p['items']), ''.join(render_code(c) for c in p['items']))
    if t == 'row':
        cols = ''.join('<div class="col">%s</div>' % ''.join(render_part(x, ctx) for x in col) for col in p['parts'])
        return '<div class="row" style="--cols:%s">%s</div>' % (esc(p['cols']), cols)
    if t == 'elfhdr':
        e = Elf(p['file'])
        dump = hexdump(e.b[:32])
        b = e.b
        rows = [
            ('0–3', ' '.join('%02X' % x for x in b[0:4]), 'сигнатура', '«\\x7FELF»'),
            ('4', '%02X' % b[4], 'класс', '64 бита' if b[4] == 2 else '32 бита'),
            ('5', '%02X' % b[5], 'порядок байтов', 'little-endian' if b[5] == 1 else 'big-endian'),
            ('16–17', '%02X %02X' % (b[16], b[17]), 'тип файла (e_type)',
             {2: 'EXEC – обычный исполняемый', 3: 'DYN – позиционно-независимый'}.get(e.e_type, str(e.e_type))),
            ('18–19', '%02X %02X' % (b[18], b[19]), 'архитектура (e_machine)', 'x86-64' if e.e_machine == 62 else str(e.e_machine)),
            ('24–31', ' '.join('%02X' % x for x in b[24:28]) + ' …', 'точка входа (e_entry)', '0x%x' % e.e_entry),
        ]
        tr = ''.join('<tr><td>%s</td><td><code>%s</code></td><td>%s</td><td>%s</td></tr>' % tuple(esc(x) for x in r) for r in rows)
        return ('<figure class="lst"><pre class="code hex" tabindex="0" aria-label="Шестнадцатеричный дамп">%s</pre>'
                '<figcaption class="code-cap">%s</figcaption></figure>'
                '<table class="tbl small"><colgroup><col style="width:13%%"/><col style="width:25%%"/><col style="width:30%%"/><col style="width:32%%"/></colgroup>'
                '<thead><tr><th>Смещение</th><th>Байты</th><th>Поле</th><th>Значение</th></tr></thead><tbody>%s</tbody></table>') % (
            ''.join('<span class="ln">%s</span>' % esc(r) for r in dump), fmt(p['cap']), tr)
    if t == 'hashes':
        rows, digests = [], []
        for r in p['rows']:
            d = hashlib.sha256(lab_bytes(r['file'])).hexdigest()
            digests.append(d)
            rows.append('<tr><td><code>%s</code></td><td>%s</td><td><code>%s…</code></td></tr>' % (esc(r['file']), fmt(r['how']), d[:20]))
        a, b = lab_bytes(p['rows'][0]['file']), lab_bytes(p['rows'][1]['file'])
        diff = sum(x != y for x, y in zip(a, b)) + abs(len(a) - len(b))
        same = digests[2] == digests[3]
        ctx['facts']['version_diff'] = diff
        cap = 'Первые две сборки отличаются в %d байтах из %s; %s. %s' % (
            diff, '{:,}'.format(len(a)).replace(',', '\u00a0'),
            'две последние совпадают побайтно' if same else 'две последние тоже различаются', p['cap'])
        return ('<table class="tbl small hashes"><colgroup><col style="width:28%%"/><col style="width:38%%"/><col style="width:34%%"/></colgroup>'
                '<thead><tr><th>Сборка</th><th>Как собрана</th><th>SHA-256 (начало)</th></tr></thead><tbody>%s</tbody></table>'
                '<p class="code-cap">%s</p>') % (''.join(rows), fmt(cap))
    if t == 'elfprot':
        fa, fb = p['files']
        pa, pb = Elf(fa).protections(), Elf(fb).protections()

        def yes(v, txt_yes='есть', txt_no='нет'):
            return '<span class="badge %s">%s</span>' % ('b2' if v else 'b0', txt_yes if v else txt_no)
        rows = [
            ('PIE (допускает загрузку по случайному адресу при включённой ASLR)', 'тип файла и флаг PIE в FLAGS_1', '%s %s' % (esc(pa['type']), yes(pa['pie'])), '%s %s' % (esc(pb['type']), yes(pb['pie']))),
            ('NX (стек не исполняется)', 'права сегмента GNU_STACK', '%s %s' % (esc(pa['stack']), yes(pa['nx'])), '%s %s' % (esc(pb['stack']), yes(pb['nx']))),
            ('RELRO', 'сегмент GNU_RELRO', yes(pa['relro']), yes(pb['relro'])),
            ('BIND_NOW (полный RELRO)', 'флаг в секции .dynamic', yes(pa['now']), yes(pb['now'])),
            ('Stack protector', 'импорт __stack_chk_fail', yes(pa['canary']), yes(pb['canary'])),
            ('Флаги сборки', 'из сценария сборки', ' '.join('<code class="flag">%s</code>' % esc(f) for f in p['flags'][fa].split()), ' '.join('<code class="flag">%s</code>' % esc(f) for f in p['flags'][fb].split())),
        ]
        tr = ''.join('<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>' % (esc(r[0]), esc(r[1]), r[2], r[3]) for r in rows)
        return ('<table class="tbl elfprot"><colgroup><col style="width:24%%"/><col style="width:24%%"/><col style="width:26%%"/><col style="width:26%%"/></colgroup>'
                '<thead><tr><th>Защита</th><th>Признак в ELF</th><th>%s</th><th>%s</th></tr></thead><tbody>%s</tbody></table>') % (esc(fa), esc(fb), tr)
    raise SystemExit('Неизвестная часть слайда: %s' % t)


# ---------------------------------------------------------------- слайды

def lecture_slides(data, lec):
    return [s for s in data['slides'] if s['lecture'] == lec]


def lecture_sources(data, lec):
    used = {i for s in lecture_slides(data, lec) for i in s.get('src', [])}
    return [i for i in data['sources'] if i in used]


def source_item(src):
    url = src.get('url')
    tail = ' <a href="%s" rel="noopener">%s</a>' % (esc(url), esc(url)) if url else ''
    return '<li>%s%s</li>' % (fmt(src['text']), tail)


def render_sources_slide(data, lec, groups=None):
    ids = lecture_sources(data, lec)
    out = []
    for g in (groups or GROUPS):
        items = [data['sources'][i] for i in ids if data['sources'][i]['group'] == g]
        if items:
            out.append('<div class="srcg"><div class="srcg-h">%s</div><ol>%s</ol></div>' % (esc(g), ''.join(source_item(x) for x in items)))
    return '<div class="srcs">%s</div>' % ''.join(out)


def render_slide(s, data, ctx):
    lec = s['lecture']
    ls = lecture_slides(data, lec)
    k = ls.index(s) + 1
    total = len(data['slides'])
    kicker = '%s · слайд %d из %d' % (data['meta']['lectures'][str(lec)]['short'], k, len(ls))
    num = '<span class="num">%d / %d</span>' % (s['n'], total)
    if s['layout'] == 'title':
        tag = 'h1' if s['n'] == 1 else 'h2'
        plan = ''.join('<div class="tl-item%s"><span class="tl-time">90 мин</span><span class="tl-kind">%s</span><span class="tl-title">%s</span></div>' % (
            ' now' if p['kind'] == data['meta']['lectures'][str(lec)]['short'] else '', esc(p['kind']), esc(p['title'])) for p in data['meta']['plan'])
        body = ('<div class="body"><div class="t-wrap"><p class="t-course">«%s»</p><%s class="t-title">%s</%s>'
                '<p class="t-topic">%s</p><div class="tl">%s</div><div class="t-msg">%s</div><p class="t-author">%s · автор и преподаватель</p></div></div>') % (
            esc(data['meta']['course']), tag, esc(s['title']), tag, esc(s['topic']), plan, fmt(s['msg']), esc(data['meta']['author_short']))
        return '<section aria-label="Слайд %d" class="slide lay-title" data-n="%d" id="s%d">%s<footer class="sf"><span class="src"></span>%s</footer></section>' % (
            s['n'], s['n'], s['n'], body, num)
    if s['layout'] == 'sources':
        content = render_sources_slide(data, lec, s.get('groups'))
        foot = 'Научные работы – по doi.org; пункты и страницы норм – на слайдах лекции'
    else:
        content = ''.join(render_part(p, ctx) for p in s['parts'])
        foot = s.get('foot', '')
    return ('<section aria-label="Слайд %d" class="slide lay-%s" data-n="%d" id="s%d"><header class="sh"><div class="kick">%s</div><h2>%s</h2></header>'
            '<div class="body">%s</div><footer class="sf"><span class="src">%s</span>%s</footer></section>') % (
        s['n'], esc(s['layout']), s['n'], s['n'], esc(kicker), fmt(s['title']), content, fmt(foot), num)


THEME_HEAD = r"""(function () {
  const root = document.documentElement;
  const printView = new URLSearchParams(location.search).has('print');
  const key = 'report-theme-choice';
  // Night (20:00-07:00 local time) is dark by default; a manual choice lasts until the next switch.
  const themeNight = () => { const h = new Date().getHours(); return h >= 20 || h < 7; };
  const themeUntil = () => { const n = new Date(), b = new Date(n), h = n.getHours(); if (h >= 20) { b.setDate(b.getDate() + 1); b.setHours(7, 0, 0, 0); } else if (h < 7) b.setHours(7, 0, 0, 0); else b.setHours(20, 0, 0, 0); return b.getTime(); };
  const themeValid = c => !!c && c.v === 2 && (c.theme === 'dark' || c.theme === 'light') && c.until > Date.now() && c.until <= themeUntil();
  let manualChoice = null, boundaryTimer, unsaved = false;
  function restore() {
    if (unsaved && themeValid(manualChoice)) return;
    unsaved = false;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (themeValid(saved)) manualChoice = saved;
      else if (!themeValid(manualChoice)) manualChoice = null;
    } catch (_) { /* storage is blocked: keep the in-memory choice */ }
  }
  function paint() {
    const theme = printView ? 'light' : (themeValid(manualChoice) ? manualChoice.theme : (themeNight() ? 'dark' : 'light'));
    root.dataset.theme = theme;
    const button = document.getElementById(BUTTON_ID);
    if (!button) return;
    const caption = theme === 'dark' ? 'Светлая тема' : 'Тёмная тема';
    button.querySelector('span').textContent = caption;
    button.title = caption + ' (T)';
    button.setAttribute('aria-label', caption);
  }
  function refresh() {
    restore();
    paint();
    if (printView) return;
    clearTimeout(boundaryTimer);
    boundaryTimer = setTimeout(refresh, Math.max(0, themeUntil() - Date.now()));
  }
  if (printView) root.dataset.print = '1';
  refresh();
  addEventListener('storage', event => { if (event.key === key || event.key === null) refresh(); });
  addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById(BUTTON_ID);
    if (!button || printView) return;
    button.addEventListener('click', () => {
      manualChoice = { v: 2, theme: root.dataset.theme === 'dark' ? 'light' : 'dark', until: themeUntil() };
      try { localStorage.setItem(key, JSON.stringify(manualChoice)); unsaved = false; } catch (_) { unsaved = true; }
      paint();
    });
    paint();
  });
})();"""

METRIKA = """<script>
if(location.protocol==='https:' && location.hostname==='reverse.pikov.expert'){
(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();k=e.createElement(t);a=e.getElementsByTagName(t)[0];k.async=1;k.src=r;a.parentNode.insertBefore(k,a)})(window,document,'script','https://mc.yandex.ru/metrika/tag.js','ym');
ym(109116119, 'init', {clickmap:true,trackLinks:true,accurateTrackBounce:true,webvisor:false});
}
</script>"""

TOKENS_LIGHT = """--bg:#eef1ef;--paper:#fbfcfb;--ink:#17262b;--muted:#55656a;--line:#d6dfdc;--acc:#0e5a62;--acc-ink:#ffffff;--acc-soft:#e1efef;
--amb:#914409;--amb-soft:#fbefe3;--card:#ffffff;--b0:#b3261e;--b0-ink:#ffffff;--b1:#c47f12;--b1-ink:#1d1300;--b2:#2e7d32;--b2-ink:#ffffff;--bn:#50636a;--bn-ink:#ffffff;--zebra:#f3f6f5;
--code-bg:#f1f4f3;--code-ink:#1b2b30;--hl:#fbe3bd;--hl-ink:#3d2100;
--k-norm:#0e5a62;--k-norm-ink:#ffffff;--k-ech:#914409;--k-ech-ink:#ffffff;--k-sci:#3a4a9c;--k-sci-ink:#ffffff;--k-auth:#4f6167;--k-auth-ink:#ffffff;--k-conf:#6a3d9a;--k-conf-ink:#ffffff;--k-doc:#2b6e2f;--k-doc-ink:#ffffff"""
TOKENS_DARK = """--bg:#0d1416;--paper:#121c1f;--ink:#e4ecec;--muted:#a3b3b6;--line:#2b3d41;--acc:#62b8bf;--acc-ink:#071315;--acc-soft:#16302f;
--amb:#e7a25e;--amb-soft:#2d2215;--card:#182528;--b0:#ef8a84;--b0-ink:#2a0806;--b1:#f0c062;--b1-ink:#241800;--b2:#86c98a;--b2-ink:#0b2210;--bn:#a8b8bc;--bn-ink:#0c1517;--zebra:#152124;
--code-bg:#0f191b;--code-ink:#dbe6e6;--hl:#4a3517;--hl-ink:#ffe7c2;
--k-norm:#62b8bf;--k-norm-ink:#071315;--k-ech:#e7a25e;--k-ech-ink:#241400;--k-sci:#a9b6ff;--k-sci-ink:#0b1033;--k-auth:#b3c2c6;--k-auth-ink:#0c1517;--k-conf:#cfaaf5;--k-conf-ink:#1d0b30;--k-doc:#8fd193;--k-doc-ink:#0b2210"""

SLIDES_CSS = """:root{%(light)s}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){%(dark)s}}
:root[data-theme="dark"]{%(dark)s}
:root{color-scheme:light;--bar:56px}:root[data-theme="dark"]{color-scheme:dark}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);font-family:"Segoe UI",Inter,Arial,sans-serif}
.deck{display:flex;flex-direction:column;align-items:center;gap:28px;padding:28px 0 80px}
.slide{position:relative;width:1280px;height:720px;background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:34px 56px 58px 60px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.08)}
.slide::before{content:"";position:absolute;left:0;top:0;bottom:0;width:10px;background:linear-gradient(var(--acc),var(--amb))}
.sh{margin-bottom:14px}.kick{font-size:13.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--acc);font-weight:600}
h2{font-size:31px;line-height:1.15;margin:5px 0 0;font-weight:700}
.body{flex:1;display:flex;flex-direction:column;gap:12px;min-height:0}
.sf{position:absolute;left:60px;right:56px;bottom:14px;display:flex;justify-content:space-between;align-items:flex-end;gap:20px;font-size:12.5px;line-height:1.3;color:var(--muted)}
.sf .src{max-width:1040px}.sf .num{white-space:nowrap}
.grid{display:grid;gap:12px}.g1{grid-template-columns:1fr}.g2{grid-template-columns:repeat(2,minmax(0,1fr))}.g3{grid-template-columns:repeat(3,minmax(0,1fr))}.g4{grid-template-columns:repeat(4,minmax(0,1fr))}
.card{background:var(--card);border:1px solid var(--line);border-top:4px solid var(--acc);border-radius:10px;padding:11px 14px;display:flex;flex-direction:column;gap:5px}
.c-head{font-weight:700;font-size:18px;line-height:1.25}.c-text{font-size:16px;line-height:1.36}.g4 .c-head{font-size:16.5px}.g4 .c-text{font-size:15px}
.ref{align-self:flex-start;margin-top:auto;font-size:12.5px;color:var(--acc);background:var(--acc-soft);border-radius:999px;padding:2px 10px}
.callout{margin-top:auto;background:var(--amb-soft);border-left:6px solid var(--amb);border-radius:8px;padding:10px 16px;font-size:17px;line-height:1.38}
.callout b{color:var(--amb)}
.tbl{width:100%%;border-collapse:collapse;font-size:16px;table-layout:fixed}.tbl th{background:var(--acc);color:var(--acc-ink);text-align:left;padding:7px 10px;font-weight:600}
.tbl td{padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top;line-height:1.32}.tbl tbody tr:nth-child(even) td{background:var(--zebra)}
.tbl.dense{font-size:15.5px}.tbl.dense td{padding:4px 10px}.tbl.small{font-size:15px}.tbl.small td{padding:5px 9px}
.tbl code,.c-text code,.st-l code{font-family:Consolas,"Cascadia Mono",monospace;font-size:.92em}code.flag{white-space:nowrap}
.flow{display:grid;gap:10px}.f3{grid-template-columns:repeat(3,minmax(0,1fr))}.f4{grid-template-columns:repeat(4,minmax(0,1fr))}.f5{grid-template-columns:repeat(5,minmax(0,1fr))}
.step{position:relative;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 13px;display:flex;flex-direction:column;gap:4px}
.s-n{display:inline-flex;width:28px;height:28px;border-radius:50%%;background:var(--acc);color:var(--acc-ink);align-items:center;justify-content:center;font-weight:700;font-size:14px}
.s-head{font-weight:700;font-size:17px}.s-text{font-size:15px;line-height:1.33}
.cmp-wrap{display:grid;grid-template-columns:1fr 1fr;gap:14px}.cmp{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 18px}
.cmp-h{font-size:19px;font-weight:700;margin-bottom:6px}.cmp.l .cmp-h{color:var(--acc)}.cmp.r .cmp-h{color:var(--amb)}
.cmp ul{margin:0;padding-left:20px}.cmp li{font-size:16.5px;line-height:1.36;margin:4px 0}
.stats{display:grid;gap:12px}.stats.s2{grid-template-columns:1fr}.stats.s3{grid-template-columns:repeat(3,minmax(0,1fr))}
.stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 16px;display:flex;flex-direction:column;gap:4px}
.st-v{font-size:30px;font-weight:800;color:var(--acc);line-height:1.05}.st-l{font-size:15.5px;line-height:1.35}
.lst-items{margin:0;padding-left:24px}.lst-items li{font-size:18px;line-height:1.38;margin:6px 0}.lst-items.small li{font-size:16px;margin:4px 0}
.lst-items.two{columns:2;column-gap:34px}.lst-items.two li{break-inside:avoid}
.quiz{display:flex;flex-direction:column;gap:12px}.q-item{display:flex;gap:14px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 18px;font-size:20px;line-height:1.35}
.q-badge{flex:none;width:38px;height:38px;border-radius:10px;background:var(--acc);color:var(--acc-ink);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:19px}
.row{display:grid;grid-template-columns:var(--cols);gap:14px;min-height:0}.row>.col{display:flex;flex-direction:column;gap:12px;min-width:0}
.qt{margin:0;background:var(--card);border:1px solid var(--line);border-left:6px solid var(--qk);border-radius:10px;padding:10px 16px;display:flex;flex-direction:column;gap:5px;min-width:0}
.qt.para{border-left-style:dashed}
.k-norm{--qk:var(--k-norm);--qk-ink:var(--k-norm-ink)}.k-ech{--qk:var(--k-ech);--qk-ink:var(--k-ech-ink)}.k-sci{--qk:var(--k-sci);--qk-ink:var(--k-sci-ink)}
.k-auth{--qk:var(--k-auth);--qk-ink:var(--k-auth-ink)}.k-conf{--qk:var(--k-conf);--qk-ink:var(--k-conf-ink)}.k-doc{--qk:var(--k-doc);--qk-ink:var(--k-doc-ink)}
.qt-text{margin:0;line-height:1.36}.qt.xl .qt-text{font-size:33px;font-weight:650;line-height:1.22}.qt.l .qt-text{font-size:24px;font-weight:600;line-height:1.28}
.qt.m .qt-text{font-size:19.5px}.qt.s .qt-text{font-size:16px}
.qt-tr,.qt-ctx{margin:0;font-size:14.5px;line-height:1.36;color:var(--muted)}
.qt-meta{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;font-size:13px;line-height:1.3;color:var(--muted)}
.qt-meta .who{color:var(--ink);font-weight:600}
.kind{border-radius:999px;padding:2px 10px;font-weight:700;font-size:12px;background:var(--qk);color:var(--qk-ink)}
.lst{margin:0;min-width:0}
pre.code{margin:0;font:13.5px/1.42 Consolas,"Cascadia Mono",monospace;background:var(--code-bg);color:var(--code-ink);border:1px solid var(--line);border-radius:8px;padding:8px 10px;overflow-x:auto;white-space:pre}
pre.code .ln{display:block;min-width:max-content}pre.code .fn{color:var(--muted)}pre.code .rel{color:var(--muted)}
pre.code .hl{background:var(--hl);color:var(--hl-ink);border-radius:3px}
pre.code:focus-visible{outline:3px solid var(--amb);outline-offset:2px}
.code-cap{margin:4px 0 0;font-size:14px;line-height:1.35;color:var(--muted)}
.codes{display:grid;gap:12px}.codes.c3 pre.code{font-size:12.5px;padding:8px}.codes.c3{grid-template-columns:repeat(3,minmax(0,1fr))}.codes.c2{grid-template-columns:repeat(2,minmax(0,1fr))}
.badge{display:inline-block;border-radius:999px;padding:1px 9px;font-weight:700;font-size:12.5px}
.b0{background:var(--b0);color:var(--b0-ink)}.b2{background:var(--b2);color:var(--b2-ink)}
.srcs{columns:2;column-gap:30px;column-fill:balance;font-size:12px;line-height:1.3}.srcg-h{font-weight:700;color:var(--acc);font-size:13px;margin:0 0 3px;break-after:avoid}
.srcs ol{margin:0 0 8px;padding-left:18px}.srcs li{margin:0 0 3px;break-inside:avoid}.srcs a{color:var(--acc);overflow-wrap:anywhere}
.lay-title .body{justify-content:center}.t-wrap{display:flex;flex-direction:column;gap:14px}.t-course{margin:0;font-size:15px;color:var(--muted);letter-spacing:.02em}
.t-title{margin:0;font-size:42px;line-height:1.12}.t-topic{margin:0;font-size:17px;color:var(--muted)}
.tl{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:6px}.tl-item{background:var(--card);border:1px solid var(--line);border-top:4px solid var(--line);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:3px}
.tl-item.now{border-top-color:var(--acc)}
.tl-time{font-weight:700;color:var(--acc);font-size:14px}.tl-kind{font-weight:700;font-size:15px}.tl-title{font-size:12.5px;line-height:1.28;color:var(--muted)}
.t-msg{background:var(--amb-soft);border-left:6px solid var(--amb);border-radius:8px;padding:14px 18px;font-size:20px;line-height:1.35;font-weight:600}
.t-author{margin:0;font-size:15px;color:var(--muted)}
.tools{position:sticky;top:0;z-index:10;background:var(--paper);border-bottom:1px solid var(--line)}
.bar{max-width:1280px;min-height:calc(var(--bar) - 1px);margin:auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 14px}
.doc-route{display:flex;align-items:center;flex-wrap:wrap;gap:5px 20px;min-width:0;font:500 15px/1.3 "Segoe UI",system-ui,sans-serif;color:var(--ink)}
.doc-route a{display:inline-flex;align-items:center;min-height:36px;color:var(--acc);text-underline-offset:4px;text-decoration-thickness:1px}
.doc-route .brand-back{font-weight:700;color:var(--ink);text-decoration:none}.doc-route a:hover{text-decoration:underline}
.doc-route a:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.tools button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:40px;min-width:40px;padding:6px 12px;background:var(--paper);color:var(--acc);font:600 15px/1.25 "Segoe UI",system-ui,sans-serif;border:1px solid var(--acc);border-radius:9px;cursor:pointer}
.tools .theme{flex:none;background:var(--acc);color:var(--acc-ink);border-color:transparent}
.theme svg{width:19px;height:19px;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;fill:none}
:root[data-theme="dark"] .moon,:root:not([data-theme="dark"]) .sun{display:none}
.tools button:hover{background:var(--acc-soft);color:var(--ink);border-color:var(--acc)}
.tools button:focus-visible{outline:3px solid var(--amb);outline-offset:2px}
.pager{display:none;gap:8px;align-items:center}.pager output{min-width:4.4em;text-align:center;font-size:15px;font-variant-numeric:tabular-nums}.pager .turn{padding:0;font-size:22px}
.hint{text-align:center;font-size:15px;color:var(--muted);margin:0 auto 14px}
html[data-print] .tools,html[data-print] .hint{display:none}
body.present .deck{padding:0;gap:0}body.present .slide{display:none;position:fixed;left:50%%;top:calc(50%% + var(--bar)/2);transform-origin:center center;border-radius:0;box-shadow:none}
body.present .slide.on{display:flex}body.present .hint{display:none}body.present .pager{display:flex}body.present{overflow:hidden}
@media screen{body:not(.present) .slide{zoom:var(--deck-zoom,1);flex-shrink:0}.slide{scroll-margin-top:calc(var(--bar) + 8px)}body:not(.present) .deck{gap:clamp(12px,2vw,28px);padding-top:16px;padding-bottom:16px}}
@media screen and (max-width:1100px),screen and (max-height:630px){
 html:not([data-print]) body.present{overflow:visible}
 html:not([data-print]) .deck{display:block;padding:0 0 14px;max-width:960px;margin:auto}
 html:not([data-print]) body .slide{position:relative;inset:auto;transform:none!important;zoom:1;width:100%%;height:auto;min-height:0;padding:clamp(18px,3.5vw,36px) clamp(15px,3.5vw,36px);border-radius:0;overflow:visible;margin:12px auto}
 html:not([data-print]) body.present .slide.on{margin:0;min-height:calc(100dvh - var(--bar))}
 .slide::before{width:5px}.body{min-height:auto}
 .sf{position:static;margin-top:20px;font-size:14px}.sf .src{max-width:none}
 h2,.t-title{font-size:clamp(22px,4vw,31px)}
 .g3,.g4,.f4,.f5,.f3,.tl,.stats.s3,.codes.c3{grid-template-columns:repeat(2,minmax(0,1fr))}
 .row{grid-template-columns:1fr}.cmp-wrap{grid-template-columns:1fr}
 .qt.xl .qt-text{font-size:clamp(22px,4.4vw,30px)}.qt.l .qt-text{font-size:clamp(19px,3.6vw,24px)}
 .ref,.s-text,.tl-title,.c-text,.st-l,.qt-tr,.qt-ctx,.code-cap{font-size:15px;line-height:1.42}
 .callout,.t-msg,.q-item,.lst-items li{font-size:17px}
 .tbl,.tbl.small,.tbl.dense{font-size:15.5px;table-layout:auto}.tbl col{width:auto!important}
 .srcs{columns:1;font-size:14px}
 .lst-items.two{columns:1}
}
@media screen and (max-width:680px){
 .grid,.flow,.tl,.cmp-wrap,.stats.s3,.codes.c3,.codes.c2{grid-template-columns:1fr}
 .kick{font-size:12.5px}.q-item{font-size:17px;padding:11px}.q-badge{width:30px;height:30px;font-size:16px}
 .sf{display:block}.sf .num{display:block;margin-top:5px}
 .tbl{display:block;overflow-x:auto}
 .bar{gap:5px;padding-inline:9px}.doc-route{gap:0 10px}.doc-route a{min-height:28px}.doc-route .brand-back{display:none}
 .tools button{font-size:14px;padding-inline:8px}.theme svg{width:16px;height:16px}
 #exit-show{font-size:0;gap:0;min-width:36px;padding:0}#exit-show::before{content:'×';font-size:23px}
 .hint{display:none}
}
@media screen and (max-width:480px){#theme span{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}.tools .theme{padding-inline:8px}}
@media print{@page{size:1280px 720px;margin:0}
 :root[data-theme]{color-scheme:light;%(light)s}
 html,body{background:#fff}.deck{display:block;padding:0}.tools,.hint{display:none!important}
 .slide{display:flex;position:relative;inset:auto;transform:none!important;zoom:1;border:0;border-radius:0;box-shadow:none;page-break-after:always;break-after:page}
 .slide:last-child{break-after:auto;page-break-after:auto}
 pre.code{overflow:hidden}
}
""" % {'light': TOKENS_LIGHT, 'dark': TOKENS_DARK}

ENGINE = r"""(function(){var ss=[].slice.call(document.querySelectorAll('.slide')),i=0,b=document.body;
const bar=document.querySelector('.tools');
function sizeBar(){var r=document.documentElement.style;r.setProperty('--bar','0px');r.setProperty('--bar',bar.offsetHeight+'px');}
function fit(){sizeBar();var k=Math.min(innerWidth/1280,Math.max(1,innerHeight-bar.offsetHeight)/720);ss.forEach(function(s){s.style.transform='translate(-50%,-50%) scale('+k+')';});}
function show(n){i=Math.max(0,Math.min(ss.length-1,n));ss.forEach(function(s,j){s.classList.toggle('on',j===i);});document.getElementById('counter').textContent=(i+1)+' / '+ss.length;
 history.replaceState(null,'','#'+(i+1));window.scrollTo(0,0);}
function present(on){var link=new URL(location.href);if(on)link.searchParams.set('present','');else link.searchParams.delete('present');history.replaceState(null,'',link.href);b.classList.toggle('present',on);if(on){fit();show(i);}else{ss.forEach(function(s){s.style.transform='';});sizeList();ss[i].scrollIntoView();}}
addEventListener('resize',function(){if(b.classList.contains('present'))fit();});
addEventListener('keydown',function(e){var k=e.key;if(e.metaKey||e.altKey||e.ctrlKey||document.documentElement.hasAttribute('data-print'))return;
 if(['t','T','е','Е'].includes(k)){if(!e.repeat)document.getElementById('theme').click();e.preventDefault();return;}
 if(k==='p'||k==='P'||k==='з'||k==='З'){present(!b.classList.contains('present'));return;}
 if(!b.classList.contains('present')||e.target.closest('input,textarea,select')||(k===' '&&e.target.closest('a,button')))return;
 if(k==='ArrowRight'||k==='PageDown'||k===' '){show(i+1);e.preventDefault();}
 else if(k==='ArrowLeft'||k==='PageUp'){show(i-1);e.preventDefault();}else if(k==='Home'){show(0);}else if(k==='End'){show(ss.length-1);}else if(k==='Escape'){present(false);}});
document.addEventListener('click',function(e){if(b.classList.contains('present')&&!e.target.closest('.tools,a,button,pre')&&!window.getSelection().toString()){show(i+(e.clientX>innerWidth/3?1:-1));}});
document.getElementById('back').onclick=function(){show(i-1);};
document.getElementById('forward').onclick=function(){show(i+1);};
document.getElementById('exit-show').onclick=function(){present(false);};
function sizeList(){sizeBar();document.documentElement.style.setProperty('--deck-zoom',String(Math.min(1,Math.max(1,document.documentElement.clientWidth-18)/1280)));}
function sync(){var m=location.hash.match(/^#s?([0-9]+)$/),n=m?Number(m[1]):1;
 i=Math.min(ss.length-1,Math.max(0,n-1));
 if(b.classList.contains('present'))show(i);
 else if(m){if(n!==i+1)history.replaceState(null,'','#'+(i+1));ss[i].scrollIntoView({block:'start'});}}
sizeList();addEventListener('resize',sizeList);addEventListener('hashchange',sync);
if(!document.documentElement.hasAttribute('data-print')&&new URLSearchParams(location.search).has('present')){b.classList.add('present');fit();}sync();
document.querySelector('.deck').addEventListener('click',function(e){if(document.documentElement.hasAttribute('data-print'))return;if(!b.classList.contains('present')&&!e.target.closest('a,button,pre')&&!window.getSelection().toString()){var slide=e.target.closest('.slide');if(slide){i=ss.indexOf(slide);present(true);e.stopPropagation();}}});})();"""


def head_meta(title, description, path, json_name):
    url = BASE_URL + path
    ld = {
        '@context': 'https://schema.org', '@type': 'CreativeWork', 'name': title, 'description': description,
        'inLanguage': 'ru', 'url': url,
        'author': {'@type': 'Person', 'name': 'Виталий Пиков', 'url': 'https://pikov.expert/'},
        'isPartOf': {'@type': 'Course', 'name': json_name, 'url': BASE_URL,
                     'provider': {'@type': 'Person', 'name': 'Виталий Пиков', 'url': 'https://pikov.expert/'}},
    }
    return ('<meta charset="utf-8"/><meta content="width=device-width,initial-scale=1" name="viewport"/><title>%s</title>\n'
            '<link rel="icon" href="../assets/mark.svg" type="image/svg+xml">\n'
            '<meta name="description" content="%s">\n<link rel="canonical" href="%s">\n'
            '<meta property="og:type" content="article"><meta property="og:locale" content="ru_RU">\n'
            '<meta property="og:title" content="%s"><meta property="og:description" content="%s">\n'
            '<meta property="og:site_name" content="Виталий Пиков"><meta property="og:url" content="%s">\n'
            '<script type="application/ld+json">%s</script>\n') % (
        esc(title), esc(description), esc(url), esc(title), esc(description), esc(url), json.dumps(ld, ensure_ascii=False))


THEME_BUTTON = ('<button class="theme" id="theme" type="button" aria-keyshortcuts="T">'
                '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.9 14A9 9 0 0 1 10 3.1 9 9 0 1 0 20.9 14Z"/></svg>'
                '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>'
                '<span>Тёмная тема</span></button>')


def build_slides_html(data, ctx):
    slides = data['slides']
    l2 = next(s['n'] for s in slides if s['lecture'] == 2)
    title = 'Слайды лекций | Декомпиляция и реверс-инжиниринг | Виталий Пиков'
    desc = 'Обе лекции учебного дня одной колодой, %d слайдов: что требуют нормы, почему реверс – крайняя мера и что делать разработчику вместо него.' % len(slides)
    body = '\n'.join(render_slide(s, data, ctx) for s in slides)
    return ('<!DOCTYPE html>\n<html lang="ru"><head>%s<script>\n%s\n</script><style>\n%s</style>\n%s\n</head><body>'
            '<div class="tools"><div class="bar"><nav class="doc-route" aria-label="Навигация по курсу"><a class="brand-back" href="https://pikov.expert/ru/">Все материалы</a>'
            '<a href="../index.html">К занятию</a><a href="lecture-notes.html">Конспект</a><a href="?present#1">Показ слайдов</a></nav>'
            '<nav class="doc-route" aria-label="Разделы презентации"><a href="#1">Лекция 1</a><a href="#%d">Лекция 2</a></nav>'
            '<nav class="pager" aria-label="Управление показом"><button type="button" id="exit-show" title="К списку слайдов (Esc)" aria-label="К списку слайдов">Все слайды</button>'
            '<button type="button" class="turn" id="back" aria-label="Предыдущий слайд">‹</button><output id="counter" aria-live="polite"></output>'
            '<button type="button" class="turn" id="forward" aria-label="Следующий слайд">›</button></nav>%s</div></div>\n'
            '<main class="deck">\n%s\n</main><div class="hint">P – показ, стрелки – переход, T – смена темы, Esc – выход из показа</div><script>%s</script></body></html>\n') % (
        head_meta(title, desc, 'materials/slides.html', data['meta']['day']), THEME_HEAD.replace('BUTTON_ID', "'theme'"), SLIDES_CSS, METRIKA,
        l2, THEME_BUTTON, body, ENGINE)


# ---------------------------------------------------------------- конспект

NOTES_CSS = """:root{%(light)s;--panel:var(--card);--link:#0b5a8f}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){%(dark)s;--panel:var(--card);--link:#8cc8ff}}
:root[data-theme="dark"]{%(dark)s;--panel:var(--card);--link:#8cc8ff}
:root{color-scheme:light}:root[data-theme="dark"]{color-scheme:dark}
*{box-sizing:border-box}html{scroll-padding-top:var(--route-height,66px)}html,body{margin:0;background:var(--bg);color:var(--ink)}
body{font:16px/1.6 "Segoe UI",system-ui,-apple-system,sans-serif}
main{max-width:1000px;margin:0 auto;padding:26px clamp(16px,3vw,40px) 64px}
h1{font-size:1.9rem;line-height:1.25;margin:0 0 .3rem}.lead{color:var(--muted);margin:.3rem 0 1rem;max-width:80ch}
h2{font-size:1.35rem;margin:2.2rem 0 .8rem;padding-top:.5rem;border-top:3px solid var(--acc)}
h3{font-size:1.08rem;margin:0;line-height:1.35}
p,li{max-width:80ch;overflow-wrap:break-word}li{margin:.3rem 0}
a{color:var(--link)}a:focus-visible,button:focus-visible{outline:3px solid var(--amb);outline-offset:2px}
code{background:var(--code-bg);color:var(--code-ink);padding:.06em .35em;border-radius:4px;font-size:.92em;font-family:Consolas,"Cascadia Mono",monospace}
.doc-route{position:sticky;top:0;z-index:5;background:var(--bg);display:flex;align-items:center;flex-wrap:wrap;gap:5px 20px;padding:10px 16px;max-width:1000px;margin:0 auto;font:500 15px/1.3 "Segoe UI",system-ui,sans-serif;border-bottom:1px solid var(--line)}
.doc-route a{display:inline-flex;align-items:center;min-height:36px;color:var(--link);text-underline-offset:4px}
.doc-route .brand-back{font-weight:700;color:var(--ink);text-decoration:none}
.theme-toggle{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;margin-left:auto;padding:8px 14px;white-space:nowrap;cursor:pointer;border-radius:24px;border:1px solid var(--muted);background:var(--panel);color:var(--ink);font:600 15px/1.3 "Segoe UI",system-ui,sans-serif}
.theme-toggle:hover{background:var(--acc-soft);border-color:var(--acc)}
.theme-toggle svg{width:18px;height:18px;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;fill:none}
:root[data-theme="dark"] .theme-toggle .moon,:root:not([data-theme="dark"]) .theme-toggle .sun{display:none}
.box{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 18px;margin:12px 0}
.formula{font-size:1.15rem;font-weight:650;color:var(--amb)}
.toc ol{margin:.3rem 0;padding-left:1.3rem}
.table-wrap{overflow-x:auto;background:var(--panel);border:1px solid var(--line);border-radius:10px;margin:12px 0}
table{border-collapse:collapse;width:100%%;min-width:520px}th,td{text-align:left;vertical-align:top;padding:8px 12px;border-bottom:1px solid var(--line)}
th{background:var(--acc-soft);font-weight:600}tr:last-child td{border-bottom:0}td.num{white-space:nowrap;font-variant-numeric:tabular-nums}
.sl{background:var(--panel);border:1px solid var(--line);border-left:5px solid var(--acc);border-radius:10px;padding:12px 18px;margin:12px 0}
.sl-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;align-items:baseline}
.sl-time{font-size:.9rem;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.sl dl{margin:8px 0 0;display:grid;grid-template-columns:minmax(150px,22%%) 1fr;gap:4px 16px}
.sl dt{font-weight:650;color:var(--acc)}.sl dd{margin:0}
.sl ul.qlist{margin:0;padding-left:1.1rem}.sl ul.qlist li{margin:.2rem 0}
.kind{display:inline-block;border-radius:999px;padding:0 9px;font-weight:700;font-size:.78rem;background:var(--qk);color:var(--qk-ink);margin-right:6px;vertical-align:1px}
.k-norm{--qk:var(--k-norm);--qk-ink:var(--k-norm-ink)}.k-ech{--qk:var(--k-ech);--qk-ink:var(--k-ech-ink)}.k-sci{--qk:var(--k-sci);--qk-ink:var(--k-sci-ink)}
.k-auth{--qk:var(--k-auth);--qk-ink:var(--k-auth-ink)}.k-conf{--qk:var(--k-conf);--qk-ink:var(--k-conf-ink)}.k-doc{--qk:var(--k-doc);--qk-ink:var(--k-doc-ink)}
.muted{color:var(--muted)}
.faq dt{font-weight:650;margin-top:.8rem}.faq dd{margin:.2rem 0 0 0}
.srcl li{overflow-wrap:anywhere}
@media (max-width:640px){.sl dl{grid-template-columns:1fr}.sl dt{margin-top:6px}.doc-route .brand-back{display:none}.doc-route{gap:2px 12px;padding:6px 10px}}
@media (max-width:480px){.theme-toggle span{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}.theme-toggle{padding:8px 10px}}
@media print{@page{size:A4;margin:15mm 13mm 16mm}:root[data-theme]{color-scheme:light;%(light)s;--panel:#fff;--link:#0b4f7a}
 .doc-route{display:none}html,body{background:#fff;font-size:10.5pt}main{max-width:none;padding:0}.sl,.box,tr{break-inside:avoid}h2,h3{break-after:avoid}}
""" % {'light': TOKENS_LIGHT, 'dark': TOKENS_DARK}


def quote_line(q):
    if q.get('q'):
        text = ('“%s”' % esc(q['text'])) if q['kind'] == 'sci' else ('«%s»' % typo(esc(inner_quotes(q['text']))))
    else:
        text = fmt(q['text'])
    extra = []
    if q.get('who'):
        extra.append(fmt(q['who']))
    if q.get('ref'):
        extra.append(fmt(q['ref']))
    if q.get('ctx'):
        extra.append(fmt(q['ctx']))
    if q.get('tr'):
        extra.append('перевод: ' + fmt(q['tr']))
    return '<li><span class="kind k-%s">%s</span>%s%s</li>' % (
        q['kind'], esc(KINDS[q['kind']]), text, (' <span class="muted">– %s</span>' % '; '.join(extra)) if extra else '')


def slide_quotes(s):
    found = []

    def walk(p):
        if p['t'] == 'quote':
            found.append(p)
        elif p['t'] == 'quotes':
            found.extend(p['items'])
        elif p['t'] == 'row':
            for col in p['parts']:
                for x in col:
                    walk(x)
    for p in s.get('parts', []):
        walk(p)
    return found


FAQ = [
    ('Так реверс разрешён или нет?',
     'Разрешён. Приказ ФСТЭК России № 76 (п. 12.2) прямо называет обратную разработку способом получить недостающие сведения о заимствованных компонентах, а Методика включает восстановленный код в экспертизу кода (п. 4.4). Но это крайняя и дорогая мера: пороги Методики (10 000 строк, 10 000 инструкций) останавливают исследования, а безопасная разработка делает реверс ненужным.'),
    ('Поставщик даёт только бинарник. Что делать?',
     'Сначала – исходные тексты по договору с правообладателем (приказ № 76, п. 12.2). Если не вышло – заменить компонент или написать функцию самим: по опыту подготовки к сертификации это обычно дешевле. Если компонент остаётся – учесть и идентифицировать его по свойствам файлов и контрольным суммам (ГОСТ Р 56939-2024, 5.17.2.4, 5.17.3.4), вести анализ применимости уязвимостей и работу с поставщиком (5.16.3.5 а)), описать компенсирующие меры (приказ № 76, п. 12.2).'),
    ('Почему бы не декомпилировать библиотеку и не прогнать статический анализатор?',
     'Так советовал ГОСТ Р 56939-2016 («если это возможно»), но редакция 2024 года этот совет не повторяет. Восстановленный код не равен исходному – так говорили лекторы курса Учебного центра «Эшелон», и это подтверждают измерения декомпиляторов (Cao et al., 2024). Плюс ст. 1280 ГК РФ разрешает правомерному владельцу экземпляра декомпиляцию без согласия правообладателя только ради совместимости независимо разработанной программы и при трёх условиях п. 3.'),
    ('У нас две сборки дают разные хеши. Это нарушение?',
     'Нет. ГОСТ Р 56939-2024 (5.13.2.6, примечание) требует предсказуемости результатов сборок, полное бинарное соответствие не требуется. Но побитовое совпадение – самый простой способ проверить, что из этого исходника с теми же зависимостями и инструментами получается тот же файл; о происхождении оно говорит, только если доверять исходникам, зависимостям и компилятору (вывод автора). Практика 2 показывает, как добиться совпадения.'),
    ('Зачем тогда разработчику знать дизассемблер?',
     'Чтобы понимать, что видят атакующий и лаборатория, и проверять свою сборку: флаги защиты и строки в собранном дистрибутиве. Исчезнувший при оптимизации вызов очистки на занятии ищут в листинге, чтобы показать цену такого анализа; на практике его предотвращают в исходном тексте функцией гарантированной очистки (вывод автора). Учиться реверсу как профессии разработчику незачем: отправлять DevOps на курсы по реверсу, по словам лектора курса, «бессмысленно».'),
    ('Обфускация поможет при сертификации?',
     'Скорее помешает. Механизмы защиты от исследований Методика требует разбирать вместе с разработчиком (п. 4.4), а если у механизмов, препятствующих динамическому анализу, и защищённых ими модулей в сумме больше 10 000 строк исходных текстов, делается вывод о невозможности дальнейших исследований (п. 4.3.1). ГОСТ Р ИСО/МЭК 15408-3-2013 в замечаниях по применению (п. 11.3.3) предполагает, что средства сокрытия детализируют и это позволит снабдить оценщика представлением до сокрытия.'),
]

CAVEATS = [
    'Страницы ГОСТ Р 56939-2024 указаны по электронной копии стандарта, а не по официальному изданию.',
    'Методика 2026 года и приказ № 76 цитируются по выпискам: уровни контроля 1–3 в выписке Методики не описаны.',
    'Выписка приказа № 76 – в редакции до изменений приказом ФСТЭК России от 11.06.2025 № 205. По информационному сообщению ФСТЭК России от 16.10.2025 № 240/24/5531 утратили силу только положения пп. 12.2–12.5 о едином реестре радиоэлектронной продукции; абзацы п. 12.2 об исходных текстах и обратной разработке в этом перечне не названы.',
    'Статьи ГК РФ – по КонсультантПлюс, ред. от 23.07.2025. С 01.01.2027 в ст. 1261 вносятся изменения; их содержание не проверялось.',
    'Работы Liu, Wang (2020) и Schrittwieser et al. (2016) использованы по аннотациям; цифры из них не расширялись.',
    'Слова лекторов курса Учебного центра «Эшелон» в кавычках приведены дословно, остальное помечено как пересказ.',
    'Высказывания на Открытой конференции ИСП РАН даны пересказом по опубликованным материалам; планы по подписи дистрибутивов – план, а не действующее требование.',
    'Листинги, байты, хеши и защитные флаги на слайдах сняты с учебных программ дня при сборке колоды.',
]


def build_notes_html(data):
    slides = data['slides']
    parts = []
    toc = ['<li><a href="#idea">Главная мысль дня</a></li>', '<li><a href="#labels">Метки источников</a></li>']
    for lec in ('1', '2'):
        toc.append('<li><a href="#lecture-%s">%s. %s</a></li>' % (lec, data['meta']['lectures'][lec]['short'], esc(data['meta']['lectures'][lec]['title'])))
    toc += ['<li><a href="#faq">Если спросят</a></li>', '<li><a href="#caveats">Оговорки</a></li>', '<li><a href="#sources">Источники</a></li>']

    parts.append('<h1>Конспект лекций для преподавателя</h1>')
    parts.append('<p class="lead">Учебный день «%s». Две лекции по 90 минут: по каждому слайду – что сказать, вопрос к аудитории, на что опереться и время внутри пары. Слайды – <a href="slides.html">в колоде</a>, показ – <a href="slides.html?present#1">с первого слайда</a>.</p>' % esc(data['meta']['day']))
    parts.append('<nav class="toc box" aria-label="Оглавление"><b>Оглавление</b><ol>%s</ol></nav>' % ''.join(toc))
    parts.append('<h2 id="idea">Главная мысль дня</h2>')
    parts.append('<div class="box"><p class="formula">Разрешено – дорого – лаборатории не рекомендуют – РБПО делает ненужным.</p>'
                 '<p>Реверс – не практика безопасной разработки и не путь для слушателя. Нормы его допускают (приказ ФСТЭК России № 76, п. 12.2; экспертиза восстановленного кода по Методике), но это крайняя и дорогая мера испытательных лабораторий и экстренных случаев. Каждое звено формулы подкрепляйте нормой с пунктом или цитатой с меткой источника.</p>'
                 '<p>Не смешивайте два смысла. Проверка собственной сборки и поставки – хеши, защитные флаги, повторяемость, журнал сборки, бинарник среди исходников – это «что делать вместо». Прямо нормы требуют не всего из этого перечня: журналы аудита сборки (ГОСТ Р 56939-2024, п. 5.13.2.4), повторяемость сборки, если применимо (п. 5.13.2.6), контроль предсобранного ПО (п. 5.17.2.4), контрольные суммы дистрибутива и исполняемых файлов в формуляре (приказ № 76, п. 16.1). Несобранные исполняемые файлы в дистрибутиве испытательная лаборатория выявляет контролируемой сборкой (Методика, ПОД.2, уровни контроля 6, 5 и 4), защитные опции в конфигурации сборки анализирует на уровнях 5 и 4 (КАО.1, усиление 3), а проверку защищённости бинарных файлов ГОСТ Р 56939-2024 приводит лишь среди возможных проверок (примечание к п. 5.19.2.1). Делать все эти проверки самому на каждой сборке – вывод автора. Восстановление логики чужого машинного кода – это реверс, и он не путь разработчика.</p>'
                 '<p>Слушатель уходит с тремя умениями: знает, какие есть инструменты и что они умеют; может доказательно объяснить руководству и заказчику, почему процесс не строят на реверсе; знает, что делать вместо.</p>'
                 '<p class="muted">Автор не специалист по реверсу и не выдаёт себя за него: день о требованиях и о выборе пути.</p></div>')
    parts.append('<h2 id="labels">Метки источников</h2><div class="box"><ul>%s</ul><p class="muted">Сплошная полоса у цитаты на слайде – дословно, пунктирная – пересказ.</p></div>' % ''.join(
        '<li><span class="kind k-%s">%s</span>%s</li>' % (k, esc(v), {
            'norm': 'дословная цитата нормы с пунктом и страницей',
            'ech': 'слова лекторов курса Учебного центра «Эшелон»: в кавычках – дословно, без кавычек – пересказ',
            'sci': 'выдержка из научной работы на языке оригинала и перевод; ссылка – doi.org',
            'auth': 'вывод автора или обобщённый опыт подготовки к сертификации',
            'conf': 'пересказ выступления на Открытой конференции ИСП РАН по опубликованным материалам',
            'doc': 'цитата из руководства инструмента',
        }[k]) for k, v in KINDS.items()))

    for lec in (1, 2):
        ls = lecture_slides(data, lec)
        info = data['meta']['lectures'][str(lec)]
        parts.append('<h2 id="lecture-%d">%s. %s</h2>' % (lec, info['short'], esc(info['title'])))
        rows, t0 = [], 0
        for s in ls:
            rows.append('<tr><td class="num">%d–%d</td><td class="num">%d</td><td>%s</td></tr>' % (t0, t0 + s['min'], s['n'], fmt(s['title'])))
            t0 += s['min']
        parts.append('<h3 id="timing-%d">Хронометраж: 90 минут</h3><div class="table-wrap"><table><thead><tr><th>Минуты от начала пары</th><th>Слайд</th><th>Тема</th></tr></thead><tbody>%s</tbody></table></div>' % (lec, ''.join(rows)))
        t0 = 0
        for s in ls:
            qs = slide_quotes(s)
            dl = ['<dt>Что сказать</dt><dd>%s</dd>' % fmt(s['notes'])]
            if s.get('ask'):
                dl.append('<dt>Вопрос к аудитории</dt><dd>%s</dd>' % fmt(s['ask']))
            dl.append('<dt>На что опереться</dt><dd>%s</dd>' % fmt(s['basis']))
            if qs:
                dl.append('<dt>Цитаты на слайде</dt><dd><ul class="qlist">%s</ul></dd>' % ''.join(quote_line(q) for q in qs))
            parts.append('<article class="sl" id="n%d"><div class="sl-head"><h3>Слайд %d. %s</h3><span class="sl-time">мин. %d–%d · %d мин · <a href="slides.html#%d">открыть слайд</a></span></div><dl>%s</dl></article>' % (
                s['n'], s['n'], fmt(s['title']), t0, t0 + s['min'], s['min'], s['n'], ''.join(dl)))
            t0 += s['min']

    parts.append('<h2 id="faq">Если спросят</h2><dl class="faq box">%s</dl>' % ''.join('<dt>%s</dt><dd>%s</dd>' % (fmt(q), fmt(a)) for q, a in FAQ))
    parts.append('<h2 id="caveats">Оговорки</h2><ul class="box">%s</ul>' % ''.join('<li>%s</li>' % fmt(c) for c in CAVEATS))
    used = {i for s in slides for i in s.get('src', [])}
    allsrc = [i for i in data['sources'] if i in used]
    src_html = []
    for g in GROUPS:
        items = [data['sources'][i] for i in allsrc if data['sources'][i]['group'] == g]
        if items:
            src_html.append('<h3>%s</h3><ol class="srcl">%s</ol>' % (esc(g), ''.join(source_item(x) for x in items)))
    parts.append('<h2 id="sources">Источники</h2>%s' % ''.join(src_html))

    title = 'Конспект лекций для преподавателя | Декомпиляция и реверс-инжиниринг | Виталий Пиков'
    desc = 'По каждому слайду двух лекций: что сказать, вопрос к аудитории, на что опереться и время внутри пары.'
    button = ('<button type="button" id="theme-toggle" class="theme-toggle" aria-keyshortcuts="T">'
              '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.9 14A9 9 0 0 1 10 3.1 9 9 0 1 0 20.9 14Z"/></svg>'
              '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>'
              '<span>Тёмная тема</span></button>')
    route_js = ("document.addEventListener('DOMContentLoaded',()=>{const bar=document.querySelector('nav.doc-route');const m=()=>document.documentElement.style.setProperty('--route-height',bar.offsetHeight+'px');m();if(window.ResizeObserver)new ResizeObserver(m).observe(bar);"
                "addEventListener('keydown',e=>{if(e.metaKey||e.altKey||e.ctrlKey||e.target.closest('input,textarea,select'))return;if(['t','T','е','Е'].includes(e.key)&&!e.repeat){document.getElementById('theme-toggle').click();}});});")
    return ('<!DOCTYPE html>\n<html lang="ru"><head>%s<script>\n%s\n</script><style>\n%s</style>\n%s\n</head><body>'
            '<nav class="doc-route" aria-label="Навигация по курсу"><a class="brand-back" href="https://pikov.expert/ru/">Все материалы</a><a href="../index.html">К занятию</a>'
            '<a href="slides.html">Слайды</a><a href="slides.html?present#1">Показ</a>%s</nav>\n<main>\n%s\n</main><script>%s</script></body></html>\n') % (
        head_meta(title, desc, 'materials/lecture-notes.html', data['meta']['day']), THEME_HEAD.replace('BUTTON_ID', "'theme-toggle'"), NOTES_CSS, METRIKA,
        button, '\n'.join(parts), route_js)


# ---------------------------------------------------------------- проверки

def all_strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, dict):
        for v in x.values():
            yield from all_strings(v)
    elif isinstance(x, list):
        for v in x:
            yield from all_strings(v)


BANNED = [
    (r'—', 'длинное тире'), (r'→', 'стрелка'), (r'ФСТЭК(?! России)', '«ФСТЭК» без «России»'),
    (r'запрещ', 'слово «запрещ…»'), (r'нельзя проводить', '«нельзя проводить»'), (r'регулятор не принимает', '«регулятор не принимает»'),
    (r'\bН-\d\d\b', 'код находки'), (r'/mnt/', 'путь сборочной машины'),
    (r'понедельник|вторник|\bсреда\b|четверг|пятниц|суббот|воскресень', 'день недели'), (r'\b\d{1,2}:\d{2}\b', 'время дня'),
]


def basic_checks(data, extra=()):
    errs = []
    for s in all_strings(data):
        for pat, why in list(BANNED) + list(extra):
            if re.search(pat, s):
                errs.append('%s: %s' % (why, s[:90]))
    # «нельзя» – только внутри дословных слов лектора
    for sl in data['slides']:
        allowed = [q['text'] for q in slide_quotes(sl) if q.get('q') and q['kind'] == 'ech']
        for s in all_strings({k: v for k, v in sl.items()}):
            if s in allowed:
                continue
            s = re.sub(r'«([^«»]*)»', lambda m: '' if any(m.group(1) in a for a in allowed) else m.group(0), s)
            if 'нельзя' in s:
                errs.append('слайд %d: «нельзя» вне дословной цитаты лектора: %s' % (sl['n'], s[:80]))
    for lec in (1, 2):
        total = sum(s['min'] for s in lecture_slides(data, lec))
        if total != 90:
            errs.append('лекция %d: сумма минут %d, нужно 90' % (lec, total))
    kind_src = {'ech': ('ech',), 'sci': ('sci_',), 'conf': ('conf_',), 'doc': ('bg_manual',)}
    for sl in data['slides']:
        for i in sl.get('src', []):
            if i not in data['sources']:
                errs.append('слайд %d: нет источника %s' % (sl['n'], i))
        if sl['layout'] == 'content' and not sl.get('notes'):
            errs.append('слайд %d: нет заметок' % sl['n'])
        n_sent = len(re.findall(r'(?:(?<![\s(][А-ЯЁA-Z])\.|[!?…»])(?=\s+[А-ЯЁA-Z«]|\s*$)', sl.get('notes', '')))
        if not 2 <= n_sent <= 4:
            errs.append('слайд %d: в заметках %d предложений, нужно 2–4' % (sl['n'], n_sent))
        for q in slide_quotes(sl):
            if q['kind'] not in KINDS:
                errs.append('слайд %d: неизвестная метка %s' % (sl['n'], q['kind']))
            need = kind_src.get(q['kind'])
            if need and not any(any(i.startswith(p) for p in need) for i in sl.get('src', [])):
                errs.append('слайд %d: цитата с меткой %s без источника в списке слайда' % (sl['n'], q['kind']))
            if q['kind'] == 'auth' and 'опыт' in q.get('who', '') and 'labs' not in sl.get('src', []):
                errs.append('слайд %d: опыт подготовки к сертификации без источника labs' % sl['n'])
    return errs


# ---------------------------------------------------------------- PDF

PDF_JS = r"""
const { chromium } = require('playwright');
const [,, url, out] = process.argv;
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: out, width: '1280px', height: '720px', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
"""


def make_pdf(node_modules):
    html_path = OUT / 'slides.html'
    url = html_path.resolve().as_uri() + '?print'
    env = dict(os.environ)
    env['NODE_PATH'] = str(Path(node_modules).resolve())
    r = subprocess.run(['node', '-', url, str(OUT / 'slides.pdf')], input=PDF_JS, text=True, env=env, capture_output=True)
    if r.returncode:
        raise SystemExit('PDF не собран: %s' % (r.stderr or r.stdout))


# ---------------------------------------------------------------- запуск

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--pdf', action='store_true', help='напечатать slides.pdf')
    ap.add_argument('--node-modules', metavar='ПАПКА', help='node_modules с пакетом playwright (для --pdf)')
    args = ap.parse_args()

    data = json.loads(DATA.read_text(encoding='utf-8'))
    errs = basic_checks(data)
    if errs:
        print('Ошибки данных:', *errs, sep='\n  ')
        sys.exit(1)
    ctx = {'facts': {}}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'slides.html').write_text(build_slides_html(data, ctx), encoding='utf-8', newline='\n')
    (OUT / 'lecture-notes.html').write_text(build_notes_html(data), encoding='utf-8', newline='\n')
    print('Слайдов: %d; файлы: materials/slides.html, materials/lecture-notes.html' % len(data['slides']))
    if args.pdf:
        if not args.node_modules:
            sys.exit('Для --pdf нужен --node-modules')
        make_pdf(args.node_modules)
        print('materials/slides.pdf')


if __name__ == '__main__':
    main()
