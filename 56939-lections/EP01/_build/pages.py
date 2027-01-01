"""Builds the pages of EP01: index.html (the video), slides.html, worksheet.html, sources.html.

python -X utf8 pages.py [--check]   --check builds again and compares with the files on disk.
Needs the markdown package. timing.json comes from the video build: {"seconds", "slides": {"1": 0.0, …}, "media", "bytes", "speech"}.
"""
import copy, hashlib, html, json, re, sys
from pathlib import Path

import markdown

HERE = Path(__file__).resolve().parent
OUT = HERE.parent
sys.path.insert(0, str(HERE))
from build import body, cued, speech, version  # noqa: E402  reason: the folder is not a package
from slides import SLIDES  # noqa: E402

URL = "https://56939-lections.pikov.expert/EP01/"
NAME = "Our analyzer flagged the parser. Who investigates before we ship?"
ABOUT = ("A video lecture for development teams. One warning, one Friday release, and a 90-day plan. Who can investigate, who can approve, "
         "and what Russian national standard 56939-2024, NIST SSDF, and OWASP SAMM ask you to write down.")
MENU = [("index.html", "Video"), ("slides.html", "Slides"), ("worksheet.html", "Worksheet"), ("sources.html", "Sources")]
THEME = """(function(){var k='ep01-theme',n=function(){var h=new Date().getHours();return h>=20||h<7},t;try{var s=JSON.parse(localStorage.getItem(k)||'null');if(s&&s.until>Date.now()&&(s.theme==='dark'||s.theme==='light'))t=s.theme}catch(e){/* reason: storage may be off; the time of day decides */}
document.documentElement.dataset.theme=t||(n()?'dark':'light');
document.addEventListener('DOMContentLoaded',function(){var b=document.getElementById('theme'),show=function(){var d=document.documentElement.dataset.theme==='dark';b.textContent=d?'\\u2600':'\\u263e';b.setAttribute('aria-label',d?'Switch to the light theme':'Switch to the dark theme')};show();
b.addEventListener('click',function(){var d=document.documentElement.dataset.theme==='dark'?'light':'dark',u=new Date();document.documentElement.dataset.theme=d;u.setHours(n()?(u.getHours()>=20?31:7):20,0,0,0);try{localStorage.setItem(k,JSON.stringify({theme:d,until:u.getTime()}))}catch(e){/* reason: storage may be off; the choice lasts until the page closes */}show()})})})();"""
METRIKA = """(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();for(var j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r){return;}}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,'script','https://mc.yandex.ru/metrika/tag.js?id=109116119','ym');ym(109116119,'init',{ssr:true,webvisor:false,clickmap:false,referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true});"""


def esc(text):
    return html.escape(re.sub(r"(?<=\w)'(?=\w)", "\u2019", text), quote=False)


def clock(seconds):
    return f"{int(seconds) // 60}:{int(seconds) % 60:02d}"


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


SPOKEN = [("C plus plus", "C++"), ("A P I", "API"), ("C I", "CI"), ("App Sec", "AppSec"), ("Nist", "NIST"), ("S S D F", "SSDF"), ("oh wasps", "OWASP\u2019s"), ("one point one", "1.1"), ("Sam", "SAMM"),
          ("twenty sixteen", "2016"), ("twenty twenty-four", "2024")]  # how the script writes a name for the ear, and how people read it


def said(n):
    """The paragraphs of the speech, without the marks of the pauses."""
    found = []
    for one in speech()[n].split("\n\n"):
        text = " ".join(re.sub(r"\[pause \d+\]", "", one).split())
        for ear, eye in SPOKEN:
            text = re.sub(rf"\b{re.escape(ear)}(?!\w)", eye, text)
        assert not re.search(r"\b[A-Z] [A-Z]\b(?!')|\[pause|wasp", text), (n, text)
        found += [esc(text)] if text else []
    return found


