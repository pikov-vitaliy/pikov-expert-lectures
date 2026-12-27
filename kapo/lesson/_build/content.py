"""Проверка содержания занятия: слайды, минуты, слова, раздатка, папка «Практика», данные дня. Каждая функция возвращает список нарушений."""
import re

from bs4 import BeautifulSoup

import core
from core import BuildError
from shared import read, records

core.TAGS |= {'pre', 'code'}                                                     # в раздатке есть листинги, в образце движка их не было
LONGEST = 5                                                                      # минут на один слайд
CHARS = {'—': 'длинное тире', **dict.fromkeys('→←⇒➜', 'стрелка')}
TRACES = {r'ФСТЭК(?!\s+России)': '«ФСТЭК» без «России»', r'(?<!\w)[A-Za-z]:[\\/](?!/)|file://|/(?:home|Users)/\w': 'путь к файлу на чьём-то компьютере',
          r'(?i)\b(claude|codex|chatgpt)\b': 'след подготовки'}
OTHER_PAIR = {r'(?i)\b(в|на) (прошл|предыдущ|следующ)(ой|ом|ей|ем) (части|занятии|паре)|как мы видели|после обеда (разбер|продолж|верн)': 'отсылка к другой паре'}
# вид слайда: обязательные поля и поля по желанию. Поле, которого вид не показывает, движок пропустил бы молча
COMMON, EXTRA = {'id', 'b', 'kind', 'min', 'title', 'say'}, {'src', 'qa', 'warn'}
KINDS = {'cover': ('', 'sub'), 'question': ('text', 'hints'), 'thesis': ('text', 'points'), 'list': ('items', ''), 'cards': ('items', ''), 'table': ('head rows', ''), 'compare': ('left right', 'end'),
         'numbers': ('items', 'foot'), 'scheme': ('scheme', 'notes'), 'code': ('from code', 'mark note'), 'task': ('time goal do out', 'hint'), 'answer': ('items', 'note'), 'final': ('items', '')}
LESSON = {'n', 'min', 'title', 'kind', 'goal', 'need', 'action', 'plan', 'slides', 'questions'}
DAY = {'student': '', 'programs': 'name who why version', 'notes': '', 'check': '', 'fallback': 'when do', 'src': ''}      # списки day.json и поля их записей
KIT = ('workbook', 'blanks', 'teacher-plan')
OWN = {'calc/calc.py': 'М05 практика'}                                            # файлы «Практики» не из sca-lab.zip: взяты из заметки дословно
READY = re.compile(r'(lab|gate)/pravka-[\w-]+\.json')                             # готовые правки bom.json, их проверяет test_lesson.py


def words(x):
    """Все тексты занятия, которые увидит человек; код и ссылки на справочник не в счёт."""
    if isinstance(x, dict):
        for k, v in x.items():
            if k not in ('code', 'src', 'from'):
                yield from words(v)
    elif isinstance(x, list):
        for v in x:
            yield from words(v)
    elif isinstance(x, str):
        yield x


def wrong(t, alone=True):
    """Чего в тексте быть не должно. alone – текст обязан быть понятен без других пар."""
    return [why for c, why in CHARS.items() if c in t] + [why for r, why in {**TRACES, **(OTHER_PAIR if alone else {})}.items() if re.search(r, t)]


