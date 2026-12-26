---
title: "Как извлечь динамические записи ELF с помощью LIEF"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, lief, elf, automation, bulk-parsing]
status: ready
updated: 2026-12-26
---

# Как извлечь динамические записи ELF с помощью LIEF

В Python API LIEF можно получить записи динамической таблицы по их типам. При обработке каталога сохраняйте отдельный результат для каждого входа, включая ошибки и ограничения разбора. Недоверенные файлы обрабатывайте в изолированном процессе без прав администратора и доступа к сети.

## Пример для одного файла

Сохраните код как `inspect_elf.py`. Запуск для учебного образца – `python inspect_elf.py ./app`. Перед использованием сопоставьте названия классов со своей версией LIEF.

```python
import json
import sys
import lief

if len(sys.argv) != 2:
    raise SystemExit("Expected one ELF file")
binary = lief.ELF.parse(sys.argv[1])
if binary is None:
    raise SystemExit("ELF parsing failed")

result = {"needed": [], "rpath": [], "runpath": []}
for entry in binary.dynamic_entries:
    if isinstance(entry, lief.ELF.DynamicEntryLibrary):
        result["needed"].append(entry.name)
    elif isinstance(entry, lief.ELF.DynamicEntryRpath):
        result["rpath"].append(entry.rpath)
    elif isinstance(entry, lief.ELF.DynamicEntryRunPath):
        result["runpath"].append(entry.runpath)
print(json.dumps(result, default=repr))
```

## Приёмка результата

Сравните вывод с `readelf -dW` на известном ELF с разделяемой библиотекой. Второй вход – обычный текстовый файл. Ошибка разбора должна завершать проверку этого объекта с ненулевым кодом. Сохраните также предупреждения анализатора и случаи неполного разбора.

Список строк `NEEDED` описывает прямые требования. Для определения конкретных файлов проверьте пути загрузчика и базу пакетов целевой системы.

## Связанные материалы

- Установка и короткая проверка: [[04 Инструменты/ldd readelf LIEF|ldd, readelf и LIEF]]
- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]] · [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]]
- [[06 C C++ legacy/ldd readelf objdump|Когда применять readelf, objdump и ldd]] · [[06 C C++ legacy/динамическая линковка|Как установить версию динамической библиотеки]] · [[06 C C++ legacy/статическая линковка|Как проверить включение кода из статического архива]] · [[06 C C++ legacy/build logs как аудиторский артефакт|Что подтверждает журнал сборки]] · [[06 C C++ legacy/ELF и разделы dynamic|Динамические записи ELF и поиск библиотек]] · [[06 C C++ legacy/stripped binaries|Как исследовать ELF после удаления символов]] · [[06 C C++ legacy/hash-based identification|Что подтверждает хеш файла]]

## Источники

- [LIEF, API ELF для Python](https://lief.re/doc/stable/formats/elf/python.html)
- [GNU Binutils, readelf](https://sourceware.org/binutils/docs/binutils/readelf.html)
- [Linux man-pages, ld.so(8)](https://man7.org/linux/man-pages/man8/ld.so.8.html)
