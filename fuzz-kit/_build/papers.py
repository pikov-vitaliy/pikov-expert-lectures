"""The pages around the lecture: the handout for print, the prompter for a teacher, the sources."""
import json, re
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent

COMMANDS = [("lab ready", "check the tools, the class files and the free disk space"),
("lab open acl", "unpack a source package and prepare its sources the way openSUSE does"),
("lab build acl", "build the package with instrumentation and link its fuzz targets"),
("lab fuzz acl acl_from_text", "fuzz one target for a minute; the log and new samples stay in out"),
("lab replay acl acl_from_text FILE", "run one input three times and compare the outcomes"),
("lab coverage acl acl_from_text", "show which source lines the samples reach; add --only FILE for a single sample"),
("lab exercise labels", "create your own working copy of an exercise"),
("lab shrink labels saved/stop-first", "look for a smaller input that triggers the same crash"),
("lab verify labels", "check your fix")]
WORDS = [("#779927", "executions so far"), ("INITED", "the first samples have been read, fuzzing starts here"), ("NEW", "an input was kept because it showed the fuzzer something new"),
("REDUCE", "a smaller input that keeps a feature; look at corp to see whether the corpus grew"), ("pulse", "a regular sign of life, nothing new"), ("DONE", "the last progress line; the settings and the lab summary tell you why the run ended"),
("cov", "places in the instrumented code reached so far; these are not source lines"), ("ft", "features: the places, plus how many times each was hit"),
("corp", "inputs kept, and their total size"), ("exec/s", "speed: executions a second"), ("rss", "memory in use"), ("lim", "the longest input the fuzzer will try right now")]
HARNESS = ["Which function does it call, and who calls that function in the installed program?", "How do data and size become the arguments? What happens with an empty input and with a zero byte in the middle?",
"Does it truncate long inputs? Where does the limit come from?", "Does any state survive from one call to the next: a static buffer, a counter, a global?", "Does the same file always produce the same call? No clock, no random numbers.",
"Is everything it allocates freed on every path?", "What does it do with the return value? If it ignores it, which test checks it?"]
STOP = ["Save the input, the log and the build options before you change anything.", "Replay the file three times. Do the exit code and the SUMMARY line repeat?", "Read the report from the top: what happened, then the first line that belongs to your code.",
"Read the harness first. Did it break the rules of the function, or did the function break its own?", "Shrink the input and replay both files.", "Fix one thing. Then run the ordinary tests, the saved files and a short new run."]
REPORT = ["Package version and patches, build options, sanitizers.", "Target function and where its input comes from in the installed program.", "Command, seed corpus, length of the run and how it ended.",
"Lines and branches reached in the target’s source file, measured by a replay.", "Findings: the saved input, the outcome of three replays, the decision and its reason.", "What this run did not test."]

BOOKS = [("Lecture", [("libFuzzer: a library for coverage-guided fuzz testing", "https://llvm.org/docs/LibFuzzer.html", "the driver, corpus, dictionaries, log lines"),
("SanitizerCoverage", "https://clang.llvm.org/docs/SanitizerCoverage.html", "counters the compiler puts on the edges"), ("AddressSanitizer", "https://clang.llvm.org/docs/AddressSanitizer.html", "what it detects and what it costs"),
("UndefinedBehaviorSanitizer", "https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html", "available checks and how to make them stop the program"),
("Source-based Code Coverage", "https://clang.llvm.org/docs/SourceBasedCodeCoverage.html", "profile, index, report"), ("llvm-cov", "https://llvm.org/docs/CommandGuide/llvm-cov.html", "lines, regions and branches in the report"),
("llvm-profdata", "https://llvm.org/docs/CommandGuide/llvm-profdata.html", "merging raw profiles"), ("What makes a good fuzz target", "https://github.com/google/fuzzing/blob/master/docs/good-fuzz-target.md", "advice from Google’s fuzzing team"),
("Satisfiability Modulo Theories: a beginner’s tutorial", "https://cvc5.github.io/tutorials/beginners/overview.html", "what a solver does")]),
("Packages", [("Spec file format", "https://rpm.org/docs/latest/manual/spec.html", "sections, sources, patches"), ("rpmbuild(1)", "https://rpm.org/docs/latest/man/rpmbuild.1", "preparing and building a source package"),
("acl, the project", "https://savannah.nongnu.org/projects/acl", "the source of the first package"), ("acl_from_text(3)", "https://man7.org/linux/man-pages/man3/acl_from_text.3.html", "the function we fuzz in the lecture"),
("acl(5)", "https://man7.org/linux/man-pages/man5/acl.5.html", "what an access control list looks like"), ("chrony, the project", "https://chrony-project.org/", "the source of the second package"),
("cJSON", "https://github.com/DaveGamble/cJSON", "the library behind the weak harness exercise, MIT license"),
("openSUSE Leap 15.6 source packages", "https://download.opensuse.org/source/distribution/leap/15.6/repo/oss/src/", "where the packages come from"),
("Leap 15 reaches end of support", "https://news.opensuse.org/2026/04/01/leap-15-eol/", "why we pin the versions")]),
("Tools", [("Fuzz Kit", "https://www.npmjs.com/package/fuzz-kit", "the app we use, MIT license"), ("Docker Desktop", "https://docs.docker.com/desktop/", "installation and requirements")])]


