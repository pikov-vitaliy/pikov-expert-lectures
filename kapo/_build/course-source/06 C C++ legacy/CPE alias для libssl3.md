---
title: "Как связать libssl.so.3 с пакетом и записью об уязвимости"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, cpe, alias, nvd, openssl]
status: ready
updated: 2026-12-26
---

# Как связать libssl.so.3 с пакетом и записью об уязвимости

В Debian 12 для amd64 файл `/usr/lib/x86_64-linux-gnu/libssl.so.3` входит в пакет `libssl3`. Исходный пакет называется `openssl`. Это проверяемая связь для указанной ветки и архитектуры. По одному имени `libssl.so.3` установить владельца файла в другом образе нельзя.

## Проверка установленной версии

```bash
dpkg-query -S /usr/lib/x86_64-linux-gnu/libssl.so.3
dpkg-query -W -f='${binary:Package} ${Version} ${source:Package} ${source:Version}\n' libssl3:amd64
```

Сверьте статус и редакцию пакета с данными Debian Security Tracker для `openssl` в нужной ветке. Исправление могло быть перенесено без перехода на следующую версию исходного проекта.

## Когда допустимо добавить CPE

Установите, какой продукт описывает конкретный бюллетень и какие версии он охватывает. В таблице соответствий храните идентификатор CPE, его источник, границы действия и обоснование. Если связь основана лишь на сходстве названий, оставьте её кандидатом.

Контрольный случай для практикума – две разные сборки с одинаковым SONAME. Присвойте им разные записи, пока равенство файлов и происхождение не проверены.

## Связанные материалы

- [[01 Курс/М04 Идентификаторы компонентов и уязвимостей/00 Карта модуля|М04. Идентификаторы компонентов и уязвимостей]] · [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П25. CPE alias worklist|П25. Как проверить соответствие компонента записи CPE]] · [[03 Практикум/П24. PURL нормализация и private qualifiers|П24. Какие поля PURL нельзя потерять при нормализации]]
- [[05 Нормативка/БДУ ФСТЭК России|БДУ ФСТЭК России]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]]
- [[06 C C++ legacy/dpkg apt metadata|Как проверить пакет Debian и его лицензионные сведения]] · [[06 C C++ legacy/version normalization|Как сравнивать версии Debian и RPM]] · [[06 C C++ legacy/detection accuracy|Как измерить точность и полноту инвентаризации]]

## Источники

- [Debian 12, файлы libssl3 для amd64](https://packages.debian.org/bookworm/amd64/libssl3/filelist)
- [Debian 12, пакет libssl3](https://packages.debian.org/bookworm/amd64/libs/libssl3)
- [Debian Security Tracker, openssl](https://security-tracker.debian.org/tracker/source-package/openssl)
- [Debian, dpkg-query(1)](https://manpages.debian.org/bookworm/dpkg/dpkg-query.1.en.html)
- [NIST IR 7695, CPE Naming 2.3](https://csrc.nist.gov/pubs/ir/7695/final)
- [Debian, FAQ по безопасности](https://www.debian.org/security/faq)
