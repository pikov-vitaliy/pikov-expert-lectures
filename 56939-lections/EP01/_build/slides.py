"""The slides of the lecture: what is drawn and at which words of the speech each part appears.

A slide is a dict: n, title, part, html, cues. data-s="2" in the html appears with the second cue, data-h="2" is highlighted with it.
A cue is the beginning of a phrase in script.md, word for word; build.py refuses a phrase that is not there.
"""
SLIDES = []
PARTS = {1: "Can we ship?", 4: "What's in the build?", 8: "Who takes the warning?", 13: "What does the standard ask for?", 18: "What can we commit to?",
         24: "Write the first ticket", 30: "What transfers from SSDF and SAMM?", 33: "Hand it to a teammate"}


def slide(n, title, html, *cues, show_title=None):
    SLIDES.append({"n": n, "title": title, "shown": title if show_title is None else show_title, "part": PARTS[max(k for k in PARTS if k <= n)], "html": html, "cues": cues})


def row(key, value, **marks):
    extra = "".join(f' data-{k}="{v}"' for k, v in marks.items() if k == "s")
    inside = f'<span class="hl" data-h="{marks["h"]}">{value}</span>' if "h" in marks else value
    return f'<div class="row"{extra}><span class="k">{key}</span><span class="v">{inside}</span></div>'


def ticket(head, small, *rows, style=""):
    return f'<div class="ticket" style="{style}"><header>{head}<small>{small}</small></header>{"".join(rows)}</div>'


BLANK = '<i class="blank"></i>'
LINE = '<i class="line"></i>'
OPEN, UNKNOWN = '<span class="tag">Unassigned</span>', '<span class="tag">Unknown</span>'


def prompt(seconds, head, *fields, note="", tight="", left=None):
    left = seconds if left is None else left
    rows = "".join(row(one, LINE) if isinstance(one, str) else f'<div class="row pair">{"".join(f"<span class=k>{half}</span><span class=v>{LINE}</span>" for half in one)}</div>' for one in fields)
    return (f'<div class="body col {tight}" style="justify-content:flex-start;gap:0">{ticket(head, f"<b class=clock>{left // 60}:{left % 60:02d}</b>", rows, style="--k:560px;flex:none")}{note}'
            f'<div class="bar"><i{f" style=width:{100 * (seconds - left) // seconds}%" if left < seconds else ""}></i></div></div>')


slide(1, "Our analyzer flagged the parser. Who investigates before we ship?", f"""
<div class="opener"><img class="portrait" src="assets/pikov.webp" alt="Vitaliy Pikov" width="848" height="897"><p class="series">Secure Software Development in Practice</p>
<h2 class="huge">Our analyzer<br> flagged the parser.<br> <span class="hl on">Who</span> investigates<br> before we ship?</h2>
{ticket("Friday's release", "Release ticket", row("Analyzer warning", "Possible memory error"), row("Where", "C++ parser"), row("Assigned to", BLANK))}
<p class="author">Vitaliy Pikov</p><div class="sticky" data-s="1">“I can take a look<br>Monday morning.”</div></div>""", "“I can take a look Monday morning.”", show_title="")

slide(2, "What did you just hear?", """
<div class="body col" style="gap:40px"><div class="say" data-s="1"><b>Developer</b><span>“What did the tool flag?”</span></div>
<div class="say r" data-s="2"><b>Security</b><span>“Do we ship that code?”</span></div>
<div class="say m" data-s="3"><b>Release owner</b><span>“Is there time for a fix?”</span></div></div>""", "The developer wants to see", "Meanwhile, the security engineer's", "The person running the call")

slide(3, "Two jobs on the same page", f"""
<div class="body col" style="gap:36px"><div data-s="1">{ticket("Friday's release", "today", '<div class="big" style="padding:34px 0 0">Who can investigate today?</div>')}</div>
<div data-s="2">{ticket("Next 90 days", '<span data-s="3">teaching example</span>', '<div class="big" style="padding:34px 0 0">How will we check the next build?</div>')}</div></div>""",
      "At the top, under", "Down below, you'll draft", "I've given our team ninety days")

