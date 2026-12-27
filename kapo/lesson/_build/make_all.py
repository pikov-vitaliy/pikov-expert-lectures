"""Весь сайт одной командой и проверка, что каждый готовый файл собран из нынешних исходников.

  python _build/make_all.py            пересобрать устаревшее: слайды PDF, презентации, раздатки, архивы, страницы
  python _build/make_all.py --force    пересобрать всё
  python _build/make_all.py --check    ничего не менять, назвать устаревшие, потерянные и подменённые файлы
  python _build/make_all.py --zip      собрать только архивы: их нет в git, перед выпуском их делают из готовых файлов, если те не устарели

Из чего собран каждый файл, записано в _build/files.json. Для --check и --zip хватает стандартной библиотеки Python.
Перед сборкой build.py --ready проверяет, годятся ли данные к выпуску: при отказе ни один готовый файл не меняется.
Коды выхода: 0 – всё свежее, 1 – есть устаревшее (только --check), 2 – неверный вызов, 3 – не собралось, нет доступа к файлу, запись повреждена или уже идёт другая сборка.
От build.py --draft принимаются только коды 0 – собрано и 4 – страницы записаны, не хватает файлов для скачивания, которые ещё предстоит сделать.
"""
import hashlib
import importlib.util
import io
import json
import lzma
import os
import re
import subprocess
import sys
import zipfile
import zlib
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RECORD, LOCK = '_build/files.json', '_build/make_all.lock'
FOUR = (1, 2, 3, 4)
SITE = 'https://fstec-sdlc.pikov.expert/'
BLOCK = 'блок «Что дальше» из _PROJECT/related-materials.json'        # исходник лежит вне папки сайта, см. block()

STUDENT = {'Рабочая тетрадь.docx': 'workbook.docx', 'Рабочая тетрадь.pdf': 'workbook.pdf', 'Бланки.docx': 'blanks.docx',
           '25 процессов, 118 требований, 51 документ.xlsx': 'processes.xlsx', 'Самопроверка.pdf': 'selfcheck.pdf',
           **{f'Слайды/Занятие {n}.pdf': f'slides-{n}.pdf' for n in FOUR}}
TEACHER = {'План преподавателя.docx': 'teacher-plan.docx', 'План преподавателя.pdf': 'teacher-plan.pdf',
           **{f'Презентации/Занятие {n}.pptx': f'lesson-{n}.pptx' for n in FOUR}, 'Суфлёр/Все занятия.html': 'prompter-all.html', **{f'Суфлёр/Занятие {n}.html': f'prompter-{n}.html' for n in FOUR},
           **{f'Слушателям/{name}': file for name, file in STUDENT.items()}}
README = {'student': '''Сертификация процессов безопасной разработки. Материалы слушателя
Редакция от {date}. Новая редакция: {site}lessons.html

Рабочая тетрадь – задания к четырём занятиям, DOCX для заполнения и PDF для печати
Слайды – по файлу на каждое занятие
Бланки – образцы форм: заявка, карточка процесса и другие
Таблица XLSX – 25 процессов, 118 требований, артефакты, 51 документ и самопроверка
Самопроверка – 30 вопросов на бумаге
''', 'teacher': '''Сертификация процессов безопасной разработки. Материалы преподавателя
Редакция от {date}. Новая редакция: {site}teacher.html

План преподавателя – ход занятий по минутам, ответы к заданиям, вопросы слушателей
Презентации – слайды в PowerPoint, речь лежит в заметках
Суфлёр – «Все занятия» на весь день: слайды с речью, вопросы, нормы, план и материалы; рядом отдельный файл на каждое занятие. Открываются в браузере без сети
Слушателям – всё, что получает слушатель: тетрадь, слайды PDF, бланки, таблица, самопроверка

Перед тем как отдать слушателям PPTX, удалите заметки или раздайте слайды в PDF.
'''}


