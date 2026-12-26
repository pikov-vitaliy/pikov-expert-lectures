---
title: "Что фиксируют манифест и версии vcpkg"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, vcpkg, сборка]
status: ready
updated: 2026-12-26
---

# Что фиксируют манифест и версии vcpkg

В режиме манифеста `vcpkg.json` задаёт зависимости проекта. Базовая ревизия реестра определяет исходные версии для выбора, а требования к минимальным версиям и `overrides` могут изменить результат. Это не готовый перечень всех реально использованных компонентов.

## Минимальный учебный манифест

```json
{
  "name": "demo-app",
  "version-string": "0.1.0",
  "dependencies": ["openssl", "fmt", "zlib"]
}
```

Здесь намеренно не закреплена ревизия встроенного реестра. Для конкретного выпуска проверьте фактический `builtin-baseline`, источники в `vcpkg-configuration.json`, переопределения и наложения портов. Сохраните целевой и сборочный триплеты, выбранные функции и ревизии реестров.

## Как проверить установленный пакет

По документации vcpkg файл `vcpkg.spdx.json` формируется для установленного пакета в каталоге `share` соответствующего триплета. Для стандартного дерева установки режима манифеста поиск показан ниже.

```bash
find vcpkg_installed -type f -name vcpkg.spdx.json -print
```

В найденных документах различайте данные самого порта и двоичного пакета. Сравните их с картой компоновки и файлами поставки. Установка библиотеки в рабочую среду не означает, что она вошла в каждый продукт.

## Связанные материалы

- Установка и короткая проверка: [[04 Инструменты/vcpkg|vcpkg]]
- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]] · [[03 Практикум/П04. Генерация SBOM через cdxgen для C C++|П04. Генерация SBOM через cdxgen для C/C++]] · [[03 Практикум/П21. Conan graph и package identity|П21. Как Conan различает сборки одного пакета]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/SPDX ISO IEC 5962|SPDX, ISO/IEC 5962]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/Conan recipe package id graph|Как читать граф Conan 2]] · [[06 C C++ legacy/CMake target_link_libraries|Какие зависимости задаёт target_link_libraries]] · [[06 C C++ legacy/статическая линковка|Как проверить включение кода из статического архива]] · [[06 C C++ legacy/version normalization|Как сравнивать версии Debian и RPM]]

## Источники

- [vcpkg, режим манифеста](https://learn.microsoft.com/en-us/vcpkg/concepts/manifest-mode)
- [vcpkg, управление версиями](https://learn.microsoft.com/en-us/vcpkg/users/versioning)
- [vcpkg, поля манифеста](https://learn.microsoft.com/en-us/vcpkg/reference/vcpkg-json)
- [vcpkg, триплеты](https://learn.microsoft.com/en-us/vcpkg/concepts/triplets)
- [vcpkg, Software Bill of Materials](https://learn.microsoft.com/en-us/vcpkg/reference/software-bill-of-materials)
