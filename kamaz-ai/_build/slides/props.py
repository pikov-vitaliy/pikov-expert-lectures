# -*- coding: utf-8 -*-
"""Свойства готовых файлов: автор «Виталий Пиков», названий программ и библиотек нет, даты создания остаются настоящими.
python props.py файл.pptx файл.pdf ...              убрать названия программ, проверить автора, название и даты
python props.py --title "Название" файл.pdf         ещё и записать название и автора (для PDF, где их нет)
Код выхода 1 – файл назван, свойства в нём не такие, как нужно."""
import argparse, os, re, sys, zipfile
from datetime import datetime, timezone
AUTHOR = 'Виталий Пиков'
TEMPLATE_DATES = ('2013-01-27', '2013-12-23')  # даты пустых шаблонов python-pptx и python-docx: файл создан не тогда


def replace(path, data):
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(data)
    os.replace(tmp, path)


def clean_office(path):
    """PPTX и DOCX: пустое поле «Программа» в docProps/app.xml."""
    tmp = path + '.tmp'
    with zipfile.ZipFile(path) as src, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            data = src.read(info.filename)
            if info.filename == 'docProps/app.xml':
                data = re.sub(rb'<Application>[^<]*</Application>', b'<Application></Application>', data)
            dst.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)
    os.replace(tmp, path)


def clean_pdf(path, title=None):
    import pymupdf
    with pymupdf.open(path) as d:
        m = dict(d.metadata, creator='', producer='')
        if title:
            m.update(title=title, author=AUTHOR)
        d.set_metadata(m)
        d.del_xml_metadata()
        data = d.tobytes(garbage=3, deflate=True)  # полная запись: при дозаписи прежние свойства остались бы в файле
    replace(path, data)


def real_date(text):
    """Дата настоящая: разбирается, не в будущем и не осталась от шаблона библиотеки."""
    try:
        d = datetime.fromisoformat(text)
    except ValueError:  # причина: строка не дата, это и есть ответ
        return False
    return text[:10] not in TEMPLATE_DATES and (d if d.tzinfo else d.replace(tzinfo=timezone.utc)) <= datetime.now(timezone.utc)


def problems(path):
    """Что в свойствах файла не так; пустой список – всё в порядке."""
    if path.lower().endswith('.pdf'):
        import pymupdf
        with pymupdf.open(path) as d:
            m, xmp = d.metadata, d.get_xml_metadata()
        out = [f'название программы: {m[k]}' for k in ('creator', 'producer') if m[k]] + (['остался блок XMP'] if xmp else [])
        author, title, created = m['author'], m['title'], None
    else:
        with zipfile.ZipFile(path) as z:
            core, app = (z.read(f'docProps/{n}.xml').decode('utf-8') for n in ('core', 'app'))

        def field(name, text=core):
            found = re.search(rf'<{name}\b[^>]*>([^<]*)</{name}>', text)
            return found[1] if found else ''
        out = [f'название программы: {field("Application", app)}'] if field('Application', app) else []
        if field('cp:lastModifiedBy') != AUTHOR:
            out.append(f'кто изменил: {field("cp:lastModifiedBy") or "пусто"}')
        author, title, created = field('dc:creator'), field('dc:title'), field('dcterms:created')
    if author != AUTHOR:
        out.append(f'автор: {author or "пусто"}')
    if not title or re.search(r'\d{4}-\d\d-\d\d', title):
        out.append(f'название: {title or "пусто"}')
    if created is not None and not real_date(created):
        out.append(f'дата создания: {created or "пусто"}')
    return out


def clean(path, title=None):
    clean_pdf(path, title) if path.lower().endswith('.pdf') else clean_office(path)
    return problems(path)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='Свойства PPTX, DOCX и PDF')
    ap.add_argument('--title')
    ap.add_argument('files', nargs='+')
    a = ap.parse_args()
    if a.title and not all(f.lower().endswith('.pdf') for f in a.files):
        ap.error('--title – только для PDF')
    bad = 0
    for f in a.files:
        left = clean(f, a.title)
        bad += bool(left)
        print(os.path.basename(f), '; '.join(left) or 'свойства в порядке')
    sys.exit(1 if bad else 0)
