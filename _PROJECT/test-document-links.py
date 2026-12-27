#!/usr/bin/env python3
"""Ссылки и свойства в опубликованных PDF, DOCX, PPTX, XLSX не ведут на диск компьютера.

Повод: в раздатке reverse/materials/handout.pdf ссылка «Версия для печати» вела на диск компьютера, где её собирали.
Коды выхода: 0 – чисто, 1 – найден локальный путь, 3 – проверить не удалось.
"""
import io
import re
import subprocess
import sys
import zipfile
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf.annotations import Link
from pypdf.generic import IndirectObject

ROOT = Path(__file__).resolve().parent.parent
LOCAL = re.compile(r'file:|(?<![A-Za-z])[A-Za-z]:[\\/](?!/)|\\\\[\w.-]+\\', re.I)
OFFICE = ('.docx', '.pptx', '.xlsx')


def pdf_strings(data):
    """Адреса ссылок и свойства документа."""
    reader = PdfReader(io.BytesIO(data))
    for number, page in enumerate(reader.pages, 1):
        for note in page.get('/Annots') or []:
            note = note.get_object() if isinstance(note, IndirectObject) else note
            action = note.get('/A')
            action = action.get_object() if action is not None else {}
            for key in ('/URI', '/F'):
                value = action.get(key)
                if value is not None:
                    value = value.get_object() if isinstance(value, IndirectObject) else value
                    yield f'стр. {number}', str(value.get('/UF') or value.get('/F')) if isinstance(value, dict) else str(value)
    for key, value in (reader.metadata or {}).items():
        yield f'свойство {key}', str(value)


def office_strings(data):
    with zipfile.ZipFile(io.BytesIO(data)) as box:
        for name in box.namelist():
            if name.endswith('.rels'):
                for target in re.findall(r'Target="([^"]*)"', box.read(name).decode('utf-8')):
                    yield name, target
            elif name.startswith('docProps/') and name.endswith('.xml'):
                yield name, re.sub(r'xmlns(:\w+)?="[^"]*"', '', box.read(name).decode('utf-8'))


def local_paths(name, data):
    strings = pdf_strings if name.lower().endswith('.pdf') else office_strings
    return [f'{name}: {place}: {text[:160]}' for place, text in strings(data) if LOCAL.search(text)]


def self_test():
    """Проверка обязана замечать плохой образец и пропускать хороший."""
    def office(target, prop='Образец'):
        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w') as box:
            box.writestr('word/_rels/document.xml.rels', f'<Relationships><Relationship Target="{target}"/></Relationships>')
            box.writestr('docProps/core.xml', f'<p xmlns:dc="http://purl.org/dc/"><dc:title>{prop}</dc:title></p>')
        return out.getvalue()
    def pdf(uri='https://pikov.expert/', title='Образец'):
        writer, out = PdfWriter(), io.BytesIO()
        writer.add_blank_page(200, 200)
        writer.add_annotation(0, Link(rect=(10, 10, 90, 30), url=uri))
        writer.add_metadata({'/Title': title})
        writer.write(out)
        return out.getvalue()
    disk = 'Q' + ':'
    if local_paths('образец.pdf', pdf()):
        return 'лишнее срабатывание на хорошем PDF'
    if not local_paths('образец.pdf', pdf(uri=f'file:///{disk}/work/a.pdf')):
        return 'не замечена плохая ссылка в PDF'
    if not local_paths('образец.pdf', pdf(title=f'{disk}/work/a.docx')):
        return 'не замечено плохое свойство PDF'
    for bad in (f'file:///{disk}/work/a.pdf', 'file:a.pdf', f'/{disk}/site/a.pdf', f'{disk}\\work\\a.docx', r'\\server\share\a.docx'):
        if not local_paths('образец.docx', office(bad)):
            return f'не замечен плохой образец {bad}'
    if not local_paths('образец.docx', office('media/image1.png', prop=f'{disk}/work/a.docx')):
        return 'не замечено плохое свойство DOCX'
    for good in ('https://pikov.expert/a.pdf', 'media/image1.png', 'mailto:a@example.org'):
        if local_paths('образец.docx', office(good)):
            return f'лишнее срабатывание на {good}'
    return ''


def main():
    fault = self_test()
    if fault:
        print('ПРОВЕРИТЬ НЕ УДАЛОСЬ:', fault)
        return 3
    listed = subprocess.run(['git', 'ls-files', '-z'], cwd=ROOT, capture_output=True, check=True).stdout.decode('utf-8')
    names = [n for n in listed.split('\0') if n.lower().endswith(('.pdf', *OFFICE))]
    if not names:
        print('ПРОВЕРИТЬ НЕ УДАЛОСЬ: в репозитории нет ни одного документа')
        return 3
    bad = []
    for name in names:
        try:
            bad += local_paths(name, (ROOT / name).read_bytes())
        except Exception as error:  # причина: любой нечитаемый файл – отказ проверки с именем файла, а не пропуск
            print(f'ПРОВЕРИТЬ НЕ УДАЛОСЬ: {name}: {type(error).__name__}: {error}')
            return 3
    print('\n'.join(bad) if bad else f'ЧИСТО: документов {len(names)}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
