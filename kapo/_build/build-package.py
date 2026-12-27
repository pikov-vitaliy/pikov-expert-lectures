"""Собирает архив курса downloads/sca-osa-course.zip, файлы практикума downloads/sca-lab.zip и downloads/SHA256SUMS.txt.

  python -X utf8 build-package.py                      собрать по списку course-sources.json
  python -X utf8 build-package.py --refresh            сначала обновить список по папке с заметками
  python -X utf8 build-package.py --source ПАПКА --refresh    то же для другой папки

В архив входят заметки, схема, README и настройки Obsidian с темой (_build/obsidian). Список закрытый:
файл, которого в нём нет, пропавший или изменённый файл останавливают сборку. Какие настройки брать, сказано
в SETTINGS: --refresh этот перечень не меняет, поэтому личные файлы Obsidian в архив не попадут. Одни и те же файлы дают
один и тот же архив байт в байт: время записей – дата редакции, концы строк – LF.

Файлы практикума – блоки кода из самих заметок. Какой блок в какой файл идёт, сказано в lab-files.json: заметка, язык
блока и строка, которая есть только в нём. Поэтому архив не расходится с текстом работ. Перечень файлов на странице
«Файлы практикума» обязан совпадать с архивом.

Коды выхода: 0 – готово; 1 – файлы расходятся со списком; 2 – неверный вызов; 3 – прочитать не удалось.
"""
import argparse
import hashlib
import io
import json
import os
import re
import sys
import zipfile
from pathlib import Path, PurePosixPath

from shared import Block, FenceError, SetupError, is_day, pieces, records

ROOT = Path(__file__).resolve().parents[1]
FOLDER = 'SCA-and-OSA'
KINDS = {'.md', '.canvas'}
SETTINGS = ('app.json', 'appearance.json', 'community-plugins.json', 'core-plugins.json', 'graph.json',
            *(f'plugins/{name}/data.json' for name in ('calendar', 'editing-toolbar', 'homepage', 'make-md', 'notebook-navigator', 'obsidian-icon-folder',
                                                       'obsidian-kanban', 'obsidian-minimal-settings', 'table-editor-obsidian')),
            *(f'themes/Blue Topaz Course/{name}' for name in ('LICENSE', 'README.md', 'manifest.json', 'theme.css')))
PUBLISHED = ('composition-analysis-national-standard-draft.docx', 'composition-analysis-national-standard-draft.pdf', 'sca-lab.zip', 'sca-osa-course.zip')
LAB_FOLDER = 'sca-lab'
LAB_PAGE = '00 Карты/Файлы практикума.md'
MONTHS = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split()


class PackageError(Exception):
    """Файлы расходятся со списком или не годятся для архива."""


def write(path, data):
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_bytes(data)
    os.replace(temporary, path)


def collect(source, obsidian):
    """{путь в архиве: содержимое}. Настройки Obsidian – только из SETTINGS, и все до одной: остальное в той папке – личное состояние автора."""
    for folder in (source, obsidian):
        if not folder.is_dir():
            raise FileNotFoundError(f'нет папки: {folder}')
    found = {}
    for file in sorted(source.rglob('*')):
        path = file.relative_to(source).as_posix()
        if file.is_dir() or any(part.startswith('.') for part in PurePosixPath(path).parts):
            continue
        if file.suffix not in KINDS:
            raise PackageError(f'{path}: в архиве курса бывают только заметки и схемы')
        found[path] = file
    extra = sorted({file.relative_to(obsidian).as_posix() for file in obsidian.rglob('*') if not file.is_dir()} - set(SETTINGS))
    if extra:
        raise PackageError(f'{obsidian.name}: этих файлов нет в перечне настроек SETTINGS, в архив они не идут: {", ".join(extra[:10])}. Уберите их или дополните перечень')
    found.update({'.obsidian/' + name: obsidian / name for name in SETTINGS})
    files = {}
    for path, file in found.items():
        if file.is_symlink():
            raise PackageError(f'{path}: ссылка вместо файла')
        try:
            files[path] = file.read_bytes().decode('utf-8-sig').replace('\r\n', '\n').encode()
        except UnicodeDecodeError as error:
            raise PackageError(f'{path}: файл не в UTF-8 ({error})') from error
    if 'README.md' not in files:
        raise PackageError('нет README.md: с него начинается архив')
    return files


def listing(files):
    return [{'path': name, 'sha256': hashlib.sha256(files[name]).hexdigest()} for name in sorted(files)]


def compare(files, manifest):
    now, known = ({item['path']: item['sha256'] for item in items} for items in (listing(files), manifest))
    problems = [f'нет в списке: {n}' for n in now if n not in known] + [f'пропал: {n}' for n in known if n not in now]
    problems += [f'изменён: {n}' for n in now if n in known and now[n] != known[n]]
    if problems:
        raise PackageError(f'файлы расходятся со списком course-sources.json ({len(problems)}): ' + '; '.join(problems[:10]) + '. Если правки верны, повторите с --refresh')


