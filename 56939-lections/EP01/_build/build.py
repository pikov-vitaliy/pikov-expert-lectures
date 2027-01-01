"""Builds the slides of EP01. python -X utf8 build.py frames OUT_FOLDER | check

frames – every state of every slide as a picture for the video. check – cues are in the speech, nothing sticks out of a slide.
"""
import hashlib, html, json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from slides import SLIDES  # noqa: E402  reason: the folder is not a package


def speech():
    found = {}
    for part in re.split(r"(?m)^## (?=\d\d\. )", (HERE / "script.md").read_text(encoding="utf-8"))[1:]:
        found[int(part[:2])] = re.search(r"Speech:\s*(.*?)\n\s*Source:", part, re.S)[1]
    return found


def version():
    """A mark of the speech: the video and the page must be made from the same text."""
    return hashlib.sha256(json.dumps([[n, text.split()] for n, text in sorted(speech().items())]).encode()).hexdigest()[:12]


def body(one, states=True):
    """The markup of a slide. Without states everything is on, as in the slides for reading."""
    head = f"<h2>{html.escape(one['shown'], quote=False)}</h2>" if one["shown"] else ""
    inside = one["html"]
    if not states:
        inside = re.sub(r'class="hl([^"]*)" data-h="\d+"', r'class="hl\1 on"', inside)
        inside = re.sub(r' data-s="\d+"', "", inside)
    inside, head, part = (re.sub(r"(?<=\w)'(?=\w)", "\u2019", text) for text in (inside, head, html.escape(one["part"], quote=False)))
    return f'<section class="sl" id="slide-{one["n"]:02d}"><div class="strip"><span>{part}</span><span>{one["n"]}</span></div>{head}{inside}</section>'


def cued():
    said, wrong = speech(), []
    assert sorted(said) == [one["n"] for one in SLIDES] == list(range(1, 38)), "slides and speech differ"
    for one in SLIDES:
        at = -1
        for cue in one["cues"]:
            found = said[one["n"]].find(cue, at + 1)
            if found < 0:
                wrong.append((one["n"], cue))
            at = max(at, found)
        steps = {int(x) for x in re.findall(r'data-[sh]="(\d+)"', one["html"])}
        if not steps <= set(range(1, len(one["cues"]) + 1)):
            wrong.append((one["n"], f"steps {sorted(steps)}, cues {len(one['cues'])}"))
    return wrong


PAUSES = {7: (45, 45, 0), 28: (90, 90, 46), 29: (90, 45, 0), 34: (30, 30, 0)}  # slide: the length of the pause, seconds left at its beginning and end
CLOCK = """([left, whole]) => { document.querySelector('.clock').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'); document.querySelector('.bar i').style.width = 100 * (whole - left) / whole + '%'; }"""
SHOW = """(k) => { document.querySelectorAll('[data-s]').forEach(e => e.classList.toggle('on', +e.dataset.s <= k)); document.querySelectorAll('[data-h]').forEach(e => e.classList.toggle('on', +e.dataset.h <= k)); }"""
OUTSIDE = """() => { const box = document.querySelector('.sl').getBoundingClientRect(); const seen = [];
 document.querySelectorAll('.sl *').forEach(e => { if (e.closest('svg') && e.tagName !== 'text' || !e.textContent.trim() || e.closest('.strip')) return; const r = e.getBoundingClientRect();
   if (r.width && (r.left < 60 || r.right > box.right - 30 || r.bottom > box.bottom - 24 || r.top < 60)) seen.push(e.className + ': ' + e.textContent.trim().slice(0, 40) + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
   if (e.scrollWidth > e.clientWidth + 2 && !['inline'].includes(getComputedStyle(e).display) && !e.querySelector('.sticky') && !e.matches('.huge')) seen.push('wide ' + e.textContent.trim().slice(0, 40)); });
 const svg = [...document.querySelectorAll('.sl svg text')].filter(t => { const r = t.getBoundingClientRect(), v = t.closest('svg').getBoundingClientRect(); return r.right > v.right + 1 || r.left < v.left - 1; }).map(t => 'svg ' + t.textContent);
 return [...seen, ...svg]; }"""


def frames(out):
    from playwright.sync_api import sync_playwright

    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    css, bad = (HERE / "slides.css").read_text(encoding="utf-8").replace("url(fonts/", f"url({(HERE.parent / 'assets/fonts').as_uri()}/"), []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        blank = out / "slide.html"
        for one in SLIDES:
            blank.write_text(f'<!doctype html><html lang="en"><meta charset="utf-8"><style>body{{margin:0}}{css}</style>{body(one)}</html>'.replace('src="assets/', f'src="{(HERE.parent / "assets").as_uri()}/'), encoding="utf-8")
            page.goto(blank.as_uri())
            page.evaluate("document.fonts.ready")
            for k in range(len(one["cues"]) + 1):
                page.evaluate(SHOW, k)
                page.screenshot(path=str(out / f"s{one['n']:02d}-{k}.png"))
            bad += [(one["n"], text) for text in page.evaluate(OUTSIDE)]
            whole = PAUSES.get(one["n"])
            for left in range(whole[1], whole[2] - 1, -1) if whole else ():
                page.evaluate(CLOCK, [left, whole[0]])
                page.screenshot(path=str(out / f"p{one['n']:02d}-{left}.png"))
        browser.close()
    blank.unlink()
    return bad


if __name__ == "__main__":
    problems = cued()
    if sys.argv[1:2] == ["frames"]:
        problems += frames(sys.argv[2])
    print(*problems, sep="\n")
    print(len(SLIDES), "slides,", sum(len(one["cues"]) + 1 for one in SLIDES), "states, problems:", len(problems))
    sys.exit(1 if problems else 0)
