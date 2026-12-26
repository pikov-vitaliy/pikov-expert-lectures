---
title: "CMake"
type: tool
tool: "CMake"
category: cpp-build
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# CMake

## Команды компиляции и связи целей

В CMake команда `target_link_libraries` задаёт зависимости целей и параметры линковки. Переменная `CMAKE_EXPORT_COMPILE_COMMANDS` позволяет получить команды компиляции единиц трансляции для генераторов Makefile и Ninja.

## Установка

На 26 декабря 2026 года последний выпуск – 4.5.2 от 18 декабря, лицензия BSD-3-Clause. В Debian 12 пакет старше, 3.25.1, для примера его достаточно.

```bash
sudo apt install cmake ninja-build g++ jq
cmake --version
ninja --version
```

Для Windows и macOS установщики лежат на сайте CMake. Самой программе сеть не нужна, но сценарий проекта может загружать зависимости.

## Учебная проверка

Создайте проект из двух файлов. Из `main.c` собираются две программы с разными параметрами:

```bash
mkdir -p ~/cmake-lab && cd ~/cmake-lab
printf '%s\n' 'int demo(void) { return 7; }' > demo.c
printf '%s\n' 'int demo(void);' 'int main(void) { return demo() != 7; }' > main.c
cat > CMakeLists.txt <<'CMAKE'
cmake_minimum_required(VERSION 3.20)
project(Inventory LANGUAGES C)
add_library(demo STATIC demo.c)
add_executable(app main.c)
add_executable(app_trace main.c)
target_compile_definitions(app_trace PRIVATE TRACE=1)
target_link_libraries(app PRIVATE demo)
target_link_libraries(app_trace PRIVATE demo)
CMAKE
cmake -S . -B build -G Ninja -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
cmake --build build --verbose | tee build.log
jq -r '.[] | [.file, .command] | @tsv' build/compile_commands.json
```

Сопоставьте команды компиляции с командами компоновки в `build.log`. Объясните, какая библиотека видна только на втором шаге.

## Что должно получиться

В `build/compile_commands.json` три записи на два файла: `demo.c` встречается один раз, `main.c` – два, во второй команде есть `-DTRACE=1`. Записи соответствуют командам компиляции выбранной конфигурации, поэтому один файл может попасть туда несколько раз, а исключённый из сборки файл не попадёт совсем.

Архива `libdemo.a` в этих записях нет, он виден в строках компоновки в `build.log`. Что именно задаёт `target_link_libraries`, разобрано в заметке [[06 C C++ legacy/CMake target_link_libraries|Какие зависимости задаёт target_link_libraries]].

## Границы вывода

В базе команд компиляции нет полного перечня команд линковки. Для статической библиотеки дополнительно проверьте карту компоновки. Перечень путей и поисковых каталогов в журнале может раскрыть структуру среды разработки, поэтому подготовьте обезличенный пример.

## Связанные темы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[01 Курс/М05 Инструменты генерации SBOM/00 Карта модуля|М05. Инструменты генерации SBOM]]
- [[П20. CMake dependency graph]]
- [[П19. C C++ make build inventory]]
- [[П31. Пилот CodeScoring make CMake qmake]]
- [[04 Инструменты/Conan]]
- [[04 Инструменты/vcpkg]]
- [[04 Инструменты/pkg-config]]
- [[04 Инструменты/cdxgen]]

## Источники

- <https://cmake.org/cmake/help/latest/variable/CMAKE_EXPORT_COMPILE_COMMANDS.html>
- <https://cmake.org/cmake/help/latest/command/target_link_libraries.html>
- <https://cmake.org/download/>
