/* Учебная программа: очистка ключа перед выходом из функции. */
#include <string.h>

void load_key(unsigned char *key, unsigned long n);
void use_key(const unsigned char *key, unsigned long n);

void handle_key(void)
{
    unsigned char key[32];
    load_key(key, sizeof key);
    use_key(key, sizeof key);
    memset(key, 0, sizeof key);
}

void handle_key_safe(void)
{
    unsigned char key[32];
    load_key(key, sizeof key);
    use_key(key, sizeof key);
    explicit_bzero(key, sizeof key);
}
