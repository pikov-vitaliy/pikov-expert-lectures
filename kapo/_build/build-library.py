"""Собирает справочник kapo.pikov.expert из заметок Markdown. Сеть не используется.

  python -X utf8 build-library.py [--source ПАПКА]           собрать и записать
  python -X utf8 build-library.py [--source ПАПКА] --check   собрать заново и сравнить с диском
  python -X utf8 build-library.py --draft --out ПАПКА        черновик: недостающие схемы – заглушками

Пишет library/*.html, assets/search-index.json, _build/library-index.json, _build/counts.json и
_build/unresolved-links.json. Страницы, у которых больше нет заметки, удаляет. На диск ничего не
попадает, пока не собраны и не проверены все страницы: битая ссылка или якорь, неоднозначное имя,
схема без своей картинки, пустой раздел, лишняя или потерянная страница, след разметки в готовом
тексте останавливают сборку.

Коды выхода: 0 – готово; 1 – проверка нашла ошибку или файлы на диске отличаются; 2 – неверный вызов;
3 – собрать не удалось (нет папки, файл не читается).
Нужны Markdown 3.10+, beautifulsoup4, PyYAML: requirements.txt.
"""
import argparse
import hashlib
import html
import json
import os
import posixpath
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path, PurePosixPath
from urllib.parse import quote, unquote, urlsplit

from shared import Block, FenceError, SetupError, check_svg, is_day, pieces, read, records

try:
    import markdown
    import yaml
    from bs4 import BeautifulSoup, NavigableString
    from markdown.extensions.toc import slugify_unicode, unique
except ImportError as error:
    print(f'СОБРАТЬ НЕ УДАЛОСЬ. Не загружается пакет Python: {error}. Установите: pip install -r requirements.txt', file=sys.stderr)
    raise SystemExit(3) from error

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://kapo.pikov.expert/'
esc = html.escape

# Номер раздела: подпись в меню, строка о содержании, родительная подпись для кнопки «Все …».
SECTIONS = {
    '00': ('Карты', 'Оглавления по темам: с чего начать и что за чем читать'),
    '01': ('Курс', 'Модули с конспектом, планом занятия, работой и вопросами'),
    '02': ('Термины и разборы', 'Глоссарий и статьи о SBOM, VEX и контейнерах'),
    '03': ('Практикум', 'Работы с заданием, входными данными и критериями'),
    '04': ('Инструменты', 'Карточки программ, форматов и источников данных'),
    '05': ('Нормативка', 'Стандарты, приказы и методики: что в них о компонентах'),
    '06': ('C и C++', 'Сборка, компоновка и происхождение кода без менеджера пакетов'),
    '07': ('AppSec Solutions и CodeScoring', 'Разбор двух продуктов по открытой документации'),
    '08': ('Шаблоны', 'Формы, регламенты и чек-листы'),
    '09': ('Источники', 'Карточки внешних публикаций и обзоры исследований'),
    '10': ('Оценивание', 'Билеты с разбором и итоговый проект'),
}
# Карта раздела: её заголовки дают группы, её порядок – порядок страниц.
SECTION_MAPS = {
    '02': '02 Справочник/Оглавление справочника.md', '03': '00 Карты/Карта практик.md',
    '04': '00 Карты/Каталог инструментов.md', '05': '00 Карты/Путеводитель по нормативным документам.md',
    '06': '00 Карты/Карта C C++ legacy.md', '08': '00 Карты/Формы и регламенты.md', '09': '00 Карты/Карта источников.md',
}
# Если на карте раздела групп нет, группа берётся из поля заметки.
FIELD_GROUPS = {
    '04': ('category', (
        ('Генерация SBOM', ('sbom-gen',)), ('Поиск уязвимостей', ('sca-scanner',)), ('Источники об уязвимостях', ('vuln-source',)),
        ('Форматы и идентификаторы', ('format', 'identifier')), ('Сборка C и C++', ('cpp-build',)), ('Лицензии', ('license',)),
        ('Подпись и происхождение', ('signing', 'framework')), ('Платформы и учёт', ('platform', 'sbom-management', 'osa')),
        ('Проверка SBOM, контейнеров и секретов', ('sbom-check', 'container', 'secrets')))),
    '08': ('process_area', (
        ('Приёмка компонентов', ('intake',)), ('Поставка', ('delivery',)), ('Уязвимости', ('vuln-mgmt',)), ('Лицензии', ('license',)),
        ('Риски и исключения', ('risk',)), ('Проверки в сборке', ('ci-gate',)), ('Аудит и доказательства', ('audit',)))),
}
REST = 'Остальное'
EXCLUDED = {'README.md', '00 Карты/Оформление и расширения Obsidian.md'}
CANVAS = '00 Карты/Архитектура пайплайна.canvas'
CANVAS_PAGE = '01 Курс/М11 Факты и решения в учёте состава/00 Карта модуля.md'
CANVAS_ID = 'схема-приёмки'
WORK = ('на бумаге', 'Python', 'Linux', 'стенд')
WORK_LABELS = {'на бумаге': 'На бумаге', 'Python': 'Нужен Python 3', 'Linux': 'Нужен Linux', 'стенд': 'Нужен стенд'}
DIFFICULTY = {'базовый': 1, 'средний': 2, 'продвинутый': 3, 1: 1, 2: 2, 3: 3}
DIFFICULTY_LABELS = {1: 'базовая', 2: 'средняя', 3: 'продвинутая'}
KIND_LABELS = {'module': 'Курс', 'practice': 'Практика', 'lab': 'Лаборатория', 'term': 'Термин', 'article': 'Разбор', 'tool': 'Инструмент',
               'norm': 'Нормативка', 'cpp': 'C и C++', 'vendor': 'Разбор продукта', 'template': 'Шаблон', 'source': 'Источник',
               'ticket': 'Билет', 'map': 'Карта'}
TEACHER = 'М15'                                          # модуль для того, кто ведёт занятия: в цепочку «Дальше» не входит
PLAN = 'План занятия'
AFTER_COURSE = '10 Оценивание/Итоговый проект.md'
SOURCE_MAP = '00 Карты/Карта источников.md'
MODULE_PARTS = ('Карта модуля', 'Конспект', 'План занятия', 'Практическая работа', 'Контрольные вопросы', 'Что проверять на проекте')
MONTHS = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split()
NAV = (('Справочник', 'index.html'), ('Курс', '../index.html#course'), ('Занятия', '../lesson/index.html'), ('Практика', '../index.html#practice'),
       ('Нормативка', '../index.html#norms'), ('Скачать', '../index.html#downloads'))
FULL_MENU = 70          # раздел крупнее показывает в меню только текущую группу
BACKLINKS = 8


class BuildError(Exception):
    """Проверка нашла ошибку. Текст: где, что не так, что сделать."""


