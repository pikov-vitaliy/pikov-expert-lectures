"""Проверки сборщиков справочника и архива: python -X utf8 test_build.py

Каждая проверка сборщика сначала должна сработать на испорченном образце. Образец – маленький сайт во временной папке:
по заметке на раздел, одна схема Mermaid и одна Canvas. Нужен node: поиск из library.js выполняется в нём.
"""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

from bs4 import BeautifulSoup

HERE = Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), HERE / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


library, package = load('build-library'), load('build-package')
SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><title>Схема</title><text>Граф</text></svg>'
MERMAID, CANVAS = 'flowchart TD\n  A --> B', '{"nodes":[]}'
M11 = '01 Курс/М11 Факты и решения в учёте состава/'
LONG = 'Достаточно длинное предложение, чтобы попасть в описание страницы.'


def note(title, body='', **meta):
    meta = {'updated': '2026-12-20', **meta}
    return '---\n' + ''.join(f'{k}: {v}\n' for k, v in meta.items()) + f'---\n\n# {title}\n\n{LONG}\n\n{body}\n'


def notes():
    return {
        'README.md': note('Начало', 'Редакция от 1 января 2020 года'),
        '00 Карты/Карта практик.md': note('Карта практик', '## Начальные\n\n- [[П02. Поля|П02]] и [[П01. Стенд]]\n- [[П01. Стенд]]\n\n## Прочие\n\n| Работа |\n|---|\n| [[03 Практикум/Лаборатория проверки состава\\|Лаборатория]] |'),
        '00 Карты/Оформление и расширения Obsidian.md': note('Оформление', '[[Нет такой заметки]]'),
        '00 Карты/Архитектура пайплайна.canvas': CANVAS,
        M11 + '00 Карта модуля.md': note('М11. Пересчёт', '## Ситуация\n\nТекст.\n\n## Дальше\n\nСм. [[Архитектура пайплайна.canvas|схему]].'),
        M11 + '04 Контрольные вопросы.md': note('М11. Контрольные вопросы. Пересчёт', '1. Вопрос?\n\n> [!success]- Разбор\n> Ответ **один**.\n>\n> - пункт'),
        '02 Справочник/Глоссарий/SBOM.md': note('SBOM – перечень компонентов', '## Термин\n\nСм. [[П01. Стенд]] и [[05 Нормативка/ГОСТ Р#Пункт 5.16|пункт]].\n\nОткрытие ёмкости: ёлка.'),
        '03 Практикум/Лаборатория проверки состава.md': note('Лаборатория проверки состава', '## Ход\n\n- [ ] первый шаг с `кодом`\n- [x] второй'),
        '03 Практикум/П01. Стенд.md': note('П01. Стенд', '## Что сдать\n\nОтчёт по [[SBOM]].\n\n## Что вы должны увидеть\n\nВывод.', difficulty=1, work='Python', minutes=30),
        '03 Практикум/П02. Поля.md': note('П02. Чтение полей', '## Критерий зачёта\n\nГотово.\n\n```mermaid\n' + MERMAID + '\n```', difficulty='средний', work='на бумаге', minutes=20),
        '04 Инструменты/Syft.md': note('Syft', 'Команда:\n```bash\nsyft [[не ссылка]] | jq "**"\n```\n\n<https://example.org/a_b>', category='sbom-gen'),
        '05 Нормативка/ГОСТ Р.md': note('ГОСТ Р', '## Пункт 5.16\n\nТекст.\n\n| Поле | Где |\n|---|---|\n| [[SBOM\\|опись]] | `a\\|b` |'),
        '06 C C++ legacy/Make.md': note('Сборка Make', '- раз\n  - два\n    - три'),
        '07 CodeScoring/Обзор.md': note('CodeScoring', status='historical'),
        '08 Шаблоны/Форма.md': note('Форма', process_area='risk'),
        '09 Источники/Внешние источники/SRC-001. Книга.md': note('SRC-001. Книга'),
        '10 Оценивание/Билет 01.md': note('Билет 01', f'## Разбор и критерии\n\nСм. [[{M11}00 Карта модуля]].'),
    }


LAB_PAGE = '00 Карты/Файлы практикума.md'
LAB_NOTE = note('Файлы практикума', '| Папка | Файлы |\n|---|---|\n| `lab` | `lab/run.sh`, `lab/b.sh` |')
# После первого блока в строке с границей стоят пробелы, ниже – текст и блок другого языка.
LAB_WORK = note('П01. Стенд', '```bash\nsyft .\n```  \n\nПояснение.\n\n```text\nsyft: вывод\n```\n\n```bash\necho два\n```')
LAB = [{'file': 'lab/run.sh', 'note': '03 Практикум/П01. Стенд.md', 'lang': 'bash', 'has': 'syft'}, {'file': 'lab/b.sh', 'note': '03 Практикум/П01. Стенд.md', 'lang': 'bash', 'has': 'два'}]

SETTINGS = ('app.json', 'appearance.json', 'community-plugins.json', 'core-plugins.json', 'graph.json', 'plugins/calendar/data.json', 'plugins/editing-toolbar/data.json',
            'plugins/homepage/data.json', 'plugins/make-md/data.json', 'plugins/notebook-navigator/data.json', 'plugins/obsidian-icon-folder/data.json',
            'plugins/obsidian-kanban/data.json', 'plugins/obsidian-minimal-settings/data.json', 'plugins/table-editor-obsidian/data.json',
            'themes/Blue Topaz Course/LICENSE', 'themes/Blue Topaz Course/README.md', 'themes/Blue Topaz Course/manifest.json', 'themes/Blue Topaz Course/theme.css')


class Site:
    def __init__(self, case, **changes):
        folder = tempfile.TemporaryDirectory()
        case.addCleanup(folder.cleanup)
        self.root = Path(folder.name) / 'site'                     # соседние файлы теста остаются в его же временной папке
        self.root.mkdir()
        self.source = self.root / '_build/course-source'
        self.notes = {**notes(), **changes.pop('notes', {})}
        for path, text in self.notes.items():
            if text is not None:
                self.put(f'_build/course-source/{path}', text)
        practice = '03 Практикум/П02. Поля.md'
        self.schemes = [{'path': practice, 'block': 0, 'text_sha': hashlib.sha256(MERMAID.encode()).hexdigest(), 'svg': 'assets/course-diagrams/a.svg', 'alt': 'От А к Б'},
                        {'path': '00 Карты/Архитектура пайплайна.canvas', 'block': 0, 'text_sha': hashlib.sha256(CANVAS.encode()).hexdigest(),
                         'svg': 'assets/course-diagrams/b.svg', 'alt': 'Приёмка', 'html': 'diagrams/big.html'}]
        self.put('_build/diagrams/schemes.json', json.dumps(self.schemes))
        for name in ('a', 'b'):
            self.put(f'assets/course-diagrams/{name}.svg', SVG)
        self.put('index.html', '<h1>КАПО</h1>' + ''.join(f'<p id="{i}"></p>' for i in ('course', 'practice', 'norms', 'downloads')))
        for name in ('diagrams/big.html', 'assets/theme.js', 'assets/library.js', 'assets/tokens.css', 'assets/library.css', 'downloads/sca-osa-course.zip', 'lesson/index.html'):
            self.put(name, ' ')
        for name in SETTINGS:
            self.put(f'_build/obsidian/{name}', '{}\n')
        for name in package.PUBLISHED[:-1]:
            self.put(f'downloads/{name}', name)
        self.put('_build/lab-files.json', json.dumps(LAB))
        self.put('_build/course-sources.json', json.dumps([{'path': p, 'sha256': hashlib.sha256(t.encode()).hexdigest()} for p, t in self.notes.items() if t is not None]))

    def put(self, path, text):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding='utf-8', newline='\n')

    def build(self, draft=False):
        outputs, report = library.build(self.source, self.root, draft)
        self.outputs, self.report = outputs, report
        self.index = {item['path']: item for item in json.loads(outputs['_build/library-index.json'])}
        return self

    def page(self, path):
        return BeautifulSoup(self.outputs['library/' + self.index[path]['href']], 'html.parser')


def run(module, *args):
    """Код выхода и вывод сборщика."""
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        try:
            code = module.main([str(a) for a in args])
        except SystemExit as stop:
            code = stop.code
    return code, out.getvalue()


