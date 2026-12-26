---
title: "Dependency-Track – учёт компонентов и уязвимостей по проектам"
type: "glossary"
aliases: ["Dependency-Track", "OWASP Dependency-Track"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Dependency-Track – учёт компонентов и уязвимостей по проектам

## Термин

OWASP Dependency-Track – платформа анализа компонентов.

## Определение

Dependency-Track обрабатывает перечни CycloneDX, отслеживает компоненты в проектах, уязвимости и нарушения политик.

Новые установки ставят на ветку 5: поддержка ветки 4 прекращена в декабре 2026 года.

Для загрузки SBOM документация веток 4.x и 5.x называет только CycloneDX. В документации v4.14 SPDX упоминается как источник идентификаторов лицензий. Документ SPDX сначала преобразуйте в CycloneDX и проверьте, что потерялось.

Подробнее: [[04 Инструменты/OWASP Dependency-Track|Dependency-Track на практике]].

## Проверьте себя

Поставщик прислал SBOM в SPDX. Как загрузить его в Dependency-Track?

> [!success]- Разбор
> Преобразовать в CycloneDX и сравнить с исходным файлом: число компонентов, идентификаторы, связи и лицензии. Потери записать рядом с импортом, чтобы их не приняли за чистый результат.

## Связанные темы

[[02 Справочник/Глоссарий/CycloneDX|CycloneDX]] · [[02 Справочник/Глоссарий/Vulnerability triage|Разбор уязвимостей]] · [[02 Справочник/Глоссарий/policy|Политика применения компонентов]]

Где применяется: [[01 Курс/М05 Инструменты генерации SBOM/00 Карта модуля|М05. Инструменты генерации SBOM]] · [[03 Практикум/П08. Dependency-Track как портфель SBOM|П08. Dependency-Track как портфель SBOM]].

## Источники

- [Dependency-Track, документация ветки 4.x](https://docs.dependencytrack.org/)
- [Dependency-Track, документация ветки 5.x](https://dependencytrack.github.io/docs/)
- [Dependency-Track 5.x, форматы файлов](https://dependencytrack.github.io/docs/next/reference/file-formats/)