def write(path, text):
    """Через временный файл рядом: сбой на середине не портит готовую страницу."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_text(text, encoding='utf-8', newline='\n')
    os.replace(temporary, path)


def page_id(path):
    return hashlib.sha256(path.encode()).hexdigest()[:12]


def text_sha(text):
    return hashlib.sha256(text.replace('\r\n', '\n').strip().encode()).hexdigest()


def file_sha(text):
    """Та же сумма, что в course-sources.json: содержимое файла без BOM и с переводами строк LF."""
    return hashlib.sha256(text.encode()).hexdigest()


def plain(text):
    """Заголовок без разметки Markdown."""
    text = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]+)\]\]', r'\1', text)
    return re.sub(r'\s+', ' ', re.sub(r'[*`]', '', text)).strip()


def date_ru(day):
    year, month, date = day.split('-')
    return f'{int(date)} {MONTHS[int(month) - 1]} {year} года'


def plural(number, one, few, many):
    if number % 10 == 1 and number % 100 != 11:
        return one
    return few if number % 10 in (2, 3, 4) and number % 100 not in (12, 13, 14) else many


# --- заметки ------------------------------------------------------------------------------------

def kind_of(path):
    section, name = path[:2], PurePosixPath(path).name
    if section == '02':
        return 'term' if '/Глоссарий/' in path else 'map' if path == SECTION_MAPS['02'] else 'article'
    if section == '03':
        return 'practice' if re.match(r'П\d\d\.', name) else 'lab'
    return {'00': 'map', '01': 'module', '04': 'tool', '05': 'norm', '06': 'cpp', '07': 'vendor', '08': 'template',
            '09': 'source', '10': 'ticket'}[section]


def number_of(path):
    """Номер позиции: М05, П03, SRC-030, 06 – или пусто."""
    name = PurePosixPath(path).name
    if path.startswith('01 '):
        found = re.match(r'М\d\d', path.split('/')[1])
    elif path.startswith('10 '):
        found = re.match(r'(?<!.)Билет (\d\d)', name)
        return found[1] if found else None
    else:
        found = re.match(r'П\d\d(?=\.)|SRC-\d{3}', name)
    return found[0] if found else None


def load_notes(source):
    if not source.is_dir():
        raise SetupError(f'нет папки с заметками: {source}')
    notes = []
    for file in sorted(source.rglob('*.md')):
        path = file.relative_to(source).as_posix()
        if any(part.startswith('.') for part in PurePosixPath(path).parts):
            continue
        text = read(file)
        head = re.match(r'---[ \t]*\n(.*?)\n---[ \t]*\n', text, re.S)
        try:
            meta = yaml.safe_load(head[1]) if head else {}
        except (yaml.YAMLError, ValueError) as error:             # ValueError – дата, которой нет в календаре
            raise BuildError(f'{path}: поля в начале заметки не разбираются как YAML: {error}') from error
        if not isinstance(meta, dict):
            raise BuildError(f'{path}: в начале заметки ожидались поля вида «имя: значение»')
        body = text[head.end():] if head else text
        shift = text[:head.end()].count('\n') if head else 0
        note = {'path': path, 'sha': file_sha(text), 'meta': meta, 'body': body, 'shift': shift, 'section': path.split('/')[0], 'sec': path[:2],
                'id': page_id(path), 'redirect': str(meta.get('redirect') or ''), 'aliases': alias_list(meta, path)}
        note['excluded'] = path in EXCLUDED or bool(note['redirect'])
        note['href'] = f'doc-{note["id"]}.html'
        try:
            titles = [p[2:] for p in pieces(body, path, shift) if isinstance(p, str) and re.match('# .', p)]
        except FenceError as error:
            raise BuildError(str(error)) from error
        if len(titles) != 1:
            raise BuildError(f'{path}: заголовков первого уровня {len(titles)}, нужен ровно один')
        note['title'] = plain(titles[0])
        note['number'] = number_of(path)
        if path.startswith('01 ') and note['number'] and not note['title'].startswith(note['number']):
            note['title'] = f'{note["number"]}. {note["title"]}'
        # Название без номера: номер на странице и в списках стоит отдельно.
        note['name'] = re.sub(r'^(?:М\d\d|П\d\d|SRC-\d{3}|Билет \d\d)\.\s*', '', note['title']) if note['number'] else note['title']
        notes.append(note)
    published = [n for n in notes if not n['excluded']]
    if not published:
        raise SetupError(f'в {source} нет ни одной заметки')
    for note in published:
        if note['sec'] not in SECTIONS:
            raise BuildError(f'{note["path"]}: раздел «{note["section"]}» сборщику неизвестен, дополните SECTIONS')
        describe(note)
    empty = [s for s in SECTIONS if not any(n['sec'] == s for n in published)]
    if empty:
        raise BuildError('пустой раздел: ' + ', '.join(f'{s} {SECTIONS[s][0]}' for s in empty))
    return notes


def alias_list(meta, path):
    """Другие названия страницы: по ним её находит поиск."""
    names = meta.get('aliases') or []
    names = [names] if isinstance(names, str) else names
    if not isinstance(names, list) or not all(isinstance(n, (str, int, float)) for n in names):
        raise BuildError(f'{path}: aliases – ожидался список названий')
    return [str(n) for n in names]


def describe(note):
    """Поля для читателя: вид, сложность, вид работы, время, дата. Неизвестное значение – ошибка."""
    meta, path = note['meta'], note['path']
    note['kind'] = kind_of(path)
    level = meta.get('difficulty')
    level = int(level) if isinstance(level, str) and level.isdigit() else level
    if level is not None and level not in DIFFICULTY:
        raise BuildError(f'{path}: difficulty «{level}», ожидалось 1, 2 или 3')
    note['difficulty'] = DIFFICULTY.get(level)
    note['work'] = meta.get('work')
    if note['work'] is not None and note['work'] not in WORK:
        raise BuildError(f'{path}: work «{note["work"]}», ожидалось одно из: {", ".join(WORK)}')
    minutes = meta.get('minutes', meta.get('duration_min'))
    if minutes is not None and (isinstance(minutes, bool) or not isinstance(minutes, int) or not 0 < minutes <= 600):
        raise BuildError(f'{path}: minutes «{minutes}», ожидалось целое число минут от 1 до 600')
    note['minutes'] = minutes
    note['status'] = str(meta.get('status') or '') or None
    updated = str(meta.get('updated') or '')
    if updated and not is_day(updated):
        raise BuildError(f'{path}: updated «{updated}», ожидалась дата вида 2026-12-26, которая есть в календаре')
    note['updated'] = updated or None
    note['part'] = PurePosixPath(path).stem.split(' ', 1)[-1] if note['kind'] == 'module' else None


class Links:
    """Разрешает вики-ссылки: полный путь, сосед по папке, единственное имя."""

    def __init__(self, notes):
        self.by_path = {n['path'][:-3]: n for n in notes}
        self.by_name = defaultdict(list)
        for note in notes:
            self.by_name[PurePosixPath(note['path']).stem].append(note)

    def find(self, target, note, where):
        target = target.strip().removesuffix('.md')
        if not target:
            return note
        near = (PurePosixPath(note['path']).parent / target).as_posix()
        hit = self.by_path.get(target) or self.by_path.get(near)
        if hit:
            return hit
        named = self.by_name.get(target, [])
        if len(named) > 1:
            raise BuildError(f'{where}: имя «{target}» неоднозначно, подходят: {", ".join(n["path"] for n in named)}. Укажите полный путь')
        if not named:
            raise BuildError(f'{where}: ссылка ведёт на несуществующую заметку «{target}»')
        return named[0]

    def follow(self, note, where):
        """Заметка-указатель (поле redirect) ведёт на настоящую статью: (заметка, раздел). Указатель на указатель – ошибка."""
        if not note['redirect']:
            return note, ''
        target, _, fragment = note['redirect'].partition('#')
        hit = self.find(target, note, f'{note["path"]}, поле redirect')
        if hit['excluded']:
            raise BuildError(f'{where}: указатель «{note["path"]}» ведёт на страницу, которой нет на сайте: «{hit["path"]}»')
        return hit, fragment


# --- группы и порядок -----------------------------------------------------------------------------

def map_groups(source_note, section, links):
    """[(заголовок карты, [заметки])] по пунктам, строкам таблиц и рядам ссылок под заголовками карты."""
    found, title = [], None                      # (заголовок, заметка, из таблицы ли)
    for number, line in enumerate(source_note['body'].split('\n'), 1):
        head = re.match(r'#{2,4} (.+)', line)
        if head:
            title = plain(head[1])
            continue
        start = re.match(r'\s*([-*] |\|\s*)?(?:\*\*)?\[\[', line)
        if title is None or not start:
            continue
        targets = re.findall(r'\[\[([^\]|#\\]+)', line)
        for target in targets[:1] if start[1] else targets:
            if not target.endswith('.canvas'):
                hit = links.find(target, source_note, f'{source_note["path"]}, строка {number}')
                if hit['sec'] == section and not hit['excluded']:
                    found.append((title, hit, bool(start[1]) and start[1].startswith('|')))
    home = {}                                    # строка таблицы относит заметку к группе, только если в списках карты её нет
    for title, hit, _ in sorted(found, key=lambda item: item[2]):
        home.setdefault(hit['path'], title)
    groups = {}
    for title, hit, _ in found:
        if home[hit['path']] == title and hit not in groups.setdefault(title, []):
            groups[title].append(hit)
    return list(groups.items())


def arrange(notes, links):
    """Порядок страниц и группы каждого раздела: {раздел: [(подпись, [заметки])]}."""
    result = {}
    for section in SECTIONS:
        own = [n for n in notes if n['sec'] == section and not n['excluded']]
        if section == '01':
            groups = defaultdict(list)
            for note in own:
                groups[note['path'].split('/')[1]].append(note)
            groups = [(items[0]['title'], items) for _, items in sorted(groups.items(), key=lambda g: (g[1][0]['number'] == TEACHER, g[0]))]
        elif section == '07':
            groups = [(name.split(' ', 1)[1], [n for n in own if n['section'] == name]) for name in sorted({n['section'] for n in own})]
        elif section == '10':
            groups = [('Билеты', [n for n in own if n['number']]), ('Итоговая работа', [n for n in own if not n['number']])]
        elif section == '00':
            first = ('Навигатор курса SCA OSA', 'Главная карта', 'Карта курса', 'Карта практик')
            own.sort(key=lambda n: (first.index(PurePosixPath(n['path']).stem) if PurePosixPath(n['path']).stem in first else len(first), n['title'].lower()))
            groups = [('', own)]
        else:
            groups = section_groups(section, own, links)
        groups = [(title, items) for title, items in groups if items]
        placed = Counter(n['path'] for _, items in groups for n in items)
        if set(placed) != {n['path'] for n in own} or max(placed.values()) > 1:
            raise BuildError(f'раздел {section}: страница потеряна или повторена при разбивке на группы')
        result[section] = groups
        order = [n for _, items in groups for n in items]
        if section == '03':                      # «Назад» и «Дальше» идут по номерам работ, а не по группам
            order.sort(key=lambda n: n['number'] or '')
        chains = [order]
        if section == '01':                      # модуль преподавателя листается отдельно, после последнего модуля – итоговый проект
            chains = [[n for n in order if (n['number'] == TEACHER) is own] for own in (False, True)]
        for chain in chains:
            for index, note in enumerate(chain):
                note['prev'] = chain[index - 1] if index else None
                note['next'] = chain[index + 1] if index + 1 < len(chain) else None
        if section == '01' and chains[0]:
            chains[0][-1]['next'] = links.by_path.get(AFTER_COURSE[:-3])
        for title, items in groups:
            for note in items:
                note['group'] = title
    return result


def section_groups(section, own, links):
    chart = links.by_path.get(SECTION_MAPS[section][:-3])
    groups = map_groups(chart, section, links) if chart else []
    if section in FIELD_GROUPS and len(groups) < 3:
        field, table = FIELD_GROUPS[section]
        order = {n['path']: i for i, n in enumerate(n for _, items in groups for n in items)}
        own = sorted(own, key=lambda n: (order.get(n['path'], 999), n['title'].lower()))
        groups = [(title, [n for n in own if n['meta'].get(field) in values]) for title, values in table]
    placed = {n['path'] for _, items in groups for n in items}
    rest = [n for n in own if n['path'] not in placed]
    lead = [n for n in rest if n['kind'] in ('map', 'lab', 'article')]
    rest = [n for n in rest if n not in lead]
    if section == '02':                          # термин, которого в указателе нет (синоним, учебное слово), встаёт под свою букву
        letters = {title: items for title, items in groups if len(title) == 1}
        for note in list(rest):
            home = letters.get(note['title'][0].upper())
            if home is not None:
                home.append(note)
                home.sort(key=lambda n: n['title'].lower())
                rest.remove(note)
    if section == '09':                          # обзоры исследований лежат в своей папке, на карте источников их нет
        studies = [n for n in rest if '/Исследования/' in n['path']]
        studies.sort(key=lambda n: (not n['path'].endswith('Исследования SCA и SBOM.md'), n['title'].lower()))
        rest = [n for n in rest if n not in studies]
        groups = [('Обзоры исследований', studies)] + groups
    if lead:
        groups = [('Начало раздела' if section != '03' else 'Первая работа', lead)] + groups
    if rest and not groups:
        return [('', sorted(rest, key=lambda n: n['title'].lower()))]
    return groups + ([(REST, sorted(rest, key=lambda n: n['title'].lower()))] if rest else [])


# --- Markdown ---------------------------------------------------------------------------------------

UNSUPPORTED = (
    (r'!\[\[', 'врезка ![[…]]'), (r'!\[[^\]]*\]\(', 'картинка'), (r'%%', 'комментарий %%'), (r'\$\$', 'формула $$'),
    (r'\[\^[^\]]+\]', 'сноска'), (r'==[^=\s][^=\n]*==', 'выделение =='), (r'(?m)\s\^[\w-]+$', 'метка блока ^id'), (r'<!--', 'комментарий <!--'),
)

# Теги и атрибуты, которые даёт сам Markdown. Другим в тексте заметки взяться неоткуда.
MARKDOWN = {**{name: set() for name in 'h1 h2 h3 h4 h5 h6 p br hr em strong code pre ul li blockquote table thead tbody tr'.split()},
            'a': {'href', 'title'}, 'ol': {'start'}, 'th': {'style'}, 'td': {'style'}}
MARK = re.compile(r'KAPO(\d+)(HTML|TT|CODE|FIGURE|CHECK|CALLOUT)X')


class Page:
    """Превращает заметку в HTML. Код, ссылки и врезки заранее прячутся под метки, чтобы разметка их не задела.
    Назад они возвращаются узлами дерева, а в атрибут – только текстом: кавычка из заметки не станет частью тега."""

    def __init__(self, note, links, schemes):
        self.note, self.links, self.schemes = note, links, schemes
        self.store, self.targets, self.parts, self.rows, self.blocks = [], [], [], [], 0

    def hide(self, kind, value, eaten=0):
        """eaten – сколько строк заметки исчезло вместе со спрятанным."""
        self.store.append((kind, value, eaten))
        return f'KAPO{len(self.store) - 1}{kind}X'

    def where(self, row=None):
        return self.note['path'] + (f', строка {row + self.note["shift"]}' if row else '')

    def count_rows(self, text):
        """Номер строки заметки для каждой строки текста, где код уже спрятан."""
        row = 1
        for line in text.split('\n'):
            self.rows.append(row)
            row += 1 + sum(self.store[int(m[1])][2] for m in MARK.finditer(line))

    def fences(self, text):
        """Прячет блоки кода: вместо каждого – метка между двумя пустыми строками."""
        out = []
        for piece in pieces(text, self.note['path'], self.note['shift']):
            if isinstance(piece, Block):
                mark = self.block(piece)
                out += [piece.quote.rstrip(), piece.quote + piece.indent + mark, piece.quote.rstrip()]
            else:
                out.append(piece)
        return '\n'.join(out)

    def block(self, block):
        eaten = block.size - 3
        if block.language == 'mermaid':
            self.blocks += 1
            return self.hide('FIGURE', self.schemes.figure(self.note['path'], self.blocks - 1, block.code, self.blocks), eaten)
        if block.language == 'dataview':
            raise BuildError(f'{self.where(block.row)}: запрос dataview на сайте не работает, замените его списком')
        return self.hide('CODE', (block.language, block.code), eaten)

    def wiki(self, match, row, table):
        inner = match[1]
        where = self.where(row)
        if table and re.search(r'(?<!\\)\|', inner):
            raise BuildError(f'{where}: черта в ссылке внутри таблицы не экранирована: {match[0]}')
        target, _, label = inner.replace('\\|', '|').partition('|')
        target, _, fragment = target.partition('#')
        if target.strip().endswith('.canvas') or target.strip() == CANVAS.removesuffix('.canvas'):
            path = target.strip().removesuffix('.canvas') + '.canvas'
            if path not in (CANVAS, PurePosixPath(CANVAS).name):
                raise BuildError(f'{where}: схема «{path}» сборщику неизвестна')
            page = self.links.by_path.get(CANVAS_PAGE[:-3])
            if page is None:
                raise BuildError(f'{where}: нет страницы для схемы: {CANVAS_PAGE}')
            self.targets.append(page['path'])
            href = ('' if page is self.note else page['href']) + '#' + CANVAS_ID
            return self.hide('HTML', f'<a href="{href}">{self.inline(label or "Схема приёмки")}</a>')
        hit, inner = self.links.follow(self.links.find(target, self.note, where), where)
        fragment = inner or fragment
        if hit['path'] == 'README.md':
            return self.hide('HTML', f'<a href="../index.html">{self.inline(label or "Главная")}</a>')
        if hit['excluded']:
            raise BuildError(f'{where}: ссылка ведёт на заметку, которой нет на сайте: «{hit["path"]}»')
        self.targets.append(hit['path'])
        part = ''
        if fragment:                                 # id разделов известны, когда собраны все страницы: см. link_parts
            self.parts.append((hit, fragment, where))
            part = f' data-part="{len(self.parts) - 1}"'
        return self.hide('HTML', f'<a href="{hit["href"]}"{part}>{self.inline(label or hit["title"])}</a>')

    def inline(self, text):
        """Подпись ссылки: метки кода остаются, остальное – простой текст."""
        return esc(plain(text), quote=False)

    def external(self, url, label=None):
        if re.match(r'https?://(?:localhost|127\.0\.0\.1)(?::\d+)?', url):
            return f'<code>{esc(label or url)}</code>'
        shown = label or unquote(url).split('://', 1)[1].rstrip('/')
        return f'<a class="{"ext" if label else "ext url"}" href="{esc(url)}" target="_blank" rel="noopener noreferrer">{esc(shown, quote=False)}</a>'

    def prepare(self):
        body = self.note['body']
        found = MARK.search(body)
        if found:
            raise BuildError(f'{self.where(body.count(chr(10), 0, found.start()) + 1)}: «{found[0]}» – служебная метка сборщика, запишите иначе')
        if self.note['path'] == '00 Карты/Навигатор курса SCA OSA.md':
            body = re.sub(r'(?m)^\*\*Obsidian\*\* ·.*$', '', body)      # подсказки для тех, кто открыл архив в Obsidian
        text = self.fences(body)
        # Строчный код прячем первым: внутри него бывают и «[[», и «|».
        text = re.sub(r'(?<!`)(`+)(?!`)((?:(?!\n\s*\n).)+?)(?<!`)\1(?!`)', self.inline_code, text, flags=re.S)
        self.count_rows(text)
        text = re.sub(r'№ (?=\d)', '№\u00a0', text)              # номер не отрывается от знака
        for pattern, name in UNSUPPORTED:
            found = re.search(pattern, text)
            if found:
                start = found.end() - len(found[0].lstrip())
                raise BuildError(f'{self.where(self.rows[text.count(chr(10), 0, start)])}: {name} на сайте не выводится')
        lines = text.split('\n')
        for index, line in enumerate(lines):
            row = line.lstrip('> ').startswith('|')
            line = re.sub(r'\[\[([^\]\n]+)\]\]', lambda m, i=index, r=row: self.wiki(m, self.rows[i], r), line)
            line = re.sub(r'<(https?://[^>\s]+)>', lambda m: self.hide('HTML', self.external(m[1])), line)
            line = re.sub(r'<(?!br\s*/?>)', '&lt;', line)
            line = re.sub(r'^((?:> ?)*\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\] ', lambda m: m[1] + self.hide('CHECK', m[2] != ' ') + ' ', line)
            lines[index] = line
        return '\n'.join(self.shape(self.callouts(lines)))

    def inline_code(self, match):
        code = match[2].strip()
        return self.hide('TT', code if '`' in code else code.replace('\\|', '|'), match[0].count('\n'))

    def callouts(self, lines):
        out = []
        for index, line in enumerate(lines):
            head = re.match(r'(> ?)\[!([\w-]+)\]([-+]?)[ \t]*(.*)$', line)
            if head:
                if out and out[-1].startswith('>'):
                    raise BuildError(f'{self.where(self.rows[index])}: выноска начинается посреди другой, оставьте перед ней пустую строку')
                out += [head[1] + self.hide('CALLOUT', (head[2].lower(), head[3], plain(head[4]))), '>']
            else:
                out.append(line)
        return out

    @staticmethod
    def shape(lines):
        """Списки и таблицы сразу после абзаца и вложенность в два-три пробела: Python-Markdown ждёт пустую строку и четыре."""
        item = re.compile(r'( *)(?:[-*+]|\d{1,2}[.)])( +)')
        out, stack, previous = [], [], ''
        for line in lines:
            mark = re.match(r'(?:> ?)*', line)[0]
            rest = line[len(mark):]
            found = item.match(rest)
            if not rest.strip():
                out.append(line)
                previous = ''
                continue
            indent = len(rest) - len(rest.lstrip(' '))
            if found:
                while stack and indent < stack[-1]:
                    stack.pop()
                depth = len(stack)
                stack.append(found.end())
                if previous and not item.match(previous) and not (depth or previous.startswith(' ')):
                    out.append(mark.rstrip())
                rest = '    ' * depth + rest.lstrip(' ')
            else:
                if indent < 2:
                    if not previous:
                        stack = []
                    if rest.startswith('|') and previous and not previous.startswith('|'):
                        out.append(mark.rstrip())
                else:
                    depth = sum(indent >= edge for edge in stack) or (1 if stack else 0)
                    rest = '    ' * depth + rest.lstrip(' ')
            out.append(mark + rest)
            previous = rest
        return out

    def render(self):
        soup = BeautifulSoup(markdown.markdown(self.prepare(), extensions=['tables', 'sane_lists']), 'html.parser')
        for tag in soup.find_all(True):              # до того, как сборщик вставит своё
            if tag.name not in MARKDOWN or set(tag.attrs) - MARKDOWN[tag.name]:
                raise BuildError(f'{self.where()}: {"картинка" if tag.name == "img" else f"тег {tag.name} с полями {list(tag.attrs)}"} на сайте не выводится')
        self.fold(soup)
        self.reveal(soup)
        self.finish(soup)
        return soup

    def reveal(self, soup):
        """Возвращает спрятанное на место меток."""
        for tag in soup.find_all(True):
            for name, value in tag.attrs.items():
                if isinstance(value, str):
                    tag[name] = MARK.sub(self.words, value)
        for node in soup.find_all(string=MARK):
            out, last = [], 0
            for found in MARK.finditer(node):
                inner = BeautifulSoup(self.element(found), 'html.parser')
                self.reveal(inner)
                out += [node[last:found.start()], *list(inner.contents)]
                last = found.end()
            alone = node.parent.name == 'p' and node.parent.get_text() == found[0] and found[2] in ('CODE', 'FIGURE')
            (node.parent if alone else node).replace_with(*(x for x in [*out, node[last:]] if x))

    def words(self, match):
        """Спрятанное внутри атрибута."""
        kind, value, _ = self.store[int(match[1])]
        if kind == 'TT':
            return value
        if kind == 'HTML':
            return MARK.sub(self.words, BeautifulSoup(value, 'html.parser').get_text())
        raise BuildError(f'{self.where()}: внутри адреса или подсказки ссылки стоит блок, оставьте там только текст')

    def element(self, match):
        kind, value, _ = self.store[int(match[1])]
        if kind == 'TT':
            return f'<code>{esc(value, quote=False)}</code>'
        if kind == 'CODE':
            language, code = value
            return f'<div class="code"><div class="code-head"><span>{esc(language or "текст")}</span></div><pre tabindex="0"><code>{esc(code, quote=False)}</code></pre></div>'
        if kind == 'CHECK':
            return f'<input type="checkbox" disabled{" checked" if value else ""}>'
        return value

    def fold(self, soup):
        """Выноски: со знаком «-» или «+» – раскрывающийся блок, без него – обычная плашка."""
        for quote_block in soup.find_all('blockquote'):
            current = None
            for child in list(quote_block.children):
                found = MARK.match(child.get_text().strip()) if getattr(child, 'name', None) == 'p' else None
                if found and found[2] == 'CALLOUT':
                    kind, sign, title = self.store[int(found[1])][1]
                    if sign:
                        current = soup.new_tag('details', attrs={'class': f'callout {kind}'})
                        if sign == '+':
                            current['open'] = ''
                        head = soup.new_tag('summary')
                    else:
                        current = soup.new_tag('aside', attrs={'class': f'callout {kind}'})
                        head = soup.new_tag('p', attrs={'class': 'callout-title'})
                    head.string = title or {'warning': 'Внимание', 'question': 'Вопрос'}.get(kind, 'Разбор')
                    current.append(head)
                    quote_block.insert_before(current)
                    child.extract()
                elif current is not None:
                    current.append(child.extract())
            if current is not None and not quote_block.get_text(strip=True):
                quote_block.extract()

    def finish(self, soup):
        used = {CANVAS_ID} if self.note['path'] == CANVAS_PAGE else set()
        title = soup.find('h1')
        if title is None:
            raise BuildError(f'{self.where()}: на странице нет заголовка')
        title.extract()
        self.note['anchors'] = []
        for head in soup.find_all(['h2', 'h3', 'h4', 'h5', 'h6']):
            head['id'] = unique(slugify_unicode(head.get_text(), '-') or 'раздел', used)
            self.note['anchors'].append((plain(head.get_text()), head['id']))
        for link in soup.find_all('a', href=re.compile(r'^https?://')):
            if link.get('target'):
                continue
            if re.match(r'https?://(?:localhost|127\.0\.0\.1)(?::\d+)?', link['href']):
                code = soup.new_tag('code')
                code.string = link.get_text()
                link.replace_with(code)
                continue
            link['class'], link['target'], link['rel'] = 'ext', '_blank', 'noopener noreferrer'
        for table in soup.find_all('table'):
            head = table.find_previous(['h2', 'h3'])
            wrap = soup.new_tag('div', attrs={'class': 'table-wrap', 'role': 'region', 'tabindex': '0',
                                              'aria-label': 'Таблица' + (f': {head.get_text()}' if head else '')})
            table.wrap(wrap)
        for box in soup.find_all('input', type='checkbox'):
            item = box.find_parent('li')
            if item is None:
                raise BuildError(f'{self.where()}: флажок стоит вне списка')
            home = box.parent
            label = soup.new_tag('label')
            box.insert_before(label)
            words, rest = soup.new_tag('span'), list(box.next_siblings)
            label.extend([box.extract(), words])
            for sibling in rest:
                if getattr(sibling, 'name', None) in ('ul', 'ol', 'p', 'div'):
                    break
                words.append(sibling.extract())
            if words.contents and isinstance(words.contents[0], NavigableString):
                words.contents[0].replace_with(words.contents[0].lstrip())
            item['class'] = 'check'
            box['data-check'] = hashlib.sha256(re.sub(r'\s+', ' ', home.get_text()).strip().encode()).hexdigest()[:8]


def anchor(note, title, where):
    """id раздела по названию. Сначала точное совпадение: у «C» и «C++» упрощённые имена одинаковые."""
    title, short = plain(title), slugify_unicode(plain(title), '-')
    same = [i for name, i in note['anchors'] if name == title] or [i for name, i in note['anchors'] if slugify_unicode(name, '-') == short]
    if len(same) > 1:
        raise BuildError(f'{where}: разделов «{title}» на странице {note["path"]} – {len(same)}, ссылка неоднозначна. Переименуйте разделы')
    if not same:
        raise BuildError(f'{where}: якоря «#{short}» нет на странице {note["path"]}')
    return same[0]


def link_parts(note, soup, parts):
    """Дописывает к ссылкам на разделы настоящие id."""
    for link in soup.find_all('a', attrs={'data-part': True}):
        hit, title, where = parts[int(link['data-part'])]
        del link['data-part']
        link['href'] = ('' if hit is note else hit['href']) + '#' + quote(anchor(hit, title, where), safe='')


class Schemes:
    """Готовые схемы: _build/diagrams/schemes.json связывает блок заметки с картинкой по sha256 текста блока."""

    def __init__(self, root, draft):
        self.root, self.draft, self.used = root, draft, {}
        path = root / '_build/diagrams/schemes.json'
        self.table = {}
        if path.is_file():
            for item in records(path, path=str, block=int, text_sha=str, svg=str, alt=str):
                if not isinstance(item.get('html', ''), str):
                    raise SetupError(f'{path}: у схемы заметки {item["path"]} поле html – не строка')
                self.table[item['path'], item['block']] = item
        elif not draft:
            raise SetupError(f'нет списка схем {path}: сначала соберите схемы (build-schemes.py)')

    def figure(self, path, block, text, number, html_id=None):
        item, want = self.table.get((path, block)), text_sha(text)
        problem = None
        if item is None:
            problem = 'схемы нет в schemes.json'
        elif item['text_sha'] != want:
            problem = f'картинка нарисована по другому тексту (в списке {item["text_sha"][:8]}, в заметке {want[:8]})'
        elif not (self.root / item['svg']).is_file():
            problem = f'нет файла {item["svg"]}'
        if problem and not self.draft:
            raise BuildError(f'{path}, схема {block + 1}: {problem}. Перерисуйте схемы: build-schemes.py')
        if problem:
            svg, alt, big = '<p class="stub">Место для схемы</p>', 'Схема готовится', None
        else:
            alt, big = item['alt'], item.get('html')
            try:
                svg = check_svg(read(self.root / item['svg']).strip(), item['svg'])
            except ValueError as error:
                raise BuildError(str(error)) from error
            if not alt.strip():
                raise BuildError(f'{path}, схема {block + 1}: нет описания для незрячих (alt)')
            if big and not (self.root / big).is_file() and not self.draft:
                raise BuildError(f'{path}, схема {block + 1}: нет файла {big}')
        self.used[path, block] = item['svg'] if item else None
        link = f'../{big}' if big else f'../{item["svg"]}' if item else ''
        opened = f'<a href="{esc(link)}" target="_blank" rel="noopener">Открыть крупно</a>' if link else ''
        ident = f' id="{html_id}"' if html_id else ''
        return (f'<figure class="sheet"{ident}><div class="sheet-body">{svg}</div><figcaption><span class="sheet-no">Схема {number}</span>'
                f'<span class="sheet-text">{esc(alt, quote=False)}</span>{opened}</figcaption></figure>')

    def leftovers(self):
        """Записи и файлы, которые не понадобились ни одной странице: признак старой картинки."""
        unused = [f'{p} [{b + 1}]' for (p, b) in self.table if (p, b) not in self.used]
        listed = {item['svg'] for item in self.table.values()}
        folder = self.root / 'assets/course-diagrams'
        return unused + [f'assets/course-diagrams/{f.name}' for f in sorted(folder.glob('*.svg')) if f'assets/course-diagrams/{f.name}' not in listed]


def summary_of(note, soup):
    """Первая содержательная фраза страницы для поиска и описания."""
    for item in soup.find_all(['p', 'li']):
        if item.find_parent(['details', 'table', 'aside', 'blockquote']) or item.find('input'):
            continue
        text = re.sub(r'\s+', ' ', item.get_text()).strip()
        linked = sum(len(a.get_text()) for a in item.find_all('a'))
        bare_address = ' · ' in text[:60] and item.find('a') is not None and not item.contents[0].get_text().count(' ') and len(text) < 110
        if len(text) >= 40 and linked < len(text) * .5 and not text.endswith(':') and not bare_address and 'Автор курса и справочника' not in text:
            break
    else:
        return note['title']
    if len(text) <= 230:
        return text
    cut = max(text.rfind(mark, 0, 230) for mark in ('. ', '? ', '! '))
    return text[:cut + 1] if cut > 60 else text[:220].rsplit(' ', 1)[0].rstrip(',;:–') + '…'


# --- поиск ------------------------------------------------------------------------------------------

TOKEN = re.compile(r'[0-9a-zа-я]+(?:[._@-][0-9a-zа-я]+)*(?:\+\+)?')


def tokens(text):
    """Слова для поиска: строчные, «ё» и «э» как «е» (так же в library.js); составные («cve-2021-23337», «5.16.3») – целиком и по частям."""
    result = Counter()
    for word in TOKEN.findall(text.lower().replace('ё', 'е').replace('э', 'е')):
        if len(word) > 40 or re.fullmatch(r'[0-9a-f]{24,}', word):
            continue
        result[word] += 1
        parts = re.split(r'[._@-]', word)
        if len(parts) > 1:
            result.update(p for p in parts if len(p) > 1)
    return result


def base36(number):
    digits = ''
    while True:
        number, rest = divmod(number, 36)
        digits = '0123456789abcdefghijklmnopqrstuvwxyz'[rest] + digits
        if not number:
            return digits


def search_index(pages):
    """Обратный указатель: слова по алфавиту и номера страниц разностями, младший бит – слово заметное (часто или в заголовке)."""
    posting = defaultdict(list)
    docs = []
    for number, note in enumerate(pages):
        words, heads = tokens(note['text']), tokens(' '.join([note['title'], *note['heads'], *note['aliases']]))
        words.update(heads)
        for word, count in words.items():
            posting[word].append(number * 2 + (word in heads or count >= 5))
        docs.append([note['id'], note['name'], note['number'] or '', note['sec'], note['kind'], note['group'], note['difficulty'] or 0,
                     note['work'] or '', note['minutes'] or 0, note['summary'], note['part'] or ''])
    words, lists = sorted(posting), []
    for word in words:
        last, codes = 0, []
        for value in posting[word]:
            codes.append(base36(value - last))
            last = value
        lists.append('.'.join(codes))
    return {'fields': ['id', 'name', 'number', 'section', 'kind', 'group', 'difficulty', 'work', 'minutes', 'summary', 'part'],
            'sections': {s: SECTIONS[s][0] for s in SECTIONS}, 'kinds': KIND_LABELS, 'docs': docs, 'words': ' '.join(words), 'lists': ' '.join(lists)}


# --- страницы -----------------------------------------------------------------------------------------

METRIKA = '''<!-- Yandex.Metrika counter -->
<script type="text/javascript">
    (function(m,e,t,r,i,k,a){
        m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
        m[i].l=1*new Date();
        for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
        k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
    })(window, document,'script','https://mc.yandex.ru/metrika/tag.js?id=109116119', 'ym');

    ym(109116119, 'init', {ssr:true, webvisor:false, clickmap:false, ecommerce:"dataLayer", referrer: document.referrer, url: location.href, accurateTrackBounce:true, trackLinks:true});
</script>
<noscript><div><img src="https://mc.yandex.ru/watch/109116119" style="position:absolute; left:-9999px;" alt="" /></div></noscript>
<!-- /Yandex.Metrika counter -->'''
ICON = ("data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect width=%22100%22 height=%22100%22 rx=%2212%22 "
        "fill=%22%230a5f73%22/><circle cx=%2250%22 cy=%2250%22 r=%2230%22 fill=%22none%22 stroke=%22white%22 stroke-width=%227%22/>"
        "<path d=%22M20 50h60M50 20v60%22 stroke=%22white%22 stroke-width=%224%22 stroke-dasharray=%2216 5 4 5%22/></svg>")


def shell(title, description, address, content, edition, folder='library', current='Справочник', styles='../assets/library.css', extra=''):
    home = 'index.html' if folder == 'library' else '../library/index.html'
    nav = ''.join(f'<a href="{home if href == "index.html" else href}"{" aria-current=" + chr(34) + "true" + chr(34) if label == current else ""}>{label}</a>' for label, href in NAV)
    return f'''<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="../assets/theme.js"></script>
<title>{esc(title)}</title>
<meta name="description" content="{esc(description)}"><meta name="author" content="Виталий Пиков">
<link rel="canonical" href="{SITE}{folder}/{address}">
<meta property="og:type" content="article"><meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{SITE}{folder}/{address}"><meta property="og:image" content="{SITE}assets/og.png">
<link rel="icon" href="{ICON}">
<link rel="stylesheet" href="../assets/tokens.css"><link rel="stylesheet" href="{styles}">{extra}
<script defer src="../assets/library.js"></script>
{METRIKA}
</head><body><a class="skip" href="#content">К содержимому</a>
<header class="top"><div class="wrap"><a class="brand-back" href="https://pikov.expert/ru/">Все материалы</a><a class="brand" href="../index.html">КАПО</a><nav aria-label="Разделы сайта">{nav}</nav><a class="find" href="{home}" data-find><span aria-hidden="true" class="find-ico"></span><span class="find-text">Поиск</span></a><button class="theme" type="button" data-theme-toggle aria-label="Переключить тему">☾</button></div></header>
{content}
<footer class="foot"><div class="wrap"><span>Виталий Пиков</span><a href="https://pikov.expert/ru/">Все курсы</a><a href="https://dast.pikov.expert/">Динамический анализ</a><a href="https://sast.pikov.expert/">Статический анализ</a><a href="https://spdx.pikov.expert/">Лицензии SPDX</a><span>Редакция от {date_ru(edition)}</span></div></footer>
</body></html>
'''


def row(note, current=None, short=True):
    """Строка списка: номер позиции и название."""
    name = note['part'] if short and note['part'] else note['name']
    number = f'<span class="no">{note["number"]}</span>' if note['number'] and not (short and note['part']) else ''
    here = ' aria-current="page"' if current is note else ''
    done = f' data-done="{done_key(note)}"' if done_key(note) else ''
    who = '<small>преподавателю</small>' if short and note['part'] == PLAN else ''
    return f'<li{done}><a href="{note["href"]}"{here}>{number}<span>{esc(name, quote=False)}</span>{who}</a></li>'


def done_key(note):
    if note['kind'] == 'lab':
        return 'lab'
    return note['number'] if note['kind'] == 'practice' or note['part'] == MODULE_PARTS[0] else ''


def menu(note, layout):
    """Меню разделов. Большой раздел показывает только свою группу, соседние группы – ссылками."""
    out = []
    for section, (label, _) in SECTIONS.items():
        count = sum(len(items) for _, items in layout[section])
        if note is None or note['sec'] != section:
            out.append(f'<li><a class="sec" href="index.html?section={section}#s{section}"><span class="no">{section}</span><span>{label}</span></a></li>')
            continue
        inner, alphabet = [], None
        for index, (title, items) in enumerate(layout[section]):
            if len(title) == 1 and (now := 'Латиницей' if title.isascii() else 'По-русски') != alphabet:
                alphabet = now
                inner.append(f'<li class="grp">{now}</li>')
            head = f'<span class="grp">{esc(group_title(section, title, items), quote=False)}</span>' if title else ''
            if count <= FULL_MENU or title == note['group']:
                inner.append(f'<li>{head}<ul>{"".join(row(n, note) for n in items)}</ul></li>')
            else:
                href = items[0]['href'] if section == '01' else f'index.html?section={section}#g{section}-{index}'
                inner.append(f'<li{" class=letter" if len(title) == 1 else ""}><a class="grp-link" href="{href}">{esc(group_title(section, title, items), quote=False)}</a></li>')
        out.append(f'<li class="open"><a class="sec" href="index.html?section={section}#s{section}"><span class="no">{section}</span><span>{label}</span></a>'
                   f'<ul class="tree">{"".join(inner)}</ul></li>')
    return f'<nav class="menu" id="menu" aria-label="Разделы справочника"><a class="menu-close btn" href="#content" data-menu-close>Закрыть</a><ul>{"".join(out)}</ul></nav>'


def group_title(section, title, items):
    if section == '01':
        return ('Преподавателю. ' if items[0]['number'] == TEACHER else '') + items[0]['title']
    return title


def for_teacher(note):
    return note['part'] == PLAN or (note['kind'] == 'module' and note['number'] == TEACHER)


def contents(soup):
    items = [(h.name, h['id'], h.get_text()) for h in soup.find_all(['h2', 'h3'])]
    if len(items) < 2:
        return '', ''
    links = ''.join(f'<li class="{name}"><a href="#{quote(ident, safe="")}">{esc(text, quote=False)}</a></li>' for name, ident, text in items)
    return (f'<nav class="toc" aria-label="На этой странице"><p>На этой странице</p><ul>{links}</ul></nav>',
            f'<details class="toc-inline"><summary>На этой странице</summary><ul>{links}</ul></details>')


def facts(note):
    """Строка сведений под заголовком: только то, что у страницы есть."""
    items = [f'<a class="tag" href="index.html?section={note["sec"]}#s{note["sec"]}">{SECTIONS[note["sec"]][0]}</a>']
    if note['part']:
        items.append(f'<span class="tag part">{esc(note["part"])}</span>')
    if for_teacher(note):
        items.append('<span class="tag">Преподавателю</span>')
    if note['difficulty']:
        items.append(f'<span class="tag"><span class="dots" aria-hidden="true">{"●" * note["difficulty"]}{"○" * (3 - note["difficulty"])}</span>Сложность {DIFFICULTY_LABELS[note["difficulty"]]}</span>')
    if note['work']:
        items.append(f'<span class="tag">{WORK_LABELS[note["work"]]}</span>')
    if note['minutes']:
        items.append(f'<span class="tag">{note["minutes"]} {plural(note["minutes"], "минута", "минуты", "минут")}</span>')
    if note['updated']:
        items.append(f'<span class="upd">Обновлено {date_ru(note["updated"])}</span>')
    return f'<div class="facts">{"".join(items)}</div>'


def named_section(soup, name):
    """Подсказка может назвать только тот раздел, который на странице есть."""
    return any(h.get_text().strip() == name for h in soup.find_all(['h2', 'h3', 'summary']))


def hints(note, soup, pages):
    out = []
    if note['status'] == 'historical':
        out.append('<aside class="notice unk"><p><strong>Историческая карточка.</strong> Разработчики больше не поддерживают этот инструмент. '
                   'Страница нужна, чтобы понимать старые отчёты; для новой работы выберите другой в разделе «Инструменты».</p></aside>')
    text = ''
    if note['sec'] == '03':
        if named_section(soup, 'Что сдать'):
            text = 'Занимаетесь сами? Работа выполнена, если готово всё из раздела «Что сдать».'
        elif named_section(soup, 'Критерий зачёта'):
            text = 'Занимаетесь сами? Работа выполнена, если результат отвечает разделу «Критерий зачёта».'
        if text and named_section(soup, 'Что вы должны увидеть'):
            text += ' Вывод команд сверьте с разделом «Что вы должны увидеть».'
    elif note['part'] == 'Контрольные вопросы':
        if soup.select_one('details.callout'):
            text = 'Сначала ответьте письменно, потом раскройте разбор.'
        else:
            known = [name for name in ('Сверьте ход рассуждений', 'Ориентиры для самопроверки') if named_section(soup, name)]
            text = (f'Сначала ответьте письменно, потом читайте раздел «{known[0]}».' if known
                    else 'Готовых ответов на все вопросы здесь нет, сверяйтесь с конспектом модуля.')
        module = note['path'].rsplit('/', 1)[0] + '/'
        tickets = [n for n in pages if n['kind'] == 'ticket' and n['number'] and any(t.startswith(module) for t in n['targets'])]
        good = [n for n in tickets if named_section(n['soup'], 'Разбор и критерии')]
        if good:
            links = ', '.join(f'<a href="{n["href"]}">{n["number"]}</a>' for n in good)
            text += f' Похожая задача с разбором – в {"билете" if len(good) == 1 else "билетах"} {links}, раздел «Разбор и критерии».'
    elif note['part'] == PLAN and note['number'] != TEACHER:
        text = 'Это план для того, кто ведёт занятие. Занимаетесь сами? '
        text += 'Вам нужен раздел «Если занимаетесь самостоятельно».' if named_section(soup, 'Если занимаетесь самостоятельно') else 'Эту страницу можно пропустить.'
    if text:
        for name in re.findall(r'раздел\w* «([^»]+)»', re.sub(r' Похожая задача.*', '', text)):
            if not named_section(soup, name):
                raise BuildError(f'{note["path"]}: подсказка называет раздел «{name}», которого на странице нет')
        out.append(f'<p class="hint">{text}</p>')
    return ''.join(out)


def used_in(note, incoming):
    """Кто ссылается: сначала работы и модули. Карты и страницы того же модуля не показываем, они и так рядом."""
    folder = note['path'].rsplit('/', 1)[0]
    found = [n for n in incoming if n['kind'] != 'map' and not (note['kind'] == 'module' and n['path'].startswith(folder + '/'))]
    rank = {'practice': 0, 'lab': 0, 'module': 1, 'article': 2, 'cpp': 3, 'tool': 3, 'norm': 3, 'vendor': 3, 'ticket': 4, 'template': 4, 'source': 5, 'term': 6}
    found.sort(key=lambda n: (rank[n['kind']], n['path']))
    if not found:
        return ''
    rows = ''
    for item in found[:BACKLINKS]:
        number = f'<span class="no">{item["number"]}</span>' if item['number'] else ''
        part = f' · {item["part"].lower()}' if item['part'] and item['part'].lower() not in item['name'].lower() else ''
        rows += f'<li><a href="{item["href"]}">{number}<span>{esc(item["name"] + part, quote=False)}</span><small>{KIND_LABELS[item["kind"]]}</small></a></li>'
    return f'<section class="used" aria-labelledby="used-title"><h2 id="used-title">Где это используется</h2><ul>{rows}</ul></section>'


def note_page(note, layout, pages, incoming, edition):
    soup = note['soup']
    toc, toc_inline = contents(soup)
    number = f'<span class="pos">{note["number"]}</span> ' if note['number'] else ''
    pager = ''.join(f'<a class="{side}" href="{n["href"]}"{" rel=" + chr(34) + side + chr(34)}><small>{word}</small><span>{esc(row_title(n), quote=False)}</span></a>'
                    for side, word, n in (('prev', 'Назад', note['prev']), ('next', 'Дальше', note['next'])) if n)
    done = ''
    if note['kind'] in ('practice', 'lab', 'module'):
        key = note['number'] or 'lab'
        what = {'practice': f'Работа {key}', 'lab': 'Лаборатория', 'module': f'Модуль {key}'}[note['kind']]
        done = f'<div class="done" data-done-box="{key}" data-done-name="{what}" hidden></div>'
    crumb = note['group'] if len(note['group']) > 1 else ''            # буква указателя – не раздел
    group = f'<span>{esc(crumb, quote=False)}</span>' if crumb else ''
    content = f'''<div class="desk">
{menu(note, layout)}
<main id="content" tabindex="-1"><nav class="crumbs" aria-label="Путь"><a class="menu-open btn" href="#menu" data-menu-open>Разделы</a><a href="index.html">Справочник</a><a href="index.html?section={note['sec']}#s{note['sec']}">{SECTIONS[note['sec']][0]}</a>{group}</nav>
<article data-page="{note['id']}"><h1>{number}{esc(note['name'], quote=False)}</h1>{facts(note)}{toc_inline}{hints(note, soup, pages)}
<div class="text">{soup}</div></article>
{done}<nav class="pager" aria-label="Соседние страницы">{pager}</nav>{used_in(note, incoming)}</main>
{toc}</div>'''
    return shell(page_title(note), note['summary'], note['href'], content, edition)


def row_title(note):
    return f'{note["number"]}. {note["part"] or note["name"]}' if note['number'] else note['name']


def page_title(note):
    tail = {'module': note['part'], 'term': 'термин', 'tool': 'инструмент', 'norm': 'документ', 'template': 'шаблон', 'cpp': 'C и C++', 'map': 'карта'}.get(note['kind'])
    return note['title'] + (f' – {tail}' if tail and tail.lower() not in note['title'].lower() else '') + ' · Справочник КАПО'


def index_page(layout, counts, edition):
    total = counts['pages']
    chips = ''.join(f'<option value="{s}">{SECTIONS[s][0]}</option>' for s in SECTIONS)
    blocks = []
    for section, groups in layout.items():
        amount = sum(len(items) for _, items in groups)
        inner = ''
        for index, (title, items) in enumerate(groups):
            shown = group_title(section, title, items)
            head = f'<h3 id="g{section}-{index}">{esc(shown, quote=False)}</h3>' if shown and title else ''
            inner += f'<div class="group">{head}<ul>{"".join(row(n) for n in items)}</ul></div>'
        label, about = SECTIONS[section]
        blocks.append(f'<details class="spec" id="s{section}"><summary><span class="no">{section}</span><span class="spec-name">{label}</span>'
                      f'<span class="spec-about">{about}</span><span class="spec-count">{amount}</span></summary><div class="spec-body">{inner}</div></details>')
    levels = ''.join(f'<option value="{k}">{v}</option>' for k, v in DIFFICULTY_LABELS.items())
    works = ''.join(f'<option value="{w}">{WORK_LABELS[w].lower() if w == "на бумаге" else w}</option>' for w in WORK)
    content = f'''<main id="content" class="wrap lib" tabindex="-1">
<header class="lib-head"><h1>Справочник по композиционному анализу</h1>
<p>{total} {plural(total, "страница", "страницы", "страниц")}: термины, инструменты, документы, практика и формы. Ищите по слову, номеру пункта или названию библиотеки либо откройте раздел.</p></header>
<form class="search" action="index.html" method="get" role="search" data-library-search><label class="search-main"><span>Что найти</span><input type="search" name="q" autocomplete="off" spellcheck="false" placeholder="Например: ППК, 5.16 или статическая линковка"></label>
<label><span>Раздел</span><select name="section"><option value="">Все разделы</option>{chips}</select></label>
<label data-only-practice hidden><span>Сложность</span><select name="level"><option value="">Любая</option>{levels}</select></label>
<label data-only-practice hidden><span>Что нужно</span><select name="work"><option value="">Любой вид</option>{works}</select></label></form>
<p class="found" role="status" data-found></p><ul class="results" data-results hidden></ul>
<div class="specs" data-specs>{"".join(blocks)}</div>
<section class="how"><h2>Как читать</h2><p>Читайте прямо в браузере: слева оглавление, сверху поиск. На любой странице поиск открывает клавиша <kbd>/</kbd>. Для практик понадобятся Python 3 и папка для учебных файлов. Если в задании нужен стенд или доступ к сети, это сказано в его начале.</p>
<p>Это учебные материалы. Они не заменяют текст стандарта или приказа и не подтверждают соответствие конкретного продукта. Тем, кто ведёт заметки в Obsidian, доступен <a href="../downloads/sca-osa-course.zip" download>архив курса</a>.</p></section></main>'''
    return shell('Справочник по композиционному анализу · КАПО',
                 'Термины, инструменты, нормативные документы, практические работы и формы по SCA, SBOM и ППК. Поиск по полному тексту.', 'index.html', content, edition)


# --- проверки готовых страниц ------------------------------------------------------------------------

TRACES = (('[[', r'\[\['), ('![[', r'!\[\['), ('- [ ]', r'(?m)^\s*(?:[-*+] )?\[[ xX]\] '), ('```', r'```'), ('[!…]', r'\[![\w-]+\]'), ('**', r'\*\*'),
          ('](', r'\]\('), ('служебная метка', r'KAPO\d+[A-Z]+X'), ('строка таблицы', r'(?m)^\s*\|.*\|\s*$'), ('решётки заголовка', r'(?m)^#{1,6} '))


def visible_text(page):
    page = BeautifulSoup(str(page), 'html.parser')
    for item in page.find_all(['script', 'style', 'pre', 'code', 'svg']):
        item.replace_with(NavigableString(' '))
    return page.get_text()


def check_pages(outputs, root, notes, draft):
    """Проверяет готовые страницы: число, разметку, ссылки и якоря. Возвращает число проверенных ссылок."""
    problems = []
    names = {name.split('/', 1)[1] for name in outputs if name.startswith('library/')}
    wanted = {n['href'] for n in notes if not n['excluded']} | {'index.html'}
    excluded = sum(n['excluded'] for n in notes)
    if names != wanted or len(names) != len(notes) - excluded + 1:
        problems.append(f'страниц {len(names)}, а заметок {len(notes)} за вычетом исключённых {excluded} и с указателем должно быть {len(notes) - excluded + 1}')
    pages = {name: BeautifulSoup(outputs['library/' + name], 'html.parser') for name in sorted(names)}
    ids, titles = {}, defaultdict(list)
    for name, page in pages.items():
        found = Counter(item['id'] for item in page.find_all(id=True))
        ids[name] = set(found)
        double = [i for i, count in found.items() if count > 1]
        if double:
            problems.append(f'{name}: повторяется id {double[:3]}')
        titles[page.title.get_text()].append(name)
        if len(page.find_all('h1')) != 1:
            problems.append(f'{name}: заголовков h1 {len(page.find_all("h1"))}, нужен один')
        text = visible_text(page.find('main'))
        for label, pattern in TRACES:
            trace = re.search(pattern, text)
            if trace:
                problems.append(f'{name} ({page.h1.get_text()}): в тексте осталась разметка {label}: «{text[max(0, trace.start() - 30):trace.end() + 40].strip()}»')
    problems += [f'одинаковое название вкладки «{title}»: {", ".join(same)}' for title, same in titles.items() if len(same) > 1]
    files, links = {}, 0
    for name, page in pages.items():
        for item, field in [(a, 'href') for a in page.find_all(href=True)] + [(s, 'src') for s in page.find_all(src=True)]:
            address = item[field]
            if re.match(r'(?:https?|mailto):', address) or (item.name == 'link' and address.startswith('data:')):
                if address.startswith('http') and not urlsplit(address).netloc:
                    problems.append(f'{name}: негодный адрес {address}')
                continue
            links += 1
            path, _, fragment = address.partition('#')
            # Страницы сверяем только с новым набором: файл, который ещё лежит на диске, сборка может удалить.
            file = posixpath.normpath(posixpath.join('library', unquote(path.partition('?')[0]) or name)).lstrip('/')     # «/index.html» – от корня сайта
            if file.startswith('library/'):
                target = file.removeprefix('library/')
                if target not in pages:
                    problems.append(f'{name}: ссылка ведёт на несуществующую страницу {target}, «{item.get_text()[:60]}»')
                elif fragment and unquote(fragment) not in ids[target]:
                    problems.append(f'{name}: якоря «#{unquote(fragment)}» нет на странице {target} ({pages[target].h1.get_text()}), ссылка «{item.get_text()[:60]}»')
            elif not draft:
                if file not in files:
                    disk = root / file
                    exists = disk.is_file() and not file.startswith('../')
                    files[file] = None if not exists else {t.get('id') for t in BeautifulSoup(read(disk), 'html.parser').find_all(id=True)} if file.endswith('.html') else set()
                if files[file] is None and file not in outputs:
                    problems.append(f'{name}: нет файла {file}')
                elif fragment and unquote(fragment) not in (files[file] or ()):
                    problems.append(f'{name}: якоря «#{fragment}» нет в {file}')
    if problems:
        unique_problems = list(dict.fromkeys(re.sub(r'^doc-\w+\.html: (нет файла|якоря «#\w+» нет в)', r'\1', p) for p in problems))
        raise BuildError(f'готовые страницы не прошли проверку, ошибок {len(unique_problems)}:\n  ' + '\n  '.join(unique_problems[:40]))
    return links


def check_redirects(root, notes, links):
    """Старый адрес не должен совпадать с живой страницей, новый – обязан существовать. У каждой заметки-указателя есть своя строка."""
    path = root / '_build/redirects.csv'
    wanted = {n['href']: links.follow(n, n['path'])[0] for n in notes if n['redirect']}
    if not path.is_file():
        if wanted:
            raise BuildError(f'нет списка переадресации {path.name}, а заметок-указателей {len(wanted)}')
        return 0
    alive = {n['href'] for n in notes if not n['excluded']} | {'index.html'}
    listed = {}
    for number, line in enumerate(read(path).splitlines()[1:], 2):
        if not line.strip():
            continue
        old, new = (line.split(';') + [''])[:2]
        if not re.fullmatch(r'doc-[0-9a-f]{12}\.html', old) or old in alive or new not in alive:
            raise BuildError(f'{path.name}, строка {number}: «{line}»: старый адрес должен исчезнуть, новый – существовать')
        if old in listed:
            raise BuildError(f'{path.name}: старый адрес {old} назван дважды, в строках {listed[old][0]} и {number}. Оставьте одну')
        listed[old] = (number, new)
    if not listed:
        raise BuildError(f'{path.name}: список переадресации пуст')
    missing = [f'{old};{new["href"]};{new["path"]}' for old, new in wanted.items() if old not in listed or listed[old][1] != new['href']]
    if missing:
        raise BuildError(f'{path.name}: для заметок-указателей не хватает строк:\n  ' + '\n  '.join(missing))
    return len(listed)


# --- сборка --------------------------------------------------------------------------------------------

def build(source, root, draft=False):
    """Собирает всё в памяти и проверяет. Возвращает ({путь: текст}, отчёт)."""
    notes = load_notes(source)
    links = Links(notes)
    pages = [n for n in notes if not n['excluded']]
    schemes = Schemes(root, draft)
    layout = arrange(notes, links)
    parts = {}
    for note in pages:
        page = Page(note, links, schemes)
        note['soup'], parts[note['path']] = page.render(), page.parts
        note['targets'] = list(dict.fromkeys(page.targets))
        if note['path'] == CANVAS_PAGE:
            place_canvas(note, source, schemes, page.blocks)
        note['summary'] = summary_of(note, note['soup'])
        note['heads'] = [h.get_text() for h in note['soup'].find_all(['h2', 'h3'])]
        note['text'] = page_text(note['soup'])
    for note in notes:
        if note['redirect']:                     # другое название статьи: страницы нет, имя работает в ссылках и поиске
            target, part = links.follow(note, note['path'])
            if part:
                anchor(target, part, f'{note["path"]}, поле redirect')
            target['aliases'] += [PurePosixPath(note['path']).stem, note['title'], *note['aliases']]
    for note in pages:
        link_parts(note, note['soup'], parts[note['path']])
    if SOURCE_MAP[:-3] in links.by_path:
        fill_source_map(links.by_path[SOURCE_MAP[:-3]], links)
    if (source / CANVAS).is_file() and CANVAS_PAGE[:-3] not in links.by_path:
        raise BuildError(f'схему {CANVAS} негде показать: нет заметки {CANVAS_PAGE}')
    extra = schemes.leftovers()
    if extra and not draft:
        raise BuildError('схемы, которых нет ни на одной странице (старые?): ' + '; '.join(extra))
    order = [n for section in layout for _, items in layout[section] for n in items]
    incoming = defaultdict(list)
    for note in pages:
        for target in note['targets']:
            if target != note['path']:
                incoming[target].append(note)
    counts = {**count(pages, schemes), 'archive_files': archive_size(root, source, notes, draft)}
    outputs = {f'library/{n["href"]}': note_page(n, layout, pages, incoming[n['path']], counts['edition']) for n in pages}
    outputs['library/index.html'] = index_page(layout, counts, counts['edition'])
    outputs['assets/search-index.json'] = json.dumps(search_index(order), ensure_ascii=False, separators=(',', ':')) + '\n'
    outputs['_build/library-index.json'] = json.dumps([public(n) for n in order], ensure_ascii=False, indent=1) + '\n'
    outputs['_build/counts.json'] = json.dumps(counts, ensure_ascii=False, indent=1) + '\n'
    outputs['_build/unresolved-links.json'] = '[]\n'
    checked = check_pages(outputs, root, notes, draft)
    return outputs, {'pages': len(pages), 'links': checked, 'schemes': counts['schemes'], 'redirects': check_redirects(root, notes, links) if not draft else 0,
                     'remarks': remarks(pages)}


def page_text(soup):
    copy = BeautifulSoup(str(soup), 'html.parser')
    for item in copy.find_all('svg'):
        item.extract()
    return re.sub(r'\s+', ' ', copy.get_text(' '))


def place_canvas(note, source, schemes, blocks):
    file = source / CANVAS
    if not file.is_file():
        raise BuildError(f'нет схемы {CANVAS}, а страница {CANVAS_PAGE} её показывает')
    figure = BeautifulSoup(schemes.figure(CANVAS, 0, read(file), blocks + 1, CANVAS_ID), 'html.parser')
    heads = note['soup'].find_all('h2')
    if heads:
        (heads[1] if len(heads) > 1 else heads[0]).insert_before(figure)
    else:
        note['soup'].append(figure)


def fill_source_map(page, links):
    """Карта источников читается одной страницей: под каждой ссылкой – адрес и описание из карточки."""
    cards = {n['href']: n for n in links.by_path.values() if n['sec'] == '09' and n['number'] and not n['excluded']}
    for item in page['soup'].find_all('li'):
        named = [cards[a['href']] for a in item.find_all('a') if a.get('href') in cards]
        if len(named) != 1:
            continue
        box = BeautifulSoup('<div class="src"></div>', 'html.parser').div
        for part in cards[named[0]['href']]['soup'].find_all(True, recursive=False):
            if part.name == 'h2' or len(box.contents) == 2:
                break
            outside = part.name == 'p' and part.find('a', class_='ext') is not None
            linked = sum(len(a.get_text()) for a in part.find_all('a'))
            if part.name == 'p' and (outside or linked < len(part.get_text()) * .5):
                box.append(BeautifulSoup(str(part), 'html.parser'))
        if not box.contents:
            raise BuildError(f'{named[0]["path"]}: в карточке нет ни адреса, ни описания до первого раздела')
        item.append(box)


def public(note):
    return {'path': note['path'], 'href': note['href'], 'title': note['title'], 'section': note['section'], 'group': note['group'], 'kind': note['kind'],
            'number': note['number'], 'difficulty': note['difficulty'], 'work': note['work'], 'minutes': note['minutes'], 'status': note['status'],
            'updated': note['updated'], 'summary': note['summary']}


def archive_size(root, source, notes, draft):
    """Сколько файлов в архиве курса. Список архива и суммы файлов обязаны совпадать с заметками, из которых собраны страницы."""
    path = root / '_build/course-sources.json'
    if draft:
        return None
    if not path.is_file():
        raise SetupError(f'нет списка архива {path}: сначала соберите архив (build-package.py --refresh)')
    listed = records(path, path=str, sha256=str)
    archived = {item['path']: item['sha256'] for item in listed if not item['path'].startswith('.obsidian/')}
    now = {n['path']: n['sha'] for n in notes}
    now.update({file.relative_to(source).as_posix(): file_sha(read(file)) for file in source.rglob('*.canvas')
                if not any(part.startswith('.') for part in file.relative_to(source).parts)})
    differ = sorted(p for p in archived.keys() | now.keys() if archived.get(p) != now.get(p))
    if differ:
        raise BuildError(f'заметки сайта и список архива расходятся: {", ".join(differ[:5])}. Соберите архив заново: build-package.py --refresh')
    return len(listed)


def count(pages, schemes):
    kinds = Counter(n['kind'] for n in pages)
    dates = [n['updated'] for n in pages if n['updated']]
    if not dates:
        raise BuildError('ни у одной заметки нет поля updated: дату редакции взять неоткуда')
    return {'modules': len({n['number'] for n in pages if n['kind'] == 'module'}), 'practices': kinds['practice'], 'labs': kinds['lab'],
            'terms': kinds['term'], 'tools': kinds['tool'], 'norms': kinds['norm'], 'sources': sum(n['kind'] == 'source' and bool(n['number']) for n in pages),
            'templates': kinds['template'], 'tickets': sum(n['kind'] == 'ticket' and bool(n['number']) for n in pages), 'pages': len(pages),
            'schemes': len(schemes.used), 'edition': max(dates)}


def remarks(pages):
    """Не останавливает сборку, но видно в отчёте: что стоит поправить в заметках."""
    out = []
    for note in pages:
        text = visible_text(note['soup'])
        for label, pattern in (('«ФСТЭК» без «России»', r'ФСТЭК(?!\s+России)'), ('длинное тире', '—'), ('стрелка', '[→⇒]'), ('адрес без ссылки', r'(?<!\S)https?://\S+')):
            found = re.search(pattern, text)
            if found:
                out.append(f'{note["path"]}: {label}: «{re.sub(chr(10), " ", text[max(0, found.start() - 25):found.end() + 25]).strip()}»')
        if note['kind'] in ('practice', 'lab'):
            missing = [name for name in ('difficulty', 'work', 'minutes') if not note[name]]
            if missing:
                out.append(f'{note["path"]}: нет полей {", ".join(missing)}')
        if note['group'] == REST:
            out.append(f'{note["path"]}: нет на карте раздела, попала в «{REST}»')
    return out


def compare(outputs, out):
    """Чем диск отличается от сборки: изменённые, недостающие и лишние файлы."""
    bad = []
    for name, text in outputs.items():
        file = out / name
        if not file.is_file():
            bad.append(f'нет файла {name}')
        elif read(file) != text:
            bad.append(f'отличается {name}')
    return bad + [f'лишняя страница library/{name}' for name in stale(outputs, out)]


def stale(outputs, out):
    return sorted(p.name for p in (out / 'library').glob('*.html') if f'library/{p.name}' not in outputs)


def main(argv=None):
    parser = argparse.ArgumentParser(description='Сборка справочника КАПО', epilog='Подробности – в начале файла.')
    parser.add_argument('--source', type=Path, help='папка с заметками (по умолчанию _build/course-source)')
    parser.add_argument('--root', type=Path, default=ROOT, help='папка сайта')
    parser.add_argument('--out', type=Path, help='куда писать (по умолчанию папка сайта)')
    parser.add_argument('--check', action='store_true', help='не писать, а сравнить с диском')
    parser.add_argument('--draft', action='store_true', help='черновик с заглушками вместо недостающих схем; только вместе с --out')
    args = parser.parse_args(argv)
    out = args.out or args.root
    if args.draft and (args.check or out.resolve() == args.root.resolve()):
        parser.error('--draft пишет только в отдельную папку: добавьте --out и уберите --check')
    try:
        outputs, report = build(args.source or args.root / '_build/course-source', args.root, args.draft)
        if args.check:
            bad = compare(outputs, out)
            print(f'сверено файлов {len(outputs)}, расхождений {len(bad)}', *bad[:40], sep='\n  ')
            return 1 if bad else 0
        for name, text in outputs.items():
            write(out / name, text)
        old = stale(outputs, out)
        for name in old:
            (out / 'library' / name).unlink()
    except BuildError as error:
        print(f'СБОРКА ОСТАНОВЛЕНА. {error}', file=sys.stderr)
        return 1
    except (SetupError, OSError) as error:
        print(f'СОБРАТЬ НЕ УДАЛОСЬ. {error}', file=sys.stderr)
        return 3
    print(f'страниц {report["pages"]} и указатель, внутренних ссылок {report["links"]}, схем {report["schemes"]}, '
          f'переадресаций {report["redirects"]}, удалено старых страниц {len(old)}, замечаний к заметкам {len(report["remarks"])}')
    for remark in report['remarks'][:200]:
        print('  ' + remark)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
