"""Builds PVS-2025-07-02-lecture.html, the Russian lecture, from its Markdown. python -X utf8 build_ru.py [--check]"""

from __future__ import annotations

import base64
import html
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

import markdown
from bs4 import BeautifulSoup


ROOT = Path(__file__).resolve().parent.parent
LECTURE_MD = ROOT / "PVS-2025-07-02-lecture.md"
LECTURE_HTML = ROOT / "PVS-2025-07-02-lecture.html"

CSS = r"""
:root{--paper:#f7f8fa;--ink:#17212b;--blue:#2356a8;--navy:#142c49;--muted:#53677d;--line:#ccd8e5;--white:#fff;--soft:#eaf0f7;--green:#205c4b;color-scheme:light}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:90px}body{margin:0;background:var(--paper);color:var(--ink);font-family:'Segoe UI',Arial,sans-serif;font-size:18px;line-height:1.65}a{color:var(--blue);text-underline-offset:.2em;overflow-wrap:anywhere}a:hover{text-decoration-thickness:2px}a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid #e6942e;outline-offset:4px}button,summary{font:inherit}button{cursor:pointer}img{max-width:100%;height:auto}h1,h2,h3,h4{line-height:1.17;text-wrap:balance}h1,h2{font-family:'Bahnschrift','Segoe UI',Arial,sans-serif;font-weight:650}h1{font-size:clamp(2.5rem,5.8vw,5.4rem);letter-spacing:-.045em;margin:18px 0 26px}h2{font-size:clamp(1.85rem,3.4vw,2.8rem);letter-spacing:-.025em;margin:0 0 22px}h3{font-size:1.35rem;margin:30px 0 14px}h4{font-size:1.12rem;margin:24px 0 10px}p{margin:0 0 1.05em}ul,ol{padding-left:1.35em}li{padding-left:.1em;margin:.4em 0}code,kbd,pre,.mono{font-family:Consolas,'Cascadia Mono',monospace}code{font-size:.86em;overflow-wrap:anywhere}pre{font-size:.87rem;line-height:1.6;max-width:100%;overflow:auto;background:var(--soft);border:1px solid var(--line);padding:18px;white-space:pre-wrap;overflow-wrap:anywhere}pre code{font-size:inherit}blockquote{border-left:4px solid var(--blue);margin:24px 0;padding:12px 22px;background:var(--soft)}blockquote>:last-child{margin-bottom:0}hr{border:0;border-top:1px solid var(--line);margin:32px 0}
.wrap{width:min(1280px,calc(100% - 72px));margin-inline:auto;min-width:0}.skip{position:fixed;top:-100px;left:12px;background:var(--white);padding:10px 20px;z-index:30}.skip:focus{top:12px}.masthead{display:flex;gap:20px;align-items:center;justify-content:space-between;padding-block:25px;border-bottom:1px solid var(--line)}.brand{font-size:1.25rem;letter-spacing:-.03em;text-decoration:none;font-weight:750;color:var(--navy)}.masthead span{font-size:.83rem;color:var(--muted)}.hero{padding:62px 0 55px}.eyebrow{color:var(--blue);font-weight:750;font-size:.78rem;letter-spacing:.13em;text-transform:uppercase}.deck{max-width:960px;font-size:clamp(1.13rem,2vw,1.5rem);line-height:1.55;color:var(--muted)}.hero-grid{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:46px;align-items:end}.edition{border-left:3px solid var(--blue);padding:4px 0 4px 22px;font-size:.96rem;color:var(--muted)}.edition strong{display:block;color:var(--navy);font-size:1.4rem}.hero-links,.actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:27px}.button,button.action{display:inline-block;border:1px solid var(--blue);padding:10px 17px;background:var(--blue);color:var(--white);text-decoration:none;border-radius:5px;font-weight:650;font-size:.94rem}.button.secondary,button.action.secondary{color:var(--blue);background:transparent}.button:hover{background:var(--navy);color:var(--white)}.jump-nav{position:sticky;top:0;z-index:10;background:rgba(247,248,250,.98);border-block:1px solid var(--line)}.jump-nav .wrap{display:flex;gap:25px;overflow-x:auto;white-space:nowrap;padding-block:14px;scrollbar-width:thin}.jump-nav a{font-size:.89rem;font-weight:700;text-decoration:none;color:var(--navy)}main>section{padding-block:54px;border-bottom:1px solid var(--line)}.section-intro{max-width:950px;color:var(--muted)}.reading{max-width:900px}.section-label{display:block;margin-bottom:10px;font-size:.8rem;letter-spacing:.12em;text-transform:uppercase;color:var(--blue);font-weight:750}.metric-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:28px 0 36px;border-block:1px solid var(--line)}.metric{padding:20px 18px 21px 0;min-width:0}.metric strong{font-family:'Bahnschrift','Segoe UI',sans-serif;display:block;color:var(--navy);font-size:2.25rem;font-weight:650;line-height:1.2}.metric span{font-size:.87rem;color:var(--muted)}.columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:30px}.note{border-left:4px solid var(--blue);background:var(--soft);padding:23px 26px;margin-block:26px;min-width:0}.note>:last-child{margin-bottom:0}.note h3{margin-top:0}.notice{padding:19px 23px;background:var(--navy);color:var(--white);border-radius:5px}.notice a{color:#c5ddff}.cover{display:block;width:100%;border:1px solid var(--line);border-radius:5px;margin:24px 0 10px}.caption{font-size:.85rem;color:var(--muted)}.table-wrap{overflow-x:auto;max-width:100%;margin:24px 0;scrollbar-width:thin}.table-wrap table{width:100%;border-collapse:collapse;font-size:.93rem;line-height:1.5}.table-wrap th{text-align:left;color:var(--navy);font-weight:750;background:var(--soft)}.table-wrap th,.table-wrap td{padding:13px 15px;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}.table-wrap th:first-child,.table-wrap td:first-child{padding-left:12px}.schedule td:first-child{width:62px;color:var(--blue);font-weight:750}.schedule td:nth-child(2){width:140px;white-space:nowrap}.schedule td:nth-child(3){width:40%}.source-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.source-card{min-width:0;background:var(--white);padding:23px;border:1px solid var(--line);border-radius:5px}.source-card h3{margin:0 0 12px;font-size:1.12rem}.source-card p{font-size:.95rem;margin-bottom:12px}.source-card>:last-child{margin-bottom:0}.path{display:block;max-width:100%;margin-top:7px;white-space:normal;overflow-wrap:anywhere;word-break:normal;font-size:.78rem;line-height:1.65;color:var(--muted)}.tag{color:var(--blue);font-size:.79rem;font-weight:750}.document-list{display:grid;gap:12px;list-style:none;margin:24px 0;padding:0}.document-list>li{margin:0;min-width:0;display:grid;grid-template-columns:45px minmax(0,1fr);gap:15px;border-top:1px solid var(--line);padding:19px 0}.document-list .file-number{font-family:'Bahnschrift','Segoe UI',sans-serif;font-size:1.4rem;color:var(--blue)}.document-list h3{margin:0 0 6px;font-size:1.13rem}.document-list p{font-size:.92rem;color:var(--muted);margin:0}.document-list>li>div{min-width:0}.speech-list,.archive-list{display:grid;gap:12px;margin-top:25px}details.entry{min-width:0;border:1px solid var(--line);background:var(--white);border-radius:5px}details.entry>summary{display:grid;grid-template-columns:50px minmax(0,1fr) auto;align-items:start;gap:16px;padding:20px 23px;cursor:pointer;list-style:none}details.entry>summary::-webkit-details-marker{display:none}details.entry>summary:after{content:'+';grid-column:3;font-size:1.55rem;font-weight:400;line-height:1.1;color:var(--blue)}details.entry[open]>summary:after{content:'−'}summary .entry-number{font-family:'Bahnschrift','Segoe UI',sans-serif;color:var(--blue);font-weight:650;font-size:1.18rem}summary .entry-title{font-weight:700;min-width:0;overflow-wrap:anywhere}summary small{display:block;font-weight:400;color:var(--muted);font-size:.81rem;margin-top:5px}.entry-body{padding:8px 28px 28px;min-width:0;border-top:1px solid var(--line)}.speech-text{max-width:920px;font-size:1.06rem;line-height:1.82;margin-top:23px}.speech-text p{margin-bottom:1.25em}.speech-meta{font-size:.85rem;color:var(--muted);margin-block:20px}.source-links{font-size:.86rem;color:var(--muted)}.raw-source{margin-top:24px;border-top:1px solid var(--line);padding-top:15px}.raw-source>summary{font-size:.88rem;color:var(--blue);cursor:pointer}.markdown{min-width:0;overflow-wrap:anywhere}.markdown>h1{font-size:2.25rem;letter-spacing:-.025em;margin-top:28px}.markdown>h2{font-size:1.75rem;margin-top:42px}.markdown>h3{font-size:1.23rem;margin-top:30px}.markdown>h4{font-size:1.08rem}.markdown h1,.markdown h2,.markdown h3,.markdown h4{scroll-margin-top:88px}.markdown .table-wrap{font-size:.9rem}.markdown .table-wrap table{min-width:560px}.markdown .table-wrap th,.markdown .table-wrap td{min-width:100px}.markdown .footnote{font-size:.88rem;border-top:1px solid var(--line);margin-top:35px}.archive-list .markdown{font-size:.98rem}.contents{background:var(--soft);border-left:4px solid var(--blue);padding:24px 29px;margin:30px 0}.contents h2{font-size:1.45rem;margin-bottom:15px}.contents ol{margin:0;padding-left:1.3em;columns:2;column-gap:40px}.contents li{break-inside:avoid;margin:.45em 0;font-size:.94rem}.contents a{text-decoration:none}.lecture-shell{max-width:1000px;margin-inline:auto}.lecture-shell .markdown{max-width:920px;margin-inline:auto;font-size:1.11rem;line-height:1.85}.lecture-shell .markdown>h1{font-size:2.2rem}.lecture-shell .markdown>h2{font-family:'Bahnschrift','Segoe UI',sans-serif;font-size:2rem;border-top:1px solid var(--line);padding-top:32px;margin-top:54px}.lecture-shell .markdown>h3{font-size:1.35rem;line-height:1.35}.lecture-shell .markdown p{margin-bottom:1.15em}.lecture-shell .markdown .table-wrap{font-size:.9rem}.site-footer{padding:34px 0 48px;color:var(--muted);font-size:.87rem}.site-footer strong{color:var(--navy)}.print-only{display:none}
.contents ol,.markdown .toc ol,.markdown .toc ul{list-style:none;padding-left:0}
.lecture-parts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;margin:30px 0}.lecture-part{min-width:0;padding:23px 25px;border-left:3px solid var(--blue);background:var(--soft)}.lecture-part h2{font-size:1.3rem;line-height:1.3;letter-spacing:0;margin:0 0 13px}.lecture-part h2 a{text-decoration:none}.lecture-part p{font-size:.95rem;line-height:1.6;color:var(--muted);margin:0}.contents .toc-parts{display:block;columns:auto}.contents .toc-parts>li{margin:0 0 21px;padding:0;break-inside:auto}.contents .toc-parts>li>a{font-weight:750}.contents .toc-chapters{columns:2;column-gap:38px;margin:11px 0 0;padding-left:18px;border-left:1px solid var(--line)}.contents .toc-chapters>li{font-size:.89rem;margin:.5em 0;break-inside:avoid}
@media(max-width:900px){body{font-size:17px}.wrap{width:calc(100% - 42px)}.hero-grid{grid-template-columns:minmax(0,1fr)}.edition{max-width:650px}.metric-strip{grid-template-columns:repeat(2,minmax(0,1fr))}.source-grid,.columns{grid-template-columns:minmax(0,1fr)}.contents ol{columns:1}.schedule td:nth-child(2){width:auto}.hero{padding-top:40px}.lecture-shell .markdown{font-size:1.04rem}}
@media(max-width:520px){html{scroll-padding-top:80px}.wrap{width:calc(100% - 28px)}.masthead{align-items:start;gap:12px}.masthead span{text-align:right;max-width:175px;font-size:.74rem}.hero{padding-block:32px}h1{font-size:2.5rem}.hero-grid{gap:23px}.deck{font-size:1.1rem}.jump-nav .wrap{gap:20px;padding-block:12px}.jump-nav a{font-size:.81rem}main>section{padding-block:35px}.metric{padding:18px 13px 18px 0}.metric strong{font-size:1.9rem}.metric span{font-size:.79rem}.table-wrap th,.table-wrap td{padding:10px 9px}.schedule{min-width:650px}.source-card{padding:18px}.source-card h3{font-size:1.05rem}.path{font-size:.74rem}details.entry>summary{grid-template-columns:34px minmax(0,1fr) auto;gap:10px;padding:16px 14px}.entry-body{padding:5px 16px 20px}.speech-text{font-size:1rem}.note{padding:18px}.document-list>li{grid-template-columns:30px minmax(0,1fr);gap:10px}.contents{padding:18px}.markdown>h1{font-size:1.8rem}.markdown>h2,.lecture-shell .markdown>h2{font-size:1.65rem}.markdown>h3{font-size:1.15rem}.lecture-shell .markdown{font-size:1rem}.button,button.action{font-size:.86rem;padding:9px 13px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{@page{margin:17mm}body{background:white;font-size:11pt}.wrap{width:100%;max-width:none}.jump-nav,.hero-links,.actions,.skip,.raw-source{display:none!important}h1{font-size:30pt}h2{font-size:21pt}h3{font-size:15pt}.hero{padding:20px 0}.hero-grid,.source-grid,.columns{display:block}.edition{margin-top:20px}main>section{padding-block:25px}details.entry{break-inside:auto;margin-bottom:15px}details.entry>summary{padding:12px;font-size:12pt}details.entry>summary:after{display:none}.entry-body{padding:0 12px 12px}details.entry:not([open])>.entry-body{display:block!important}details.entry{content-visibility:visible}.table-wrap{overflow:visible}.table-wrap table,.markdown .table-wrap table{min-width:0;font-size:9pt}.cover{max-height:130mm;object-fit:contain}.source-card{margin-bottom:15px;break-inside:avoid}a{color:inherit}.print-only{display:block}.contents ol{columns:1}.site-footer{padding-bottom:0}.metric strong{font-size:25pt}}
@media print{.lecture-shell h2,.lecture-shell h3,.lecture-shell h4{break-after:avoid}.lecture-shell tr{break-inside:avoid}.lecture-shell thead{display:table-header-group}.lecture-shell .contents{background:transparent;border-left:0;padding:0}}
@media(max-width:900px){.lecture-parts{grid-template-columns:minmax(0,1fr);gap:15px}.contents .toc-chapters{columns:1}.lecture-part{padding:18px 20px}.lecture-part h2{font-size:1.18rem}}
@media print{.lecture-parts{display:block;margin:20px 0}.lecture-part{background:transparent;padding:12px 16px;margin-bottom:14px;break-inside:avoid}.lecture-part h2{font-size:14pt}.lecture-part p{font-size:11pt}.contents .toc-chapters{columns:1}.contents .toc-parts>li>a{break-after:avoid}}

.lecture-figure{margin:30px 0 12px}.figure-scroll{overflow-x:auto;max-width:100%;border:1px solid var(--line);border-radius:8px;background:white}.lecture-diagram{display:block;width:100%;height:auto}.figure-scroll:focus-visible{outline:3px solid var(--blue);outline-offset:4px}@media(max-width:760px){.lecture-diagram{min-width:1000px}}@media print{.figure-scroll{overflow:visible;border:0}.lecture-diagram{min-width:0;max-width:100%}.lecture-figure{break-inside:avoid}}
"""

