/*
 * ЛР_11. Уязвимая версия. Учебный пример: запускать только в WSL или
 * виртуальной машине. Сеть и диск программа не использует.
 *
 * Ошибка: fgets() получает размер всей структуры, а не размер поля name.
 * Уже 63 знака вместе с переводом строки не помещаются в name, и конец строки
 * попадает в cmd. Всё, что длиннее 64 знаков, становится командой.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct session {
    char name[64];
    char cmd[64]; /* лежит в памяти сразу за name */
};

/* Предохранитель примера: другие команды программа не выполнит. */
static const char *const harmless[] = { "echo hello", "date", "uname -s" };

static int run_harmless(const char *cmd)
{
    for (size_t i = 0; i < sizeof harmless / sizeof harmless[0]; i++) {
        if (strcmp(cmd, harmless[i]) == 0) {
            return system(cmd);
        }
    }
    printf("Команда не из учебного набора, запуск отменён.\n");
    return 1;
}

int main(void)
{
    struct session s = { "", "echo hello" };

    printf("Имя: ");
    fflush(stdout);
    if (fgets(s.name, sizeof s, stdin) == NULL) { /* ОШИБКА: нужно sizeof s.name */
        fprintf(stderr, "Нет ввода.\n");
        return 1;
    }
    s.name[strcspn(s.name, "\n")] = '\0';

    printf("\nname: %.64s\n", s.name);
    printf("cmd:  %s\n", s.cmd);
    fflush(stdout);
    return run_harmless(s.cmd) == 0 ? 0 : 1;
}