slide(4, "Which parser are we talking about?", """
<div class="body"><svg viewBox="0 0 1690 700" width="1690" role="img" aria-label="Importer 2.0 holds a C++ parser, a service API and the libraries we ship. How it relates to the release candidate is an open question.">
<rect x="4" y="60" width="980" height="620" rx="14" fill="none" stroke="#14222c" stroke-width="5"/><rect x="44" y="20" width="370" height="84" rx="8" fill="#14222c"/><text x="72" y="77" font-size="46" style="fill:#fff">Importer 2.0</text>
<g data-s="1"><rect x="70" y="160" width="850" height="190" rx="10" fill="#fff"/><text x="110" y="240" font-size="56">C++ parser</text><text x="110" y="302" font-size="36" style="fill:#51636f">reads the files</text></g>
<g data-s="2"><rect x="70" y="390" width="405" height="230" rx="10" fill="#fff"/><text x="110" y="520" font-size="46">Service API</text></g>
<g data-s="3"><rect x="515" y="390" width="405" height="230" rx="10" fill="#fff"/><text x="555" y="500" font-size="46">Libraries</text><text x="555" y="560" font-size="46">we ship</text></g>
<g data-s="4"><path d="M930 255H1190" stroke="#d23f1f" stroke-width="7" stroke-dasharray="20 16"/><path d="M1200 150l220-80 220 80v230l-220 90-220-90z" fill="#f3cf73" stroke="#14222c" stroke-width="5" stroke-linejoin="round"/><path d="M1200 150l220 85 220-85M1420 235v235" fill="none" stroke="#14222c" stroke-width="5"/>
<text x="1230" y="550" font-size="46">Release candidate</text><text x="1036" y="226" font-size="120" style="fill:#d23f1f;font-weight:800">?</text></g></svg></div>""",
      "The parser reads the files", "There's also a small service", "and we ship some third-party", "The developer sends you a link")


def record(name, *marks):
    cells = "".join(f'<div><div class="k">{one}</div><div class="hl" data-h="{mark}" style="display:inline-block;margin-top:14px;font:700 58px JetBrains Mono,monospace">?</div></div>' for one, mark in zip(("commit", "target", "configuration"), marks))
    return f'<div class="card" style="display:grid;grid-template-columns:480px 1fr 1fr 1.2fr;align-items:center;gap:40px;padding:52px 60px"><h3>{name}</h3>{cells}</div>'


slide(5, "Can you match the run to the build?", f"""
<div class="body col">{record("Release build", 1, 3, 3)}{record("Analyzer run", 2, 3, 3)}
<p data-s="4" class="big" style="margin-top:20px">Anything that doesn't match goes in the ticket.</p></div>""",
      "Which commit did we build from", "Now pull up the analyzer report", "The build job in our continuous", "Compare those with what the analyzer")

slide(6, "Can we leave the prototype out?", """
<div class="body"><svg viewBox="0 0 1690 720" width="1690" role="img" aria-label="Old prototype: any code or dependencies in this build? Yes or unknown, keep checking. No, show why we can leave it out.">
<path d="M640 36h150l34 40h226v150H640z" fill="#f3cf73" stroke="#14222c" stroke-width="5" stroke-linejoin="round"/><text x="700" y="172" font-size="44">Old prototype</text>
<path d="M845 226v44" stroke="#14222c" stroke-width="6"/><rect x="330" y="270" width="1030" height="120" rx="12" fill="#14222c"/><text x="845" y="346" font-size="46" text-anchor="middle" style="fill:#fff">Any code or dependencies in this build?</text>
<g data-s="1"><path d="M600 390v60H400v50" fill="none" stroke="#d23f1f" stroke-width="7"/><rect x="60" y="500" width="700" height="190" rx="12" fill="#fff" stroke="#d23f1f" stroke-width="6"/><text x="104" y="574" font-size="38" style="fill:#d23f1f">Yes or unknown</text><text x="104" y="642" font-size="52">Keep checking</text></g>
<g data-s="2"><path d="M1090 390v60h200v50" fill="none" stroke="#0a6b51" stroke-width="7"/><rect x="930" y="500" width="700" height="190" rx="12" fill="#fff" stroke="#0a6b51" stroke-width="6"/><text x="974" y="574" font-size="38" style="fill:#0a6b51">No</text><text x="974" y="642" font-size="44">Show why we can leave it out</text></g></svg></div>""",
      "What if we still pull in a library", "If nothing from that folder ships")

slide(7, "Where would you draw the line?", prompt(45, "What's in, what's out", "Product and version", "Component", "Proposed exclusion", "What would justify it?"))

