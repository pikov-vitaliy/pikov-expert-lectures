---
title: "CycloneDX как основной формат (CycloneDX-first)"
type: "glossary"
aliases: ["CycloneDX как основной формат", "CycloneDX-first"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# CycloneDX как основной формат (CycloneDX-first)

## Термин

CycloneDX-first – выбор CycloneDX основным форматом.

## Определение в курсе

В этом варианте процесса основной перечень ведут в CycloneDX, а документы в других форматах получают по правилам преобразования. Выбор зависит от требований получателей.

## Проверьте себя

Перечень ведут в CycloneDX, заказчик просит SPDX. Что проверить после преобразования?

> [!success]- Разбор
> Идентификаторы, граф зависимостей и сведения о лицензиях на небольшом образце. Поля без однозначного соответствия вынесите в отчёт о потерях и передайте вместе с файлом.

## Связанные темы

[[02 Справочник/Глоссарий/CycloneDX|CycloneDX]] · [[02 Справочник/Глоссарий/SPDX|SPDX]] · [[02 Справочник/Глоссарий/sbom enrichment|Обогащение SBOM]]

Где применяется: [[01 Курс/М03 Форматы SBOM CycloneDX, SPDX, SWID/00 Карта модуля|М03. Форматы SBOM: CycloneDX, SPDX, SWID]].

## Основа учебного примера

- [CycloneDX 1.6, справочник JSON](https://cyclonedx.org/docs/1.6/json/)
- [SPDX 2.3.1, §7](https://spdx.github.io/spdx-spec/v2.3.1/package-information/)