class Stops(unittest.TestCase):
    """Испорченный образец останавливает сборку, и сообщение называет причину."""

    def stop(self, message, path=None, text=None, change=None, kind=library.BuildError):
        site = Site(self, notes={path: text} if path else {})
        if change:
            change(site)
        with self.assertRaises(kind) as caught:
            site.build()
        self.assertIn(message, str(caught.exception))
        return str(caught.exception)

    def test_healthy_sample_builds(self):
        site = Site(self).build()
        self.assertEqual(site.report['pages'], 14)          # 16 заметок без README и заметки об Obsidian; Canvas – не страница
        self.assertEqual(site.report['schemes'], 2)
        self.assertEqual(len([n for n in site.outputs if n.startswith('library/')]), 15)

    def test_links(self):
        tool = '04 Инструменты/Syft.md'
        self.assertIn('строка 9', self.stop('несуществующую заметку «Пропавшая»', tool, note('Syft', '[[Пропавшая]]')))
        self.stop('якоря «#нет-такого» нет', tool, note('Syft', '[[ГОСТ Р#Нет такого]]'))
        self.stop('заметку, которой нет на сайте', tool, note('Syft', '[[Оформление и расширения Obsidian]]'))
        self.stop('не экранирована', tool, note('Syft', '| а |\n|---|\n| [[SBOM|опись]] |'))
        self.stop('посреди другой', tool, note('Syft', '> [!note] Раз\n> текст\n> [!note] Два'))
        self.stop('несуществующую страницу', tool, note('Syft', '[файл](doc-нет.html)'))
        self.stop('негодный адрес https:///x', tool, note('Syft', '[файл](https:///x)'))
        self.stop('нет файла нет.pdf', tool, note('Syft', '[файл](../нет.pdf)'))
        self.stop('несуществующую страницу data:text/html', tool, note('Syft', '[файл](data:text/html,x)'))
        self.stop('несуществующую страницу javascript:alert', tool, note('Syft', '[файл](javascript:alert)'))

    def test_link_to_page_about_to_be_deleted(self):
        """Страница старой заметки ещё лежит на диске, но после сборки её не будет."""
        tool = '04 Инструменты/Syft.md'
        for address in ('../library/doc-aaaaaaaaaaaa.html', './doc-aaaaaaaaaaaa.html', '../assets/../library/doc-aaaaaaaaaaaa.html'):
            with self.subTest(address):
                self.stop('несуществующую страницу doc-aaaaaaaaaaaa.html', tool, note('Syft', f'[файл]({address})'), lambda s: s.put('library/doc-aaaaaaaaaaaa.html', '<h1>Старая</h1>'))
        self.stop('нет файла ../чужое.txt', tool, note('Syft', '[файл](../../чужое.txt)'), lambda s: (s.root.parent / 'чужое.txt').write_text('x'))
        # Адрес с косой чертой в начале браузер берёт от корня сайта, а не от папки страницы.
        self.stop('якоря «#s03» нет в index.html', tool, note('Syft', '[файл](/index.html#s03)'))
        self.stop('нет файла index.htm', tool, note('Syft', '[файл](/index.htm)'))
        self.assertEqual(Site(self, notes={tool: note('Syft', '[курс](/index.html#course)')}).build().page(tool).select_one('.text a')['href'], '/index.html#course')
        form = f'../library/doc-{library.page_id("08 Шаблоны/Форма.md")}.html#content'
        self.assertEqual(Site(self, notes={tool: note('Syft', f'[форма]({form})')}).build().page(tool).select_one('.text a')['href'], form)

    def test_row_numbers(self):
        """Ошибка указывает на ту же строку, что и редактор: ни длинный блок кода, ни код в две строки, ни врезка её не сдвигают."""
        before = 'Текст `в две\nстроки` дальше.\n\n```bash\n' + 'echo\n' * 9 + '```\n\n~~~\n~~~\n\n> ```\n> раз\n> ```\n\n```mermaid\n' + MERMAID + '\n```\n\n'
        practice = '03 Практикум/П02. Поля.md'
        for bad, message in (('[[Пропавшая]]', 'несуществующую заметку'), ('![а](b.png)', 'картинка'), ('Строка ^метка', 'метка блока'), ('^метка', 'метка блока'), ('> раз\n> [!note] два', 'посреди другой'),
                             ('```\nкод', 'не закрыт'), ('```dataview\nLIST\n```', 'dataview')):
            with self.subTest(bad):
                text = note('П02. Поля', before + bad)
                row = text[:text.rindex(bad)].count('\n') + 1 + bad.startswith('>')
                self.assertIn(f'{practice}, строка {row}: ', self.stop(message, practice, text))

    def test_ambiguous_name(self):
        def change(site):
            site.put('_build/course-source/02 Справочник/Глоссарий/Make.md', note('Термин Make'))
            site.put('_build/course-source/04 Инструменты/Syft.md', note('Syft', '[[Make]]'))
        self.stop('имя «Make» неоднозначно', change=change)

    def test_schemes(self):
        practice = '03 Практикум/П02. Поля.md'
        text = lambda code: note('П02. Чтение полей', f'```mermaid\n{code}\n```')
        self.stop('нарисована по другому тексту', practice, text('flowchart TD\n  A --> C'))
        self.stop('схемы нет в schemes.json', practice, text(MERMAID + '\n```\n\n```mermaid\nflowchart LR'))
        self.stop('нет файла assets/course-diagrams/a.svg', change=lambda s: (s.root / 'assets/course-diagrams/a.svg').unlink())
        self.stop('нет файла diagrams/big.html', change=lambda s: (s.root / 'diagrams/big.html').unlink())
        self.stop('ожидался SVG', change=lambda s: s.put('assets/course-diagrams/a.svg', '<html>'))
        for bad in ('<script></script><title>', '<foreignObject/><title>', '<g onclick="x()"/><title>', '<a href="x"/><title>', '<title ONLOAD="x()">'):
            with self.subTest(bad):
                self.stop('без сценариев, лишнее', change=lambda s, b=bad: s.put('assets/course-diagrams/a.svg', SVG.replace('<title>', b)))
        self.stop('объявление «<!»', change=lambda s: s.put('assets/course-diagrams/a.svg', '<!DOCTYPE svg [<!ENTITY a "b">]>' + SVG))
        self.stop('не разбирается', change=lambda s: s.put('assets/course-diagrams/a.svg', SVG[:-6]))
        self.stop('старая.svg', change=lambda s: s.put('assets/course-diagrams/старая.svg', SVG))
        self.stop('старые?', practice, note('П02. Чтение полей'))
        self.stop('нет описания', change=lambda s: s.put('_build/diagrams/schemes.json', json.dumps([{**x, 'alt': ' '} for x in s.schemes])))
        self.stop('нет списка схем', change=lambda s: (s.root / '_build/diagrams/schemes.json').unlink(), kind=library.SetupError)
        self.stop('нет схемы 00 Карты/Архитектура', '00 Карты/Архитектура пайплайна.canvas', None)

    def test_empty_and_unknown_section(self):
        self.stop('пустой раздел: 08 Шаблоны', '08 Шаблоны/Форма.md', None)
        self.stop('«11 Новое» сборщику неизвестен', '11 Новое/Х.md', note('Х'))

    def test_note_fields(self):
        practice = '03 Практикум/П01. Стенд.md'
        self.stop('difficulty «5»', practice, note('П01. Стенд', difficulty=5))
        self.stop('work «дома»', practice, note('П01. Стенд', work='дома'))
        self.stop('minutes «полчаса»', practice, note('П01. Стенд', minutes='полчаса'))
        self.stop('minutes «0»', practice, note('П01. Стенд', minutes=0))
        self.stop('updated «20.12.2026»', practice, note('П01. Стенд', updated='20.12.2026'))
        for day in ('2026-02-31', '2026-13-01', '20261220'):
            self.stop(f'updated «{day}»', practice, note('П01. Стенд', updated=f'"{day}"'))
        self.stop('поля в начале заметки не разбираются', practice, note('П01. Стенд', updated='2026-02-31'))
        self.stop('не разбираются как YAML', practice, '---\na: [\n---\n# П01. Стенд\n')
        self.stop('заголовков первого уровня 2', practice, note('П01. Стенд', '# Второй'))
        self.stop('заголовков первого уровня 0', practice, 'Текст')

    def test_unsupported_markup(self):
        for text, name in (('![[SBOM]]', 'врезка'), ('![а](b.png)', 'картинка'), ('![а][б]\n\n[б]: https://example.org/x.png', 'картинка'), ('![а]\n\n[а]: x.png', 'картинка'), ('текст KAPO0TTX', 'служебная метка'), ('%%скрыто%%', 'комментарий'), ('$$x$$', 'формула'), ('Раз[^1]', 'сноска'),
                           ('==ярко==', 'выделение'), ('Строка ^метка', 'метка блока'), ('<!-- а -->', 'комментарий'), ('```dataview\nLIST\n```', 'dataview'), ('```\nкод', 'не закрыт')):
            with self.subTest(text):
                self.stop(name, '08 Шаблоны/Форма.md', note('Форма', text))

    def test_traces_in_ready_text(self):
        """Проверка готовых страниц ловит разметку сама, даже если её пропустил разбор Markdown."""
        site = Site(self).build()
        name = 'library/' + site.index['08 Шаблоны/Форма.md']['href']
        for trace in ('[[SBOM]]', '![[SBOM]]', '- [ ] шаг', '```mermaid', '[!note]', '**жирно', 'слово](адрес', 'KAPO12HTMLX', '| а | б |', '## Заголовок'):
            with self.subTest(trace), self.assertRaisesRegex(library.BuildError, 'осталась разметка'):
                broken = {**site.outputs, name: site.outputs[name].replace(LONG, f'{LONG}\n{trace}\n', 2).replace('<div class="text">', f'<div class="text"><p>\n{trace}\n</p>')}
                library.check_pages(broken, site.root, library.load_notes(site.source), False)

    def test_page_count(self):
        site = Site(self).build()
        name = 'library/' + site.index['08 Шаблоны/Форма.md']['href']
        listed = library.load_notes(site.source)
        with self.assertRaisesRegex(library.BuildError, 'страниц 14, а заметок 16 за вычетом исключённых 2'):
            library.check_pages({k: v for k, v in site.outputs.items() if k != name}, site.root, listed, False)
        with self.assertRaisesRegex(library.BuildError, 'страниц 16, а заметок 16'):
            library.check_pages({**site.outputs, 'library/doc-лишняя.html': site.outputs[name]}, site.root, listed, False)

    def test_titles_ids_and_home(self):
        self.stop('одинаковое название вкладки', '04 Инструменты/Второй.md', note('Syft'))
        self.stop('нет файла lesson/index.html', change=lambda s: (s.root / 'lesson/index.html').unlink())
        self.stop('якоря «#norms» нет в index.html', change=lambda s: s.put('index.html', '<p id="course"></p><p id="practice"></p><p id="downloads"></p>'))
        site = Site(self).build()
        name = 'library/' + site.index['08 Шаблоны/Форма.md']['href']
        listed = library.load_notes(site.source)
        for extra, message in (('<i id="content"></i>', 'повторяется id'), ('<h1>Ещё</h1>', 'заголовков h1 2')):
            with self.assertRaisesRegex(library.BuildError, message):
                library.check_pages({**site.outputs, name: site.outputs[name].replace('<div class="text">', '<div class="text">' + extra)}, site.root, listed, False)

    def test_redirects(self):
        old, alive = 'doc-000000000000.html', library.page_id('08 Шаблоны/Форма.md')
        head = 'старый адрес;новый адрес\n'
        self.assertEqual(self.with_redirects(f'{head}{old};doc-{alive}.html\ndoc-111111111111.html;index.html\n').report['redirects'], 2)
        with self.assertRaisesRegex(library.BuildError, f'старый адрес {old} назван дважды, в строках 2 и 4'):
            self.with_redirects(f'{head}{old};doc-{alive}.html\n\n{old};index.html\n')
        for rows in ('старая.html;index.html\n', f'{old};doc-111111111111.html\n', f'doc-{alive}.html;index.html\n', f'{old}\n', ''):
            with self.subTest(rows), self.assertRaisesRegex(library.BuildError, 'redirects.csv'):
                self.with_redirects(head + rows)

    def test_pointer_notes(self):
        word = '02 Справочник/Глоссарий/'
        old, new = (library.page_id(word + n) for n in ('ведомость.md', 'SBOM.md'))
        extra = {word + 'ведомость.md': note('Ведомость', '[[SBOM]]', redirect='SBOM', aliases='[bill of materials]'),
                 '08 Шаблоны/Форма.md': note('Форма', '[[ведомость]] и [[ведомость#Термин|раздел]]'),
                 '06 C C++ legacy/Make.md': note('Сборка Make', '[[состав]]'), word + 'состав.md': note('Состав', redirect='SBOM#Термин')}
        rows = f'старый;новый\ndoc-{old}.html;doc-{new}.html\n'
        third = f'doc-{library.page_id(word + "состав.md")}.html;doc-{new}.html\n'

        def made(text, notes=extra):
            site = Site(self, notes=notes)
            if text:
                site.put('_build/redirects.csv', text)
            return site.build()
        site = made(rows + third)
        self.assertEqual((site.report['pages'], json.loads(site.outputs['_build/counts.json'])['terms']), (14, 1))   # указатель – не страница и не термин
        self.assertNotIn(f'library/doc-{old}.html', site.outputs)
        links = [(a.get_text(), a['href']) for a in site.page('08 Шаблоны/Форма.md').select('.text a')]
        self.assertEqual(links[0], ('SBOM – перечень компонентов', f'doc-{new}.html'))
        self.assertEqual(site.page('06 C C++ legacy/Make.md').select_one('.text a')['href'], f'doc-{new}.html#%D1%82%D0%B5%D1%80%D0%BC%D0%B8%D0%BD')
        words = json.loads(site.outputs['assets/search-index.json'])['words'].split()
        self.assertTrue({'ведомость', 'bill', 'состав'} <= set(words), 'имена указателя должны находиться поиском')
        for text, notes, message in ((rows, extra, 'не хватает строк'), ('', extra, 'заметок-указателей 2'), (rows + third.replace(new, library.page_id('08 Шаблоны/Форма.md')), extra, 'не хватает строк'),
                                     (rows + third, {**extra, word + 'состав.md': note('Состав', redirect='ведомость')}, 'ведёт на страницу, которой нет'),
                                     (rows + third, {**extra, word + 'состав.md': note('Состав', redirect='Пропавшая')}, 'Пропавшая'),
                                     (rows + third, {**extra, '06 C C++ legacy/Make.md': None, '06 C C++ legacy/M.md': note('М'), word + 'состав.md': note('Состав', redirect='SBOM#Нет такого')},
                                      'состав.md, поле redirect: якоря «#нет-такого» нет')):
            with self.subTest(message), self.assertRaisesRegex(library.BuildError, message):
                made(text, notes)
        with self.assertRaisesRegex(library.BuildError, 'ожидался список названий'):
            made('', {word + 'SBOM.md': note('SBOM', aliases='{а: б}')})

    def with_redirects(self, text):
        site = Site(self)
        site.put('_build/redirects.csv', text)
        return site.build()

    def test_hidden_canvas_is_ignored(self):
        """Удалённая в Obsidian схема остаётся в .trash: в архив она не входит и сборку не останавливает."""
        site = Site(self)
        site.put('_build/course-source/.trash/Черновик.canvas', CANVAS)
        self.assertEqual(site.build().report['pages'], 14)

    def test_scheme_link_type(self):
        self.stop('поле html – не строка', change=lambda s: s.put('_build/diagrams/schemes.json', json.dumps([{**s.schemes[0], 'html': True}, s.schemes[1]])), kind=library.SetupError)

    def test_archive_list(self):
        self.stop('список архива расходятся', change=lambda s: s.put('_build/course-sources.json', '[]'))
        for path in ('08 Шаблоны/Форма.md', '00 Карты/Архитектура пайплайна.canvas'):        # путь прежний, содержание другое
            with self.subTest(path):
                site = Site(self)
                listed = json.loads((site.root / '_build/course-sources.json').read_text(encoding='utf-8'))
                next(item for item in listed if item['path'] == path)['sha256'] = '0' * 64
                site.put('_build/course-sources.json', json.dumps(listed))
                with self.assertRaisesRegex(library.BuildError, f'расходятся: {re.escape(path)}. Соберите'):
                    site.build()
        self.stop('нет списка архива', change=lambda s: (s.root / '_build/course-sources.json').unlink(), kind=library.SetupError)

    def test_damaged_json(self):
        for name, message in (('_build/diagrams/schemes.json', 'text_sha'), ('_build/course-sources.json', 'sha256')):
            for text, said in (('[{"path"', 'испорчен JSON'), ('{}', 'ожидался список записей'), ('["а"]', 'запись 1: нет поля'), ('[{"path": "а", "block": 0, "svg": "а", "alt": "а"}]', f'запись 1: нет поля или негодное значение: {message}')):
                with self.subTest(name=name, text=text):
                    self.assertIn(name.rsplit('/')[-1], self.stop(said, change=lambda s, n=name, t=text: s.put(n, t), kind=library.SetupError))

    def test_unreadable(self):
        self.stop('не в UTF-8', change=lambda s: (s.source / '08 Шаблоны/Форма.md').write_bytes('# Форма'.encode('cp1251')), kind=library.SetupError)
        folder = lambda s: ((s.source / '08 Шаблоны/Форма.md').unlink(), (s.source / '08 Шаблоны/Форма.md').mkdir())
        self.stop('Форма.md: не читается', change=folder, kind=library.SetupError)

    def test_code_in_quote(self):
        """Знак врезки перед строкой кода стоит с пробелом и без него, отступ пункта списка в код не входит."""
        page = Site(self, notes={'04 Инструменты/Syft.md': note('Syft', '> ```\n>раз\n>  два\n>\n> > три\n> ```\n\n- пункт\n\n    ```\n    a\n      b\n    ```')}).build().page('04 Инструменты/Syft.md')
        self.assertEqual([p.get_text() for p in page.select('.code pre')], ['раз\n два\n\n> три', 'a\n  b'])


