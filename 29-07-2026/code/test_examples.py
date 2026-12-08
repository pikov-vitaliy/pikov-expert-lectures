"""Проверки готовых примеров первых двух практических занятий."""

from __future__ import annotations

import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest import mock

import demo_unsafe_query
import step1_schema
import step2_secure_queries


class SchemaExampleTests(unittest.TestCase):
    def test_build_database_creates_seeded_registry(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "components.db"
            step1_schema.build_database(db_path)

            with closing(sqlite3.connect(db_path)) as conn:
                count = conn.execute("SELECT count(*) FROM components").fetchone()[0]
                # PRAGMA foreign_keys действует на каждое соединение отдельно.
                # Значение для нового соединения зависит от сборки SQLite
                # (параметр SQLITE_DEFAULT_FOREIGN_KEYS, обычно 0), поэтому
                # step1_schema.py задаёт режим явно. Тест фиксирует ловушку:
                # включение в другом соединении не меняет режим этого.
                conn.execute("PRAGMA foreign_keys = OFF")
                with closing(sqlite3.connect(db_path)) as other:
                    other.execute("PRAGMA foreign_keys = ON")
                    other_mode = other.execute("PRAGMA foreign_keys").fetchone()[0]
                this_mode = conn.execute("PRAGMA foreign_keys").fetchone()[0]
            self.assertEqual(count, 4)
            self.assertEqual((this_mode, other_mode), (0, 1))

    def test_build_database_refuses_to_overwrite_existing_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "components.db"
            db_path.touch()
            with self.assertRaises(FileExistsError):
                step1_schema.build_database(db_path)

    def test_build_database_keeps_file_created_by_another_process(self) -> None:
        # Гонка двух запусков: проверка «файла нет» уже пройдена, а другой
        # процесс успел создать файл. Резервирование имени должно отказать
        # и оставить чужой файл без изменений.
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "components.db"
            db_path.write_bytes(b"data of another process")
            with mock.patch.object(Path, "exists", return_value=False):
                with self.assertRaises(FileExistsError):
                    step1_schema.build_database(db_path)
            self.assertEqual(db_path.read_bytes(), b"data of another process")

    def test_build_database_failure_removes_only_its_own_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            # Сбой при заполнении: недостроенный файл этого запуска удаляется.
            db_path = Path(tmp) / "components.db"
            broken_seed = Path(tmp) / "broken_seed.sql"
            broken_seed.write_text(
                "INSERT INTO missing_table VALUES (1);", encoding="utf-8"
            )
            with mock.patch.object(step1_schema, "SEED_PATH", broken_seed):
                with self.assertRaises(sqlite3.OperationalError):
                    step1_schema.build_database(db_path)
            self.assertFalse(db_path.exists())
            self.assertTrue(broken_seed.is_file())

            # Пока шла сборка, другой процесс заменил файл по тому же пути.
            # После сбоя чужой файл должен остаться нетронутым.
            other_path = Path(tmp) / "other.db"
            foreign = Path(tmp) / "foreign.db"

            def replace_and_fail(*_args: object, **_kwargs: object) -> None:
                # Чужой файл создаётся рядом и встаёт на место заменой. Оба
                # файла существуют одновременно, поэтому номера файлов (inode)
                # заведомо разные. При удалении и повторном создании ОС может
                # выдать новому файлу прежний номер, и тест стал бы случайным.
                foreign.write_bytes(b"data of another process")
                foreign.replace(other_path)
                raise sqlite3.OperationalError("simulated failure")

            with mock.patch.object(step1_schema.sqlite3, "connect", replace_and_fail):
                with self.assertRaises(sqlite3.OperationalError):
                    step1_schema.build_database(other_path)
            self.assertEqual(other_path.read_bytes(), b"data of another process")


class InjectionDemoTests(unittest.TestCase):
    def setUp(self) -> None:
        self.conn = sqlite3.connect(":memory:")
        demo_unsafe_query.prepare_demo(self.conn)

    def tearDown(self) -> None:
        self.conn.close()

    def test_intentionally_unsafe_query_demonstrates_injection(self) -> None:
        payload = "' OR 1=1 --"
        rows = demo_unsafe_query.unsafe_search(self.conn, payload)
        self.assertEqual(len(rows), 3)

    def test_parameterized_query_treats_payload_as_data(self) -> None:
        payload = "' OR 1=1 --"
        rows = demo_unsafe_query.safe_search(self.conn, payload)
        self.assertEqual(rows, [])


class SecureQueryExampleTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "components.db"
        step1_schema.build_database(self.db_path)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")

    def tearDown(self) -> None:
        self.conn.close()
        self.tmp.cleanup()

    def test_search_uses_literal_substring(self) -> None:
        rows = step2_secure_queries.search_by_name(self.conn, "json")
        self.assertEqual([row["name"] for row in rows], ["json-parser"])

    def test_ordering_rejects_unknown_identifier(self) -> None:
        with self.assertRaises(ValueError):
            step2_secure_queries.list_components(
                self.conn,
                sort_by="name; DROP TABLE components; --",
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
