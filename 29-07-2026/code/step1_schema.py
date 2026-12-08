"""Практика 1: создать учебный реестр компонентов из проверенных SQL-файлов."""

from __future__ import annotations

import argparse
import os
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

CODE_DIR = Path(__file__).resolve().parent
SCHEMA_PATH = CODE_DIR / "schema.sql"
SEED_PATH = CODE_DIR / "seed.sql"


def _reserve_new_file(db_path: Path) -> os.stat_result:
    """Атомарно создать пустой файл БД или отказать, если имя занято.

    Флаги O_CREAT | O_EXCL превращают проверку «файла ещё нет» и создание
    в одну операцию ОС: другой процесс не успеет вклиниться между ними.
    """
    try:
        descriptor = os.open(db_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
    except FileExistsError:
        raise FileExistsError(
            f"{db_path} уже существует. Выберите другое имя или удалите файл вручную."
        ) from None
    try:
        return os.fstat(descriptor)
    finally:
        os.close(descriptor)


def _remove_own_file(db_path: Path, reserved: os.stat_result) -> None:
    """Удалить файл, только если по этому пути лежит файл данного запуска.

    Сравнение и удаление – две отдельные операции ОС, поэтому гарантия
    действует при условии: каталог принадлежит пользователю, и посторонние
    процессы не меняют его содержимое. Два обычных запуска с одним именем
    разводит O_EXCL в _reserve_new_file: второй получает FileExistsError
    ещё до сборки и ничего не удаляет.
    """
    try:
        current = db_path.stat()
    except FileNotFoundError:
        return
    if os.path.samestat(current, reserved):
        db_path.unlink()


def build_database(path: str | Path) -> Path:
    """Создать новую БД; существующий файл никогда не перезаписывать."""
    db_path = Path(path).resolve()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    reserved = _reserve_new_file(db_path)
    try:
        with closing(sqlite3.connect(db_path)) as connection:
            connection.execute("PRAGMA foreign_keys = ON")
            connection.execute("PRAGMA trusted_schema = OFF")
            # executescript допустим только для двух доверенных файлов комплекта.
            connection.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
            connection.executescript(SEED_PATH.read_text(encoding="utf-8"))
            connection.commit()
    except BaseException:
        # Сюда попадаем только после успешного резервирования: удаляется
        # файл, созданный этим запуском. Условие гарантии описано
        # в _remove_own_file.
        _remove_own_file(db_path, reserved)
        raise
    return db_path


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if sys.version_info < (3, 11) or sqlite3.sqlite_version_info < (3, 37):
        python_found = ".".join(str(part) for part in sys.version_info[:3])
        print("Не получится создать учебную БД: среда устарела.")
        print(f"Найдено: Python {python_found}, SQLite {sqlite3.sqlite_version}.")
        print("Нужно: Python 3.11+ и SQLite 3.37+ (таблицы STRICT требуют 3.37+).")
        print("Поставьте Python 3.11+ с python.org – свежий SQLite идёт в комплекте.")
        return 1
    parser = argparse.ArgumentParser(
        description="Создать учебную SQLite-БД реестра компонентов."
    )
    parser.add_argument(
        "path",
        nargs="?",
        default="components.db",
        help="путь новой БД (по умолчанию components.db)",
    )
    args = parser.parse_args()

    try:
        db_path = build_database(args.path)
    except FileExistsError as exc:
        parser.error(str(exc))

    with closing(sqlite3.connect(db_path)) as connection:
        count = connection.execute("SELECT count(*) FROM components").fetchone()[0]
    print(f"Создана БД: {db_path}")
    print(f"Компонентов: {count}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
