"""Builds the two front pages of the webinar series: index.html (English) and ru/index.html (Russian).

python -X utf8 series.py [--check]   --check builds again and compares with the files on disk.

The Russian names of the processes and the questions come from docs/03-episode-map.md. The look comes from EP01/_build/site.css.
Exit codes: 0 done or equal, 1 the pages or their sources are wrong, 2 wrong arguments, 3 a file could not be read or written.
"""
import html
import json
import os
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent
sys.path[:0] = [str(SITE / "EP01" / "_build"), str(SITE.parent / "_PROJECT")]
from pages import METRIKA, NAME, THEME  # noqa: E402  reason: the folder is not a package
from related_materials import RelatedError, apply  # noqa: E402

URL = "https://56939-lections.pikov.expert/"
SERIES = "Secure Software Development in Practice"
MAIL, TELEGRAM = "vitaly@pikov.expert", "UnderLineSecurity"
STANDARD = "https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64"
SSDF = "https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf"
SAMM = "https://owaspsamm.org/model/"
LECTURE = "PVS-2025-07-02-lecture.html"
BLOCKS = ["Planning the work and managing change", "Architecture, code, and static checks", "Dynamic analysis, builds, and secrets",
          "Dependencies, testing, and the release decision", "Delivery, support, and end of life"]
