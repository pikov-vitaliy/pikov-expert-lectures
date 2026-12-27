---
title: "ldd readelf LIEF"
type: tool
tool: "ldd / readelf / LIEF"
category: cpp-build
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# ldd readelf LIEF

## Динамические зависимости ELF

GNU readelf показывает записи динамической секции ELF. В `DT_NEEDED` перечислены требуемые разделяемые объекты. Утилита `ldd` показывает разрешение зависимостей в конкретной среде. Библиотека LIEF позволяет программно исследовать двоичные форматы, включая ELF, PE и Mach-O.

## Установка

`readelf` входит в GNU Binutils, `ldd` – в glibc, в Linux они обычно уже есть. LIEF ставится отдельно: последний выпуск на 26 декабря 2026 года – 1.0.0 от 12 июля, лицензия Apache-2.0.

```bash
sudo apt install binutils gcc python3-venv
python3 -m venv ~/lief-venv && . ~/lief-venv/bin/activate
pip install lief
readelf --version
ldd --version
python -c 'import lief; print(lief.__version__)'
```

Все три средства читают локальный файл, сеть им не нужна.

## Учебная проверка

Соберите одну и ту же программу дважды: с разделяемыми библиотеками и статически.

```bash
mkdir -p ~/elf-lab && cd ~/elf-lab
printf '%s\n' '#include <math.h>' 'int main(void) { return cos(0.0) != 1.0; }' > main.c
gcc -O0 -fno-builtin main.c -lm -Wl,-Map=app.map -o app
gcc -O0 -fno-builtin -static main.c -lm -Wl,-Map=app-static.map -o app-static
readelf -d ./app | grep NEEDED
readelf -d ./app-static
ldd ./app
python -c 'import lief; print([list(lief.parse(n).libraries) for n in ("app", "app-static")])'
```

`ldd` запускайте только для файлов, которые собрали сами: она может выполнить код проверяемой программы.

Разделите имена требуемых библиотек и сведения о фактических файлах на целевой системе. Найдите `libm` в обеих картах компоновки. Определите, для каких библиотек нужны данные пакетного менеджера или сборки.

## Что должно получиться

Для `app` в динамической секции две строки `NEEDED`: `libm.so.6` и `libc.so.6`. Те же имена возвращает LIEF, а `ldd` добавляет пути к файлам на этой машине. Для `app-static` команда `readelf -d` отвечает, что динамической секции нет, LIEF возвращает пустой список. Библиотеки при этом внутри файла, их видно в `app-static.map`.

Строк `NEEDED` нет не только у статической программы, поэтому пустой ответ ещё не означает, что стороннего кода нет. Когда какую утилиту применять, показано в заметке [[06 C C++ legacy/ldd readelf objdump|Когда применять readelf, objdump и ldd]].

## Границы вывода

Не запускайте `ldd` для недоверенного файла. Согласно руководству Linux, в отдельных условиях это может привести к выполнению кода. Анализ сторонних файлов проводите изолированно. В `DT_NEEDED` не будет самостоятельной записи о статически включённой библиотеке.

## Связанные темы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[П22. ELF dynamic dependencies]]
- [[П23. Статическая линковка как слепая зона]]
- [[П19. C C++ make build inventory]]
- [[П25. CPE alias worklist]]
- [[04 Инструменты/blint]]
- [[04 Инструменты/qmake]]
- [[04 Инструменты/pkg-config]]

## Источники

- <https://man7.org/linux/man-pages/man1/ldd.1.html>
- <https://sourceware.org/binutils/docs/binutils/readelf.html>
- <https://lief.re/>
- <https://lief.re/doc/stable/installation.html>