slide(8, "What can we recover from the last run?", """
<div class="body"><table><tr><th style="width:44%">Importer 2.0</th><th>What we know</th></tr><tr><td>Last known run</td><td><span data-s="1">Started manually</span></td></tr>
<tr><td>Targets and configurations</td><td><span data-s="2" class="tag" style="font-size:40px">Unclear</span></td></tr><tr><td>Past decisions</td><td><span data-s="3" class="tag" style="font-size:40px">Some records missing</span></td></tr></table></div>""",
      "On the importer team", "but we can't tell which targets", "Some of the earlier decisions")

slide(9, "Who can take it today?", f"""
<div class="body">{ticket("Friday's release", "Analyzer warning", row("Investigator", OPEN), row("Time available", UNKNOWN), row("First step", "Match the report to the candidate", s=1), row("Report back by", BLANK, s=2))}</div>""",
      "“Could you check today", "When could you get back")

slide(10, "What would change your mind?", """
<div class="body"><div class="card" style="width:100%;padding:60px 72px 66px"><h3 style="display:inline-block;padding:10px 26px 14px;border-radius:8px;background:var(--mark);color:var(--mark-ink)" class="big">Application security (AppSec)</h3>
<div class="grid" style="margin-top:56px;gap:40px"><p class="big" data-s="1">What makes the warning credible?</p><p class="big" data-s="2">What would rule it out for this build?</p>
<p class="big" data-s="3" style="padding-top:40px;border-top:4px dashed var(--line);color:var(--open)">What's still unknown?</p></div></div></div>""",
      "Together they can agree", "If we're relying on a build setting", "If the code is in the build")

slide(11, "Who can make the call?", f"""
<div class="body" style="gap:90px"><div class="card" style="flex:0 0 560px;min-height:560px;border-top:22px solid var(--tape)"><h3>Release policy</h3><p class="big" style="margin-top:60px"><span class="hl" data-h="1">Who can approve this release?</span></p></div>
{ticket("Release ticket", "kept by the release owner", row("Decision", BLANK, s=2), row("Reason", BLANK, s=2), row("Approver", BLANK, s=2), row("Investigation", '<span class="link">link</span>', s=2), style="--k:330px")}</div>""",
      "In our example, the release owner", "Once that person makes the call")

slide(12, "What if everyone's booked?", """
<div class="body col" style="gap:44px"><p class="huge" data-s="1">“Which work can we move?”</p><p class="big" data-s="1" style="margin-bottom:26px">The project sponsor decides.</p><div class="grid" style="grid-template-columns:1fr 1fr"><div class="card edge go" data-s="2" style=""><h3>Somebody's free</h3><p>The engineering lead confirms when they can start.</p></div>
<div class="card edge stop" data-s="3" style=""><h3>Nobody until Monday</h3><p>The engineering lead tells the release owner today.</p></div></div></div>""",
      "The engineering lead brings", "If the sponsor frees somebody", "If not, the lead tells")

slide(13, "Why look at the process?", """
<div class="body col" style="gap:60px"><div class="grid" style="grid-template-columns:1fr 1fr"><div class="card" style="padding:70px 56px 80px"><p class="huge" style="font-size:84px">Is this build ready?</p></div><div class="card" data-s="1" style="padding:70px 56px 80px;background:var(--ink);color:var(--board)"><p class="huge" style="font-size:84px">Could we repeat the check?</p></div></div>
<p data-s="2" class="big">Russian national standard 56939-2024 <span class="soft">· § 5.1, planning</span></p></div>""",
      "What happens if the person", "Let's use the planning section")

slide(14, "Which edition did the checklist come from?", """
<div class="body"><table><tr><th>Edition</th><th>Section 5</th><th>Same Russian verb</th></tr><tr><td class="mono" style="font-size:72px">2016</td><td><span data-s="1">9 groups of measures</span></td><td><span data-s="3">Recommendation<br><span class="soft" style="font-weight:500;font-size:34px">“should” · § 4.2</span></span></td></tr>
<tr><td class="mono" style="font-size:72px">2024</td><td><span data-s="2">25 processes</span></td><td><span data-s="4"><span class="hl" data-h="4">Requirement</span><br><span class="soft" style="font-weight:500;font-size:34px;display:inline-block;margin-top:14px">“must” · § 4.7</span></span></td></tr></table></div>""",
      "The twenty sixteen edition grouped", "The twenty twenty-four edition describes", "One Russian verb that signaled", "now expresses a requirement")

