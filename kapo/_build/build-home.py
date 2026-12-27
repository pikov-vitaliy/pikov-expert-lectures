"""Собирает index.html из home.html: числа, ссылки на страницы справочника, чертёж и таблицы.

    python -X utf8 build-home.py            собрать
    python -X utf8 build-home.py --check    проверить, что index.html соответствует данным
    --index ФАЙЛ, --counts ФАЙЛ             взять указатель и числа из другого места

Коды выхода: 0 готово, 1 index.html устарел (только --check), 2 неверный вызов, 3 собрать не удалось.
"""
import argparse
import importlib.util
import os
import re
import sys
from datetime import date
from html import escape
from pathlib import Path

from shared import SetupError, check_svg, load, read, records

sys.path.append(str(Path(__file__).resolve().parents[2] / '_PROJECT'))
import related_materials

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
MONTHS = ('января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря')
TEACHER = 'М15'
CANVAS = '00 Карты/Архитектура пайплайна.canvas'
METRIKA = '''<!-- Yandex.Metrika counter -->
<script type="text/javascript">
    (function(m,e,t,r,i,k,a){
        m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
        m[i].l=1*new Date();
        for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
        k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
    })(window, document,'script','https://mc.yandex.ru/metrika/tag.js?id=109116119', 'ym');

    ym(109116119, 'init', {ssr:true, webvisor:false, clickmap:false, ecommerce:"dataLayer", referrer: document.referrer, url: location.href, accurateTrackBounce:true, trackLinks:true});
</script>
<noscript><div><img src="https://mc.yandex.ru/watch/109116119" style="position:absolute; left:-9999px;" alt="" /></div></noscript>
<!-- /Yandex.Metrika counter -->'''
ICON = ("data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect width=%22100%22 height=%22100%22 rx=%2212%22 "
        "fill=%22%230a5f73%22/><circle cx=%2250%22 cy=%2250%22 r=%2230%22 fill=%22none%22 stroke=%22white%22 stroke-width=%227%22/>"
        "<path d=%22M20 50h60M50 20v60%22 stroke=%22white%22 stroke-width=%224%22 stroke-dasharray=%2216 5 4 5%22/></svg>")


class HomeError(Exception):
    """Собрать нельзя. Текст: где, что не так, что сделать."""


def module(name):
    spec = importlib.util.spec_from_file_location(name, HERE / f'{name}.py')
    found = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(found)
    return found


def ending(number, forms):
    one, few, many = forms
    if number % 100 in (11, 12, 13, 14):
        return many
    return one if number % 10 == 1 else few if number % 10 in (2, 3, 4) else many


class Pages:
    """Страницы справочника: ищет по пути заметки или по короткому имени – П03, М06/01, Билет 02, Лаборатория."""

    def __init__(self, index):
        self.all = index
        self.by_path = {}
        for item in index:
            self.by_path[item['path']] = item
        self.short = {'Лаборатория': '03 Практикум/Лаборатория проверки состава.md', 'Итоговый проект': '10 Оценивание/Итоговый проект.md'}
        for path in self.by_path:
            work = re.fullmatch(r'03 Практикум/(П\d\d)\. .*\.md', path)
            part = re.fullmatch(r'01 Курс/(М\d\d) [^/]+/(\d\d) [^/]+\.md', path)
            ticket = re.fullmatch(r'10 Оценивание/(Билет \d\d)\.md', path)
            key = work and work[1] or part and f'{part[1]}/{part[2]}' or ticket and ticket[1]
            if not key:
                continue
            if key in self.short:
                raise HomeError(f'имя {key} у двух заметок: {self.short[key]} и {path}')
            self.short[key] = path

    def get(self, key):
        path = self.short.get(key, key + '.md')
        if path not in self.by_path:
            raise HomeError(f'home.html ссылается на «{key}», такой страницы в library-index.json нет')
        return self.by_path[path]

    def href(self, key):
        return 'library/' + self.get(key)['href']