def edition(files):
    """Дата редакции – самая поздняя дата updated в заметках."""
    dates = {name: found[1].strip('"\'') for name, data in files.items() if name.endswith('.md') and not name.startswith('.obsidian/')
             for found in [re.match(r'---\n(?:(?!---\n).*\n)*?updated: *(\S+)', data.decode())] if found}
    wrong = [f'{name}: updated «{day}»' for name, day in dates.items() if not is_day(day)]
    if wrong:
        raise PackageError('ожидалась дата вида 2026-12-26, которая есть в календаре: ' + '; '.join(wrong[:5]))
    if not dates:
        raise PackageError('ни у одной заметки нет поля updated: дату редакции взять неоткуда')
    return max(dates.values())


def readme(files, day):
    year, month, date = day.split('-')
    when = f'Редакция от {int(date)} {MONTHS[int(month) - 1]} {year} года'
    text = files['README.md'].decode()
    text, replaced = re.subn(r'(?m)^Редакция от .*$', when, text, count=1)
    if not replaced:
        raise PackageError('README.md: нет строки «Редакция от …»')
    notes = sum(name.endswith('.md') and not name.startswith('.obsidian/') for name in files)
    schemes = sum(name.endswith('.canvas') for name in files)
    settings = sum(name.startswith('.obsidian/') for name in files)
    return text.rstrip('\n') + f'''

## Состав архива

Файлов: {len(files)}. Из них заметок: {notes}, схем Canvas: {schemes}, файлов настроек и темы Obsidian: {settings}. Тот же курс с поиском и готовыми схемами открыт на https://kapo.pikov.expert/. Лицензия темы Blue Topaz Course лежит рядом с ней: `.obsidian/themes/Blue Topaz Course/LICENSE`.

Это учебные материалы. Они не заменяют текст стандарта или приказа и не подтверждают соответствие конкретного продукта.
'''


def lab(files, spec):
    """{путь в sca-lab.zip: содержимое}. Каждому файлу соответствует ровно один блок кода заметки."""
    result = {}
    for item in spec:
        name, note = item['file'], item['note']
        if name in result:
            raise PackageError(f'lab-files.json: файл {name} назван дважды')
        if note not in files:
            raise PackageError(f'lab-files.json: для {name} нет заметки «{note}»')
        try:
            blocks = [p.code + '\n' for p in pieces(files[note].decode(), note) if isinstance(p, Block) and p.language == item['lang']]
        except FenceError as error:
            raise PackageError(str(error)) from error
        found = [b for b in blocks if item['has'] in b]
        if len(found) != 1:
            raise PackageError(f'{note}: для файла {name} подходит блоков {item["lang"]}: {len(found)}, нужен один со строкой «{item["has"]}»')
        result[name] = found[0].encode()
    if not result:
        raise PackageError('lab-files.json: список файлов практикума пуст')
    listed = set(re.findall(r'`([^`\s]+/[^`\s]+)`', '\n'.join(line for line in files.get(LAB_PAGE, b'').decode().splitlines() if line.startswith('|'))))
    if listed != set(result):
        raise PackageError(f'{LAB_PAGE}: таблица и архив расходятся: ' + ', '.join(sorted(listed ^ set(result))[:8]))
    return result


def pack(files, day, folder=FOLDER):
    stamp = (*map(int, day.split('-')), 0, 0, 0)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name in sorted(files):
            info = zipfile.ZipInfo(f'{folder}/{name}', stamp)
            info.compress_type, info.create_system, info.external_attr = zipfile.ZIP_DEFLATED, 3, 0o100644 << 16
            archive.writestr(info, files[name])
    return buffer.getvalue()


def main(argv=None):
    parser = argparse.ArgumentParser(description='Архив курса КАПО', epilog='Подробности – в начале файла.')
    parser.add_argument('--source', type=Path, help='папка с заметками (по умолчанию _build/course-source)')
    parser.add_argument('--root', type=Path, default=ROOT, help='папка сайта')
    parser.add_argument('--refresh', action='store_true', help='обновить список course-sources.json')
    args = parser.parse_args(argv)
    build, downloads = args.root / '_build', args.root / 'downloads'
    try:
        files = collect(args.source or build / 'course-source', build / 'obsidian')
        if not args.refresh:
            compare(files, records(build / 'course-sources.json', path=str, sha256=str))
        day = edition(files)
        works = lab(files, records(build / 'lab-files.json', file=str, note=str, lang=str, has=str))
        made = {'sca-lab.zip': pack(works, day, LAB_FOLDER), 'sca-osa-course.zip': pack({**files, 'README.md': readme(files, day).encode()}, day)}
        ready = {name: made.get(name) or (downloads / name).read_bytes() for name in PUBLISHED}
        if args.refresh:
            write(build / 'course-sources.json', (json.dumps(listing(files), ensure_ascii=False, indent=1) + '\n').encode())
        for name, data in made.items():
            write(downloads / name, data)
        write(downloads / 'SHA256SUMS.txt', ''.join(f'{hashlib.sha256(ready[name]).hexdigest()}  {name}\n' for name in PUBLISHED).encode())
    except PackageError as error:
        print(f'АРХИВ НЕ СОБРАН. {error}', file=sys.stderr)
        return 1
    except (SetupError, OSError) as error:
        print(f'СОБРАТЬ НЕ УДАЛОСЬ. {type(error).__name__}: {error}', file=sys.stderr)
        return 3
    print(f'архив курса: файлов {len(files)}, байт {len(made["sca-osa-course.zip"])}, редакция {day}; файлы практикума: {len(works)}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