JS = r"""
function revealHashTarget() {
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  const target = document.getElementById(id);
  if (!target) return;
  let detail = target.matches('details') ? target : target.closest('details');
  while (detail) {
    detail.open = true;
    detail = detail.parentElement.closest('details');
  }
}
window.addEventListener('hashchange', revealHashTarget);
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (link) requestAnimationFrame(revealHashTarget);
});
revealHashTarget();
document.querySelectorAll('button[data-toggle-group]').forEach(button => {
  button.addEventListener('click', () => {
    const entries = [...document.querySelectorAll(button.dataset.toggleGroup)];
    const open = entries.some(entry => !entry.open);
    entries.forEach(entry => { entry.open = open; });
    button.textContent = open ? button.dataset.closeLabel : button.dataset.openLabel;
    button.setAttribute('aria-expanded', String(open));
  });
});
let printState = [];
window.addEventListener('beforeprint', () => {
  printState = [...document.querySelectorAll('details.entry')].map(entry => [entry, entry.open]);
  printState.forEach(([entry]) => { entry.open = true; });
});
window.addEventListener('afterprint', () => {
  printState.forEach(([entry, open]) => { entry.open = open; });
  printState = [];
});
"""


def esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def duration(seconds: int) -> str:
    return f"{seconds // 60:02d}:{seconds % 60:02d}"


