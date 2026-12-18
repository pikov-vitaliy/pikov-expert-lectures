#!/bin/sh
# Сборка учебных бинарников для практики (WSL Ubuntu, gcc 13). Запуск: sh build.sh <папка вывода>
set -eu
OUT="$1"; SRC="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"
cd "$SRC"
gcc -O2 -s -o "$OUT/auth" auth.c
gcc -O2 -o "$OUT/auth-sym" auth.c
gcc -O0 -c -o "$OUT/wipe-O0.o" wipe.c
gcc -O2 -c -o "$OUT/wipe-O2.o" wipe.c
gcc -O2 -fPIE -pie -Wl,-z,relro,-z,now -fstack-protector-strong -o "$OUT/echo-hardened" echo.c
gcc -O2 -no-pie -fno-PIE -Wl,-z,norelro -fno-stack-protector -z execstack -o "$OUT/echo-plain" echo.c
gcc -O2 -c -o "$OUT/crc.o" crc.c
ar rcs "$OUT/libcrc.a" "$OUT/crc.o"
# Повторяемость: две «обычные» сборки в разное время и в разных каталогах
mkdir -p /tmp/rb-a/src /tmp/rb-b/work/src
cp version.c /tmp/rb-a/src/; cp version.c /tmp/rb-b/work/src/
(cd /tmp/rb-a/src && gcc -O2 -o "$OUT/version-build1" version.c)
sleep 2
(cd /tmp/rb-b/work/src && gcc -O2 -o "$OUT/version-build2" /tmp/rb-b/work/src/version.c)
# Повторяемая сборка: фиксированное время и отображение путей
# Обе – с полным путём к исходнику, как в реальных сборочных системах; -ffile-prefix-map убирает каталог сборки
(cd /tmp/rb-a/src && SOURCE_DATE_EPOCH=1700000000 gcc -O2 -ffile-prefix-map=/tmp/rb-a/src=. -o "$OUT/version-repro1" /tmp/rb-a/src/version.c)
(cd /tmp/rb-b/work/src && SOURCE_DATE_EPOCH=1700000000 gcc -O2 -ffile-prefix-map=/tmp/rb-b/work/src=. -o "$OUT/version-repro2" /tmp/rb-b/work/src/version.c)
# Листинги и хеши – с относительными именами, без путей рабочей машины
cd "$OUT"
objdump -dr -M intel --no-show-raw-insn wipe-O0.o > wipe-O0.asm
objdump -dr -M intel --no-show-raw-insn wipe-O2.o > wipe-O2.asm
objdump -d -M intel --no-show-raw-insn --disassemble=check_login auth-sym > auth-check_login.asm
objdump -s -j .rodata auth-sym | sed 's/[ \t]*$//' > auth-rodata.txt
gcc --version | head -1 > TOOLCHAIN.txt
sha256sum version-* >> TOOLCHAIN.txt
