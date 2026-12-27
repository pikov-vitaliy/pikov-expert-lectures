"""Проверка готовых презентаций: то ли в них, что лежит в данных занятий.

  python -X utf8 _build/test_pptx.py [ПАПКА]

ПАПКА – где лежат lesson-1.pptx … lesson-4.pptx, по умолчанию files.
Список слов, которых не должно быть на сайте, лежит вне репозитория:
путь к нему передают через переменную окружения PRIVATE_WORDS. Без неё проба слов пропускается, и это видно в итоге.
Ожидаемое берётся прямо из _src, функции сборщика для него не используются. В конце печатается, сколько всего сверено.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from lxml import etree
from pptx import Presentation

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / '_build'))
FILES = ROOT / 'files'
LESSONS = (1, 2, 3, 4)
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
P = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
SMALL, TINY = 14, 10                       # самый мелкий текст на слайде; источники и номер
TINY_PLACES = {11, 12}                     # idx заполнителей: источники, номер слайда
SERVICE = {'id', 'b', 'kind', 'min', 'src', 'say', 'qa', 'warn', 'notes', 'scheme', 'layer', 'n', 'task', 'time', 'from', 'tone', 'good'}  # не текст слайда или проверяется отдельно
DONE = {}


def count(name, n=1):
    DONE[name] = DONE.get(name, 0) + n


def plain(text):
    """Неразрывные пробелы и дефисы, переводы строк и двойные пробелы для сверки не важны."""
    return re.sub(r'\s+', ' ', str(text).replace('\u2011', '-')).strip()


def leaves(value):
    if isinstance(value, dict):
        for k, v in value.items():
            if k not in SERVICE:
                yield from leaves(v)
    elif isinstance(value, list):
        for v in value:
            yield from leaves(v)
    elif isinstance(value, str) and value:
        yield value


def texts(root):
    """Текст каждого абзаца под этим узлом, поля вроде номера слайда тоже."""
    return [plain(''.join(x.text or '' for x in p.iter(A + 't'))) for p in root.iter(A + 'p')]


def style_size(style):
    el = None if style is None else style.find(A + 'lvl1pPr/' + A + 'defRPr')
    return None if el is None or not el.get('sz') else int(el.get('sz')) / 100


def inherited(shape, slide):
    """Кегль надписи, если у самих букв он не указан: своя надпись, макет, образец."""
    places = [shape.element]
    kind = 'otherStyle'
    if shape.is_placeholder:
        idx = shape.placeholder_format.idx
        kind = 'titleStyle' if idx == 0 else 'bodyStyle'
        places += [x.element for x in slide.slide_layout.placeholders if x.placeholder_format.idx == idx]
        want = shape.element.find(f'.//{P}ph').get('type', 'body')
        places += [x.element for x in slide.slide_layout.slide_master.placeholders if x.element.find(f'.//{P}ph').get('type', 'body') == want]
    for el in places:
        size = style_size(el.find(f'{P}txBody/{A}lstStyle'))
        if size:
            return size
    return style_size(slide.slide_layout.slide_master.element.find(f'{P}txStyles/{P}{kind}')) or 18


class Decks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.decks = {}
        for n in LESSONS:
            data = json.loads((ROOT / f'_src/lessons/lesson-{n}.json').read_text(encoding='utf-8'))
            path = FILES / f'lesson-{n}.pptx'
            cls.decks[n] = (data, Presentation(str(path)), path)

    def slides(self):
        """Пары «данные – слайд» с названием места для сообщений."""
        for n, (data, prs, _) in self.decks.items():
            self.assertTrue(data['slides'], f'занятие {n}: в данных нет слайдов')
            self.assertEqual(len(prs.slides), len(data['slides']), f'занятие {n}: число слайдов не то, что в данных')
            for i, (s, slide) in enumerate(zip(data['slides'], prs.slides), 1):
                yield f'занятие {n}, слайд {i} ({s["id"]})', s, slide

    def test_order(self):
        """Слайдов столько же, порядок тот же, заголовок стоит в заполнителе заголовка."""
        for where, s, slide in self.slides():
            title = slide.shapes.title
            self.assertIsNotNone(title, f'{where}: нет заголовка')
            self.assertEqual(plain(title.text_frame.text), plain(s['title']), where)
            count('слайдов')

    def test_text_on_slide(self):
        """Каждая строка данных дошла до слайда буква в букву."""
        for where, s, slide in self.slides():
            have = texts(slide.element)
            for x in leaves(s):
                self.assertTrue(any(plain(x) in p for p in have), f'{where}: на слайде нет текста «{x}»')
                count('строк слайда')

    def test_quote_and_time(self):
        """Подпись цитаты и время задания – те, что в данных, и только у своих слайдов."""
        for where, s, slide in self.slides():
            signs = [plain(x.text_frame.text) for x in slide.placeholders if x.placeholder_format.idx == 14] if s['kind'] == 'quote' else []
            self.assertEqual(signs, [plain(s['from'])] if 'from' in s else [], f'{where}: подпись цитаты')
            times = [plain(x.text_frame.text) for x in slide.shapes if x.name == 'Время на задание']
            self.assertEqual(times, [f'{s["time"]} мин'] if 'time' in s else [], f'{where}: время на задание')
            count('подписей цитат', len(signs))
            count('времён заданий', len(times))
        self.assertTrue(DONE['подписей цитат'] and DONE['времён заданий'], 'сверять было нечего')

    def test_sources(self):
        """Внизу слайда названы ровно его источники и пункты, в том же порядке. «п.» и «пп.» перед числами сверке не мешают."""
        names = {x['id']: x['short'] for x in json.loads((ROOT / '_src/data/sources.json').read_text(encoding='utf-8'))}
        no_mark = lambda text: re.sub(r'(?<!\w)пп?\. (?=\d)', '', plain(text))
        for where, s, slide in self.slides():
            points = {}
            for key, _, point in (x.partition(':') for x in s.get('src', [])):
                points.setdefault(key, []).extend([point] if point else [])
            want = '; '.join(', '.join([names[key], *ps]) for key, ps in points.items())
            have = [x.text_frame.text for x in slide.placeholders if x.placeholder_format.idx == 11]
            self.assertEqual([no_mark(x) for x in have], [no_mark(want)] if want else [], f'{where}: источники')
            count('источников', len(points))

    def test_notes(self):
        """В заметках вся речь по порядку, ответы, предостережение и подсказки к схеме."""
        for where, s, slide in self.slides():
            self.assertTrue(slide.has_notes_slide, f'{where}: нет заметок')
            have = texts(slide.notes_slide.notes_text_frame._txBody)
            at = 0
            want = list(s['say']) + list(s.get('notes', [])) + [x for q in s.get('qa', []) for x in (q['q'], q['a'])] + ([s['warn']] if s.get('warn') else [])
            self.assertTrue(s['say'], f'{where}: в данных нет речи')
            self.assertEqual(have[0], f'Речь, {s["min"]} мин'.replace('.', ','), f'{where}: время речи')
            for x in want:
                hit = next((i for i in range(at, len(have)) if have[i] in (plain(x), '– ' + plain(x))), None)
                self.assertIsNotNone(hit, f'{where}: в заметках нет или не на своём месте: «{x[:80]}»')
                at = hit + 1
                count('абзацев заметок')
                count('слов заметок', len(x.split()))
            heads = {'Если спросят': 'qa', 'Чего не говорить и что помнить': 'warn', 'Подсказка: что показать на схеме': 'notes'}
            for head, key in heads.items():
                self.assertEqual(head in have, bool(s.get(key)), f'{where}: подзаголовок «{head}»')

    def test_notes_page(self):
        """На странице заметок есть место и для слайда, и для речи: образец заметок не пустой."""
        for n, (_, prs, _) in self.decks.items():
            room = {x.element.find(f'.//{P}ph').get('type'): x for x in prs.notes_master.placeholders}
            self.assertLessEqual({'sldImg', 'body'}, set(room), f'занятие {n}: образец заметок пуст')
            self.assertGreaterEqual(room['body'].height, 400 * 12700, f'занятие {n}: мало места для речи')
            count('образцов заметок')

    def test_pictures(self):
        """У каждой схемы картинка с замещающим текстом из её данных и чёткостью от 2400 точек."""
        for where, s, slide in self.slides():
            pics = list(slide.element.iter(P + 'pic'))
            self.assertEqual(len(pics), 1 if s['kind'] == 'scheme' else 0, f'{where}: число картинок')
            for pic in pics:
                scheme = json.loads((ROOT / f'_src/schemes/{s["scheme"]}.json').read_text(encoding='utf-8'))
                want = plain(' '.join([scheme['alt'], *scheme['text']]))
                self.assertGreater(len(want), 40, f'{where}: в данных схемы нет описания')
                self.assertEqual(plain(pic.find(f'.//{P}cNvPr').get('descr') or ''), want, f'{where}: замещающий текст')
                rid = pic.find(f'.//{A}blip').get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed')
                self.assertGreaterEqual(slide.part.related_part(rid).image.size[0], 2400, f'{where}: ширина картинки')
                count('картинок')

    def test_font_size(self):
        """Мельче 14 пунктов ничего нет, источники и номер – от 10. Автоматического сжатия текста нет."""
        for where, s, slide in self.slides():
            for shape in slide.shapes:
                least = TINY if shape.is_placeholder and shape.placeholder_format.idx in TINY_PLACES else SMALL
                base = inherited(shape, slide)
                for el in shape.element.iter(A + 'r', A + 'fld'):
                    if not (el.findtext(A + 't') or '').strip():
                        continue
                    props = el.find(A + 'rPr')
                    size = int(props.get('sz')) / 100 if props is not None and props.get('sz') else base
                    self.assertGreaterEqual(size, least, f'{where}: «{el.findtext(A + "t")[:50]}» набрано кеглем {size}')
                    count('кусков текста')
                for fit in shape.element.iter(A + 'normAutofit'):
                    self.assertIsNone(fit.get('fontScale'), f'{where}: текст в «{shape.name}» сжат автоматически')

    def test_places(self):
        """Ничего за краем, пустых заполнителей нет, у каждого слайда есть номер и свой макет."""
        for n, (_, prs, _) in self.decks.items():
            self.assertAlmostEqual(prs.slide_width / prs.slide_height, 16 / 9, 3, f'занятие {n}: лист не 16:9')
        for where, s, slide in self.slides():
            w, h = slide.part.package.presentation_part.presentation.slide_width, slide.part.package.presentation_part.presentation.slide_height
            for x in slide.shapes:
                self.assertTrue(x.left >= 0 and x.top >= 0 and x.left + x.width <= w and x.top + x.height <= h, f'{where}: «{x.name}» выходит за край')
                if x.is_placeholder and x.has_text_frame:
                    self.assertTrue(x.text_frame.text.strip(), f'{where}: заполнитель «{x.name}» пуст')
                count('фигур')
            number = [x for x in slide.element.iter(A + 'fld') if x.get('type') == 'slidenum']
            self.assertEqual(len(number), 1, f'{where}: номер слайда')

    def test_tables(self):
        """Таблица из данных – таблица PowerPoint с теми же ячейками."""
        for where, s, slide in self.slides():
            if s['kind'] != 'table':
                continue
            grids = [x.table for x in slide.shapes if x.has_table]
            self.assertEqual(len(grids), 1, f'{where}: таблиц')
            have = [[plain(c.text) for c in r.cells] for r in grids[0].rows]
            self.assertEqual(have, [[plain(c) for c in r] for r in [s['head'], *s['rows']]], where)
            count('таблиц')

    def test_no_motion(self):
        """Ни анимаций, ни переходов: ни на слайдах, ни в макетах, ни в образце."""
        for n, (_, _, path) in self.decks.items():
            with zipfile.ZipFile(path) as z:
                parts = [x for x in z.namelist() if re.match(r'ppt/(slides|slideLayouts|slideMasters)/[^/]+\.xml$', x)]
                self.assertTrue(parts, f'занятие {n}: в файле нет слайдов')
                for x in parts:
                    tags = {etree.QName(e).localname for e in etree.fromstring(z.read(x)).iter() if isinstance(e.tag, str)}
                    self.assertFalse(tags & {'transition', 'timing'}, f'занятие {n}: движение в {x}')
                    count('частей без движения')

    def test_properties(self):
        """Свойства файла: занятие, автор, тема; следов библиотеки нет."""
        for n, (data, prs, path) in self.decks.items():
            p = prs.core_properties
            self.assertIn(plain(data['title']), plain(p.title), f'занятие {n}: название')
            self.assertEqual((p.author, p.last_modified_by), ('Виталий Пиков',) * 2, f'занятие {n}: автор')
            self.assertIn('ФСТЭК России № 240', plain(p.subject), f'занятие {n}: тема')
            with zipfile.ZipFile(path) as z:
                app = z.read('docProps/app.xml').decode('utf-8')
                self.assertIn('<Application>Microsoft Office PowerPoint</Application>', app, f'занятие {n}: сохранено не в PowerPoint')
                self.assertNotRegex(app, r'<Company>[^<]', f'занятие {n}: указана организация')
                everything = b' '.join(z.read(x) for x in z.namelist() if x.endswith(('.xml', '.rels'))).lower()
                for trace in (b'python-pptx', b'steve canny', b'c:\\', b'c:/', b'file:///'):
                    self.assertNotIn(trace, everything, f'занятие {n}: след «{trace.decode()}»')

    def test_words(self):
        """Слов из закрытого списка нет ни на слайдах, ни в заметках, ни в подписях, ни в свойствах. «ФСТЭК» – только со словом «России»."""
        places = []
        for n, (_, _, path) in self.decks.items():
            with zipfile.ZipFile(path) as z:
                for x in z.namelist():
                    if x.endswith('.xml'):
                        root = etree.fromstring(z.read(x))
                        words = texts(root) + [v for e in root.iter() for k, v in e.attrib.items() if k in ('descr', 'title', 'name')]
                        if x.startswith('docProps/'):
                            words += [e.text for e in root.iter() if e.text]
                        places.append((f'занятие {n}, {x}', plain(' \n '.join(words)).lower()))
        self.assertTrue(places)
        for where, text in places:
            self.assertNotRegex(text, r'фстэк(?! россии)', where)
            self.assertNotIn('\u2014', text, f'{where}: длинное тире')
        source = os.environ.get('PRIVATE_WORDS')
        if not source:
            self.skipTest('переменная PRIVATE_WORDS не задана: закрытые слова НЕ проверены')  # причина: списка нет в репозитории намеренно
        words = [x.strip().lower() for x in Path(source).read_text(encoding='utf-8-sig').splitlines() if x.strip()]
        self.assertTrue(words, f'{source}: список пуст')
        for word in words:
            find = re.compile(rf'(?<!\w){re.escape(word)}(?!\w)')
            for where, text in places:
                self.assertIsNone(find.search(text), f'{where}: слово «{word}»')
                count('сверок со списком слов')


class Saving(unittest.TestCase):
    """Запись готового файла и отказ PowerPoint."""
    def test_temporary_file(self):
        import make_pptx
        with tempfile.TemporaryDirectory() as tmp:
            path, seen, real = Path(tmp) / 'lesson-1.pptx', [], os.replace
            with mock.patch('os.replace', lambda a, b: (seen.append(Path(a)), real(a, b))):
                make_pptx.save(path, 'прежний'.encode())
            self.assertEqual([p.parent for p in seen], [Path(tmp)])
            self.assertRegex(seen[0].name, rf'\b{os.getpid()}\b.*\.tmp$')
            with mock.patch('os.replace', side_effect=OSError('нет места')), self.assertRaisesRegex(OSError, 'нет места'):
                make_pptx.save(path, b'new')
            self.assertEqual([(p.name, p.read_bytes().decode()) for p in Path(tmp).iterdir()], [('lesson-1.pptx', 'прежний')])

    def test_main_puts_file(self):
        """Собранная презентация ложится в указанную папку целой, лишнего рядом нет."""
        import make_pptx
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(make_pptx.main(['4', '--no-office', '--out', tmp]), 0)
            self.assertEqual([p.name for p in Path(tmp).iterdir()], ['lesson-4.pptx'])
            want = json.loads((ROOT / '_src/lessons/lesson-4.json').read_text(encoding='utf-8'))['slides']
            self.assertEqual(len(Presentation(str(Path(tmp) / 'lesson-4.pptx')).slides), len(want))

    def test_powerpoint_timeout(self):
        """PowerPoint один на всех: после тайм-аута его не закрывают и прямо говорят об этом."""
        import make_pptx
        late = subprocess.TimeoutExpired('powershell', 600)
        with tempfile.TemporaryDirectory() as tmp, mock.patch('subprocess.run', side_effect=late), self.assertRaisesRegex(make_pptx.BuildError, 'не ответил за 600 с. Сборщик его не закрывал'):
            make_pptx.resave([Path(tmp) / 'lesson-1.pptx'], Path(tmp))


if __name__ == '__main__':
    if len(sys.argv) > 1 and not sys.argv[1].startswith('-'):
        FILES = Path(sys.argv.pop(1)).resolve()
    result = unittest.main(exit=False).result
    print('Сверено:', ', '.join(f'{k} {v}' for k, v in DONE.items()) or 'ничего')
    sys.exit(0 if result.wasSuccessful() and result.testsRun else 1)
