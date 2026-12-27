---
title: "VEX – затрагивает ли уязвимость ваш продукт"
type: "glossary"
aliases: ["VEX", "Vulnerability Exploitability eXchange"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# VEX – затрагивает ли уязвимость ваш продукт

## Термин

Vulnerability Exploitability eXchange (VEX) – обмен сведениями о влиянии уязвимости на продукт.

## Определение

Машиночитаемые утверждения о том, затрагивает ли конкретная уязвимость указанные версии продукта. Форматы OpenVEX, CSAF и CycloneDX различаются названиями статусов и условиями заполнения полей.

Подробнее: [[02 Справочник/VEX в процессе РБПО - откуда берется и как выпускать|кто и на каком основании выпускает VEX]].

## Статусы в трёх форматах

| Смысл | OpenVEX | CSAF 2.0 | CycloneDX 1.6 |
|---|---|---|---|
| Проверяется | `under_investigation` | `under_investigation` | `in_triage` |
| Затронут | `affected` | `known_affected` | `exploitable` |
| Не затронут | `not_affected` | `known_not_affected` | `not_affected` |
| Исправлен | `fixed` | `fixed` | `resolved`, `resolved_with_pedigree` |
| Ошибочное сопоставление | нет | нет | `false_positive` |

Соответствие смысловое. `exploitable` в CycloneDX говорит о возможности эксплуатации, `affected` в OpenVEX – о затронутых версиях. Поэтому автоматическую замену одного слова другим проверяйте.

Отдельные статьи: [[02 Справочник/Глоссарий/under investigation|проверяется]], [[02 Справочник/Глоссарий/VEX affected|затронут]], [[02 Справочник/Глоссарий/not affected|не затронут]], [[02 Справочник/Глоссарий/VEX fixed|исправлен]].

## Проверьте себя

Пришёл VEX со статусом `not_affected` для версии 2.1 продукта. У вас стоит 2.2. Можно ли закрыть уязвимость?

> [!success]- Разбор
> Нет, заявление относится к другой версии. Перед применением статуса проверьте издателя, идентификаторы уязвимости и продукта, версии и дату. Если область заявления не совпадает с поставкой, вопрос остаётся открытым.

## Связанные темы

[[02 Справочник/Глоссарий/VDR|VDR]] · [[02 Справочник/Глоссарий/justification|Обоснование статуса VEX]] · [[02 Справочник/Глоссарий/OpenVEX формат|OpenVEX формат]] · [[02 Справочник/Глоссарий/CSAF|CSAF]]

Где применяется: [[01 Курс/М06 Поиск уязвимостей и управление VDR VEX/00 Карта модуля|М06. Поиск уязвимостей и управление VDR/VEX]] · [[03 Практикум/П09. VDR и VEX различие факта и решения|П09. VDR и VEX: различие факта и решения]] · [[03 Практикум/П35. VEX triage|П35. VEX: пересмотр статуса]].

## Источники

- [CycloneDX, Vulnerability Exploitability eXchange (VEX)](https://cyclonedx.org/capabilities/vex/)
- [Спецификация OpenVEX](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md)
- [OASIS, Common Security Advisory Framework Version 2.0](https://docs.oasis-open.org/csaf/csaf/v2.0/os/csaf-v2.0-os.html)
- [Схема CycloneDX 1.6, impactAnalysisState](https://cyclonedx.org/schema/bom-1.6.schema.json)
