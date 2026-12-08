# Материалы занятия – macOS

Курс «Специалист по процессам разработки безопасного программного обеспечения».

Тема модуля: **история и классификация языков, shift-left, компоненты программного стека и безопасная работа с SQL на примере реестра компонентов.**

Эта инструкция – версия `ЧИТАТЬ-ПЕРВЫМ.md` для **macOS**. Если вы на Windows, откройте `ЧИТАТЬ-ПЕРВЫМ.md`: команды для Windows другие.

## С чего начать

Если комплект нужен для ПЗ по процессу № 19 (нефункциональное тестирование), откройте задание на странице https://p19.pikov.expert/#practice. На этом ПЗ учебный реестр из комплекта – объект проверки, а самостоятельный практикум к нему не относится. Задание есть только на этой странице, в архиве его нет. Если в аудитории может не оказаться сети, до занятия сохраните страницу в PDF через печать браузера, перед печатью включив светлую тему кнопкой ☾/☀, и держите распакованный архив на своём компьютере. Скачанный `materials.zip` не удаляйте, держите его рядом с распакованной папкой: на первой паре ПЗ вычисляют SHA-256 именно этого файла.

Порядок самостоятельного практикума SQL:

1. Откройте в браузере `index.html` с основной лекцией.
2. Прочитайте `materials/konspekt.md` – текстовый конспект двух теоретических блоков.
3. Работайте по `materials/praktikum.md` – самостоятельный практикум из трёх последовательных блоков. Команды в нём написаны для PowerShell; их варианты для zsh собраны ниже, в разделе «Команды практикума в zsh».
4. Перейдите в `code/` и выполняйте команды только в указанном порядке.
5. В самостоятельной части изменяйте только `code/step3_student.py`.

## Что требуется

- macOS с терминалом (Терминал.app, iTerm2 или другой; оболочка по умолчанию – zsh);
- Python 3.11 или новее;
- встроенный модуль Python `sqlite3`;
- SQLite с поддержкой таблиц `STRICT`;
- текстовый редактор или IDE.

Сторонние пакеты и доступ в интернет для выполнения практикума не нужны. Интернет требуется только для перехода к внешним нормативным и методическим источникам.

## Проверьте окружение

Откройте Терминал и выполните:

```zsh
python3 --version
python3 -c "import sqlite3; print(sqlite3.sqlite_version)"
```

Первая команда должна показать Python 3.11 или новее. Вторая печатает версию встроенного SQLite, например `3.45.3`; нужна версия 3.37.0 или новее. Сравнивайте числа по частям: у `3.45.3` вторая часть – 45, это больше 37, версия подходит; у `3.35.5` вторая часть – 35, это меньше 37, версия не подходит. На версии ниже 3.37.0 таблицы `STRICT` не создаются, поэтому `step1_schema.py` заранее проверяет среду, печатает «Не получится создать учебную БД: среда устарела.» с найденными версиями Python и SQLite и завершается с кодом 1. Решение – установить Python 3.11 или новее: вместе с ним обновится и встроенный SQLite. После установки снова выполните вторую команду и убедитесь, что версия SQLite не ниже 3.37.0. Ошибка `near "STRICT": syntax error` появляется, если выполнить `schema.sql` на старом SQLite напрямую, минуя `step1_schema.py`.

> **Не используйте встроенный Python macOS.**
> Команда `/usr/bin/python3` обычно указывает на устаревшую версию. Проверьте, какой именно Python запускается:
>
> ```zsh
> which python3
> ```
>
> Если путь `/usr/bin/python3` – установите свежий Python одним из способов ниже.

## Если Python ещё не установлен

### Способ 1: официальный установщик

