; ===========================================================================
;  ЗАДАНИЕ 2.4а. Ассемблер x86-64 (NASM, Linux): найти дефект, исправить,
;  запустить.
;
;  Сборка и запуск из каталога code/languages (Linux x86-64 или WSL,
;  нужны nasm и компоновщик ld из пакета binutils; из каталога code
;  туда ведёт команда cd languages):
;      nasm -f elf64 task_copy_name.asm -o task_copy_name.o
;      ld task_copy_name.o -o task_copy_name
;      ./task_copy_name
;  Без установки: онлайн-компилятор с поддержкой NASM для Linux x86-64.
;  Вставьте файл целиком, точка входа – метка _start.
;
;  Программа копирует пять имён в буфер name_buf и после каждого
;  копирования проверяет переменную guard, которая лежит в памяти сразу
;  за буфером.
;
;  Ёмкость name_buf – 16 байт. Строка хранится с завершающим нулевым
;  байтом, поэтому данных помещается не больше 15 байт. Все имена записаны
;  в ASCII: один символ – один байт.
;
;  Условие, критерий приёмки и разбор – в практикуме, шаг 2.4а.
; ===========================================================================

BUF_SIZE    equ 16                      ; ёмкость буфера в байтах

section .data
; Буфер и соседняя переменная: guard лежит в памяти сразу за name_buf.
name_buf    times BUF_SIZE db 0
guard       db "GUARD-OK"               ; 8 байт чужих данных рядом с буфером
spill       times 48 db 0               ; учебный запас: перелив остаётся здесь
                                        ; и не задевает строки и таблицу ниже

guard_ref   db "GUARD-OK"               ; эталон для проверки guard

name_12     db "Petrov S. I.", 0
name_15     db "Kuznetsov D. A.", 0
name_16     db "Kuznetsova D. A.", 0
name_17     db "Aleksandrov A. P.", 0
name_39     db "Ivanova Anna Petrovna, security officer", 0

cases       dq name_12, name_15, name_16, name_17, name_39, 0

msg_head    db "Ёмкость name_buf: 16 байт – до 15 байт данных и завершающий ноль", 10, 10, 0
msg_src     db "исходная строка: [", 0
msg_buf     db "]", 10, "в буфере:        [", 0
msg_ok      db "]", 10, "guard:           цел", 10, 10, 0
msg_bad     db "]", 10, "guard:           ИСПОРЧЕН – запись вышла за границу буфера", 10, 10, 0

section .text
global _start

_start:
    lea     rsi, [rel msg_head]
    call    print_cstr
    lea     rbx, [rel cases]            ; rbx – текущий элемент таблицы имён

.next:
    mov     r12, [rbx]                  ; r12 – адрес очередного имени
    test    r12, r12
    jz      .exit                       ; ноль – конец таблицы

    mov     rax, [rel guard_ref]        ; перед каждой попыткой guard
    mov     [rel guard], rax            ; возвращается к эталону

    lea     rsi, [rel msg_src]
    call    print_cstr
    mov     rsi, r12
    call    print_cstr

    mov     rsi, r12                    ; источник
    lea     rdi, [rel name_buf]         ; приёмник
    call    copy_name

    lea     rsi, [rel msg_buf]
    call    print_cstr
    lea     rsi, [rel name_buf]
    call    print_cstr

    mov     rax, [rel guard]
    lea     rsi, [rel msg_ok]
    cmp     rax, [rel guard_ref]
    je      .report
    lea     rsi, [rel msg_bad]
.report:
    call    print_cstr

    add     rbx, 8
    jmp     .next

.exit:
    mov     eax, 60                     ; системный вызов exit
    xor     edi, edi                    ; код возврата 0
    syscall

; ---------------------------------------------------------------------------
; copy_name – скопировать имя в буфер.
; Вход: rsi – адрес исходной строки с завершающим нулём,
;       rdi – адрес буфера name_buf.
; ---------------------------------------------------------------------------
copy_name:
.loop:
    mov     al, [rsi]                   ; взять байт источника
    mov     [rdi], al                   ; положить его в приёмник
    inc     rsi
    inc     rdi
    test    al, al                      ; это был завершающий ноль?
    jnz     .loop                       ; нет – копируем дальше
    ret

; ---------------------------------------------------------------------------
; print_cstr – вывести строку с завершающим нулём в стандартный вывод.
; Вход: rsi – адрес строки.
; ---------------------------------------------------------------------------
print_cstr:
    mov     rdx, rsi
.len:
    cmp     byte [rdx], 0
    je      .write
    inc     rdx
    jmp     .len
.write:
    sub     rdx, rsi                    ; rdx – длина строки
    mov     eax, 1                      ; системный вызов write
    mov     edi, 1                      ; дескриптор стандартного вывода
    syscall
    ret
