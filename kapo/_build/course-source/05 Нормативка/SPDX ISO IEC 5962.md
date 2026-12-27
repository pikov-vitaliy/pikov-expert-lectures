---
title: "SPDX ISO IEC 5962"
type: normative
standard: "ISO/IEC 5962:2026. Information technology. SPDX Specification V3.0"
jurisdiction: межд.
maps_to: ["[[П11. ScanCode для лицензий]]", "[[П12. ORT и license policy]]", "[[П26. Лицензионная классификация]]", "[[Чек-лист качества SPDX]]", "[[Политика лицензионной чистоты]]"]
status: ready
updated: 2026-12-26
tags: [нормативка, международные]
---

# SPDX и ISO/IEC 5962:2026

[ISO](https://www.iso.org/standard/93810.html) и [IEC](https://webstore.iec.ch/en/publication/118344) указывают 1 декабря 2026 года как дату публикации второго издания ISO/IEC 5962. Оно относится к **SPDX Specification V3.0**. В тот же день [первое издание](https://www.iso.org/standard/81870.html) на основе SPDX V2.2.1 получило статус Withdrawn. Если в договоре названа ранняя версия формата, переход на другую согласуют с получателем.

В названии SPDX слово Software сменилось на System. В новой модели можно описать не только файлы и пакеты, но и сборки, наборы данных и модели ИИ. Состав сведений зависит от выбранных профилей.

## Какую версию указать в акте проверки

Раздельно укажите издание ISO, редакцию открытой спецификации и версию в самом документе. Например, в [SPDX 2.2.1, п. 6.1](https://raw.githubusercontent.com/spdx/spdx-spec/v2.2.1/chapters/document-creation-information.md) показан маркер `SPDX-2.2`, а в [SPDX 2.3.1, п. 6.1](https://spdx.github.io/spdx-spec/v2.3.1/document-creation-information/) приведён `SPDX-2.3`. По одному маркеру нельзя определить номер исправления.

В [каталоге SPDX](https://spdx.dev/use/specifications/) у строки 3.0 есть ссылка на [полный PDF проекта версии 3.0.1](https://spdx.dev/wp-content/uploads/sites/31/2024/12/SPDX-3.0.1-1.pdf). В [ознакомительном фрагменте ISO/IEC 5962:2026](https://cdn.standards.iteh.ai/samples/iso/iso-iec-5962-2026/08fc0357ee774705ad3dd67551112ef9/iso-iec-5962-2026.pdf) на с. xiii–xv описаны принятие по процедуре JTC 1 PAS, изменения модели и выпуск 3.0.1. Этого недостаточно, чтобы подтвердить дословное совпадение полного стандарта с PDF проекта. Даже раздел Conformance в PDF проекта имеет номер 4, а в [HTML той же версии](https://spdx.github.io/spdx-spec/v3.0.1/conformance/) номер 5. При ссылке на пункт называйте источник и его редакцию.

## Что происходит с лицензией пакета

В SPDX 2.x для двух рассматриваемых редакций `PackageLicenseDeclared` передаёт заявление авторов пакета. В `PackageLicenseConcluded` составитель указывает вывод по результатам анализа. Кратность в таблице относится к каждому из этих полей отдельно.

| Открытый текст | Что проверить |
|---|---|
| [SPDX 2.2.1, пп. 7.13 и 7.15](https://raw.githubusercontent.com/spdx/spdx-spec/v2.2.1/chapters/package-information.md) | В таблицах 25 и 27 указано `1..1`. Каждое поле требуется ровно один раз. |
| [SPDX 2.3.1, пп. 7.13 и 7.15](https://spdx.github.io/spdx-spec/v2.3.1/package-information/) | В тех же таблицах указано `0..1`. Отсутствие поля имеет смысл `NOASSERTION`. Из этого нельзя заключить, что лицензии нет. |
| [SPDX 3.0.1, профиль Licensing](https://spdx.github.io/spdx-spec/v3.0.1/model/Licensing/Licensing/) | `hasDeclaredLicense` связывает объект с обнаруженными лицензионными сведениями, `hasConcludedLicense` с выводом составителя. Для соответствия коллекции этому профилю у каждого `SoftwareArtifact` нужна ровно одна исходящая связь `hasConcludedLicense` с объектом `AnyLicenseInfo`. |

В [SPDX 3.0.1](https://spdx.github.io/spdx-spec/v3.0.1/conformance/) обязателен профиль Core. Проверьте `specVersion` в [CreationInfo](https://spdx.github.io/spdx-spec/v3.0.1/model/Core/Classes/CreationInfo/) и уточните, какие дополнительные профили поддерживают обе стороны. Если связь `hasDeclaredLicense` пропущена, из этого нельзя делать выводы. Явная связь с `NoAssertionLicense` имеет собственное значение. При переносе из 2.3.1 разберите этот случай отдельно.

## Проверка преобразования

Возьмите учебную опись двух пакетов с отношением зависимости. В первом пакете заявлено `MIT OR Apache-2.0`. При экспорте выражение превратилось в `MIT AND Apache-2.0`. Получатель теперь видит совместное применение вместо выбора. Такой результат следует отклонить, даже если полученный файл читается. Зафиксируйте расхождение по [приложению D, пп. D.4.2 и D.4.3](https://spdx.github.io/spdx-spec/v2.3.1/SPDX-license-expressions/). Убедитесь, что сохранились направление зависимости и обе её стороны.

См. также [[SRC-011. История ISO IEC 5962 издания 2021 года]].

## Материалы курса

**Курс**

[[01 Курс/М03 Форматы SBOM CycloneDX, SPDX, SWID/00 Карта модуля|М03. Форматы SBOM: CycloneDX, SPDX, SWID]] · [[01 Курс/М07 Лицензионная чистота и юридический workflow/00 Карта модуля|М07. Лицензионная чистота и юридический workflow]]

**Практикум**

[[03 Практикум/П11. ScanCode для лицензий|П11. ScanCode для лицензий]] · [[03 Практикум/П12. ORT и license policy|П12. ORT и правила допуска лицензий]] · [[03 Практикум/П26. Лицензионная классификация|П26. Лицензионная классификация]]

**Шаблоны**

[[08 Шаблоны/Чек-лист качества SPDX|Чек-лист качества SPDX]] · [[08 Шаблоны/Политика лицензионной чистоты|Политика лицензионной чистоты]]

**Для сравнения**

[[05 Нормативка/CycloneDX ECMA-424|CycloneDX, ECMA-424]]

## Источники

- [ISO. Карточка ISO/IEC 5962:2026](https://www.iso.org/standard/93810.html)
- [IEC. ISO/IEC 5962:2026, дата публикации](https://webstore.iec.ch/en/publication/118344)
- [ISO. Карточка первого издания, ISO/IEC 5962:2021](https://www.iso.org/standard/81870.html)
- [ISO/IEC 5962:2026. Ознакомительный фрагмент, с. xiii–xv](https://cdn.standards.iteh.ai/samples/iso/iso-iec-5962-2026/08fc0357ee774705ad3dd67551112ef9/iso-iec-5962-2026.pdf)
- [SPDX. Каталог спецификаций](https://spdx.dev/use/specifications/)
- [SPDX 3.0.1. Полный текст в PDF](https://spdx.dev/wp-content/uploads/sites/31/2024/12/SPDX-3.0.1-1.pdf)
- [SPDX 3.0.1. Соответствие спецификации](https://spdx.github.io/spdx-spec/v3.0.1/conformance/)
- [SPDX 3.0.1. Профиль Licensing](https://spdx.github.io/spdx-spec/v3.0.1/model/Licensing/Licensing/)
- [SPDX 3.0.1. Класс CreationInfo](https://spdx.github.io/spdx-spec/v3.0.1/model/Core/Classes/CreationInfo/)
- [SPDX 2.3.1. Сведения о документе, п. 6.1](https://spdx.github.io/spdx-spec/v2.3.1/document-creation-information/)
- [SPDX 2.3.1. Сведения о пакете, пп. 7.13 и 7.15](https://spdx.github.io/spdx-spec/v2.3.1/package-information/)
- [SPDX 2.3.1. Лицензионные выражения, приложение D](https://spdx.github.io/spdx-spec/v2.3.1/SPDX-license-expressions/)
- [SPDX 2.2.1. Сведения о документе, п. 6.1](https://raw.githubusercontent.com/spdx/spdx-spec/v2.2.1/chapters/document-creation-information.md)
- [SPDX 2.2.1. Сведения о пакете, пп. 7.13 и 7.15](https://raw.githubusercontent.com/spdx/spdx-spec/v2.2.1/chapters/package-information.md)
