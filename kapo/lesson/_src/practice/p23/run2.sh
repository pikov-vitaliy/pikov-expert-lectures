set -euo pipefail
printf '%s\n' 'int main(void) { return 0; }' > unused.c
gcc unused.c ./libdemo.a -Wl,-Map=unused.map -o unused
grep -F 'libdemo.a' unused.map
if grep -F 'libdemo.a(demo.o)' unused.map; then exit 1; else test "$?" -eq 1; fi
strip --strip-all -o app_small app_archive
nm --defined-only app_small
strings -a app_small > strings.txt
awk '/libdemo/ {print; n++} END {print "matches:", n+0}' strings.txt