def edition(root):
    """Дата редакции сайта: ею помечены файлы в архивах, чтобы архив не менялся от каждой пересборки."""
    return tuple(map(int, re.search(r"(?m)^VERSION = '(\d{4})-(\d\d)-(\d\d)'", (root / '_build/core.py').read_text(encoding='utf-8')).groups()))


def content(root, kind):
    """Что должно лежать в архиве: имя, дата, содержимое – по порядку имён."""
    day, files = edition(root), root / 'files'
    readme = README[kind].format(date='{2:02}.{1:02}.{0}'.format(*day), site=SITE).replace('\n', '\r\n').encode('utf-8')
    parts = {'Прочитайте.txt': readme, **{name: plain(files / f) for name, f in {'student': STUDENT, 'teacher': TEACHER}[kind].items()}}
    return [(name, (*day, 0, 0, 0), parts[name]) for name in sorted(parts)]


def make_zips(root):
    for kind in README:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as z:
            for name, date, data in content(root, kind):
                info = zipfile.ZipInfo(name, date)
                info.compress_type, info.external_attr, info.create_system = zipfile.ZIP_DEFLATED, 0o644 << 16, 3
                z.writestr(info, data, compresslevel=9)
        save(root / f'files/{kind}.zip', buf.getvalue())


def unzip(path):
    """Что лежит в архиве: имя, дата, содержимое. None – это не архив или он испорчен."""
    data = path.read_bytes()
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            return [(i.filename, i.date_time, z.read(i)) for i in z.infolist()]
    except (zipfile.BadZipFile, zlib.error, lzma.LZMAError, OSError, EOFError, ValueError, RuntimeError):        # так zipfile отвечает на обрывок, порчу и пароль
        return None                         # причина: None – ответ «испорчен», его сверяют digest и check


COMMON = ['_build/core.py', '_build/schemes.py']
BUILD = [*COMMON, '_build/build.py', '_build/prompter_all.py', '_build/route_svg.py', '_build/slides.py', '_build/tables.py']
DECK = ['_src/lessons/*', '_src/schemes/*', '_src/data/*', 'assets/*.css', 'assets/*.js', 'assets/fonts/*', *BUILD]        # из чего build.py делает показ слайдов и суфлёр; от страниц в суфлёре зависят номера схем s1, s2…, на слайдах их не видно
PDF, PPTX = [f'files/slides-{n}.pdf' for n in FOUR] + ['assets/og.png'], [f'files/lesson-{n}.pptx' for n in FOUR]
DOCS = [f'files/{n}' for n in ('workbook.docx', 'workbook.pdf', 'blanks.docx', 'teacher-plan.docx', 'teacher-plan.pdf', 'processes.xlsx', 'selfcheck.pdf')]
ZIPS, PROMPTER = [f'files/{k}.zip' for k in README], [f'files/prompter-{n}.html' for n in (*FOUR, 'all')]
HTML = [f'{n}.html' for n in 'index path guide processes audit prepare after lessons teacher sources'.split()] + [f'{k}-{n}.html' for k in ('lesson', 'slides', 'prompter') for n in FOUR] + ['prompter-all.html']
# шаг: что запустить, из чего собрано, что получается; порядок важен – страницы показывают размеры файлов, поэтому они последние
STEPS = {
    'слайды PDF': (['build.py', '--draft'], ['make_media.py'], [*DECK, '_build/make_media.py'], PDF),
    'презентации': (None, ['make_pptx.py'], ['_src/lessons/*', '_src/schemes/*', '_src/data/sources.json', '_src/data/route.json', 'assets/fonts/*', *COMMON, '_build/make_pptx.py'], PPTX),
    'раздатки': (None, ['make_files.py'], ['_src/kit/*', *[f'_src/data/{n}.json' for n in ('docs51', 'matrix', 'processes', 'route', 'selfcheck', 'sources')], '_src/pages/prepare.html', '_build/core.py', '_build/tables.py', '_build/make_files.py', '_build/make_docs.py', '_build/make_xlsx.py', '_build/office.py', '_build/office.ps1'], DOCS),
    'архивы': (['build.py', '--draft'], make_zips, [*PDF[:4], *PPTX, *DOCS, *PROMPTER, *DECK, '_src/kit/*', '_src/pages/*', '_build/make_all.py'], ZIPS),
    'страницы': (None, ['build.py'], ['_src/*/*', 'assets/*.css', 'assets/*.js', 'assets/fonts/*', *BUILD, *PDF, *PPTX, *DOCS, *ZIPS, BLOCK], HTML + PROMPTER),
}
TEXT = {'.json', '.html', '.svg', '.css', '.js', '.py', '.ps1', '.txt'}