def name_of(item):
    """Название без номера в начале: «М06. Конспект. Тема» даёт «Тема»."""
    name = item['title']
    if item.get('number'):
        name = re.sub(rf'^{re.escape(item["number"])}\.\s*', '', name)
    return re.sub(r'^Конспект\.\s*', '', name)


def text(value):
    return escape(value, quote=False)


def tag(state, states):
    info = states[state]
    return f'<span class="tag {escape(state)}"><span aria-hidden="true">{text(info["mark"])}</span>{text(info["label"])}</span>'


def hero(data, pages):
    parts, sources, states = data['parts'], data['sources'], data['states']
    numbers = [p['n'] for p in parts]
    if numbers != list(range(1, len(parts) + 1)):
        raise HomeError(f'home-data.json: номера деталей {numbers}, нужны подряд с единицы')
    total, seen, buttons = len(parts), set(), []
    for item in sources:
        if not set(item['sees']) <= set(numbers) or not item['sees']:
            raise HomeError(f'home-data.json: источник {item["id"]} видит несуществующие детали или ни одной')
        seen |= set(item['sees'])
        ticks = ''.join(f'<i{" class=on" if n in item["sees"] else ""}></i>' for n in numbers)
        buttons.append(f'<button type="button" data-source="{escape(item["id"])}" data-sees="{" ".join(map(str, item["sees"]))}" data-sum="{len(seen)}" data-stamp="{escape(item["stamp"])}" '
                       f'aria-pressed="{"true" if item["id"] == "all" else "false"}"><span>{text(item["button"])}</span><span class="ticks" aria-hidden="true">{ticks}</span><b>{len(item["sees"])} из {total}</b></button>')
    if sources[-1]['id'] != 'all' or set(sources[-1]['sees']) != set(numbers):
        raise HomeError('home-data.json: последним должно идти положение «Все источники» со всеми деталями')
    notes = ''.join(f'<p data-say="{escape(s["id"])}"{" class=on" if s["id"] == "all" else ""}>{text(s["text"])} <a href="{pages.href(s["go"])}">{text(s["link"])}</a></p>' for s in sources)
    rows = ''.join(f'<tr data-n="{p["n"]}"><td class="no">{p["n"]}</td><td><b>{text(p["name"])}</b>{text(" " + p["version"]) if p["version"] else ""}<small>{text(p["what"])}</small></td>'
                   f'<td><div class="fact">{tag(p["state"], states)}<span class="tag gone"><span aria-hidden="true">○</span>не видна</span></div></td></tr>' for p in parts)
    columns = [s for s in sources if s['column']]
    head = ''.join(f'<th scope="col">{text(s["column"])}</th>' for s in columns)
    grid = ''.join(f'<tr><th scope="row"><span class="no">{p["n"]}</span> {text(p["name"])}</th>'
                   + ''.join('<td class="yes">видна</td>' if p['n'] in s['sees'] else '<td>–</td>' for s in columns) + '</tr>' for p in parts)
    drawing = module('hero_svg').draw({p['n']: p['state'] for p in parts})
    return f'''<div class="sheet" id="sheet" data-total="{total}">
<div class="srcs" role="group" aria-label="Откуда берём сведения о составе">{"".join(buttons)}</div>
<div class="view">{drawing}<p class="key">Штриховка – свой код. Пунктир – деталь, которой источник не видит.</p></div>
<div class="spec-box"><table class="spec"><caption>Спецификация</caption><thead><tr><th scope="col">Поз.</th><th scope="col">Наименование</th><th scope="col">Что известно</th></tr></thead><tbody>{rows}</tbody></table></div>
<div class="say" id="say">{notes}<button type="button" class="btn play js-only" id="play">Показать по шагам</button></div>
<div class="stamp"><p class="unit-name"><span>Изделие</span>catalog-training 1.0.0 · учебный пример</p><p><span>Источник</span><em id="st-src">{text(sources[-1]["stamp"])}</em></p><p><span>Видно</span><strong id="st-see">{total} из {total}</strong></p><p class="js-only"><span>С предыдущими</span><em id="st-sum">{len(seen)} из {total}</em></p></div>
<p class="sr" aria-live="polite" id="live"></p>
<details class="how"><summary>Какой источник что видит</summary><div class="scroll" tabindex="0" role="region" aria-label="Таблица источников"><table class="grid"><thead><tr><th scope="col">Деталь</th>{head}</tr></thead><tbody>{grid}</tbody></table></div><p>Пример упрощён. Пакеты npm видны в образе, потому что их каталог node_modules попал туда целиком. Системные библиотеки из карты компоновки не считались. Уязвимости взяты из открытых бюллетеней: у semver 7.3.7 это CVE-2022-25883, у lodash 4.17.19 – CVE-2021-23337. Задела ли уязвимость само приложение, решают отдельно.</p></details>
</div>'''


