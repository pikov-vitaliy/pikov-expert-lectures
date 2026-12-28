"""Блок «Что дальше» внизу главной страницы каждого материала.

Связи, подписи, место и оформление блока записаны в related-materials.json. Этот сценарий – единственный,
кто вставляет блок. Сборщики страниц вызывают apply() перед записью, поэтому пересборка блок не теряет.

    python -X utf8 _PROJECT/related_materials.py                 вставить или обновить блок на всех страницах
    python -X utf8 _PROJECT/related_materials.py --check         сравнить страницы с related-materials.json
    python -X utf8 _PROJECT/related_materials.py --apply tz/index.html    страница на входе, она же с блоком на выходе
    --root ПАПКА                                                 другая копия сайта

Коды выхода: 0 готово, 1 страницы устарели (только --check), 2 неверный вызов, 3 выполнить не удалось.
"""
import json
import os
import re
import sys
from html import escape
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
START, END = '<!-- related-materials:start -->', '<!-- related-materials:end -->'
PIECE = re.compile(re.escape(START) + f'(?:(?!{re.escape(START)}).)*?' + re.escape(END) + r'\r?\n', re.S)
TEMPLATE = re.compile(r'(<script type="__bundler/template">\s*)("(?:[^"\\]|\\.)*")(\s*</script>)', re.S)
WORDS = {
    'ru': {'head': 'Что дальше', 'all': 'Все материалы', 'url': 'https://pikov.expert/ru/'},
    'en': {'head': 'What next', 'all': 'All materials', 'url': 'https://pikov.expert/'},
}
# Стили самой страницы на блок не действуют: all:unset и селектор по id сильнее её общих правил.
# Цвет рамок и подложки считается от цвета текста, поэтому обе темы страницы работают без отдельных значений.
CSS = '''#rel-next{box-sizing:border-box;width:100%;max-width:1120px;margin:56px auto 48px;padding:0;color:inherit;text-align:left;container-type:inline-size;scroll-margin:90px}
#rel-next :is(h2,ul,li,a,b,span,p){all:unset;box-sizing:border-box;display:block}
#rel-next :is(h2,ul,li,a,b,span,p)::before,#rel-next :is(h2,ul,li,a,b,span,p)::after{content:none}
#rel-next h2{margin:0 0 18px;font-size:26px;font-weight:700;line-height:1.25}
#rel-next ul{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
#rel-next li a{height:100%;padding:16px 18px;border:1px solid color-mix(in srgb,currentColor 24%,transparent);border-radius:12px;background:color-mix(in srgb,currentColor 4%,transparent);cursor:pointer;overflow-wrap:break-word}
#rel-next b{font-size:17px;font-weight:700;line-height:1.35;color:var(--rel-accent,inherit)}
#rel-next span{margin-top:6px;font-size:15px;line-height:1.5}
#rel-next p{margin-top:18px;font-size:16px;line-height:1.5}
#rel-next p a{display:inline-block;padding:4px 0;color:var(--rel-accent,inherit);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
#rel-next li a:hover{border-color:currentColor}
#rel-next li a:hover b{text-decoration:underline;text-underline-offset:3px}
#rel-next a:focus-visible{outline:3px solid var(--rel-accent,currentColor);outline-offset:2px}
@container (min-width:560px){#rel-next ul{grid-template-columns:repeat(2,minmax(0,1fr))}#rel-next .n3{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container (min-width:900px){#rel-next .n4{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media print{#rel-next{display:none!important}}'''
# Ссылка на блок в правом верхнем углу последнего слайда («go» в related-materials.json): сам блок бывает ниже экрана.
# Стоит в пустом поле слайда и прокручивается вместе с ним. Пара цветов своя, от темы страницы не зависит.
GO = '''#rel-go{all:unset;box-sizing:border-box;position:absolute;z-index:30;top:12px;right:12px;height:36px;padding:9px 14px;border-radius:8px;background:#1d4ed8;color:#fff;font:700 15px/18px system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer}
#rel-go::after{content:"";display:inline-block;width:6px;height:6px;margin:0 1px 4px 9px;border:solid;border-width:0 2px 2px 0;transform:rotate(45deg)}
#rel-go:hover{background:#1e3a8a}
#rel-go:focus-visible{outline:3px solid #fff;box-shadow:0 0 0 6px #0f172a}
@media (max-width:640px){#rel-go{top:8px;right:8px;padding:9px 11px;font-size:14px}}
@media print{#rel-go{display:none!important}}'''
# Щелчок и Enter прокручивают к блоку и ставят фокус на его первую ссылку, адрес страницы не меняется.
# С Ctrl, Cmd или Shift ссылка открывается как обычная.
GO_CLICK = ("if(event.ctrlKey||event.metaKey||event.shiftKey)return;event.preventDefault();"
            "const next=document.getElementById('rel-next');next.scrollIntoView();next.querySelector('a').focus({preventScroll:true})")
