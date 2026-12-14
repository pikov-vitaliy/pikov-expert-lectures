"""Build the stand-alone handout from the catalogue allowlist."""
import argparse, hashlib, io, json, re, zipfile
from pathlib import Path, PurePosixPath

base = Path(__file__).resolve().parents[1]
registry = json.loads((base.parent / '_PROJECT' / 'lectures.json').read_bytes())
entry, = (row for row in registry['lectures'] if row['folder'] == base.name)
readme = """MosSecOS. Как собрать Linux и проверить его безопасность

Распакуйте архив целиком. Откройте index.html в Firefox или Microsoft Edge.
Сохраните папку assets рядом со страницами. Для заданий включите JavaScript.

В лекциях выберите «Показать слайды» или «Читать конспект».
На странице практикума сохраните ответы в файл перед закрытием браузера.
Не пишите в отчёте персональные данные, пароли и адреса рабочих систем.

Задания можно выполнить без сети, без установки Linux и без доступа к серверам.
Для просмотра видео и перехода к внешним источникам понадобится подключение.
В архиве нет установочного образа, видеозаписей и исходных пакетов системы.
Учебная сборка для самостоятельной установки описана в campus.html.

Онлайн-версия курса
https://mossecos-lessons.pikov.expert/
"""

def offline(text):
    for tag in ('analytics', 'film', 'practice-movie', 'distribution', 'download'):
        text = re.sub('<!-- '+tag+' begin -->.*?<!-- '+tag+' end -->', '', text, flags=re.S)
    for tag in ('movie-link', 'film-link'):
        text = re.sub('<!-- '+tag+' -->.*?<!-- /'+tag+' -->', '', text, flags=re.S)
    text = re.sub('<!-- kit begin -->.*?<!-- kit end -->',
                  '<a class="btn" href="practice.html">Открыть задания</a>', text, flags=re.S)
    text = text.replace('<!-- campus-site -->', '<p>Скачайте ISO и исходники на <a href="https://mossecos-lessons.pikov.expert/campus.html#download">странице Campus</a>. Поиск по пакетам ниже работает и в этой копии.</p>').replace('>Скачать ISO<', '>Проверить ISO<')
    assert not re.search(r'(?:mc\.yandex|<video|<track|data-at=|href="#movie"|(?:href|src)="(?:[^"]*/)?media/|\.mp4|/metrika/)', text), 'Online element'
    return text.encode()

def build():
    files = {'README.txt': readme.replace('\n','\r\n').encode('utf-8-sig')}
    for name in sorted(entry['publicFiles']):
        if name in ('.htaccess','robots.txt','sitemap.xml') or name.endswith('.vtt'):
            continue
        path = PurePosixPath(name)
        assert not path.is_absolute() and '..' not in path.parts and '\\' not in name
        assert (len(path.parts) == 1 and path.suffix=='.html') or path.parts[0]=='assets'
        f = base / path
        assert base in f.resolve().parents and f.resolve()==f and f.is_file()
        files[name] = offline(f.read_text('utf-8')) if path.suffix=='.html' else f.read_bytes()
    assert sum(x.endswith('.html') for x in files)==8
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        for name, content in sorted(files.items()):
            info = zipfile.ZipInfo(name)
            info.create_system=3
            info.external_attr=0o100644 << 16
            z.writestr(info, content, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(buf) as z:
        assert z.testzip() is None
        assert sorted(z.namelist()) == sorted(files)
    return buf.getvalue()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--register', action='store_true')
    args=parser.parse_args()
    out = args.output.resolve()
    assert out != base.parent and base.parent not in out.parents
    out.mkdir(parents=True,exist_ok=True)
    result = build()
    digest = hashlib.sha256(result).hexdigest()
    name = 'mossecos-kit-'+digest[:12]+'.zip'
    path = out / name
    if path.exists():
        assert not path.is_symlink() and path.read_bytes()==result
    else:
        with path.open('xb') as f:
            f.write(result)
    info = {'name': name, 'hash': digest, 'bytes': len(result)}
    if args.register:
        (base / '_src' / 'kit.json').write_bytes((json.dumps(info, indent=2)+'\n').encode())
    print(json.dumps(info))

if __name__ == '__main__':
    main()