PARTS = {'01': 'конспект', '02': 'план', '03': 'практика', '04': 'вопросы'}


def modules_table(data, pages):
    numbers = sorted({key[:3] for key in pages.short if re.fullmatch(r'М\d\d/\d\d', key)})
    if set(numbers) != set(data['modules']):
        raise HomeError('home-data.json, modules: не совпадает с модулями справочника – ' + ', '.join(sorted(set(numbers) ^ set(data['modules']))))
    rows = []
    for number in numbers:
        links = ' '.join(f'<a href="{pages.href(f"{number}/{part}")}" aria-label="{number}, {label}">{label}</a>' for part, label in PARTS.items())
        who = ' <small>для преподавателя</small>' if number == TEACHER else ''
        rows.append(f'<tr><th scope="row">{number}</th><td data-l="Тема"><a href="{pages.href(number + "/00")}">{text(name_of(pages.get(number + "/00")))}</a>{who}</td>'
                    f'<td data-l="Что сумеете">{text(data["modules"][number])}</td><td class="links">{links}</td></tr>')
    return ('<div class="ledger-box"><table class="ledger course"><thead><tr><th scope="col">Модуль</th><th scope="col">Тема</th><th scope="col">Что сумеете</th>'
            f'<th scope="col">Материалы</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>')


def practices_list(data, pages):
    works = [p for p in pages.all if p['kind'] in ('lab', 'practice')]
    works.sort(key=lambda p: (p['kind'] != 'lab', p.get('number') or ''))
    items, used = [], {'work': set(), 'difficulty': set()}
    for page in works:
        work, level = page.get('work'), page.get('difficulty')
        if work and work not in data['work']:
            raise HomeError(f'{page["path"]}: неизвестный вид работы «{work}»')
        if work:
            used['work'].add(work)
        if level:
            used['difficulty'].add(str(level))
        facts = [data['work'][work]] if work else []
        facts += [data['difficulty'][str(level)]] if level else []
        facts += [f'{page["minutes"]} мин'] if page.get('minutes') else []
        number = page.get('number') or 'Лаб.'
        items.append(f'<li data-work="{escape(work or "")}" data-level="{escape(str(level or ""))}"><a href="library/{page["href"]}"><span class="no">{text(number)}</span><span>{text(name_of(page))}</span></a><small>{text(" · ".join(facts))}</small></li>')
    filters = ''
    complete = all(p.get('work') and p.get('difficulty') for p in works)
    if complete:                          # отбор по неполным данным прятал бы работы, у которых поле не заполнено
        def group(name, legend, labels, keys):
            options = f'<label><input type="radio" name="{name}" value="" checked><span>все</span></label>' + ''.join(
                f'<label><input type="radio" name="{name}" value="{escape(k)}"><span>{text(labels[k])}</span></label>' for k in keys)
            return f'<fieldset><legend>{legend}</legend><div>{options}</div></fieldset>'
        filters = ('<form class="pick js-only" id="pick">' + group('work', 'Что нужно', data['work'], [k for k in data['work'] if k in used['work']])
                   + group('level', 'Сложность', data['difficulty'], sorted(used['difficulty']))
                   + f'<p role="status" id="picked">Показаны все: {len(works)}</p></form>')
    return f'{filters}<ul class="works" id="works">{"".join(items)}</ul>'


