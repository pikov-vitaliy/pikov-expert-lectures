---
title: "CMake – система управления сборкой"
type: "glossary"
aliases: ["CMake"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# CMake – система управления сборкой

## Термин

CMake – система управления сборкой.

## Определение

CMake описывает проект через цели и их свойства и создаёт файлы для выбранной системы сборки. Вызов `target_link_libraries` задаёт связи цели с библиотеками и другими целями.

Подробнее: [[04 Инструменты/CMake|CMake на практике]].

## Проверьте себя

В проекте есть `target_link_libraries(app PRIVATE zlib)`. Доказывает ли `PRIVATE`, что zlib не попадёт в поставку?

> [!success]- Разбор
> Нет. `PRIVATE` ограничивает передачу требований сборки другим целям. Вошла ли библиотека в файл и как её распространяют, покажут команда компоновки и состав поставки.

## Связанные темы

[[02 Справочник/Глоссарий/linking|Компоновка]] · [[02 Справочник/Глоссарий/build scan|Проверка состава во время сборки]] · [[02 Справочник/Глоссарий/pkg-config|pkg-config]]

Где применяется: [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]] · [[03 Практикум/П20. CMake dependency graph|П20. Что показывает граф CMake]].

## Источники

- [CMake buildsystem manual](https://cmake.org/cmake/help/latest/manual/cmake-buildsystem.7.html)
- [CMake, target_link_libraries](https://cmake.org/cmake/help/latest/command/target_link_libraries.html)