TOPICS = [  # the title of the webinar and the process of the standard, in our translation
    (NAME, "Planning secure development"),
    ("Security training that changes engineering decisions", "Staff training"),
    ("Turning security goals into testable requirements", "Security requirements"),
    ("Knowing exactly what you built and what changed", "Configuration management"),
    ("From security finding to verified fix", "Defects and change requests"),
    ("Security architecture as a set of testable decisions", "Software architecture"),
    ("Threat modeling that changes the design", "Threat modeling and the attack surface"),
    ("Secure coding rules your team can enforce", "Coding rules"),
    ("What a code review catches that tools miss", "Source code review"),
    ("Making static analysis part of everyday development", "Static analysis"),
    ("Finding runtime failures with sanitizers and fuzzing", "Dynamic analysis"),
    ("Compiler and build settings that improve security", "Secure build system"),
    ("Can you trust your CI build environment?", "Build environment security"),
    ("Protecting source code from unauthorized changes", "Code access and integrity"),
    ("Managing secrets beyond secret scanning", "Secrets management"),
    ("Using an SBOM to decide what to do about a vulnerable dependency", "Software composition analysis"),
    ("Detecting malicious changes in the software supply chain", "Checking for malware introduced through the supply chain"),
    ("Testing whether security features actually work", "Functional testing"),
    ("Testing how software holds up under overload and abuse", "Nonfunctional testing"),
    ("Making a release decision you can defend", "Release security"),
    ("Delivering software that users can verify", "Secure delivery"),
    ("Keeping software secure after delivery", "Product support"),
    ("Handling vulnerability reports from intake to disclosure", "Vulnerability response"),
    ("Finding vulnerabilities before the next incident", "Vulnerability discovery after release"),
    ("Retiring software without leaving users stranded", "Secure software retirement"),
]
WORDS = {
    "en": {
        "file": "index.html", "up": "", "other": ("ru/", "ru", "Русский"), "home": "https://pikov.expert/", "locale": ("en_US", "ru_RU"),
        "title": f"{SERIES}: a webinar series by Vitaliy Pikov", "author": "Vitaliy Pikov",
        "about": "Webinars in English for development teams. Each one takes a process from Russian national standard 56939-2024 and compares it with NIST SSDF and OWASP SAMM.",
        "skip": "Skip to the content", "nav": "This page", "menu": [("first", "First webinar"), ("topics", "Topics"), ("guests", "Take part")],
        "lead": "Webinars in English for development teams. Each one starts with a problem from day-to-day work, takes one process from Russian national standard 56939-2024, and compares it with NIST SSDF and OWASP SAMM.",
        "first": "The first webinar is ready to watch",
        "story": "It’s Friday afternoon, and the release ticket includes a static analyzer warning: a possible memory error in the parser. Follow the team as it looks for someone to investigate, asks who can approve the release, and drafts a 90-day plan to make the parser checks repeatable.",
        "facts": "27 min · 37 slides · three short writing breaks",
        "go": ["Watch", "Slides", "Worksheet", "Sources"], "cover": "Opening slide: Vitaliy Pikov next to a release ticket with an analyzer warning and nobody assigned to it",
        "topics": "All 25 topics", "note": "“Planned” means the topic is on the list, but there’s no recording yet. Titles and order may change. The numbers match the 25 processes in section 5 of the standard, and the process names are my translation.",
        "planned": "Planned", "now": "Ready to watch",
        "guests": "Bring an example from your own work",
        "invite": ["I’m looking for engineers to join me on a webinar and walk through a problem they’ve dealt with at work. Maybe an analyzer warning led to a real bug, nobody could reproduce a build, or a vulnerability report was harder to handle than expected. We’d talk in English.",
                   "Tell me which topic fits and what you’d like to show. Please leave out anything your company hasn’t cleared for sharing."],
        "footer": 'Vitaliy Pikov',
    },
    "ru": {
        "file": "ru/index.html", "up": "../", "other": ("../", "en", "English"), "home": "https://pikov.expert/ru/", "locale": ("ru_RU", "en_US"),
        "title": "Безопасная разработка ПО (РБПО): вебинары на английском и лекция на русском – Виталий Пиков", "author": "Виталий Пиков",
        "about": "На вебинарах на английском сравниваем процессы ГОСТ Р 56939-2024 с практиками NIST SSDF и OWASP SAMM. Есть и лекция на русском: история безопасной разработки и требования национальных стандартов.",
        "skip": "Перейти к содержанию", "nav": "Эта страница", "menu": [("first", "Первый вебинар"), ("russian", "Лекция на русском"), ("topics", "Темы"), ("guests", "Участие")],
        "lead": "Вебинары о безопасной разработке на английском языке. Каждый начинается с рабочей задачи, разбирает один процесс ГОСТ Р 56939-2024 и сравнивает его с NIST SSDF и OWASP SAMM. На этой же странице есть лекция на русском.",
        "first": "Первый вебинар уже можно смотреть",
        "story": "Анализатор нашёл возможную ошибку в парсере, а выпуск назначен на пятницу. Команда выясняет, кто разберёт предупреждение и кто вправе разрешить выпуск, и составляет план на 90 дней, чтобы каждый мог повторить проверки парсера и получить тот же результат.",
        "facts": "27 минут · 37 слайдов · три короткие паузы для своих заметок · на английском",
        "go": ["Смотреть", "Слайды с текстом", "Рабочий лист", "Источники"], "cover": "Первый слайд: Виталий Пиков и заявка на выпуск с предупреждением анализатора, исполнитель не назначен",
        "topics": "Темы вебинаров", "note": "«Планируется» значит, что тема выбрана, а записи ещё нет. Названия и порядок могут измениться. Номер совпадает с номером процесса в разделе 5 стандарта.",
        "question": "Кто разберёт предупреждение анализатора и кто вправе разрешить выпуск?",
        "planned": "Планируется", "now": "Можно смотреть",
        "guests": "Приходите со своим примером",
        "invite": ["Ищу инженеров, которые готовы разобрать на вебинаре случай из своей работы: предупреждение, за которым оказалась настоящая ошибка, сборку, которую никто не смог повторить, или сообщение об уязвимости. Говорить будем на английском.",
                   "Напишите, какая тема вам ближе и что хотите показать. Присылайте только то, что ваша компания разрешила показывать публично."],
        "footer": 'Виталий Пиков',
    },
}


