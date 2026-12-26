---
title: "qmake"
type: tool
tool: "qmake"
category: cpp-build
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# qmake

## От проекта qmake к библиотеке

В проекте qmake переменная `QT` задаёт используемые модули Qt, `LIBS` задаёт библиотеки и параметры линковки, `INCLUDEPATH` влияет на поиск заголовочных файлов.

## Установка

qmake поставляется вместе с Qt. В Debian 12 программа для Qt 6 входит в пакет `qmake6`, а модули Qt для разработки – в `qt6-base-dev`. Без них qmake остановится на строке `QT = core network` с сообщением `Unknown module(s) in QT`. Сеть нужна только для установки.

```bash
sudo apt install build-essential qmake6 qt6-base-dev zlib1g-dev
qmake6 --version
```

## Учебная проверка

Создайте проект из двух файлов. Программа использует модуль Qt для сети и zlib:

```bash
mkdir -p ~/qmake-lab && cd ~/qmake-lab
cat > net.pro <<'PRO'
TEMPLATE = app
SOURCES += main.cpp
QT = core network
unix:LIBS += -lz
PRO
cat > main.cpp <<'CPP'
#include <QTcpSocket>
#include <zlib.h>

int main() {
    QTcpSocket socket;
    return zlibVersion()[0] == 0;
}
CPP
qmake6 net.pro
make 2>&1 | tee build.log
readelf -d net | grep NEEDED
```

Найдите в `build.log` команду компоновки. Для каждой библиотеки укажите, откуда взялось требование и какой файл выбрал компоновщик. Затем создайте сценарий для отладочной сборки командой `qmake6 CONFIG+=debug net.pro -o Makefile.debug` и сравните два файла.

## Что должно получиться

В строке компоновки есть `libQt6Network.so`, `libQt6Core.so` и `-lz`. Библиотеки Qt пришли из строки `QT`, zlib – из `LIBS`. Среди строк `NEEDED` видны `libQt6Network.so.6`, `libQt6Core.so.6` и `libz.so.1`. В отладочном варианте меняются параметры компиляции, `-g` вместо `-O2`, список библиотек тот же.

Условие `unix:` действует только на Unix, в сборке для Windows `-lz` не появится. Опыт выполнен в Debian 12 с Qt 6.4.2. Разбор старого проекта – в заметке [[06 C C++ legacy/qmake и legacy Qt|Сборка старого проекта Qt с qmake]].

## Границы вывода

Условная строка для Unix не даёт оснований включать ту же библиотеку в состав всех сборок. По флагу `-lz` нельзя установить точную версию, фактическое происхождение или наличие исправлений.

## Связанные темы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[П31. Пилот CodeScoring make CMake qmake]]
- [[П19. C C++ make build inventory]]
- [[П22. ELF dynamic dependencies]]
- [[04 Инструменты/CMake]]
- [[04 Инструменты/ldd readelf LIEF]]
- [[04 Инструменты/pkg-config]]

## Источники

- <https://doc.qt.io/qt-6/qmake-variable-reference.html>