def safe_url(url: str) -> bool:
    return urlsplit(url).scheme.lower() in {"", "http", "https", "file", "mailto"}


def rendered_markdown(text: str, prefix: str) -> tuple[str, list[tuple[str, str]]]:
    """Render a source independently, keeping its anchors local to its own archive."""
    source = markdown.markdown(text, extensions=["extra", "sane_lists", "toc"], output_format="html")
    soup = BeautifulSoup(source, "html.parser")
    for tag in soup.find_all(["script", "style", "iframe", "object", "embed", "form", "input", "button"]):
        tag.decompose()
    old_ids = {}
    for tag in soup.find_all(True):
        for attribute in list(tag.attrs):
            if attribute.lower().startswith("on") or attribute in {"style", "srcdoc"}:
                del tag[attribute]
        if tag.get("id"):
            old = tag["id"]
            tag["id"] = f"{prefix}-{old}"
            old_ids[old] = tag["id"]
    for link in soup.find_all("a", href=True):
        href = link["href"]
        if href.startswith("#"):
            anchor = unquote(href[1:])
            if anchor in old_ids:
                link["href"] = "#" + old_ids[anchor]
        elif not safe_url(href):
            del link["href"]
        elif not urlsplit(href).scheme:
            parts = urlsplit(href)
            link["href"] = parts.geturl()
        if str(link.get("href", "")).startswith(("https://", "http://")):
            link["rel"] = "noopener noreferrer"
    for image in soup.find_all("img", src=True):
        # The cover is embedded separately. Keep any local Markdown image readable offline.
        src = image["src"]
        parts = urlsplit(src)
        if not parts.scheme:
            path = (ROOT / unquote(parts.path)).resolve()
            suffix = path.suffix.lower()
            mime = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml"}.get(suffix)
            if mime and path.is_file():
                image["src"] = f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")
                if suffix == ".svg":
                    image["class"] = "lecture-diagram"
                    figure = soup.new_tag("figure", attrs={"class": "lecture-figure"})
                    viewport = soup.new_tag("div", attrs={"class": "figure-scroll", "tabindex": "0", "role": "region", "aria-label": image.get("alt", "Учебная схема")})
                    parent = image.parent
                    if parent.name == "p" and len(parent.find_all(recursive=False)) == 1:
                        parent.replace_with(figure)
                    else:
                        image.insert_before(figure)
                    viewport.append(image.extract())
                    figure.append(viewport)
            else:
                image.replace_with(soup.new_string(image.get("alt", src)))
        elif parts.scheme != "data":
            image.replace_with(soup.new_string(image.get("alt", src)))
    for table in soup.find_all("table"):
        wrapper = soup.new_tag("div", attrs={"class": "table-wrap", "tabindex": "0", "role": "region", "aria-label": "Таблица — прокрутка по горизонтали при необходимости"})
        table.wrap(wrapper)
    headings = [(tag["id"], tag.get_text(" ", strip=True)) for tag in soup.find_all("h2", id=True)]
    return str(soup), headings


