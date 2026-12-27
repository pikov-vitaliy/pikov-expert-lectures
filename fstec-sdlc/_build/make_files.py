"""Раздаточные файлы сайта одной командой: python -X utf8 _build/make_files.py [--proof ПАПКА]

Собирает во временной папке, пропускает через Word и Excel и только потом кладёт в files/.
--proof оставляет в указанной папке PDF всех файлов, в том числе печатный вид бланков и таблицы."""
import argparse
import os
import shutil
import sys
import tempfile
from pathlib import Path

import pymupdf

import make_docs
import make_xlsx
from core import ROOT, BuildError, size_text
from office import AUTHOR, beside, clean, run

FILES = ROOT / 'files'


def put(src, name):
    """Через временный файл рядом: сбой на середине не испортит готовый."""
    try:
        with beside(FILES / name) as tmp:
            shutil.copyfile(src, tmp)
    except PermissionError:
        raise BuildError(f'{FILES / name}: файл открыт в другой программе, закройте его и повторите') from None


def title_pdf(path):
    """В свойствах PDF – название и автор, без названий программ."""
    out = path.with_suffix('.ready.pdf')
    with pymupdf.open(path) as doc:
        doc.set_metadata({'title': doc.metadata['title'], 'author': AUTHOR, 'creator': '', 'producer': '', 'creationDate': doc.metadata['creationDate'], 'modDate': doc.metadata['modDate']})
        doc.del_xml_metadata()
        doc.save(out, garbage=3, deflate=True)
    os.replace(out, path)


def build(proof=None):
    FILES.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='sdlc-files-', ignore_cleanup_errors=True) as tmp:  # зависший Word держит файл, и ошибка уборки заслонила бы его причину
        tmp = Path(tmp)
        kinds = make_docs.make(tmp)
        make_xlsx.make(tmp)
        office = [tmp / f'{n}.docx' for n in kinds['docx']] + [tmp / 'processes.xlsx']
        for path in office:
            clean(path)
        # после чистки свойств каждый файл ещё раз открыть: Word и Excel должны принять его без исправлений
        pages = {p.name: r['pages'] for p, r in zip(office, run('word', [{'path': p, 'check': True} for p in office[:-1]]) + run('excel', [{'path': office[-1], 'check': True}]))}
        with pymupdf.open(tmp / 'processes.pdf') as doc:  # Excel без печати считает страницы неточно
            pages['processes.xlsx'] = len(doc)
        pdfs = [tmp / f'{n}.pdf' for n in kinds['pdf']]
        for path in pdfs:
            title_pdf(path)
            with pymupdf.open(path) as doc:
                pages[path.name] = len(doc)
        for path in office + pdfs:
            put(path, path.name)
        if proof:
            proof.mkdir(parents=True, exist_ok=True)
            for path in tmp.glob('*.pdf'):
                shutil.copyfile(path, proof / path.name)
    return pages


def main():
    args = argparse.ArgumentParser(description='Собрать DOCX, XLSX и PDF в files/')
    args.add_argument('--proof', type=Path, help='папка для PDF, по которым проверяют вид на печати')
    try:
        pages = build(args.parse_args().proof)
    except BuildError as e:
        print(f'Не собрано: {e}', file=sys.stderr)
        return 1
    for name, n in pages.items():
        print(f'{name}: страниц {n}, {size_text((FILES / name).stat().st_size)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
