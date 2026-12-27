"""Слайды занятий в PDF: движок make_media.py без правок, меняется только тема в свойствах файла."""
import io
import sys

import make_media as engine
from core import BuildError
from playwright.sync_api import sync_playwright

put = engine.save


def save(path, data):
    book = engine.PdfWriter(clone_from=engine.PdfReader(io.BytesIO(data)))
    book.metadata = {**book.metadata, '/Subject': 'Композиционный анализ программного обеспечения'}
    out = io.BytesIO()
    book.write(out)
    put(path, out.getvalue())


engine.save = save
if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    lessons = sorted(int(p.stem[7:]) for p in (engine.ROOT / '_src/lessons').glob('lesson-*.json'))
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for n in lessons:
                engine.one(browser, n)
            browser.close()
    except (BuildError, SystemExit) as x:
        print('ОШИБКА:', x)
        sys.exit(3)
    sys.exit(0 if lessons else 3)
