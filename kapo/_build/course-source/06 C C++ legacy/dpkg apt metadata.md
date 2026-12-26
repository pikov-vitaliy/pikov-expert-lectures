---
title: "Как проверить пакет Debian и его лицензионные сведения"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, dpkg, apt, deb, mapping, elf]
status: ready
updated: 2026-12-26
---

# Как проверить пакет Debian и его лицензионные сведения

Запись о пакете в доступном репозитории и запись об установленном пакете могут относиться к разным версиям. Начните с конкретного пути в целевой системе.

## Пример для Debian 12 amd64

```bash
dpkg-query -S /usr/lib/x86_64-linux-gnu/libssl.so.3
dpkg-query -W -f='${db:Status-Status} ${binary:Package} ${Version} ${Architecture} ${source:Package} ${source:Version}\n' libssl3:amd64
apt-cache policy libssl3
```

Проверьте, что статус равен `installed`. Для типизированного PURL используйте имя двоичного пакета, исходную строку его версии, пространство имён дистрибутива и архитектуру. Для отдельной записи исходного пакета предусмотрен признак `arch=source`. Корректное кодирование поручите библиотеке PURL.

## Два ограничения

1. `dpkg-query -S` ищет путь по базе. Уточните, как он записан, где находятся символические ссылки и не был ли файл заменён. Отсутствие результата не устанавливает происхождение.
2. Файл `/usr/share/doc/libssl3/copyright` следует прочитать полностью с учётом ссылок на тексты лицензий. Первая строка может описывать формат документа. Для решения проверьте условия именно тех файлов, которые входят в поставку.

## Связанные материалы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]] · [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]]
- [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]] · [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]]
- [[05 Нормативка/CISA Minimum Elements for SBOM|CISA Minimum Elements for SBOM]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/Astra Debian RPM среды|Как найти пакет по пути библиотеки в DEB- и RPM-средах]] · [[06 C C++ legacy/CPE alias для libssl3|Как связать libssl.so.3 с пакетом и записью об уязвимости]] · [[06 C C++ legacy/version normalization|Как сравнивать версии Debian и RPM]] · [[06 C C++ legacy/unresolved libraries|Что делать с неопознанной библиотекой]]

## Источники

- [Debian, dpkg-query(1)](https://manpages.debian.org/bookworm/dpkg/dpkg-query.1.en.html)
- [Debian, apt-cache(8)](https://manpages.debian.org/bookworm/apt/apt-cache.8.en.html)
- [Debian Policy Manual, §12.5](https://www.debian.org/doc/debian-policy/ch-docs.html)
- [Package URL, тип deb](https://raw.githubusercontent.com/package-url/purl-spec/main/types/deb-definition.json)
- [Debian 12, файлы libssl3 для amd64](https://packages.debian.org/bookworm/amd64/libssl3/filelist)
