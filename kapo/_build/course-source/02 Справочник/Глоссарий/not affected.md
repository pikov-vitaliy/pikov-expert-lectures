---
title: "Не затронут (not_affected) – статус VEX"
type: "glossary"
aliases: ["Не затронут", "not affected", "not_affected", "known_not_affected"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Не затронут (not_affected) – статус VEX

## Термин

not affected – продукт не затронут.

## Определение

Статус относится к определённой уязвимости и указанным версиям продукта. В OpenVEX он записывается как `not_affected`, в CSAF 2.0 используется `known_not_affected`, в CycloneDX 1.6 применяется `not_affected`.

Соответствие статусов в трёх форматах собрано в [[02 Справочник/Глоссарий/VEX#Статусы в трёх форматах|таблице статьи о VEX]].

## Проверьте себя

Атак на уязвимость никто не видел. Можно ли поставить `not_affected`?

> [!success]- Разбор
> Нет. Статус говорит о продукте, а не об активности нападающих. В OpenVEX для него нужны `justification` или `impact_statement`. Пока вывода нет, ставят `under_investigation`.

## Связанные темы

[[02 Справочник/Глоссарий/VEX|VEX]] · [[02 Справочник/Глоссарий/justification|Обоснование статуса VEX]] · [[02 Справочник/Глоссарий/under investigation|Проверяется]]

Где применяется: [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]] · [[03 Практикум/П09. VDR и VEX различие факта и решения|П09. VDR и VEX: различие факта и решения]] · [[03 Практикум/П35. VEX triage|П35. VEX: пересмотр статуса]].

## Источники

- [Спецификация OpenVEX](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md)
- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
- [OASIS, Common Security Advisory Framework Version 2.0](https://docs.oasis-open.org/csaf/csaf/v2.0/os/csaf-v2.0-os.html)
