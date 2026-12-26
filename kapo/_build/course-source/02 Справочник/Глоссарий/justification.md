---
title: "Обоснование статуса VEX (justification)"
type: "glossary"
aliases: ["Обоснование статуса VEX", "justification", "обоснование статуса"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Обоснование статуса VEX (justification)

## Термин

justification – обоснование статуса.

## Определение

В OpenVEX `justification` задаёт одну из предусмотренных причин статуса `not_affected`. Для этого статуса OpenVEX требует либо такое обоснование, либо `impact_statement`. У CycloneDX свой набор значений.

Причины в OpenVEX: `component_not_present`, `vulnerable_code_not_present`, `vulnerable_code_not_in_execute_path`, `vulnerable_code_cannot_be_controlled_by_adversary`, `inline_mitigations_already_exist`. В CycloneDX, например, `code_not_present` и `code_not_reachable`.

## Проверьте себя

Библиотека в сборке есть, уязвимая функция не вызывается. Подойдёт ли `vulnerable_code_not_present`?

> [!success]- Разбор
> По этим данным ответить нельзя. Библиотека в сборке есть, но её уязвимую часть могли не скомпилировать или отбросить при компоновке. Сначала проверьте параметры сборки и состав файла. Отсутствие кода подтверждено – подходит `vulnerable_code_not_present`. Код есть, но выполнение до него не доходит – `vulnerable_code_not_in_execute_path`, и для этого нужен разбор путей выполнения. Пока не установлено ни то ни другое, статус остаётся `under_investigation`.

## Связанные темы

[[02 Справочник/Глоссарий/VEX|VEX]] · [[02 Справочник/Глоссарий/not affected|Не затронут]] · [[02 Справочник/Глоссарий/reachability|Достижимость уязвимого кода]]

Где применяется: [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]] · [[03 Практикум/П35. VEX triage|П35. VEX: пересмотр статуса]].

## Источники

- [Спецификация OpenVEX](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md)
- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
