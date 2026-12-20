"""Build browser content and timing report from the editable Markdown script."""
from pathlib import Path
import json
import re
import runpy
import hashlib

ROOT = Path(__file__).resolve().parent
SOURCES = [
    dict(id='G24', title='GOST R 56939-2024 · final edition', url='https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64', note='Developed by FSTEC of Russia with nine organisations, including Kaspersky, ISP RAS, Positive Technologies and NPO Echelon; submitted by TC 362; approved 24 October 2024 by order 1504-st; effective 20 December 2024. Foreword and structure; clause 4.7 on normative wording; clause 5.1 on planning and its implementation evidence. English clause wording is an author translation.'),
    dict(id='G16', title='GOST R 56939-2016 · final edition', url='https://protect.gost.ru/gost/details/286a588e-4a6a-4899-88f7-3c370dea1e1d', note='Developed by NPO Echelon and submitted by TC 362. Nine groups of measures in 5.1–5.9; clause 4.2 defines recommendation wording. Approved 1 June 2016; effective 1 June 2017; replaced by the 2024 edition.'),
    dict(id='WARE', title='RAND · Security Controls for Computer Systems', url='https://www.rand.org/pubs/reports/R609-1.html', note='Original February 1970 report; the catalogue page describes the 1979 reissue.'),
    dict(id='SS75', title='Saltzer and Schroeder · The Protection of Information in Computer Systems', url='https://web.mit.edu/saltzer/www/publications/protection/index.html', note='Proceedings of the IEEE, September 1975. Selected principles, not a complete account of security history.'),
    dict(id='MSH', title='Microsoft · History of the SDL', url='https://www.microsoft.com/en-us/securityengineering/sdl/about', note='Trustworthy Computing: January 2002; SDL integral to development: 2004.'),
    dict(id='RH', title='Rosstandart regional centre · Historical milestones', url='https://csm.omsk.ru/about/90-years/rosstandart-istor-vehi/16107/', note='Institutional history: standardization committee established 15 September 1925.'),
    dict(id='N11', title='NIST SP 800-218 · SSDF 1.1 · Final', url='https://csrc.nist.gov/pubs/sp/800/218/final', note='Final baseline, 3 February 2022; the narrow example uses Table 1, task PO.2.1.'),
    dict(id='N12', title='NIST SP 800-218 Rev. 1 · SSDF 1.2 · Draft', url='https://csrc.nist.gov/pubs/sp/800/218/r1/ipd', note='Initial public draft, 17 December 2025. Status checked 6 September 2026; recheck before recording.'),
    dict(id='SAMM', title='OWASP SAMM · Strategy and Metrics · Stream A', url='https://owaspsamm.org/model/governance/strategy-and-metrics/stream-a/', note='Maturity model; activity G-SM-A-2 is the roadmap/strategy comparison. Living website, checked 6 September 2026.'),
    dict(id='MLR', title='Kudriavtseva and Gadyatskaya · A Multivocal Literature Review', url='https://arxiv.org/html/2211.16987v2', note='arXiv v2, 4 July 2023, preprint marked In submission. A review of 28 methodologies. Table II lists publication dates; the analysis covers engineering practices, operating models and limits of effectiveness evidence. Publication dates and the origins of ideas are distinct milestones.'),
    dict(id='SAMM20', title='OWASP SAMM · Version 2 public release', url='https://owaspsamm.org/blog/samm2-release/', note='Official announcement, 31 January 2020; a version-release date, not the first appearance of all SAMM ideas.'),
    dict(id='GOSTH', title='Vitaliy Varenitsa · Retrospective on GOST R 56939', url='#history-source-note', note='History and current state of secure software development in Russia. GOST R 56939-2016/24. Title translated from Russian. Presentation, 2 July 2025. Pages 2–4 cover the context and drafting history; pages 3 and 22 cover international connections. Recollections describe the authors\' intentions; adopted requirements are defined by the final standards.'),
    dict(id='EX', title='Illustrative teaching example · Vitaliy Pikov', url='#example-note', note='Fictional importer, roles, hours, dates, review cadence and tasks. Not a client case, GOST-prescribed schedule, or conformity claim.'),
    dict(id='AND72', title='James P. Anderson · Computer Security Technology Planning Study', url='https://csrc.nist.gov/files/pubs/conference/1998/10/08/proceedings-of-the-21st-nissc-1998/final/docs/early-cs-papers/ande72a.pdf', note='ESD-TR-73-51, Vol. I, October 1972. Deputy for Command and Management Systems, HQ Electronic Systems Division (AFSC), L. G. Hanscom Field. Prepared under contract F19628-72-C-0198 by James P. Anderson & Co. Section 3.2.1 introduces the reference monitor; section 3.2.2, on pages 9-10, states three design requirements for the reference validation mechanism, which footnote 3 defines as the combination of hardware and software that implements the reference monitor concept: it must be tamper proof, it must always be invoked, and it must be small enough to be subject to analysis and tests. The 1973-style report number on a 1972 report is a common citation trap.'),
    dict(id='TCSEC', title='Department of Defense Trusted Computer System Evaluation Criteria · the Orange Book', url='https://archive.org/details/TCSEC', note='DoD 5200.28-STD, 26 December 1985. Its own title page records that it supersedes CSC-STD-001-83, dated 15 August 1983. The two designations belong to two different documents; the 1985 standard is the better known one. The issuing organization of the 1983 version is not asserted here. The slide\'s claim that these criteria also ask about the work behind the product rests on the Life-Cycle Assurance sections 2.1.3.2, 2.2.3.2, 3.1.3.2, 3.2.3.2, 3.3.3.2 and 4.1.3.2; a Design Specification and Verification subsection appears from 3.1.3.2 upward and a Configuration Management subsection from 3.2.3.2 upward, so the assurance demanded of the development work grows with the class.'),
    dict(id='CC21', title='Common Criteria for Information Technology Security Evaluation · Part 1, version 2.1', url='https://www.commoncriteriaportal.org/files/ccfiles/ccpart1v21.pdf', note='August 1999. Annex A.2, paragraph 185: CC version 1.0 was completed by the CCEB in January 1996 and approved by ISO in April 1996 for distribution as a Committee Draft. Annex A.1, paragraphs 181-183, records the earlier national criteria (TCSEC, ITSEC 1.2 in 1991, CTCPEC 3.0 and Federal Criteria 1.0 in early 1993); Annex A.2, paragraph 184, records the start of the CC Project in June 1993. The foreword, page ii, states that CC 2.1 aligns with International Standard ISO/IEC 15408:1999 and that CC 2.0 was issued in May 1998. Paragraph 105 states that the CC does not mandate any specific development methodology or life cycle model, while paragraph 131 gives constraints on the rigour of the development process as an example of an assurance requirement; that pair is the boundary the slide keeps. Note that the Common Criteria portal\'s ICCC history page gives 1994 for version 1.0; the criteria document itself gives January 1996 and is preferred.'),
    dict(id='NS162', title='Federal Law 162-FZ · On standardization in the Russian Federation · Article 26', url='https://www.consultant.ru/document/cons_doc_LAW_181810/0b41c80a4b380c5845a29b37afa6f49390738b18/', note='Adopted 29 June 2015. Article 26 part 1: documents of the national standardization system are applied voluntarily unless legislation of the Russian Federation provides otherwise. Article 26 part 3: application of a national standard is mandatory for a manufacturer or performer after a public claim that a product conforms to it, including use of the designation in marking or documentation. Named in the foreword of GOST R 56939-2024. Checked 6 September 2026.'),
    dict(id='TRANS', title='Vitaliy Pikov · Secure development: history and practice', url='PVS-2025-07-02-lecture.html', note='Companion Russian lecture on standards, processes and implementation, with a historical account by Vitaliy Varenitsa and references to the applicable editions.'),
    dict(id='N19', title='NIST SSDF · public draft · June 2019', url='https://csrc.nist.gov/News/2019/draft-white-paper-on-ssdf', note='Official announcement of the public draft, 11 June 2019. Later than the adoption of GOST R 56939-2016.'),
    dict(id='N20', title='NIST SSDF 1.0 · final · April 2020', url='https://csrc.nist.gov/news/2020/mitigating-risk-of-software-vulns-ssdf', note='Official announcement of the final white paper, 23 April 2020. Separate from the 2019 draft and SSDF 1.1 of February 2022.'),
]