# Колода показывает по одному слайду и листает их сценарием. Без JavaScript видна была бы одна обложка, а блок – нет:
# эти стили раскладывают все слайды подряд и убирают кнопки, которые без сценария не работают.
PLAIN = '''html,body{height:auto!important;overflow:visible!important}
main,.deck,.presentation{height:auto!important;overflow:visible!important}
.slide{position:relative!important;inset:auto!important;height:auto!important;min-height:0!important;max-height:none!important;overflow:auto!important;opacity:1!important;visibility:visible!important;transform:none!important;pointer-events:auto!important}
.toolbar,.progress,.nav-controls,.nav-buttons,.nav-counter,.slide-nav,.nav,.click-zone,.click-zones,.clickzone,.cz,.pb{display:none!important}'''


class RelatedError(Exception):
    """Блок построить нельзя: в сообщении страница и что исправить."""


def load(root=ROOT):
    path = Path(root) / '_PROJECT' / 'related-materials.json'
    try:
        config = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError) as error:
        raise RelatedError(f'{path}: не прочитать – {error}') from error
    if not config.get('pages'):
        raise RelatedError(f'{path}: список страниц пуст')
    return config


class Root(HTMLParser):
    """Атрибуты первого тега html: рядом с lang бывает data-lang, кавычки бывают любые."""
    attributes = None

    def handle_starttag(self, tag, attrs):
        if tag == 'html' and self.attributes is None:
            self.attributes = dict(attrs)


def language(html, page):
    root = Root()
    for line in html.splitlines(keepends=True):
        root.feed(line)
        if root.attributes is not None:
            break
    lang = ((root.attributes or {}).get('lang') or '').lower().split('-')[0]
    if lang not in WORDS:
        raise RelatedError(f'{page}: у страницы не указан язык ru или en')
    return lang


def links(page, lang, config):
    """Ссылки блока: адрес, название и строка «зачем» на языке страницы."""
    out = []
    for item in config['pages'][page]['next']:
        item = {'to': item} if isinstance(item, str) else item
        material = config['materials'].get(item['to'])
        if material is None:
            raise RelatedError(f'{page}: в materials нет «{item["to"]}»')
        own = material.get('en') if lang == 'en' else material
        if not own:
            raise RelatedError(f'{page}: у «{item["to"]}» нет английской подписи')
        out.append({'url': own.get('url') or material['url'], 'title': own['title'], 'why': item.get('why') or own['why']})
    if not 3 <= len(out) <= 4 or len({x['url'] for x in out}) != len(out):
        raise RelatedError(f'{page}: нужно три или четыре разных материала, а не {len(out)}')
    return out


def insert(html, page, before, css, block, plain=None, go=None):
    """Стиль – в конец <head>, блок – перед указанным местом страницы, ссылка на него (если нужна) – перед местом go."""
    html = PIECE.sub('', html)
    if START in html or END in html:
        raise RelatedError(f'{page}: метка блока без пары, удалите её')
    for place in filter(None, ('</head>', before, go)):
        if html.count(place) != 1:
            raise RelatedError(f'{page}: место «{place}» встречается {html.count(place)} раз, нужен один')
    eol = '\r\n' if '\r\n' in html else '\n'
    head = f'<style>\n{css}\n</style>'
    if plain:
        head += f'\n<noscript><style>\n{plain}\n</style></noscript>'
    pieces = [('</head>', head), (before, block)]
    if go:
        title = re.search('<h2[^>]*>([^<]+)</h2>', block)[1]
        pieces.append((go, f'<a id="rel-go" href="#rel-next" onclick="{GO_CLICK}">{title}</a>'))
    for place, piece in pieces:
        html = html.replace(place, f'{START}{piece}{END}\n'.replace('\n', eol) + place)
    return html


