---
title: "Какие зависимости задаёт target_link_libraries"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, cmake, сборка]
status: ready
updated: 2026-12-26
---

# Какие зависимости задаёт target_link_libraries

CMake принимает имена целей, абсолютные пути, простые имена библиотек и другие допустимые элементы. Если `ssl` не обозначает цель, на обычной платформе GNU/Linux оно может превратиться в `-lssl`. Конкретный файл зависит от окружения и параметров компоновки.

## Найденные библиотеки

Фрагмент для проекта с уже созданной целью `app`. У OpenSSL и zlib разные модули поиска.

```cmake
find_package(OpenSSL REQUIRED COMPONENTS SSL)
find_package(ZLIB REQUIRED)
target_link_libraries(app PRIVATE OpenSSL::SSL ZLIB::ZLIB)
```

`PRIVATE` задаёт связь для самой цели, `PUBLIC` также передаёт требования потребителям, `INTERFACE` относится к интерфейсу для потребителей. У статических библиотек даже закрытая зависимость может понадобиться при окончательной компоновке. Эти слова не определяют способ распространения кода и лицензию.

## Сверка с результатом

```bash
cmake -S . -B build --graphviz=deps.dot
cmake --build build --target app --verbose
```

Сопоставьте граф целей, выбранную конфигурацию, значения импортированных целей и журнал компоновки. Затем проверьте карту компоновки и динамический раздел полученного ELF. Запишите отдельно, какой файл использовали при сборке и какой предоставляется в целевой среде.

## Связанные материалы

- Установка и короткая проверка: [[04 Инструменты/CMake|CMake]]
- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П20. CMake dependency graph|П20. Что показывает граф CMake]] · [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]] · [[03 Практикум/П31. Пилот CodeScoring make CMake qmake|П31. Пилот CodeScoring: сборка с Make, CMake и qmake]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/компиляция и линковка|Что фиксировать при компиляции и компоновке]] · [[06 C C++ legacy/динамическая линковка|Как установить версию динамической библиотеки]] · [[06 C C++ legacy/ldd readelf objdump|Когда применять readelf, objdump и ldd]] · [[06 C C++ legacy/Conan recipe package id graph|Как читать граф Conan 2]]

## Источники

- [CMake, target_link_libraries](https://cmake.org/cmake/help/latest/command/target_link_libraries.html)
- [CMake, FindOpenSSL](https://cmake.org/cmake/help/latest/module/FindOpenSSL.html)
- [CMake, FindZLIB](https://cmake.org/cmake/help/latest/module/FindZLIB.html)
- [CMake, интерфейс командной строки](https://cmake.org/cmake/help/latest/manual/cmake.1.html)
- [CMake, CMAKE_EXPORT_COMPILE_COMMANDS](https://cmake.org/cmake/help/latest/variable/CMAKE_EXPORT_COMPILE_COMMANDS.html)
- [GNU ld, Options](https://sourceware.org/binutils/docs/ld/Options.html)
