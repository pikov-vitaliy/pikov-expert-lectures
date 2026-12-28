"""Рисует assets/og.png (1200×630) – картинку для ссылок в мессенджерах. Нужен Playwright с Chromium.

    python -X utf8 kapo/_build/build-og.py            нарисовать
    python -X utf8 kapo/_build/build-og.py --check    ничего не менять, сказать, не устарела ли картинка

Коды выхода: 0 готово, 1 картинка устарела или её нет, 2 незнакомый ключ, 3 нарисовать не удалось.
"""
import importlib.util
import json
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True    # --check не оставляет в репозитории даже __pycache__
sys.path.append(str(Path(__file__).resolve().parents[2] / '_PROJECT'))
from builder_check import run  # после строки с путём: модуль лежит в _PROJECT

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent / 'assets'
PAGE = '''<!doctype html><html lang="ru" data-theme="light"><meta charset="utf-8"><style>%(css)s
body{width:1200px;height:630px;padding:26px;overflow:hidden}
.page{height:100%%;border:3px solid var(--ink-2);background:var(--paper);display:grid;grid-template-columns:560px 1fr;grid-template-rows:minmax(0,1fr) auto;position:relative}
.t{padding:44px 0 0 46px}.t h1{font-size:74px;line-height:1.02;letter-spacing:-.04em;text-wrap:wrap}.t p{font-size:29px;line-height:1.35;color:var(--ink-2);margin:28px 0 0}
.d{padding:12px 22px 0 0}.d #unit{height:470px;width:auto;display:block;margin:0 auto}
.s{grid-column:1/-1;display:flex;border-top:3px solid var(--ink-2);font:400 23px/1.3 var(--mono)}.s span{padding:18px 26px;border-right:2px solid var(--line-2)}.s span:last-child{border:0;margin-left:auto}.s span:first-child{font-weight:700}
</style><div class="page"><div class="t"><h1>Из чего собран ваш продукт?</h1><p>Композиционный анализ: справочник, курс и практика</p></div><div class="d">%(svg)s</div>
<div class="s"><span>КАПО · SCA · SBOM</span><span>catalog-training 1.0.0</span><span>kapo.pikov.expert</span></div></div></html>'''


def build(settle):
    from playwright.sync_api import sync_playwright  # здесь, а не наверху: нет Playwright – это код 3 с причиной
    spec = importlib.util.spec_from_file_location('hero_svg', HERE / 'hero_svg.py')
    hero = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hero)
    parts = json.loads((HERE / 'home-data.json').read_text(encoding='utf-8'))['parts']
    css = (ASSETS / 'tokens.css').read_text(encoding='utf-8').replace("url('fonts/", f"url('{(ASSETS / 'fonts').as_uri()}/")
    html = PAGE % {'css': css + (ASSETS / 'home.css').read_text(encoding='utf-8'), 'svg': hero.draw({p['n']: p['state'] for p in parts})}
    with tempfile.TemporaryDirectory(prefix='kapo-og-') as folder, sync_playwright() as p:
        source = Path(folder) / 'og.html'
        source.write_text(html, encoding='utf-8')
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 1200, 'height': 630})
        page.goto(source.as_uri())
        page.evaluate('document.fonts.ready')
        # Без шрифта браузер молча взял бы запасной: --check сравнил бы картинку с чужими буквами.
        broken = page.evaluate("[...document.fonts].filter(font => font.status === 'error').map(font => font.family)")
        if broken:
            raise RuntimeError(f'не загрузились шрифты: {", ".join(broken)}. Проверьте kapo/assets/fonts')
        picture = page.screenshot()
        browser.close()
    return {ASSETS / 'og.png': picture}, ['assets/og.png нарисован']


if __name__ == '__main__':
    sys.exit(run(sys.argv[1:], __file__, build, 'Если исходники не менялись, сверьте версию Playwright с kapo/_build/requirements.txt: другой Chromium рисует буквы иначе'))
