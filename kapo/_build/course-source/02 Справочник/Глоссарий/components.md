---
title: "Массив components в CycloneDX"
type: "glossary"
aliases: ["Массив components", "components", "компоненты в перечне"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Массив components в CycloneDX

## Термин

components – компоненты в перечне.

## Определение

В CycloneDX массив `components` содержит описания компонентов. Основной объект документа можно указать в `metadata.component`. Для сервисов предусмотрено отдельное поле `services`.

## Проверьте себя

В `components` десять элементов. Можно ли сказать, что у продукта десять зависимостей?

> [!success]- Разбор
> Нет. У элемента могут быть вложенные компоненты, а связи записаны отдельно, в `dependencies`. Кроме того, автор перечня мог намеренно ограничить охват. Посмотрите все три места.

## Связанные темы

[[02 Справочник/Глоссарий/компонент|Компонент программного обеспечения]] · [[02 Справочник/Глоссарий/dependencies|Зависимости]] · [[02 Справочник/Глоссарий/bom-ref|bom-ref]]

Где применяется: [[01 Курс/М03 Форматы SBOM CycloneDX, SPDX, SWID/00 Карта модуля|М03. Форматы SBOM: CycloneDX, SPDX, SWID]] · [[03 Практикум/П02. Чтение CycloneDX JSON руками|П02. Чтение CycloneDX JSON руками]].

## Источники

- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
- [CycloneDX 1.6, справочник JSON](https://cyclonedx.org/docs/1.6/json/)
