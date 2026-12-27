---
title: "Исправлен (fixed) – статус VEX"
type: "glossary"
aliases: ["Исправлен", "VEX fixed", "fixed"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Исправлен (fixed) – статус VEX

## Термин

fixed – исправление включено в продукт.

## Определение

В OpenVEX статус `fixed` указывает, что перечисленные версии продукта содержат исправление. В CSAF 2.0 он называется так же, `fixed`. В CycloneDX 1.6 для устранённой уязвимости применяют `resolved` или при соответствующих свидетельствах `resolved_with_pedigree`. Все статусы сведены в [[02 Справочник/Глоссарий/VEX#Статусы в трёх форматах|таблицу статьи о VEX]].

## Проверьте себя

Вышла новая версия библиотеки с исправлением. Можно ли поставить продукту `fixed`?

> [!success]- Разбор
> Пока исправление не вошло в сборку продукта, нет. Покажите, в какой выпуск оно попало, и укажите именно его.

## Связанные темы

[[02 Справочник/Глоссарий/VEX|VEX]] · [[02 Справочник/Глоссарий/resolved|Устранена (resolved в CycloneDX)]] · [[02 Справочник/Глоссарий/VEX affected|Затронут]]

Где применяется: [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]] · [[03 Практикум/П35. VEX triage|П35. VEX: пересмотр статуса]].

## Источники

- [Спецификация OpenVEX](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md)
- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
- [OASIS, Common Security Advisory Framework Version 2.0](https://docs.oasis-open.org/csaf/csaf/v2.0/os/csaf-v2.0-os.html)
