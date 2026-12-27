# -*- coding: utf-8 -*-
"""Сборка лендинга gost56939-webinars.pikov.expert.

python -X utf8 _build/build.py           собрать страницу и карту сайта (из папки gost56939-webinars)
python -X utf8 _build/build.py --check   ничего не менять, назвать файлы, которые разошлись с исходниками

Данные:
- _build/series1.json – темы и докладчики первой серии (по расписанию УЦ «МАСКОМ» на 30.10.2024);
- _build/links_raw.json – даты, названия и ссылки на Яндекс Диск обеих серий (из файлов автора);
- процессы ГОСТ Р 56939-2024 – список PROCESSES ниже (разделы 5.1–5.25 стандарта).
Результат: index.html, sitemap.xml.
Коды выхода: 0 – готово, 1 – файлы устарели (только --check), 2 – неверный вызов.
"""
import html
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.append(os.path.join(os.path.dirname(ROOT), '_PROJECT'))
import related_materials

SITE = 'https://gost56939-webinars.pikov.expert/'
LASTMOD = '2026-12-27'  # дата последней правки содержимого страницы

PROCESSES = [
    'Планирование процессов разработки безопасного программного обеспечения',
    'Обучение сотрудников',
    'Формирование и предъявление требований безопасности к программному обеспечению',
    'Управление конфигурацией программного обеспечения',
    'Управление недостатками и запросами на изменение программного обеспечения',
    'Разработка, уточнение и анализ архитектуры программного обеспечения',
    'Моделирование угроз и разработка описания поверхности атаки',
    'Формирование и поддержание в актуальном состоянии правил кодирования',
    'Экспертиза исходного кода',
    'Статический анализ исходного кода',
    'Динамический анализ кода программы',
    'Использование безопасной системы сборки программного обеспечения',
    'Обеспечение безопасности сборочной среды программного обеспечения',
    'Управление доступом и контроль целостности кода при разработке программного обеспечения',
    'Обеспечение безопасности используемых секретов',
    'Использование инструментов композиционного анализа',
    'Проверка кода на предмет внедрения вредоносного программного обеспечения через цепочки поставок',
    'Функциональное тестирование',
    'Нефункциональное тестирование',
    'Обеспечение безопасности при выпуске готовой к эксплуатации версии программного обеспечения',
    'Безопасная поставка программного обеспечения пользователям',
    'Обеспечение поддержки программного обеспечения при эксплуатации пользователями',
    'Реагирование на информацию об уязвимостях',
    'Поиск уязвимостей в программном обеспечении при эксплуатации',
    'Обеспечение безопасности при выводе программного обеспечения из эксплуатации',
]

# Дополнительные вебинары второй серии: расшифровка пометок автора в файле ссылок.
EXTRA_TITLES = {
    '2025.08.20': 'Сертификация',
    '2026.02.04': 'Безопасность frontend-приложений, FAST',
    '2026.02.11': 'Atlas',
    '2026.02.18': 'Конструктивная безопасность',
    '2026.03.04': 'Сертификация процессов РБПО',
}

e = lambda s: html.escape(s, quote=True)


def iso(ru):
    d, m, y = ru.split('.')
    return f'{y}-{m}-{d}'


def ru_date(iso_dot):
    y, m, d = iso_dot.split('.')
    return f'{d}.{m}.{y}'


def load():
    s1 = json.load(open(os.path.join(HERE, 'series1.json'), encoding='utf-8'))
    raw = json.load(open(os.path.join(HERE, 'links_raw.json'), encoding='utf-8'))
    links1 = raw['s1']
    assert len(links1) == len(s1) == 11
    for w, (d, title, url) in zip(s1, links1):
        m = re.search(r'Вебинар\s*(\d+)', title)
        assert m, title
        num = int(m.group(1))
        assert num == w['n'], (num, w['n'])
        w['url'] = url
    s2 = []
    proc = 0
    for d, title, url in raw['s2']:
        m = re.search(r'Вебинар\s*(\d+)', title)
        assert m, title
        num = int(m.group(1))
        item = {'date': ru_date(d), 'url': url, 'n': num}
        if d in EXTRA_TITLES:
            item['extra'] = True
            item['title'] = EXTRA_TITLES[d]
        else:
            proc += 1
            assert proc == num, (proc, num, title)
            item['proc'] = proc
            item['title'] = PROCESSES[proc - 1]
        s2.append(item)
    assert proc == 25 and len(s2) == 30
    return s1, s2


ICON_DISK = ('<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3v11m0 0 4-4m-4 4-4-4M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" '
             'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>')
ICON_EXT = ('<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" '
            'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>')


def disk_button(url, label):
    return (f'<a class="disk" href="{e(url)}" target="_blank" rel="noopener">'
            f'{ICON_DISK}<span>Материалы на Яндекс Диске</span>'
            f'<span class="sr"> – {e(label)} (откроется в новой вкладке)</span></a>')


def card_s1(w):
    topics = ''.join(f'<li>{e(t)}</li>' for t in w['topics'])
    speakers = '; '.join(e(s) for s in w['speakers'])
    search = ' '.join([f'вебинар {w["n"]}', w['date']] + w['topics'] + w['speakers']).lower()
    body = (f'<ul class="topics">{topics}</ul>' if topics else
            '<p class="muted">Темы этого вебинара в опубликованном расписании не указаны.</p>')
    sp = f'<p class="speakers"><span>Докладчики:</span> {speakers}.</p>' if speakers else ''
    badge = '<span class="tag">итоговый</span>' if w.get('note') == 'итоговый' else ''
    label = f'Серия 1, вебинар {w["n"]}'
    return (f'<article class="card" id="s1-w{w["n"]:02d}" data-series="1" data-number="{w["n"]}" data-date="{w["date"]}" data-search="{e(search)}">'
            f'<header class="card-head"><span class="num" aria-hidden="true">{w["n"]}</span>'
            f'<div><h3>Вебинар {w["n"]} {badge}</h3><p class="date"><time datetime="{iso(w["date"])}">{w["date"]}</time></p></div></header>'
            f'{body}{sp}{disk_button(w["url"], label)}</article>')


