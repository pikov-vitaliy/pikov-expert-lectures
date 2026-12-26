---
title: "Johnny – агент CodeScoring для командной строки"
type: "glossary"
aliases: ["Johnny"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Johnny – агент CodeScoring для командной строки

## Термин

Johnny CLI – инструмент командной строки CodeScoring.

## Определение

Johnny взаимодействует с платформой CodeScoring. В документации описаны режимы анализа манифестов, образов, архивов, сборок C/C++ и готовых SBOM.

## Проверьте себя

Johnny дал два разных отчёта по одному проекту. В первый раз ему передали готовый SBOM, во второй он наблюдал за сборкой. Почему они расходятся?

> [!success]- Разбор
> Источники разные. Готовый SBOM содержит то, что записал его автор, наблюдение показывает то, что произошло в этой сборке. Запишите вход рядом с каждым отчётом.

## Связанные темы

[[02 Справочник/Глоссарий/CodeScoring|CodeScoring]] · [[02 Справочник/Глоссарий/build scan|Проверка состава во время сборки]] · [[02 Справочник/Глоссарий/eBPF|eBPF]]

Где применяется: [[01 Курс/М12 CodeScoring и подготовка пилота/00 Карта модуля|М12. Как проверить CodeScoring на учебном проекте]] · [[03 Практикум/П31. Пилот CodeScoring make CMake qmake|П31. Пилот CodeScoring: сборка с Make, CMake и qmake]].

## Источники

- [CodeScoring, утилита Johnny](https://docs.codescoring.ru/en/user-guide/agent/index)
- [CodeScoring, команда scan](https://docs.codescoring.ru/en/user-guide/agent/scan)