def save(path, data):
    tmp = path.with_name(f'{path.name}.{os.getpid()}.tmp')
    try:
        tmp.write_bytes(data)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def plain(path):
    """Содержимое файла; у текстов переносы строк одинаковые, потому что git в Windows может записать CRLF."""
    data = path.read_bytes()
    return data.replace(b'\r\n', b'\n') if path.suffix in TEXT else data


def short(data):
    return hashlib.sha256(data).hexdigest()[:16]


def digest(path):
    """У архива – сумма содержимого: сжатые байты зависят от версии Python, а содержимое нет."""
    if path.suffix != '.zip':
        return short(plain(path))
    inside = unzip(path)
    return short(plain(path)) if inside is None else short(repr([(name, date, short(data)) for name, date, data in inside]).encode('utf-8'))


def block(root):
    """Сумма того, что общий сценарий сайта вставит в первую страницу. Файлы целиком не сравниваются: в них подписи
    всех материалов, и правка чужой подписи не должна требовать пересборки этого сайта."""
    shared, page = root.parent / '_PROJECT', 'fstec-sdlc/index.html'
    spec = importlib.util.spec_from_file_location('related_materials_now', shared / 'related_materials.py')
    related = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(related)
    try:
        config = related.load(root.parent)
        before = config['pages'][page]['before']
        return short(related.apply(f'<html lang="ru"><head></head>{before}', page, config).encode('utf-8'))
    except KeyError as x:
        raise SystemExit(f'ОШИБКА: _PROJECT/related-materials.json: для {page} нет записи {x}') from None
    except related.RelatedError as x:
        raise SystemExit(f'ОШИБКА: блок «Что дальше»: {x}') from None


def sums(root, patterns):
    """Суммы файлов по образцам. Образец, под который ничего не попало, – потерянный исходник, а не пустое место."""
    out = {}
    for p in patterns:
        if p == BLOCK:
            out[p] = block(root)
            continue
        found = sorted(f for f in root.glob(p) if f.is_file() and f.suffix != '.tmp')
        if not found:
            out[p] = None
        for f in found:
            out[f.relative_to(root).as_posix()] = digest(f)
    return out


def once(pairs):
    """Запись JSON без повторов ключа: после слияния веток их бывает по два, и json.loads молча берёт последний."""
    out = dict(pairs)
    if len(out) < len(pairs):
        raise ValueError('повторяется ключ ' + ', '.join(sorted({k for k, _ in pairs if [x for x, _ in pairs].count(k) > 1})))
    return out


def no_number(t):
    raise ValueError(f'{t} – не число для JSON')


def read_record(root):
    path = root / RECORD
    if not path.exists():
        return {}
    try:
        record = json.loads(path.read_text(encoding='utf-8'), parse_constant=no_number, object_pairs_hook=once)
        return {step: ({**r['из']}, {**r['файлы']}) for step, r in record.items()}
    except (ValueError, KeyError, TypeError, AttributeError) as x:
        raise SystemExit(f'ОШИБКА: {RECORD} повреждён ({type(x).__name__}: {x}). Удалите его и запустите python _build/make_all.py --force') from None


def write_record(root, record):
    text = json.dumps({step: {'из': a, 'файлы': b} for step, (a, b) in record.items()}, ensure_ascii=False, indent=1, allow_nan=False) + '\n'
    save(root / RECORD, text.encode('utf-8'))


