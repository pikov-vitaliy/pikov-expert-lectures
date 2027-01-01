"""The pages of the training day. python -X utf8 build.py [--check]

Text of the home page is here, practices are in practices.json, the look is in ../assets. --check builds again and compares with the disk.
"""
import hashlib, json, re, sys
from html import escape
from pathlib import Path

import papers

HERE = Path(__file__).resolve().parent
SITE, URL = HERE.parent, "https://fuzz-kit.pikov.expert/"
ABOUT = "A free training day about fuzzing operating system packages: a lecture and four practice sessions with the open-source tool Fuzz Kit, real openSUSE packages, and libFuzzer."
DAY = [("09:30","11:00","Lecture: from a source package to a tested one","How a fuzzer thinks, what coverage and sanitizers show, how a harness and a corpus are made, and how to read a run. Ninety minutes, a new picture every minute or so."),
("11:10","12:40","Practice 1. Where does the input come from?","Open an openSUSE source package: the spec file, the archive, the patches. Find the places where outside data enters the program and choose the functions worth fuzzing."),
("12:40","13:30","Lunch","If you have a model of your own, Fuzz Kit keeps working on your package while you eat."),
("13:30","15:00","Practice 2. What did the model put in the kit?","Read prepared harnesses for acl and chrony line by line, check them against a list of questions, and fix a practice harness with weak spots."),
("15:10","16:40","Practice 3, part 1. Run a harness and read the results","Build a harness and run it for a minute. Read the log, open the coverage report, add an input that reaches a new branch, and shrink the input that crashes a small training parser."),
("16:50","18:20","Practice 3, part 2. What can we tell from two runs?","Go through the results of both packages with the same list of questions: what we trust, what we do not know yet, what to check next. Then put a kit together for your own pipeline.")]
ST = [("unpack","parcel-open","Unpack","Lecture"),("build","oven","Build","Practice 1"),("targets","target","Targets","Practice 1"),("harness","wrap","Harness","Lunch"),("samples","sample","Samples","Practice 2"),("trial","cracked","Trial","Practice 3"),("review","book","Review","Practice 3"),("kit","crane","Kit","Practice 3"),("folder","chest","Folder","Practice 3")]
PAGES = ["lecture.html", "practice-1.html", "", "practice-2.html", "practice-3a.html", "practice-3b.html"]  # for each row of DAY; a page that is not ready yet is not linked


def ready(page):
    return bool(page) and (page in OUT or (SITE / page).is_file())


OUT = {}
WHOLE = {"index.html", "before.html", "lecture.html", "slides.html", "prompter.html", "handout.html", "sources.html", *(f"practice-{n}.html" for n in ("1", "2", "3a", "3b")), "assets/slides.css"}


# The visit counter used by every site of the author.
METRIKA = "(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();for(var j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r){return;}}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,'script','https://mc.yandex.ru/metrika/tag.js?id=109116119','ym');ym(109116119,'init',{ssr:true,webvisor:false,clickmap:false,referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true});"


def about_page(title, about, address):
    """What search engines read: the day is a course, its pages are parts of it."""
    author = {"@type": "Person", "name": "Vitaliy Pikov", "url": "https://pikov.expert/"}
    day = {"@type": "Course", "name": "Fuzzing operating system packages: a training day with Fuzz Kit", "url": URL}
    what = {"@context": "https://schema.org", "@type": "LearningResource", "name": title, "description": about, "inLanguage": "en", "url": address, "author": author, "isAccessibleForFree": True}
    if address == URL:
        return {**what, **day, "provider": author, "educationalLevel": "Beginner"}
    return {**what, "isPartOf": day}


def shell(page, title, about, body, scripts=(), nav="", kind=""):
    """The common frame. nav – links of the page itself."""
    extra = "".join(f'<script src="assets/{one}" defer></script>\n' for one in scripts)
    address = URL + ("" if page == "index.html" else page)
    OUT[page] = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} | Vitaliy Pikov</title>
