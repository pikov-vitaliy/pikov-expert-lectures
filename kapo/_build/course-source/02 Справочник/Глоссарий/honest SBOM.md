---
title: "Честный SBOM (honest SBOM)"
type: "glossary"
aliases: ["Честный SBOM", "honest SBOM"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Честный SBOM (honest SBOM)

## Термин

honest SBOM – перечень с явно указанными ограничениями.

## Определение в курсе

В курсе так называют перечень, автор которого указывает границы инвентаризации, источники и пробелы. В минимальном составе NTIA 2021 года был элемент Known Unknowns: автор SBOM отмечает, где у компонента нет зависимостей, а где сведения о них неполны. Документ CISA и партнёров от 29 июля 2026 года заменил редакцию NTIA и расширил это правило на все поля. Если сведений нет, автору SBOM следует указать причину: они ему неизвестны или он намеренно их не раскрывает.

Подробнее: [[06 C C++ legacy/honest SBOM|честный SBOM для C и C++]].

## Проверьте себя

Сканер не смог разобрать закрытый модуль. Как показать это в CycloneDX?

> [!success]- Разбор
> В разделе `compositions` сослаться на модуль и поставить признак `aggregate`: `incomplete`, если известно, что перечень неполон, или `unknown`, если о полноте ничего не известно. Рядом записать, какая часть графа не проверена и почему.

## Связанные темы

[[02 Справочник/Глоссарий/SBOM|SBOM]] · [[02 Справочник/Глоссарий/container image|Образ контейнера]] · [[02 Справочник/Глоссарий/components|Массив components]]

Где применяется: [[01 Курс/М16 SBOM for AI и честный SBOM контейнерных образов/00 Карта модуля|М16. Состав образа и происхождение модели]] · [[03 Практикум/П38. Честный SBOM контейнерного образа|П38. Проверка полноты SBOM контейнерного образа]].

## Источники

- [NTIA, The Minimum Elements for a Software Bill of Materials, 2021](https://www.ntia.gov/sites/default/files/publications/sbom_minimum_elements_report_0.pdf)
- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
- [CISA и партнёры, 2026 Minimum Elements for a Software Bill of Materials](https://www.cisa.gov/sites/default/files/2026-07/2026_cisa_sbom_minimum_elements_508c.pdf), раздел Explicitly Identifying Unknown Information и приложение B
