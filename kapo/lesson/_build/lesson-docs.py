"""Тетрадь, бланки и план преподавателя: движок make_docs.py без правок, листы укладывает Word.

    python -X utf8 lesson-docs.py [--no-office] [--out ПАПКА]

--no-office: DOCX без Word, то есть без номеров страниц в оглавлении и без PDF. Для проб, не для выпуска.
Добавлено к разметке _src/kit:
    <pre p="lab/bom.json"></pre>             файл из папки «Практика» целиком
    <pre s="М09 практика">…</pre>            фрагмент заметки, дословно, пропуск – строка «…»
    <pre class="own">…</pre>                 текст самой раздатки: команды задания, вывод прогона
    <figure data-scheme="graf"></figure>     рисунок _src/kit/graf.svg, подпись для чтения вслух – в его <title>
    <h3 class="page">                        задание с новой страницы
    <table class="t low">                    низкие строки для записей
    <code>…</code>                           имя файла, команда или значение внутри строки
Собирает во временной папке и только потом кладёт в files/. Коды выхода: 0 готово, 2 неверный вызов, 3 собрать не удалось.
"""
import argparse
import importlib.util
import io
import os
import re
import shutil
import sys
import tempfile
import types
from functools import lru_cache
from pathlib import Path

import pymupdf
from docx.shared import Mm, Pt
from docx.text.paragraph import Paragraph

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('build_lesson', HERE / 'build-lesson.py')
site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(site)
import content
import core
core.HOST, core.SRC = site.SITE + site.OUT + '/', site.LESSONS
sys.modules['tables'] = types.SimpleNamespace(DIRS=[])                    # нужен движку только для листа самопроверки о сертификации
import make_docs
from office import AUTHOR, beside, clean, run

PDF = ('workbook', 'teacher-plan')                                        # бланки заполняют в Word, им PDF не нужен
MONO = 'Consolas'
WHOLE = 13                                                                # строк справочной таблицы, которые вместе с заголовком помещаются на лист
make_docs.INK, make_docs.SOFT, make_docs.STAMP, make_docs.LINE, make_docs.PALE = '0F242B', '36505A', '0A5F73', '8BA0A7', 'E8EEF0'      # цвета КАПО, те же, что в презентациях
make_docs.KIT = {name: dict(page=lambda i, s: i > 0, cards=True, toc=toc, sources=False, owner=False)      # раздел каждого занятия печатают отдельно, поэтому он с новой страницы
                 for name, toc in (('workbook', 2), ('blanks', 0), ('teacher-plan', 2))}


@lru_cache(maxsize=None)
def picture(name):
    """Рисунок для DOCX: PNG и описание."""
    path = core.SRC / 'kit' / f'{name}.svg'
    svg = core.read_text(path)
    box, title = re.search(r'viewBox="0 0 (\d+) (\d+)"', svg), re.search(r'<title>([^<]+)</title>', svg)
    if not box or not title:
        raise core.BuildError(f'{path}: нужны viewBox="0 0 ширина высота" и <title> с описанием рисунка')
    from playwright.sync_api import sync_playwright
    w, h = int(box[1]), int(box[2])
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            page = browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=3)
            page.set_content(f'<style>body{{margin:0}}svg{{display:block}}</style>{svg}')
            return page.screenshot(), title[1]
        finally:
            browser.close()


class Paper(make_docs.Paper):
    def styles(self):
        super().styles()
        code = self.style('Код', 'Normal', size=8.5, before=4, after=10, line=1.05, new=True)
        code.paragraph_format.left_indent = code.paragraph_format.right_indent = Mm(2)
        code.paragraph_format.keep_together = True
        make_docs.border(code.element.get_or_add_pPr(), **{side: (4, 4, make_docs.LINE) for side in ('top', 'left', 'bottom', 'right')})      # рамка целиком: одну линию слева Word тянет и на отступ после абзаца
        inline = self.style('Код в строке', kind=make_docs.WD_STYLE_TYPE.CHARACTER, new=True)
        for st in (code, inline):
            fonts = st.element.rPr.find(make_docs.qn('w:rFonts'))
            for k in ('ascii', 'hAnsi', 'cs'):
                fonts.set(make_docs.qn('w:' + k), MONO)

    def books(self, where, level=1):
        if self.used:
            super().books(where, level)

    def table(self, widths, head, rows, answers=False, *rest, **named):
        """Справочная таблица до WHOLE строк не рвётся между страницами."""
        t = super().table(widths, head, rows, answers, *rest, **named)
        if not answers and len(rows) <= WHOLE:
            for p in (p for row in t.rows[:-1] for cell in row.cells for p in cell.paragraphs):
                p.paragraph_format.keep_with_next = True
        return t


engine_widths = make_docs.Reader.widths