# Questions that read better on this page than in the working map of the series.
QUESTIONS = {
    1: WORDS["ru"]["question"],
    5: "Как довести найденный дефект до исправления и убедиться, что он действительно исправлен?",
    10: "Как сделать статический анализ частью ежедневной работы команды?",
    11: "Как с помощью фаззинга и санитайзеров найти и воспроизвести сбой при обработке недоверенного файла?",
    16: "Как по перечню компонентов решить, что делать с уязвимой зависимостью?",
    17: "Что проверить, если известных уязвимостей у компонента нет, но есть подозрение, что при поставке в него добавили вредоносный код?",
    25: "Как вывести версию из эксплуатации и помочь пользователям перейти на другую?",
}


def episode_map():
    """The five blocks of docs/03-episode-map.md: the name of a block and its (number, process, question) rows, in Russian."""
    blocks = []
    for line in (SITE / "docs" / "03-episode-map.md").read_text(encoding="utf-8").splitlines():
        if found := re.fullmatch(r"## Блок \d\. (.+)", line):
            blocks.append((found[1], []))
        elif not blocks:
            if line.startswith(("### EP", "- Вопрос: ")):
                raise ValueError(f"03-episode-map.md: a topic stands before the first block: {line}")
        elif found := re.fullmatch(r"### EP(\d\d) — 5\.(\d+) (.+)", line):
            blocks[-1][1].append([int(found[1]), found[3], ""])
            if int(found[1]) != int(found[2]):
                raise ValueError(f"03-episode-map.md: EP{found[1]} stands for process 5.{found[2]}")
        elif (found := re.fullmatch(r"- Вопрос: (.+)", line)) and blocks[-1][1]:
            blocks[-1][1][-1][2] = found[1][0].upper() + found[1][1:]
    rows = [row for _, block in blocks for row in block]
    if [row[0] for row in rows] != list(range(1, len(TOPICS) + 1)) or len(blocks) != len(BLOCKS) or not all(row[2] for row in rows):
        raise ValueError(f"03-episode-map.md: expected {len(BLOCKS)} blocks and {len(TOPICS)} topics with a question, found {len(blocks)} and {len(rows)}")
    return blocks


def esc(text):
    return html.escape(text, quote=True)


def say(text):
    """Text of the page. The number of the standard stays on one line."""
    return re.sub(r"(?:ГОСТ Р )?56939-2024", r'<span class="nb">\g<0></span>', esc(text))


def topics(lang):
    w, out = WORDS[lang], ""
    for title, (name, rows) in zip(BLOCKS, episode_map()):
        lines = ""
        for n, process, question in rows:
            ready = n == 1
            head, about = (TOPICS[n - 1][0], f"Process 5.{n}: {TOPICS[n - 1][1]}") if lang == "en" else (process, QUESTIONS.get(n, question))
            head = f'<a href="{w["up"]}EP01/">{esc(head)}</a>' if ready else esc(head)
            lines += (f'<li><span class="n">{n}</span><span><span class="t">{head}</span> <span class="proc">{esc(about)}</span></span>'
                      f'<span class="state{" now" if ready else ""}">{w["now" if ready else "planned"]}</span></li>\n')
        out += f'<div class="block"><h3>{esc(title if lang == "en" else name)}</h3><ol>\n{lines}</ol></div>\n'
    return out


