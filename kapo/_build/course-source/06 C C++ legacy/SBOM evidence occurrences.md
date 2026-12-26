---
title: "Где обнаружен компонент и как установлена его версия"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, cyclonedx, evidence, occurrences, traceability]
status: ready
updated: 2026-12-26
---

# Где обнаружен компонент и как установлена его версия

В CycloneDX блок `evidence.occurrences` содержит места обнаружения компонента. В `evidence.identity` фиксируют основания для отдельного признака – имени, версии или идентификатора. Для каждого метода проверки в схеме 1.6 предусмотрены обязательные поля `technique` и `confidence`.

## Учебный документ CycloneDX 1.6

Число 0,7 выбрано для иллюстрации допустимого синтаксиса. Оно не получено из измерений и не задаёт порог приёмки.

```json
{
  "bomFormat": "CycloneDX",
  "specVersion": "1.6",
  "version": 1,
  "components": [
    {
      "type": "library",
      "name": "demo",
      "version": "1.2.0",
      "evidence": {
        "identity": [
          {
            "field": "version",
            "methods": [
              {"technique": "binary-analysis", "confidence": 0.7,
               "value": "demo version 1.2.0"}
            ]
          }
        ],
        "occurrences": [{"location": "lib/libdemo.so.1"}]
      }
    }
  ]
}
```

## Контрольная проверка

Удалите `confidence` внутри объекта метода на отдельной учебной копии и проверьте её по схеме 1.6. Ожидается ошибка. Вернув поле, проверьте уже смысл сведений. Строка из двоичного файла даёт гипотезу о версии. Уточните её по версии пакета или данным сборки.

Если программа вызывает эту библиотеку, зависимость приложения опишите в графе. Один факт вызова не означает, что ещё один экземпляр библиотеки найден внутри приложения.

## Связанные материалы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]] · [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]]
- [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]] · [[03 Практикум/П04. Генерация SBOM через cdxgen для C C++|П04. Генерация SBOM через cdxgen для C/C++]] · [[03 Практикум/П34. SBOM quality gate|П34. Приёмка SBOM: схема и правила]]
- [[05 Нормативка/CycloneDX ECMA-424|CycloneDX, ECMA-424]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/CISA Minimum Elements for SBOM|CISA Minimum Elements for SBOM]]
- [[06 C C++ legacy/hash-based identification|Что подтверждает хеш файла]] · [[06 C C++ legacy/debug symbols как evidence|Как интерпретировать символы и отладочные данные]] · [[06 C C++ legacy/honest SBOM|Как сопоставить SBOM поставщика с образом]]

## Источники

- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
- [CycloneDX 1.6, справочник JSON](https://cyclonedx.org/docs/1.6/json/)
- [jq, руководство](https://jqlang.org/manual/)
