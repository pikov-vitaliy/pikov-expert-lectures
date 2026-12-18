/* Учебная программа: одна и та же логика, собранная с защитами и без них. */
#include <stdio.h>
#include <string.h>

int main(int argc, char **argv)
{
    char buf[64];
    if (argc > 1) {
        strncpy(buf, argv[1], sizeof buf - 1);
        buf[sizeof buf - 1] = '\0';
        puts(buf);
    }
    return 0;
}
