---
title: "Санитайзеры в проверках C и C++"
type: "cpp-handbook"
tags: [c-cpp, legacy, справочник, sanitizers, ci]
status: ready
updated: 2026-12-26
---

# Санитайзеры в проверках C и C++

Санитайзеры помогают обнаружить ошибки на выполненных путях. AddressSanitizer выявляет ряд ошибок доступа к памяти, UndefinedBehaviorSanitizer проверяет выбранные случаи неопределённого поведения, ThreadSanitizer ищет гонки данных.

## Отдельная тестовая сборка

Пример для доверенного проекта с тестами CTest, совместимыми версиями Clang и CMake и генератором с одной конфигурацией. Включайте параметры и для C, и для C++. Средства диагностики должны участвовать также в окончательной компоновке через драйвер компилятора.

Скобки запускают команды в отдельной оболочке. Без них `set -e` закроет ваш терминал при первом ненулевом коде.

```bash
(
set -eu
flags="-O1 -g -fno-omit-frame-pointer -fsanitize=address,undefined -fno-sanitize-recover=undefined"
cmake -S . -B build-san -DCMAKE_C_COMPILER=clang -DCMAKE_CXX_COMPILER=clang++ \
  -DCMAKE_BUILD_TYPE=Debug -DCMAKE_C_FLAGS="$flags" -DCMAKE_CXX_FLAGS="$flags"
cmake --build build-san --verbose
ctest --test-dir build-san --output-on-failure --no-tests=error
)
```

В этом примере `CMAKE_C_FLAGS` и `CMAKE_CXX_FLAGS` действуют и при вызовах драйверов для компоновки. Проверьте фактические команды. Для TSan создайте отдельную конфигурацию. GCC не допускает совместное использование `-fsanitize=thread` и `-fsanitize=address`.

## Что доказывают пройденные тесты

Сохраните перечень выполненных тестов и сведения о том, какие библиотеки пересобраны с диагностикой. Добавьте обычный вход и допустимый отрицательный тест, например пустой документ, который парсер должен отклонить. Для готовой библиотеки без инструментирования укажите ограничения. Связь с процессом проверки исполняемого кода описана в SSDF 1.1, PW.8.2.

## Связанные материалы

- [[01 Курс/М09 C и C++ legacy без дисциплины пакетного менеджера/00 Карта модуля|М09. Как восстановить состав приложения C и C++]]
- [[03 Практикум/П16. GitLab CI security gate|П16. Три обязательные проверки в GitLab CI]] · [[03 Практикум/П19. C C++ make build inventory|П19. От заголовка до библиотеки в GNU make]]
- [[05 Нормативка/ГОСТ Р 56939-2024|ГОСТ Р 56939-2024]] · [[05 Нормативка/NIST SP 800-218 SSDF|NIST SP 800-218 SSDF]]
- [[06 C C++ legacy/secure compiler flags|Как проверить параметры защитной сборки ELF]] · [[06 C C++ legacy/CERT MISRA рядом с SCA|Как сопоставить результаты CERT, MISRA и SCA]] · [[06 C C++ legacy/vendored source|Сторонние исходники в дереве проекта]] · [[06 C C++ legacy/ручные third_party каталоги|Как проверить содержимое third_party]]

## Источники

- [Clang, AddressSanitizer](https://clang.llvm.org/docs/AddressSanitizer.html)
- [Clang, UndefinedBehaviorSanitizer](https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html)
- [Clang, ThreadSanitizer](https://clang.llvm.org/docs/ThreadSanitizer.html)
- [GCC, Instrumentation Options](https://gcc.gnu.org/onlinedocs/gcc/Instrumentation-Options.html)
- [CMake, языковые флаги компилятора](https://cmake.org/cmake/help/latest/variable/CMAKE_LANG_FLAGS.html)
- [CTest, запуск тестов](https://cmake.org/cmake/help/latest/manual/ctest.1.html)
- [NIST SP 800-218, SSDF 1.1](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf)