def items(rows, tag="ul"):
    return f"<{tag}>" + "".join(f"<li>{escape(x, quote=False)}</li>" for x in rows) + f"</{tag}>"


def handout():
    pairs = lambda rows: "<table><tbody>" + "".join(f"<tr><th><code>{escape(a)}</code></th><td>{escape(b, quote=False)}</td></tr>" for a, b in rows) + "</tbody></table>"
    return f"""<main id="main" class="free lesson paper">
<h1 class="sign">Handout</h1>
<p class="sub">Two pages to keep next to the keyboard. <button type="button" class="go" id="print">Print</button></p>
<section class="panel"><h2>Lab commands</h2>{pairs(COMMANDS)}</section>
<section class="panel"><h2>Words in the log</h2>{pairs(WORDS)}</section>
<div class="two"><section class="panel"><h2>Seven questions for a harness</h2>{items(HARNESS, "ol")}</section>
<section class="panel"><h2>When the run stops</h2>{items(STOP, "ol")}</section></div>
<section class="panel"><h2>What belongs in the report</h2>{items(REPORT)}</section>
<p class="actions"><a class="button go" href="practice-1.html">Practice 1</a><a class="button plain" href="./">Back to the overview</a></p></main>"""


def sources(lecture):
    used = {x for one in lecture for x in one["sources"]}
    listed = {address for _, rows in BOOKS for _, address, _ in rows}
    assert used <= listed, f"sources of the lecture that are not on the page: {used - listed}"
    parts = "".join(f'<section class="panel"><h2>{group}</h2><ul class="books">' + "".join(f'<li><a href="{address}">{escape(title, quote=False)}</a><span>{escape(about, quote=False)}</span><small>{address.removeprefix("https://")}</small></li>' for title, address, about in rows) + "</ul></section>" for group, rows in BOOKS)
    return f"""<main id="main" class="free lesson paper">
<h1 class="sign">Sources</h1>
<p class="sub">Numbers from runs in the lecture and the practice sessions come from the lab itself. The course folder has the logs, so you can check them: <code>lecture/acl_from_text.txt</code> is the full log of the run on the lecture slides, and <code>runs</code> holds excerpts for the practice sessions.</p>
{parts}
<p class="actions"><a class="button go" href="lecture.html">Lecture</a><a class="button plain" href="./">Back to the overview</a></p></main>"""


def prompter(lecture, timing, curly, cues, minutes):
    cards = []
    for n, one in enumerate(lecture, 1):
        start = timing["slides"][one["id"]]
        paragraphs = "".join(f"<p>{escape(curly(x), quote=False)}</p>" for x in cues(one))
        cards.append(f'<article class="turn" id="{one["id"]}" data-at="{start}"><header><b>{n}</b><h2>{escape(curly(one["title"]), quote=False)}</h2><small>{escape(one["part"], quote=False)} · {minutes(start)}</small></header>{paragraphs}</article>')
    return f"""<main id="main" class="free prompter">
<div class="desk panel"><button type="button" class="go" id="start">Start the clock</button><b id="clock">0:00</b><span id="pace" role="status">Press Start when you begin to speak.</span><button type="button" class="go" id="open">Open the slides</button><label>Text size <input type="range" id="size" min="18" max="46" value="28"></label><span class="state" id="state" role="status"></span></div>
<h1 class="sign">Prompter</h1>
<p class="sub">For teachers who give this lecture themselves. Open the slides, move that window to the projector, and press F for full screen. Keep this page in front of you. The arrow keys or a presentation remote change the slide in both windows. The clock tells you if you are ahead or behind. A new paragraph means that something changes on the slide in the video.</p>
<p class="heard" id="said" role="status"></p><div class="stand"><div>{"".join(cards)}</div><aside class="peek" id="peek" aria-hidden="true" hidden><div><b>Current slide</b><div class="mini" id="this"></div></div><div><b>Next slide</b><div class="mini" id="then"></div></div></aside></div></main>"""
