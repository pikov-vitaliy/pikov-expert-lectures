---
title: "Кросс-компиляция и целевая среда"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, cross-compile, сборка, elf]
status: ready
updated: 2026-12-26
---

# Кросс-компиляция и целевая среда

Программа может собираться на машине одной архитектуры для устройства другой. Заголовки и библиотеки сборщик может брать из отдельного дерева `sysroot`, тогда как при запуске устройство использует установленную файловую систему.

## Три проверки

```bash
readelf -h ./app
readelf -d ./app
dpkg-query --admindir=./rootfs/var/lib/dpkg -W -f='${db:Status-Status} ${binary:Package} ${Version} ${Architecture}\n'
```

Первые команды помогают определить архитектуру и прямые динамические зависимости поддерживаемого ELF. Последний запрос подходит для подготовленной копии целевой системы с базой dpkg в указанном каталоге. При её отсутствии запросите опись из процесса сборки образа. Отфильтруйте установленные пакеты по статусу перед окончательным подсчётом.

## Что оставить в материалах проверки

Сохраните конфигурацию инструментов, значение `CMAKE_SYSROOT` или параметр `--sysroot`, карту компоновки и идентификатор целевого образа. Проверьте также явные пути поиска вне `sysroot`.

Если библиотека есть в наборе разработки и отсутствует на устройстве, оцените, включили ли код статически или забыли положить необходимый файл. По базе пакетов компьютера аналитика на этот вопрос ответить нельзя.

## Связанные материалы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]] · [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]] · [[03 Практикум/П25. CPE alias worklist|П25. Как проверить соответствие компонента записи CPE]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/ELF и разделы dynamic|Динамические записи ELF и поиск библиотек]] · [[06 C C++ legacy/ldd readelf objdump|Когда применять readelf, objdump и ldd]] · [[06 C C++ legacy/Astra Debian RPM среды|Как найти пакет по пути библиотеки в DEB- и RPM-средах]] · [[06 C C++ legacy/dpkg apt metadata|Как проверить пакет Debian и его лицензионные сведения]]

## Источники

- [GCC, Directory Options](https://gcc.gnu.org/onlinedocs/gcc/Directory-Options.html)
- [CMake, CMAKE_SYSROOT](https://cmake.org/cmake/help/latest/variable/CMAKE_SYSROOT.html)
- [GNU Binutils, readelf](https://sourceware.org/binutils/docs/binutils/readelf.html)
- [Debian, dpkg-query(1)](https://manpages.debian.org/bookworm/dpkg/dpkg-query.1.en.html)
- [Linux man-pages, ld.so(8)](https://man7.org/linux/man-pages/man8/ld.so.8.html)
