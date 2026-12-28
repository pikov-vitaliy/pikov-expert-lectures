"""Вся сборка занятия по порядку: движок make_all.py без правок, здесь только состав шагов и архивов.

    python -X utf8 lesson-all.py            пересобрать устаревшее; нужны свободный PowerPoint и Word
    python -X utf8 lesson-all.py --force    пересобрать всё
    python -X utf8 lesson-all.py --check    ничего не менять, назвать устаревшее; хватает стандартной библиотеки
    python -X utf8 lesson-all.py --zip      собрать только архивы: их нет в git
"""
import json
import os
import sys
import tempfile
from pathlib import Path

import make_all as engine

SRC = engine.ROOT / '_src'
FOUR = tuple(sorted(int(p.stem[7:]) for p in (SRC / 'lessons').glob('lesson-*.json')))
PRACTICE = '''calc/calc.py gate/bom.json gate/check.py gate/gate.sh gate/licenses.py gate/pravka-license.json gate/pravka-purl.json lab/bom.json lab/check.py lab/pravka-1.json lab/pravka-2.json lab/pravka-3.json
lab/pravka-4.json lab/schema_check.py p23/run.sh p23/run2.sh p30/expiry.py p35/openvex.json p41/catalog-a.json p41/catalog-b.json syft/demo/node_modules/semver/package.json syft/package-lock.json'''.split()      # опись: по ней видно, что файл потерян
PDF, PPTX, PROMPTER = ([f'files/{name.format(n)}' for n in FOUR] for name in ('slides-{}.pdf', 'lesson-{}.pptx', 'prompter-{}.html'))
PROMPTER.append('files/prompter-all.html')
DOCS = [f'files/{x}' for x in ('workbook.docx', 'workbook.pdf', 'blanks.docx', 'teacher-plan.docx', 'teacher-plan.pdf')]
HTML = ['index.html', 'teacher.html', 'prompter-all.html', *(f'{k}-{n}.html' for k in ('lesson', 'slides', 'prompter') for n in FOUR)]
CODE = ['_build/[!t]*.py', '../assets/tokens.css', '../assets/theme.js', '../assets/fonts/*', '../_build/home-data.json', '../_build/hero_svg.py', '../_build/scheme_svg.py', '../_build/shared.py', '_build/read-notes.json']      # все сборщики, кроме test_lesson.py, и модули справочника, которые рисуют обложку и схемы; read-notes.json: только те заметки, из которых взят материал
TEXT = ['_src/lessons/*', '_src/schemes/*', '_src/day.json', 'assets/*']
COMMON = ['../_build/build-library.py', '_src/kit/*', '_src/qa.json', '_src/norms.json', '_src/norm-texts.json', '_src/practice/**/*']                  # кроме слайдов, общий суфлёр берёт вопросы, нормы, раздатки, листинги «Практики» и значок сайта; его копия без сети лежит в архиве

engine.TEXT.add('.sh')                                                   # сценарии в архиве – всегда с LF, иначе Bash их не выполнит
engine.SITE, engine.PROMPTER = 'https://kapo.pikov.expert/lesson/', PROMPTER


def edition(root):
    """Редакция архивов – та же, что внизу страниц: дата последней правки справочника. Ею помечены и файлы в архиве."""
    pages = json.loads((root.parent / '_build/library-index.json').read_text(encoding='utf-8'))
    return tuple(map(int, max(x['updated'] for x in pages if x.get('updated')).split('-')))


engine.edition = edition
engine_fit = engine.fit


def fit(root):
    """До первой записи проверены и сами данные: слайды, вопросы, нормы, день – сборкой страниц в памяти, раздатки и презентации – пробной сборкой в стороне, без Word и PowerPoint.
    Иначе отказ пришёл бы после того, как часть готовых файлов уже сменилась."""
    engine_fit(root)
    with tempfile.TemporaryDirectory(prefix='kapo-probe-') as aside:
        for command in (['build-lesson.py', '--ready'], ['lesson-docs.py', '--no-office', '--out', aside], ['lesson-pptx.py', '--no-office', '--out', aside]):
            if engine.run(root, command):
                raise SystemExit(f'ОШИБКА: данные не годятся, {command[0]} их не принял, готовые файлы не тронуты. Исправьте названное выше и повторите')