class Pages(unittest.TestCase):
    """Что видит читатель: ожидания записаны буквально."""

    @classmethod
    def setUpClass(cls):
        cls.holder = unittest.TestCase()
        cls.site = Site(cls.holder).build()
        cls.addClassCleanup(cls.holder.doCleanups)

    def text(self, path):
        return self.site.page(path).select_one('.text')

    def test_addresses_and_index(self):
        item = self.site.index['03 Практикум/П01. Стенд.md']
        self.assertEqual(item['href'], 'doc-' + hashlib.sha256('03 Практикум/П01. Стенд.md'.encode()).hexdigest()[:12] + '.html')
        self.assertEqual({k: item[k] for k in ('title', 'section', 'group', 'kind', 'number', 'difficulty', 'work', 'minutes', 'status', 'updated', 'summary')},
                         {'title': 'П01. Стенд', 'section': '03 Практикум', 'group': 'Начальные', 'kind': 'practice', 'number': 'П01', 'difficulty': 1,
                          'work': 'Python', 'minutes': 30, 'status': None, 'updated': '2026-12-20', 'summary': LONG})
        self.assertEqual(self.site.index['03 Практикум/П02. Поля.md']['difficulty'], 2)
        self.assertIn('"title": "П01. Стенд"', self.site.outputs['_build/library-index.json'])
        self.assertEqual([self.site.index[p]['kind'] for p in ('00 Карты/Карта практик.md', '02 Справочник/Глоссарий/SBOM.md', '03 Практикум/Лаборатория проверки состава.md', '10 Оценивание/Билет 01.md')],
                         ['map', 'term', 'lab', 'ticket'])

    def test_counts(self):
        self.assertEqual(json.loads(self.site.outputs['_build/counts.json']),
                         {'modules': 1, 'practices': 2, 'labs': 1, 'terms': 1, 'tools': 1, 'norms': 1, 'sources': 1, 'templates': 1, 'tickets': 1,
                          'pages': 14, 'schemes': 2, 'edition': '2026-12-20', 'archive_files': 17})

    def test_callout_and_checkboxes(self):
        details = self.text(M11 + '04 Контрольные вопросы.md').find('details')
        self.assertEqual(details['class'], ['callout', 'success'])
        self.assertEqual([details.summary.get_text(), details.p.decode_contents(), details.li.get_text()], ['Разбор', 'Ответ <strong>один</strong>.', 'пункт'])
        self.assertIsNone(self.text(M11 + '04 Контрольные вопросы.md').find('blockquote'))
        boxes = self.text('03 Практикум/Лаборатория проверки состава.md').select('li.check label')
        self.assertEqual([b.get_text() for b in boxes], ['первый шаг с кодом', 'второй'])
        self.assertEqual([b.input.has_attr('checked') for b in boxes], [False, True])

    def test_link_labels(self):
        links = {a.get_text(): a['href'] for a in self.text('02 Справочник/Глоссарий/SBOM.md').find_all('a')}
        self.assertEqual(links, {'П01. Стенд': self.site.index['03 Практикум/П01. Стенд.md']['href'], 'пункт': self.site.index['05 Нормативка/ГОСТ Р.md']['href'] + '#%D0%BF%D1%83%D0%BD%D0%BA%D1%82-516'})
        cell = self.text('05 Нормативка/ГОСТ Р.md').find('tbody')
        self.assertEqual([cell.a.get_text(), cell.code.get_text()], ['опись', 'a|b'])
        self.assertEqual(cell.find_parent('div', class_='table-wrap')['aria-label'], 'Таблица: Пункт 5.16')

    def test_code_and_addresses(self):
        page = self.text('04 Инструменты/Syft.md')
        self.assertEqual(page.pre.get_text(), 'syft [[не ссылка]] | jq "**"')
        self.assertEqual([page.a['href'], page.a.get_text(), page.a['rel']], ['https://example.org/a_b', 'example.org/a_b', ['noopener', 'noreferrer']])

    def test_note_text_never_becomes_markup(self):
        """Кавычки, теги и обработчики из заметки остаются текстом, где бы они ни стояли."""
        tool, evil = '04 Инструменты/Syft.md', 'x" onmouseover="alert(1)" y="\'><img src=x onerror=alert(1)><script>alert(1)</script>'
        body = (f'[подсказка](https://example.org/ "до `{evil}` после")\n\n[адрес](https://example.org/`{evil.replace(" ", "")}`)\n\n[метка `{evil}`](https://example.org/)\n\n[[SBOM|вики `{evil}` {evil}]]\n\n'
                f'## Раздел {evil} и `{evil}`\n\n{evil}\n\n> [!note]- Врезка {evil} и `{evil}`\n> `{evil}`\n\n- [ ] `{evil}` {evil}\n\n| {evil} | `{evil}` |\n|---|---|\n| {evil} | `{evil}` |\n\n'
                f'```{evil}\n{evil}\n```\n\n<https://example.org/?q="onclick="x>\n\n&lt;b onclick=x&gt;')
        chart = note('Карта практик', f'## Группа {evil}\n\n- [[П01. Стенд]]')
        site = Site(self, notes={tool: note(f'Syft {evil}', body, aliases=json.dumps([evil])), '00 Карты/Карта практик.md': chart}).build()
        page = site.page(tool)
        text = page.select_one('.text')
        self.assertEqual(text.find('a', string='подсказка').attrs, {'href': 'https://example.org/', 'title': f'до {evil} после', 'class': ['ext'], 'target': '_blank', 'rel': ['noopener', 'noreferrer']})
        self.assertEqual([c.get_text() for c in text.select('a code, h2 code, summary code, li code, td code')], [evil] * 6)
        self.assertEqual([text.pre.get_text(), text.select_one('.code-head').get_text()], [evil, evil])
        self.assertEqual(page.h1.get_text(), f'Syft {evil}')
        seen = 0
        clean = BeautifulSoup(Site(self).build().outputs['library/index.html'], 'html.parser')
        for name, html in site.outputs.items():
            if name.startswith('library/'):
                soup = BeautifulSoup(html, 'html.parser')
                seen += evil in soup.get_text()
                self.assertEqual([t.name for t in soup.find_all(True) if any(a.startswith('on') or a in ('y', 'src') for a in t.attrs)], [t.name for t in clean.find_all(src=True)], name)
                self.assertEqual(len(soup.find_all('script')), len(clean.find_all('script')), name)
        self.assertGreater(seen, 3)

    def test_only_markdown_tags_pass(self):
        """Второй рубеж: если разбор Markdown всё же отдаст чужой тег или атрибут, страница не соберётся."""
        real = library.markdown.markdown
        self.addCleanup(setattr, library.markdown, 'markdown', real)
        for extra, message in (('<iframe></iframe>', 'тег iframe'), ('<p onclick="x">а</p>', "полями ['onclick']"), ('<img alt="а">', 'картинка на сайте не выводится')):
            with self.subTest(extra), self.assertRaisesRegex(library.BuildError, re.escape(message)):
                library.markdown.markdown = lambda text, **kw: real(text, **kw) + extra
                Site(self).build()

    def test_link_finds_its_own_heading(self):
        tool, form = '04 Инструменты/Syft.md', '08 Шаблоны/Форма.md'
        site = Site(self, notes={form: note('Форма', '## C\n\n## C++\n\n## Сборка `make`\n\n[[#C++]]'), tool: note('Syft', '[[Форма#C]] [[Форма#C++]] [[Форма#сборка MAKE]] [[Форма#C++|`x`]]')}).build()
        href = site.index[form]['href']
        self.assertEqual([h['id'] for h in site.page(form).select('.text h2')], ['c', 'c_1', 'сборка-make'])
        self.assertEqual([a['href'] for a in site.page(tool).select('.text a')], [f'{href}#c', f'{href}#c_1', f'{href}#%D1%81%D0%B1%D0%BE%D1%80%D0%BA%D0%B0-make', f'{href}#c_1'])
        self.assertEqual(site.page(form).select_one('.text a')['href'], '#c_1')
        self.assertNotIn('data-part', site.outputs[f'library/{site.index[tool]["href"]}'])
        for heads, part in (('## Итог\n\n## Итог', 'Итог'), ('## C#\n\n## C++', 'c')):
            with self.subTest(part), self.assertRaisesRegex(library.BuildError, f'Syft.md, строка 9: разделов «{part}» на странице {form} – 2, ссылка неоднозначна'):
                Site(self, notes={form: note('Форма', heads), tool: note('Syft', f'[[Форма#{part}]]')}).build()

    def test_file_name_in_backlinks(self):
        site = Site(self, notes={'01 Курс/М12 Тема/01 Вопрос & <ответ>.md'.replace('<', '&lt;').replace('>', '&gt;'): note('М12. Состав', '[[SBOM]]')}).build()
        self.assertIn('Состав · вопрос & &lt;ответ&gt;', [s.get_text() for s in site.page('02 Справочник/Глоссарий/SBOM.md').select('.used li a span:not(.no)')])

    def test_list_and_table_right_after_text(self):
        form = '08 Шаблоны/Форма.md'
        body = Site(self, notes={form: note('Форма', 'Проверьте:\n- раз\n- два\n\nПоля:\n| а | б |\n|---|---|\n| 1 | 2 |\n\n> Во врезке:\n> 1. шаг')}).build().page(form).select_one('.text')
        self.assertEqual([li.get_text() for li in body.find_all('li')], ['раз', 'два', 'шаг'])
        self.assertEqual([td.get_text() for td in body.find_all('td')], ['1', '2'])

    def test_facts_and_summary(self):
        facts = self.site.page('03 Практикум/П01. Стенд.md').select_one('.facts')
        self.assertEqual([x.get_text() for x in facts.find_all(['a', 'span'], recursive=False)], ['Практикум', '●○○Сложность базовая', 'Нужен Python 3', '30 минут', 'Обновлено 20 декабря 2026 года'])
        form = '08 Шаблоны/Форма.md'
        for text, want in (('а' * 39, 'Форма'), ('а' * 40, 'а' * 40), ('Длинное вступление, которое ведёт к списку:', 'Форма'), ('> Учебная форма. Роли и сроки в примерах условные.', 'Форма'),
                           ('<https://example.org/> · Страница проекта, организации или продукта', 'Форма'), ('Слово. ' * 40, 'Слово. ' * 31 + 'Слово.'),
                           (('длинное' + ' слово' * 60), 'длинное' + ' слово' * 35 + '…')):
            site = Site(self, notes={form: note('Форма', text).replace(LONG, '')}).build()
            self.assertEqual(site.index[form]['summary'], want)

        self.assertEqual([x.get_text() for x in self.site.page(M11 + '04 Контрольные вопросы.md').select('.facts .tag')], ['Курс', 'Контрольные вопросы'])

    def test_groups_follow_the_map(self):
        chart = note('Оглавление', '## Разборы\n\n- [[Статья]] и [[SBOM]]\n\n## Кому\n\n| Что |\n|---|\n| [[SBOM]] |\n| [[Ёж]] |\n\n### По-русски\n\n#### П\n\n[[SBOM]] · [[ППК]]\n\n#### S\n\n[[SBOM]]')
        word = '02 Справочник/Глоссарий/'
        extra = {'02 Справочник/Оглавление справочника.md': chart, '02 Справочник/Статья.md': note('Статья'), '02 Справочник/Вступление.md': note('Вступление'), word + 'Ёж.md': note('Ёж'),
                 word + 'ППК.md': note('ППК'), word + 'plan.md': note('План'), word + 'qa.md': note('QA')}
        site = Site(self, notes=extra).build()
        self.assertEqual([(p.rsplit('/', 1)[1][:-3], i['group']) for p, i in site.index.items() if p.startswith('02 ')],
                         [('Вступление', 'Начало раздела'), ('Оглавление справочника', 'Начало раздела'), ('Статья', 'Разборы'), ('Ёж', 'Кому'), ('SBOM', 'П'), ('plan', 'П'), ('ППК', 'П'), ('qa', 'Остальное')])
        self.assertIn('02 Справочник/Глоссарий/qa.md: нет на карте раздела, попала в «Остальное»', site.report['remarks'])

    def test_words_agree_with_numbers(self):
        self.assertEqual([library.plural(n, 'минута', 'минуты', 'минут') for n in (1, 2, 5, 11, 12, 21, 22, 25, 111)],
                         ['минута', 'минуты', 'минут', 'минут', 'минут', 'минута', 'минуты', 'минут', 'минут'])

    def test_number_sign_keeps_its_number(self):
        form = '08 Шаблоны/Форма.md'
        text = Site(self, notes={form: note('Форма', 'Приказ № 240, номер № не задан, `№ 5`.')}).build().page(form).select_one('.text').get_text()
        self.assertIn('Приказ №\u00a0240, номер № не задан, № 5.', text)

    def test_nested_lists(self):
        self.assertEqual(self.text('06 C C++ legacy/Make.md').select_one('ul ul ul li').get_text(), 'три')

    def test_schemes_on_page(self):
        figure = self.text('03 Практикум/П02. Поля.md').figure
        self.assertEqual([figure.select_one('.sheet-text').get_text(), figure.a['href'], figure.svg.title.get_text()], ['От А к Б', '../assets/course-diagrams/a.svg', 'Схема'])
        module = self.text(M11 + '00 Карта модуля.md')
        self.assertEqual([module.figure['id'], module.figure.a['href']], ['схема-приёмки', '../diagrams/big.html'])
        self.assertEqual(module.find('a', string='схему')['href'], '#схема-приёмки')

    def test_hints_name_real_sections(self):
        hint = lambda path: getattr(self.site.page(path).select_one('.hint'), 'text', None)
        self.assertEqual(hint('03 Практикум/П01. Стенд.md'), 'Занимаетесь сами? Работа выполнена, если готово всё из раздела «Что сдать». Вывод команд сверьте с разделом «Что вы должны увидеть».')
        self.assertEqual(hint('03 Практикум/П02. Поля.md'), 'Занимаетесь сами? Работа выполнена, если результат отвечает разделу «Критерий зачёта».')
        self.assertIsNone(hint('03 Практикум/Лаборатория проверки состава.md'))
        self.assertEqual(hint(M11 + '04 Контрольные вопросы.md'), 'Сначала ответьте письменно, потом раскройте разбор. Похожая задача с разбором – в билете 01, раздел «Разбор и критерии».')

    def test_hints_without_folded_answers(self):
        questions = M11 + '04 Контрольные вопросы.md'
        for body, want in (('## Ориентиры для самопроверки\n\nТекст.', 'потом читайте раздел «Ориентиры для самопроверки».'), ('1. Вопрос?', 'Готовых ответов на все вопросы здесь нет, сверяйтесь с конспектом модуля.')):
            site = Site(self, notes={questions: note('М11. Контрольные вопросы', body)}).build()
            self.assertIn(want, site.page(questions).select_one('.hint').get_text())

    def test_historical_notice(self):
        self.assertIn('Историческая карточка', self.site.page('07 CodeScoring/Обзор.md').select_one('.notice').get_text())
        self.assertIsNone(self.site.page('04 Инструменты/Syft.md').select_one('.notice'))

    def test_order_and_backlinks(self):
        first, second = (self.site.page(f'03 Практикум/{n}.md') for n in ('П01. Стенд', 'П02. Поля'))
        self.assertEqual([a.span.get_text() for a in first.select('.pager a')], ['Лаборатория проверки состава', 'П02. Чтение полей'])
        self.assertEqual([a.span.get_text() for a in second.select('.pager a')], ['П01. Стенд'])
        used = self.site.page('02 Справочник/Глоссарий/SBOM.md').select('.used li a')
        self.assertEqual([a.small.get_text() for a in used], ['Практика', 'Нормативка'])
        site = Site(self, notes={M11 + '04 Контрольные вопросы.md': note('М11. Контрольные вопросы', '[[00 Карта модуля]]'), '08 Шаблоны/Форма.md': note('Форма', f'[[{M11}00 Карта модуля]]')}).build()
        self.assertEqual([s.get_text() for s in site.page(M11 + '00 Карта модуля.md').select('.used li a span:not(.no)')], ['Форма', 'Билет 01'])   # страницы своего модуля и так рядом
        plans = {f'01 Курс/М12 Тема/{n}.md': note(t, '[[SBOM]]') for n, t in (('01 Конспект', 'М12. Состав'), ('03 Практическая работа', 'М12. Практическая работа. Состав'))}
        used = Site(self, notes=plans).build().page('02 Справочник/Глоссарий/SBOM.md').select('.used li a span:not(.no)')
        self.assertEqual([s.get_text() for s in used][1:3], ['Состав · конспект', 'Практическая работа. Состав'])
        many = {f'04 Инструменты/Т{i}.md': note(f'Т{i}', '[[SBOM]]') for i in range(9)}
        used = Site(self, notes=many).build().page('02 Справочник/Глоссарий/SBOM.md').select('.used li a')
        self.assertEqual([a.small.get_text() for a in used], ['Практика'] + ['Инструмент'] * 7)
        self.assertIsNone(self.site.page('09 Источники/Внешние источники/SRC-001. Книга.md').select_one('.used'))

    def test_teacher_module_and_plans(self):
        extra = {f'01 Курс/{m} Тема/{n}.md': note(f'{m}. {n}', '## Если занимаетесь самостоятельно\n\nТекст.' if m == 'М16' else '')
                 for m in ('М14', 'М15', 'М16') for n in ('00 Карта модуля', '02 План занятия')}
        extra['10 Оценивание/Итоговый проект.md'] = note('Итоговый проект')
        site = Site(self, notes=extra).build()
        pager = lambda m, n: [a.span.get_text() for a in site.page(f'01 Курс/{m} Тема/{n}.md').select('.pager a')]
        self.assertEqual(pager('М14', '02 План занятия')[1], 'М16. Карта модуля')         # модуль преподавателя в цепочку не входит
        self.assertEqual(pager('М15', '00 Карта модуля'), ['М15. План занятия'])
        self.assertEqual(pager('М15', '02 План занятия'), ['М15. Карта модуля'])
        self.assertEqual(pager('М16', '02 План занятия')[1], 'Итоговый проект')
        plan = {m: site.page(f'01 Курс/{m} Тема/02 План занятия.md') for m in ('М14', 'М15', 'М16')}
        self.assertEqual([[x.get_text() for x in plan[m].select('.facts .tag')][-1] for m in plan], ['Преподавателю'] * 3)
        self.assertEqual([p.select_one('.hint') and p.select_one('.hint').get_text().split('? ')[-1] for p in plan.values()],
                         ['Эту страницу можно пропустить.', None, 'Вам нужен раздел «Если занимаетесь самостоятельно».'])
        self.assertEqual(plan['М14'].select_one('.menu [aria-current=page] small').get_text(), 'преподавателю')
        self.assertNotIn('Преподавателю', site.page('01 Курс/М14 Тема/00 Карта модуля.md').select_one('.facts').get_text())
        groups = [g.get_text() for g in plan['М14'].select('.menu .grp')]
        self.assertEqual((groups[-1], sum('Преподавателю' in g for g in groups)), ('Преподавателю. М15. 00 Карта модуля', 1))

    def test_source_map_reads_as_one_page(self):
        card = '09 Источники/Внешние источники/SRC-001. Книга.md'
        extra = {library.SOURCE_MAP: note('Карта источников', '- [[SRC-001. Книга|Книга]]\n- [[SRC-001. Книга]] и [[SRC-002. Сайт]]\n- [[SBOM]]'),
                 card: note('SRC-001. Книга', '[Книга](https://example.org/a)\n\n[[SBOM]]\n\n- пункт списка\n\n> врезка\n\nТретий абзац.\n\n## Раздел\n\nНет.').replace(LONG + '\n\n', ''),
                 '09 Источники/Внешние источники/SRC-002. Сайт.md': note('SRC-002. Сайт')}
        items = Site(self, notes=extra).build().page(library.SOURCE_MAP).select('.text li')
        self.assertEqual([[p.get_text() for p in li.select('.src p')] for li in items], [['Книга', 'Третий абзац.'], [], []])
        self.assertEqual(items[0].select_one('.src a')['href'], 'https://example.org/a')
        with self.assertRaisesRegex(library.BuildError, 'нет ни адреса, ни описания'):
            Site(self, notes={**extra, card: note('SRC-001. Книга', '').replace(LONG, '## Раздел\n\nТекст.')}).build()

    def test_menu_and_head(self):
        page = self.site.page('03 Практикум/П01. Стенд.md')
        self.assertEqual(len(page.select('.menu .sec')), 11)
        self.assertEqual([x.get_text() for x in page.select('.crumbs a, .crumbs span')], ['Разделы', 'Справочник', 'Практикум', 'Начальные'])
        self.assertEqual([a.get_text() for a in page.select('.menu [aria-current=page]')], ['П01Стенд'])
        self.assertEqual([li['data-done'] for li in page.select('.menu li[data-done]')], ['П02', 'П01', 'lab'])
        module = self.site.page(M11 + '04 Контрольные вопросы.md')
        self.assertEqual([(li['data-done'], li.get_text()) for li in module.select('.menu li[data-done]')], [('М11', 'Карта модуля')])
        self.assertEqual(page.title.get_text(), 'П01. Стенд · Справочник КАПО')
        self.assertEqual(page.find('link', rel='canonical')['href'], 'https://kapo.pikov.expert/library/' + self.site.index['03 Практикум/П01. Стенд.md']['href'])
        self.assertEqual(page.select_one('a.brand-back')['href'], 'https://pikov.expert/ru/')
        self.assertNotIn('onclick', str(page))
        self.assertIn('Редакция от 20 декабря 2026 года', page.footer.get_text())

    def test_full_list_without_scripts(self):
        page = BeautifulSoup(self.site.outputs['library/index.html'], 'html.parser')
        self.assertEqual({a['href'] for a in page.select('.spec a')}, {i['href'] for i in self.site.index.values()})
        self.assertEqual(sum(int(s.get_text()) for s in page.select('.spec-count')), len(self.site.index))

    def test_large_section_folds(self):
        many = {f'02 Справочник/Глоссарий/A{i:03}.md': note(f'A{i:03}') for i in range(75)}
        chart = {'02 Справочник/Оглавление справочника.md': note('Оглавление', '## A\n\n' + '\n'.join(f'- [[A{i:03}]]' for i in range(75)) + '\n\n## S\n\n- [[SBOM]]')}
        page = Site(self, notes={**many, **chart}).build().page('02 Справочник/Глоссарий/SBOM.md')
        self.assertEqual([li.get_text() for li in page.select('.menu li.grp')], ['Латиницей'])
        self.assertEqual([x.get_text() for x in page.select('.crumbs a, .crumbs span')], ['Разделы', 'Справочник', 'Термины и разборы'])
        self.assertEqual([len(page.select('.menu .tree ul a')), [a.get_text() for a in page.select('.menu .grp-link')]], [1, ['Начало раздела', 'A']])

    def test_remarks(self):
        site = Site(self, notes={'08 Шаблоны/Форма.md': note('Форма', 'Приказ ФСТЭК и ФСТЭК России — да. Адрес https://example.org тут.', process_area='risk')}).build()
        found = [r for r in site.report['remarks'] if 'Форма' in r]
        self.assertEqual([r.split(': ')[1] for r in found], ['«ФСТЭК» без «России»', 'длинное тире', 'адрес без ссылки'])


