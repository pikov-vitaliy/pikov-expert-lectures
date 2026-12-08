"""Практика 3: готовое решение (GREEN, 15/15).

Все пять операций реестра реализованы и проходят регрессионные тесты.
Открывайте этот файл после выполнения заданий в ``step3_student.py``.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

_VALID_CRITICALITY = frozenset({"low", "medium", "high"})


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
    if not name or not name.strip():
        raise ValueError("name: обязательно для заполнения")
    if criticality not in _VALID_CRITICALITY:
        raise ValueError("criticality: допустимы low, medium, high")

    with conn:
        cursor = conn.execute(
            """
            INSERT INTO components
                (name, version, license_spdx, supplier, criticality)
            VALUES (?, ?, ?, ?, ?)
            """,
            (name, version, license_spdx, supplier, criticality),
        )
        return int(cursor.lastrowid)


def _escape_like(value: str) -> str:
    return value.replace("!", "!!").replace("%", "!%").replace("_", "!_")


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
    if not 1 <= limit <= 100:
        raise ValueError("limit: допустим диапазон от 1 до 100")

    pattern = f"%{_escape_like(term)}%"
    return list(
        conn.execute(
            """
            SELECT id, name, version, license_spdx, supplier, criticality
            FROM components
            WHERE name LIKE ? ESCAPE '!'
            ORDER BY name COLLATE NOCASE, version
            LIMIT ?
            """,
            (pattern, limit),
        ).fetchall()
    )


_SORT_COLUMNS = {
    "name": "name",
    "version": "version",
    "license_spdx": "license_spdx",
    "criticality": "criticality",
}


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
    try:
        column = _SORT_COLUMNS[sort_by]
    except KeyError as exc:
        raise ValueError(
            "sort_by: допустимы " + ", ".join(sorted(_SORT_COLUMNS))
        ) from exc

    direction = "DESC" if descending else "ASC"
    # Столбец берётся из _SORT_COLUMNS, направление – из двух констант:
    # внешний ввод в текст SQL не попадает. Срабатывание S608/B608 на этой
    # сборке разобрано и помечено как ложное.
    sql = (
        "SELECT id, name, version, license_spdx, "  # noqa: S608  # nosec B608
        "supplier, criticality FROM components "
        f"ORDER BY {column} {direction}, id ASC"
    )
    return list(conn.execute(sql).fetchall())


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
    # При автофиксации блок with conn транзакцию не открывает, поэтому
    # UPDATE фиксируется сразу и после сбоя аудита остался бы в базе.
    # Атрибута autocommit до Python 3.12 нет, отсюда getattr.
    autocommit = getattr(conn, "autocommit", None)
    if autocommit is True:
        raise ValueError("conn: autocommit=True – автофиксация не подходит")
    # autocommit=False: транзакция открыта всегда, isolation_level не действует.
    # LEGACY_TRANSACTION_CONTROL (-1, по умолчанию) или Python 3.11:
    # режим задаёт isolation_level: None отключает неявное начало транзакций,
    # и отказ следует по этой настройке, даже если BEGIN выполнен явно.
    if autocommit is not False and conn.isolation_level is None:
        raise ValueError("conn: isolation_level=None – автофиксация не подходит")

    with conn:
        cursor = conn.execute(
            "UPDATE components SET license_spdx = ? WHERE id = ?",
            (new_license, component_id),
        )
        # Число строк проверяем у самого UPDATE: отдельный SELECT перед ним
        # не учитывает изменения, сделанные между двумя запросами.
        if cursor.rowcount != 1:
            raise LookupError(f"Компонент {component_id} не найден")
        conn.execute(
            "INSERT INTO audit_events (event_type, component_id) VALUES (?, ?)",
            ("license_changed", component_id),
        )


def open_read_only(path: str | Path) -> sqlite3.Connection:
    """Открыть SQLite-файл так, чтобы запись была запрещена движком."""
    p = Path(path).resolve()
    # as_uri() экранирует ``#``, ``?`` и другие зарезервированные URI-символы.
    # Ручная сборка ``file:{p.as_posix()}`` могла открыть другой путь: SQLite
    # интерпретировал часть после ``#`` как fragment.
    uri = f"{p.as_uri()}?mode=ro"
    return sqlite3.connect(uri, uri=True)
