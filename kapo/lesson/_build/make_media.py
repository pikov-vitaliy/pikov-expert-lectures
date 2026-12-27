"""Слайды занятий в PDF и картинка для ссылок на сайт: печать и снимок готовых страниц slides-N.html.

  python _build/make_media.py      сделать files/slides-1.pdf … slides-4.pdf и assets/og.png

Коды выхода: 0 – готово, 2 – неверный вызов, 3 – сделать не удалось (нет страницы, число страниц PDF не равно числу слайдов).
"""
import io
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright
from pypdf import PdfReader, PdfWriter

from core import BuildError, read_json

ROOT = Path(__file__).resolve().parents[1]


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f'{path.name}.{os.getpid()}.tmp')
    try:
        tmp.write_bytes(data)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def one(browser, n):
    page_file = ROOT / f'slides-{n}.html'
    lesson = read_json(ROOT / f'_src/lessons/lesson-{n}.json')
    if not page_file.exists():
        raise SystemExit(f'нет {page_file.name}: сначала python _build/build.py --draft')
    page = browser.new_page(viewport={'width': 1280, 'height': 800}, color_scheme='light')
    page.goto(page_file.as_uri())
    page.evaluate("document.documentElement.dataset.theme = 'light'")
    page.evaluate('document.fonts.ready.then(() => 1)')
    raw = page.pdf(prefer_css_page_size=True, print_background=True)
    page.close()
    book = PdfReader(io.BytesIO(raw))
    want = len(lesson['slides'])
    if len(book.pages) != want:
        raise SystemExit(f'slides-{n}.pdf: страниц {len(book.pages)}, а слайдов {want}')
    out = PdfWriter(clone_from=book)
    keep = {k: v for k, v in book.metadata.items() if k in ('/CreationDate', '/ModDate')}  # остальные свойства называют программы
    out.metadata = {**keep, '/Title': f'Занятие {n}. {lesson["title"]}', '/Author': 'Виталий Пиков', '/Subject': 'Сертификация процессов безопасной разработки'}
    for sheet in out.pages:
        sheet.compress_content_streams()
    buf = io.BytesIO()
    out.write(buf)
    save(ROOT / f'files/slides-{n}.pdf', buf.getvalue())
    print(f'slides-{n}.pdf: страниц {want}, {len(buf.getvalue()) // 1024} КБ')


OG = """<div style="position:relative;width:1200px;height:630px;box-sizing:border-box;overflow:hidden;background:var(--paper);background-image:repeating-linear-gradient(0deg,var(--rule) 0 1px,transparent 1px 36px);color:var(--ink);font-family:var(--sans);padding:58px 60px 48px">
<p style="margin:0;font:700 24px var(--mono);color:var(--stamp-text)">fstec-sdlc.pikov.expert</p>
<h1 style="margin:48px 0 0;width:690px;font-size:66px;line-height:1.04;font-weight:800;letter-spacing:-.036em">Сертификация процессов безопасной разработки</h1>
<p style="margin:28px 0 0;width:716px;font-size:26.5px;line-height:1.35;color:var(--ink-2)">Приказ ФСТЭК России № 240 и ГОСТ Р 56939‑2024. Четыре занятия со слайдами</p>
<p style="position:absolute;left:60px;bottom:46px;margin:0;font-size:24px;color:var(--ink-3)">Виталий Пиков</p>
<div class="cov-art" style="position:absolute;right:56px;top:50px;width:360px;height:530px"></div></div>"""


def picture(browser):
    page = browser.new_page(viewport={'width': 1200, 'height': 630}, color_scheme='light')
    page.goto((ROOT / 'slides-1.html').as_uri())
    page.evaluate("document.documentElement.dataset.theme = 'light'")
    page.evaluate("""html => { const ring = document.querySelector('.cover-ring').cloneNode(true); document.body.className = ''; document.body.style.margin = 0; document.body.innerHTML = html;
        ring.style.cssText = 'width:100%;height:100%'; document.querySelector('.cov-art').append(ring); }""", OG)
    page.evaluate('document.fonts.ready.then(() => 1)')
    over = page.evaluate("""() => { const all = [...document.querySelectorAll('h1,p')].map(x => [x.textContent, x.getBoundingClientRect(), x.scrollWidth > x.clientWidth + 1]);
        return all.filter(([t, r, wide], i) => wide || r.bottom > 610 || (i && r.top < all[i - 1][1].bottom + 6)).map(x => x[0]); }""")
    if over:
        raise SystemExit(f'og.png: не помещается {over}')
    raw = page.screenshot()
    page.close()
    save(ROOT / 'assets/og.png', raw)
    print(f'og.png: {len(raw) // 1024} КБ')


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        picture(browser)
        for n in range(1, 5):
            one(browser, n)
        browser.close()


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    if len(sys.argv) > 1:
        print(__doc__)
        sys.exit(2)
    try:
        main()
    except BuildError as x:
        print('ОШИБКА:', x)
        sys.exit(3)
    except SystemExit as x:
        if x.code:
            print('ОШИБКА:', x.code)
            sys.exit(3)
        raise
