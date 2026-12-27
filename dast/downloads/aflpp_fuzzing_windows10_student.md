# Практикум: фаззинг программы на C++ с AFL++ (Windows 10, Windows 11, Linux)

**Цель занятия:** показать полный цикл фаззинг-тестирования: подготовка среды, написание простой уязвимой программы, инструментированная сборка, запуск AFL++, анализ найденного падения и минимальное исправление.

> ℹ️ **Границы применения.** Материал предназначен для учебного стенда и собственного кода. Не запускайте фаззинг на чужих продуктах, сетевых сервисах или рабочих системах без разрешения владельца и изоляции среды.

> ✅ **Проверено на стенде.** Сборка, запуск AFL++ и воспроизведение падения проверены на WSL2 с Ubuntu 24.04.4 LTS (afl-fuzz++4.09c, clang 18.1.3, g++ 13.3.0). Учебный проект `my-first-python-project` в архиве уже содержит `src/main.cpp`, seed-файлы в `in/` и образцы результатов в каталогах `sample_out*/`. В публичный архив включены исходники; бинарники необходимо собрать командами из разделов 6 и 7.

> ℹ️ **Если занимаетесь самостоятельно.** Методичка подходит для Windows 10, Windows 11 и Linux. Закладывайте примерно 2 часа. Повторное падение на найденном файле (раздел 9) – только половина работы. Готово, когда ошибка исправлена, прежний файл больше не роняет программу, а прогон накопленных входов из раздела 10 завершился с кодом 0. Незнакомые слова (seed, корпус, harness) объяснены на странице [«Практикум»](https://dast.pikov.expert/practice.html#words).

## 1. Что понадобится на компьютере

- Windows 11 или Windows 10 версии 2004 и новее (сборка 19041 и новее).
- Права администратора для первичной установки WSL.
- Включенная виртуализация в BIOS/UEFI, если WSL2 не стартует.
- Visual Studio Code для Windows.
- Интернет для загрузки Ubuntu, пакетов и расширений VS Code.

AFL++ ориентирован на Unix/Linux-среду. На Windows самый простой учебный вариант - использовать WSL2 с Ubuntu, а VS Code подключить к проекту внутри Linux через расширение WSL.

Если у вас уже стоит Ubuntu 24.04 или другой Linux с apt, пропустите раздел 2, создайте папку проекта по разделу 3 и переходите к разделу 4. VS Code не обязателен, подойдёт любой редактор.

## 2. Установка WSL2 и Ubuntu

### 2.1. Установка из PowerShell

Откройте **PowerShell от имени администратора** и выполните:

```bash
wsl --install -d Ubuntu-24.04
```

Методичка проверена на Ubuntu 24.04. Команда без номера версии поставит более новую Ubuntu, и вывод программ там может отличаться. Если установка стоит на 0 %, выполните: `wsl --install --web-download -d Ubuntu-24.04`.

Перезагрузите компьютер, если установщик попросит это сделать. После первого запуска Ubuntu создайте Linux-пользователя и пароль.

Проверьте версию WSL:

```bash
wsl -l -v
```

В строке Ubuntu-24.04 желательно видеть `VERSION 2`. Если указана версия 1:

```bash
wsl --set-version Ubuntu-24.04 2
```

### 2.2. Базовое обновление Ubuntu

Откройте Ubuntu 24.04 из меню Пуск или выполните в PowerShell `wsl -d Ubuntu-24.04`, затем:

```bash
sudo apt update
sudo apt upgrade -y
```

## 3. Настройка VS Code для WSL

1. Установите Visual Studio Code для Windows.
2. В VS Code откройте Extensions и установите расширение **WSL** или пакет **Remote Development**.
3. В терминале Ubuntu создайте папку проекта:

```bash
mkdir -p ~/fuzzing-lab/aflpp-demo
cd ~/fuzzing-lab/aflpp-demo
code .
```

После команды `code .` VS Code откроет папку уже внутри WSL. В левом нижнем углу окна должен быть индикатор вида `WSL: Ubuntu-24.04`.

> ℹ️ Храните учебный проект в файловой системе WSL, например в `~/fuzzing-lab`, а не в `/mnt/c/...`. Так сборка и фаззинг обычно работают заметно быстрее.

## 4. Установка AFL++

### Вариант A: быстрый вариант для занятия

Для демонстрации обычно достаточно пакета из репозитория Ubuntu:

```bash
sudo apt update
sudo apt install -y afl++ clang make g++ build-essential unzip
```

Проверьте установку:

```bash
afl-fuzz --version
which afl-clang-fast++
```

> ℹ️ Используйте именно `--version`. Короткий ключ `-V` в AFL++ означает «фаззить заданное число секунд» и требует аргумента: команда `afl-fuzz -V` без числа выдаст `option requires an argument -- 'V'` и напечатает справку — это не ошибка установки.

Пакет `unzip` нужен, чтобы распаковать архив с примером. Если архив распаковывается на стороне Windows (проводник, 7-Zip, WinRAR), этот пакет не требуется.

### Вариант B: сборка AFL++ из исходников

Этот способ ближе к официальной документации AFL++ и полезен, если пакет Ubuntu отсутствует или сильно устарел:

```bash
sudo apt update
sudo apt install -y build-essential python3-dev automake cmake git flex bison \
  libglib2.0-dev libpixman-1-dev python3-setuptools cargo libgtk-3-dev \
  lld llvm llvm-dev clang ninja-build cpio libcapstone-dev wget curl python3-pip

git clone https://github.com/AFLplusplus/AFLplusplus.git
cd AFLplusplus
make source-only
sudo make install
cd ~/fuzzing-lab/aflpp-demo
```

Последняя команда возвращает в папку учебного проекта. Если работаете с архивом, перейдите в `~/fuzzing-lab/my-first-python-project`.

Проверка:

```bash
afl-fuzz --version
afl-cc -hh
```

### Архив с примерами

Архив не обязателен. Можно создать файл самому по разделу 5 – код тот же. Если берёте архив, раздел 5 только прочитайте и переходите к разделу 6. Скачайте [my-first-python-project-v02.zip](https://dast.pikov.expert/downloads/my-first-python-project-v02.zip) и выполните в терминале Ubuntu:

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

`ИМЯ` – папка вашего пользователя Windows. Если вы работаете в Linux, скопируйте архив из своей папки загрузок. Последняя команда должна показать `main.cpp` и `main_libfuzzer.cpp`. Имя папки осталось от прежней версии, внутри код на C++. Все следующие команды выполняйте из этой папки. Ключ `-n` не даёт `unzip` заменить файлы, которые вы уже изменили. В каталогах `sample_out*/` лежат образцы результатов: по ним видно, как выглядит вывод AFL++.

## 5. Создание простой C++ программы

Создайте папки и файл `src/main.cpp`. Вместо VS Code подойдёт любой редактор, например `nano src/main.cpp`:

```bash
mkdir -p src in out build
code src/main.cpp
```

Вставьте код:

```cpp
#include <cstdint>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

static std::vector<uint8_t> read_file(const std::string& path) {
    std::ifstream file(path, std::ios::binary);
    return std::vector<uint8_t>(
        std::istreambuf_iterator<char>(file),
        std::istreambuf_iterator<char>()
    );
}

static int parse_demo_format(const std::vector<uint8_t>& data) {
    if (data.size() < 5) {
        return 0;
    }

    if (data[0] != 'F' || data[1] != 'U' || data[2] != 'Z' || data[3] != '1') {
        return 0;
    }

    uint8_t declared_size = data[4];
    char name[16] = {};

    // Учебная ошибка: declared_size не проверяется относительно размера name.
    for (uint8_t i = 0; i < declared_size && 5 + i < data.size(); ++i) {
        name[i] = static_cast<char>(data[5 + i]);
    }

    if (name[0] == 'A' && name[1] == 'F' && name[2] == 'L') {
        std::cout << "interesting input\n";
    }

    return 0;
}

int main(int argc, char** argv) {
    if (argc != 2) {
        std::cerr << "usage: " << argv[0] << " <file>\n";
        return 1;
    }

    auto data = read_file(argv[1]);
    return parse_demo_format(data);
}
```

Программа читает файл, проверяет простую сигнатуру `FUZ1`, затем копирует указанное в файле количество байт в буфер на 16 байт. Ошибка сделана специально: если поле длины больше 16, возможна запись за границы массива.

## 6. Первичная сборка и ручная проверка

Соберите обычным компилятором, чтобы убедиться, что код компилируется:

```bash
g++ -std=c++17 -g -O1 src/main.cpp -o build/demo
printf 'FUZ1\x03ABC' > in/seed1
./build/demo in/seed1
```

Ожидаемый результат: программа завершается без ошибки. Сообщение `interesting input` может появиться, если первые символы имени равны `AFL`.

## 7. Инструментированная сборка для AFL++

Для надежной демонстрации ошибки используем AddressSanitizer вместе с инструментированным компилятором AFL++:

```bash
AFL_USE_ASAN=1 afl-clang-fast++ -std=c++17 -g -O1 -fno-omit-frame-pointer \
  src/main.cpp -o build/fuzz_target
```

Ручная проверка аварийного входа:

```
printf 'FUZ1\x20AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' > /tmp/crash.bin
./build/fuzz_target /tmp/crash.bin
```

С большой вероятностью AddressSanitizer покажет ошибку записи за границы стека. Это подтверждает, что дефект достижим.

В отчёте должны быть строки `ERROR: AddressSanitizer: stack-buffer-overflow`, `WRITE of size 1` и `src/main.cpp:29`. Если вместо имени файла и строки видны только адреса, установите пакет llvm (`sudo apt install -y llvm`) и повторите.

## 8. Запуск AFL++

Создайте начальный корпус. Для AFL++ достаточно одного-двух маленьких валидных примеров:

```
printf 'FUZ1\x01A' > in/seed1
printf 'hello' > in/seed2
```

Запустите фаззинг. Имя каталога результатов хранится в переменной `OUT`, её берут все следующие команды:

```
OUT=out
ASAN_OPTIONS=abort_on_error=1:symbolize=0 AFL_SKIP_CPUFREQ=1 \
  AFL_I_DONT_CARE_ABOUT_MISSING_CRASHES=1 \
  afl-fuzz -i in -o "$OUT" -m none -- ./build/fuzz_target @@
```

> ℹ️ **Про WSL2 и `core_pattern`.** Проверьте значение:
> ```bash
> cat /proc/sys/kernel/core_pattern
> ```
>
> В части сборок WSL там стоит `|/wsl-capture-crash %t %E %p %s` — ядро направляет core dump во внешнюю утилиту. Увидев символ `|` в начале шаблона, AFL++ прерывает работу: `[-] PROGRAM ABORT : Pipe at the beginning of 'core_pattern'`. В этом случае добавьте в команду запуска `AFL_I_DONT_CARE_ABOUT_MISSING_CRASHES=1` (в примере выше она уже есть). Если в файле стоит `core`, переменная не требуется — но и не мешает: AFL++ лишь отметит, что она включена.
> Альтернатива (нужны права root, сбрасывается после перезапуска WSL):
> ```bash
> sudo sh -c 'echo core > /proc/sys/kernel/core_pattern'
> ```
>

| Параметр | Назначение |
|---|---|
| -i in | Каталог с начальными входными файлами. |
| -o "$OUT" | Каталог, куда AFL++ пишет очередь, статистику и найденные падения. |
| -m none | Отключает лимит памяти AFL++; удобно при запуске с ASAN. |
| @@ | Место, куда AFL++ подставляет путь к текущему тестовому файлу. |
| AFL_SKIP_CPUFREQ=1 | Для учебного стенда пропускает предупреждение о governor CPU. |
| AFL_I_DONT_CARE_ABOUT_MISSING_CRASHES=1 | Нужна, если /proc/sys/kernel/core_pattern в WSL начинается с \|: обходит проверку, из-за которой AFL++ прерывается с сообщением Pipe at the beginning of 'core_pattern'. |

В новом окне терминала перейдите в папку проекта и снова задайте `OUT`. Остановить фаззинг можно сочетанием `Ctrl+C`. Для демонстрационной программы падение обычно находится быстро.

Следите за полем `saved crashes` в правом верхнем углу экрана. Когда там появится 1 или больше, нажмите `Ctrl+C`. В образце из архива первое падение нашлось чуть позже чем через секунду, у вас время может отличаться. Если через пять минут там всё ещё 0, проверьте, что цель собрана с `AFL_USE_ASAN=1`, а файл `in/seed1` начинается с `FUZ1`.

## 9. Где смотреть результат

Основные артефакты AFL++ находятся в подкаталоге `default` каталога результатов:

```bash
ls "$OUT/default"
ls "$OUT/default/crashes"
cat "$OUT/default/fuzzer_stats"
```

Если найдено падение, имя файла будет начинаться с `id:`. Файлов может быть несколько, а программа принимает один. Выберите первый и воспроизведите падение:

```bash
CRASH=$(ls "$OUT"/default/crashes/id:* | head -n 1)
echo "Файл: $CRASH"
[ -f "$CRASH" ] && ./build/fuzz_target "$CRASH"
```

Чтобы взять другой файл, подставьте его имя: `CRASH="$OUT/default/crashes/ИМЯ"`. Если после слова «Файл:» пусто, в этом каталоге падений нет.

## 10. Исправление ошибки

В учебной программе ошибка находится в цикле копирования. Минимальное исправление - ограничить копирование размером буфера:

```cpp
#include <algorithm>   // для std::min

uint8_t declared_size = data[4];
char name[16] = {};
size_t copy_size = std::min<size_t>(declared_size, sizeof(name));

for (size_t i = 0; i < copy_size && 5 + i < data.size(); ++i) {
    name[i] = static_cast<char>(data[5 + i]);
}
```

Директиву `#include <algorithm>` следует добавить в начало файла: `std::min` объявлена именно там. На практике код собирается и без неё за счёт транзитивных включений, но полагаться на это не нужно.

После исправления пересоберите цель и снова запустите найденный crash-файл. Падение должно исчезнуть:

```bash
AFL_USE_ASAN=1 afl-clang-fast++ -std=c++17 -g -O1 -fno-omit-frame-pointer \
  src/main.cpp -o build/fuzz_target

[ -f "$CRASH" ] && ./build/fuzz_target "$CRASH"
echo "Код выхода: $?"
```

Код должен быть 0. Код 1 без отчёта ASan значит, что файл не найден: задайте `OUT` и `CRASH` заново.

Теперь прогоните через исправленную программу все входы, которые накопил фаззер:

```bash
(
  failed=0
  for dir in queue crashes; do
    found=0
    for f in "$OUT/default/$dir"/id:*; do
      [ -e "$f" ] || continue
      found=$((found + 1))
      [ -f "$f" ] && [ -r "$f" ] && ./build/fuzz_target "$f" || { echo "FAIL $f"; failed=$((failed + 1)); }
    done
    echo "$dir: проверено $found"
    [ "$found" -gt 0 ] || { echo "ОШИБКА: в $OUT/default/$dir нет входов"; failed=$((failed + 1)); }
  done
  [ "$failed" -eq 0 ]
  code=$?
  echo "Код проверки: $code"
  exit "$code"
)
```

Код проверки должен быть 0, числа в строках `queue` и `crashes` – больше нуля. Если входов не нашлось, проверьте имя в `OUT`. Затем запустите фаззер на пять минут; результаты лягут в новый каталог, к имени которого добавится `_fixed`:

```bash
ASAN_OPTIONS=abort_on_error=1:symbolize=0 AFL_SKIP_CPUFREQ=1 \
  AFL_I_DONT_CARE_ABOUT_MISSING_CRASHES=1 \
  afl-fuzz -V 300 -i in -o "${OUT}_fixed" -m none -- ./build/fuzz_target @@
```

Через 300 секунд AFL++ остановится сам. Поле `saved crashes` должно остаться равным 0. Это не доказывает, что ошибок больше нет, но прежняя за это время не проявилась.

## 11. Порядок работы коротко

1. Проверить, что программа принимает нормальный seed-файл.
2. Вспомнить идею покрытия: AFL++ сохраняет мутации, которые открывают новые ветки исполнения.
3. Собрать цель через `afl-clang-fast++`, чтобы вставить instrumentation.
4. Запустить `afl-fuzz` и обратить внимание на поля `cycles done` (сколько полных проходов по корпусу), `corpus count` (сколько входов сохранено) и `saved crashes` (сколько разных падений найдено).
5. Воспроизвести crash-файл как обычный входной файл программы.
6. Исправить проверку границ и убедиться, что crash больше не воспроизводится.
7. Прогнать накопленные входы и запустить AFL++ ещё на пять минут.

## 12. Типовые проблемы

| Симптом | Что проверить |
|---|---|
| wsl --install не работает | Проверьте версию: нужна Windows 11 или Windows 10 версии 2004 (сборка 19041) и новее. На старых версиях используйте ручную установку WSL из документации Microsoft. |
| Команда code . не найдена | Переустановить VS Code с опцией добавления в PATH или запустить VS Code и открыть папку через Remote - WSL. |
| afl-clang-fast++ не найден | Проверить установку afl++ или выполнить сборку из исходников. Команда which afl-clang-fast++ должна вернуть путь. |
| AFL++ ругается на лимит памяти при ASAN | Запускать с -m none. |
| Фаззинг идет очень медленно | Проект должен лежать внутри WSL, например в ~/fuzzing-lab, а не на Windows-диске /mnt/c. |
| Нет падений | Проверить, что цель собрана с AFL_USE_ASAN=1, seed начинается с FUZ1, а запуск использует @@. |
| Output directory cleanup failed | В каталоге результатов лежат посторонние файлы, например образцы из прежней версии архива. В команде запуска из раздела 8 замените OUT=out на OUT=out_my и повторите её: следующие команды возьмут новый каталог. |
| PROGRAM ABORT: Pipe at the beginning of 'core_pattern' | Проверьте cat /proc/sys/kernel/core_pattern: в WSL шаблон может начинаться с \| (передача core dump внешней утилите). Добавьте AFL_I_DONT_CARE_ABOUT_MISSING_CRASHES=1 в команду запуска (см. раздел 8). |
| unzip: command not found | Установите пакет: sudo apt install -y unzip. Либо распакуйте архив средствами Windows. |
| option requires an argument -- 'V' при проверке установки | Так ведёт себя afl-fuzz -V без аргумента. Для проверки версии используйте afl-fuzz --version. |
| Permission denied при запуске ./build/fuzz_target | Файл потерял бит исполнения. Выполните chmod +x build/fuzz_target или соберите цель заново. |

## 13. Контрольные вопросы

1. Зачем AFL++ нужна инструментированная сборка?
2. Чем seed corpus отличается от найденной очереди `queue`?
3. Почему `@@` нужен программам, которые читают вход из файла?
4. Почему ASAN полезен при демонстрации ошибок памяти?
5. Почему crash-файл нужно воспроизводить отдельно от AFL++?

### Ответы

1. Она сообщает фаззеру, какие переходы в коде выполнены, и тот развивает входы, открывшие новый путь.
2. Начальный корпус готовите вы; в `queue` лежат он сам и найденные входы с новым покрытием.
3. Вместо `@@` подставляется путь к файлу; без него данные идут на стандартный ввод, а наша программа его не читает.
4. ASan останавливает программу в момент записи за границу и показывает строку.
5. Чтобы убедиться, что ошибка повторяется, получить полный отчёт и потом проверить исправление.

## 14. Источники

- AFL++ Install: https://aflplus.plus/docs/install/
- AFL++ Fuzzing in Depth: https://aflplus.plus/docs/fuzzing_in_depth/
- AFL++ Quick Start Guide: https://aflplus.plus/docs/quickstartguide/
- Microsoft Learn, Install WSL: https://learn.microsoft.com/windows/wsl/install
- Microsoft Learn, VS Code with WSL: https://learn.microsoft.com/windows/wsl/tutorials/wsl-vscode