def lecture_outline(rendered: str) -> list[dict]:
    """Use the document's own H2/H3 hierarchy and explicit speaker attribution."""
    soup = BeautifulSoup(rendered, "html.parser")
    outline = []
    current = None
    attribution_re = re.compile(r"^(?:Исторический доклад|Совместный практический разбор|Практический разбор|Докладчики?)\s*:", re.I)
    for heading in soup.find_all(["h2", "h3"], id=True):
        item = {"id": heading["id"], "title": heading.get_text(" ", strip=True)}
        if heading.name == "h2":
            current = {**item, "children": [], "attribution": ""}
            for sibling in heading.find_next_siblings():
                if sibling.name in {"h2", "h3"}:
                    break
                if sibling.name == "p":
                    text = sibling.get_text(" ", strip=True)
                    if attribution_re.match(text):
                        current["attribution"] = text
                        break
            outline.append(current)
        elif current is not None and re.match(r"^\d+\.\s", item["title"]):
            current["children"].append(item)
    return outline


def toc_rows(outline: list[dict]) -> str:
    rows = []
    for section in outline:
        children = "".join(f'<li><a href="#{esc(child["id"])}">{esc(child["title"])}</a></li>' for child in section["children"])
        nested = f'<ol class="toc-chapters">{children}</ol>' if children else ""
        rows.append(f'<li><a href="#{esc(section["id"])}">{esc(section["title"])}</a>{nested}</li>')
    return "".join(rows)


