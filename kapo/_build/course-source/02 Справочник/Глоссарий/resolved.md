---
title: "Устранена (resolved) – статус CycloneDX"
type: "glossary"
aliases: ["Устранена (resolved в CycloneDX)", "resolved", "resolved_with_pedigree"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Устранена (resolved) – статус CycloneDX

## Термин

resolved – уязвимость устранена.

## Определение

В CycloneDX 1.6 значение `resolved` в `vulnerabilities[].analysis.state` означает, что уязвимость устранена. В OpenVEX и CSAF ему соответствует `fixed`. Если в `pedigree` компонента есть подтверждение исправления, например история изменений, применяют `resolved_with_pedigree`. Все статусы сведены в [[02 Справочник/Глоссарий/VEX#Статусы в трёх форматах|таблицу статьи о VEX]].

## Проверьте себя

Риск приняли и задачу закрыли. Можно ли поставить `resolved`?

> [!success]- Разбор
> Нет, уязвимый код остался. Для `resolved` нужно изменение в конкретной сборке и результат повторной проверки.

## Связанные темы

[[02 Справочник/Глоссарий/VEX fixed|Исправлен]] · [[02 Справочник/Глоссарий/risk acceptance|Принятие риска]] · [[02 Справочник/Глоссарий/VEX|VEX]]

Где применяется: [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]] · [[03 Практикум/П09. VDR и VEX различие факта и решения|П09. VDR и VEX: различие факта и решения]] · [[03 Практикум/П35. VEX triage|П35. VEX: пересмотр статуса]].

## Источники

- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
- [Спецификация OpenVEX](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md)
