/* Учебная программа: что мешает повторяемой сборке. */
#include <stdio.h>

int main(void)
{
    printf("build %s %s from %s\n", __DATE__, __TIME__, __FILE__);
    return 0;
}
