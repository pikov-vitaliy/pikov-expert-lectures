"""Презентации занятия: движок make_pptx.py без правок, здесь только палитра КАПО, источники, схемы и слайд с кодом.

    python -X utf8 lesson-pptx.py [N …] [--no-office] [--out ПАПКА]
"""
import importlib.util
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('build_lesson', HERE / 'build-lesson.py')
site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(site)
import make_pptx as engine
from core import BuildError

engine.SUBJECT = 'Композиционный анализ программного обеспечения'
COLORS = dict(dk1='0F242B', dk2='36505A', lt2='E8EEF0', accent1='0A5F73', accent2='17633F', accent3='A8331A', accent4='6F5000', accent5='573A9F', accent6='8BA0A7', hlink='0A5F73', folHlink='4F656D')
for role, value in COLORS.items():                                        # те же цвета – и в стилях картинок со схемами
    engine.SCHEME_CSS = re.sub('#' + engine.THEME[role], '#' + value, engine.SCHEME_CSS, flags=re.I)
engine.THEME.update(COLORS)
engine.ring = lambda order: ''
engine.LAYOUTS = {k: v for k, v in engine.LAYOUTS.items() if k != 'process'} | {'code': 'Заголовок и карточки'}
all_layouts = engine.layouts
engine.layouts = lambda order: [x for x in all_layouts(order) if not x['name'].startswith('Процесс')]
paint_theme = engine.theme_blob
engine.theme_blob = lambda blob: paint_theme(blob).replace('Сертификация процессов'.encode(), 'Композиционный анализ'.encode())


CIRCLE = re.compile(r'<circle(?P<head>[^>]*?) cx="(?P<x>[\d.]+)" cy="(?P<y>[\d.]+)" r="(?P<r>[\d.]+)"(?P<tail>[^>]*)/>')
MONO = .55                                                                # ширина знака Consolas в долях кегля


def arc(m):
    """Окружность дугами: движок обрезает рисунок по рамкам, надписям и линиям, окружностей он не видит и срезает им край."""
    x, y, r = (float(m[k]) for k in 'xyr')
    return f'<path{m["head"]}{m["tail"]} d="M{x - r:g} {y:g}a{r:g} {r:g} 0 1 0 {2 * r:g} 0a{r:g} {r:g} 0 1 0 {-2 * r:g} 0"/>'


class Pictures(engine.Pictures):
    """Файлов схем на диске нет: рисунок собирается из справочника и кладётся во временную папку движка."""

    def get(self, name, box, where):
        info, svg = context().art(name, where)
        folder = Path(engine.tempfile.mkdtemp(prefix='kapo-схемы-'))
        try:
            (folder / 'schemes').mkdir()
            (folder / 'schemes' / f'{name}.svg').write_text(CIRCLE.sub(arc, svg), encoding='utf-8')
            (folder / 'schemes' / f'{name}.json').write_text(site.json.dumps({'alt': info['alt'], 'text': info.get('text', [])}, ensure_ascii=False), encoding='utf-8')
            engine.SRC = folder
            return super().get(name, box, where)
        finally:
            engine.SRC = site.LESSONS
            engine.shutil_rmtree(folder)


def context(made=[]):
    if not made:
        site.fonts()
        made.append(site.Ctx())
    return made[0]


class Deck(engine.Deck):
    def __init__(self, n, pictures):
        self.lesson = site.load(site.LESSONS / 'lessons' / f'lesson-{n}.json')
        self.pictures, self.sources, self.total = pictures, context().sources, len(self.lesson['slides'])
        self.heading = engine.t(f'Занятие {n}. {self.lesson["title"]}')
        self.blocks = {b['id']: b['t'].split(': ')[0] for b in self.lesson['plan']}
        self.prs = engine.template(self.heading, [])

    def build(self):
        super().build()
        self.prs.core_properties.keywords = 'композиционный анализ; SBOM; SCA'
        return self


def code(self):
    """Фрагмент кода: моноширинный текст в одной рамке, выделенные строки – жирные и янтарные."""
    s, e = self.s, engine
    self.title()
    rows = s['code'].rstrip('\n').split('\n')
    q, room = self.strip_size(s.get('note'), lambda z: len(rows) * z * e.LINE + 28)
    wide = max(map(len, rows))
    z = self.fit([z for z in (18, 17, 16, 15, 14) if wide * z * MONO <= e.WIDE - 40] or [14], lambda z: len(rows) * z * e.LINE + 28, room, 'код')
    if wide * z * MONO > e.WIDE - 40:                                     # перенесённая строка вылезла бы из рамки на вывод под ней
        raise BuildError(f'{self.where}: строка кода из {wide} знаков не помещается на слайд даже кеглем {z}, разделите её')
    face = '<a:latin typeface="Consolas"/><a:cs typeface="Consolas"/></a:rPr>'
    line = lambda i, r: e.run(r, z, i in s.get('mark', []), e.AMBER if i in s.get('mark', []) else e.INK).replace('</a:rPr>', face) if r else f'<a:endParaRPr lang="ru-RU" sz="{z * 100}">{face[:-len("</a:rPr>")]}</a:endParaRPr>'
    paras = ''.join(e.para(line(i, r)) for i, r in enumerate(rows, 1))     # пробелы обычные: код из рамки копируют в редактор
    h = len(rows) * z * e.LINE + 28
    self.add(lambda *a, **k: e.shape(*a, **k).replace(' wrap="square"', ' wrap="none"'), 'Фрагмент файла', e.LEFT, e.TOP, e.WIDE, h, paras, fill=e.SOFT, line=e.RULE, inset=(18, 14, 18, 14))
    if s.get('note'):
        self.strip('Вывод', s['note'], e.TOP + h + e.GAP, e.BLUE, q)


engine.shutil_rmtree = __import__('shutil').rmtree
engine.Slide.code, engine.Deck, engine.Pictures = code, Deck, Pictures

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    argv = sys.argv[1:]
    if not any(x.isdigit() for i, x in enumerate(argv) if argv[i - 1:i] != ['--out']):
        argv = [str(x['n']) for x in context().lessons] + argv
    sys.exit(engine.main([*([] if '--out' in argv else ['--out', str(engine.ROOT / 'files')]), *argv]))
