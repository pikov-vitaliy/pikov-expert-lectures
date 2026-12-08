"""Практика 3: рабочий файл слушателя.

Реализуйте функции по контрактам ниже. Проверка в Windows:

    py -m unittest -v test_student.py

В macOS:

    python3 -m unittest -v test_student.py

Стартовое состояние намеренно красное: функции ещё не реализованы.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path


def add_component(
    conn: sqlite3.Connection,
    *,
    name: str,
    version: str,
    license_spdx: str,
    supplier: str,
    criticality: str = "medium",
) -> int:
    """Проверить поля и атомарно добавить компонент.

    Пустое или пробельное ``name`` и неизвестная ``criticality`` –
    ``raise ValueError`` (ещё до обращения к SQL).
    """
    raise NotImplementedError("Реализуйте add_component")


def search_components(
    conn: sqlite3.Connection,
    term: str,
    *,
    limit: int = 20,
) -> list[sqlite3.Row]:
    """Найти буквальный фрагмент имени, не интерпретируя его как SQL.

    Вернуть не больше ``limit`` записей. Недопустимый ``limit``
    (разрешено от 1 до 100) – ``raise ValueError``.
    """
    raise NotImplementedError("Реализуйте search_components")


def list_components(
    conn: sqlite3.Connection,
    *,
    sort_by: str = "name",
    descending: bool = False,
) -> list[sqlite3.Row]:
    """Отсортировать только по явно разрешённым столбцам.

    Порядок по возрастанию ``sort_by``, при ``descending=True`` – по
    убыванию. Неизвестный ``sort_by`` – ``raise ValueError``.
    """
    raise NotImplementedError("Реализуйте list_components")


def change_license(
    conn: sqlite3.Connection,
    component_id: int,
    new_license: str,
) -> None:
    """В одной транзакции изменить лицензию и добавить событие аудита.

    Если компонент не найден – ``raise LookupError``; событие аудита
    при этом не добавляется. Соединение с автофиксацией – ``raise ValueError``
    до UPDATE. Автофиксация – это ``autocommit=True`` либо
    ``isolation_level=None`` при ``autocommit`` по умолчанию или в Python
    3.11, где атрибута ``autocommit`` нет. Соединение с ``autocommit=False``
    (Python 3.12 и новее) подходит при любом ``isolation_level``.
    """
    raise NotImplementedError("Реализуйте change_license")


def open_read_only(path: str | Path) -> sqlite3.Connection:
    """Открыть SQLite-файл так, чтобы запись была запрещена движком."""
    raise NotImplementedError("Реализуйте open_read_only")
