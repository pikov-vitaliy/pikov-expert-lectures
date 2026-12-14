from pathlib import Path
import zipfile

root = Path(__file__).resolve().parents[1]
files = ['OFL.txt', 'architecture.html', 'code.html', 'course.js', 'cover.jpg', 'diagram-dark.png', 'diagram-light.png', 'favicon.svg', 'gitdiagram.json', 'global.json', 'global.mmd', 'glossary.html', 'golos.ttf', 'graph.js', 'guide.html', 'hub-sequence.html', 'index.html', 'juice-shop.mp4', 'juice-shop.ru.srt', 'juice.html', 'labs.html', 'local-triage.mmd', 'local-triage.mp4', 'local-triage.ru.srt', 'map.png', 'map.svg', 'overview.html', 'overview.md', 'poster.jpg', 'sca.html', 'scenarios.html', 'site.css', 'sources.zip', 'start.html', 'teach.html']
with zipfile.ZipFile(root / 'materials.zip', 'w') as archive:
    for name in files:
        p = root / name
        assert p.is_file() and p.resolve().parent == root
        data = p.read_bytes()
        if name.endswith('.html'):
            data = data.replace(b'href="materials.zip" download', b'href="index.html#files"').replace(b'href="materials.zip"', b'href="index.html#files"')
            data = data.replace('Скачать комплект ZIP'.encode(), 'Комплект распакован'.encode()).replace('Скачать всё'.encode(),'Все материалы'.encode())
        if name == 'juice.html':
            # Фильм уже находится в распакованной папке. Оставляем его открытие.
            data = data.replace('<a id="mp4" class="prime" href="juice-shop.mp4" download="juice-shop.mp4">Скачать MP4</a>'.encode(), b'')
        archive.writestr(zipfile.ZipInfo(name, (2026,12,13,12,0,0)),data,compress_type=zipfile.ZIP_STORED)