def apply(html, page, config=None):
    """Вернуть страницу с нынешним блоком. Повторный вызов ничего не меняет."""
    config = config or load()
    if page not in config['pages']:
        raise RelatedError(f'{page}: страницы нет в related-materials.json')
    place, lang = config['pages'][page], language(html, page)
    items = links(page, lang, config)
    word = WORDS[lang]
    cards = '\n'.join(f'<li><a href="{escape(x["url"])}"><b>{escape(x["title"], quote=False)}</b><span>{escape(x["why"], quote=False)}</span></a></li>' for x in items)
    block = (f'<div id="rel-next" role="navigation" aria-labelledby="rel-next-title">\n<h2 id="rel-next-title">{word["head"]}</h2>\n'
             f'<ul class="n{len(items)}" role="list">\n{cards}\n</ul>\n<p><a href="{word["url"]}">{word["all"]}</a></p>\n</div>')
    def put(text, where):
        for field in ('before', 'go'):
            if (field == 'before' or field in where) and not (isinstance(where.get(field), str) and where[field].strip()):
                raise RelatedError(f'{page}: поле «{field}» в related-materials.json пустое, нужно место на странице')
        plain = '\n'.join([PLAIN, *where['plain']]) if 'plain' in where else None
        go = where.get('go')
        return insert(text, page, where['before'], '\n'.join([CSS, *([GO] if go else []), *where.get('css', [])]), block, plain, go)

    if 'template' not in place:
        return put(html, place)
    # 27001: сценарий страницы заменяет документ шаблоном из строки JSON, блок нужен и там, и в самой странице.
    found = TEMPLATE.search(html)
    if not found:
        raise RelatedError(f'{page}: не найден шаблон __bundler/template')
    inner = json.loads(found[2])
    if pack(inner) != found[2]:
        raise RelatedError(f'{page}: шаблон записан не так, как ожидается, перезапись изменила бы его')
    empty = found[1] + found[3]
    outer = put(html[:found.start()] + empty + html[found.end():], place)
    return outer.replace(empty, found[1] + pack(put(inner, place['template'])) + found[3])


def pack(text):
    return json.dumps(text, ensure_ascii=False).replace('</', '<\\u002F')


def read(path):
    try:
        return path.read_bytes().decode('utf-8')
    except (OSError, UnicodeDecodeError) as error:
        raise RelatedError(f'{path}: не прочитать – {error}') from error


def write(root, pages):
    """Записать страницы. Сначала готовятся все временные файлы: если какой-то не записать, ни одна страница не меняется."""
    ready, done, path, trouble = [], 0, root, []
    try:
        for name, text in pages.items():
            path = root / f'{name}.related.tmp'
            with open(path, 'wb') as out:
                ready.append(path)
                out.write(text.encode('utf-8'))
        for name, temporary in zip(pages, ready):
            path = root / name
            os.replace(temporary, path)
            done += 1
    except OSError as error:
        trouble.append(f'{path}: не записать – {error.strerror or error}. Обновлено страниц: {done} из {len(pages)}')
    finally:
        for temporary in ready[done:]:
            try:
                temporary.unlink(missing_ok=True)
            except OSError as error:
                trouble.append(f'{temporary}: временный файл не удалён – {error.strerror or error}')
    if trouble:
        raise RelatedError('\n'.join(trouble))


def main(args):
    sys.stdout.reconfigure(encoding='utf-8', newline='')
    root, mode, page = ROOT, 'write', None
    while args:
        arg = args.pop(0)
        if arg == '--check' and mode == 'write':
            mode = 'check'
        elif arg == '--apply' and args and mode == 'write':
            mode, page = 'apply', args.pop(0)
        elif arg == '--root' and args:
            root = Path(args.pop(0)).resolve()
        else:
            print(__doc__, file=sys.stderr)
            return 2
    config = load(root)
    if mode == 'apply':
        sys.stdout.write(apply(sys.stdin.buffer.read().decode('utf-8'), page, config))
        return 0
    stale = {}
    for name in config['pages']:
        old = read(root / name)
        new = apply(old, name, config)
        if new != old:
            stale[name] = new
    if mode == 'check':
        for name in stale:
            print(f'{name}: блок «Что дальше» не соответствует related-materials.json, запустите python -X utf8 _PROJECT/related_materials.py')
        print(f'Проверено страниц: {len(config["pages"])}, устарело: {len(stale)}')
        return 1 if stale else 0
    write(root, stale)
    print(f'Страниц с блоком: {len(config["pages"])}, обновлено: {len(stale)}')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except (RelatedError, OSError) as error:
        print(error, file=sys.stderr)
        sys.exit(3)