def card_s2(w):
    t = f'<time datetime="{iso(w["date"])}">{w["date"]}</time>'
    proc_attr = ''
    if w.get('extra'):
        numtxt = f'Вебинар {w["n"]} · ' if w['n'] >= 26 else ''
        head = (f'<h3>{e(w["title"])}</h3><p class="date"><span class="tag tag-extra">дополнительный</span> '
                f'{numtxt}{t}</p>')
        anchor = f's2-x{w["date"].replace(".", "")}'
        num = str(w['n']) if w['n'] >= 26 else '+'
        label = (f'Серия 2, вебинар {w["n"]}, дополнительный: {w["title"]}' if w['n'] >= 26
                 else f'Серия 2, дополнительный вебинар: {w["title"]}')
        search = (f'вебинар {w["n"]} ' if w['n'] >= 26 else '') + f'дополнительный {w["title"]} {w["date"]}'
    else:
        p = w['proc']
        head = (f'<p class="proc">Процесс 5.{p} ГОСТ Р 56939-2024</p><h3>{e(w["title"])}</h3>'
                f'<p class="date">Вебинар {w["n"]} · {t}</p>')
        anchor = f's2-p{p:02d}'
        num = str(p)
        label = f'Серия 2, вебинар {w["n"]}, процесс 5.{p}'
        search = f'вебинар {w["n"]} процесс {w["title"]} {w["date"]}'
        proc_attr = f' data-proc="5.{p}"'
    cls = 'card card-s2' + (' card-extra' if w.get('extra') else '')
    num_attr = '' if (w.get('extra') and w['n'] < 26) else f' data-number="{w["n"]}"'
    return (f'<article class="{cls}" id="{anchor}" data-series="2"{proc_attr}{num_attr} data-date="{w["date"]}" data-search="{e(search.lower())}">'
            f'<header class="card-head"><span class="num" aria-hidden="true">{num}</span><div>{head}</div></header>'
            f'{disk_button(w["url"], label)}</article>')


def proc_map(s2):
    cells = []
    for w in s2:
        if w.get('extra'):
            continue
        p = w['proc']
        cells.append(f'<li><a href="#s2-p{p:02d}"><b>5.{p}</b><span>{e(PROCESSES[p - 1])}</span></a></li>')
    return '<ol class="procmap">' + ''.join(cells) + '</ol>'


def jsonld(s1, s2):
    items = []
    pos = 0
    for w in s1:
        pos += 1
        items.append({'@type': 'ListItem', 'position': pos, 'name': f'Серия 1. Вебинар {w["n"]} по РБПО',
                      'url': f'{SITE}#s1-w{w["n"]:02d}'})
    for w in s2:
        pos += 1
        if w.get('extra'):
            name = f'Серия 2. Дополнительный вебинар: {w["title"]}'
            url = f'{SITE}#s2-x{w["date"].replace(".", "")}'
        else:
            name = f'Серия 2. Вебинар {w["n"]}: {w["title"]}'
            url = f'{SITE}#s2-p{w["proc"]:02d}'
        items.append({'@type': 'ListItem', 'position': pos, 'name': name, 'url': url})
    data = {'@context': 'https://schema.org', '@type': 'ItemList',
            'name': 'Вебинары по разработке безопасного программного обеспечения и ГОСТ Р 56939-2024',
            'author': {'@type': 'Person', 'name': 'Виталий Александрович Пиков', 'url': 'https://pikov.expert'},
            'numberOfItems': len(items), 'itemListElement': items}
    return json.dumps(data, ensure_ascii=False)


def main(args):
    if args not in ([], ['--check']):
        print(__doc__, file=sys.stderr)
        return 2
    s1, s2 = load()
    tpl = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read()
    out = (tpl.replace('{{S1_CARDS}}', '\n'.join(card_s1(w) for w in s1))
              .replace('{{S2_CARDS}}', '\n'.join(card_s2(w) for w in s2))
              .replace('{{PROC_MAP}}', proc_map(s2))
              .replace('{{JSONLD}}', jsonld(s1, s2))
              .replace('{{COUNT_S1}}', str(len(s1)))
              .replace('{{COUNT_S2}}', str(len(s2)))
              .replace('{{COUNT_ALL}}', str(len(s1) + len(s2))))
    assert '{{' not in out, re.findall(r'\{\{\w+\}\}', out)
    out = related_materials.apply(out, 'gost56939-webinars/index.html')
    sm = ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          f'  <url>\n    <loc>{SITE}</loc>\n    <lastmod>{LASTMOD}</lastmod>\n  </url>\n</urlset>\n')
    stale = []
    for name, text in (('index.html', out), ('sitemap.xml', sm)):
        path, data = os.path.join(ROOT, name), text.encode('utf-8')
        if args:
            if not os.path.exists(path):
                stale.append(f'{name}: файла нет')
            elif open(path, 'rb').read().replace(b'\r\n', b'\n') != data:
                stale.append(f'{name}: не соответствует исходникам')
            continue
        with open(f'{path}.tmp', 'wb') as file:
            file.write(data)
        os.replace(f'{path}.tmp', path)
    for line in stale:
        print(f'{line}, запустите python -X utf8 _build/build.py')
    print('index.html', len(out), 'webinars', len(s1), len(s2), *([f'устарело {len(stale)} из 2'] if args else []))
    return 1 if stale else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
