---
title: "pkg-config – параметры сборки библиотек из файлов .pc"
type: "glossary"
aliases: ["pkg-config"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# pkg-config – параметры сборки библиотек из файлов .pc

## Термин

pkg-config – средство получения параметров сборки библиотек.

## Определение

Инструмент сообщает параметры компиляции и компоновки на основе метаданных библиотек в файлах `.pc`.

Подробнее: [[06 C C++ legacy/pkg-config и файлы pc|pkg-config и файлы .pc]].

## Проверьте себя

`pkg-config --libs openssl` выдал `-lssl -lcrypto`. Доказывает ли это, что программа собрана с OpenSSL?

> [!success]- Разбор
> Нет, это параметры, которые инструмент предлагает. Найдите их в журнале фактической сборки. Параметры компилятора покажет ключ `--cflags`.

## Связанные темы

[[02 Справочник/Глоссарий/CMake|CMake]] · [[02 Справочник/Глоссарий/qmake|qmake]] · [[02 Справочник/Глоссарий/linking|Компоновка]]

Где применяется: [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]] · [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]].

## Источники

- [freedesktop.org, pkg-config](https://wiki.freedesktop.org/Software/pkg-config/)
- [Debian, pkg-config(1)](https://manpages.debian.org/bookworm/pkgconf/pkg-config.1.en.html)
