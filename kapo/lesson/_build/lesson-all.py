"""Вся сборка занятия по порядку: движок make_all.py без правок, здесь только состав шагов и архивов.

    python -X utf8 lesson-all.py            пересобрать устаревшее; нужны свободный PowerPoint и Word
    python -X utf8 lesson-all.py --force    пересобрать всё
    python -X utf8 lesson-all.py --check    ничего не менять, назвать устаревшее; хватает стандартной библиотеки
    python -X utf8 lesson-all.py --zip      собрать только архивы: их нет в git
"""
import sys

import make_all as engine

SRC = engine.ROOT / '_src'
FOUR = tuple(sorted(int(p.stem[7:]) for p in (SRC / 'lessons').glob('lesson-*.json')))
PRACTICE = sorted(p.relative_to(SRC / 'practice').as_posix() for p in (SRC / 'practice').rglob('*') if p.is_file())
PDF, PPTX, PROMPTER = ([f'files/{name.format(n)}' for n in FOUR] for name in ('slides-{}.pdf', 'lesson-{}.pptx', 'prompter-{}.html'))
DOCS = [f'files/{x}' for x in ('workbook.docx', 'workbook.pdf', 'blanks.docx', 'teacher-plan.docx', 'teacher-plan.pdf')]
HTML = ['index.html', 'teacher.html', *(f'{k}-{n}.html' for k in ('lesson', 'slides', 'prompter') for n in FOUR)]
CODE = ['_build/[!t]*.py', '../assets/tokens.css', '../assets/theme.js', '../assets/fonts/*', '../_build/home-data.json', '_build/read-notes.json']      # все сборщики, кроме test_lesson.py; read-notes.json: только те заметки, из которых взят материал
TEXT = ['_src/lessons/*', '_src/schemes/*', '_src/day.json', 'assets/*']

engine.TEXT.add('.sh')                                                   # сценарии в архиве – всегда с LF, иначе Bash их не выполнит
engine.SITE, engine.PROMPTER = 'https://kapo.pikov.expert/lesson/', PROMPTER
engine.edition = lambda root: (2026, 12, 27)                             # дата файлов в архивах; менять вместе с содержанием занятий
engine.STUDENT = {'Рабочая тетрадь.docx': 'workbook.docx', 'Рабочая тетрадь.pdf': 'workbook.pdf', 'Бланки.docx': 'blanks.docx', **{f'Слайды/Занятие {n}.pdf': f'slides-{n}.pdf' for n in FOUR},
                  **{f'Практика/{name}': f'../_src/practice/{name}' for name in PRACTICE}}
engine.TEACHER = {'План преподавателя.docx': 'teacher-plan.docx', 'План преподавателя.pdf': 'teacher-plan.pdf',
                  **{f'Презентации/Занятие {n}.pptx': f'lesson-{n}.pptx' for n in FOUR}, **{f'Суфлёр/Занятие {n}.html': f'prompter-{n}.html' for n in FOUR},
                  **{f'Слушателям/{name}': file for name, file in engine.STUDENT.items()}}
engine.README = {'student': '''Композиционный анализ. Материалы слушателя
Редакция от {date}. Новая редакция: {site}

Рабочая тетрадь – задания занятий, DOCX для заполнения и PDF для печати
Слайды – по файлу на каждое занятие
Бланки – чистые формы для своей работы
Практика – файлы для заданий, папка называется так же, как в задании
''', 'teacher': '''Композиционный анализ. Материалы преподавателя
Редакция от {date}. Новая редакция: {site}teacher.html

План преподавателя – ход занятий по минутам, ответы и критерии
Презентации – слайды в PowerPoint, речь лежит в заметках
Суфлёр – речь к каждому слайду, открывается в браузере без сети
Слушателям – всё, что получает слушатель

Перед тем как отдать слушателям PPTX, удалите заметки или раздайте слайды в PDF.
'''}
ZIPS = [f'files/{k}.zip' for k in engine.README]
engine.STEPS = {
    'слайды PDF': (['build-lesson.py'], ['lesson-media.py'], [*TEXT, *CODE], PDF),
    'презентации': (None, ['lesson-pptx.py'], [*TEXT, *CODE], PPTX),
    'раздатки': (None, ['lesson-docs.py'], ['_src/kit/*', '_src/practice/**/*', *CODE, '_build/office.ps1', '../_build/library-index.json'], DOCS),
    'архивы': (None, engine.make_zips, [*PDF, *PPTX, *DOCS, *PROMPTER, '_src/practice/**/*', '_build/lesson-all.py', '_build/make_all.py'], ZIPS),
    'страницы': (None, ['build-lesson.py'], [*TEXT, '_src/kit/*', *CODE, '../_build/library-index.json', '../_build/build-library.py', *PDF, *PPTX, *DOCS, *ZIPS], HTML + PROMPTER),
}

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    if not FOUR or not PRACTICE:
        print(f'ОШИБКА: занятий {len(FOUR)}, файлов «Практики» {len(PRACTICE)}, собирать нечего. Проверьте {SRC}')
        sys.exit(3)
    sys.exit(engine.main(sys.argv[1:]))
