
auth-sym:     file format elf64-x86-64


Disassembly of section .init:

Disassembly of section .plt:

Disassembly of section .plt.got:

Disassembly of section .plt.sec:

Disassembly of section .text:

0000000000001240 <check_login>:
    1240:	endbr64
    1244:	push   r12
    1246:	mov    r12,rsi
    1249:	lea    rsi,[rip+0xdb4]        # 2004 <_IO_stdin_used+0x4>
    1250:	push   rbp
    1251:	mov    rbp,rdi
    1254:	push   rbx
    1255:	call   10a0 <strcmp@plt>
    125a:	test   eax,eax
    125c:	jne    1276 <check_login+0x36>
    125e:	lea    rsi,[rip+0xda5]        # 200a <_IO_stdin_used+0xa>
    1265:	mov    rdi,r12
    1268:	mov    ebx,0x1
    126d:	call   10a0 <strcmp@plt>
    1272:	test   eax,eax
    1274:	je     1299 <check_login+0x59>
    1276:	lea    rsi,[rip+0xd9c]        # 2019 <_IO_stdin_used+0x19>
    127d:	mov    rdi,rbp
    1280:	call   10a0 <strcmp@plt>
    1285:	mov    ebx,eax
    1287:	test   eax,eax
    1289:	jne    12a0 <check_login+0x60>
    128b:	mov    rdi,r12
    128e:	call   1090 <strlen@plt>
    1293:	cmp    rax,0x8
    1297:	je     12b0 <check_login+0x70>
    1299:	mov    eax,ebx
    129b:	pop    rbx
    129c:	pop    rbp
    129d:	pop    r12
    129f:	ret
    12a0:	xor    ebx,ebx
    12a2:	mov    eax,ebx
    12a4:	pop    rbx
    12a5:	pop    rbp
    12a6:	pop    r12
    12a8:	ret
    12a9:	nop    DWORD PTR [rax+0x0]
    12b0:	xor    ebx,ebx
    12b2:	cmp    BYTE PTR [r12],0x23
    12b7:	sete   bl
    12ba:	mov    eax,ebx
    12bc:	pop    rbx
    12bd:	pop    rbp
    12be:	pop    r12
    12c0:	ret

Disassembly of section .fini:
