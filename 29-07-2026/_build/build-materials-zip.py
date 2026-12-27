"""Build a deterministic, student-only materials.zip for secure-sql.

    python -X utf8 29-07-2026/_build/build-materials-zip.py            собрать архив и опись
    python -X utf8 29-07-2026/_build/build-materials-zip.py --check    ничего не менять, назвать устаревшее

Коды выхода: 0 готово, 1 файл устарел или его нет, 2 незнакомый ключ, 3 собрать не удалось.
"""

from __future__ import annotations

import hashlib
import io
import stat
import sys
import zipfile
from pathlib import Path, PurePosixPath

sys.dont_write_bytecode = True    # --check не оставляет в репозитории даже __pycache__
sys.path.append(str(Path(__file__).resolve().parents[2] / "_PROJECT"))
from builder_check import run  # после строки с путём: модуль лежит в _PROJECT


ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "materials.zip"
MANIFEST = ROOT / "_build" / "materials-zip-manifest.txt"
# Нейтральная метка времени: минимальная дата формата ZIP, не связанная
# с проведением занятия. Одинакова при каждой сборке.
FIXED_TIME = (1980, 1, 1, 0, 0, 0)

# (source path relative to ROOT, archive path)
# og-image.png намеренно не входит: это превью для соцсетей, офлайн-странице
# оно не нужно.
# assets/metrika.js тоже не входит: офлайн-копия не должна обращаться к
# Яндекс Метрике (url страницы file:/// содержит локальный путь студента);
# ссылки на счётчик вырезаются из index.html функцией strip_metrika().
FILES = (
    ("index.html", "index.html"),
    ("assets/site.css", "assets/site.css"),
    ("assets/theme-init.js", "assets/theme-init.js"),
    ("assets/site.js", "assets/site.js"),
    ("materials/ЧИТАТЬ-ПЕРВЫМ.md", "ЧИТАТЬ-ПЕРВЫМ.md"),
    ("materials/ЧИТАТЬ-ПЕРВЫМ-Mac.md", "ЧИТАТЬ-ПЕРВЫМ-Mac.md"),
    ("materials/konspekt.md", "materials/konspekt.md"),
    ("materials/praktikum.md", "materials/praktikum.md"),
    ("code/.gitignore", "code/.gitignore"),
    ("code/.gitlab-ci.yml", "code/.gitlab-ci.yml"),
    ("code/pyproject.toml", "code/pyproject.toml"),
    ("code/requirements.txt", "code/requirements.txt"),
    ("code/requirements-dev.txt", "code/requirements-dev.txt"),
    ("code/spravka.md", "code/spravka.md"),
    ("code/schema.sql", "code/schema.sql"),
    ("code/seed.sql", "code/seed.sql"),
    ("code/step1_schema.py", "code/step1_schema.py"),
    ("code/demo_unsafe_query.py", "code/demo_unsafe_query.py"),
    ("code/step2_secure_queries.py", "code/step2_secure_queries.py"),
    ("code/step3_student.py", "code/step3_student.py"),
    ("code/step3_student_solution.py", "code/step3_student_solution.py"),
    ("code/step3_student_template.py", "code/step3_student_template.py"),
    ("code/test_examples.py", "code/test_examples.py"),
    ("code/test_student.py", "code/test_student.py"),
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# Фрагменты счётчика, которые обязаны исчезнуть из офлайн-копии index.html.
_METRIKA_FRAGMENTS = (
    '<!-- Yandex Metrika counter 109116119; privacy: webvisor:false -->\n',
    '<script src="assets/metrika.js" defer></script>\n',
    '<noscript><div><img class="metrika-pixel" '
    'src="https://mc.yandex.ru/watch/109116119" alt=""></div></noscript>\n',
)


def strip_metrika(data: bytes) -> bytes:
    """Убирает Яндекс Метрику из офлайн-копии страницы.

    Падает с ошибкой, если ожидаемый фрагмент не найден: молчаливый
    пропуск означал бы, что офлайн-архив снова отправляет телеметрию.
    Заодно перенаправляет ссылку «скачать архив» на опубликованный адрес:
    внутри распакованного архива файла materials.zip рядом нет.
    """
    text = data.decode("utf-8")
    for fragment in _METRIKA_FRAGMENTS:
        if fragment not in text:
            raise RuntimeError(
                f"Не найден фрагмент Метрики для вырезания: {fragment!r}"
            )
        text = text.replace(fragment, "")
    if "metrika" in text.lower() or "mc.yandex" in text.lower():
        raise RuntimeError("В офлайн-копии index.html остались следы Метрики")
    text = text.replace(
        'href="materials.zip"',
        'href="https://secure-sql.pikov.expert/materials.zip"',
    )
    return text.encode("utf-8")


def normalize_newlines(data: bytes) -> bytes:
    """CRLF -> LF в текстовых файлах, чтобы архив был воспроизводим
    из любого checkout. Бинарные данные (не UTF-8) возвращаются как есть."""
    try:
        data.decode("utf-8")
    except UnicodeDecodeError:
        return data
    return data.replace(b"\r\n", b"\n")


def validated_inputs() -> list[tuple[Path, str, bytes]]:
    result: list[tuple[Path, str, bytes]] = []
    seen: set[str] = set()
    for source_relative, archive_name in FILES:
        source = (ROOT / source_relative).resolve()
        try:
            source.relative_to(ROOT.resolve())
        except ValueError as exc:
            raise RuntimeError(f"Источник вышел за корень комплекта: {source}") from exc
        if not source.is_file():
            raise FileNotFoundError(f"Не найден обязательный файл: {source}")

        archive_path = PurePosixPath(archive_name)
        if archive_path.is_absolute() or ".." in archive_path.parts:
            raise RuntimeError(f"Недопустимый путь в архиве: {archive_name}")
        normalized = archive_path.as_posix().casefold()
        if normalized in seen:
            raise RuntimeError(f"Дублирующий путь в архиве: {archive_name}")
        seen.add(normalized)
        data = normalize_newlines(source.read_bytes())
        if archive_path.as_posix() == "index.html":
            data = strip_metrika(data)
        if b"mc.yandex" in data:
            raise RuntimeError(
                f"Файл {archive_name} тянет Яндекс Метрику в офлайн-архив"
            )
        result.append((source, archive_path.as_posix(), data))
    return result


def build(settle) -> tuple[dict[Path, bytes], list[str]]:
    inputs = validated_inputs()
    buffer = io.BytesIO()

    with zipfile.ZipFile(
        buffer,
        mode="w",
        compression=zipfile.ZIP_DEFLATED,
        compresslevel=9,
    ) as archive:
        for _source, archive_name, data in sorted(
            inputs,
            key=lambda item: item[1].casefold(),
        ):
            info = zipfile.ZipInfo(archive_name, date_time=FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | 0o644) << 16
            # Let zipfile flag non-ASCII names. Recent Python versions keep an explicit flag even for ASCII.
            archive.writestr(info, data, compresslevel=9)

    with zipfile.ZipFile(buffer, mode="r") as archive:
        corrupted = archive.testzip()
        if corrupted is not None:
            raise RuntimeError(f"Повреждённый файл в архиве: {corrupted}")
        actual = sorted(name.casefold() for name in archive.namelist())
        expected = sorted(name.casefold() for _, name in FILES)
        if actual != expected:
            raise RuntimeError("Состав ZIP не совпал с утверждённым списком")

    archive_data = settle(OUTPUT, buffer.getvalue())
    lines = [
        "materials.zip",
        f"sha256 = {sha256(archive_data)}",
        f"size   = {len(archive_data)} bytes",
        f"files  = {len(inputs)}",
        "",
    ]
    for source, archive_name, data in sorted(
        inputs,
        key=lambda item: item[1].casefold(),
    ):
        lines.append(
            f"{sha256(data)}  {archive_name}"
            f"  <-  {source.relative_to(ROOT).as_posix()}"
        )
    manifest = ("\n".join(lines) + "\n").encode("utf-8")
    return {OUTPUT: archive_data, MANIFEST: manifest}, [
        f"Создан: {OUTPUT}",
        f"Файлов: {len(inputs)}",
        f"SHA-256: {sha256(archive_data)}",
    ]


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:], __file__, build))
