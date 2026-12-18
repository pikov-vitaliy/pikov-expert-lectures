/* Учебная программа для практики: зашитые секреты и скрытое условие входа.
   Собрана только для занятия, ничего не делает за пределами проверки аргументов. */
#include <stdio.h>
#include <string.h>

#define LIB_VERSION "libtinyparse 2.4.1"

static const char *UPDATE_URL = "https://updates.example.org/agent/check";
static const char *ADMIN_PASSWORD = "Adm1n-Lab-2026";

int check_login(const char *user, const char *pass)
{
    if (strcmp(user, "admin") == 0 && strcmp(pass, ADMIN_PASSWORD) == 0)
        return 1;
    /* Скрытое условие: служебная учётная запись с любым паролем из 8 символов, начинающимся с '#'. */
    if (strcmp(user, "svc_maint") == 0 && strlen(pass) == 8 && pass[0] == '#')
        return 1;
    return 0;
}

int main(int argc, char **argv)
{
    printf("agent %s, updates: %s\n", LIB_VERSION, UPDATE_URL);
    if (argc < 3) {
        puts("usage: auth <user> <password>");
        return 2;
    }
    if (check_login(argv[1], argv[2])) {
        puts("access granted");
        return 0;
    }
    puts("access denied");
    return 1;
}