def middle(lang):
    """What only one of the two pages has: the three references in English, the materials in Russian."""
    if lang == "en":
        return f"""<section id="references"><h2>One process, three references</h2>
<p class="sub">The three overlap, but they don’t line up one to one. That’s why it helps to look at them side by side.</p>
<div class="three">
<div><h3>{say("Russian national standard 56939-2024")}</h3><p>Describes 25 processes for developing software securely. It took effect on December 20, 2024. The text is in Russian; the webinars explain it in English.</p><p><a href="{STANDARD}">Official record (in Russian)</a></p></div>
<div><h3>NIST SSDF 1.1</h3><p>The Secure Software Development Framework, published by the U.S. National Institute of Standards and Technology as SP 800-218.</p><p><a href="{SSDF}">SP 800-218 (PDF)</a></p></div>
<div><h3>OWASP SAMM</h3><p>The Software Assurance Maturity Model. Teams use it to assess their security practices and decide what to improve next.</p><p><a href="{SAMM}">The SAMM model</a></p></div>
</div></section>
"""
    return f"""<section id="russian"><h2>Лекция на русском и рабочий лист</h2>
<div class="russian">
<a href="../EP01/{LECTURE}"><h3>Лекция: история, стандарты и процессы</h3><p>Как развивались методологии безопасной разработки, что требуют национальные стандарты и как перейти от требований к процессам и результатам, которые можно проверить. 60–90 минут.</p></a>
<a href="../EP01/worksheet.html"><h3>Рабочий лист на английском</h3><p>Заявка на выпуск и план на 90 дней с заполненным примером. Его можно распечатать и заполнить на русском.</p></a>
</div></section>
"""


def page(lang):
    w, up = WORDS[lang], WORDS[lang]["up"]
    url = URL + ("ru/" if lang == "ru" else "")
    known = {"@context": "https://schema.org", "@type": "CollectionPage", "name": w["title"], "description": w["about"], "inLanguage": lang, "url": url,
             "author": {"@type": "Person", "name": w["author"], "url": w["home"]},
             "mainEntity": {"@type": "CreativeWorkSeries", "name": SERIES, "inLanguage": "en", "url": URL,
                            "hasPart": [{"@type": "LearningResource", "name": NAME, "inLanguage": "en", "url": URL + "EP01/"}]}}
    css = "".join((folder / name).read_text(encoding="utf-8") for folder, name in ((SITE / "EP01" / "_build", "site.css"), (HERE, "series.css")))
    css = css.replace("url(assets/fonts/manrope-latin", f"url({up}EP01/assets/fonts/manrope-latin").replace("url(assets/fonts/jetbrains", f"url({up}EP01/assets/fonts/jetbrains").replace("url(assets/fonts/manrope-cyr", f"url({up}assets/fonts/manrope-cyr")
    theme = THEME if lang == "en" else THEME.replace("Switch to the light theme", "Включить светлую тему").replace("Switch to the dark theme", "Включить тёмную тему")
    to, code, name = w["other"]
    links = "".join(f'<a href="#{part}">{esc(text)}</a>' for part, text in w["menu"])
    go = "".join(f'<a{" class=main" if not n else ""} href="{up}EP01/{file}">{esc(text)}</a>' for n, (file, text) in enumerate(zip(("", "slides.html", "worksheet.html", "sources.html"), w["go"])))
    invite = "".join(f"<p>{esc(text)}</p>" for text in w["invite"])
    english = ' lang="en"' if lang == "ru" else ""
    made = f"""<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(w["title"])}</title>
<meta name="description" content="{esc(w["about"])}">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="en" href="{URL}">
<link rel="alternate" hreflang="ru" href="{URL}ru/">
<link rel="alternate" hreflang="x-default" href="{URL}">
<meta property="og:type" content="website"><meta property="og:locale" content="{w["locale"][0]}"><meta property="og:locale:alternate" content="{w["locale"][1]}"><meta property="og:site_name" content="{esc(w["author"])}">
<meta property="og:title" content="{esc(w["title"])}"><meta property="og:description" content="{esc(w["about"])}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{URL}EP01/assets/cover.png">
<script type="application/ld+json">{json.dumps(known, ensure_ascii=False)}</script>
<script>{theme}</script>
<style>{css}</style>
<script>{METRIKA}</script>
</head>
<body><a class="skip" href="#main">{esc(w["skip"])}</a>
<nav class="doc-route" aria-label="{esc(w["nav"])}"><a class="brand-back" href="{w["home"]}">pikov.expert</a>{links}<a class="lang" href="{to}" hreflang="{code}" lang="{code}">{name}</a></nav><button class="theme-toggle" id="theme" type="button" aria-label="{"Switch the theme" if lang == "en" else "Сменить тему"}"></button>
<main id="main">
<h1{english}>{SERIES}</h1>
<p class="lead">{say(w["lead"])}</p>
<section class="first" id="first"><a class="cover" href="{up}EP01/" tabindex="-1" aria-hidden="true"><img src="{up}EP01/assets/cover.png" width="1920" height="1080" alt="{esc(w["cover"])}"></a>
<div class="about"><p class="label">{esc(w["first"])}</p><h2{english}><a href="{up}EP01/">{esc(NAME.replace("'", "’"))}</a></h2><p>{esc(w["story"])}</p><p class="facts">{esc(w["facts"])}</p><p class="go">{go}</p></div></section>
{middle(lang)}<section id="topics"><h2>{esc(w["topics"])}</h2><p class="sub">{esc(w["note"])}</p>
{topics(lang)}</section>
<section class="guest" id="guests"><h2>{esc(w["guests"])}</h2>{invite}<p class="to"><a href="mailto:{MAIL}">{MAIL}</a><a href="https://t.me/{TELEGRAM}" rel="noopener">Telegram: @{TELEGRAM}</a></p></section>
</main>
<footer>{w["footer"]}</footer>
</body>
</html>
"""
    return apply(made, f"56939-lections/{w['file']}")