1. Скачайте установщик с [https://www.python.org/downloads/](https://www.python.org/downloads/) – нужна версия 3.11 или новее.
2. Запустите `.pkg`-файл и следуйте инструкциям установщика.
3. Закройте и снова откройте Терминал, затем проверьте:

```zsh
which python3
python3 --version
```

Путь не должен быть `/usr/bin/python3`, версия – не ниже 3.11.

### Способ 2: Homebrew

Если у вас установлен [Homebrew](https://brew.sh/), поставьте Python и закрепите в сессии Терминала один и тот же интерпретатор:

```zsh
brew install python@3.12
PYTHON="$(brew --prefix python@3.12)/bin/python3.12"
"$PYTHON" --version
"$PYTHON" -c "import sqlite3; print(sqlite3.sqlite_version)"
alias python3="$PYTHON"
```

Первые две проверки относятся именно к Python из Homebrew, а не к первому `python3` в `PATH`. Последняя строка направляет команду `python3` в этой сессии на тот же интерпретатор, поэтому все команды ниже можно выполнять как написано. В новом окне Терминала повторите строки с `PYTHON=` и `alias`.

## Быстрый старт (macOS)

Из корня комплекта откройте Терминал и выполните:

```zsh
cd code
python3 ./step1_schema.py
python3 ./demo_unsafe_query.py
python3 ./step2_secure_queries.py
python3 -m unittest -v test_student.py
```

После первого тестового прогона откройте `step3_student.py`, реализуйте требуемые операции и повторяйте:

```zsh
python3 -m unittest -v test_student.py
```

Подробный порядок, вопросы и контрольные точки приведены в `materials/praktikum.md`.

## Как увидеть разницу между красным и зелёным прогоном

По умолчанию `test_student.py` проверяет ваш рабочий файл `step3_student.py`.
Решение `step3_student_solution.py` и шаблон с подсказками
`step3_student_template.py`, где готовое решение закомментировано, входят в
комплект для самопроверки. Открывайте их только **после выполнения заданий**:
сначала сохраните исходный RED, реализуйте функции и зафиксируйте собственный
результат.

В комплекте есть два дополнительных файла, которые можно подключить к тем же
тестам, не изменяя `test_student.py`:

| Файл | Назначение |
|---|---|
| `step3_student.py` | Ваш рабочий файл (красный до выполнения, зелёный после) |
| `step3_student_template.py` | Заглушки и закомментированное готовое решение; открывать только после выполнения заданий |
| `step3_student_solution.py` | Готовое решение (всегда зелёное) |

Тесты умеют переключаться между модулями через переменную окружения
`REGISTRY_MODULE`. Это штатный механизм, встроенный в `test_student.py`, –
менять сам файл тестов не нужно.

### macOS (zsh)

```zsh
# Прогнать тесты против готового решения (должен быть зелёный):
REGISTRY_MODULE=step3_student_solution python3 -m unittest -v test_student.py

# Вернуться к своему рабочему файлу – переменная действует только
# на один запуск, сбрасывать не нужно.

# Или задать на всю сессию (не забудьте сбросить потом):
export REGISTRY_MODULE=step3_student_solution
python3 -m unittest -v test_student.py
unset REGISTRY_MODULE
```

> **Сбросьте `REGISTRY_MODULE` после проверки эталона.**
> Если вы использовали `export`, переменная останется в сессии.
> Проверьте: `echo $REGISTRY_MODULE` – если вывод не пустой,
> сбросьте: `unset REGISTRY_MODULE`.

## Команды практикума в zsh

Ниже те же шаги, что в `materials/praktikum.md`, но для zsh. Все команды выполняются в папке `code`. Вопросы, таблицы и контрольные точки берите из практикума.

Подготовка рабочего места:

```zsh
cd code
python3 --version
python3 -c "import sqlite3; print(sqlite3.sqlite_version)"
ls ./schema.sql ./seed.sql ./step1_schema.py ./demo_unsafe_query.py ./step2_secure_queries.py ./step3_student.py ./test_student.py
```

Шаг 1.1 – прочитать SQL-файлы:

```zsh
cat ./schema.sql
cat ./seed.sql
```

Шаг 1.2 – создать базу:

```zsh
python3 ./step1_schema.py
```

Если `components.db` уже существует, создайте новую базу и дальше работайте с ней:

```zsh
python3 ./step1_schema.py components-02.db
python3 ./step2_secure_queries.py --db components-02.db
```

Во всех следующих опытах с `step2_secure_queries.py` указывайте `--db components-02.db` вместо `--db components.db`: без этого параметра программа откроет старый `components.db`.

Шаги 2.1 и 2.2 – демонстрация CWE-89:

```zsh
cat ./demo_unsafe_query.py
python3 ./demo_unsafe_query.py
```

Шаг 2.3 – безопасные операции:

```zsh
cat ./step2_secure_queries.py
python3 ./step2_secure_queries.py --db components.db
```

Шаг 2.4 – безопасные эксперименты:

```zsh
python3 ./step2_secure_queries.py --db components.db --term json --sort license_spdx
python3 ./step2_secure_queries.py --db components.db --term json --sort name
python3 ./step2_secure_queries.py --db components.db --term "' OR 1=1 --" --sort name
python3 ./step2_secure_queries.py --db components.db --term "%" --sort name
```

Шаги 3.1–3.4 – тесты и контракт:

```zsh
python3 -m unittest -v test_student.py
cat ./step3_student.py
cat ./test_student.py
python3 -m unittest -v test_student.AddComponentTests
python3 -m unittest -v test_student.SearchTests
python3 -m unittest -v test_student.OrderingTests
python3 -m unittest -v test_student.TransactionTests
python3 -m unittest -v test_student.LeastPrivilegeTests
python3 -m unittest -v test_student.py
```

Шаг 3.5 – границы изменений (если каталог находится под Git):

```zsh
git diff -- ./step3_student.py
git status --short
```

## Важные предупреждения

> **`demo_unsafe_query.py` намеренно уязвим.**
> Файл нужен только для локальной демонстрации CWE-89 на фиксированной строке и базе в памяти. Не копируйте функцию небезопасного поиска в рабочий код и не подключайте демонстрацию к реальным данным.

> **Не меняйте критерии приёмки.**
> В самостоятельной части редактируйте только `step3_student.py`. Не изменяйте `test_student.py`, `schema.sql` и `seed.sql`, иначе зелёный результат не будет независимым свидетельством.

> **Повторный запуск шага 1.**
> `step1_schema.py` не перезаписывает существующую базу. Если `components.db` уже создана, укажите новое имя и дальше работайте с новой базой:
>
> ```zsh
> python3 ./step1_schema.py components-02.db
> python3 ./step2_secure_queries.py --db components-02.db
> ```
>
> Во всех следующих опытах с `step2_secure_queries.py` указывайте `--db components-02.db`: без этого параметра программа откроет старый `components.db`.

> **Учебный реестр не заменяет промышленную SCA/SBOM-систему.**
> Практикум показывает ограничения целостности, безопасные запросы, транзакции, аудит и минимальные полномочия. Он не выполняет автоматическое обнаружение зависимостей, проверку происхождения, поиск уязвимостей или лицензионное заключение.

## Если что-то пошло не так (macOS)

### `python3: command not found`

Python 3 не установлен или не добавлен в `PATH`. Установите Python по инструкции выше.

### `Не получится создать учебную БД: среда устарела.`

Так `step1_schema.py` сообщает, что версия Python ниже 3.11 или подключённый SQLite не знает таблиц `STRICT` (нужен SQLite 3.37.0 или новее). Проверьте:

```zsh
python3 --version
python3 -c "import sqlite3; print(sqlite3.sqlite_version)"
```

Если вторая команда печатает версию ниже 3.37.0 – установите Python 3.11+ и повторите проверку. Ошибка `sqlite3.OperationalError: near "STRICT": syntax error` возникает, если выполнить `schema.sql` на старом SQLite напрямую.

### `NotImplementedError` при первом прогоне `test_student.py`

Это ожидаемая стартовая точка RED: функции ещё не реализованы. Норма для первого запуска на macOS – `Ran 15 tests` и `FAILED (errors=16)`. Ошибок на одну больше, чем тестов: `test_read_only_connection_handles_uri_reserved_path_characters` проверяет два имени файла, с `#` и с `?`, и каждое даёт свою ошибку. Windows не допускает `?` в имени файла, поэтому там проверяется одно имя и ошибок 15.

---

## Маршрут практикума

Практикум рассчитан на самостоятельную работу.

| Блок | Результат |
| ---- | --------- |
| Теория: разделы 02–10 страницы и `konspekt.md` | классификация языков, карта связанных рисков, модель архитектуры и угроз реестра |
| Практика 1, 90 минут | созданная база и анализ ограничений схемы |
| Практика 2, 90 минут | объяснение CWE-89 и безопасных запросов |
| Практика 3, 90 минут | самостоятельная реализация с зелёными тестами |

ПЗ по проверке безопасности приложения и нефункциональному тестированию (процесс № 19) ведётся по разделу «Практическое занятие: нефункциональное тестирование учебного приложения» на странице https://p19.pikov.expert/#practice. Объект проверки – учебный реестр из этого комплекта.

ПЗ по созданию программ на Assembler, Python, Delphi и C# в рамках РБПО ведётся по материалам https://secure-lifecycle.pikov.expert/, этот комплект на нём не используется. Основная практика там – на Python. На Assembler, Delphi (Free Pascal) и C# – короткие задания из подраздела «Практика: три языка – найти дефект, исправить, запустить» (https://secure-lifecycle.pikov.expert/#langs-practice).

## Вопрос дня

> Как сделать так, чтобы реестр компонентов не только хранил данные, но и сохранял их целостность, отделял данные от команд и оставлял проверяемые свидетельства безопасной разработки?

Запишите ответ до начала работы и вернитесь к нему после полного прогона `test_student.py`.

## Основные источники

- [ГОСТ Р 56939-2024 – официальная карточка Росстандарта](https://protect.gost.ru/gost/details/f3818925-a96f-4f55-96e9-46b44720ee64)
- [NIST SP 800-218 – SSDF Version 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)
- [MITRE CWE-89 – SQL Injection](https://cwe.mitre.org/data/definitions/89.html)
- [OWASP SQL Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html)
- [Python documentation – `sqlite3`](https://docs.python.org/3/library/sqlite3.html)
- [SQLite – Foreign Key Support](https://www.sqlite.org/foreignkeys.html)
- [SQLite – URI Filenames and read-only mode](https://www.sqlite.org/uri.html)

Онлайн-версия: **https://secure-sql.pikov.expert/**

Преподаватель: Пиков Виталий Александрович.
