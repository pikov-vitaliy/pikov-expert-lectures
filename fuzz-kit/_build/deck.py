"""The slides of the lecture. python -X utf8 deck.py frames FOLDER [s01 s02 …] | check

lecture.json – what is said: [{"id", "section", "part", "title", "text", "cues", "seconds", "sources"}]; slides.py – what is drawn: {"s01": markup or picture(…)}.
frames – every state of every slide as a picture for the video. check – cues are in the speech, steps match cues, nothing sticks out.
"""
import hashlib, json, re, sys
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from slides import DRAWN  # noqa: E402  reason: the folder is not a package

LECTURE = json.loads((HERE / "lecture.json").read_text(encoding="utf-8"))


def curly(text):
    return re.sub(r"(?<=\w)'(?=\w)", "\u2019", text)


def version():
    """A mark of the speech: the video and the page must be made from the same text."""
    return hashlib.sha256(json.dumps([[one["id"], one["text"].split()] for one in LECTURE]).encode()).hexdigest()[:12]


def css(to_assets):
    return (HERE / "slides.css").read_text(encoding="utf-8").replace("FONTS", f"{to_assets}/fonts").replace("IMG", f"{to_assets}/img")


def body(one, to_site, states=True):
    """The markup of a slide. Without states everything is on, as in the slides for reading."""
    drawn, number = DRAWN[one["id"]], int(one["id"][1:])
    strip, title = f'<div class="strip"><span>{escape(curly(one["part"]))}</span><span>{number}</span></div>', escape(curly(one["title"]), quote=False)
    if isinstance(drawn, dict):
        under = f'{drawn["over"]}</p>' if drawn["over"] else ""
        made = f'<section class="sl pic{" day" if drawn["day"] else ""}" id="{one["id"]}" style="--w:{drawn["width"]}px;--t:{drawn["size"]}px"><img src="{to_site}/pictures/{drawn["picture"]}.webp" alt="">{strip}<div class="over"><h2>{title}</h2>{under}</div></section>'
    else:
        made = f'<section class="sl" id="{one["id"]}">{strip}<h2>{title}</h2>{drawn}</section>'
    if not states:
        made = re.sub(r' data-[sh]="\d+"', "", made)
    return re.sub(r">([^<]*)", lambda m: ">" + curly(m[1]), made)


def steps(one):
    drawn = DRAWN[one["id"]]
    return {int(x) for x in re.findall(r'data-[sh]="(\d+)"', drawn["over"] if isinstance(drawn, dict) else drawn)}


def cued():
    wrong = [f"drawn but not said: {x}" for x in DRAWN if x not in {one["id"] for one in LECTURE}]
    for one in LECTURE:
        if one["id"] not in DRAWN:
            wrong.append(f"{one['id']}: not drawn")
            continue
        at = -1
        for cue in one["cues"]:
            if one["text"].count(cue) != 1 or one["text"].find(cue) <= at:
                wrong.append(f"{one['id']}: cue out of order or not unique: {cue}")
            at = one["text"].find(cue)
        if steps(one) != set(range(1, len(one["cues"]) + 1)):
            wrong.append(f"{one['id']}: steps {sorted(steps(one))}, cues {len(one['cues'])}")
    return wrong


SHOW = """(k) => { document.querySelectorAll('[data-s]').forEach(e => e.classList.toggle('on', +e.dataset.s <= k)); document.querySelectorAll('[data-h]').forEach(e => e.classList.toggle('lit', +e.dataset.h === k)); }"""
OUTSIDE = """() => { const seen = [], low = document.querySelector('.sl').classList.contains('pic') ? 1050 : 1006;
 document.querySelectorAll('.sl *').forEach(e => { if (e.closest('.strip') || e.closest('svg') || e.tagName === 'IMG') return; const r = e.getBoundingClientRect(); if (!r.width || !(e.textContent.trim() || e.matches('.ic,.box,.cells'))) return;
   if (r.left < 60 || r.right > 1860 || r.bottom > low || r.top < 96) seen.push('outside: ' + e.className + ' ' + e.textContent.trim().slice(0, 40) + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
   if (e.scrollWidth > e.clientWidth + 3 && getComputedStyle(e).display !== 'inline' && !e.matches('.tiles,.row,.col,.bar')) seen.push('wider than its place: ' + e.className + ' ' + e.textContent.trim().slice(0, 40)); });
 return [...new Set(seen)].slice(0, 4); }"""


def frames(out, only=()):
    from playwright.sync_api import sync_playwright

    out, bad = Path(out), []
    out.mkdir(parents=True, exist_ok=True)
    blank, site = out / "slide.html", HERE.parent.as_uri()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        for one in LECTURE:
            if only and one["id"] not in only or one["id"] not in DRAWN:
                continue
            blank.write_text(f'<!doctype html><html lang="en"><meta charset="utf-8"><style>body{{margin:0}}{css(site + "/assets")}</style>{body(one, site)}</html>', encoding="utf-8")
            page.goto(blank.as_uri())
            page.evaluate("Promise.all([...document.fonts].map(f => f.load()).concat([...document.images].map(i => i.decode())))")
            for k in range(len(one["cues"]) + 1):
                page.evaluate(SHOW, k)
                page.screenshot(path=str(out / f"{one['id']}-{k}.png"))
            bad += [f"{one['id']}: {text}" for text in page.evaluate(OUTSIDE)]
        browser.close()
    blank.unlink()
    return bad


if __name__ == "__main__":
    problems = cued()
    if sys.argv[1:2] == ["frames"]:
        problems += frames(sys.argv[2], sys.argv[3:])
    print(*problems, sep="\n")
    print(len(LECTURE), "slides,", sum(len(one["cues"]) + 1 for one in LECTURE), "states, problems:", len(problems))
    sys.exit(1 if problems else 0)