def scheme_from(item, uid):
    scheme = module('scheme_svg')
    try:
        return scheme.render(item['nodes'], [tuple(e) for e in item['edges']], {'nodes': item['layout']}, uid, item['title'])
    except scheme.SchemeError as error:
        raise HomeError(f'home-data.json, схема «{item["title"]}»: {error}') from error


def canvas_svg(root):
    found = [i for i in records(root / '_build/diagrams/schemes.json', path=str, svg=str) if i['path'] == CANVAS]
    if len(found) != 1:
        raise HomeError(f'schemes.json: схема {CANVAS} встречается {len(found)} раз, нужна одна. Запустите build-schemes.py')
    return check_svg(read(root / found[0]['svg']).strip(), found[0]['svg'])


def archive_size(root, name):
    file = root / f'downloads/{name}.zip'
    if not file.is_file():
        return ''
    size = file.stat().st_size
    return f' · {size / 1048576:.1f} МБ'.replace('.', ',') if size >= 104858 else f' · {max(1, round(size / 1024))} КБ'


def build(root, index_file, counts_file):
    index, counts, data = records(index_file, path=str, href=str, title=str, kind=str), load(counts_file), load(HERE / 'home-data.json')
    if not index:
        raise HomeError(f'{index_file}: указатель пуст')
    pages = Pages(index)
    real = {'modules': sum(1 for key in pages.short if re.fullmatch(r'М\d\d/00', key)), 'practices': sum(p['kind'] == 'practice' for p in index),
            'terms': sum(p['kind'] == 'term' for p in index), 'pages': len(index)}
    for key, value in real.items():
        if counts.get(key) != value:
            raise HomeError(f'{counts_file}: {key} = {counts.get(key)}, а в указателе {value}. Пересоберите справочник')
    edition = date.fromisoformat(counts['edition'])

    def number(key):
        if not isinstance(counts.get(key), int):
            raise HomeError(f'{counts_file}: нет числа {key}')
        return counts[key]

    def put(match):
        name, _, rest = match[1].partition(':')
        if name == 'n':
            return str(number(rest))
        if name == 'ends':
            key, _, forms = rest.partition(':')
            return ending(number(key), forms.split('|'))
        if name == 'href':
            return pages.href(rest)
        if name == 'edition':
            return edition.isoformat() if rest == 'iso' else f'{edition.day} {MONTHS[edition.month - 1]} {edition.year} года'
        blocks = {'hero': lambda: hero(data, pages), 'modules': lambda: modules_table(data, pages), 'practices': lambda: practices_list(data, pages),
                  'decision': lambda: scheme_from(data['decision'], 'decision'), 'canvas': lambda: canvas_svg(root), 'zip': lambda: archive_size(root, rest),
                  'metrika': lambda: METRIKA, 'icon': lambda: ICON}
        if name not in blocks:
            raise HomeError(f'home.html: неизвестная подстановка {match[0]}')
        return blocks[name]()
    page = re.sub(r'\{\{([^{}]*)\}\}', put, read(HERE / 'home.html'))
    return related_materials.apply(page, 'kapo/index.html')


def main():
    parser = argparse.ArgumentParser(description='Сборка главной страницы')
    parser.add_argument('--index', type=Path, default=HERE / 'library-index.json')
    parser.add_argument('--counts', type=Path, default=HERE / 'counts.json')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    target = ROOT / 'index.html'
    try:
        page = build(ROOT, args.index, args.counts)
        if args.check:
            if read(target) != page:
                print('index.html не соответствует данным: запустите build-home.py')
                return 1
            print('index.html соответствует данным')
            return 0
        temp = target.with_suffix('.html.tmp')
        temp.write_text(page, encoding='utf-8', newline='\n')
        os.replace(temp, target)
    except (HomeError, SetupError, related_materials.RelatedError, OSError, KeyError, ValueError, TypeError) as error:
        print(f'Главная не собрана. {type(error).__name__}: {error}', file=sys.stderr)
        return 3
    print(f'index.html собран, {len(page.encode("utf-8")) // 1024} КБ')
    return 0


if __name__ == '__main__':
    sys.exit(main())
