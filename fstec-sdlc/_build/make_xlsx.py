"""Рабочая таблица processes.xlsx из данных сайта: процессы, требования, артефакты, документы, самопроверка, свой продукт."""
import datetime
import re

from openpyxl import Workbook
from openpyxl.cell.rich_text import CellRichText, TextBlock
from openpyxl.cell.text import InlineFont
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.properties import PageSetupProperties

from core import HOST, BuildError, Sources, load
from office import AUTHOR, run
from tables import DIRS, KINDS, order

SITE = HOST.split('//')[1].strip('/')
INK, SOFT, STAMP, PALE, FIELD = '1D2126', '555B63', '2B2F8F', 'E4E6F3', 'FFF8E1'
WANT = {'processes': 25, 'requirements': 118, 'artifacts': 98, 'docs51': 51, 'selfcheck': 30}
ANSWERS = ['да', 'частично', 'нет']
STATES = ['документ и запись есть', 'есть только документ', 'есть только запись', 'нет ни того ни другого']
POINT = re.compile(r'5\.\d+\.\d+\.\d+')
HEAD = 4  # строка шапки таблицы на каждом листе
thin = Side(style='thin', color='B9BEC6')
GRID = Border(left=thin, right=thin, top=thin, bottom=thin)


def font(**k):
    return Font(name='Arial', size=k.pop('size', 9), color=k.pop('color', INK), **k)


def cap(text):
    return text[:1].upper() + text[1:]


def split(text):
    """Название артефакта отдельно от того, что в нём должно быть. Вместе обе части дают исходный текст."""
    name = re.split(r'[.:;]\s', text, maxsplit=1)[0]
    name = re.split(r', (?=(?:должн|долж[её]н|может|могут|как минимум))', name, maxsplit=1)[0].rstrip('.')
    return name, text[len(name):].lstrip(' .,:;')


