"""Собирает главную: index.html (английская) и ru/index.html (русская).

Материалы – _PROJECT/lectures.json (объект card), тексты и состав блоков – texts.json и faq.json,
«Обо мне», запись об авторе, знак и счётчик – about.html, profile.json, mark.svg, metrika.html,
поиск – search.js и search.json, вид и поведение – style.css, head.js, app.js.

build.py               записать обе страницы
build.py --out ПАПКА   собрать в другую папку
build.py --check       собрать в памяти и сравнить с диском (вместе с --out – с той папкой)

Коды выхода: 0 – готово или совпало, 1 – страницы разошлись, 2 – неверный вызов,
3 – не удалось прочитать, собрать или записать.
"""
import argparse
import html
import json
import os
import re
import sys
import traceback
from pathlib import Path

HOME = Path(__file__).resolve().parent
ROOT = HOME.parent.parent
REGISTRY = ROOT / "_PROJECT" / "lectures.json"
PAGES = {"en": "index.html", "ru": "ru/index.html"}
SITE = "https://pikov.expert"
PHOTO = SITE + "/photo.jpg"
# Поля каталога, которые нужны поиску; набор тот же, что в описании search.js.
SEARCH_FIELDS = ("url", "kind", "access", "category", "tags", "featured", "title", "titleEn", "format", "formatEn", "description", "descriptionEn", "queries")

CHEVRON = ('<svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" '
           'stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>')
LENS = ('<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true">'
        '<circle cx="10.5" cy="10.5" r="7"/><path d="M16 16l5 5"/></svg>')
SUN = ('<svg class="icon-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'
       '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/></svg>')
MOON = ('<svg class="icon-moon" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'
        '<path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.6 8.6 0 1 0 11.1 11.1z"/></svg>')
