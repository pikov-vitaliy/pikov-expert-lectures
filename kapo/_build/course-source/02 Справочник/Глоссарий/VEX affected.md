---
title: "Затронут (affected) – статус VEX"
type: "glossary"
aliases: ["Затронут", "VEX affected", "affected", "known_affected", "exploitable"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Затронут (affected) – статус VEX

## Термин

affected – продукт затронут.

## Определение

В OpenVEX статус `affected` означает, что указанная уязвимость затрагивает перечисленные версии продукта. Для такого утверждения спецификация требует `action_statement`. В CSAF 2.0 используется `known_affected`, в CycloneDX 1.6 ближе всего `exploitable`. Все статусы сведены в [[02 Справочник/Глоссарий/VEX#Статусы в трёх форматах|таблицу статьи о VEX]].

## Проверьте себя

Продукт затронут, исправления ещё нет. Что написать в `action_statement`?

> [!success]- Разбор
> Что получатель может сделать сейчас, например отключить функцию или ограничить доступ, и что исправление готовится. Когда оно выйдет, документ обновляют и называют версию.

## Связанные темы

[[02 Справочник/Глоссарий/VEX|VEX]] · [[02 Справочник/Глоссарий/under investigation|Проверяется]] · [[02 Справочник/Глоссарий/VEX fixed|Исправлен]]

Где применяется: [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]] · [[03 Практикум/П35. VEX triage|П35. VEX: пересмотр статуса]].

## Источники

- [Спецификация OpenVEX](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md)
- [OASIS, Common Security Advisory Framework Version 2.0](https://docs.oasis-open.org/csaf/csaf/v2.0/os/csaf-v2.0-os.html)
- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
