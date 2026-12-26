/*
 * ЛР_11. Исправленная версия.
 *
 * 1. fgets() получает размер поля name, поэтому запись за границу невозможна.
 * 2. Слишком длинный ввод отклоняется, а не обрезается молча.
 * 3. Команда - константа и не лежит рядом с тем, что ввёл пользователь.
 *
 * Причину устраняет пункт 1. Пункты 2 и 3 - дополнительная защита.
 *
 * Пример читает обычный текст. Нулевой байт внутри строки он не проверяет:
 * strchr() остановится на нём и может принять следующую строку за продолжение.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static const char fixed_command[] = "echo hello";

int main(void)
{
    char name[64];

    printf("Имя: ");
    fflush(stdout);
    if (fgets(name, sizeof name, stdin) == NULL) {
        fprintf(stderr, "Нет ввода.\n");
        return 1;
    }
    if (strchr(name, '\n') == NULL) {
        int next = getchar();
        if (next != EOF && next != '\n') {
            while (next != EOF && next != '\n') {
                next = getchar(); /* дочитать строку, чтобы остаток никуда не попал */
            }
            printf("\nИмя длиннее 63 байт, ввод отклонён.\n");
            snprintf(name, sizeof name, "%s", "guest");
        }
    }
    name[strcspn(name, "\n")] = '\0';

    printf("\nname: %s\n", name);
    printf("cmd:  %s\n", fixed_command);
    fflush(stdout);
    return system(fixed_command) == 0 ? 0 : 1;
}