def field(block, name):
    found = re.search(r'^' + re.escape(name) + r': (.*)$', block, re.M)
    if not found:
        raise ValueError(f'Missing {name}')
    return found.group(1)

def stamp(seconds):
    return f'{seconds // 60:02d}:{seconds % 60:02d}'

slides = []
visual_module = runpy.run_path(str(ROOT / 'build-visuals.py'))
visuals = {visual['id']: visual for visual in visual_module['catalogue']()}
script = (ROOT / 'EP01-script-en.md').read_text(encoding='utf-8')
target = re.search(r'^Target: (\d+):(\d{2})\b', script, re.M)
assert target and int(target[2]) < 60, 'Expected a Target: mm:ss header'
target_seconds = int(target[1]) * 60 + int(target[2])
for block in re.split(r'^## ', script, flags=re.M)[1:]:
    first = block.splitlines()[0]
    number, title = first.split(' | ', 1)
    screen = block.split('Items:\n', 1)[1].split('\nSources:', 1)[0]
    items = []
    for line in screen.splitlines():
        label, text = line.removeprefix('- ').split(' | ', 1)
        items.append(dict(label=label, text=text))
    speech = block.split('Speech:\n', 1)[1].split('\nCue:', 1)[0].strip()
    slides.append(dict(id=int(number), title=title, seconds=int(field(block, 'Seconds')),
                       section=field(block, 'Section'), kicker=f'EP01 / {int(number):02d}',
                       layout=field(block, 'Layout'), lead=field(block, 'Lead'),
                       items=items, quote='', notes=speech,
                       sourceIds=[s.strip() for s in field(block, 'Sources').split(',')]))
    if re.search(r'^Contact: ', block, re.M):
        name, label, url = field(block, 'Contact').split(' | ', 2)
        assert url.startswith('https://'), 'Contact website must use HTTPS'
        slides[-1]['contact'] = dict(name=name, label=label, url=url)
    if re.search(r'^Channels:$', block, re.M):
        channels = []
        for line in block.split('Channels:\n', 1)[1].splitlines():
            if not line.startswith('- '):
                break
            label, value, url = line.removeprefix('- ').split(' | ', 2)
            assert url.startswith(('https://', 'mailto:')), f'Channel link must be HTTPS or mailto: {url}'
            channels.append(dict(label=label, value=value, url=url))
        assert channels, 'Channels block is empty'
        slides[-1]['channels'] = channels
    if re.search(r'^Visual: ', block, re.M):
        visual_id = field(block, 'Visual')
        assert visual_id in visuals, f'Unknown visual: {visual_id}'
        visual = visuals[visual_id]
        image_path = ROOT / 'assets' / 'visuals' / f'{visual_id}.svg'
        assert image_path.is_file(), f'Build the SVG first: {image_path}'
        assert set(visual['sourceIds']) <= set(slides[-1]['sourceIds']), f'Add visual sources to slide {number}'
        image_digest = hashlib.sha256(image_path.read_bytes()).hexdigest()[:12]
        slides[-1]['visual'] = dict(id=visual_id, src=f'assets/visuals/{visual_id}.svg?v={image_digest}',
                                   alt=visual['alt'], caption=visual['caption'])

