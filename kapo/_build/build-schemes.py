"""Рисует схемы справочника по тексту заметок: assets/course-diagrams/*.svg и diagrams/schemes.json.

  python -X utf8 build-schemes.py --source <папка с заметками>          записать
  python -X utf8 build-schemes.py --source <папка с заметками> --check  сравнить с диском

schemes.json – договор со сборщиком справочника. Поля: path – заметка, block – номер блока mermaid
в ней (с нуля), text_sha – sha256 текста блока (переводы строк LF, без пустых краёв), svg – путь от
корня сайта, alt – описание для незрячих, html – крупная интерактивная схема, если она есть.
Коды выхода: 0 – готово, 1 – файлы на диске отличаются, 3 – проверить или собрать не удалось.
"""
import argparse
import json
import os
from pathlib import Path

import scheme_svg as S
from shared import SetupError, records

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / '_build/diagrams/course-schemes.json'
OUT = ROOT / 'assets/course-diagrams'


def build(source, spec):
    """{относительный путь: текст} – все SVG и schemes.json."""
    known = {(s['path'], s['block']) for s in spec}
    found = {(p.relative_to(source).as_posix(), i) for p in sorted(source.rglob('*.md'))
             for i, _ in enumerate(S.mermaid_blocks(p.read_text(encoding='utf-8-sig'), p.relative_to(source).as_posix()))}
    if not found:
        raise S.SchemeError(f'в {source} нет ни одной схемы mermaid: проверьте папку с заметками')
    unknown = found - known
    if unknown:
        raise S.SchemeError('нет расположения для схемы: ' + '; '.join(f'{p} [{i}]' for p, i in sorted(unknown)))
    files, records = {}, []
    for item in spec:
        path, block = item['path'], item['block']
        text = (source / path).read_text(encoding='utf-8-sig')
        if path.endswith('.canvas'):
            nodes, edges = S.parse_canvas(text)
        else:
            blocks = S.mermaid_blocks(text, path)
            if block >= len(blocks):
                raise S.SchemeError(f'{path}: нет блока mermaid № {block}')
            text = blocks[block]
            nodes, edges = S.parse_mermaid(text)
        sha = S.text_sha(text)
        name = f'{S.path_id(path)}-{sha[:8]}'
        try:
            svg = S.render(nodes, edges, item, name.replace('-', ''), item['alt'])
        except S.SchemeError as error:
            raise S.SchemeError(f'{path}: {error}') from error
        files[f'assets/course-diagrams/{name}.svg'] = svg
        record = {'path': path, 'block': block, 'text_sha': sha, 'svg': f'assets/course-diagrams/{name}.svg', 'alt': item['alt']}
        if 'html' in item:
            record['html'] = item['html']
        records.append(record)
    files['_build/diagrams/schemes.json'] = json.dumps(records, ensure_ascii=False, indent=2) + '\n'
    return files


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_text(text, encoding='utf-8', newline='\n')
    os.replace(temporary, path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--source', type=Path, default=ROOT / '_build/course-source')
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    try:
        files = build(args.source, records(SPEC, path=str, block=int, alt=str, nodes=dict))
    except (SetupError, OSError, ValueError, KeyError) as error:
        print('схемы не собраны:', error)
        return 3
    extra = sorted(p for p in OUT.glob('*.svg') if f'assets/course-diagrams/{p.name}' not in files)
    if args.check:
        bad = [f for f, t in files.items() if not (ROOT / f).is_file() or (ROOT / f).read_text(encoding='utf-8') != t]
        bad += ['лишний ' + p.name for p in extra]
        print(f'схем {len(files) - 1}, расхождений {len(bad)}', *bad, sep='\n  ' if bad else '')
        return 1 if bad else 0
    for f, t in files.items():
        write(ROOT / f, t)
    for p in extra:
        p.unlink()
    print(f'схем записано {len(files) - 1}, старых удалено {len(extra)}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