slide(15, "How would we show it?", """
<div class="body col" style="gap:30px"><div class="card" data-s="1" style="display:grid;grid-template-columns:380px 1fr;align-items:center;padding:52px 60px"><span class="k">Goal</span><p class="big">Have the resources we need</p></div>
<div class="card" data-s="2" style="display:grid;grid-template-columns:380px 1fr;align-items:center;padding:52px 60px"><span class="k">Requirement</span><p class="big">Review resource needs <span class="hl" data-h="2">periodically</span></p></div>
<div class="card" data-s="3" style="display:grid;grid-template-columns:380px 1fr;align-items:center;padding:52px 60px"><span class="k">Evidence</span><p class="big"><span class="hl" data-h="4">May include</span> estimates by process</p></div></div>""",
      "One goal of planning", "The standard requires us", "The record of that review", "We get to choose")

slide(16, "What should a teammate be able to find?", """
<div class="body col" style="gap:30px"><div class="grid" style="grid-template-columns:repeat(3,1fr)">
<div class="card" data-s="1"><h3>Scope</h3><p>Components and reasons</p></div><div class="card" data-s="2"><h3>Periodic process assessment</h3><p>What's in place, what's missing</p></div><div class="card" data-s="3"><h3>Periodic resource review</h3><p>What we need</p></div></div>
<p class="k" data-s="4" style="margin:0;text-align:center;font-weight:700">Both plans use the results of both reviews.</p>
<div class="grid" style="grid-template-columns:1fr 1fr"><div class="card" data-s="4" style="background:var(--ink);color:var(--board)"><h3>Process development plan</h3><p>Priorities and rollout order</p></div><div class="card" data-s="5" style="background:var(--ink);color:var(--board)"><h3>Implementation plan</h3><p>Who does what, when, and with what resources</p></div></div></div>""",
      "Scope is one of five", "Now look at how the team works", "Together with the resource review", "The process development plan tells", "The implementation plan spells")

slide(17, "Where would you look first?", f"""
<div class="body" style="align-items:stretch"><div style="flex:0 0 700px;display:flex">{ticket("Release ticket", "Friday", '<div class="grid" style="gap:44px;padding:40px 0"><span class="link">Build record</span><span><span class="hl link" data-h="2">Analyzer report</span></span></div>')}</div>
<div style="flex:1;display:flex" data-s="1">{ticket("Planning task", "issue tracker", '<div class="grid" style="gap:36px;padding:40px 0"><span class="link">Scope and reasons</span><span><span class="hl link" data-h="3">Process assessment</span></span><span class="link">Resource review</span><span class="link">Process development plan</span><span class="link">Implementation plan</span></div>')}</div></div>""",
      "I'd keep both plans", "Once we find that original report", "If you can't tell what the analyzer")

slide(18, "Which change comes first?", """
<div class="body col" style="gap:30px"><div><p class="big">“Why don't we turn it on for the whole repository?”</p><p class="big soft" data-s="1" style="margin-top:14px">A longer list. Which warnings matter for Friday's build?</p></div><div class="card edge go" data-s="2" style="padding:40px 60px 46px;"><p class="k">Process development plan · First</p><p class="big" style="font-size:62px">Make parser checks repeatable</p>
<div class="grid" style="margin-top:36px;gap:22px"><div class="check" data-s="3"><span>Save the build settings for each run</span></div><div class="check" data-s="4"><span>Agree on how to review findings</span></div></div></div>
<div class="card edge " data-s="5" style="padding:30px 60px 36px;"><p class="k">Next</p><p class="big">Consider the rest of the repository</p></div></div>""",
      "Tomorrow morning you have", "That's why I'd give the parser", "We can start by saving", "walking through a finding", "Before we expand to the rest")

slide(19, "What can we put on the calendar?", f"""
<div class="body" style="gap:0"><div class="card" style="flex:0 0 480px;padding:52px 46px"><p class="k">Process development plan</p><p class="big" style="margin-top:20px">Repeatable parser checks</p></div><svg width="110" height="60" viewBox="0 0 110 60" aria-hidden="true"><path d="M0 30h110" stroke="#0a6b51" stroke-width="10" stroke-dasharray="24 12"/></svg>
{ticket("Implementation plan", "draft", row("By day 60", "Run in CI on every release candidate and every parser change", s=1), row("Days 61–90", "Review two releases", s=2), row("Owner", "Engineering lead", s=3), row("Assigned to", BLANK, s=4), style="--k:270px")}</div>""",
      "By day sixty, we want", "We'll review two releases", "The engineering lead owns the change", "still needs to assign an engineer")

