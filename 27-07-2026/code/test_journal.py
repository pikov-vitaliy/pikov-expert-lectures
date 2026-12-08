"""Тесты журнала учёта МНИ.

Два вида тестов и разница между ними – главная мысль пятой пары:

  * ФУНКЦИОНАЛЬНЫЕ тесты проверяют функциональные возможности по требованиям:
    запись создаётся, поиск находит по фамилии, повторный номер отклоняется.
  * РЕГРЕССИОННЫЕ ТЕСТЫ БЕЗОПАСНОСТИ повторяют проверку исправленного дефекта
    после каждого изменения программы. Регрессионной проверку делает именно
    повтор, а не ожидаемый результат: test_login_accepts_correct_token ждёт
    успешного входа. Другие пути к тому же дефекту тест не закрывает.

Процесс ГОСТ Р 56939-2024 выбирают по цели проверки: функциональная
возможность – 5.18 (сценарии, п. 5.18.3.1); SQL-инъекция и «..» в имени файла
имитируют действия нарушителя – 5.19.2.4; Д1 и Д2 – проверки реализации
системы управления секретами (примечание к 5.19.2.1). Плана и отчётов
(5.18.2.1, 5.18.2.2) и регламента (5.19.2.2) тесты не заменяют.

Запуск без установки чего-либо (unittest входит в стандартную библиотеку):
    py -m unittest -v test_journal.py

Запуск через pytest, если он установлен (pytest понимает unittest-классы):
    py -m pytest -v test_journal.py
"""

from __future__ import annotations

import logging
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import step3_fixed
from step2_class import Journal, Medium, ValidationError

# Тестовое значение, а не секрет: оно не даёт доступа ни к чему и существует
# только внутри этого файла. Анализатор безопасности об этом знать не может,
# поэтому исключение оформляется явно – с указанием конкретного правила.
#
# Так и выглядит правильная работа с находками SAST: не «отключить проверку»,
# а точечно обосновать каждый случай прямо в коде. Исключение без указания
# правила (просто `# nosec`) глушит вообще всё в строке – так делать нельзя.
TEST_TOKEN = "test-token-do-not-use-in-production"  # nosec B105

# Ожидаемое содержимое отчёта export_report: по строке на запись, поля через
# табуляцию, кодировка UTF-8. Порядок строк тест не проверяет.
EXPECTED_REPORT_LINES = [
    "МНИ-001\tUSB-флеш\tОткрыто\tИванова А. П.",
    "МНИ-002\tHDD\tОткрыто\tПетров С. И.",
    "МНИ-003\tSSD\tКонфиденциально\tСидорова М. К.",
    "МНИ-004\tUSB-флеш\tКонфиденциально\tКузнецов Д. А.",
]


# ---------------------------------------------------------------------------
# Функциональные тесты: возможности журнала и правила учёта
# ---------------------------------------------------------------------------
class TestMediumValidation(unittest.TestCase):
    """Проверка правил учёта при создании записи."""

    def test_correct_record_is_created(self) -> None:
        medium = Medium("МНИ-001", "USB-флеш", "ДСП", "Иванова А. П.")
        self.assertEqual(medium.inv, "МНИ-001")
        self.assertEqual(medium.label, "ДСП")

    def test_bad_inventory_number_is_rejected(self) -> None:
        """Номер – строго «МНИ-» и три цифры 0–9, без лишних символов.

        Среди проверок – завершающий перевод строки и цифры другой
        письменности: match() с якорем «$» и класс \\d пропускали их.
        """
        for inv in ("XYZ-999", "МНИ-001\n", "МНИ-٠٠١", "МНИ-0001"):
            with self.subTest(inv=inv):
                with self.assertRaises(ValidationError):
                    Medium(inv, "USB-флеш", "ДСП", "Иванова А. П.")

    def test_kind_outside_reference_is_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            Medium("МНИ-001", "Дискета", "ДСП", "Иванова А. П.")

    def test_label_outside_reference_is_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            Medium("МНИ-001", "SSD", "Совершенно секретно", "Иванова А. П.")

    def test_record_is_immutable(self) -> None:
        """frozen=True: обычное присваивание полю готовой записи запрещено."""
        medium = Medium("МНИ-001", "USB-флеш", "ДСП", "Иванова А. П.")
        with self.assertRaises(Exception):
            medium.label = "Открыто"  # type: ignore[misc]