assert slides and [s['id'] for s in slides] == list(range(1, len(slides) + 1)), 'Slide numbers must be consecutive from 1'
assert all(s['seconds'] > 0 for s in slides), 'Slide durations must be positive'
assert sum(s['seconds'] for s in slides) == target_seconds, f'Timing must sum to {stamp(target_seconds)}'
known = {s['id'] for s in SOURCES}
assert all(set(s['sourceIds']) <= known for s in slides)
data = dict(title='Where Secure Development Begins', subtitle='History, GOST and a working process',
            author='Vitaliy Pikov', date='2026-09-06', cover='assets/ep01-cover.png',
            sources=SOURCES, slides=slides)
# Lecture recording: files live on the hosting in www/media/ep01 (outside git and the release);
# audio-timing.json holds their names and exact lengths. The planned Seconds slots stay as they are.
audio_path = ROOT / 'audio-timing.json'
def require(condition, message):
    # Input checks must stay active under python -O.
    if not condition:
        raise ValueError(message)

if audio_path.is_file():
    audio = json.loads(audio_path.read_text(encoding='utf-8'))
    media = re.compile(r'\.\./media/ep01/ep01-slide-\d{2}-[0-9a-f]{12}\.m4a')
    require(re.fullmatch(r'\.\./media/ep01/ep01-full-[0-9a-f]{12}\.m4a', audio['full']['src']), f"Unexpected recording path: {audio['full']['src']}")
    require([a['id'] for a in audio['slides']] == [s['id'] for s in slides], 'Recording must cover every slide in order')
    start = 0.0
    for a in audio['slides']:
        require(media.fullmatch(a['src']) and a['src'].endswith('.m4a') and f"-slide-{a['id']:02d}-" in a['src'], f"Unexpected slide recording path: {a['src']}")
        require(0 < a['duration'] < 900, f"Slide {a['id']}: implausible recording length {a['duration']}")
        require(abs(a['start'] - start) < 0.01, f"Slide {a['id']}: start {a['start']} must follow the previous slide ({start:.3f})")
        start += a['duration']
    require(abs(audio['full']['duration'] - start) < 0.05, 'Whole recording must equal the sum of the slide recordings')
    data['audio'] = dict(full=dict(src=audio['full']['src'], duration=round(audio['full']['duration'], 3)),
                         slides=[dict(id=a['id'], src=a['src'], start=round(a['start'], 3), duration=round(a['duration'], 3)) for a in audio['slides']])
