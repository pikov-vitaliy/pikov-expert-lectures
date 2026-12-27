---
title: "Зависимости (dependencies)"
type: "glossary"
aliases: ["Зависимости", "dependencies", "зависимость", "dependsOn"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Зависимости (dependencies)

## Термин

dependencies – зависимости.

## Определение

Зависимость задаёт отношение между объектами. Например, приложению для работы нужна библиотека. В CycloneDX элементы `dependencies` описывают граф через ссылки `ref` и `dependsOn`.

## Проверьте себя

Компоненты A и B есть в массиве `components`. Следует ли из этого, что A использует B?

> [!success]- Разбор
> Нет, массив только перечисляет компоненты. Найдите в `dependencies` запись, где `ref` указывает на A, и проверьте, есть ли B в её `dependsOn`.

## Связанные темы

[[02 Справочник/Глоссарий/direct dependency|Прямая зависимость]] · [[02 Справочник/Глоссарий/transitive dependency|Транзитивная зависимость]] · [[02 Справочник/Глоссарий/bom-ref|bom-ref]]

Где применяется: [[01 Курс/М02 SBOM и ППК как машинный источник фактов/00 Карта модуля|М02. SBOM и ППК как машинный источник фактов]] · [[03 Практикум/П02. Чтение CycloneDX JSON руками|П02. Чтение CycloneDX JSON руками]].

## Источники

- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
- [Apache Maven, механизм зависимостей](https://maven.apache.org/guides/introduction/introduction-to-dependency-mechanism.html)