# Объёмные значки: фигура ({f} – место заливки) и детали поверх неё.
LINE = 'stroke="var(--t2)" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"'
ICONS = {
    "shield": ('<path d="M60 10L88 20V46C88 68 74 80 60 88C46 80 32 68 32 46V20Z" {f}/>', f'<g {LINE}><path d="M52 37L41 48L52 59M68 37L79 48L68 59"/></g>'),
    "monitor": ('<rect x="20" y="16" width="74" height="52" rx="7" {f}/><path d="M50 66h14v14h-14z" {f}/><rect x="38" y="78" width="38" height="8" rx="4" {f}/>',
                '<rect x="27" y="23" width="60" height="38" rx="3" fill="var(--t2)"/><g stroke="var(--i1)" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M36 33l9 9-9 9M52 52h16"/></g>'),
    "paper": ('<path d="M34 10H70L88 28V86H34Z" {f}/>',
              f'<path d="M70 10L88 28H70Z" fill="var(--i3)"/><g {LINE}><path d="M44 38H72M44 50H76M44 62H56"/></g><circle cx="74" cy="70" r="11" fill="var(--t1)"/><path d="M69 70l4 4 7-8" stroke="var(--i1)" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
    "lens": ('<path d="M66 60L76 50L98 74A7 7 0 0 1 88 84Z" {f}/><circle cx="52" cy="40" r="30" {f}/>',
             '<circle cx="52" cy="40" r="21" fill="var(--t2)"/><g stroke="var(--i1)" stroke-width="4.4" fill="none" stroke-linecap="round"><circle cx="52" cy="40" r="8"/><path d="M52 24v6M52 50v6M36 40h6M62 40h6"/></g>'),
    "cap": ('<path d="M34 46V70C34 82 84 82 84 70V46Z" {f}/><path d="M59 14L108 36L59 58L10 36Z" {f}/>', f'<path d="M59 36L94 42V66" {LINE}/><circle cx="94" cy="70" r="6" fill="var(--t2)"/>'),
    "board": ('<rect x="16" y="14" width="84" height="54" rx="6" {f}/><path d="M40 66L30 90H38L48 66ZM68 66L78 90H86L76 66Z" {f}/>', '<path d="M50 28L74 41L50 54Z" fill="var(--t2)"/>'),
}


class BuildError(Exception):
    """Источники прочитаны, но страницу из них собрать нельзя."""


def read(path):
    try:
        return path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
    except UnicodeDecodeError as error:
        raise BuildError(f"{path}: файл не в UTF-8 ({error})") from error


def read_json(path):
    try:
        return json.loads(read(path))
    except json.JSONDecodeError as error:
        raise BuildError(f"{path}: ошибка в JSON, строка {error.lineno}: {error.msg}") from error


def find(pattern, text, what):
    """Единственное совпадение; ни одного или несколько – ошибка сборки, а не пустой блок."""
    found = [match.group(0) for match in re.finditer(pattern, text, re.S)]
    if len(found) != 1:
        raise BuildError(f"{what}: нужно одно место, найдено {len(found)}")
    return found[0]


def esc(text):
    return html.escape(text, quote=True)


def dash(text):
    """Строка не начинается с тире."""
    return text.replace(" – ", "&nbsp;– ")


def nb(text):
    """Номер стандарта, приказа и имя ведомства не рвутся между строками, число не отрывается от следующего слова."""
    text = re.sub(r"(?<=\d) (?=[a-zа-я])", "&nbsp;", dash(text))
    text = re.sub(r"ФСТЭК России|№ 240|No\. 240", r'<span class="nb">\g<0></span>', text)
    return re.sub(r"((?:ГОСТ|GOST) [РR]) (56939(?:-2024)?)", r'<span class="nb">\1 \2</span>', text)


def duration(text):
    """Число не отрывается от своей единицы: «до 13 ч», «50 ак. ч»."""
    return re.sub(r"(?:(?:до|по|около|up to|of|about) )?\d[\d–,.]* (?:ак\. ч|academic hours|\w+)", r'<span class="nb">\g<0></span>', text)


def script_json(data):
    """JSON для блока script: «<» закодирован, поэтому текст не закроет блок раньше времени."""
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def first_sentence(text):
    match = re.match(r"(.+?(?<!No)(?<! г)[.!?])(?=\s+[А-ЯЁA-Z«“0-9]|$)", text)
    return match.group(1) if match else text


def icon(name, slab=True):
    """Подставка в изометрии, фигура выдавлена сдвигом тёмной копии."""
    body, detail = ICONS[name]
    back = body.replace("{f}", 'fill="var(--i3)"')
    side = "".join(f'<g transform="translate({dx} {dy})">{back}</g>' for dx, dy in ((7, 5), (5.3, 3.8), (3.6, 2.6), (1.8, 1.3)))
    base = ('<path d="M60 64L114 88L60 112L6 88Z" fill="var(--i2)" opacity=".5"/><path d="M6 88L60 112V121L6 97Z" fill="var(--i3)"/><path d="M60 112L114 88V97L60 121Z" fill="var(--edge)"/>') if slab else ""
    face = body.replace("{f}", 'fill="var(--i1)"')
    return f'<svg class="ic" viewBox="0 0 120 {122 if slab else 98}" aria-hidden="true" focusable="false">{base}{side}{face}{detail}</svg>'


def slug_of(url):
    """Короткое имя материала в texts.json: sast, appsec-lections/practice.html."""
    return url.removeprefix("https://").replace(".pikov.expert", "").rstrip("/")


class Sources:
    """Всё, из чего собираются страницы. Прежние страницы сборщик не читает."""

    def __init__(self):
        registry = read_json(REGISTRY)
        self.materials = []
        for entry in registry["lectures"]:
            if entry.get("catalogueHidden"):
                continue
            if "card" not in entry:
                raise BuildError(f"{REGISTRY}: у {entry['url']} нет объекта card")
            self.materials.append({"title": entry["title"], "url": entry["url"], "position": entry["position"], **entry["card"]})
        self.materials.sort(key=lambda m: m["order"])
        if len(self.materials) != registry["summary"]["cards"]:
            raise BuildError(f"{REGISTRY}: карточек {len(self.materials)}, в summary.cards – {registry['summary']['cards']}")
        if [m["order"] for m in self.materials] != list(range(1, len(self.materials) + 1)):
            raise BuildError(f"{REGISTRY}: order должен идти от 1 до {len(self.materials)} без пропусков и повторов")
        self.by_slug = {slug_of(m["url"]): m for m in self.materials}
        if len(self.by_slug) != len(self.materials):
            raise BuildError(f"{REGISTRY}: один адрес стоит у двух материалов")
        self.texts = read_json(HOME / "texts.json")
        self.faq = read_json(HOME / "faq.json")
        self.profile = read_json(HOME / "profile.json")
        self.search_words = read_json(HOME / "search.json")
        self.about = read(HOME / "about.html")
        self.mark = read(HOME / "mark.svg").strip()
        self.counter = read(HOME / "metrika.html").strip()
        self.head_js, self.search_js, self.app_js = (read(HOME / name) for name in ("head.js", "search.js", "app.js"))
        self.search_js = re.sub(r"\A/\*.*?\*/\n", "", self.search_js, flags=re.S)  # описание поиска читателю страницы не нужно
        for name, code in (("head.js", self.head_js), ("search.js", self.search_js), ("app.js", self.app_js)):
            if "</script" in code.lower():
                raise BuildError(f"{name}: «</script» закроет блок сценария на странице")
        self.style = self._style()
        self.tasks = {task["id"]: self._task_lists(task["id"]) for task in self.texts["tasks"]}
        self._check()

    def pick(self, slug):
        if slug not in self.by_slug:
            raise BuildError(f"texts.json: материала {slug} нет в каталоге")
        return self.by_slug[slug]

    def is_programme(self, m):
        return m["access"] == "programme"

    def _style(self):
        """Тёмная палитра записана один раз, для кнопки темы; здесь она повторяется для настройки системы."""
        css = read(HOME / "style.css")
        dark = find(r"/\* dark:begin \*/\n.*?\n/\* dark:end \*/", css, "style.css, тёмная палитра").split("\n", 1)[1].rsplit("\n", 1)[0]
        system = dark.replace(':root[data-theme="dark"]', ':root:not([data-theme="light"])')
        return css.replace("/* dark:end */", "@media (prefers-color-scheme: dark){\n" + system + "\n}\n/* dark:end */")

    def _task_lists(self, tid):
        """Материалы задачи: первые – по шагам, остальные – «Ещё по теме»."""
        lists = {}
        for field in ("step", "more"):
            rows = sorted(((t[field], m, t) for m in self.materials for t in m["tasks"] if t["id"] == tid and field in t), key=lambda row: row[0])
            if [row[0] for row in rows] != list(range(1, len(rows) + 1)):
                raise BuildError(f"{REGISTRY}: задача {tid}, {field}: номера {[row[0] for row in rows]} идут не подряд")
            lists[field] = [(m, t) for _, m, t in rows]
        if not lists["step"]:
            raise BuildError(f"{REGISTRY}: в задаче {tid} нет ни одного шага")
        return lists

    def _check(self):
        """Числа словами и состав разделов обязаны совпадать с каталогом."""
        texts, counts = self.texts, self.texts["counts"]
        programmes = sum(map(self.is_programme, self.materials))
        if programmes != counts["programmes"]:
            raise BuildError(f"Программ по договорённости {programmes}, а в текстах страницы – {counts['programmes']}: поправить texts.json и faq.json")
        if len(texts["course"]) != counts["course"]:
            raise BuildError(f"Шагов курса {len(texts['course'])}, а в текстах страницы – {counts['course']}: поправить texts.json")
        about = re.findall(r'id="lectureCount">(\d+)<', self.about)
        if about != [str(len(self.materials))]:
            raise BuildError(f"about.html: материалов в «Обо мне» {about}, в каталоге {len(self.materials)}: поправить число и слово после него")
        unknown = {t["id"] for m in self.materials for t in m["tasks"]} - set(self.tasks)
        if unknown:
            raise BuildError(f"{REGISTRY}: задач {sorted(unknown)} нет в texts.json")
        sections = [s["id"] for s in texts["sections"]]
        lost = [m["url"] for m in self.materials if m["category"] not in sections]
        if lost:
            raise BuildError(f"{REGISTRY}: раздела нет в texts.json: {lost}")
        for category in {g["category"] for g in texts["groups"]}:
            grouped = sorted(slug for g in texts["groups"] if g["category"] == category for slug in g["items"])
            listed = sorted(slug for slug, m in self.by_slug.items() if m["category"] == category)
            if grouped != listed:
                raise BuildError(f"texts.json: группы раздела {category} не совпали с каталогом: {sorted(set(grouped) ^ set(listed)) or 'есть повтор'}")


class Page:
    """Страница одного языка. В texts.json разметку содержат what, tasksLabel, brand и catalogue.regulation, остальное – обычный текст."""

    def __init__(self, sources, lang):
        self.s, self.lang, self.t = sources, lang, sources.texts["pages"][lang]
        self.other = sources.texts["pages"]["ru" if lang == "en" else "en"]
        self.suffix = "En" if lang == "en" else ""
        self.cards, self.open = len(sources.materials), sum(not sources.is_programme(m) for m in sources.materials)

    # ---------- Слова ----------
    def numbers(self, text):
        return text.replace("{cards}", str(self.cards)).replace("{open}", str(self.open))

    def tidy(self, text):
        """Без длинного тире; полное наименование регулятора."""
        text = text.replace(" — ", " – ").replace("—", "–")
        return re.sub(r"\bFSTEC\b(?! of Russia)", "FSTEC of Russia", text) if self.lang == "en" else re.sub(r"ФСТЭК(?! России)", "ФСТЭК России", text)

    def count(self, n, noun):
        one, few, many = self.t["forms"][noun]
        if self.lang == "en":
            return f"{n} {one if n == 1 else many}"
        return f"{n} {one if n % 10 == 1 and n % 100 != 11 else few if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else many}"

    # ---------- Материал ----------
    def field(self, m, name):
        return m.get(name + self.suffix, "")

    def title(self, m):
        return self.tidy(self.field(m, "title"))

    def label(self, m, name):
        """Подпись вида, кнопки или места: своя у материала или общая для вида."""
        own = m.get("homeDisplay") or m.get("display")
        if own:
            return own[{"name": "kind"}.get(name, name) + self.suffix]
        return self.s.texts["kinds"]["programme" if self.s.is_programme(m) else m["kind"]][self.lang][name]

    def button(self, m, main=False, link=None):
        """link – ссылка на часть материала вместо его первой страницы: url и open."""
        url, text = (link["url"], link["open"]) if link else (m["url"], self.label(m, "open"))
        return f'<a class="btn{" main" if main else ""}" href="{esc(url)}">{esc(text)}<span class="vh">: {esc(self.title(m))}</span></a>'

    def meta(self, m, access=False):
        programme = self.s.is_programme(m)
        language = self.field(m, "languageNote") or self.t["languages"]["+".join(m.get("languages", ["ru"]))]
        parts = [esc("" if programme else self.label(m, "name")), duration(esc(self.field(m, "time"))), esc(language), esc(self.t["access"]["open"]) if access and not programme else ""]
        tag = f'<span class="tag">{esc(self.t["access"]["programme"])}</span> ' if programme else ""
        return tag + " · ".join(filter(None, parts))

    def start_hint(self, m):
        """«На странице курса: нажмите…» – чтобы кнопку не искали здесь."""
        start = self.tidy(self.field(m, "start"))
        return start if self.s.is_programme(m) else self.t["onPage"].format(where=self.label(m, "where"), start=start[0].lower() + start[1:])

    def material(self, m):
        about = self.tidy(self.field(m, "short")) or first_sentence(self.tidy(self.field(m, "description")))
        programme = ' data-access="programme"' if self.s.is_programme(m) else ""
        return (f'<li data-id="{m["position"]}" data-kind="{m["kind"]}"{programme}><div><p class="m-title">{nb(esc(self.title(m)))}</p><p class="m-meta">{self.meta(m, True)}</p>'
                f'<p class="m-desc">{nb(esc(about))}</p><p class="m-start">{nb(esc(self.start_hint(m)))}</p></div>{self.button(m)}</li>')

    def step(self, m, n, goal, main=False, link=None):
        title = "" if self.title(m) == goal else f'<p class="m-title">{nb(esc(self.title(m)))}</p>'
        return (f'<li><span class="num" aria-hidden="true">{n}</span><div><p class="m-goal">{nb(esc(goal))}</p>{title}'
                f'<p class="m-meta">{esc(link["about"]) if link else self.meta(m)}</p></div>{self.button(m, main, link)}</li>')

    # ---------- Задачи ----------
    def task_button(self, pid, target, name, text, hue, picture):
        """Кнопка дела – ссылка на список: без сценария она ведёт к нему по странице."""
        return (f'<a class="tbtn h-{hue}" href="#{target}" data-go="{pid}">{icon(picture)}<span class="t-txt"><span class="t-name">{nb(esc(name))}</span><span class="vh">. </span>'
                f'<span class="t-why">{nb(esc(text))}</span></span><span class="t-sel">{esc(self.t["selected"])}</span>{CHEVRON}</a>')

    def panel_head(self, name, why, picture):
        why = f'<p class="p-why">{nb(esc(why))}</p>' if why else ""
        return f'<div class="p-head">{icon(picture)}<div><p class="p-name">{nb(esc(name))}</p>{why}</div></div>'

    def panel_foot(self):
        return f'<p class="panel-foot needs-js"><button class="back" type="button" data-act="back">{esc(self.t["back"])}</button></p>'

    def task_body(self, task, hue):
        """Открывающий атрибут и содержимое списка дела."""
        tid, words, lists = task["id"], task[self.lang], self.s.tasks[task["id"]]
        steps, more = lists["step"], [m for m, _ in lists["more"]]
        ordered = task.get("ordered", False)
        amount = self.count(len(steps), "steps" if ordered else task.get("forms", "materials"))
        hint = self.t["taskHint"].format(name=words["name"], count=self.t["ordered" if ordered else "toChoose"].format(count=amount))
        name = f'<span class="vh">{esc(words["name"])}. </span>' if task["main"] else f'{esc(words["name"])}. '
        body = f'<h3 id="{tid}" tabindex="-1">{name}{esc(words["lead"])}</h3><ol class="steps">'
        body += "".join(self.step(m, n, self.tidy(t["goal" + self.suffix]), n == 1) for n, (m, t) in enumerate(steps, 1)) + "</ol>"
        if tid == "check-code":
            links = " · ".join(f'<a href="{esc(self.s.pick(x["item"])["url"])}">{n}. {esc(x[self.lang])}</a>' for n, x in enumerate(self.s.texts["row"], 1))
            body += f'<p class="inrow">{esc(self.t["row"])} {links}</p>'
        if more:
            rows = "".join(f'<li><a href="{esc(m["url"])}">{esc(self.title(m))}<span>{self.meta(m)}</span></a></li>' for m in more)
            summary = self.t["more"].format(n=len(more), count=self.count(len(more), "materials"))
            body += f'<details class="more"><summary>{esc(summary)}{CHEVRON}</summary><ul>{rows}</ul></details>'
        return f'data-task="{tid}" data-name="{esc(words["name"])}" data-hint="{esc(hint)}" data-hue="{hue}"', body

    def main_task(self, task):
        words, order = task[self.lang], " in-order" if task.get("ordered") else ""
        attributes, body = self.task_body(task, task["hue"])
        return (self.task_button(task["id"], task["id"], words["name"], words["button"], task["hue"], task["icon"])
                + f'<div class="panel task h-{task["hue"]}{order}" data-panel="{task["id"]}" {attributes}>{self.panel_head(words["name"], words["why"], task["icon"])}{body}{self.panel_foot()}</div>')

    def other_tasks(self, tasks):
        o = self.t["others"]
        tabs = "".join(f'<a class="tab" href="#{task["id"]}">{esc(task[self.lang]["tab"])}</a>' for task in tasks)
        lists = ""
        for task in tasks:
            attributes, body = self.task_body(task, o["hue"])
            lists += f'<div class="task{" in-order" if task.get("ordered") else ""}" {attributes}>{body}</div>'
        return (self.task_button("others", tasks[0]["id"], o["name"], o["button"], o["hue"], o["icon"])
                + f'<div class="panel others h-{o["hue"]}" data-panel="others">{self.panel_head(o["name"], "", o["icon"])}<nav class="tabs" aria-label="{esc(o["name"])}">{tabs}</nav>{lists}{self.panel_foot()}</div>')

    def tasks(self):
        tasks = self.s.texts["tasks"]
        return "".join(self.main_task(t) for t in tasks if t["main"]) + self.other_tasks([t for t in tasks if not t["main"]])

    # ---------- Каталог ----------
    def fold(self, part, rows, first_line=""):
        c = self.t["catalogue"]
        return (f'<details class="fold sec h-{part["hue"]}" id="cat-{part["id"]}" open><summary>{icon(part["icon"], False)}<span class="ttl"><h4>{esc(part[self.lang])}</h4><span class="cnt">{self.count(len(rows), "materials")}</span></span>'
                f'<span class="t-act"><span class="txt"><span class="off">{esc(c["show"])}</span><span class="on">{esc(c["hide"])}</span></span>{CHEVRON}</span></summary>{first_line}<ul class="mats">{"".join(map(self.material, rows))}</ul></details>')

    def rows(self):
        """Материалы раздела по порядку и разделы, которые делятся на группы."""
        texts = self.s.texts
        return {s["id"]: sorted((m for m in self.s.materials if m["category"] == s["id"]), key=lambda m: m["position"]) for s in texts["sections"]}, {g["category"] for g in texts["groups"]}

    def in_order(self):
        """Все материалы в том порядке, в каком они стоят в каталоге на странице."""
        texts, (rows, divided) = self.s.texts, self.rows()
        grouped = [self.s.pick(slug) for s in texts["sections"] if s["id"] in divided for g in texts["groups"] if g["category"] == s["id"] for slug in g["items"]]
        return grouped + [m for s in texts["sections"] if s["id"] not in divided for m in rows[s["id"]]]

    def catalogue(self):
        c, texts = self.t["catalogue"], self.s.texts
        rows, divided = self.rows()
        out = ""
        for s in texts["sections"]:
            if s["id"] in divided:
                groups = "".join(self.fold(g, [self.s.pick(slug) for slug in g["items"]]) for g in texts["groups"] if g["category"] == s["id"])
                out += f'<div class="group" id="cat-{s["id"]}"><h3>{esc(s[self.lang])}<span class="cnt">{self.count(len(rows[s["id"]]), "materials")}</span></h3>{groups}</div>'
        rest = "".join(self.fold(s, rows[s["id"]], f'<p class="first-line">{c["regulation"]}</p>' if s["id"] == "reg" else "") for s in texts["sections"] if s["id"] not in divided)
        return f'{out}<div class="group"><h3>{esc(c["other"])}</h3>{rest}</div>'

    def kind_links(self):
        links = "".join(f'<a class="pill" href="?kind={kind}" data-only="{kind}">{esc(name)} {sum(m["kind"] == kind for m in self.s.materials)}</a>' for kind, name in self.t["script"]["kinds"].items())
        return f'<p class="only needs-js"><span>{esc(self.t["catalogue"]["only"])}</span>{links}</p>'

    # ---------- Остальные блоки ----------
    def course(self):
        steps = "".join(self.step(self.s.pick(x["item"]), n, x[self.lang]) for n, x in enumerate(self.s.texts["course"], 1))
        before, link = self.t["course"]["webinars"]
        return f'<ol class="steps">{steps}</ol><p class="inrow">{nb(esc(before))}<a href="{esc(self.s.pick("gost56939-webinars")["url"])}">{esc(link)}</a>.</p>'

    def in_english(self):
        block = self.t.get("english")
        if not block:
            return ""
        steps = "".join(self.step(self.s.pick(x["item"]), n, x["goal"], link=x.get("link")) for n, x in enumerate(block["steps"], 1))
        return f'<section class="part" id="english"><div class="wrap"><h2>{esc(block["title"])}</h2><div class="path h-blue"><ol class="steps">{steps}</ol></div></div></section>'

    def questions(self):
        return "".join(f'<details class="fold" id="faq-{x["id"]}" data-q="{esc("|".join(x["queries"]))}"><summary><span class="ttl"><h3>{esc(x["question"])}</h3></span><span class="t-act">{CHEVRON}</span></summary>'
                       f'<div class="a">{dash(self.numbers(x["answer"]))}</div></details>' for x in self.s.faq[self.lang])

    def one_language(self, text):
        """Из разметки с парами data-l остаётся один язык."""
        drop = "ru" if self.lang == "en" else "en"
        text = re.sub(rf'<span(?: class="[^"]*")? data-l="{drop}">.*?</span>', "", text, flags=re.S)
        text = re.sub(rf'<span data-l="{self.lang}">(.*?)</span>', r"\1", text, flags=re.S)
        text = re.sub(r' data-i18n-aria="(\w+)" aria-label="[^"]*"', lambda m: f' aria-label="{esc(self.t["about"][m.group(1)])}"', text)
        if "data-l=" in text or "data-i18n" in text:
            raise BuildError(f"about.html: не удалось оставить один язык ({self.lang})")
        return text.replace(" — ", " – ").replace("—", "–")

    def about(self):
        source, t = self.s.about, self.t
        hero = self.one_language(find(r'<p class="role">.*?<div class="stats".*?</div>\s*</div>\s*</div>', source, "about.html, первый экран"))
        role, bio = find(r'<p class="role">.*?</p>', hero, "about.html, роль"), find(r'<p class="bio">.*?</p>', hero, "about.html, о себе кратко")
        stats = [re.fullmatch(r"(\d+\+?)\s*(.+)", re.sub(r"<[^>]+>", "", x), re.S) for x in re.findall(r'<div class="stat".*?</div>', hero, re.S)]
        if not stats or None in stats:
            raise BuildError("about.html: в числах первого экрана нужны число и подпись")
        numbers = "".join(f'<div class="stat"><b>{x.group(1)}</b><span>{x.group(2)}</span></div>' for x in stats)
        mail, telegram = self.s.texts["mail"], self.s.texts["telegram"]
        me = (f'<div class="me"><img src="/photo.jpg" alt="{esc(t["photo"])}" width="200" height="200" loading="lazy"><div><h3>{esc(t["author"])}</h3>{role}{bio}<p class="me-links"><a class="pill" href="mailto:{mail}">{mail}</a>'
              f'<a class="pill" href="https://t.me/{telegram}" rel="noopener">Telegram · @{telegram}</a></p><div class="stats">{numbers}</div></div></div>')
        section = self.one_language(find(r'<section class="about" id="about">.*?</section>', source, "about.html, раздел «Обо мне»")).replace('class="about"', 'class="part about"')
        head = find(r'<div class="about-head">.*?</div>', section, "about.html, заголовок раздела")
        title, lead = find(r"<h2.*?</h2>", head, "about.html, h2"), find(r"<p>.*?</p>", head, "about.html, вводный абзац")
        section = section.replace(head, f'<div class="about-head">{title}</div>{me}<div class="about-head">{lead}</div>')
        return section + self.one_language(find(r'<section class="contacts" id="contacts">.*?</section>', source, "about.html, контакты"))

    # ---------- Для поисковых систем ----------
    def meta_tags(self):
        t = self.t
        name = lambda key, value: f'<meta name="{key}" content="{esc(value)}">'
        prop = lambda key, value: f'<meta property="{key}" content="{esc(value)}">'
        return "\n".join([
            name("author", t["author"]), name("description", t["description"]), name("keywords", t["keywords"]),
            name("robots", "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1"), name("googlebot", "index, follow"), name("yandex", "index, follow"),
            '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f3f6f4">', '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0e1613">',
            prop("og:type", "profile"), prop("og:locale", t["locale"]), prop("og:locale:alternate", self.other["locale"]), prop("og:site_name", "pikov.expert"),
            prop("og:url", t["url"]), prop("og:title", t["title"]), prop("og:description", t["description"]),
            prop("og:image", PHOTO), prop("og:image:secure_url", PHOTO), prop("og:image:width", "640"), prop("og:image:height", "640"), prop("og:image:alt", t["photo"]),
            prop("profile:first_name", t["firstName"]), prop("profile:last_name", t["lastName"]),
            name("twitter:card", "summary"), name("twitter:title", t["title"]), name("twitter:description", t["description"]), name("twitter:image", PHOTO), name("twitter:image:alt", t["photo"])])

    def profile_record(self):
        record = self.s.profile[self.lang]
        if [x["@type"] for x in record["@graph"]] != ["Person", "WebSite"]:
            raise BuildError(f"profile.json: для {self.lang} нужны записи Person и WebSite")
        return record

    def materials_record(self):
        """Курс – Course, справочник – CreativeWork, лекция и практикум – LearningResource, как в /new/."""
        types = {"reference": "CreativeWork", "course": "Course"}
        author = {"@type": "Person", "name": self.t["author"], "url": SITE + "/"}
        items = [{"@type": "ListItem", "position": n, "item": {
            "@type": types.get(m["kind"], "LearningResource"), "name": self.title(m), "description": self.tidy(self.field(m, "description")), "url": m["url"],
            "inLanguage": m.get("languages", "ru"), "provider": author}} for n, m in enumerate(self.in_order(), 1)]
        return {"@context": "https://schema.org", "@type": "ItemList", "@id": SITE + "/#lectures", "name": self.t["listName"], "inLanguage": self.lang,
                "numberOfItems": len(items), "itemListElement": items}

    # ---------- Страница ----------
    def build(self):
        t, s, find_, c, ru = self.t, self.s, self.t["search"], self.t["catalogue"], self.t.get("russian")
        language, script = t["language"], t["script"]
        examples = "".join(f'<button class="pill{" extra" if x.get("wide") else ""}" type="button" data-act="example">{esc(x["text"])}</button>' for x in find_["examples"])
        nav = "".join(f'<a href="#{anchor}">{esc(text)}</a>' for anchor, text in t["nav"])
        home = self.other["language"]["href"]
        ru_line = f'<div class="ru-line" id="ruLine" lang="ru" hidden><div class="wrap"><a href="/ru/" data-href="/ru/" hreflang="ru">{esc(ru["line"])}</a></div></div>\n' if ru else ""
        ask_ru = f'<a class="btn" id="askRu" href="/ru/" data-href="/ru/" hidden>{esc(ru["ask"])}</a>' if ru else ""
        search_items = [{key: m[key] for key in SEARCH_FIELDS if key in m} for m in s.materials]
        return f"""<!DOCTYPE html>
<html lang="{self.lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="format-detection" content="telephone=no">
<title>{esc(t["title"])}</title>
{self.meta_tags()}
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="canonical" href="{t["url"]}">
<link rel="alternate" hreflang="en" href="{SITE}/">
<link rel="alternate" hreflang="ru" href="{SITE}/ru/">
<link rel="alternate" hreflang="x-default" href="{SITE}/">
<script>
{s.head_js}</script>
{s.counter}
<style>
{s.style}</style>
</head>
<body>
<a class="skip" href="#sections">{esc(t["skip"])}</a>
{ru_line}<header class="site-header"><div class="wrap">
<a class="brand" href="{home}">{s.mark}<span class="brand-name">{t["brand"]}</span></a>
<button class="hbtn menu-btn needs-js" id="menuBtn" type="button" aria-expanded="false" aria-controls="nav">{esc(t["menu"])}</button>
<nav class="site-nav" id="nav" aria-label="{esc(t["navLabel"])}">{nav}</nav>
<a class="hbtn" id="langLink" href="{language["href"]}" data-href="{language["href"]}" hreflang="{language["code"]}" aria-label="{esc(language["label"])}"><span class="lang-full" lang="{language["code"]}">{esc(language["full"])}</span><span class="lang-short" aria-hidden="true">{esc(language["short"])}</span></a>
<button class="hbtn needs-js" id="themeBtn" type="button" aria-label="{esc(script["toDark"])}">{SUN}{MOON}</button>
</div></header>
<main>
<section class="intro"><div class="wrap"><img src="/photo.jpg" alt="{esc(t["photo"])}" width="76" height="76"><div><h1>{esc(t["h1"])}</h1><p class="who">{esc(t["who"])}</p></div><p class="what">{self.numbers(t["what"])}</p></div></section>
<section class="band" id="sections"><div class="wrap">
<h2 class="q" id="ask" tabindex="-1">{esc(t["question"])}</h2>
<form class="finder needs-js" id="finder" role="search"><label class="lbl" for="q">{esc(find_["label"])}</label>
<div class="field"><div class="fld">{LENS}<input id="q" name="q" type="search" maxlength="120" autocomplete="off" enterkeyhint="search"></div><button class="go" type="submit">{esc(find_["button"])}</button></div>
<div class="examples"><span>{esc(find_["examplesLabel"])}</span>{examples}</div></form>
</div></section>
<section class="choice"><div class="wrap">
<p class="vh" id="live" role="status" aria-live="polite"></p>
<div class="results h-green" id="results" hidden><h3 id="resultHead" tabindex="-1"></h3><p class="note" id="resultNote"></p><div class="task-hint" id="taskHint" hidden><p></p><button class="btn main" type="button" data-act="task">{esc(t["showTask"])}<span class="vh"></span></button></div><ul class="mats" id="resultList"></ul>
<p class="results-foot"><button class="back" type="button" id="moreResults" data-act="more" hidden></button><button class="back" type="button" data-act="tasks">{esc(t["reset"])}</button><a class="back" href="#lectures">{esc(self.numbers(t["all"]))}</a>{ask_ru}</p></div>
<div class="tasks" id="tasks"><p class="lbl">{t["tasksLabel"]}</p>
<div class="tgrid">{self.tasks()}</div>
</div>
</div></section>
{self.in_english()}<section class="part" id="learning-paths"><div class="wrap"><h2>{nb(esc(t["course"]["title"]))}</h2><p class="lead">{esc(t["course"]["lead"])}</p><div class="path two h-green">{self.course()}</div></div></section>
<section class="part" id="lectures"><div class="wrap"><h2>{esc(self.numbers(c["title"]))}</h2><p class="lead">{esc(c["lead"])}</p>
{self.kind_links()}
<div class="toolline"><button class="back needs-js" type="button" id="allBtn" data-act="all">{esc(script["closeAll"])}</button><a href="{c["map"]["href"]}">{esc(c["map"]["text"])}</a><span>{esc(c["hours"])}</span></div>
{self.catalogue()}</div></section>
<section class="part faq" id="faq"><div class="wrap"><h2>{esc(t["faq"])}</h2>{self.questions()}</div></section>
{self.about()}
</main>
<footer class="site-footer"><div class="wrap"><p>{s.mark.replace('width="34" height="34"', 'width="28" height="28"')}© <span id="year">2026</span> {esc(t["footer"]["name"])}</p><a href="{t["footer"]["new"]["href"]}">{esc(t["footer"]["new"]["text"])}</a><span>pikov.expert</span></div></footer>
<template id="courseRow"><li><div><p class="m-title">{esc(t["course"]["title"])}</p><p class="m-meta">{esc(t["course"]["row"])}</p></div><a class="btn main" href="#learning-paths">{esc(t["course"]["button"])}</a></li></template>
<script id="ld-profile" type="application/ld+json">{script_json(self.profile_record())}</script>
<script id="ld-lectures" type="application/ld+json">{script_json(self.materials_record())}</script>
<script type="application/json" id="texts">{script_json(script)}</script>
<script type="application/json" id="materials">{script_json(search_items)}</script>
<script type="application/json" id="searchWords">{script_json(s.search_words)}</script>
<script>
{s.search_js}</script>
<script>
{s.app_js}</script>
</body>
</html>
"""


def write_all(files):
    """Сначала все временные файлы рядом, потом переименование: сбой на середине не портит прежние страницы."""
    temporary = []
    try:
        for path, text in files:
            path.parent.mkdir(parents=True, exist_ok=True)
            temporary.append(path.with_name(path.name + ".tmp"))
            temporary[-1].write_text(text, encoding="utf-8", newline="\n")
        for part, (path, _) in zip(temporary, files):
            os.replace(part, path)
    finally:
        for part in temporary:
            part.unlink(missing_ok=True)


def compare(path, text):
    """'' – совпало, иначе что не так."""
    if not path.exists():
        return "файла нет"
    have, need = read(path).split("\n"), text.split("\n")
    if have == need:
        return ""
    line = next((n for n, (a, b) in enumerate(zip(have, need), 1) if a != b), min(len(have), len(need)) + 1)
    return f"расходится с источниками, первая строка – {line}"


def main(argv):
    parser = argparse.ArgumentParser(description="Сборка главной страницы на двух языках")
    parser.add_argument("--out", type=Path, default=ROOT, metavar="ПАПКА", help="куда собирать, по умолчанию – корень сайта")
    parser.add_argument("--check", action="store_true", help="не записывать, а сравнить с тем, что на диске")
    options = parser.parse_args(argv)
    try:
        sources = Sources()
        files = [(options.out / name, Page(sources, lang).build()) for lang, name in PAGES.items()]
        if options.check:
            faults = [(path, compare(path, text)) for path, text in files]
            for path, fault in faults:
                print(f"{path}: {fault or 'совпадает'}")
            if any(fault for _, fault in faults):
                print("Собрать заново: python -X utf8 _PROJECT/home/build.py")
                return 1
            return 0
        write_all(files)
        for path, text in files:
            print(f"{path}: {len(text.encode()) // 1024} КБ, материалов {len(sources.materials)}")
        return 0
    except (OSError, BuildError) as error:
        print(f"Главная не собрана. {error}", file=sys.stderr)
        return 3
    except (KeyError, TypeError) as error:
        print(f"Главная не собрана. В источниках нет нужного поля или оно другого вида: {error!r}", file=sys.stderr)
        traceback.print_exc()
        return 3


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