def shape(lesson, name):
    """Поля на месте и названы верно: без этого слайд не собрать или часть текста пропадёт."""
    missing = sorted(LESSON - set(lesson))
    if missing:
        return [f'{name}: нет полей {", ".join(missing)}']
    n, out, seen = lesson['n'], [], set()
    if name != f'lesson-{n}.json':
        out.append(f'{name}: внутри занятие {n}, файл должен называться lesson-{n}.json')
    for i, s in enumerate(lesson['slides'], 1):
        where = f'занятие {n}, слайд {s.get("id", f"№ {i}")}'
        if s.get('kind') not in KINDS:
            out.append(f'{where}: вид «{s.get("kind")}» неизвестен. Есть: {", ".join(KINDS)}')
            continue
        need, may = (set(x.split()) for x in KINDS[s['kind']])
        lost, alien = sorted((COMMON | need) - set(s)), sorted(set(s) - COMMON - EXTRA - need - may)
        if lost:
            out.append(f'{where}: нет полей {", ".join(lost)}')
        if alien:
            out.append(f'{where}: вид «{s["kind"]}» не показывает поля {", ".join(alien)}')
        if s.get('id') in seen:
            out.append(f'{where}: такой id уже есть')
        seen.add(s.get('id'))
    for i, q in enumerate(lesson['questions'], 1):
        if not all(q.get(k) for k in ('q', 'a', 'src')):
            out.append(f'занятие {n}, вопрос {i}: нужны вопрос q, ответ a и источник src')
    if not lesson['questions']:
        out.append(f'занятие {n}: нет вопросов для самопроверки')
    if not any(s.get('kind') == 'task' for s in lesson['slides']):
        out.append(f'занятие {n}: нет ни одного задания')
    return out


def faults(lesson):
    n, out = lesson['n'], []
    blocks = {b['id']: b['min'] for b in lesson['plan']}
    spent = dict.fromkeys(blocks, 0)
    for s in lesson['slides']:
        where = f'занятие {n}, слайд {s["id"]}'
        if not 0 < s['min'] <= LONGEST:
            out.append(f'{where}: {s["min"]} мин на экране, а нужно не больше {LONGEST}. Разделите слайд')
        if s['kind'] == 'task' and s['time'] != s['min']:
            out.append(f'{where}: на слайде написано {s["time"]} мин, а отведено {s["min"]}')
        if s['b'] in spent:
            spent[s['b']] += s['min']
        if s['kind'] not in ('cover', 'final') and not s.get('src'):
            out.append(f'{where}: не назван источник в справочнике (src)')
    out += [f'занятие {n}, часть {b}: слайды занимают {spent[b]} мин, а по плану {blocks[b]}' for b in blocks if spent[b] != blocks[b]]
    if sum(blocks.values()) != lesson['min']:
        out.append(f'занятие {n}: в плане {sum(blocks.values())} мин, а длится оно {lesson["min"]}')
    for t in words(lesson):
        out += [f'занятие {n}: {why}: {t[:80]!r}' for why in wrong(t)]
    return out


def day_faults(day, lessons):
    """Данные дня: слайды из «пропустить» и «на 45 минут» есть в занятии, минуты посчитаны верно."""
    out = [f'day.json: нет списка {k} или он пуст' for k in DAY if not isinstance(day.get(k), list) or not day[k]]
    out += [f'day.json, {k}, запись {i}: нет полей {", ".join(lost)}' for k, fields in DAY.items() if fields for i, x in enumerate(day.get(k, []), 1) for lost in [sorted(set(fields.split()) - set(x))] if lost]
    out += [f'day.json: {why}: {t[:80]!r}' for t in words(day) for why in wrong(t, False)]
    want, have = [str(x['n']) for x in lessons], sorted(day.get('lessons', {}))
    if want != have:
        return [*out, f'day.json: описаны занятия {", ".join(have)}, а собираются {", ".join(want)}']
    for x in lessons:
        for key, name in (('late', 'что пропустить при отставании'), ('short', 'короткий вариант')):
            part, where = day['lessons'][str(x['n'])].get(key, {}), f'day.json, занятие {x["n"]}, {name}'
            lost = [k for k in ('slides', 'min', *(('t',) if key == 'short' else ())) if k not in part]
            if lost:
                out.append(f'{where}: нет полей {", ".join(lost)}')
                continue
            numbers, total = part['slides'], len(x['slides'])
            if not numbers or numbers != sorted(set(numbers)) or numbers[0] < 1 or numbers[-1] > total:
                out.append(f'{where}: слайды {numbers}, а нужны номера по порядку от 1 до {total}')
                continue
            minutes = sum(x['slides'][i - 1]['min'] for i in numbers)
            if minutes != part['min']:
                out.append(f'{where}: написано {part["min"]} мин, а слайды занимают {minutes}')
            if key == 'short' and minutes * 2 > x['min']:
                out.append(f'{where}: {minutes} мин – больше половины занятия')
    return out