class Book:
    def __init__(self):
        self.wb, self.fit = Workbook(), []
        self.wb.remove(self.wb.active)
        p = self.wb.properties
        p.title, p.creator, p.lastModifiedBy, p.language = 'Сертификация процессов безопасной разработки: рабочая таблица', AUTHOR, AUTHOR, 'ru-RU'
        p.created = p.modified = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None, microsecond=0)
        style = self.wb._named_styles['Normal']
        style.font = font()

    def sheet(self, name, title, note, cols, wide=True):
        """cols – (заголовок, ширина, поле для записи?)."""
        ws = self.wb.create_sheet(name)
        n = len(cols)
        for r, text, f, h in ((1, title, font(size=15, bold=True, color=STAMP), 25), (2, note, font(size=9, color=SOFT), None)):
            ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=n)
            c = ws.cell(r, 1, text)
            c.font, c.alignment = f, Alignment(wrap_text=r == 2, vertical='top')
            chars = sum(w for _, w, _ in cols) * 1.02
            ws.row_dimensions[r].height = h or 12.5 * max(1, -(-len(note) // int(chars))) + 5
        ws.row_dimensions[3].height = 6
        for i, (head, width, mine) in enumerate(cols, 1):
            ws.column_dimensions[get_column_letter(i)].width = width
            self.head(ws.cell(HEAD, i, head), mine)
        ws.freeze_panes = ws.cell(HEAD + 1, 3 if wide else 1)
        ws.print_title_rows = f'{HEAD}:{HEAD}'
        ws.sheet_view.showGridLines = False
        ws.sheet_view.zoomScale = 110
        ws.sheet_properties.tabColor = STAMP
        ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
        s, m = ws.page_setup, ws.page_margins
        s.paperSize, s.orientation, s.fitToWidth, s.fitToHeight = 9, 'landscape' if wide else 'portrait', 1, 0
        m.left = m.right = 0.35
        m.top, m.bottom, m.header, m.footer = 0.45, 0.6, 0.25, 0.3
        for part, text in ((ws.oddFooter.left, '&A'), (ws.oddFooter.center, SITE), (ws.oddFooter.right, '&P')):
            part.text, part.font, part.size, part.color = text, 'Arial', 8, SOFT
        return ws

    @staticmethod
    def head(c, mine=False):
        c.font = font(bold=True)
        c.fill = PatternFill('solid', fgColor=FIELD if mine else PALE)
        c.alignment = Alignment(wrap_text=True, vertical='center')
        c.border = Border(left=thin, right=thin, top=thin, bottom=Side(style='medium', color=STAMP))

    def rows(self, ws, cols, rows, bold=(), low=16):
        first = HEAD + 1
        for r, row in enumerate(rows, first):
            if len(row) != len(cols):
                raise BuildError(f'лист «{ws.title}», строка {r}: значений {len(row)}, столбцов {len(cols)}')
            for i, value in enumerate(row, 1):
                c = ws.cell(r, i, value if value != '' else None)
                c.font, c.border = font(bold=i in bold), GRID
                c.alignment = Alignment(wrap_text=True, vertical='top', horizontal='left')
                if type(value) is str:
                    c.data_type = 's'  # текст из данных остаётся текстом, даже если начинается с «=»
                    c.number_format = '@' if re.fullmatch(r'\d+(\.\d+)+', value) else 'General'
        last = first + len(rows) - 1
        ws.auto_filter.ref = f'A{HEAD}:{get_column_letter(len(cols))}{last}'
        self.fit.append({'sheet': len(self.wb.worksheets), 'first': HEAD, 'last': last, 'min': low})
        return first, last

    @staticmethod
    def choice(ws, area, items):
        d = DataValidation(type='list', formula1='"' + ','.join(items) + '"', allow_blank=True, showErrorMessage=True, errorTitle='Выберите из списка', error='Подходит только значение из списка: ' + ', '.join(items))
        ws.add_data_validation(d)
        d.add(area)

    @staticmethod
    def paint(ws, area, first, items):
        for value, color, bold in items:
            ws.conditional_formatting.add(area, FormulaRule(formula=[f'{first}="{value}"'], fill=PatternFill('solid', bgColor=color), font=Font(bold=bold, color=INK)))


def data():
    d = {'processes': load('processes.json'), 'docs51': load('docs51.json'), 'selfcheck': load('selfcheck.json')}
    matrix = load('matrix.json')
    d['requirements'], d['general'] = matrix['requirements'], matrix['general']
    d['sources'] = Sources(load('sources.json'))
    texts = {x['p']: (x, kind) for p in d['processes'] for kind in ('docs', 'records') for x in p[kind]}
    proves = {}
    for r in d['requirements']:
        for p in filter(POINT.fullmatch, r['evidence']):  # рядом с пунктами бывает совет словами
            proves.setdefault(p, []).append(r['req'])
    lost = [p for p in proves if p not in texts]
    if lost:
        raise BuildError(f'processes.json: нет описания артефактов {", ".join(lost)}, на которые ссылается matrix.json')
    d['artifacts'] = [(p, *texts[p], proves[p]) for p in sorted(proves, key=order)]
    d['names'] = {p['n']: p['short'] for p in d['processes']}
    wrong = {k: len(d[k]) for k, n in WANT.items() if len(d[k]) != n}
    if wrong:
        raise BuildError(f'число записей в данных не то: {wrong}, ожидалось {WANT}')
    return d


def process_of(point):
    return '.'.join(point.split('.')[:2])


def record(kind):
    label = KINDS[kind]
    return label if label.startswith('запись') else 'запись, ' + label


def listed(items, none):
    """Пункты одной ячейкой, номера полужирным."""
    if not items:
        return none
    out = CellRichText()
    for i, x in enumerate(items):
        out += [TextBlock(InlineFont(rFont='Arial', sz=9, b=True, color=INK), ('\n' if i else '') + x['p']), TextBlock(InlineFont(rFont='Arial', sz=9, color=INK), ' – ' + x['t'])]
    return out


def intro(book, d):
    cols = [('Лист', 27, False), ('Что в нём и что с ним делать', 88, False)]
    ws = book.sheet('Как пользоваться', 'Сертификация процессов безопасной разработки: рабочая таблица', f'К сайту {SITE}. Основа – приказ ФСТЭК России № 240 и ГОСТ Р 56939-2024.', cols, wide=False)
    link = '#\'{}\'!A1'
    others = sorted({x['p'] for p in d['processes'] for x in p['records'] + p['docs']} - {a[0] for a in d['artifacts']}, key=order)
    extra = f'Среди записей на листе «25 процессов» названы и требования: п. {", ".join(others)}. В счёт артефактов они не входят.' if others else ''
    sheets = [
        ('25 процессов', 'Справочник. По каждому процессу: зачем он нужен, какие документы и записи назвал стандарт, что спросит проверяющий и чего достаточно в ответе.'),
        ('118 требований', 'Требования пунктов 5.x.2 своими словами. В жёлтых столбцах запишите свой документ, свою запись и состояние: получится таблица соответствия стандарту.'),
        ('98 артефактов', 'Пункты 5.x.3: что должно быть в каждом документе и в каждой записи. Впишите, где это лежит у вас и кто покажет.'),
        ('51 документ', 'Учебная подборка документов, которые удобно подготовить заранее. Названия и форму организация выбирает сама, регламенты можно объединить.'),
        ('Самопроверка', 'Тридцать вопросов. Выберите в столбце «Ответ» значение из списка, итог по шести направлениям под вопросами посчитается сам.'),
        ('Мой продукт', 'Двадцать пять строк для одного вашего продукта: документ, запись, ответственный, чего не хватает, срок.'),
    ]
    notes = [
        ('Жёлтая шапка', 'Столбцы с такой шапкой заполняете вы. Остальное – справочные данные.'),
        ('Фильтр', 'Стрелка в шапке отбирает строки: например, только процесс 5.10 или только состояние «нет ни того ни другого».'),
        ('Печать', 'Каждый лист настроен на ширину страницы А4, шапка повторяется на каждой странице.'),
        ('Закрытые сведения', 'Вместо фамилий, адресов и названий внутренних систем пишите роли и условные обозначения.'),
        ('Учесть', f'Столбец на листе «118 требований». Артефакты, которые надо учесть, стандарт называет сам в {sum(1 for r in d["requirements"] if r["inputs"])} требованиях из {len(d["requirements"])}. Пустая ячейка – стандарт их здесь не назвал.'),
        ('Чем подтвердить', 'Столбец «Чем подтвердить» на листе «118 требований» составил автор сайта по смыслу стандарта. Сам стандарт такого соответствия не даёт.'),
        ('Числа 118, 98 и 51', f'118 и 98 – подсчёт автора по пунктам 5.x.2 и 5.x.3, в стандарте этих чисел нет. 51 – размер учебной подборки. ' + extra),
        ('Что здесь не норма', 'Вопросы проверяющего, рекомендации и самопроверка – материалы автора. Соответствие оценивает орган по сертификации. Если от формулировки зависит решение, откройте пункт стандарта.'),
    ]
    rows = [*sheets, *notes, *((f'Общее требование, п. {g["req"]}', g['text']) for g in d['general'])]
    used = [d['sources'].get(k, 'первый лист') for k in ('o240', 'o230', 'g56939')]
    rows += [('Источник: ' + x['short'], x['title'] + (', ' + x['edition'] if x.get('edition') else '') + '.\n' + x['url']) for x in used]
    book.rows(ws, cols, rows, bold=(1,), low=18)
    ws.auto_filter.ref = None
    for i, (name, _) in enumerate(sheets, HEAD + 1):
        ws.cell(i, 1).hyperlink = link.format(name)
        ws.cell(i, 1).font = font(bold=True, color=STAMP, underline='single')
    for i, x in enumerate(used, HEAD + 1 + len(rows) - len(used)):
        ws.cell(i, 2).hyperlink = x['url']
        ws.cell(i, 2).font = font(color=STAMP)


def processes(book, d):
    cols = [('№', 5, False), ('Процесс', 17, False), ('Зачем', 17, False), ('Документы: пункт и содержание', 39, False), ('Записи: пункт и содержание', 29, False),
            ('Вопросы проверяющего', 22, False), ('Чего достаточно в ответе', 28, False), ('Рекомендация', 15, False)]
    ws = book.sheet('25 процессов', '25 процессов ГОСТ Р 56939-2024', 'Документы и записи – по пунктам 5.x.3. Вопросы, ответы и рекомендации составил автор. Номер вопроса и номер ответа совпадают.', cols)
    rows = [[p['n'], p['name'], p['why'], listed(p['docs'], f'В п. {p["n"]}.3 документов нет'), listed(p['records'], f'В п. {p["n"]}.3 записей нет'), '\n'.join(f'{i}. {a["q"]}' for i, a in enumerate(p['ask'], 1)),
             '\n'.join(f'{i}. {cap(a["enough"])}' for i, a in enumerate(p['ask'], 1)), p['tip']] for p in d['processes']]
    book.rows(ws, cols, rows, bold=(1, 2))


def requirements(book, d):
    cols = [('Пункт', 8, False), ('Процесс', 18, False), ('Требование своими словами', 37, False), ('Обязательность', 14, False), ('Где описать', 19, False), ('Учесть (по стандарту)', 11, False),
            ('Чем подтвердить (составил автор)', 27, False), ('Наш документ, раздел', 16, True), ('Наша запись, где лежит', 16, True), ('Состояние', 13, True)]
    ws = book.sheet('118 требований', '118 требований: пункты 5.x.2', 'Артефакты в столбце «Учесть» называет сам стандарт. Столбец «Чем подтвердить» составил автор сайта по смыслу стандарта. Жёлтые столбцы заполняете вы.', cols)
    names = {p: split(x['t'])[0] for p, x, _, _ in d['artifacts']}
    rows = [[r['req'], f'{process_of(r["req"])} {d["names"][process_of(r["req"])]}', r['text'], r['must'] + (f'; {r["scope"]}' if r['scope'] else ''), cap('; '.join(r['doc'])), '\n'.join(r['inputs']),
             '\n'.join(f'{p} – {names[p]}' if p in names else cap(p) for p in r['evidence']), '', '', ''] for r in sorted(d['requirements'], key=lambda r: order(r['req']))]
    a, b = book.rows(ws, cols, rows, bold=(1,))
    state(book, ws, f'J{a}:J{b}', f'$J{a}')


def state(book, ws, area, first):
    book.choice(ws, area, STATES)
    book.paint(ws, area, first, ((STATES[0], 'DDEFE0', False), (STATES[1], 'FFF0C2', False), (STATES[2], 'FFF0C2', False), (STATES[3], 'F8D9D4', True)))


def artifacts(book, d):
    cols = [('Пункт', 8, False), ('Процесс', 19, False), ('Артефакт', 25, False), ('Что в нём должно быть', 49, False), ('Вид', 12, False), ('Требования', 11, False),
            ('Где лежит у нас', 23, True), ('Кто покажет', 18, True)]
    ws = book.sheet('98 артефактов', '98 артефактов: пункты 5.x.3', 'Артефакт – любая сохранённая информация, которой можно подтвердить работу (п. 4.11 стандарта). Отдельный файл нужен не всегда. Связь с требованиями составил автор.', cols)
    rows = []
    for p, x, kind, reqs in d['artifacts']:
        name, rest = split(x['t'])
        rows.append([p, f'{process_of(p)} {d["names"][process_of(p)]}', cap(name), cap(rest) or '–', 'документ' if kind == 'docs' else record(x['kind']), '\n'.join(reqs), '', ''])
    book.rows(ws, cols, rows, bold=(1, 3))


def docs51(book, d):
    cols = [('№', 5, False), ('Пункт', 9, False), ('Документ', 31, False), ('Полное наименование', 58, False), ('Вид', 13, False), ('Наш документ', 27, True), ('Состояние', 14, True)]
    mark = 'Знаком ¹ отмечены порядки, добавленные для удобства: стандарт требует сами результаты. ' if any(x.get('add') for x in d['docs51']) else ''
    mark += 'Подборка неполная, все пункты – на листе «98 артефактов».'
    ws = book.sheet('51 документ', '51 документ: учебная подборка', 'Подборка автора по пунктам 5.x.3. Стандарт не требует ни этого числа, ни отдельного файла на каждую строку. ' + mark, cols)
    a, b = book.rows(ws, cols, [[x['n'], x['p'], x['short'], x['name'], x['kind'], '', ''] for x in d['docs51']], bold=(3,))
    items = ['есть', 'в работе', 'нет', 'не нужен']
    book.choice(ws, f'G{a}:G{b}', items)
    book.paint(ws, f'G{a}:G{b}', f'$G{a}', (('есть', 'DDEFE0', False), ('в работе', 'FFF0C2', False), ('нет', 'F8D9D4', True)))


def selfcheck(book, d):
    cols = [('№', 5, False), ('Направление', 17, False), ('Вопрос', 36, False), ('Что держать под рукой', 29, False), ('Ответ', 10, True), ('Заметка', 22, True), ('С чего начать, если «нет» или «частично»', 31, False), ('Источник', 19, False)]
    items = sorted(d['selfcheck'], key=lambda x: (x['dir'], x['id']))
    first, last = HEAD + 1, HEAD + len(items)
    ws = book.sheet('Самопроверка', 'Самопроверка: 30 вопросов по шести направлениям', f'Возьмите один продукт. Прежде чем выбрать «да», откройте документ или запись. Итог – в строках {last + 2}–{last + 9}.', cols)
    names = [f'{i}. {n}' for i, n in enumerate(DIRS, 1)]
    book.rows(ws, cols, [[x['id'], names[x['dir'] - 1], x['q'], x['show'], '', '', x['if_no'], re.sub(r'(пп?\.) (?=\d)', '\\1\u00a0', cap(d['sources'].line(x['ref'], f'вопрос {x["id"]}')))] for x in items], bold=(3,))
    book.choice(ws, f'E{first}:E{last}', ANSWERS)
    book.paint(ws, f'E{first}:E{last}', f'$E{first}', (('да', 'DDEFE0', False), ('частично', 'FFF0C2', False), ('нет', 'F8D9D4', True)))
    # Итог: B – направление, C – вывод, D – всего и без ответа одной строкой, E–G – да, частично, нет
    top = last + 2
    for i, text in enumerate(['', 'Итог по направлениям', 'Что делать', 'Ответов из всех вопросов', 'да', 'частично', 'нет'], 1):
        if text:
            book.head(ws.cell(top, i, text))
    for n, name in enumerate([*names, 'Всего'], 1):
        r, total = top + n, n == len(names) + 1
        where = '' if total else f'$B${first}:$B${last},$B{r},'
        count = {v: f'=COUNTIFS({where}$E${first}:$E${last},"{v}")' for v in ANSWERS}
        size = f'COUNTA($B${first}:$B${last})' if total else f'COUNTIF($B${first}:$B${last},$B{r})'
        verdict = (f'=IF(E{r}+F{r}+G{r}=0,"Ответов ещё нет",IF(G{r}>0,"Начать с ответов «нет»: "&G{r},IF(F{r}>0,"Дополнить записи: "&F{r},'
                   f'IF(E{r}<{size},"Ответить на остальные вопросы","Записи есть по всем вопросам"))))')
        for i, value in ((2, name), (3, verdict), (4, f'=(E{r}+F{r}+G{r})&" из "&{size}'), (5, count['да']), (6, count['частично']), (7, count['нет'])):
            c = ws.cell(r, i, value)
            c.font, c.border, c.alignment = font(bold=total or i == 2), GRID, Alignment(wrap_text=True, vertical='center', horizontal='left')
    book.fit.append({'sheet': len(book.wb.worksheets), 'first': top, 'last': top + 7, 'min': 18})
    c = ws.cell(top + 9, 2, 'Процента готовности здесь нет намеренно: за вопросами стоит разный объём работы. Соответствие оценивает орган по сертификации.')
    c.font = font(color=SOFT)
    ws.print_area = f'A1:H{top + 9}'


def product(book, d):
    cols = [('№', 6, False), ('Процесс', 28, False), ('Наш документ', 30, True), ('Наша запись', 30, True), ('Состояние', 18, True), ('Ответственный', 21, True), ('Чего не хватает', 34, True), ('Срок', 12, True)]
    ws = book.sheet('Мой продукт', 'Мой продукт', '', cols)
    a, b = book.rows(ws, cols, [[p['n'], p['short'], '', '', '', '', '', ''] for p in d['processes']], bold=(1, 2), low=22)
    ws.page_setup.fitToHeight = 1
    ws['A2'] = f'="Один продукт – одна таблица. Состояние отмечено у "&COUNTA(E{a}:E{b})&" из {b - a + 1} процессов, документ и запись есть у "&COUNTIF(E{a}:E{b},"{STATES[0]}")&"."'
    state(book, ws, f'E{a}:E{b}', f'$E{a}')
    dates = DataValidation(type='date', operator='greaterThan', formula1='36526', allow_blank=True, showErrorMessage=True, errorTitle='Срок', error='Введите дату, например 15.03.2027')
    ws.add_data_validation(dates)
    dates.add(f'H{a}:H{b}')
    for r in range(a, b + 1):
        ws.cell(r, 8).number_format = 'DD.MM.YYYY'


def make(folder):
    """Собирает processes.xlsx и пропускает через Excel: высота строк по тексту, пересчёт, сохранение."""
    d, book = data(), Book()
    for part in (intro, processes, requirements, artifacts, docs51, selfcheck, product):
        part(book, d)
    path = folder / 'processes.xlsx'
    book.wb.save(path)
    run('excel', [{'path': path, 'pdf': folder / 'processes.pdf', 'fit': book.fit}])