def page(name, title, about, css, inside, *, wide=False, tail=""):
    menu = "".join(f'<a href="{"./" if to == "index.html" else to}"{" aria-current=page" if to == name else ""}>{text}</a>' for to, text in MENU)
    url = URL + ("" if name == "index.html" else name)
    known = {"@context": "https://schema.org", "@type": "LearningResource", "name": title, "description": about, "inLanguage": "en", "url": url,
             "author": {"@type": "Person", "name": "Vitaliy Pikov", "url": "https://pikov.expert/"}}
    quote = html.escape
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{quote(about)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article"><meta property="og:locale" content="en_US"><meta property="og:site_name" content="Vitaliy Pikov">
<meta property="og:title" content="{quote(title)}"><meta property="og:description" content="{quote(about)}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{URL}assets/cover.png">
<script type="application/ld+json">{json.dumps(known, ensure_ascii=False)}</script>
<script>{THEME}</script>
<style>{css}</style>
<script>{METRIKA}</script>
</head>
<body><a class="skip" href="#main">Skip to the content</a>
<nav class="doc-route" aria-label="Lecture"><a class="brand-back" href="https://pikov.expert/">pikov.expert</a><a href="../">All webinars</a>{menu}</nav><button class="theme-toggle" id="theme" type="button" aria-label="Switch the theme"></button>
<main id="main"{' class="wide"' if wide else ''}>
{inside}
</main>
{tail}</body>
</html>
"""


def refused(timing):
    """What is wrong with timing.json; an empty list means the page can be built from it."""
    whole = lambda x: isinstance(x, int) and not isinstance(x, bool)  # noqa: E731  reason: one line, used here only
    number = lambda x: (whole(x) or isinstance(x, float)) and 0 <= x < 36000  # noqa: E731
    if not isinstance(timing, dict) or not isinstance(timing.get("slides"), dict):
        return ["timing.json has no slides"]
    names, starts, wrong = list(timing["slides"]), list(timing["slides"].values()), []
    if names != [str(one["n"]) for one in SLIDES]:
        wrong.append("the slides of timing.json and slides.py differ")
    if not all(number(at) for at in [*starts, timing.get("seconds")]):
        wrong.append("a time in timing.json is not a number of seconds")
    elif not starts or starts[0] != 0 or not all(a < b for a, b in zip(starts, [*starts[1:], timing["seconds"]])):
        wrong.append("the times in timing.json do not go up from zero")
    if not re.fullmatch(r"ep01-who-investigates-[0-9a-f]{12}\.mp4", str(timing.get("media"))):
        wrong.append(f"timing.json names no finished video: {timing.get('media')}")
    if not whole(timing.get("bytes")) or timing["bytes"] < 1_000_000:
        wrong.append("timing.json has no size of the video")
    if timing.get("speech") != version():
        wrong.append("the video was made from another version of script.md")
    return wrong


def refuses(timing):
    """The check of timing.json catches what it must: every spoiled copy is refused."""
    spoiled = []
    for key, value in [("media", ""), ("media", None), ("media", "draft.mp4"), ("bytes", 0), ("speech", "0" * 12), ("seconds", timing["slides"]["37"]), ("seconds", float("nan")), ("slides", {})]:
        spoiled.append(timing | {key: value})
    for n, at in [("5", timing["slides"]["6"]), ("1", 0.5), ("9", "9"), ("9", None)]:
        spoiled.append(copy.deepcopy(timing))
        spoiled[-1]["slides"][n] = at
    return [f"a spoiled timing.json was accepted: {number}" for number, one in enumerate(spoiled) if not refused(one)]


def index(timing):
    starts = {int(n): at for n, at in timing["slides"].items()}
    slides = [{"n": one["n"], "t": starts[one["n"]], "part": esc(one["part"]).replace("&amp;", "&"), "title": esc(one["title"]).replace("&amp;", "&"),
               "say": [html.unescape(text) for text in said(one["n"])]} for one in SLIDES]
    js, css = read("player.js"), read("site.css") + read("player.css")
    assert "</script" not in js.lower()
    lecture = json.dumps([{"id": 1, "title": NAME, "url": f"../media/ep01/{timing['media']}", "dur": timing["seconds"], "slides": slides}], ensure_ascii=False, separators=(",", ":"))
    lecture = lecture.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    stamp = hashlib.sha256((js + css + lecture).encode()).hexdigest()[:12]  # the window and the page check that they are of the same build
    inside = f"""<h1>{esc(NAME)}</h1>
<p class="lead">It’s Friday afternoon, the release ticket is open, and there’s a warning in it. Follow one team as it works out who can investigate, checks who can approve the release, and drafts a plan to make the parser checks repeatable.</p>
<p class="facts"><span>{round(timing["seconds"] / 60)} minutes</span><span>{len(SLIDES)} slides</span><span>3 short writing breaks</span><span>Vitaliy Pikov</span></p>
<p class="console-note">The video is playing in the other window, and so is the sound. Use the buttons, the time bar, and the keys here to control it. Close that window to bring the video back.</p>
<div class="stage">
<div class="player" id="player">
<div class="frame paused cover" id="frame"><video id="v" preload="metadata" poster="assets/cover.png" playsinline></video><canvas id="mirror" width="640" height="360" aria-label="Picture from the other window, no sound"></canvas><span class="tag" id="tag"></span></div>
<div class="ctl" id="ctl">
<input class="seek" id="seek" type="range" min="0" max="{int(timing["seconds"])}" step="1" value="0" aria-label="Position in the lecture">
<div class="bar"><button id="prev" type="button" aria-label="Previous slide">‹ Slide</button><button id="pp" type="button">Play</button><button id="next-b" type="button" aria-label="Next slide">Slide ›</button><span class="time" id="tm">0:00</span><span class="goto" id="goto" hidden></span><button id="mute" type="button" aria-pressed="true">Sound on</button><input class="vol" id="vol" type="range" min="0" max="100" step="5" value="100" aria-label="Volume"><button id="fs" type="button">Full screen</button><button id="tofront" type="button">Show the window</button><button id="pop" type="button">Open in a separate window</button></div>
</div>
<p class="status" id="status" role="status"></p>
<p class="hint">Click the picture or press Space to play and pause. The left and right arrows change slides, and F or a double click goes full screen.</p>
<p class="hint">Teaching a class? Open the video in a separate window and move it to the projector. This page stays with you as a remote with the text of each slide.</p>
<p class="hint" id="pophelp" role="alert" hidden></p>
</div>
<div class="now"><div class="pos" id="pos"></div><h2 id="nowh"></h2><div class="say" id="say" tabindex="0" role="region" aria-label="What is being said"></div><div class="next" id="next"></div></div>
</div>
<section class="with"><h2>Bring one ticket of your own</h2><p>The lecture stops three times so you can fill in a worksheet. <a href="worksheet.html">Print it or open it next to the video</a>. The <a href="slides.html">slides with the full text</a> are there if you’d rather read, and <a href="sources.html">the sources</a> show which clause stands behind each claim.</p></section>
<section class="chapters"><h2>What’s in the lecture</h2><ol id="chap"></ol></section>"""
    tail = f"""<div id="screen"><video id="sv" playsinline></video><button id="sbegin" type="button" hidden>Start</button><div id="snote" role="status" hidden></div><div class="sh" id="sh">Space or a click plays and pauses, the arrows change slides, F goes full screen</div></div>
<script type="application/json" id="vdata">{{"build":"{stamp}","lectures":{lecture}}}</script>
<script id="vjs">{js}</script>
"""
    return page("index.html", NAME, ABOUT, css, inside, wide=True, tail=tail)


def deck():
    shown = []
    for one in SLIDES:
        text = "".join(f"<p>{line}</p>" for line in said(one["n"]))
        shown.append(f'<article class="card"><div class="hold">{body(one, states=False)}</div><details open><summary>What I say here</summary>{text}</details></article>')
    script = """(function(){var list=[].slice.call(document.querySelectorAll('main>.card')),body=document.body,at=0;
var fit=function(){document.querySelectorAll('.hold').forEach(function(h){h.style.setProperty('--z',h.clientWidth/1920)})};
new ResizeObserver(fit).observe(document.getElementById('main'));fit();
var go=function(i){at=Math.max(0,Math.min(list.length-1,i));list.forEach(function(c,k){c.classList.toggle('on',k===at)});if(!body.classList.contains('show'))list[at].scrollIntoView();fit()};
var show=function(on){if(on){var y=list.findIndex(function(c){return c.getBoundingClientRect().bottom>120});at=y<0?0:y}body.classList.toggle('show',on);go(at);if(on&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(function(){/* reason: full screen may be refused; the slide still fills the window */});if(!on&&document.fullscreenElement)document.exitFullscreen()};
document.getElementById('present').addEventListener('click',function(){show(true)});
document.addEventListener('fullscreenchange',function(){if(!document.fullscreenElement&&body.classList.contains('show'))show(false);fit()});
document.addEventListener('keydown',function(e){if(!body.classList.contains('show')||e.ctrlKey||e.altKey||e.metaKey)return;var k=e.key;if(k==='Escape')show(false);else if(k==='ArrowRight'||k==='PageDown'||k===' ')go(at+1);else if(k==='ArrowLeft'||k==='PageUp')go(at-1);else if(k==='Home')go(0);else if(k==='End')go(list.length-1);else return;e.preventDefault()});
document.addEventListener('click',function(e){if(body.classList.contains('show')&&e.target.closest('main>.card'))go(at+(e.clientX<innerWidth/3?-1:1))});
var all=document.getElementById('text');all.addEventListener('click',function(){var on=all.getAttribute('aria-expanded')!=='true';all.setAttribute('aria-expanded',on);all.textContent=on?'Hide the text':'Show the text';document.querySelectorAll('main>.card>details').forEach(function(d){d.open=on})})})();"""
    css = read("site.css") + read("slides.css").replace("url(fonts/", "url(assets/fonts/") + read("deck.css")
    inside = f"""<h1>Slides</h1><p class="lead">{esc(NAME)} Every slide comes with the text of the lecture, so you can read it from start to finish.</p>
<p class="tools"><button id="present" type="button">Present the slides</button><button id="text" type="button" aria-expanded="true">Hide the text</button></p>
{chr(10).join(shown)}"""
    return page("slides.html", f"Slides | {NAME}", "All 37 slides with the full text of the lecture about an analyzer warning, a Friday release, and a 90-day plan.", css, inside, tail=f"<script>{script}</script>\n")


def article(name, source, title, about, extra=""):
    text = re.sub(r"\| _{20} \|", "| FILL |", read(source)).replace("______", '<span class="gap"></span>')
    made = markdown.markdown(text, extensions=["tables"]).replace("<td>FILL</td>", '<td class="fill"></td>')
    assert "FILL" not in made and "__" not in made
    made = made.replace("<table>", '<div class="scroll"><table>').replace("</table>", "</table></div>")
    made = re.sub(r"(>[^<]*)", lambda m: re.sub(r"(?<=\w)'(?=\w)", "\u2019", m[1]), made)
    return page(name, title, about, read("site.css") + read("article.css"), made.replace("</h1>", "</h1>" + extra, 1))


def main():
    timing = json.loads(read("timing.json"))
    if wrong := [*cued(), *(refused(timing) or refuses(timing))]:
        print(*wrong, sep="\n")
        return 1
    made = {"index.html": index(timing), "slides.html": deck(),
            "worksheet.html": article("worksheet.html", "worksheet.md", f"Worksheet | {NAME}", "A one-ticket worksheet for the lecture: Friday's release, the next 90 days, and what the standards ask you to keep.",
                                      '<p class="tools"><button type="button" onclick="print()">Print the worksheet</button></p>'),
            "sources.html": article("sources.html", "sources.md", f"Sources | {NAME}", "Clauses of Russian national standard 56939, NIST SSDF 1.1, and OWASP SAMM behind each slide of the lecture.")}
    bad = []
    for name, text in made.items():
        plain = re.sub(r"https?://[^\s\"'<>)]+", "", text)
        bad += [f"{name}: {found}" for found in re.findall(r"GOST|[А-Яа-яЁё]+|\u2014|\u2192", plain)]
        there = (OUT / name).read_text(encoding="utf-8") if (OUT / name).exists() else ""
        if "--check" in sys.argv:
            bad += [f"{name} differs from what its sources give"] if there != text else []
        else:
            (OUT / name).write_text(text, encoding="utf-8", newline="\n")
    print(*bad, sep="\n")
    print(len(made), "pages,", len(SLIDES), "slides, problems:", len(bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
