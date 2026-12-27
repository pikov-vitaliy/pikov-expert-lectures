set -euo pipefail
printf '%s\n' 'int demo(void) { return 7; }' > demo.c
printf '%s\n' 'int demo(void);' 'int main(void) { return demo() != 7; }' > main.c
gcc -fPIC -c demo.c -o demo.o
gcc -c main.c -o main.o
gcc -shared -Wl,-soname,libdemo.so.1 -o libdemo.so.1 demo.o
ar rcs libdemo.a demo.o
gcc main.o ./libdemo.so.1 -Wl,-Map=shared.map -o app_shared
gcc main.o ./libdemo.a -Wl,-Map=archive.map -o app_archive
readelf -dW app_shared > shared.txt
readelf -dW app_archive > archive.txt
grep -F '(NEEDED)' shared.txt
grep -F '(NEEDED)' archive.txt
grep -F '[libdemo.so.1]' shared.txt
if grep -F '[libdemo.so.1]' archive.txt; then exit 1; else test "$?" -eq 1; fi
grep -F 'libdemo.a(demo.o)' archive.map | sed -n '1p'
nm --defined-only app_archive | grep -E ' T demo$'
LD_LIBRARY_PATH="$PWD" ./app_shared
./app_archive