slide(20, "How much work are we estimating?", """
<div class="body col" style="gap:44px"><table><tr><th>Sample 90-day estimate</th><th style="text-align:right">Person-hours</th></tr><tr data-s="1"><td>Engineering</td><td class="n">60</td></tr><tr data-s="2"><td>AppSec</td><td class="n">24</td></tr><tr data-s="3"><td>Release coordination and sponsor decisions</td><td class="n">12</td></tr><tr data-s="4"><td>Total</td><td class="n"><span class="hl" data-h="4">96</span></td></tr></table>
<div style="display:flex;height:70px;border-radius:10px;overflow:hidden;font:700 34px JetBrains Mono,monospace;color:#fff"><div data-s="1" style="width:62.5%;background:#14222c;padding:12px 26px">60</div><div data-s="2" style="width:25%;background:#0a6b51;padding:12px 26px">24</div><div data-s="3" style="width:12.5%;background:#b2361b;padding:12px 26px">12</div></div></div>""",
      "I'd budget sixty hours", "twenty-four for App Sec", "and twelve to split", "That comes to ninety-six")


def lane(name, boxes, step):
    return f'<g data-s="{step}"><text x="0" y="{{y}}" font-size="42">{name}</text>' + "".join(f'<rect x="{x}" y="{{r}}" width="{w}" height="76" rx="8" fill="{c}"/>' for x, w, c in boxes) + "</g>"


LANES = [("Setup", [(470, 250, "#14222c")], 1), ("Review findings", [(760, 110, "#d23f1f"), (960, 110, "#d23f1f"), (1160, 110, "#d23f1f"), (1360, 110, "#d23f1f"), (1560, 110, "#d23f1f")], 1),
         ("Maintain the job", [(860, 70, "#0a6b51"), (1180, 70, "#0a6b51"), (1500, 70, "#0a6b51")], 2), ("Train a teammate", [(960, 200, "#b8860b"), (1360, 200, "#b8860b")], 3)]
slide(21, "What happens after setup?", '<div class="body col" style="gap:44px"><svg viewBox="0 0 1690 500" width="1690" role="img" aria-label="Setup ends early. Reviewing findings, maintaining the job and training a teammate go on.">'
      + '<path d="M740 0v490" stroke="#14222c" stroke-width="4" stroke-dasharray="14 12"/>' + "".join(lane(*one).format(y=70 + 122 * i, r=18 + 122 * i) for i, one in enumerate(LANES))
      + '</svg><div class="card" data-s="4" style="display:flex;gap:50px;align-items:baseline;padding:32px 46px"><h3>Priced separately</h3><p style="margin:0">Tools, infrastructure, extra training</p></div></div>',
      "The morning after the first run", "A build setting changes", "App Sec needs time to walk", "If we need a tool license")

slide(22, "When can the build engineer help?", """
<div class="body col" style="gap:64px"><div class="card" style="padding:56px 64px 66px;border-top:26px solid var(--open)"><p class="huge">“I'm booked for the first month.”</p></div>
<div data-s="1"><p class="big" style="margin-bottom:34px">Which date would you double-check?</p><div class="grid" style="grid-template-columns:1fr 1fr"><div class="card"><p class="k">Day 30</p><p class="big"><span class="hl" data-h="2">Scope and estimates</span></p></div><div class="card"><p class="k">Day 60</p><p class="big">CI setup</p></div></div></div></div>""",
      "Which date would you double-check", "I'd check that earlier date first")

slide(23, "What would make the date credible?", f"""
<div class="body">{ticket("Packaging step", "planning note", row("Needed now", "Confirm what ships"), row("Possible backup", "Release engineer", s=1), row("At risk", '<span class="tag" style="font-size:40px">Day 30 scope</span> <span class="tag" style="font-size:40px">Day 60 CI setup</span>', s=2))}</div>""",
      "Maybe the release engineer", "If we can't get help")

