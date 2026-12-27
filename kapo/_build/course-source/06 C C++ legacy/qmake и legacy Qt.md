---
title: "Сборка старого проекта Qt с qmake"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, qmake, qt, сборка]
status: ready
updated: 2026-12-26
---

# Сборка старого проекта Qt с qmake

Файл проекта `.pro` может подключать модули Qt через `QT`, добавлять библиотеки через `LIBS` и задавать каталоги заголовков в `INCLUDEPATH`. Проверьте также подключённые файлы `.pri` и условия, которые действуют для целевой платформы.

## Пример фрагмента проекта

```text
QT += core network
LIBS += -L./lib -lcrypto
INCLUDEPATH += ./include
```

Само объявление `network` не устанавливает номер версии библиотеки. В том же окружении запросите параметры выбранного исполняемого файла qmake и прочитайте записи готового ELF.

```bash
qmake -query QT_VERSION
qmake -query QT_INSTALL_LIBS
readelf -dW ./app
```

## Как сверить результаты

Сопоставьте версию комплекта Qt, настройки целевой платформы, созданный Makefile, команду компоновки и фактически поставленные библиотеки. Отдельно учтите плагины, которые приложение загружает по конфигурации.

Статус поддержки установите по документам поставщика конкретной ветки и условиям сопровождения. Номер основной версии сам по себе не показывает, получает ли эта сборка исправления через дистрибутив.

## Связанные материалы

- Установка и короткая проверка: [[04 Инструменты/qmake|qmake]]
- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П31. Пилот CodeScoring make CMake qmake|П31. Пилот CodeScoring: сборка с Make, CMake и qmake]] · [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]] · [[03 Практикум/П22. ELF dynamic dependencies|П22. Как найти пакет по динамической зависимости ELF]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/BSI TR-03183-2 v2.1.0|BSI TR-03183-2 v2.1.0]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/CMake target_link_libraries|Какие зависимости задаёт target_link_libraries]] · [[06 C C++ legacy/динамическая линковка|Как установить версию динамической библиотеки]] · [[06 C C++ legacy/ldd readelf objdump|Когда применять readelf, objdump и ldd]] · [[06 C C++ legacy/dpkg apt metadata|Как проверить пакет Debian и его лицензионные сведения]]

## Источники

- [Qt 6, qmake Overview](https://doc.qt.io/qt-6/qmake-overview.html)
- [Qt 6, qmake, параметры окружения](https://doc.qt.io/qt-6/qmake-environment-reference.html)
- [GNU Binutils, readelf](https://sourceware.org/binutils/docs/binutils/readelf.html)
- [Linux man-pages, ld.so(8)](https://man7.org/linux/man-pages/man8/ld.so.8.html)