def listing(pre, where, library, practice):
    """Текст блока <pre> раздатки: файл из «Практики» (p), дословный фрагмент заметки (s, пропуск – строка «…») или свой текст (class="own"). Ровно одно из трёх."""
    text, file, note, own = pre.get_text().strip('\n'), pre.get('p'), pre.get('s'), 'own' in pre.get('class', [])
    if bool(file) + bool(note) + own != 1:
        raise BuildError(f'{where}: у <pre> укажите одно: p – файл «Практики», s – заметка справочника или class="own": {text[:60]!r}')
    if file:
        if text.strip():
            raise BuildError(f'{where}: <pre p="{file}"> заполняется из файла, уберите текст внутри')
        text = read(practice / file).strip('\n')
    if note:
        source = library.text(note, where)
        for piece in re.split(r'(?m)^\s*…\s*$\n?', text):
            if not piece.strip() or piece.strip('\n') not in source:
                raise BuildError(f'{where}: этого фрагмента нет в заметке «{note}»: {piece.strip()[:70]!r}. Скопируйте его из справочника')
    if not text.strip():
        raise BuildError(f'{where}: пустой блок <pre>')
    return text


def kit_faults(folder, library, practice):
    """Раздатка: слова, листинги и ссылки на справочник в тетради, бланках и плане преподавателя."""
    out = []
    for name in KIT:
        path = folder / f'{name}.html'
        if not path.exists():
            continue                                                             # без файла не соберётся шаг «раздатки», там отказ и назовёт его
        meta, html = core.read_fragment(path)
        soup = BeautifulSoup(html, 'html.parser')
        for r in soup.find_all('ref'):
            library.href(r.get('s', '') + (':' + r['p'] if r.get('p') else ''), f'раздатка {name}.html')
        code = [listing(b, f'раздатка {name}.html', library, practice) for b in soup.find_all('pre')]
        drawn = [t for f in soup.find_all('figure') for t in BeautifulSoup(read(folder / f'{f.get("data-scheme", "")}.svg'), 'html.parser').stripped_strings]
        texts = [*map(str, meta.values()), *code, *drawn, *(b.get_text() for b in soup.find_all(['p', 'li', 'td', 'th', 'h2', 'h3', 'h4', 'summary']))]
        out += dict.fromkeys(f'{name}.html: {why}: {" ".join(t.split())[:80]!r}' for t in texts for why in wrong(t, name != 'teacher-plan'))
    return out


def practice_faults(folder, build, package, library):
    """Папка «Практика»: файлы лаборатории те же, что в заметках справочника, лишних файлов нет."""
    files = {p.relative_to(folder).as_posix(): read(p) for p in sorted(folder.rglob('*')) if p.is_file()}
    if not files:
        raise BuildError(f'{folder}: папка «Практика» пуста или её нет')
    spec = records(build / 'lab-files.json', file=str, note=str, lang=str, has=str)
    notes = {package.LAB_PAGE, *(x['note'] for x in spec)}
    try:
        lab = package.lab({n: read(build / 'course-source' / n).encode() for n in notes}, spec)
    except package.PackageError as error:
        raise BuildError(f'практика: {error}') from error
    out = []
    for name, text in files.items():
        if name in lab:
            same, origin = text == lab[name].decode(), next(x['note'] for x in spec if x['file'] == name)
        elif name in OWN:
            origin = OWN[name]
            same = text.strip() != '' and text.strip() in library.text(origin, f'практика, {name}')
        elif READY.fullmatch(name):
            same = True
        else:
            out.append(f'практика, {name}: такого файла нет ни в sca-lab.zip, ни в перечне OWN в content.py')
            continue
        if not same:
            out.append(f'практика, {name}: расходится с кодом в заметке «{origin}». Возьмите файл из sca-lab.zip или со страницы')
        out += [f'практика, {name}: {why}' for why in wrong(text, False)]
    return out