class Reader(make_docs.Reader):
    low = False

    def card(self, h):
        return 'page' in h.get('class', [])

    def height(self, texts, cols):
        return 9.0 if self.low else super().height(texts, cols)

    def table(self, t):
        self.low = 'low' in t.get('class', [])
        super().table(t)

    @staticmethod
    def widths(heads, texts, blank):
        """Ширина по движку, но слово внутри столбца не рвётся: недостающее отдают поля для ответа, а без них – столбцы с запасом."""
        got = engine_widths(heads, texts, blank)
        need = [max(len(w) for x in [h, *(r[c] for r in texts)] for w in x.split() or ['']) * 2.0 + 4.6 for c, h in enumerate(heads)]      # мм на букву и поля ячейки
        lack = {c: min(need[c], 42.0) - got[c] for c in range(len(got)) if not blank[c] and min(need[c], 42.0) > got[c]}
        spare = {c: got[c] - max(need[c], 18.0) for c in range(len(got)) if (blank[c] or not any(blank)) and got[c] > max(need[c], 18.0)}
        if not lack or not spare:
            return got
        moved = min(sum(lack.values()), sum(spare.values()))
        return [w + lack.get(c, 0) * moved / sum(lack.values()) - spare.get(c, 0) * moved / sum(spare.values()) for c, w in enumerate(got)]

    def inline(self, p, node, bold=None, state=None, lone=False):
        if getattr(node, 'name', None) == 'code':
            p.add_run(node.get_text(), style='Код в строке').bold = bold
        else:
            super().inline(p, node, bold, state, lone)

    def block(self, k):
        if getattr(k, 'name', None) == 'pre':
            text = content.listing(k, self.where, self.p.sources.library, core.SRC / 'practice')
            self.before()
            p = self.p.para('Код')
            longest = max(map(len, text.split('\n')))
            size = max(7.0, min(8.5, (make_docs.WIDTH - 8) * 72 / 25.4 / (longest * .55)))
            for n, line in enumerate(text.split('\n')):
                if n:
                    p.add_run().add_break()
                p.add_run(line).font.size = Pt(size)
        elif getattr(k, 'name', None) == 'figure':
            png, alt = picture(k.get('data-scheme', ''))
            self.before()
            shape = self.p.para().add_run().add_picture(io.BytesIO(png), width=Mm(make_docs.WIDTH))
            shape._inline.docPr.set('descr', alt)
        else:
            super().block(k)

    def before(self):
        """Подводка не отрывается от листинга или рисунка."""
        last = self.p.doc.element.body[-2]                                  # последний элемент – свойства раздела
        if last.tag == make_docs.qn('w:p') and Paragraph(last, self.p.doc).style.name != 'Код':
            Paragraph(last, self.p.doc).paragraph_format.keep_with_next = True


make_docs.Paper, make_docs.Reader = Paper, Reader


def sources():
    """Страницы справочника в виде, который понимает движок документов."""
    lib, items = site.Library(), []
    newest = max(x['updated'] for x in lib.pages.values() if x.get('updated'))
    for key, x in lib.pages.items():
        name = key[:-3].split('/')[-1] if key.endswith('.md') else key
        items.append(dict(id=key.removesuffix('.md'), title=x['title'], short=name, url=site.SITE + (x['href'].removeprefix('../') if x.get('outside') else f'library/{x["href"]}'),
                          checked='.'.join(reversed((x.get('updated') or newest).split('-')))))
    found = core.Sources(items)
    found.library = lib
    return found


def title_pdf(path):
    """В свойствах PDF – название и автор, без названий программ."""
    out = path.with_suffix('.ready.pdf')
    with pymupdf.open(path) as doc:
        doc.set_metadata({'title': doc.metadata['title'], 'author': AUTHOR, 'creator': '', 'producer': '', 'creationDate': doc.metadata['creationDate'], 'modDate': doc.metadata['modDate']})
        doc.del_xml_metadata()
        doc.save(out, garbage=3, deflate=True)
        pages = len(doc)
    os.replace(out, path)
    return pages


def put(src, folder):
    try:
        with beside(folder / src.name) as tmp:
            shutil.copyfile(src, tmp)
    except PermissionError as x:
        raise core.BuildError(f'{folder / src.name}: файл открыт в другой программе, закройте его и повторите') from x


def build(folder, office=True):
    folder.mkdir(parents=True, exist_ok=True)
    known, pages = sources(), {}
    with tempfile.TemporaryDirectory(prefix='kapo-files-', ignore_cleanup_errors=True) as tmp:      # зависший Word держит файл, и ошибка уборки заслонила бы причину
        tmp = Path(tmp)
        docs = [tmp / f'{name}.docx' for name in make_docs.KIT]
        for path in docs:
            if office:
                make_docs.fitted(path.stem, tmp, known)
                if not path.with_suffix('.pdf').exists():
                    raise core.BuildError(f'{path.name}: Word не сделал PDF')
            else:
                make_docs.kit(path.stem, path, known)
            clean(path)
        pdfs = [tmp / f'{name}.pdf' for name in PDF] if office else []
        if office:                                                        # после чистки свойств Word должен открыть каждый файл без исправлений
            pages = {p.name: r['pages'] for p, r in zip(docs, run('word', [{'path': p, 'check': True} for p in docs]))}
        for path in pdfs:
            pages[path.name] = title_pdf(path)
        for path in docs + pdfs:
            put(path, folder)
            print(f'{path.name}: {(folder / path.name).stat().st_size // 1024} КБ' + (f', страниц {pages[path.name]}' if path.name in pages else ''))


def main(argv):
    args = argparse.ArgumentParser(description='Собрать тетрадь, бланки и план преподавателя')
    args.add_argument('--no-office', action='store_true')
    args.add_argument('--out', type=Path, default=HERE.parent / 'files')
    a = args.parse_args(argv)
    try:
        build(a.out, not a.no_office)
    except (core.BuildError, site.SetupError, OSError) as x:
        print(f'НЕ СОБРАНО. {x}', file=sys.stderr)
        return 3
    return 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