def stale(root, step, record, skip=()):
    """Почему шаг пора повторить: список строк, пустой – всё свежее. skip – исходники, на которые не смотреть."""
    _, _, patterns, files = STEPS[step]
    if step not in record:
        return [f'{step}: ещё не собирали']
    was, made = record[step]
    was, now = ({p: v for p, v in x.items() if p not in skip} for x in (was, sums(root, patterns)))
    out = [f'{step}: нет исходника {p}' for p, v in now.items() if v is None]
    out += [f'{step}: после сборки {"изменился" if p in was and p in now else "появился" if p in now else "пропал"} {p}' for p in sorted({*was, *now}) if was.get(p) != now.get(p) and (p not in now or now[p])]
    for f in files:
        path = root / f
        if not path.exists():
            out.append(f'{step}: нет файла {f}')
        elif made.get(f) != digest(path):
            out.append(f'{step}: {f} не тот, что собрали')
    return out


def run(root, command):
    p = subprocess.run([sys.executable, '-X', 'utf8', str(root / '_build' / command[0]), *command[1:]], cwd=root, capture_output=True, text=True, encoding='utf-8', errors='replace')
    print('\n'.join('   ' + line for line in (p.stdout + p.stderr).strip().splitlines()[-14:]))
    return p.returncode


def steady(step, was, now, own=()):
    """Исходники не менялись, пока шаг шёл: иначе в запись попали бы суммы не тех файлов, из которых он собран."""
    moved = [p for p in sorted({*was, *now}) if was.get(p) != now.get(p) and p not in own]
    if moved:
        raise SystemExit(f'ОШИБКА: {step}: во время сборки изменились исходники: {", ".join(moved)}. Запустите python _build/make_all.py ещё раз')


def numbers(root, files):
    """Номера файлов на диске. Каждый сборщик пишет новый файл рядом и ставит его на место прежнего, поэтому после записи номер другой; время изменения бывает прежним."""
    return {f: (root / f).stat().st_ino if (root / f).exists() else None for f in files}


@contextmanager
def alone(root):
    """Две сборки сразу портили бы друг другу файлы и запись о них: вторая получает отказ."""
    path = root / LOCK
    try:
        with path.open('x', encoding='utf-8') as f:
            f.write(str(os.getpid()))
    except FileExistsError:
        raise SystemExit(f'ОШИБКА: другая сборка уже идёт, процесс {path.read_text(encoding="utf-8") or "неизвестен"}. Дождитесь её. Если такого процесса нет, прошлую сборку оборвали: удалите {LOCK} и повторите') from None
    try:
        yield
    finally:
        path.unlink()


def trial_step():
    """Черновой запуск сборщика страниц, если он в этой сборке есть: такой прощает пробные строки."""
    return next((before for before, *_ in STEPS.values() if before and '--draft' in before), None)


def fit(root):
    """До первой записи: исходники всех шагов на месте, данные годятся к выпуску. Иначе черновые шаги заменили бы готовые страницы и архивы пробными, а отказ пришёл бы только в конце."""
    made = {f for *_, files in STEPS.values() for f in files}
    for step, (_, _, patterns, _) in STEPS.items():
        lost = [p for p, v in sums(root, patterns).items() if v is None and p not in made and p not in PROMPTER]
        if lost:
            raise SystemExit(f'ОШИБКА: {step}: нет исходников: {", ".join(lost)}. Готовые файлы не тронуты')
    draft = trial_step()
    if draft and run(root, [draft[0], '--ready', *[f for *_, files in STEPS.values() for f in files if f.startswith('files/')]]):
        raise SystemExit('ОШИБКА: данные не годятся к выпуску, готовые файлы не тронуты. Исправьте названное выше и повторите')


