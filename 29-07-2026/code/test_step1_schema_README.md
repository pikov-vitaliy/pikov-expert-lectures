# Тесты функции build_database

`test_step1_schema.py` проверяет функцию `build_database` из [step1_schema.py](step1_schema.py). Тесты написаны для pytest из `requirements-dev.txt` и в архив для слушателя не входят. Проверки атомарного резервирования имени и удаления только своего файла находятся в `test_examples.py`.

## Что делает build_database

- создаёт новый файл БД; имя резервируется атомарно, поэтому существующий файл не перезаписывается, а функция завершается `FileExistsError`;
- при необходимости создаёт родительские каталоги;
- в своём соединении включает `PRAGMA foreign_keys = ON` и `PRAGMA trusted_schema = OFF`;
- выполняет `schema.sql` и `seed.sql`;
- при ошибке удаляет только файл, созданный этим запуском. Проверка «это мой файл» и удаление – две отдельные операции ОС, поэтому гарантия действует, если каталог принадлежит пользователю и посторонние процессы не меняют его содержимое. Два обычных запуска с одним именем разводит атомарное резервирование: второй завершается `FileExistsError` и ничего не удаляет.

## Тесты

1. `test_build_database_creates_new_db` – файл создан, обе таблицы и четыре записи из `seed.sql` на месте.
2. `test_build_database_raises_error_if_exists` – для существующего пути возникает `FileExistsError` с путём в сообщении.
3. `test_build_database_creates_parent_dirs` – недостающие каталоги создаются.
4. `test_build_database_cleanup_on_error` – после сбоя чтения SQL-файла недостроенная БД удаляется.
5. `test_build_database_with_string_path` – путь можно передать строкой.
6. `test_build_database_schema_structure` – в таблицах есть все ожидаемые столбцы.
7. `test_build_database_foreign_key_constraint` – при включённых внешних ключах событие аудита без компонента не сохраняется.

## Настройки соединения

`foreign_keys` и `trusted_schema` относятся к соединению. Явно задайте `PRAGMA foreign_keys = ON` и `PRAGMA trusted_schema = OFF`; фактические значения можно прочитать одноимёнными PRAGMA. Внешние ключи проверяются только в том соединении, где они включены.

## Запуск

Из папки `code`.

Windows (PowerShell):

```powershell
py -m pytest -q test_step1_schema.py
```

macOS:

```zsh
python3 -m pytest -q test_step1_schema.py
```