def toc(outline: list[dict], title: str = "Содержание") -> str:
    return f'<nav class="contents" id="lecture-contents" aria-label="{esc(title)}"><h2>{esc(title)}</h2><ol class="toc-parts">{toc_rows(outline)}</ol></nav>'


def lecture_parts(outline: list[dict]) -> str:
    parts = [section for section in outline if re.match(r"^Часть\s+[IVX]+\.", section["title"])]
    cards = []
    for part in parts:
        if not part["attribution"]:
            raise ValueError(f"Thematic block needs explicit speaker attribution in Markdown: {part['title']}")
        cards.append(f'<article class="lecture-part"><h2><a href="#{esc(part["id"])}">{esc(part["title"])}</a></h2><p>{esc(part["attribution"])}</p></article>')
    return f'<section class="lecture-parts" aria-label="Основные тематические блоки">{"".join(cards)}</section>' if cards else ""


def shell(title: str, description: str, body: str, date_label: str, *, reader: bool = False) -> str:
    author = "Виталий Пиков — составитель" if reader else "Vitaliy Pikov"
    masthead = "Учебные материалы<br>по безопасной разработке" if reader else f"Secure Software Development in Practice<br>Материалы автора · {esc(date_label)}"
    footer = "Безопасная разработка программного обеспечения" if reader else "Материалы доступны в этом HTML без подключения к сети. Внешние источники открываются по ссылкам."
    return f'''<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title><meta name="description" content="{esc(description)}"><meta name="author" content="{esc(author)}"><meta name="color-scheme" content="light">
<style>{CSS}</style></head><body>
<a class="skip" href="#main">Перейти к материалам</a>
<header class="masthead wrap"><a class="brand brand-back" href="https://pikov.expert/ru/">pikov.expert</a><span>{masthead}</span></header>
{body}
<footer class="site-footer wrap"><strong>{esc(author)} · <a href="https://pikov.expert/ru/">pikov.expert</a></strong><br>{footer}</footer>
<script>{JS}</script></body></html>'''