slide(24, "Days 1–30. What do we know?", f"""
<div class="body col" style="gap:34px">{ticket("Days 1–30", "sample timeline", row("Scope", "Importer 2.0 and the components we ship"), row("Last known run", "Manual, targets and configurations unclear", s=1), row("Records", "Some decisions missing", s=1), row("Confirm", "Resources and assignments", s=2), style="flex:none")}
<div class="card" data-s="3" style="display:flex;gap:46px;align-items:center;background:var(--mark);color:var(--mark-ink);padding:34px 50px"><p class="big">Today</p><p style="margin:0;font-weight:700;font-size:42px">Release owner checks who can approve Friday's release</p></div></div>""",
      "They compare the components", "The sponsor gets that list", "One question can't wait")

slide(25, "Days 31–60. How will we test the job?", """
<div class="body col" style="gap:34px"><div class="grid" style="grid-template-columns:1fr 1fr"><div class="card" data-s="1"><p class="k">Trigger 1</p><p class="big">A parser change</p></div><div class="card" data-s="2"><p class="k">Trigger 2</p><p class="big">A release candidate</p></div></div>
<div class="card mono" data-s="3" style="padding:46px 56px;background:var(--ink);color:var(--board);line-height:1.75"><div style="display:grid;grid-template-columns:400px 1fr">
<b>Build</b><span>commit, target, configuration</span><b>Analysis</b><span>commit, target, configuration, run link</span><b data-s="4">Each finding</b><span data-s="4">reviewer, decision, reason</span></div></div></div>""",
      "Push a change to the parser", "Then cut a release candidate", "Compare release records", "Can a teammate open each finding")


def cells(count, step):
    return "".join(f'<td style="text-align:center"><span class="tag" data-s="{min(step + i, 3)}">Open</span></td>' for i in range(count))


slide(26, "Days 61–90. Did it work twice?", f"""
<div class="body"><table><tr><th>Release</th><th>Right build checked?</th><th>Decisions recorded?</th><th>Enough time?</th></tr><tr><td>First</td>{cells(3, 1)}</tr><tr><td><span class="hl" data-h="4">Second</span></td>{cells(3, 1)}</tr></table></div>""",
      "The release owner brings", "and we follow the links", "Then we ask the people", "What if we only shipped once")

slide(27, "What counts as done?", f"""
<div class="body">{ticket("Set up parser checks in CI", "by day 60", row("Owner", "Engineering lead"), row("Assigned to", BLANK, s=1), row("Done when", '<div class="grid" style="gap:18px"><div class="check"><span>Both triggers start a run</span></div><div class="check"><span>Each report matches its build</span></div><div class="check"><span>Each finding has a reviewer, a decision, and a reason</span></div></div>', s=2), row("Still to confirm", "Who takes it? The engineering lead will confirm.", s=2), style="--k:330px")}</div>""",
      "Who'll do the work", "Estimate the time you'll need")

TICKET = ("Change", ("Owner", "Assigned to"), "Target date", "Time needed", "Done when", "Still to confirm")
slide(28, "Write your ticket", prompt(90, "One ticket", *TICKET, tight="tight"))
slide(29, "Could a teammate check it?", prompt(90, "One ticket", *TICKET, tight="tight last", left=45))

slide(30, "Can we reuse a list of roles?", """
<div class="body col" style="gap:32px"><p><span class="tag" style="font-size:40px">Partial match</span></p><div class="card" data-s="1" style="padding:46px 56px"><p class="k">NIST SSDF 1.1 · PO.2.1</p><p class="big">Create roles and adjust <span class="hl" data-h="4">responsibilities</span> as needed throughout the life cycle</p><p data-s="2">Review both periodically and update them as needed.</p></div>
<div class="card" data-s="3" style="padding:46px 56px"><p class="k">Russian national standard 56939-2024 · § 5.1.3.4</p><p class="big">Identify the employees <span class="hl" data-h="4">responsible</span> for implementation</p></div></div>""",
      "Version one point one", "You review both periodically", "The Russian national standard calls", "We know which role")

slide(31, "Try covering up the rest of the ticket", f"""
<div class="body">{ticket("Parser checks in CI", "implementation plan", row("Engineering lead", "Owns the change"), row("Assigned to", BLANK), row("Goal", "Repeatable parser checks", s=1), row("CI setup", "By day 60", s=2), row("Review two releases", "Days 61–90", s=3), row("Resources", "Staff time and build machines", s=1), style="--k:470px")}</div>""",
      "Now uncover the rest", "On our draft, day sixty", "The two release reviews")