class Search(unittest.TestCase):
    """Поиск из assets/library.js на указателе, который построил сборщик."""

    def test_damaged_index_is_refused(self):
        """Повреждённый указатель – это отказ поиска, а не пустая или чужая выдача."""
        good = json.loads(Site(self).build().outputs['assets/search-index.json'])
        lists = good['lists'].split(' ')

        def broken(**changes):
            return {**good, **changes}

        def doc(place, value):
            return broken(docs=[[*good['docs'][0][:place], value, *good['docs'][0][place + 1:]], *good['docs'][1:]])

        def first(codes):
            return broken(lists=' '.join([codes, *lists[1:]]))
        cases = {'целый': good, 'не тот знак': first('?'), 'пустой код': first(''), 'номер вне списка': first('zz'), 'номер сразу за списком': first('0123456789abcdefghijklmnopqrstuvwxyz'[2 * len(good['docs'])]), 'страница дважды': first('2.0'), 'та же страница с отметкой': first('2.1'), 'слишком длинный код': first('100000000'),
                 'слов меньше': broken(words=good['words'].rsplit(' ', 1)[0]), 'слова не по порядку': broken(words=' '.join(reversed(good['words'].split(' ')))), 'нет страниц': broken(docs=[]),
                 'первое слово с пробелом': broken(words=' ' + good['words'][good['words'].index(' ') + 1:]), 'первое слово с прописной': broken(words=good['words'][0] + 'Я' + good['words'][1:]),
                 'поля переставлены': broken(fields=good['fields'][::-1]), 'негодный адрес': doc(0, '../x'), 'пустое название': doc(1, ''), 'число вместо строки': doc(9, 5), 'незнакомый вид': doc(4, 'чужой'),
                 'незнакомый раздел': doc(3, '77'), 'не хватает поля': broken(docs=[good['docs'][0][:-1], *good['docs'][1:]])}
        site = Site(self)
        site.put('cases.json', json.dumps(list(cases.values())))
        done = self.node('const out=JSON.parse(fs.readFileSync(data,"utf8")).map(c=>{try{w.kapoSearch.prepare(c);return "принят"}catch(e){return e.message}});process.stdout.write(JSON.stringify(out))', site.root / 'cases.json')
        self.assertEqual(dict(zip(cases, json.loads(done))), {name: 'принят' if name == 'целый' else 'указатель поиска повреждён' for name in cases})

    def node(self, script, *args):
        """Выполняет script в Node рядом с library.js; w – его window, data – первый аргумент."""
        start = ('const fs=require("fs"),vm=require("vm");const [,code,data,asked]=process.argv;const w={};'
                 'vm.runInNewContext(fs.readFileSync(code,"utf8"),{window:w,document:{currentScript:{src:"https://x/assets/library.js"},readyState:"loading",addEventListener(){}},'
                 'URL,location:{href:"https://x/"},addEventListener(){},setTimeout});')
        done = subprocess.run(['node', '-e', start + script, str(HERE.parent / 'assets/library.js'), *map(str, args)], capture_output=True, text=True, encoding='utf-8', timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        return done.stdout

    def ask(self, *queries):
        site = Site(self).build()
        site.put('search.json', site.outputs['assets/search-index.json'])
        found = self.node('const index=w.kapoSearch.prepare(JSON.parse(fs.readFileSync(data,"utf8")));process.stdout.write(JSON.stringify(JSON.parse(asked).map(q=>index.find(q).map(h=>h.doc.id))))',
                          site.root / 'search.json', json.dumps(queries))
        names = {item['href'][4:16]: path.rsplit('/', 1)[1][:-3] for path, item in site.index.items()}
        return [[names[i] for i in ids] for ids in json.loads(found)]

    def test_words(self):
        upper, lower, cyrillic, beginning, yo, both, nothing, empty, sign = self.ask('SBOM', 'sbom', 'сбом', 'переч комп', 'ЕЛКА', 'syft example.org', 'цветочек', '', '???')
        self.assertEqual(upper[0], 'SBOM')
        self.assertEqual(upper, lower)
        self.assertEqual(set(cyrillic), set(upper))
        self.assertEqual(beginning, ['SBOM', 'П01. Стенд'])      # на стенде ссылка на SBOM подписана его полным названием
        self.assertEqual(yo, ['SBOM'])
        self.assertEqual(both, ['Syft'])
        self.assertEqual([nothing, len(empty), sign], [[], 14, []])

    def test_numbers_and_endings(self):
        number, clause, ending, form = self.ask('п01', '5.16', 'стендами', 'формы')
        self.assertEqual(form, ['Форма'])
        self.assertEqual(self.ask('стенд')[0][:2], ['П01. Стенд', 'SBOM'])                # название важнее ссылки в тексте
        self.assertEqual(number[0], 'П01. Стенд')
        self.assertEqual(clause, ['ГОСТ Р'])
        self.assertEqual(ending, [])

    def test_frequent_words_are_marked(self):
        words = {'title': 'Имя', 'name': 'Имя', 'id': 'x', 'number': None, 'heads': [], 'sec': '08', 'kind': 'template', 'group': '', 'difficulty': None, 'work': None, 'minutes': None, 'summary': '', 'part': None, 'aliases': []}
        index = library.search_index([{**words, 'text': 'да да да да'}, {**words, 'text': 'да да да да да'}])
        self.assertEqual(dict(zip(index['words'].split(), index['lists'].split())), {'да': '0.3', 'имя': '1.2'})

    def test_tokens(self):
        self.assertEqual(dict(library.tokens('CVE-2021-1 и Ёж, C++ ' + 'a' * 32)), {'cve-2021-1': 1, 'cve': 1, '2021': 1, 'и': 1, 'еж': 1, 'c++': 1})


class Command(unittest.TestCase):
    """Запись на диск, сверка и коды выхода."""

    def test_write_check_and_cleanup(self):
        site = Site(self)
        site.put('library/doc-aaaaaaaaaaaa.html', 'старая страница')
        code, text = run(library, '--root', site.root)
        self.assertEqual((code, 'удалено старых страниц 1' in text, '  04 Инструменты/Syft.md' in text, '  03 Практикум/Лаборатория проверки состава.md: нет полей difficulty, work, minutes' in text), (0, True, False, True))
        self.assertFalse((site.root / 'library/doc-aaaaaaaaaaaa.html').exists())
        self.assertEqual(list(site.root.rglob('*.tmp')), [])
        self.assertEqual(run(library, '--root', site.root, '--check'), (0, 'сверено файлов 19, расхождений 0\n'))
        site.put('library/doc-aaaaaaaaaaaa.html', 'лишняя')
        site.put('library/index.html', 'правка руками')
        (site.root / '_build/counts.json').unlink()
        code, text = run(library, '--root', site.root, '--check')
        self.assertEqual(code, 1)
        for line in ('расхождений 3', 'лишняя страница library/doc-aaaaaaaaaaaa.html', 'отличается library/index.html', 'нет файла _build/counts.json'):
            self.assertIn(line, text)
        self.assertEqual((site.root / 'library/index.html').read_text(encoding='utf-8'), 'правка руками')

    def test_failure_leaves_site_untouched(self):
        site = Site(self, notes={'08 Шаблоны/Форма.md': note('Форма', '[[Пропавшая]]')})
        site.put('library/doc-aaaaaaaaaaaa.html', 'живая')
        code, text = run(library, '--root', site.root)
        self.assertEqual(code, 1)
        self.assertIn('Пропавшая', text)
        self.assertEqual([p.name for p in (site.root / 'library').iterdir()], ['doc-aaaaaaaaaaaa.html'])

    def test_codes(self):
        site = Site(self)
        for name in ('build-library.py', 'build-package.py'):
            self.assertEqual(subprocess.run([sys.executable, '-X', 'utf8', str(HERE / name), '--root', str(site.root / 'нет')], capture_output=True, timeout=60).returncode, 3)
        self.assertEqual(run(library, '--root', site.root, '--source', site.root / 'нет')[0], 3)
        self.assertEqual(run(library, '--root', site.root, '--draft')[0], 2)
        self.assertEqual(run(library, '--root', site.root, '--draft', '--check', '--out', site.root / 'x')[0], 2)

    def test_missing_package_is_named(self):
        """Без пакета Python – код 3 и совет, а не код 1: -S не подключает установленные пакеты."""
        done = subprocess.run([sys.executable, '-S', '-X', 'utf8', str(HERE / 'build-library.py'), '--check'], capture_output=True, encoding='utf-8', timeout=60)
        self.assertEqual(done.returncode, 3, done.stderr)
        self.assertIn("No module named 'markdown'", done.stderr)
        self.assertIn('pip install -r requirements.txt', done.stderr)
        self.assertNotIn('Traceback', done.stderr)

    def test_browser_checks_run_in_ci(self):
        """Проверки в браузере входят в CI, а версия Playwright там общая: иначе Chromium скачивается дважды."""
        repository = HERE.parents[1]
        flow = (repository / '.github/workflows/site-checks.yml').read_text(encoding='utf-8')
        for name in ('test_build.py', 'test_ui.py', 'test_home.py'):
            self.assertRegex(flow, rf'(?m)^ +python -X utf8 \.\\kapo\\_build\\{re.escape(name)}\s*$')
        needed = (HERE / 'requirements.txt').read_text(encoding='utf-8')
        version = json.loads((repository / '_PROJECT/.browser-node/package.json').read_text(encoding='utf-8'))['devDependencies']['playwright']
        self.assertIn(f'\nplaywright=={version} ', needed)
        self.assertRegex(needed.split('\n')[0], r'^#.*coding: utf-8')          # без этой строки pip в Windows читает русский текст в кодировке системы и падает

    @unittest.skipUnless(shutil.which('powershell'), 'нужен Windows PowerShell')      # причина: сценарий .ps1 и сборка сайта – только для Windows, CI тоже на ней
    def test_control_file_is_replaced_whole(self):
        """Новый .htaccess встаёт на место целиком. Запись поверх видна через вторую жёсткую ссылку на прежний файл: её содержимое тоже изменилось бы."""
        site = Site(self)
        site.put('x/.htaccess', 'old\n')
        target, witness = site.root / 'x/.htaccess', site.root / 'witness'
        os.link(target, witness)
        site.put('call.ps1', '''param($Script, $Target, $New)
$ErrorActionPreference = 'Stop'
$tree = [System.Management.Automation.Language.Parser]::ParseFile($Script, [ref]$null, [ref]$null)
$found = $tree.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Write-Utf8File' }, $true)
Invoke-Expression $found.Extent.Text
Write-Utf8File -Path $Target -Lines @('new', 'two')
Write-Utf8File -Path $New -Lines @('first')
''')
        done = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(site.root / 'call.ps1'), str(HERE.parents[1] / '_PROJECT/update-site-control-files.ps1'),
                               str(target), str(site.root / 'x/new/robots.txt')], capture_output=True, text=True, errors='replace', timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual((target.read_bytes(), witness.read_bytes(), (site.root / 'x/new/robots.txt').read_bytes()), (b'new\r\ntwo\r\n', b'old\n', b'first\r\n'))
        self.assertEqual(sorted(p.name for p in (site.root / 'x').rglob('*')), ['.htaccess', 'new', 'robots.txt'])

    def test_draft_fills_missing_scheme(self):
        site = Site(self)
        (site.root / 'assets/course-diagrams/a.svg').unlink()
        self.assertEqual(run(library, '--root', site.root, '--draft', '--out', site.root / 'draft')[0], 0)
        self.assertIn('Место для схемы', (site.root / 'draft/library' / f'doc-{library.page_id("03 Практикум/П02. Поля.md")}.html').read_text(encoding='utf-8'))
        self.assertFalse((site.root / 'library').exists())

    def test_windows_line_ends_give_same_pages(self):
        site = Site(self).build()
        before = site.outputs
        for file in site.source.rglob('*.*'):
            file.write_bytes(file.read_bytes().replace(b'\n', b'\r\n'))
        self.assertEqual(site.build().outputs, before)


