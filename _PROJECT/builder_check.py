"""Общая часть сборщиков на Python: ключ --check, сравнение с диском, запись и коды выхода.

    0  собрано или совпало с диском
    1  --check: файл на диске другой или его нет
    2  незнакомый ключ
    3  собрать или прочитать не удалось

Сборщик отдаёт в run() функцию build(settle). Она возвращает {путь: байты} и строки отчёта и сама ничего не пишет.
"""
import io
import os
import struct
import sys
import traceback
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def accepts(argv, known):
    """Незнакомый ключ называется вместе с допустимыми: раньше сборщики молча его пропускали."""
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8')
    unknown = [key for key in argv if key not in known]
    if unknown:
        print(f'Незнакомый ключ: {" ".join(unknown)}. Допустимые ключи: {", ".join(known) or "нет, запускайте без ключей"}', file=sys.stderr)
    return not unknown


def unpacked(raw):
    """Архив, в котором сжатые данные заменены самими файлами, а их сжатая длина и адреса обнулены. Остальные байты сохраняются."""
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        parts, at = [], 0
        for item in archive.infolist():
            if item.header_offset != at:
                raise zipfile.BadZipFile('между файлами архива лишние байты')
            # Бит 3: длина записана после содержимого, а в заголовке стоит ноль.
            if not item.flag_bits & 8 and struct.unpack_from('<I', raw, at + 18)[0] != item.compress_size:
                raise zipfile.BadZipFile('сжатая длина в заголовке файла и в оглавлении разная')
            start = at + 30 + sum(struct.unpack_from('<HH', raw, at + 26))
            parts += [raw[at:at + 18], raw[at + 22:start], archive.read(item)]
            at = start + item.compress_size
        if archive.start_dir != at:
            raise zipfile.BadZipFile('перед оглавлением архива лишние байты')
    tail = bytearray(raw[at:])
    at = 0
    while tail[at:at + 4] == b'PK\1\2':
        tail[at + 20:at + 24] = tail[at + 42:at + 46] = bytes(4)
        at += 46 + sum(struct.unpack_from('<HHH', tail, at + 28))
    tail[at + 16:at + 20] = bytes(4)
    return parts, bytes(tail)


def same_archive(disk, built):
    """Разные версии Python сжимают одни и те же файлы по-разному (3.14 идёт с zlib-ng). Для читателя это один архив."""
    try:
        return unpacked(disk) == unpacked(built)
    except (zipfile.BadZipFile, zlib.error, struct.error, EOFError, NotImplementedError, RuntimeError, UnicodeDecodeError, OSError):
        # причина: архив на диске не открывается, значит, он не совпал – это код 1 с его именем.
        # OSError здесь – битые данные bzip2: оба архива уже в памяти, с диска ничего не читается.
        return False


def on_disk(path):
    try:
        return path.read_bytes()
    except FileNotFoundError:
        return None    # причина: файла нет – отдельный ответ «файла нет»; остальные ошибки чтения уходят в run() и дают код 3


def write(outputs):
    """Каждый файл пишется рядом и меняется целиком: половины файла на диске не бывает.

    Отката нет. Если вторая замена не удалась, первый файл уже новый, а сборщик выходит с кодом 3.
    Расхождение назовёт --check, повторный запуск его уберёт: исходники в git, файлы всегда можно собрать заново.
    """
    ready = {path: path.with_name(path.name + '.tmp') for path in outputs}
    try:
        for path, temporary in ready.items():
            temporary.write_bytes(outputs[path])
        for path, temporary in ready.items():
            os.replace(temporary, path)
    finally:
        for temporary in ready.values():
            temporary.unlink(missing_ok=True)


def compare(outputs, again, hint):
    stale = 0
    for path, data in outputs.items():
        disk = on_disk(path)
        if disk != data:
            stale += 1
            state = 'файла нет' if disk is None else f'отличается от свежей сборки (на диске {len(disk)} байт, собрано {len(data)})'
            print(f'{path.relative_to(ROOT).as_posix()}: {state}')
    print(f'Проверено файлов: {len(outputs)}, не совпало: {stale}')
    if stale:
        print(f'Собрать заново: python -X utf8 {again}' + (f'\n{hint}' if hint else ''))
    return 1 if stale else 0


def run(argv, script, build, hint=''):
    if not accepts(argv, ['--check']):
        return 2
    check, script = '--check' in argv, Path(script).resolve().relative_to(ROOT).as_posix()

    def settle(path, archive):
        """При проверке – архив с диска, если он отличается только сжатием: от него считаются суммы в соседних файлах."""
        disk = on_disk(path) if check else None
        return disk if disk is not None and same_archive(disk, archive) else archive

    try:
        outputs, report = build(settle)
        if not outputs:
            raise ValueError('сборщик не вернул ни одного файла')
        if check:
            return compare(outputs, script, hint)
        write(outputs)
    except Exception as error:  # причина: любой сбой сборки или чтения означает одно – результата нет, код 3
        print(f'{script}: {"проверить" if check else "собрать"} не удалось. {type(error).__name__}: {error}', file=sys.stderr)
        traceback.print_exc()
        return 3
    print('\n'.join(report))
    return 0
