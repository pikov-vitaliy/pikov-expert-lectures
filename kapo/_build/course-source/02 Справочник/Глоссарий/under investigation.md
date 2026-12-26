---
title: "Проверяется (under_investigation) – статус VEX"
type: "glossary"
aliases: ["Проверяется", "under investigation", "under_investigation", "in_triage"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Проверяется (under_investigation) – статус VEX

## Термин

under investigation – влияние проверяется.

## Определение

В OpenVEX и CSAF 2.0 статус `under_investigation` означает, что пока неизвестно, затронуты ли указанные версии. В CycloneDX 1.6 для расследования используют `in_triage`.

Соответствие статусов в трёх форматах собрано в [[02 Справочник/Глоссарий/VEX#Статусы в трёх форматах|таблице статьи о VEX]].

## Проверьте себя

Неизвестно, собрана ли программа с уязвимым модулем. Что сделать, кроме статуса `under_investigation`?

> [!success]- Разбор
> Запросить параметры сборки, назначить ответственного и дату следующей проверки. Без срока такой статус может остаться навсегда.

## Связанные темы

[[02 Справочник/Глоссарий/VEX|VEX]] · [[02 Справочник/Глоссарий/Vulnerability triage|Разбор уязвимостей]] · [[02 Справочник/Глоссарий/not affected|Не затронут]]

Где применяется: [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]] · [[03 Практикум/П35. VEX triage|П35. VEX: пересмотр статуса]].

## Источники

- [Спецификация OpenVEX](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md)
- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
- [OASIS, Common Security Advisory Framework Version 2.0](https://docs.oasis-open.org/csaf/csaf/v2.0/os/csaf-v2.0-os.html)
