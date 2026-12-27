# Практикум: исследование C++ приложения с помощью libFuzzer

Учебное задание для слушателя курса по безопасной разработке ПО

**Цель работы:** освоить базовый цикл in-process фаззинга на примере простой C++ функции: подготовить harness для libFuzzer, собрать цель с санитайзерами, запустить фаззинг, воспроизвести найденное падение, понять первопричину и предложить исправление.

> ℹ️ Материал предназначен только для учебного стенда и собственного кода. Не запускайте фаззинг на чужом ПО, продуктах заказчика или сетевых сервисах без разрешения владельца и изоляции среды.

## 1. Что изучается в работе

| Тема | Практический результат |
|---|---|
| libFuzzer | Слушатель запускает фаззер через функцию LLVMFuzzerTestOneInput. |
| AddressSanitizer и UndefinedBehaviorSanitizer | Слушатель получает диагностический отчет о выходе за пределы стекового массива. |
| Корпус входных данных | Слушатель создает минимальные seed-файлы и наблюдает рост покрытия. |
| Root cause analysis | Слушатель связывает crash-файл с конкретной ошибкой в проверке длины. |

## 2. Требования к окружению

Рекомендуемая среда: Ubuntu Linux, WSL2 с Ubuntu или другая Linux-среда с Clang. Если Ubuntu на Windows ещё не стоит, поставьте её по разделу 2 методички [AFL++](https://dast.pikov.expert/practice/aflpp_fuzzing_windows10_student.html). Файл `src/main_libfuzzer.cpp` лежит в архиве с примерами, команды для распаковки – ниже.

```bash
sudo apt update
sudo apt install -y clang build-essential xxd
```

Проверьте компилятор:

```bash
clang++ --version
```

> ✅ Успешная проверка: команда выводит версию Clang. Для libFuzzer отдельный пакет обычно не нужен: runtime подключается через флаг `-fsanitize=fuzzer`.

### Возьмите архив с примерами

Если вы уже распаковали архив для практикума AFL++, второй раз этого делать не нужно: `src/main_libfuzzer.cpp` лежит в той же папке. Перейдите в неё командой `cd ~/fuzzing-lab/my-first-python-project`.

Если архива ещё нет, скачайте [my-first-python-project-v02.zip](https://dast.pikov.expert/downloads/my-first-python-project-v02.zip) и выполните в терминале Ubuntu:

```bash
sudo apt install -y unzip
mkdir -p ~/fuzzing-lab
cd ~/fuzzing-lab
cp '/mnt/c/Users/ИМЯ/Downloads/my-first-python-project-v02.zip' .
unzip -n my-first-python-project-v02.zip
cd my-first-python-project
mkdir -p build
ls src
```

`ИМЯ` – папка вашего пользователя Windows. Если вы работаете в Linux, скопируйте архив из своей папки загрузок. Последняя команда должна показать `main.cpp` и `main_libfuzzer.cpp`. Имя папки осталось от прежней версии, внутри код на C++. Все следующие команды выполняйте из этой папки.

На Ubuntu 24.04 LTS штатный Clang – версии 18, этого достаточно.

## 3. Исходный учебный код

Файл задания: `src/main_libfuzzer.cpp`. Он содержит функцию разбора простого бинарного формата и harness для libFuzzer.

```cpp
#include <cstdint>
#include <cstddef>
#include <iostream>

static int parse_demo_format(const uint8_t* data, size_t size) {
    if (size < 5) {
        return 0;
    }

    if (data[0] != 'F' || data[1] != 'U' || data[2] != 'Z' || data[3] != '1') {
        return 0;
    }

    uint8_t declared_size = data[4];
    char name[16] = {};

    for (uint8_t i = 0; i < declared_size && 5 + i < size; ++i) {
        name[i] = static_cast<char>(data[5 + i]);
    }

    if (name[0] == 'L' && name[1] == 'I' && name[2] == 'B') {
        std::cout << "interesting libFuzzer input\n";
    }

    return 0;
}

extern "C" int LLVMFuzzerTestOneInput(const uint8_t* data, size_t size) {
    parse_demo_format(data, size);
    return 0;
}
```

### 3.1. Формат входных данных

| Смещение | Поле | Назначение |
|---|---|---|
| 0..3 | FUZ1 | Magic-значение, по которому программа понимает, что файл относится к ожидаемому формату. |
| 4 | declared_size | Заявленная длина имени. Значение полностью контролируется входным файлом. |
| 5..N | name | Данные, которые программа копирует в локальный буфер char name[16]. |

> ⚠️ В коде намеренно оставлена ошибка: значение `declared_size` ограничивает цикл копирования, но не ограничивается размером массива `name`.

## 4. Подготовка корпуса

Создайте директории для сборки, корпуса и результатов:

```bash
mkdir -p build corpus findings
```

Создайте два начальных seed-файла. Первый проходит проверку magic, второй показывает фаззеру альтернативный короткий вход:

```
printf 'FUZ1\x01A' > corpus/seed1
printf 'hello' > corpus/seed2
```

Проверьте содержимое:

```
xxd -g 1 corpus/seed1
xxd -g 1 corpus/seed2
```

> 📋 Задание: объясните, почему seed с `FUZ1` полезнее случайной строки для быстрого поиска глубокой ветки кода.

## 5. Сборка цели для libFuzzer

Соберите fuzz target с libFuzzer, AddressSanitizer и UndefinedBehaviorSanitizer:

```bash
clang++ -std=c++17 -g -O1 \
  -fsanitize=fuzzer,address,undefined \
  src/main_libfuzzer.cpp \
  -o build/main_libfuzzer
```

Пояснение ключевых флагов:

| Флаг | Что делает |
|---|---|
| -fsanitize=fuzzer | Подключает libFuzzer runtime и добавляет собственный main фаззера. |
| -fsanitize=address | Находит ошибки памяти: выход за границы буфера, use-after-free и похожие дефекты. |
| -fsanitize=undefined | Находит часть случаев неопределенного поведения C/C++. |
| -g -O1 | Сохраняет отладочную информацию и оставляет оптимизацию, приемлемую для fuzzing-сборки. |

> ℹ️ В файле для libFuzzer не должно быть обычного `main()`, если используется `-fsanitize=fuzzer`. Точкой входа является `LLVMFuzzerTestOneInput`.

## 6. Запуск фаззинга

Запустите короткую fuzz-сессию:

```bash
./build/main_libfuzzer \
  -max_total_time=30 \
  -artifact_prefix=findings/ \
  corpus/
```

Что означают параметры:

| Параметр | Назначение |
|---|---|
| -max_total_time=30 | Остановить запуск через 30 секунд. Для занятия удобно ограничивать время. |
| -artifact_prefix=findings/ | Сохранять crash-файлы и другие артефакты в отдельную директорию. |
| corpus/ | Директория с начальными seed-файлами и расширяющимся корпусом. |

> ℹ️ Директория из `-artifact_prefix` должна существовать до запуска. Если её нет, libFuzzer не начинает работу и печатает `ERROR: The required directory "findings/" does not exist`. Поэтому в разделе 4 создаётся `findings`, а перед повторным прогоном в разделе 11 — `findings_after_fix`.

Типичный фрагмент вывода при обнаружении ошибки:

```
runtime error: index 16 out of bounds for type 'char[16]'
ERROR: AddressSanitizer: stack-buffer-overflow
WRITE of size 1
    #0 ... parse_demo_format ... src/main_libfuzzer.cpp
    #1 ... LLVMFuzzerTestOneInput ... src/main_libfuzzer.cpp
Test unit written to findings/crash-<hash>
```

> ✅ Успешный результат этапа: libFuzzer сохранил crash-файл в директории `findings/`, а отчет ASan указывает на строку записи в `name[i]`.

## 7. Воспроизведение crash

После нахождения ошибки libFuzzer сохраняет конкретный входной файл. Запустите fuzz target на этом файле напрямую:

```bash
ls -l findings/
CRASH=$(ls -t findings/crash-* | head -n 1)
echo "Файл: $CRASH"
[ -f "$CRASH" ] && ./build/main_libfuzzer "$CRASH"
```

После нескольких запусков в `findings` лежит несколько файлов. Команда берёт самый новый; чтобы взять другой, напишите `CRASH=findings/ИМЯ`. Следующие команды работают с этим же файлом. В новом окне терминала задайте `CRASH` снова. Ожидаемый результат: программа снова падает с тем же типом ошибки. Это важный этап: найденный фаззером дефект должен быть воспроизводимым.

Посмотрите байты crash-файла.

Передавайте `xxd` один файл, а не маску `crash-*`: второе имя программа считает выходным файлом и запишет дамп поверх вашего crash-файла.

```
xxd -g 1 "$CRASH"
```

> 📋 Задание: найдите в crash-файле первые четыре байта `46 55 5a 31`. Это ASCII-строка `FUZ1`. Затем определите значение пятого байта и объясните, почему оно приводит к переполнению.

## 8. Минимизация входа

libFuzzer умеет уменьшать crash-вход, сохраняя воспроизведение ошибки. Это упрощает анализ.

За один запуск libFuzzer минимизирует один вход, поэтому команда берёт файл из `CRASH`. Первая строка создаёт новую пустую папку, чтобы результаты разных запусков не смешались.

```bash
MIN_DIR=$(mktemp -d minimized-XXXXXX)
./build/main_libfuzzer \
  -minimize_crash=1 \
  -runs=10000 \
  "$CRASH" \
  -artifact_prefix="$MIN_DIR/"
```

Если минимизация завершилась успешно, сравните размер исходного и минимизированного файла:

```bash
ls -lh "$CRASH" "$MIN_DIR"
MIN=$(ls -Sr "$MIN_DIR"/minimized-from-* | head -n 1)
xxd -g 1 "$MIN"
[ -f "$MIN" ] && ./build/main_libfuzzer "$MIN"
```

Каждый удачный шаг минимизации даёт отдельный файл, команда `ls -Sr` выбирает самый короткий. Последняя строка проверяет, что он вызывает ту же ошибку. Для этой ошибки меньше 22 байт не получится: `FUZ1`, байт длины не меньше `0x11` и 17 байт имени. Если новая папка пуста, а в выводе есть `failed to minimize beyond`, за 10 000 запусков более короткий вход не нашёлся.

Самый короткий из найденных входов ещё не обязательно минимальный. Узнайте его длину командой `wc -c "$MIN"`, а если папка пуста – `wc -c "$CRASH"`. При 22 байтах сокращать больше нечего. Если байт больше, повторите обе команды этого раздела с `-runs=100000` или запишите в отчёт, что за это число запусков сократить вход дальше не удалось.

> ℹ️ Минимизированный вход не обязан быть человекочитаемым. Его ценность в том, что он короче и все еще воспроизводит тот же дефект.

## 9. Анализ первопричины

Проблемный участок:

```cpp
uint8_t declared_size = data[4];
char name[16] = {};

for (uint8_t i = 0; i < declared_size && 5 + i < size; ++i) {
    name[i] = static_cast<char>(data[5 + i]);
}
```

Условие `5 + i < size` проверяет только безопасность чтения из входного буфера. Оно отвечает на вопрос: есть ли еще байт во входных данных?

Но в условии нет проверки безопасности записи в `name`. Для массива `char name[16]` допустимы индексы `0..15`. Когда `i == 16`, запись `name[i]` выходит за пределы массива.

> ⚠️ Корневая причина: длина из недоверенного входа используется как граница записи в фиксированный стековый буфер без ограничения размером буфера назначения.

## 10. Исправление

Исправление должно учитывать три ограничения: заявленную длину, доступные байты входа и размер буфера назначения.

```cpp
#include <algorithm>

uint8_t declared_size = data[4];
char name[16] = {};

size_t available_size = size - 5;
size_t copy_size = std::min<size_t>(
    static_cast<size_t>(declared_size),
    std::min(sizeof(name), available_size)
);

for (size_t i = 0; i < copy_size; ++i) {
    name[i] = static_cast<char>(data[5 + i]);
}
```

После исправления пересоберите target и проверьте старый crash-файл:

```bash
clang++ -std=c++17 -g -O1 \
  -fsanitize=fuzzer,address,undefined \
  src/main_libfuzzer.cpp \
  -o build/main_libfuzzer

[ -f "$CRASH" ] && ./build/main_libfuzzer "$CRASH"
echo "Код выхода: $?"
```

Код выхода должен быть 0. Если он 1, а другого вывода нет, файл не найден: задайте `CRASH` заново. В выводе будут строка `Executed findings/crash-…` и примечание `NOTE: fuzzing was not performed`: это не ошибка, программа только проверила указанный файл. Отчёта AddressSanitizer быть не должно.

> ✅ Ожидаемый результат после исправления: старый crash-файл больше не вызывает падение. Затем нужно повторно запустить фаззинг, чтобы проверить, не осталось ли похожих дефектов.

## 11. Повторная проверка после исправления

Создайте директорию для артефактов повторного прогона (libFuzzer требует, чтобы она уже существовала) и запустите фаззинг на более длительное время:

```bash
mkdir -p findings_after_fix
./build/main_libfuzzer \
  -max_total_time=60 \
  -artifact_prefix=findings_after_fix/ \
  corpus/
```

Для учебной работы достаточно зафиксировать результат: падений нет в течение заданного времени или найден новый дефект, который требует отдельного анализа.

## 12. Что сохранить для отчёта

1. Команду сборки fuzz target.
2. Команду запуска libFuzzer.
3. Фрагмент отчета ASan с типом ошибки и строкой исходного кода.
4. Hexdump crash-файла.
5. Краткое объяснение первопричины дефекта.
6. Исправленный фрагмент кода.
7. Результат повторной проверки после исправления.

## 13. Контрольные вопросы

1. Почему libFuzzer требует функцию `LLVMFuzzerTestOneInput`?
2. Чем in-process fuzzing отличается от запуска программы через файлы и аргументы командной строки?
3. Почему seed `FUZ1\x01A` помогает быстрее пройти проверку magic?
4. Какую ошибку показывает AddressSanitizer в этом задании?
5. Почему проверка `5 + i < size` не защищает массив `name`?
6. Какие три ограничения нужно учитывать при безопасном копировании?
7. Зачем воспроизводить crash отдельно от основной fuzz-сессии?
8. Для чего нужна минимизация crash-файла?

### Ответы

1. `main` добавляет сам libFuzzer и вызывает эту функцию с каждым входом.
2. Цель вызывается много раз в одном процессе: это быстрее, но состояние между вызовами сохраняется.
3. Первые четыре байта уже верны, их не нужно подбирать.
4. `stack-buffer-overflow`, запись за концом `name`.
5. Она ограничивает чтение из `data`, а запись идёт в `name` на 16 байт.
6. Заявленная длина, число доступных байт, размер буфера.
7. Чтобы убедиться, что ошибка повторяется, и затем проверить исправление.
8. Короткий вход проще разобрать; здесь предел – 22 байта.

## 14. Краткая памятка команд

```bash
sudo apt install -y clang build-essential unzip xxd

mkdir -p build corpus findings
printf 'FUZ1\x01A' > corpus/seed1
printf 'hello' > corpus/seed2

clang++ -std=c++17 -g -O1 \
  -fsanitize=fuzzer,address,undefined \
  src/main_libfuzzer.cpp \
  -o build/main_libfuzzer

./build/main_libfuzzer -max_total_time=30 -artifact_prefix=findings/ corpus/
CRASH=$(ls -t findings/crash-* | head -n 1)
[ -f "$CRASH" ] && ./build/main_libfuzzer "$CRASH"
xxd -g 1 "$CRASH"

MIN_DIR=$(mktemp -d minimized-XXXXXX)
./build/main_libfuzzer -minimize_crash=1 -runs=10000 "$CRASH" -artifact_prefix="$MIN_DIR/"

# исправьте src/main_libfuzzer.cpp, повторите сборку и проверьте прежний файл
[ -f "$CRASH" ] && ./build/main_libfuzzer "$CRASH"
echo "Код выхода: $?"

mkdir -p findings_after_fix
./build/main_libfuzzer -max_total_time=60 -artifact_prefix=findings_after_fix/ corpus/
```

*Версия методички: 2026-12-26. Учебный проект: `main_libfuzzer.cpp`. Основные шаги проверены на WSL2 с Ubuntu 24.04.4 LTS, clang 18.1.3: цель собирается, падение находится в пределах 30 секунд, старый crash-файл перестаёт воспроизводиться после исправления.*
