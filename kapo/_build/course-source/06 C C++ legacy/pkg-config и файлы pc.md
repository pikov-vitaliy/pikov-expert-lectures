---
title: "Как читать сведения pkg-config"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, pkg-config, сборка]
status: ready
updated: 2026-12-26
---

# Как читать сведения pkg-config

Файл `.pc` сообщает параметры, с которыми потребитель может использовать библиотеку. Это данные о модуле в выбранном окружении. Для вывода о конкретной сборке нужны также команды компилятора и компоновщика.

## Пример для libssl

При наличии соответствующего модуля сравните два набора параметров.

```bash
pkg-config --modversion libssl
pkg-config --variable=pcfiledir libssl
pkg-config --print-requires libssl
pkg-config --print-requires-private libssl
pkg-config --cflags --libs libssl
pkg-config --static --libs libssl
```

`Version` относится к выбранному описанию модуля. `Requires` перечисляет требуемые модули, а `Requires.private` и `Libs.private` могут добавлять зависимости и параметры для статической компоновки. Запрос `--static` изменяет вывод pkg-config и сам по себе не переключает компоновщик в статический режим.

## Как исключить ошибку окружения

Зафиксируйте путь к прочитанному `.pc`, значения `PKG_CONFIG_PATH` и `PKG_CONFIG_LIBDIR` и настройки целевой платформы. Если два каталога содержат разные описания одного модуля, повторите запрос с окружением действительной сборки. Версию библиотеки подтвердите по файлу и происхождению пакета.

## Связанные материалы

- Установка и короткая проверка: [[04 Инструменты/pkg-config|pkg-config]]
- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]] · [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]] · [[03 Практикум/П20. CMake dependency graph|П20. Что показывает граф CMake]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/ldd readelf objdump|Когда применять readelf, objdump и ldd]] · [[06 C C++ legacy/dpkg apt metadata|Как проверить пакет Debian и его лицензионные сведения]] · [[06 C C++ legacy/статическая линковка|Как проверить включение кода из статического архива]] · [[06 C C++ legacy/ручные third_party каталоги|Как проверить содержимое third_party]]

## Источники

- [Debian, pkg-config(1)](https://manpages.debian.org/bookworm/pkgconf/pkg-config.1.en.html)
- [freedesktop.org, pkg-config](https://wiki.freedesktop.org/Software/pkg-config/)
- [GCC, Directory Options](https://gcc.gnu.org/onlinedocs/gcc/Directory-Options.html)
- [GNU ld, Options](https://sourceware.org/binutils/docs/ld/Options.html)
