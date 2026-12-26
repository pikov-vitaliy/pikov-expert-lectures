---
title: "Как интерпретировать символы и отладочные данные"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, debug, symbols, dwarf, buildid, evidence]
status: ready
updated: 2026-12-26
---

# Как интерпретировать символы и отладочные данные

Таблицы символов, отладочные секции DWARF и строковые данные отвечают на разные вопросы. Одно и то же имя функции может встречаться в нескольких реализациях, а путь сборки может сохранять название старой версии.

## Отделите импорт от определения

```bash
nm -D --undefined-only ./service
nm -D --defined-only ./service
readelf -n ./service
readelf --debug-dump=info ./service
strings -a ./service | grep -i openssl
```

Строка `U SSL_CTX_new` в выводе `nm` означает неопределённый в этом объекте символ. При `--defined-only` такую строку приводить как результат нельзя. Вызов `nm -D` обращается к динамическим символам. Для обычной таблицы используйте `nm` без `-D`.

## Как уточнить версию

Сведения о каталоге компиляции и строка версии дают кандидатов. Сопоставьте их с исходной ревизией, записью о пакете и картой компоновки. Для раздельных отладочных файлов проверьте связь с выпуском, например по идентификатору сборки GNU.

Если удалось доказать только имя, укажите, чем оно подтверждено и почему версия неизвестна. Не передавайте сырые отладочные пути в открытом отчёте. Они могут раскрывать структуру рабочих каталогов.

## Связанные материалы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]] · [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]]
- [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]] · [[03 Практикум/П23. Статическая линковка как слепая зона|П23. Как доказать включение кода из статического архива]]
- [[05 Нормативка/CycloneDX ECMA-424|CycloneDX, ECMA-424]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]]
- [[06 C C++ legacy/stripped binaries|Как исследовать ELF после удаления символов]] · [[06 C C++ legacy/SBOM evidence occurrences|Где обнаружен компонент и как установлена его версия]] · [[06 C C++ legacy/hash-based identification|Что подтверждает хеш файла]] · [[06 C C++ legacy/ldd readelf objdump|Когда применять readelf, objdump и ldd]]

## Источники

- [GNU Binutils, nm](https://sourceware.org/binutils/docs/binutils/nm.html)
- [GNU Binutils, readelf](https://sourceware.org/binutils/docs/binutils/readelf.html)
- [GDB, Separate Debug Files](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Separate-Debug-Files.html)
- [GNU Binutils, strings](https://sourceware.org/binutils/docs/binutils/strings.html)
- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
