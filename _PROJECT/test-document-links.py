#!/usr/bin/env python3
"""Ссылки и свойства в опубликованных PDF, DOCX, PPTX, XLSX не ведут на диск компьютера.

Повод: в раздатке reverse/materials/handout.pdf ссылка «Версия для печати» вела на диск компьютера, где её собирали.
Смотрит действия PDF (аннотации, закладки, запуск файла), свойства и XMP; в Office – связи, свойства, поля Word, формулы Excel.
Обычный текст документа не проверяется: путь к папке в учебном примере допустим.
Коды выхода: 0 – чисто, 1 – найден локальный путь, 3 – проверить не удалось.
"""
import io
import re
import subprocess
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree

from pypdf import PdfReader, PdfWriter
from pypdf.annotations import Link
from pypdf.generic import ArrayObject, DecodedStreamObject, DictionaryObject, NameObject, TextStringObject

ROOT = Path(__file__).resolve().parent.parent
LOCAL = re.compile(r'(?<![\w+./-])file:(?=\S)|(?<![A-Za-z])[A-Za-z]:[\\/](?!/)|\\\\[\w.-]+\\', re.I)
MAIN = {'.docx': 'word/document.xml', '.pptx': 'ppt/presentation.xml', '.xlsx': 'xl/workbook.xml'}
KINDS = ('.pdf', *MAIN)


def xml_strings(place, data):
    for node in ElementTree.fromstring(data).iter():
        for text in (node.text, node.tail, *node.attrib.values()):
            if text and text.strip():
                yield place, text


def pdf_strings(data):
    """Адреса всех действий документа, где бы они ни стояли, и его свойства."""
    reader = PdfReader(io.BytesIO(data))
    if not len(reader.pages):
        raise ValueError('в PDF нет страниц')
    seen, queue = {}, [reader.trailer['/Root']]
    while queue:
        item = queue.pop().get_object()
        if id(item) in seen:
            continue
        seen[id(item)] = item       # ссылка держит объект: номер id не достанется другому
        if isinstance(item, dict):
            for key in ('/URI', '/F', '/UF'):
                value = item.get(key)
                value = value.get_object() if value is not None else None
                if isinstance(value, (str, bytes)):
                    yield f'адрес {key}', value.decode('latin-1') if isinstance(value, bytes) else str(value)
            queue += item.values()
        elif isinstance(item, list):
            queue += item
    for key, value in (reader.metadata or {}).items():
        yield f'свойство {key}', str(value)
    xmp = reader.trailer['/Root'].get('/Metadata')
    if xmp is not None:
        yield from xml_strings('свойства XMP', xmp.get_object().get_data())


def office_strings(kind, data):
    with zipfile.ZipFile(io.BytesIO(data)) as box:
        names = box.namelist()
        lost = {'[Content_Types].xml', '_rels/.rels', MAIN[kind]} - set(names)
        if lost:
            raise ValueError(f'это не {kind[1:].upper()}: нет {", ".join(sorted(lost))}')
        for name in names:
            if name.endswith('.rels'):
                yield from ((name, node.get('Target')) for node in ElementTree.fromstring(box.read(name)).iter() if node.get('Target'))
            elif name.startswith('docProps/') and name.endswith('.xml'):
                yield from xml_strings(name, box.read(name))
            elif name.startswith(('word/', 'xl/')) and name.endswith('.xml'):
                tree = ElementTree.fromstring(box.read(name))
                code = ''       # инструкцию поля Word делит на куски: склеить весь ряд
                for node in tree.iter():
                    tag = node.tag.rpartition('}')[2]
                    code += node.text or '' if tag == 'instrText' else ''
                    if tag == 'fldChar' and code:
                        yield f'{name}, поле', code
                        code = ''
                    if tag == 'fldSimple':
                        yield f'{name}, поле', next((v for k, v in node.attrib.items() if k.endswith('}instr')), '')
                    if tag == 'f' and name.startswith('xl/') and node.text:
                        yield f'{name}, формула', node.text
                if code:
                    yield f'{name}, поле', code


def kind_of(name):
    return next((k for k in KINDS if name.lower().endswith(k)), '')


def local_paths(name, data):
    kind = kind_of(name)
    strings = pdf_strings(data) if kind == '.pdf' else office_strings(kind, data)
    return [f'{name}: {place}: {text[:160]}' for place, text in strings if LOCAL.search(text)]


def scan(names, read):
    """Находки и непрочитанные документы. Сбой на одном файле не прячет остальные."""
    bad, unread, seen = [], [], 0
    for name in filter(kind_of, names):
        seen += 1
        try:
            bad += local_paths(name, read(name))
        except Exception as error:  # причина: любой нечитаемый файл – отказ проверки с именем файла, а не пропуск
            unread.append(f'{name}: {type(error).__name__}: {error}')
    return seen, bad, unread


def office(kind, target='media/image1.png', prop='Образец', body='', quote='"'):
    out, w = io.BytesIO(), 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    folder = MAIN[kind].split('/')[0]
    with zipfile.ZipFile(out, 'w') as box:
        box.writestr('[Content_Types].xml', '<Types/>')
        box.writestr('_rels/.rels', f'<Relationships><Relationship Target="{MAIN[kind]}"/></Relationships>')
        box.writestr(MAIN[kind], f'<doc {w}>{body}</doc>')
        box.writestr(f'{folder}/_rels/a.rels', f'<Relationships><Relationship Target = {quote}{target}{quote}/></Relationships>')
        box.writestr('docProps/core.xml', f'<p xmlns:dc="http://purl.org/dc/"><dc:title>{prop}</dc:title></p>')
    return out.getvalue()