engine.fit = fit
engine.STUDENT = {'Рабочая тетрадь.docx': 'workbook.docx', 'Рабочая тетрадь.pdf': 'workbook.pdf', 'Бланки.docx': 'blanks.docx', **{f'После занятия/Слайды занятия {n}.pdf': f'slides-{n}.pdf' for n in FOUR},
                  **{f'Практика/{name}': f'../_src/practice/{name}' for name in PRACTICE}}
engine.TEACHER = {'План преподавателя.docx': 'teacher-plan.docx', 'План преподавателя.pdf': 'teacher-plan.pdf',
                  **{f'Презентации/Занятие {n}.pptx': f'lesson-{n}.pptx' for n in FOUR}, 'Суфлёр/Все занятия.html': 'prompter-all.html', **{f'Суфлёр/Занятие {n}.html': f'prompter-{n}.html' for n in FOUR},
                  **{f'Слушателям/{name}': file for name, file in engine.STUDENT.items()}}
engine.README = {'student': '''Композиционный анализ. Материалы слушателя
Редакция от {date}. Новая редакция: {site}

Рабочая тетрадь – задания занятий, DOCX для заполнения и PDF для печати
Бланки – чистые формы для своей работы
Практика – файлы для заданий, папка называется так же, как в задании
После занятия – слайды с разборами заданий. Откройте их, когда свои ответы уже записаны
''', 'teacher': '''Композиционный анализ. Материалы преподавателя
Редакция от {date}. Новая редакция: {site}teacher.html

План преподавателя – ход занятий по минутам, ответы и критерии
Презентации – слайды в PowerPoint, речь лежит в заметках
Суфлёр – «Все занятия» на весь день: слайды с речью, вопросы, нормы, план и материалы; рядом отдельный файл на каждое занятие. Открываются в браузере без сети
Слушателям – всё, что получает слушатель

Перед тем как отдать слушателям PPTX, удалите заметки или раздайте слайды в PDF.
'''}
ZIPS = [f'files/{k}.zip' for k in engine.README]
engine.STEPS = {
    'слайды PDF': (['build-lesson.py'], ['lesson-media.py'], [*TEXT, *CODE], PDF),
    'презентации': (None, ['lesson-pptx.py'], [*TEXT, *CODE], PPTX),
    'раздатки': (None, ['lesson-docs.py'], ['_src/kit/*', '_src/practice/**/*', *CODE, '_build/office.ps1', '../_build/library-index.json'], DOCS),
    'архивы': (['build-lesson.py'], engine.make_zips, [*PDF, *PPTX, *DOCS, *PROMPTER, *COMMON, '_build/lesson-all.py', '_build/make_all.py', '../_build/library-index.json'], ZIPS),
    'страницы': (None, ['build-lesson.py'], [*TEXT, *COMMON, *CODE, '../_build/library-index.json', *PDF, *PPTX, *DOCS, *ZIPS], HTML + PROMPTER),
}


def gaps():
    """Чего не хватает до полного комплекта. Без этой сверки архив молча собрался бы без потерянного файла или занятия."""
    def refuse(error):
        raise error                                                      # папку не прочитать – это не «файлов нет»
    folder = SRC / 'practice'
    found = {(Path(top) / name).relative_to(folder).as_posix() for top, _, names in os.walk(folder, onerror=refuse) for name in names} if folder.exists() else set()
    if not FOUR or not found:
        return [f'занятий {len(FOUR)}, файлов «Практики» {len(found)}, собирать нечего. Проверьте {SRC}']
    days = sorted(map(int, json.loads((SRC / 'day.json').read_text(encoding='utf-8'))['lessons']))
    return ([f'в «Практике» нет файлов: {", ".join(sorted({*PRACTICE} - found))}. Верните их из git'] if {*PRACTICE} - found else []) + (
        [f'в «Практике» лишние файлы: {", ".join(sorted(found - {*PRACTICE}))}. Уберите их или внесите в опись PRACTICE в lesson-all.py'] if found - {*PRACTICE} else []) + (
        [f'в day.json описаны занятия {days}, а файлы lesson-N.json есть для {list(FOUR)}'] if days != list(FOUR) else [])


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        lost = gaps()
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as x:
        lost = [f'комплект не прочитать: {type(x).__name__}: {x}. Проверьте {SRC}']
    if lost:
        print('\n'.join(f'ОШИБКА: {x}' for x in lost))
        sys.exit(3)
    sys.exit(engine.main(sys.argv[1:]))
