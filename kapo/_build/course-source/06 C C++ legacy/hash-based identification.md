---
title: "Что подтверждает хеш файла"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, hash, sha256, identity, b2sum]
status: ready
updated: 2026-12-26
---

# Что подтверждает хеш файла

Совпадение хешей при одинаковом алгоритме и доверенном эталоне даёт сильное свидетельство совпадения содержимого. Сам хеш не указывает, из какого репозитория взяли файл, кто его собрал и под какой лицензией он распространяется.

## Сверка на отдельных копиях

Пусть в каталоге `reference` лежит файл из проверенного выпуска пакета нужной архитектуры, а в `release` его предполагаемый аналог. Сравнивайте содержимое файлов, предварительно проверив пути и ссылки.

```bash
sha256sum reference/libdemo.so release/libdemo.so
cmp -- reference/libdemo.so release/libdemo.so
sha512sum release/libdemo.so
```

У `cmp` код 0 означает побайтовое совпадение, 1 различие, 2 ошибку. Установите причину отличия прежде, чем менять версию в SBOM. Пересборка, другие параметры или удаление отладочных данных могут изменить байты при том же исходном выпуске.

## Алгоритм зависит от профиля

В общем примере CycloneDX алгоритм и полное значение указывают в полях `alg` и `content`. Сокращения с многоточием не подходят для проверки схемы.

Для полностью описываемого компонента в BSI TR-03183-2 v2.1.0, п. 5.2.2, предусмотрен SHA-512 развёртываемого компонента с учётом границ п. 3.2.1. Для CycloneDX сверьте отображение через `externalReferences` типа `distribution` в приложении, с. 26. Хеш исходного архива нельзя автоматически подставлять в это поле.

## Связанные материалы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]] · [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]]
- [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]] · [[03 Практикум/П14. Подпись SBOM через Sigstore|П14. Подпись SBOM через Sigstore]]
- [[05 Нормативка/CycloneDX ECMA-424|CycloneDX, ECMA-424]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/stripped binaries|Как исследовать ELF после удаления символов]] · [[06 C C++ legacy/SBOM evidence occurrences|Где обнаружен компонент и как установлена его версия]] · [[06 C C++ legacy/detection accuracy|Как измерить точность и полноту инвентаризации]]

## Источники

- [GNU Coreutils, SHA-2](https://www.gnu.org/software/coreutils/manual/html_node/sha2-utilities.html)
- [GNU Diffutils, cmp](https://www.gnu.org/software/diffutils/manual/html_node/Invoking-cmp.html)
- [OCI Image Spec 1.1.1, Content Descriptors](https://github.com/opencontainers/image-spec/blob/v1.1.1/descriptor.md)
- [BSI TR-03183-2 v2.1.0](https://www.bsi.bund.de/SharedDocs/Downloads/EN/BSI/Publications/TechGuidelines/TR03183/BSI-TR-03183-2_v2_1_0.pdf?__blob=publicationFile&v=6)
- [Схема CycloneDX 1.6](https://cyclonedx.org/schema/bom-1.6.schema.json)
