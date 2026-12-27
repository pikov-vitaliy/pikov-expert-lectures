---
title: "Как проверить параметры защитной сборки ELF"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, hardening, evidence]
status: ready
updated: 2026-12-26
---

# Как проверить параметры защитной сборки ELF

В SSDF 1.1, PW.6, описан выбор и настройка средств сборки для защиты исполняемого кода. Конкретный набор флагов зависит от платформы. Для учебного примера выбраны GNU/Linux, GCC, glibc и GNU ld, а целью служит исполняемая программа.

Сохраните учебный файл `main.c`. Функция `strcpy` взята нарочно, чтобы сработали обе проверки.

```c
#include <stdio.h>
#include <string.h>

int main(int argc, char **argv) {
    char buf[16];
    if (argc > 1) { strcpy(buf, argv[1]); puts(buf); }
    return 0;
}
```

## Пример команд для доверенного main.c

Скобки запускают команды в отдельной оболочке. Без них `set -e` закроет ваш терминал при первом ненулевом коде.

```bash
(
set -eu
gcc -O2 -U_FORTIFY_SOURCE -D_FORTIFY_SOURCE=2 -fstack-protector-strong -fPIE -c main.c -o main.o
gcc -fPIE -pie -Wl,-z,relro,-z,now,-z,noexecstack main.o -o app
readelf -hW ./app
readelf -lW ./app
readelf -dW ./app
readelf --dyn-syms -W ./app
)
```

В выводе `readelf --dyn-syms` ожидаются `__stack_chk_fail` и `__strcpy_chk`. Для сравнения пересоберите файл с `-U_FORTIFY_SOURCE -fno-stack-protector`: вместо них останется обычная `strcpy`. Просто убрать защитные флаги мало. В Ubuntu 24.04 с GCC 13.3 обе защиты включены по умолчанию, и результат не изменится.

Параметр `-U_FORTIFY_SOURCE` снимает значение, которое мог задать дистрибутив. Без него GCC может предупредить о повторном определении макроса.

Поддержку `_FORTIFY_SOURCE=3` уточните для конкретных версий компилятора и libc. В этой конфигурации уровень 2 выбран как пример. Встроенные проверки зависят от того, может ли компилятор определить размер объекта.

## Как читать признаки

| Проверка | Что установить |
|---|---|
| PIE | `ET_DYN` возможен и у разделяемой библиотеки. Сверьте назначение цели, `-pie`, заголовки и флаг `PIE` в `FLAGS_1`, если он доступен |
| RELRO | Найдите `GNU_RELRO` в заголовках сегментов. Для полного RELRO проверьте также немедленное связывание по `BIND_NOW` или `NOW` |
| Стек | Проверьте разрешения сегмента `GNU_STACK`. Отсутствие признака исполнения относится к стеку этого объекта |
| Защита стека и libc | Ссылки на `__stack_chk_fail` и функции с окончанием `_chk` дают дополнительные признаки. Их отсутствие не доказывает отключение флагов |

Проверьте параметры также у поставляемых библиотек. Флаги финальной программы не меняют уже скомпилированный код из чужого архива.

## Связанные материалы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]] · [[03 Практикум/П40. Огнестойкость РБПО и SCA процесс|П40. Устойчивость процессов РБПО и SCA при сбое]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/sanitizers in CI|Санитайзеры в проверках C и C++]] · [[06 C C++ legacy/CERT MISRA рядом с SCA|Как сопоставить результаты CERT, MISRA и SCA]] · [[06 C C++ legacy/stripped binaries|Как исследовать ELF после удаления символов]] · [[06 C C++ legacy/debug symbols как evidence|Как интерпретировать символы и отладочные данные]]

## Источники

- [GCC, Instrumentation Options](https://gcc.gnu.org/onlinedocs/gcc/Instrumentation-Options.html)
- [GNU C Library, Source Fortification](https://sourceware.org/glibc/manual/latest/html_node/Source-Fortification.html)
- [GCC, Link Options](https://gcc.gnu.org/onlinedocs/gcc/Link-Options.html)
- [GNU ld, Options](https://sourceware.org/binutils/docs/ld/Options.html)
- [GNU Binutils, readelf](https://sourceware.org/binutils/docs/binutils/readelf.html)
- [GNU C Library, рекомендации для загрузчика](https://sourceware.org/glibc/manual/latest/html_node/Dynamic-Linker-Hardening.html)
- [NIST SP 800-218, SSDF 1.1](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf)