def visible(text):
    """What a reader sees or a screen reader says: no scripts, styles, tags, or addresses."""
    text = re.sub(r"<(style|script)\b.*?</\1>", " ", text, flags=re.S)
    spoken = " ".join(re.findall(r'(?:alt|aria-label|content)="([^"]*)"', text))
    return re.sub(r"https?://\S+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text) + " " + spoken))


def faults(lang, text):
    """What must not reach a reader. The language switch is the one Russian word of the English page."""
    text = visible(text)
    wrong = re.findall("[—→←↔]|\u0424\u0421\u0422\u042d\u041a(?! России)", text)
    if lang == "en":
        wrong += re.findall(r"\bGOST\b|\bRBPO\b", text) + [word for word in re.findall(r"[А-Яа-яЁё]+", text) if word != WORDS["en"]["other"][2]]
    return [f"{WORDS[lang]['file']}: {word}" for word in wrong]


def main(args):
    if args not in ([], ["--check"]):
        print(__doc__, file=sys.stderr)
        return 2
    spoiled = [("en", "<p>GOST</p>"), ("en", "<p>Вебинар</p>"), ("en", '<img alt="Слайд">'), ("ru", "<p>раз — два</p>")]
    if missed := [text for lang, text in spoiled if not faults(lang, text)]:
        print("the check of the words let these through:", *missed, file=sys.stderr)
        return 1
    try:
        made = {lang: page(lang) for lang in WORDS}
        bad = [fault for lang, text in made.items() for fault in faults(lang, text)]
        for lang, text in made.items():
            path = SITE / WORDS[lang]["file"]
            if args:
                there = path.read_bytes() if path.exists() else None
                bad += [f"{WORDS[lang]['file']}: {'is missing' if there is None else 'differs from its sources'}"] if there != text.encode() else []
            elif not bad:
                path.parent.mkdir(exist_ok=True)
                new = path.with_name(path.name + ".tmp")
                new.write_text(text, encoding="utf-8", newline="\n")
                os.replace(new, path)
    except (ValueError, RelatedError) as error:
        print(error, file=sys.stderr)
        return 3 if isinstance(error.__cause__, OSError) else 1
    except OSError as error:
        print(error, file=sys.stderr)
        return 3
    print(*bad, sep="\n")
    print(f"{len(made)} pages, {len(TOPICS)} topics, problems: {len(bad)}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
