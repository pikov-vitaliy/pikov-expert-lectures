---
title: "pkg-config"
type: tool
tool: "pkg-config"
category: cpp-build
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# pkg-config

## Сведения из файлов .pc

pkg-config читает описания библиотек из файлов `.pc` и возвращает версию, параметры компиляции и компоновки. Поля `Requires.private` и `Libs.private` особенно полезны при разборе статической компоновки.

## Установка

В Debian 12 программа ставится пакетом `pkg-config`, файл `zlib.pc` входит в `zlib1g-dev`. Сеть нужна только для установки.

```bash
sudo apt install pkg-config zlib1g-dev
pkg-config --version
```

## Учебная проверка

Вход – файл `zlib.pc`, который поставил пакет `zlib1g-dev`. Сравните результаты:

```bash
pkg-config --variable=pcfiledir zlib
pkg-config --modversion zlib
pkg-config --cflags --libs zlib
pkg-config --static --libs zlib
dpkg-query -W zlib1g-dev
```

Первая команда показывает каталог, из которого взят файл описания. Проверьте, совпадает ли версия из него с версией пакета.

## Что должно получиться

В Debian 12 каталог – `/usr/lib/x86_64-linux-gnu/pkgconfig` (на x86-64), версия – 1.2.13. У пакета номер длиннее, `1:1.2.13.dfsg-1+deb12u1`: в нём есть ревизия дистрибутива, а `zlib.pc` о ней не знает. Поэтому для поиска исправлений Debian нужна версия пакета.

Обе команды с `--libs` печатают `-lz`, со `--static` разницы здесь нет. Если выведено сообщение, что пакет `zlib` не найден, не установлены файлы для разработки или путь поиска указывает на другую систему. Полный разбор файла описания – в заметке [[06 C C++ legacy/pkg-config и файлы pc|Как читать сведения pkg-config]].

## Границы вывода

Параметр `--static` меняет набор возвращаемых флагов. Он не подтверждает, что компоновщик выбрал статический архив. Для кросс-компиляции проверьте пути поиска файлов целевой системы и фактическую команду компоновщика.

## Связанные темы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[П19. C C++ make build inventory]]
- [[П22. ELF dynamic dependencies]]
- [[П24. PURL нормализация и private qualifiers]]
- [[04 Инструменты/CMake]]
- [[04 Инструменты/qmake]]
- [[04 Инструменты/ldd readelf LIEF]]

## Источники

- <https://manpages.debian.org/testing/pkg-config/pkg-config.1.en.html>