class TestJournal(unittest.TestCase):
    """Проверка поведения журнала."""

    def setUp(self) -> None:
        self.journal = Journal()
        self.journal.add(Medium("МНИ-001", "USB-флеш", "ДСП", "Иванова А. П."))
        self.journal.add(Medium("МНИ-002", "HDD", "Открыто", "Петров С. И."))

    def test_length(self) -> None:
        self.assertEqual(len(self.journal), 2)

    def test_duplicate_inventory_number_is_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            self.journal.add(Medium("МНИ-001", "SSD", "Открыто", "Петров С. И."))

    def test_find_by_owner(self) -> None:
        found = self.journal.find("Иванова")
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0].inv, "МНИ-001")

    def test_find_is_case_insensitive(self) -> None:
        self.assertEqual(len(self.journal.find("иванова")), 1)

    def test_all_returns_a_copy(self) -> None:
        """Наружу отдаётся копия: внешний код не может испортить журнал."""
        snapshot = self.journal.all()
        snapshot.clear()
        self.assertEqual(len(self.journal), 2)


# ---------------------------------------------------------------------------
# Регрессионные тесты безопасности: повторная проверка исправленных дефектов
# ---------------------------------------------------------------------------
class TestSecurityRegressions(unittest.TestCase):
    """Каждый тест закрывает конкретный дефект из step3_defect.py.

    Проверяемый модуль вынесен в атрибут `module`. Здесь он равен эталону
    step3_fixed – эти тесты показывают, как выглядит зелёный результат.
    Файл test_student.py наследует этот же класс и подменяет `module`
    на ваш step3_student.py, ничего не переписывая.
    """

    module = step3_fixed

    def setUp(self) -> None:
        # patch.dict после каждого теста возвращает окружение процесса в прежнее
        # состояние – и значение переменной, и её отсутствие. Тесты, которые
        # меняют или удаляют переменную, не влияют на следующие наборы тестов.
        environment = mock.patch.dict(
            os.environ, {"MEDIA_JOURNAL_ADMIN_TOKEN": TEST_TOKEN}
        )
        environment.start()
        self.addCleanup(environment.stop)
        self.connection = self.module.connect()

        # Выгрузка во время тестов идёт во временный каталог, а не в code/export.
        # Каталог выгрузки вложен на два уровня: даже если проверка пути
        # в проверяемом файле ещё не исправлена, «..\..» из тестов Д4
        # не выйдет за пределы временного каталога.
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.sandbox = Path(temp.name).resolve()
        (self.sandbox / "a" / "b").mkdir(parents=True)
        self.addCleanup(setattr, self.module, "EXPORT_DIR", self.module.EXPORT_DIR)
        self.module.EXPORT_DIR = self.sandbox / "a" / "b" / "export"

    def tearDown(self) -> None:
        self.connection.close()

    def test_d3_sql_injection_does_not_leak_confidential(self) -> None:
        """Д3 / CWE-89: строка атаки передаётся как данные, а не как SQL-код."""
        payload = "%' OR label LIKE '%"
        rows = self.module.find_public(self.connection, payload)
        leaked = [row for row in rows if row[2] == "Конфиденциально"]
        self.assertEqual(leaked, [], "Утекли записи с грифом «Конфиденциально»")

    def test_d3_public_search_never_returns_confidential(self) -> None:
        """Д3: инвариант функции – при ЛЮБОМ вводе только гриф «Открыто».

        Вторая половина теста – обратная сторона того же исправления:
        фамилия с апострофом ищется как обычный текст. Вырезание кавычек
        из ввода вместо параметризованного запроса эту проверку не пройдёт.
        """
        for payload in ("", "'", "' OR 1=1 --", "%", "_", "Сидорова", "МНИ-003"):
            with self.subTest(payload=payload):
                rows = self.module.find_public(self.connection, payload)
                labels = {row[2] for row in rows}
                self.assertTrue(labels <= {"Открыто"}, f"Вернулись грифы: {labels}")

        self.connection.execute(
            "INSERT INTO media (inv, kind, label, owner) VALUES (?, ?, ?, ?)",
            ("МНИ-005", "HDD", "Открыто", "О'Нил Д. А."),
        )
        rows = self.module.find_public(self.connection, "О'Нил")
        self.assertEqual(
            [row[0] for row in rows], ["МНИ-005"], "Фамилия с апострофом не находится"
        )

    def test_d4_path_traversal_is_rejected(self) -> None:
        """Д4 / CWE-22: имя файла, выводящее за каталог выгрузки, отклоняется.

        Последняя нагрузка – абсолютный путь без «..». Проверка текста
        на «..» его пропустит, проверка итогового пути – нет.
        """
        outside = self.sandbox / "a" / "absolute.txt"
        for payload in (
            "../секрет.txt",
            "../../секрет.txt",
            "..\\..\\секрет.txt",
            "подкаталог/../../секрет.txt",
            str(outside),
        ):
            with self.subTest(payload=payload):
                with self.assertRaises(ValueError):
                    self.module.export_report(self.connection, payload)
        self.assertFalse(outside.exists(), "Файл записан за пределами каталога выгрузки")

    def test_d4_normal_filename_stays_inside_export_dir(self) -> None:
        """Д4: обычное имя файла работает – отчёт записан внутри каталога выгрузки.

        Проверяется сам файл и его содержимое, а не только возвращённый путь:
        функция, которая вычисляет правильный путь и ничего не записывает,
        этот тест не пройдёт.
        """
        path = self.module.export_report(self.connection, "report.txt")
        self.assertTrue(
            path.is_relative_to(self.module.EXPORT_DIR.resolve()),
            f"Отчёт вне каталога выгрузки: {path}",
        )
        self.assertTrue(path.is_file(), "Файл отчёта не создан")
        lines = path.read_text(encoding="utf-8").splitlines()
        self.assertEqual(sorted(lines), sorted(EXPECTED_REPORT_LINES))

    def test_d1_token_is_not_hardcoded(self) -> None:
        """Д1 / CWE-798: токен берётся только из окружения.

        Значение приходит из окружения; без переменной окружения функция
        останавливает программу исключением RuntimeError, а не подставляет
        значение по умолчанию; учебного токена из образца в исходном тексте нет.
        """
        get_admin_token = self.module.get_admin_token
        os.environ["MEDIA_JOURNAL_ADMIN_TOKEN"] = "another-token"  # nosec B105
        self.assertEqual(get_admin_token(), "another-token")

        del os.environ["MEDIA_JOURNAL_ADMIN_TOKEN"]
        with self.assertRaises(RuntimeError):
            get_admin_token()

        source = Path(self.module.__file__).read_text(encoding="utf-8")
        self.assertNotIn("s3cr3t-admin", source, "В исходном тексте остался токен из образца")

    def test_d2_token_is_not_written_to_log(self) -> None:
        """Д2 / CWE-532: в журнале нет ни токена, ни чего-либо от него производного.

        Проверять только полное совпадение недостаточно. Утечка длины отсекает
        большую часть пространства перебора, а два известных символа с каждого
        конца – почти всё остальное. Поэтому тест запрещает и префикс,
        и суффикс, и длину.
        """
        with self.assertLogs(level=logging.INFO) as captured:
            self.module.login("ivanova", TEST_TOKEN)
        log_text = "\n".join(captured.output)

        self.assertNotIn(TEST_TOKEN, log_text, "Токен целиком попал в журнал")
        self.assertIn("***", log_text, "Ожидалась заглушка вместо токена")

        for size in (2, 3, 4, 6):
            with self.subTest(fragment=f"префикс {size}"):
                self.assertNotIn(TEST_TOKEN[:size], log_text)
            with self.subTest(fragment=f"суффикс {size}"):
                self.assertNotIn(TEST_TOKEN[-size:], log_text)

        self.assertNotIn(str(len(TEST_TOKEN)), log_text, "В журнал утекла длина токена")

    def test_d2_mask_reveals_nothing_about_the_secret(self) -> None:
        """Д2: маска обязана быть одинаковой для любых разных секретов."""
        first = self.module.mask("short")
        second = self.module.mask("a-much-longer-secret-value-here")
        self.assertEqual(first, second, "Маска зависит от секрета – это утечка")
        self.assertNotIn("5", first, "В маске видна длина")

    def test_login_rejects_wrong_token(self) -> None:
        """Проверка входа: чужой токен не подходит."""
        self.assertFalse(self.module.login("ivanova", "wrong-token"))

    def test_login_accepts_correct_token(self) -> None:
        self.assertTrue(self.module.login("ivanova", TEST_TOKEN))


if __name__ == "__main__":
    unittest.main(verbosity=2)