visual_module['require_english'](data, 'English presentation data and source register')
(ROOT / 'assets').mkdir(exist_ok=True)
(ROOT / 'assets' / 'episode-data.js').write_text('window.EP01_DATA = ' + json.dumps(data, ensure_ascii=False, indent=2) + ';\n', encoding='utf-8', newline='\n')
rows = ['# EP01 — Timing and rehearsal model', '', f'Generated from [the full English script](EP01-script-en.md). Timing slots total **{stamp(target_seconds)}**. Count uses written English word tokens, including contractions and hyphenated words. Acronyms and numeric designations may take longer to pronounce than this token count suggests; only a recorded rehearsal establishes the actual duration.', '', '| Slide | Start–end | Slot | Speech words | Words/min in slot |', '|---|---|---|---|---|']
elapsed = 0
total = 0
for s in slides:
    count = len(re.findall(r"[A-Za-z]+(?:['’\-][A-Za-z]+)*", s['notes']))
    rows.append(f"| {s['id']:02d}. {s['title']} | {stamp(elapsed)}–{stamp(elapsed+s['seconds'])} | {stamp(s['seconds'])} | {count} | {count*60/s['seconds']:.1f} |")
    elapsed += s['seconds']
    total += count
rows += ['', f'**Total: {total} spoken words.**', '', '## Speaking pace sensitivity', '', f'| Articulation pace | Speech alone | Space left inside {stamp(target_seconds)} for pauses/transitions |', '|---|---|---|']
for pace in [110, 115, 120, 125, 130]:
    speaking = round(total * 60 / pace)
    remaining = target_seconds-speaking
    rows.append(f'| {pace} words/min | {stamp(speaking)} | {stamp(remaining) if remaining >= 0 else "exceeds slot by " + stamp(-remaining)} |')
rows += ['', 'Use a recorded rehearsal to select the pace. Slot rates include silence; actual articulation is faster. Do not speed up historical names or clause numbers to meet an arbitrary timestamp. If a slide overruns, trim its example or redistribute time, regenerate this file and check the complete run again.', '', 'The deck has slide navigation and notes. Its lecture recording player advances the slides by the recorded slide lengths in audio-timing.json; the slots above remain planning targets. Final YouTube chapters must use the edited recording timestamps, not these planning slots.']
rows += ['', 'The current slot allocation and explicit pause assumptions are documented in [the speech-to-slide review](EP01-speech-review.md). Extra diagram-viewing time is counted once; do not add it again to a delivery pace already measured over a complete rehearsal.']
(ROOT / 'EP01-timing.md').write_text('\n'.join(rows)+'\n', encoding='utf-8', newline='\n')
# File timestamps can be cached by the local browser. Content hashes make a
# rebuilt deck request its matching CSS, renderer and slide data together.
index_path = ROOT / 'index.html'
index_text = index_path.read_text(encoding='utf-8')
for asset in ['assets/style.css', 'assets/diagrams.css', 'assets/player.css', 'assets/episode-data.js', 'assets/presentation.js', 'assets/player.js']:
    digest = hashlib.sha256((ROOT / asset).read_bytes()).hexdigest()[:12]
    index_text, replacements = re.subn(r'((?:src|href)=")' + re.escape(asset) + r'(?:\?[^"\s]*)?("?)',
                                       lambda match: match[1] + asset + '?v=' + digest + match[2], index_text)
    assert replacements == 1, f'Expected one HTML resource reference: {asset}'
index_path.write_text(index_text, encoding='utf-8', newline='\n')
print(json.dumps(dict(slides=len(slides), seconds=elapsed, spoken_words=total), ensure_ascii=False))