slide(32, "Can we reuse a roadmap?", """
<div class="body col" style="gap:30px"><p><span class="tag" style="font-size:40px">Partial match</span></p><div class="card" data-s="1" style="padding:42px 56px"><p class="k">OWASP SAMM · Strategy and Metrics · G-SM-A-2</p><p class="big">Publish a unified strategy for application security</p>
<svg viewBox="0 0 1560 120" width="1560" style="margin-top:26px" data-s="2" role="img" aria-label="A 1–3-year roadmap with a budget and measurable milestones"><path d="M10 40h1530" stroke="#14222c" stroke-width="8"/><circle cx="420" cy="40" r="22" fill="#0a6b51"/><circle cx="960" cy="40" r="22" fill="#0a6b51"/><text x="345" y="108" font-size="36">Budget</text><text x="770" y="108" font-size="36">Measurable milestones</text><text x="1320" y="108" font-size="36" style="fill:#51636f">1–3-year plan</text></svg></div>
<div class="card" data-s="3" style="padding:42px 56px"><p class="k">Russian national standard 56939-2024 · §§ 5.1.2.3 and 5.1.3.3</p><p class="big">Process development plan based on the <span class="hl" data-h="4">process assessment</span> and <span class="hl" data-h="5">resource review</span></p></div></div>""",
      "One activity calls for", "You may already have money", "But can we explain why", "The process assessment tells", "The resource review tells")

slide(33, "Back on the call", f"""
<div class="body">{ticket("Friday's release", "Importer 2.0", row("Analyzer warning", '<span class="tag" style="font-size:40px">Open</span>'), row("Code in candidate?", '<span class="tag" style="font-size:40px">Unknown</span>'), row("Investigator", '<span class="hl" data-h="1" style="padding:18px 12px 20px"><span class="tag" style="font-size:40px">Unassigned</span></span>'), row("Release decision", "Pending"))}</div>""",
      "We still don't know who's looking")

slide(34, "Can you find the next step?", prompt(30, "Your release", "Product and version", "Investigator", "Next action", note='<p class="big" style="margin-top:44px">Circle any blank field. Who can help fill it in?</p>'))

slide(35, "What if there's no name?", """
<div class="body"><div class="card" style="width:100%;padding:70px 84px 84px;border-top:26px solid var(--tape)"><p class="k" style="font-size:40px">To the engineering lead</p><p class="huge" data-s="1" style="font-size:88px;margin-top:40px">“Who can compare the report with the release build today?</p><p class="huge" data-s="2" style="font-size:88px;margin-top:30px">When can we expect an update?”</p></div></div>""",
      "“Who can compare the report", "When can we expect")

slide(36, "When should we revisit the plan?", """
<div class="body" style="gap:80px"><div class="card" style="flex:0 0 480px;padding:0;text-align:center;overflow:hidden"><p style="padding:26px;background:var(--open);color:#fff;font-weight:800;font-size:46px">Review</p><p style="padding:70px 0 80px;font-size:74px;font-weight:800;line-height:1.05">Day<br><span style="font-size:190px">90</span></p></div>
<div style="flex:1;display:grid;gap:54px"><p class="big" data-s="1" style="font-size:62px">Sooner if we add a parser</p><div class="grid" data-s="2" style="gap:30px"><div class="check"><span>Component list and scope</span></div><div class="check"><span>Settings in the build job</span></div><div class="check"><span>Time to review findings</span></div></div></div></div>""",
      "If we add a parser before then", "Compare the component list")

slide(37, "Who knows what happens next?", """
<div class="body col" style="gap:70px"><div class="grid" style="grid-template-columns:repeat(3,1fr)"><div class="card"><p class="k">Investigator</p><p class="big">Needed today</p></div><div class="card"><p class="k">Does the code ship?</p><p class="big">Unknown</p></div><div class="card"><p class="k">Release decision</p><p class="big">Open</p></div></div><p class="big soft" data-s="1" style="font-size:60px;max-width:none">Show “Your release” to someone who missed the call.</p><p class="huge" data-s="2" style="font-size:150px">Can they tell what happens next?</p></div>""",
      "Show your notes to a teammate", "Just ask, “What happens next?”", show_title="")
