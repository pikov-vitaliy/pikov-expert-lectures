---
title: "Лицензия модели (model license)"
type: "glossary"
aliases: ["Лицензия модели", "model license"]
tags: [глоссарий]
status: ready
updated: 2026-12-26
---

# Лицензия модели (model license)

## Термин

model license – лицензия модели.

## Определение

Условия использования и распространения конкретных материалов модели. Права на веса, код и наборы данных могут определяться разными документами.

Подробнее: [[06 C C++ legacy/dataset license|лицензии кода, весов и данных]].

## Проверьте себя

Код для запуска модели распространяется под Apache-2.0. Можно ли передать заказчику и веса?

> [!success]- Разбор
> Лицензия кода на веса не распространяется. Найдите условия именно для этой версии весов и проверьте, разрешают ли они передачу.

## Связанные темы

[[02 Справочник/Глоссарий/dataset license|Лицензия набора данных]] · [[02 Справочник/Глоссарий/SBOM for AI|SBOM для ИИ]] · [[02 Справочник/Глоссарий/license compatibility|Совместимость лицензий]]

Где применяется: [[01 Курс/М16 SBOM for AI и честный SBOM контейнерных образов/00 Карта модуля|М16. Состав образа и происхождение модели]] · [[03 Практикум/П39. SBOM for AI minimum elements|П39. Состав системы ИИ: семь групп сведений]].

## Источники

- [Hugging Face, Model Cards](https://huggingface.co/docs/hub/model-cards)
- [G7, Software Bill of Materials for AI, Minimum Elements, 2026](https://www.bsi.bund.de/SharedDocs/Downloads/EN/BSI/KI/SBOM-for-AI_minimum-elements.pdf?__blob=publicationFile&v=4)
- [The Turing Way, Licensing Machine Learning Models](https://book.the-turing-way.org/reproducible-research/licensing/licensing-ml/)
