# ЛР_11. Учебный пример: собирать и запускать в WSL или виртуальной машине.
CC ?= cc
WARN = -std=c11 -Wall -Wextra

# 64 знака заполняют name, следующие попадают в cmd.
LONG = printf '%064d%s\n' 0 date

.PHONY: all demo hardened clean

all: vuln fixed

# Без оптимизации и без _FORTIFY_SOURCE: иначе защита остановит программу раньше.
vuln: vuln.c
	$(CC) $(WARN) -O0 -g -U_FORTIFY_SOURCE -o $@ $<

fixed: fixed.c
	$(CC) $(WARN) -O2 -g -o $@ $<

demo: vuln fixed
	@echo '--- vuln, обычный ввод'; echo Анна | ./vuln
	@echo '--- fixed, обычный ввод'; echo Анна | ./fixed
	@echo '--- vuln, длинный ввод'; $(LONG) | ./vuln
	@echo '--- fixed, длинный ввод'; $(LONG) | ./fixed

# Та же ошибка, но с защитой: программа должна аварийно остановиться.
vuln-hardened: vuln.c
	$(CC) $(WARN) -O2 -U_FORTIFY_SOURCE -D_FORTIFY_SOURCE=2 -o $@ $<

hardened: vuln-hardened
	-@$(LONG) | ./vuln-hardened

clean:
	rm -f vuln fixed vuln-hardened
