---
title: "Как проверить содержимое third_party"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, third-party, include-path, слепая-зона]
status: ready
updated: 2026-12-26
---

# Как проверить содержимое third_party

Каталог `third_party` может содержать заголовки, исходники, готовые библиотеки и материалы, которые не используются в конкретной конфигурации. Сделайте две описи. Одна относится к дереву исходников, другая к передаваемому продукту.

## Первичный осмотр

В учебном примере выбран каталог с обычными именами файлов и архивом `libdemo.a`.

```bash
find third_party -type f \( -name '*.h' -o -name '*.hpp' -o -name '*.a' -o -name '*.so*' \) -print
ar t third_party/lib/libdemo.a
nm -C --defined-only third_party/lib/libdemo.a
```

Поиск ограничен выбранными расширениями. Для полной описи проверьте также символические ссылки, файлы без известных расширений, вложенные архивы и каталоги поставки SDK.

## Проверка кандидатов

Флаги `-I` и `-L` показывают, где выполнялся поиск. Конкретный заголовок уточните по данным препроцессора, выбранный модуль архива по карте компоновки. Версию подтверждайте независимо для заголовков и готовой библиотеки.

Если файл не участвовал в сборке, но отправляется в составе исходного комплекта, его происхождение и лицензию всё равно нужно оценить. В SSDF 1.1 для контроля сторонних компонентов применима задача PW.4.4.

## Связанные материалы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]] · [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/build logs как аудиторский артефакт|Что подтверждает журнал сборки]] · [[06 C C++ legacy/dpkg apt metadata|Как проверить пакет Debian и его лицензионные сведения]] · [[06 C C++ legacy/hash-based identification|Что подтверждает хеш файла]] · [[06 C C++ legacy/unresolved libraries|Что делать с неопознанной библиотекой]] · [[06 C C++ legacy/vendored source|Сторонние исходники в дереве проекта]] · [[06 C C++ legacy/pkg-config и файлы pc|Как читать сведения pkg-config]] · [[06 C C++ legacy/stripped binaries|Как исследовать ELF после удаления символов]]

## Источники

- [GCC, Directory Options](https://gcc.gnu.org/onlinedocs/gcc/Directory-Options.html)
- [GNU ld, Options](https://sourceware.org/binutils/docs/ld/Options.html)
- [GNU Binutils, ar](https://sourceware.org/binutils/docs/binutils/ar-cmdline.html)
- [GNU Binutils, nm](https://sourceware.org/binutils/docs/binutils/nm.html)
- [NIST SP 800-218, SSDF 1.1](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf)
