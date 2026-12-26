---
title: "Дополнительные свойства BSI для SBOM (BSI property taxonomy)"
type: "glossary"
aliases: ["Дополнительные свойства BSI", "BSI property taxonomy", "bsi:component:filename"]
tags: [глоссарий, bsi, cyclonedx, sbom-quality]
status: ready
updated: 2026-12-26
---

# Дополнительные свойства BSI для SBOM (BSI property taxonomy)

## Термин

BSI property taxonomy – таксономия дополнительных свойств BSI.

## Определение

Для данных, которые нельзя однозначно представить штатными полями выбранного формата, BSI TR-03183-2 v2.1.0 задаёт пары «имя и значение». В приложении 8 приведены соответствия полей SPDX и CycloneDX.

Подробнее: [[05 Нормативка/BSI TR-03183-2 v2.1.0|требования BSI TR-03183-2]].

## Проверьте себя

Как в CycloneDX передать имя файла компонента, если отдельного поля для него нет?

> [!success]- Разбор
> Через `properties` с ключом `bsi:component:filename`, пример приведён на с. 24 руководства. Сверьте написание ключа и допустимое значение с таблицами приложения 8.

## Связанные темы

[[02 Справочник/Глоссарий/BSI|BSI]] · [[02 Справочник/Глоссарий/CycloneDX|CycloneDX]] · [[02 Справочник/Глоссарий/SPDX|SPDX]]

Где применяется: [[01 Курс/М03 Форматы SBOM CycloneDX, SPDX, SWID/00 Карта модуля|М03. Форматы SBOM: CycloneDX, SPDX, SWID]].

## Источник

- [BSI TR-03183-2 v2.1.0](https://www.bsi.bund.de/SharedDocs/Downloads/EN/BSI/Publications/TechGuidelines/TR03183/BSI-TR-03183-2_v2_1_0.pdf?__blob=publicationFile&v=6)