def pack(root):
    """Только архивы. Остальные файлы сначала сверяются с записью о сборке: устаревшее и пробное в архив не попадает."""
    record = read_record(root)
    if record or trial_step():
        old = [line for step in STEPS if step != 'архивы' for line in stale(root, step, record, skip=STEPS['архивы'][3])]
        if old:
            raise SystemExit('\n'.join(['ОШИБКА: архивы не собраны: файлы для них устарели или собраны не до конца. Запустите python _build/make_all.py', *old[:6]]))
    else:                                   # черновиков у такого сайта нет, но и сверить файлы не с чем
        print(f'ВНИМАНИЕ: записи {RECORD} нет, свежесть файлов не проверена')
    make_zips(root)


def build(root, force=False):
    record = read_record(root)
    if force or any(stale(root, step, record) for step in STEPS):
        fit(root)
    for step, (before, action, patterns, files) in STEPS.items():
        why = stale(root, step, record)
        if not (why or force):
            print(f'{step}: свежие')
            continue
        print('\n'.join(why[:6]) or f'{step}: собираю заново')
        first = sums(root, patterns)
        lost = [p for p, v in first.items() if v is None and p not in PROMPTER]
        if lost:
            raise SystemExit(f'ОШИБКА: {step}: нет исходников: {", ".join(lost)}')
        if before and run(root, before) not in (0, 4):
            raise SystemExit(f'ОШИБКА: {step}: сначала исправьте страницы, {" ".join(before)} их не собрал')
        was, old = sums(root, patterns), numbers(root, files)
        steady(step, first, was, own=PROMPTER)               # суфлёры пишет сама черновая сборка
        if callable(action):
            action(root)
        elif run(root, action):
            raise SystemExit(f'ОШИБКА: {step}: {action[0]} завершился с ошибкой')
        new = numbers(root, files)
        gone = [f for f in files if new[f] is None]
        if gone:
            raise SystemExit(f'ОШИБКА: {step}: не появились {", ".join(gone)}')
        kept = [f for f in files if new[f] == old[f]]
        if kept:
            raise SystemExit(f'ОШИБКА: {step}: генератор не записал {", ".join(kept)}: на месте файлы прошлой сборки')
        steady(step, was, sums(root, patterns))
        record[step] = (was, {f: digest(root / f) for f in files})
        write_record(root, record)
    late = [line for step in STEPS for line in stale(root, step, record)]
    if late:                                # правка пришла, когда шаг с этим файлом уже прошёл
        raise SystemExit('\n'.join(['ОШИБКА: пока шла сборка, файлы изменились. Запустите python _build/make_all.py ещё раз', *late[:6]]))
    return 0


def check(root):
    record = read_record(root)
    bad = [line for step in STEPS for line in stale(root, step, record)]
    for kind in README:
        try:
            if unzip(root / f'files/{kind}.zip') != content(root, kind):
                bad.append(f'архивы: в files/{kind}.zip лежит не то, что в files/')
        except FileNotFoundError:
            continue                        # какого файла нет, уже сказано выше
    print('\n'.join(['УСТАРЕЛО: ' + b for b in bad]))
    print(f'шагов {len(STEPS)}, файлов {sum(len(s[3]) for s in STEPS.values())}, замечаний {len(bad)}')
    return 1 if bad else 0


def main(argv, root=ROOT):
    if argv not in ([], ['--force'], ['--check'], ['--zip']):
        print(__doc__)
        return 2
    try:
        if argv == ['--check']:
            return check(root)
        with alone(root):
            if argv != ['--zip']:
                return build(root, force=argv == ['--force'])
            pack(root)
            print('\n'.join(f'files/{kind}.zip: файлов {len(unzip(root / f"files/{kind}.zip"))}, {(root / f"files/{kind}.zip").stat().st_size // 1024} КБ' for kind in README))
            return 0
    except FileNotFoundError as x:
        print(f'ОШИБКА: нет файла {x.filename}. Запустите python _build/make_all.py')
        return 3
    except OSError as x:
        print(f'ОШИБКА: {x.filename2 or x.filename or "диск"}: {x.strerror}. Проверьте доступ и место на диске, закройте файл в других программах и повторите')
        return 3
    except SystemExit as x:
        print(x)
        return 3


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