def pdf(uri='https://pikov.expert/', title='Образец', action=None, xmp=''):
    writer, out = PdfWriter(), io.BytesIO()
    writer.add_blank_page(200, 200)
    writer.add_annotation(0, Link(rect=(10, 10, 90, 30), url=uri))
    writer.add_metadata({'/Title': title})
    if action:
        entry = DictionaryObject({NameObject('/Title'): TextStringObject('Раздел'), NameObject('/A'): action})
        writer._root_object[NameObject('/Outlines')] = DictionaryObject({NameObject('/First'): writer._add_object(entry)})
    if xmp:
        stream = DecodedStreamObject()
        stream.set_data(f'<x><title>{xmp}</title></x>'.encode())
        writer._root_object[NameObject('/Metadata')] = writer._add_object(stream)
    writer.write(out)
    return out.getvalue()


def self_test():
    """Проверка обязана замечать каждый плохой образец, пропускать хорошие и не принимать за документ пустышку."""
    disk, name, text = 'Q' + ':', NameObject, TextStringObject
    path = f'file:///{disk}/work/a.pdf'
    launch = DictionaryObject({name('/S'): name('/Launch'), name('/Win'): DictionaryObject({name('/F'): text(f'{disk}\\work\\a.pdf')})})
    chain = DictionaryObject({name('/S'): name('/URI'), name('/URI'): text('https://pikov.expert/'), name('/Next'): ArrayObject([DictionaryObject({name('/S'): name('/URI'), name('/URI'): text(path)})])})
    field = f'<w:instrText>HYPERLINK "file:</w:instrText><w:instrText>///{disk}/a.pdf"</w:instrText>'
    simple = f'<w:fldSimple w:instr=\'HYPERLINK "{disk}/a.pdf"\'/>'
    bad = {'ссылка.pdf': pdf(uri=path), 'свойство.pdf': pdf(title=f'{disk}/work/a.docx'), 'запуск.pdf': pdf(action=launch), 'закладка.pdf': pdf(action=chain), 'xmp.PDF': pdf(xmp=path), 'xmp-атрибут.pdf': pdf(xmp=f'a</title><b c="{path}"/><title>'),
           'поле.docx': office('.docx', body=field), 'простое-поле.docx': office('.docx', body=simple), 'формула.xlsx': office('.xlsx', body=f'<f>HYPERLINK("{path}","Открыть")</f>'.replace('"', '&quot;')),
           'кавычки.docx': office('.docx', target=path, quote="'"), 'код.docx': office('.docx', target=f'&#81;:/work/a.docx')}
    for kind in MAIN:
        bad[f'связь{kind}'] = office(kind, target=path)
        bad[f'свойство{kind}'] = office(kind, prop=f'{disk}/work/a.docx')
    for i, target in enumerate(('file:a.pdf', f'/{disk}/site/a.pdf', f'{disk}\\work\\a.docx', r'\\server\share\a.docx')):
        bad[f'адрес-{i}.docx'] = office('.docx', target=target)
    good = {'хороший.pdf': pdf(title='Profile: default', xmp='Образец'), 'пример-в-тексте.docx': office('.docx', body=f'<w:t>{disk}/work</w:t>')}
    for i, target in enumerate(('https://pikov.expert/a.pdf', 'mailto:a@example.org', 'https://example.org/profile:edit')):
        good[f'адрес-{i}.pptx'] = office('.pptx', target=target)
    empty = io.BytesIO()
    zipfile.ZipFile(empty, 'w').close()
    broken = {'пустой.docx': empty.getvalue(), 'не-та-книга.xlsx': office('.docx'), 'обрывок.pdf': b'%PDF-1.7', 'разметка.pptx': office('.pptx', target='a"<')}
    box = {**good, **bad, **broken, 'страница.html': b''}
    seen, found, unread = scan(box, box.get)
    if seen != len(box) - 1:
        return f'просмотрено образцов {seen}, а нужно {len(box) - 1}'
    for title, want, got in (('плохие образцы', bad, found), ('нечитаемые образцы', broken, unread)):
        differ = set(want) ^ {line.split(': ')[0] for line in got}
        if differ:
            return f'{title}: расхождение на {", ".join(sorted(differ))}'
    return ''


def main():
    fault = self_test()
    if fault:
        print('ПРОВЕРИТЬ НЕ УДАЛОСЬ:', fault)
        return 3
    try:
        listed = subprocess.run(['git', 'ls-files', '-z'], cwd=ROOT, capture_output=True, check=True).stdout.decode('utf-8')
    except (OSError, UnicodeDecodeError, subprocess.CalledProcessError) as error:
        print(f'ПРОВЕРИТЬ НЕ УДАЛОСЬ: список файлов git: {error} {getattr(error, "stderr", b"") or ""}')
        return 3
    seen, bad, unread = scan(listed.split('\0'), lambda name: (ROOT / name).read_bytes())
    for line in bad:
        print('ЛОКАЛЬНЫЙ ПУТЬ:', line)
    for line in unread:
        print('ПРОВЕРИТЬ НЕ УДАЛОСЬ:', line)
    print(f'{"ЧИСТО" if seen and not bad and not unread else "ИТОГ"}: документов {seen}, находок {len(bad)}, не прочитано {len(unread)}')
    return 3 if unread or not seen else 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