<meta name="description" content="{escape(about)}">
<meta name="author" content="Vitaliy Pikov">
<link rel="canonical" href="{address}">
<meta property="og:type" content="website">
<meta property="og:title" content="{escape(title)}">
<meta property="og:description" content="{escape(about)}">
<meta property="og:url" content="{address}">
<meta property="og:image" content="{URL}pictures/cover-day.webp">
<script src="assets/theme.js"></script>
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/workshop.css">
<link rel="stylesheet" href="assets/day.css">
{'<link rel="stylesheet" href="assets/slides.css">' if kind in ("slides", "reader") else ""}{extra}<script type="application/ld+json">{json.dumps(about_page(title, about, address), ensure_ascii=False).replace("<", chr(92) + "u003c")}</script>
<script>{METRIKA}</script>
</head>
<body{f' class="{kind}"' if kind else ''}>
<a class="skip" href="#main">Skip to content</a>
<header>
<a class="brand" href="./"><span class="logo" aria-hidden="true"></span>Fuzzing day</a>
<nav aria-label="Sections">
{nav}
</nav>
<div class="right">
<a class="brand-back" href="https://pikov.expert/">All materials</a>
{'<button type="button" id="music" class="plain" aria-pressed="false" aria-label="Music" title="Music"><i class="icon i-note" aria-hidden="true"></i></button>' if page == "index.html" else ''}
{'<button type="button" id="sound" class="plain" aria-pressed="false" aria-label="Sounds of the workshop" title="Sounds of the workshop"><i class="icon i-speaker" aria-hidden="true"></i></button>' if "sounds.js" in scripts else ''}
<button type="button" id="theme" class="plain" aria-label="Switch theme" title="Switch theme"><i class="icon i-moon" aria-hidden="true"></i><i class="icon i-sun" aria-hidden="true"></i></button>
</div>
</header>
{body}
<p class="made">By <a href="https://pikov.expert/">Vitaliy Pikov</a>. Tool: <a href="https://www.npmjs.com/package/fuzz-kit">Fuzz Kit</a>, MIT license.</p>
<div class="ground" aria-hidden="true"></div>
</body>
</html>
"""


MARKED = re.compile(r"""
    (?:less\ -N|grep\ -nE\ '[^']+'|diff)\ [\w./*:+-]*/[\w./*+-]*[\w*] | \bls\ -a\b | (?<!\w)--only\b | \bgrep\ -nE\ '[^']+' | \blab\ (?:ready|open|build|fuzz|replay|shrink|coverage|exercise|verify)\b(?:\ (?:acl|chrony|labels|weak-harness)\b)?(?:\ out/[\w./-]*\w)?
  | (?<![\w/])/?(?:kits|out|exercises|runs|packages|targets|libacl|saved|work)/[\w./*+-]*[\w*/](?::\d+(?:-\d+)?)? | (?<![\w./])/work\b
  | (?<![\w/.])\w[\w-]*\.(?:c|h|sh|spec|am|in|txt|log|json|html|md|sha256)\b(?::\d+(?:-\d+)?)? | \b\w+_\w+\b(?:\(\))? | (?<!\w)%\w+ | \buser::[\w:,-]+
""", re.X)


def rich(text):
    """`code` and [words](address) in the texts of the practices. Commands, paths and names from the sources become code by themselves."""
    text = "".join(part if n % 2 else MARKED.sub(lambda m: f"`{m[0]}`", part) for n, part in enumerate(re.split(r"(`[^`]+`|\[[^\]]+\]\([^)]+\))", text)))
    text = escape(re.sub(r"(?<=\w)'(?=\w)", "\u2019", text), quote=False)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    return re.sub(r"\[([^\]]+)\]\((https://[^)\s]+)\)", r'<a href="\2">\1</a>', text)


def listed(items, tag="ul"):
    return f"<{tag}>" + "".join(f"<li>{rich(one)}</li>" for one in items) + f"</{tag}>" if items else ""


def answer(step, i, one):
    name, label = f"{step}-a{i}", rich(one["label"])
    if one["kind"] == "choice":
        choices = "".join(f'<label><input type="radio" name="{name}" value="{escape(x)}">{rich(x)}</label>' for x in one["options"])
        return f'<fieldset class="ask"><legend>{label}</legend>{choices}</fieldset>'
    if one["kind"] == "order":
        places = "".join(f"<option>{n}</option>" for n in range(1, len(one["options"]) + 1))
        rows = "".join(f'<label><select name="{name}-{n}" data-label="{escape(x)}"><option value="">–</option>{places}</select>{rich(x)}</label>' for n, x in enumerate(one["options"], 1))
        return f'<fieldset class="ask"><legend>{label}</legend>{rows}</fieldset>'
    field = f'<input type="text" name="{name}">' if one["kind"] == "short" else f'<textarea name="{name}" rows="4"></textarea>'
    return f'<label class="ask wide"><span>{label}</span>{field}</label>'


def run(c):
    note = f'<p class="hint">{rich(c["note"])}:</p>' if c.get("note") else ""
    shows = f'<p class="hint">You see something like this:</p><pre class="shows" tabindex="0">{escape(c["shows"], quote=False)}</pre>' if c.get("shows") else ""
    return f'{note}<div class="run"><pre tabindex="0"><code>{escape(c["run"], quote=False)}</code></pre><button type="button" class="plain copy">Copy</button></div>{shows}'


def answered(text):
    """An answer: paragraphs, and code where the lines end like code."""
    out = []
    for one in text.split("\n\n"):
        code = one.count(";") >= max(1, len(one.splitlines()) // 2) and not one.rstrip().endswith(".")
        out.append(f'<pre tabindex="0">{escape(one, quote=False)}</pre>' if code else f"<p>{rich(one)}</p>")
    return "".join(out)


def step(one, n=None):
    parts = [f'<p class="why">{rich(one["why"])}</p>', listed(one["do"], "ol")]
    for c in one["commands"]:
        parts.append(run(c))
    if one["look"]:
        parts.append(f'<div class="look"><h4><i class="icon i-lens" aria-hidden="true"></i>Look here</h4>{listed(one["look"])}</div>')
    if one["answer"]:
        parts.append('<div class="answers"><h4><i class="icon i-scroll" aria-hidden="true"></i>Write it down</h4>' + "".join(answer(one["id"], i, x) for i, x in enumerate(one["answer"], 1)) + "</div>")
    parts.append(f'<p class="checkpoint"><i class="icon i-flag" aria-hidden="true"></i><span><b>Checkpoint.</b> {rich(one["checkpoint"])}</span></p>')
    if one.get("stuck"):
        parts.append(f'<details><summary>Stuck?</summary><p>{rich(one["stuck"])}</p></details>')
    if one.get("teacher_answer"):
        parts.append(f'<details><summary>Show the answer</summary>{answered(one["teacher_answer"])}</details>')
    parts.append(f'<label class="done"><input type="checkbox" name="{one["id"]}-done">Done</label>')
    number = f'<span class="slot"><b>{n}</b></span>' if n else '<span class="slot"><i class="icon lg i-gem" aria-hidden="true"></i></span>'
    return f'<li class="panel step" id="{one["id"]}" data-minutes="{one["minutes"]}"><div class="step-head">{number}<h3>{rich(one["title"])}</h3><small>{one["minutes"]} min</small></div>' + "\n".join(x for x in parts if x) + "</li>"


def practices():
    source = HERE / "practices.json"
    if not source.is_file():
        return
    d = json.loads(source.read_text(encoding="utf-8"))
    for one in d["practices"]:
        start, end = one["time"].replace("–", "-").split("-")
        spent = sum(x["minutes"] for x in one["steps"])
        assert spent == 80, f"{one['id']}: {spent} minutes instead of 80"
        head = f'''<main id="main" class="free lesson" data-page="{one["id"]}" data-from="{start}" data-to="{end}">
<h1 class="sign">{rich(one["title"])}</h1>
<p class="sub">{rich(one["goal"])}</p>
<section class="panel hand"><p id="lesson-clock">{start}–{end}, Moscow time. The exercises take 80 minutes, leaving 10 to spare.</p><div class="day" id="lesson-bar" aria-hidden="true"></div>
<h2>What you hand in</h2>{listed(one["hand_in"])}
<div class="actions"><button type="button" class="go" id="save-answers">Download my answers</button><span class="hint" id="saved" role="status">Your answers stay in this browser.</span></div></section>
<ol class="steps">'''
        body = head + "\n".join(step(x, n) for n, x in enumerate(one["steps"], 1)) + "</ol>"
        if one["extra"]:
            body += '<section><h2>If you have time left</h2><ol class="steps">' + "\n".join(step(x) for x in one["extra"]) + "</ol></section>"
        if one["id"] == "practice-3b":
            body += "<section><h2>Question sheet</h2><div class=\"panel sheet\"><table><thead><tr><th>Question</th><th>Where to look</th><th>If there is no data</th></tr></thead><tbody>" + "".join(f'<tr><td>{rich(q["question"])}</td><td data-label="Where to look">{rich(q["where"])}</td><td data-label="If there is no data">{rich(q["no_data"])}</td></tr>' for q in d["question_sheet"]) + "</tbody></table></div></section>"
        if one["id"] == "practice-3a":
            body += '<section><h2>Harness or library?</h2><p class="sub">Decide first, then open the card.</p><div class="cards">' + "".join(f'<article class="panel"><pre tabindex="0">{escape(c["card"], quote=False)}</pre><details><summary>Open</summary><p><b>{escape(c["answer"].capitalize())}.</b> {rich(c["why"])}</p></details></article>' for c in d["harness_or_library"]) + "</div></section>"
        at = [x["id"] for x in d["practices"]].index(one["id"])
        links = "".join(f'<a href="{x["id"]}.html"{" aria-current=page" if x is one else ""}>{label}</a>\n' for x, label in zip(d["practices"], ("Practice 1", "Practice 2", "Practice 3, part 1", "Practice 3, part 2")))
        after = d["practices"][at + 1] if at + 1 < len(d["practices"]) else None
        where, words = (f'{after["id"]}.html', f'Next: {rich(after["title"])}') if after else ("./", "Back to the overview")
        body += f'<p class="actions"><a class="button go" href="{where}">{words}</a></p></main>'
        shell(f'{one["id"]}.html', one["title"], one["goal"], body, ("practice.js", "copy.js", "sounds.js", "ground.js"), links)


def before():
    source = HERE / "practices.json"
    if not source.is_file():
        return
    d = json.loads(source.read_text(encoding="utf-8"))
    parts = []
    for n, one in enumerate(d["before_the_day"], 1):
        runs = "".join(run(c) for c in one.get("commands", []))
        parts.append(f'<li class="panel step"><div class="step-head"><span class="slot"><b>{n}</b></span><h3>{rich(one["title"])}</h3></div>{listed(one["do"], "ol")}{runs}<p class="checkpoint"><i class="icon i-flag" aria-hidden="true"></i><span><b>Check.</b> {rich(one["check"])}</span></p></li>')
    shell("before.html", "Before the day: get your computer ready", "What to install for the fuzzing day: Docker, the lab image, the folder with packages and exercises, and an optional model of your own.", f"""<main id="main" class="free lesson">
<h1 class="sign">Before the day</h1>
<p class="sub">Do this the day before, on the computer you will bring. The build downloads 222 MB of packages, plus the openSUSE base image if Docker doesn’t have it yet.</p>
<ol class="steps">{chr(10).join(parts)}</ol>
<p class="actions"><a class="button go" href="practice-1.html">Practice 1</a><a class="button plain" href="./">Back to the overview</a></p></main>""", ("page.js", "copy.js", "sounds.js", "ground.js"), '<a href="before.html" aria-current=page>Before the day</a>\n<a href="practice-1.html">Practice 1</a>')


def lecture():
    """lecture.html and slides.html; timing.json comes from the video build."""
    if not (HERE / "timing.json").is_file():
        return
    import deck

    timing = json.loads((HERE / "timing.json").read_text(encoding="utf-8"))
    ids = [one["id"] for one in deck.LECTURE]
    starts = list(timing["slides"].values())
    wrong = deck.cued()
    wrong += [] if list(timing["slides"]) == ids else ["timing.json and lecture.json have different slides"]
    wrong += [] if starts[0] == 0 and all(a < b for a, b in zip(starts, [*starts[1:], timing["seconds"]])) else ["the times do not go up from zero"]
    wrong += [] if re.fullmatch(r"fuzzing-day-lecture-[0-9a-f]{12}\.mp4", timing["media"]) else ["timing.json names no finished video"]
    wrong += [] if timing["speech"] == deck.version() else ["the video was made from another text"]
    assert not wrong, wrong
    slides = [{"n": n, "t": timing["slides"][one["id"]], "part": deck.curly(one["part"]), "title": deck.curly(one["title"]), "say": [deck.curly(x) for x in one["text"].split("\n\n")]} for n, one in enumerate(deck.LECTURE, 1)]
    title, about = "From a source package to a tested one", "A 90-minute video lecture on fuzzing operating system packages: how a fuzzer thinks, coverage and sanitizers, harnesses, corpora, and how to read a result."
    lectures = json.dumps([{"id": 1, "title": title, "url": f"media/{timing['media']}", "dur": timing["seconds"], "slides": slides}], ensure_ascii=False, separators=(",", ":"))
    lectures = lectures.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    stamp = hashlib.sha256((lectures + (SITE / "assets/player.js").read_text(encoding="utf-8")).encode()).hexdigest()[:12]
    parts = len({one["part"] for one in deck.LECTURE})
    nav = '<a href="lecture.html"{}>Lecture</a>\n<a href="slides.html"{}>Slides</a>\n<a href="prompter.html">Prompter</a>\n<a href="sources.html">Sources</a>\n<a href="practice-1.html">Practice 1</a>'
    shell("lecture.html", title, about, f"""<main id="main" class="free">
<h1 class="sign">{title}</h1>
<p class="sub">{round(timing["seconds"] / 60)} minutes, {parts} sections, {len(slides)} slides. Watch it whole or open one section: each stands on its own. <a href="slides.html">The slides with the full text</a> are there if you would rather read.</p>
<p class="console-note note">The video is playing in the other window, and so is the sound. Use the buttons, the time bar, and the keys here to control it. Close that window to bring the video back.</p>
<div class="theater">
<div class="player" id="player">
<div class="frame paused" id="frame"><video id="v" preload="metadata" poster="pictures/lecture.webp" playsinline></video><canvas id="mirror" width="640" height="360" aria-label="Picture from the other window, no sound"></canvas><span class="tag" id="tag"></span></div>
<div class="ctl" id="ctl">
<input class="seek" id="seek" type="range" min="0" max="{int(timing["seconds"])}" step="1" value="0" aria-label="Position in the lecture">
<div class="bar-of"><button class="plain" id="prev" type="button" aria-label="Previous slide">‹ Slide</button><button id="pp" type="button">Play</button><button class="plain" id="next-b" type="button" aria-label="Next slide">Slide ›</button><span class="time" id="tm">0:00</span><span class="goto" id="goto" hidden></span><button class="plain" id="mute" type="button" aria-pressed="true">Sound on</button><input class="vol" id="vol" type="range" min="0" max="100" value="100" aria-label="Volume"><button class="plain" id="fs" type="button">Full screen</button><button class="plain" id="tofront" type="button">Show the other window</button><button class="go" id="pop" type="button">Open in a separate window</button></div>
</div>
<p class="status" id="status" role="status"></p>
<noscript><p>The player needs JavaScript. Without it you can still <a href="slides.html">read the slides with the full text</a>.</p></noscript>
<p class="hint">Space plays and pauses, the arrows change slides, F goes full screen. Teaching a class? Open the video in a separate window and move it to the projector: this page stays with you as a remote with the text of each slide. To give the lecture yourself, <a href="prompter.html">open the prompter</a>.</p>
<p class="hint" id="pophelp" role="alert" hidden></p>
</div>
<div class="panel now"><div class="pos" id="pos"></div><h2 id="nowh"></h2><div class="say" id="say" tabindex="0" role="region" aria-label="What is being said"></div><div class="next" id="next"></div></div>
</div>
<section class="chapters"><h2>Sections</h2><div class="panel"><ol id="chap"></ol></div></section>
</main>
<div id="screen"><video id="sv" playsinline></video><button id="sbegin" type="button" hidden>Start</button><div id="snote" role="status" hidden></div><div class="sh" id="sh">Space or a click plays and pauses, the arrows change slides, F goes full screen</div></div>
<script type="application/json" id="vdata">{{"build":"{stamp}","lectures":{lectures}}}</script>""", ("page.js", "player.js"), nav.format(" aria-current=page", ""), "watch")
    cards = "\n".join(f'<article class="card panel"><div class="hold">{deck.body(one, ".", states=False)}</div><details open><summary>What is said here</summary>{"".join(f"<p>{escape(deck.curly(x), quote=False)}</p>" for x in one["text"].split(chr(10) * 2))}</details></article>' for one in deck.LECTURE)
    OUT["assets/slides.css"] = deck.css(".").replace("url(./", "url(")
    shell("slides.html", "Slides: from a source package to a tested one", "All the slides of the lecture on fuzzing operating system packages, with the full text.", f"""<main id="main" class="free reading">
<h1 class="sign">Slides</h1>
<p class="sub">Every slide comes with the text of the lecture. Choose “Present the slides” to show them on one screen and use the arrow keys. Choose “Teach with two screens” to keep the text in front of you while the class sees only the slides.</p>
<p class="actions"><button id="present" class="go" type="button">Present the slides</button><button id="text" class="plain" type="button" aria-expanded="true">Hide the text</button><a class="button plain" href="prompter.html">Teach with two screens</a></p>
<noscript><style>.hold {{ overflow: auto; }}</style></noscript>
<button id="leave" class="plain" type="button">Exit</button>
{cards}
</main>""", ("page.js", "reading.js"), nav.format("", " aria-current=page"), "slides")
    minutes = lambda t: f"{int(t) // 60}:{int(t) % 60:02d}"
    cues = lambda one: [one["text"][a:z].strip() for at in [[one["text"].index(c) for c in one["cues"]]] for a, z in zip([0, *at[1:]], [*at[1:], None])]
    shell("prompter.html", "Prompter for the lecture", "The full text of the fuzzing lecture in large type, with a clock for the teacher.", papers.prompter(deck.LECTURE, timing, deck.curly, cues, minutes), ("page.js", "prompter.js"), nav.format("", "").replace('prompter.html"', 'prompter.html" aria-current=page'), "reader")


def around():
    links = '<a href="handout.html"{}>Handout</a>\n<a href="sources.html"{}>Sources</a>\n<a href="practice-1.html">Practice 1</a>'
    shell("handout.html", "Fuzzing day handout", "Commands of the lab, words in a libFuzzer log, questions for a harness and steps after a crash, on two pages.", papers.handout(), ("page.js", "print.js", "sounds.js", "ground.js"), links.format(" aria-current=page", ""))
    shell("sources.html", "Fuzzing day sources", "Documentation and projects behind the lecture and the practice sessions.", papers.sources(json.loads((HERE / "lecture.json").read_text(encoding="utf-8"))), ("page.js", "sounds.js", "ground.js"), links.format("", " aria-current=page"))


def home():
    def name(title, page):
        return f'<a href="{page}">{escape(title)}</a>' if ready(page) else escape(title)

    rows = "\n".join(f'<li data-from="{a}" data-to="{b}"><time>{a}–{b}</time><div><h3>{name(t, page)}</h3><span class="left"></span><p>{escape(d)}</p></div><span class="going" aria-hidden="true"></span></li>' for (a, b, t, d), page in zip(DAY, PAGES))
    road = "\n".join(f'<li class="ahead" data-station="{i}"><span class="slot"><i class="icon lg i-{p}" aria-hidden="true"></i></span><b>{n}</b><small>{w}</small></li>' for i, p, n, w in ST)
    more = "".join(f'<a class="button plain" href="{page}">{words}</a>' for page, words in (("slides.html", "Slides with the text"), ("handout.html", "Handout"), ("prompter.html", "Prompter for teachers"), ("sources.html", "Sources")) if ready(page))
    nav = '''<a href="#timetable"><i class="icon i-clock" aria-hidden="true"></i>Timetable</a>
<a href="#work"><i class="icon i-pick" aria-hidden="true"></i>What you do</a>
<a href="#before"><i class="icon i-bench" aria-hidden="true"></i>Before the day</a>'''
    shell("index.html", "Fuzzing day: from a source package to a tested one", ABOUT, f"""<div class="greeting"><div class="wrap">
<h1>From a source package to a tested one</h1>
<p>A one-day introduction to fuzzing on real openSUSE packages. You open a package, read the harnesses a model wrote for it, run them on your own computer, and decide what the results mean.</p>
<div class="actions"><a class="button go" href="#timetable"><i class="icon lg i-cart" aria-hidden="true"></i>See the day</a><a class="button plain" href="before.html">Get your computer ready</a></div>
</div></div>
<div class="stage"><div class="world" data-world="home" aria-hidden="true"></div></div>
<main id="main" class="free">
<div id="live">
<div id="world-state" hidden data-stations="" data-crew="" data-head="" data-launch="day" data-package="" data-end=""></div>
</div>
<section id="timetable">
<h2>The day, live</h2>
<p class="sub">Moscow time. The cart shows how far along the day is right now, whatever date you open this page.</p>
<div class="panel">
<p id="now-text">09:30–18:20, Moscow time</p>
<div class="day" id="day-bar" aria-hidden="true"></div>
<ol id="timetable-list">
{rows}
</ol>
</div>
<p class="actions">{more}</p>
</section>
<section class="rail">
<h2>Nine stations</h2>
<p class="sub">This is the road a package takes in Fuzz Kit. The sessions follow it.</p>
<div class="panel">
<ol class="stations" aria-label="Stations">
{road}
</ol>
</div>
</section>
<section id="work">
<h2>What you do</h2>
<div class="board">
<article class="panel"><img src="pictures/harness.webp" width="1664" height="936" loading="lazy" alt="A funnel feeds one stone at a time into a workbench machine."><div><h3>Read a harness</h3><p>A harness is a short program that passes the fuzzer’s bytes to one function. Ten are ready for you, five for acl and five for chrony. You decide whether each one tests what it says it tests.</p></div></article>
<article class="panel"><img src="pictures/seeds.webp" width="1664" height="936" loading="lazy" alt="An open box with six different stones in separate compartments."><div><h3>Choose the seeds</h3><p>The first inputs decide how far a run gets. You guess which branch an input should reach, then check the guess against a measurement.</p></div></article>
<article class="panel"><img src="pictures/maze.webp" width="1664" height="936" loading="lazy" alt="A lantern robot leaves a glowing trail in a stone maze."><div><h3>Follow the coverage</h3><p>You run the fuzzer, see which lines it reached, find one it missed, and help it get there.</p></div></article>
</div>
</section>
<section id="before">
<h2>Before the day</h2>
<div class="two">
<div class="panel"><h3>On your computer</h3><ul>
<li>Docker Desktop, or Docker Engine on Linux.</li>
<li>The lab: clang 17, coverage tools and everything needed to build the packages. You build the image once. It downloads 222 MB of packages and takes 1.9 GB on disk.</li>
<li><a href="downloads/fuzzing-day.zip">The course folder</a>, 1.6 MB: source packages, harnesses, inputs and exercises.</li>
<li>For your own runs: Node.js, Fuzz Kit 1.0.5 and any model with an OpenAI-compatible or Anthropic-compatible API. You can do every exercise without a model.</li></ul>
<p class="actions"><a class="button" href="before.html">Step by step</a></p></div>
<div class="panel"><h3>What you should know</h3><ul>
<li>How to read simple C: functions, pointers, buffers.</li>
<li>How to run commands in a terminal.</li>
<li>No fuzzing experience is needed.</li></ul>
<p>We work with open-source software in a container on your own computer. The packages come from openSUSE Leap 15.6, which reached the <a href="https://news.opensuse.org/2026/04/01/leap-15-eol/">end of support</a> in April 2026. Its source packages are still available, and the versions used here are pinned, so everyone gets the same results to discuss.</p></div>
</div>
</section>
<section class="author" id="instructor">
<h2>Your instructor</h2>
<div class="panel">
<div class="portrait"><img src="pictures/pikov.webp" width="636" height="432" alt="Vitaliy Pikov"></div>
<div><h3>Vitaliy Pikov</h3>
<p>I design and teach courses on secure software development. I’ve worked in IT for more than 25 years and taught for more than 10.</p>
<p>I also built Fuzz Kit, the tool you’ll use during the day.</p>
<p class="actions"><a class="button plain" href="https://pikov.expert/">More about me</a></p></div>
</div>
</section>
</main>""", ("day.js", "sounds.js", "ground.js", "music.js", "world.js"), nav)


before()
practices()
lecture()
around()
home()
sys.path.insert(0, str(SITE.parent / "_PROJECT"))
from related_materials import apply  # noqa: E402

OUT["index.html"] = apply(OUT["index.html"], "fuzz-kit/index.html")
if __name__ == "__main__":
    if "--check" in sys.argv:
        stale = [page for page, text in OUT.items() if not (SITE / page).is_file() or (SITE / page).read_bytes() != text.encode()]
        lost = sorted(WHOLE - set(OUT))  # a lost source must not pass for a page that has not changed
        print(f"{len(OUT)} files compared, stale: {stale or 'none'}, not built: {lost or 'none'}")
        sys.exit(1 if stale or lost else 0)
    for page, text in OUT.items():
        (SITE / page).write_bytes(text.encode())
    print("built:", ", ".join(OUT))