class Archive(unittest.TestCase):
    def archive(self, site):
        with zipfile.ZipFile(site.root / 'downloads/sca-osa-course.zip') as file:
            return {i.filename: (file.read(i), i.date_time) for i in file.infolist()}

    def ready(self, **changes):
        site = Site(self, notes={LAB_PAGE: LAB_NOTE, '03 Практикум/П01. Стенд.md': LAB_WORK}, **changes)
        site.put('_build/obsidian/themes/Blue Topaz Course/README.md', '---\nupdated: 2027-01-01\n---\n')       # дата темы – не дата редакции курса
        code, text = run(package, '--root', site.root, '--refresh')
        self.assertEqual((code, text), (0, f'архив курса: файлов 36, байт {(site.root / "downloads/sca-osa-course.zip").stat().st_size}, редакция 2026-12-20; файлы практикума: 2\n'))
        return site

    def test_contents(self):
        site = self.ready()
        files = self.archive(site)
        self.assertEqual(len(files), 36)
        self.assertEqual({name.partition('/.obsidian/')[2] for name in files if '/.obsidian/' in name}, set(SETTINGS))
        manifest = (site.root / '_build/course-sources.json').read_text(encoding='utf-8')
        self.assertEqual(len(json.loads(manifest)), 36)
        self.assertIn('03 Практикум/П01. Стенд.md', manifest)
        self.assertIn('SCA-and-OSA/.obsidian/app.json', files)
        self.assertEqual({when for _, when in files.values()}, {(2026, 12, 20, 0, 0, 0)})
        text = files['SCA-and-OSA/README.md'][0].decode()
        self.assertIn('Редакция от 20 декабря 2026 года', text)
        self.assertNotIn('2020', text)
        self.assertIn('Файлов: 36. Из них заметок: 17, схем Canvas: 1, файлов настроек и темы Obsidian: 18.', text)
        sums = dict(reversed(line.split('  ')) for line in (site.root / 'downloads/SHA256SUMS.txt').read_text(encoding='utf-8').splitlines())
        self.assertEqual(sums, {n: hashlib.sha256((site.root / 'downloads' / n).read_bytes()).hexdigest() for n in package.PUBLISHED})

    def test_lab_files(self):
        site = self.ready()
        with zipfile.ZipFile(site.root / 'downloads/sca-lab.zip') as file:
            self.assertEqual({i.filename: (file.read(i), i.date_time) for i in file.infolist()},
                             {'sca-lab/lab/run.sh': (b'syft .\n', (2026, 12, 20, 0, 0, 0)), 'sca-lab/lab/b.sh': ('echo два\n'.encode(), (2026, 12, 20, 0, 0, 0))})
        page = site.build().page('03 Практикум/П01. Стенд.md')                      # в архиве тот же код, что и на странице
        self.assertEqual([p.get_text() + '\n' for p in page.select('.code pre')], ['syft .\n', 'syft: вывод\n', 'echo два\n'])
        before = (site.root / 'downloads/sca-lab.zip').read_bytes()
        for spec, message in (([], 'список файлов практикума пуст'), (LAB[:1], 'таблица и архив расходятся: lab/b.sh'), (LAB + [{**LAB[0], 'file': 'lab/c.sh'}], 'расходятся: lab/c.sh'),
                              (LAB + LAB[:1], 'lab/run.sh назван дважды'), ([{**LAB[0], 'note': 'нет.md'}], 'нет заметки «нет.md»'),
                              ([{**LAB[0], 'has': 'нет такого'}, LAB[1]], 'подходит блоков bash: 0'),
                              ([{**LAB[0], 'has': ' '}, LAB[1]], 'подходит блоков bash: 2')):
            site.put('_build/lab-files.json', json.dumps(spec))
            code, text = run(package, '--root', site.root)
            self.assertEqual(((site.root / 'downloads/sca-lab.zip').read_bytes(), code), (before, 1), text)
            self.assertIn(message, text)

    def test_damaged_lists(self):
        site = self.ready()
        for name in ('course-sources.json', 'lab-files.json'):
            good = (site.root / '_build' / name).read_text(encoding='utf-8')
            for damaged, message in ((good[:40], 'испорчен JSON'), ('["а"]', f'{name}, запись 1'), ('{}', 'ожидался список записей')):
                with self.subTest(name=name, damaged=damaged):
                    site.put(f'_build/{name}', damaged)
                    code, text = run(package, '--root', site.root)
                    self.assertEqual((code, message in text), (3, True), text)
            site.put(f'_build/{name}', good)
        self.assertEqual(run(package, '--root', site.root)[0], 0)

    def test_impossible_date(self):
        for day in ('2026-02-31', '"2026-13-01"', '26.12.2026'):
            site = Site(self, notes={LAB_PAGE: LAB_NOTE, '03 Практикум/П01. Стенд.md': LAB_WORK, '08 Шаблоны/Форма.md': note('Форма', updated=day)})
            code, text = run(package, '--root', site.root, '--refresh')
            self.assertEqual((code, '08 Шаблоны/Форма.md: updated «' + day.strip('"') in text), (1, True), text)

    def test_repeatable(self):
        site = self.ready()
        first = (site.root / 'downloads/sca-osa-course.zip').read_bytes()
        for file in site.source.rglob('*.*'):
            file.write_bytes(file.read_bytes().replace(b'\n', b'\r\n'))
        self.assertEqual(run(package, '--root', site.root)[0], 0)
        self.assertEqual((site.root / 'downloads/sca-osa-course.zip').read_bytes(), first)

    def test_closed_list(self):
        for change, message in ((lambda s: s.put('_build/course-source/08 Шаблоны/Новая.md', '# Н'), 'нет в списке: 08 Шаблоны/Новая.md'),
                                (lambda s: (s.source / '08 Шаблоны/Форма.md').unlink(), 'пропал: 08 Шаблоны/Форма.md'),
                                (lambda s: s.put('_build/course-source/08 Шаблоны/Форма.md', '# Другая'), 'изменён: 08 Шаблоны/Форма.md')):
            site = self.ready()
            before = (site.root / 'downloads/sca-osa-course.zip').read_bytes()
            change(site)
            code, text = run(package, '--root', site.root)
            self.assertEqual((code, message in text), (1, True), text)
            self.assertEqual((site.root / 'downloads/sca-osa-course.zip').read_bytes(), before)

    def test_unwanted_files(self):
        personal = ('workspace.json', 'workspace-mobile.json', 'bookmarks.json', '.trash/Личное.md', 'plugins/recent-files-obsidian/data.json', 'plugins/calendar/main.js', 'themes/Другая/theme.css', 'app.json.bak')
        for path, message in (('_build/course-source/08 Шаблоны/план.docx', 'только заметки и схемы'), *((f'_build/obsidian/{name}', f'в архив они не идут: {name}.') for name in personal)):
            with self.subTest(path):
                site = self.ready()
                before = {name: (site.root / name).read_bytes() for name in ('_build/course-sources.json', 'downloads/sca-osa-course.zip')}
                site.put(path, 'x')
                code, text = run(package, '--root', site.root, '--refresh')
                self.assertEqual((code, message in text), (1, True), text)
                self.assertEqual({name: (site.root / name).read_bytes() for name in before}, before)

    def test_settings_must_be_there(self):
        """Нет папки настроек или одного файла из перечня – собрать не удалось, прежний архив цел."""
        for name in ('', 'graph.json', 'themes/Blue Topaz Course/LICENSE'):
            with self.subTest(name):
                site = self.ready()
                before = {name: (site.root / name).read_bytes() for name in ('_build/course-sources.json', 'downloads/sca-osa-course.zip')}
                gone = site.root / '_build/obsidian' / name
                shutil.rmtree(gone) if gone.is_dir() else gone.unlink()
                code, text = run(package, '--root', site.root, '--refresh')
                self.assertEqual((code, 'FileNotFoundError' in text, (name or 'obsidian').rsplit('/')[-1] in text), (3, True, True), text)
                self.assertEqual({name: (site.root / name).read_bytes() for name in before}, before)

    def test_readme_and_missing_files(self):
        for path, text, code in (('README.md', '# Начало', 1), ('README.md', None, 1)):
            self.assertEqual(run(package, '--root', Site(self, notes={LAB_PAGE: LAB_NOTE, '03 Практикум/П01. Стенд.md': LAB_WORK, path: text}).root, '--refresh')[0], code)
        undated = {path: text and text.replace('updated: 2026-12-20\n', '') for path, text in notes().items()}
        code, text = run(package, '--root', Site(self, notes=undated).root, '--refresh')
        self.assertEqual((code, 'нет поля updated' in text), (1, True))
        with self.assertRaisesRegex(library.BuildError, 'нет поля updated'):
            Site(self, notes=undated).build()
        site = Site(self, notes={LAB_PAGE: LAB_NOTE, '03 Практикум/П01. Стенд.md': LAB_WORK})
        (site.root / 'downloads' / package.PUBLISHED[0]).unlink()
        code, text = run(package, '--root', site.root, '--refresh')
        self.assertEqual((code, 'СОБРАТЬ НЕ УДАЛОСЬ. FileNotFoundError' in text), (3, True))
        self.assertEqual(run(package, '--root', site.root, '--source', site.root / 'нет', '--refresh')[0], 3)


if __name__ == '__main__':
    unittest.main()
