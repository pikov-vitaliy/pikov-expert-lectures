---
title: "Когда уместен pkg:generic"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, purl, generic, identity]
status: ready
updated: 2026-12-26
---

# Когда уместен pkg:generic

Если для пакета нет подходящего специализированного типа PURL, определение `generic` позволяет указать пакет без привязки к определённому реестру. Это допустимая форма. Качество поиска зависит от данных о компоненте и возможностей конкретного источника.

## Как найти кандидатов для уточнения

Запрос рассматривает только верхний массив компонентов CycloneDX.

```bash
jq -r '.components[]? |
  select((.purl // "") | startswith("pkg:generic/")) |
  [.name, .version, .purl] | @tsv' bom.json
```

Допустим, в отчёте найдено `pkg:generic/demo@1.2.0`. Если сохранилась только копия исходного архива, дополните запись проверенным местом получения и контрольной суммой. Если обнаружены свидетельства установки через Conan или dpkg, проверьте имя и версию именно этого пакета. У дистрибутива они могут отличаться от исходного проекта.

## Контрпример

Для двух компонентов с одинаковым именем один собран из собственного ответвления, второй получен в виде системного пакета. Замена обоих PURL на один типизированный идентификатор исказит происхождение. Сохраните исходные координаты и отдельное обоснование каждого соответствия.

## Связанные материалы

- [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]] · [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П24. PURL нормализация и private qualifiers|П24. Какие поля PURL нельзя потерять при нормализации]] · [[03 Практикум/П25. CPE alias worklist|П25. Как проверить соответствие компонента записи CPE]]
- [[05 Нормативка/CISA Minimum Elements for SBOM|CISA Minimum Elements for SBOM]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/dpkg apt metadata|Как проверить пакет Debian и его лицензионные сведения]] · [[06 C C++ legacy/SBOM evidence occurrences|Где обнаружен компонент и как установлена его версия]] · [[06 C C++ legacy/detection accuracy|Как измерить точность и полноту инвентаризации]]

## Источники

- [Package URL, тип generic](https://raw.githubusercontent.com/package-url/purl-spec/main/types/generic-definition.json)
- [Package URL, тип deb](https://raw.githubusercontent.com/package-url/purl-spec/main/types/deb-definition.json)
- [Package URL, тип conan](https://raw.githubusercontent.com/package-url/purl-spec/main/types/conan-definition.json)
- [OpenSSF, схема OSV](https://ossf.github.io/osv-schema/)
- [jq, руководство](https://jqlang.org/manual/)
- [Package URL, описание формата](https://github.com/package-url/purl-spec)