def lecture_content(text: str) -> tuple[str, str, str, list[dict]]:
    """Move the Markdown title into the reader's page hero, without duplicating it."""
    rendered, _ = rendered_markdown(text, "lecture")
    soup = BeautifulSoup(rendered, "html.parser")
    title_node = soup.find("h1")
    title = title_node.get_text(" ", strip=True) if title_node else "Безопасная разработка: история стандартов и организация работы"
    title_id = str(title_node.get("id", "lecture-title")) if title_node else "lecture-title"
    if title_node:
        title_node.decompose()
    return title, title_id, str(soup), lecture_outline(rendered)


def build_lecture(date_label: str, text: str) -> str:
    title, title_id, rendered, headings = lecture_content(text)
    markdown_download = base64.b64encode(LECTURE_MD.read_bytes()).decode("ascii")
    body = f'''<div class="hero wrap"><span class="eyebrow">Безопасная разработка / история и практика</span>
<h1 id="{esc(title_id)}">{esc(title)}</h1>
<p class="deck">Как развивались методологии безопасной разработки, почему появились национальные стандарты и как связать требования с повседневной инженерной работой.</p>
{lecture_parts(headings)}
<div class="hero-links"><a class="button" href="#lecture-text">Читать лекцию</a><a class="button secondary" href="#lecture-contents">Содержание</a><a class="button secondary" href="data:text/markdown;charset=utf-8;base64,{markdown_download}" download="{esc(LECTURE_MD.name)}">Лекция в Markdown</a></div></div>
<main class="wrap lecture-shell" id="main"><section id="lecture-content">
{toc(headings)}<article class="markdown" id="lecture-text">{rendered}</article></section></main>'''
    return shell(f"{title} · pikov.expert", "Учебные материалы об истории национального стандарта и практическом применении ГОСТ в безопасной разработке программного обеспечения.", body, date_label, reader=True)


def main() -> int:
    page = build_lecture("", LECTURE_MD.read_text(encoding="utf-8"))
    if "--check" in sys.argv:
        same = LECTURE_HTML.read_text(encoding="utf-8") == page
        print(LECTURE_HTML.name, "matches its source" if same else "differs from its source")
        return 0 if same else 1
    LECTURE_HTML.write_text(page, encoding="utf-8", newline="\n")
    print(LECTURE_HTML.name, len(page), "characters")
    return 0


if __name__ == "__main__":
    sys.exit(main())
