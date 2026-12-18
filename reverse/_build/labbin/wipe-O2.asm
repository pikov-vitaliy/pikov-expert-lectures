
wipe-O2.o:     file format elf64-x86-64


Disassembly of section .text:

0000000000000000 <handle_key>:
   0:	endbr64
   4:	push   rbx
   5:	mov    esi,0x20
   a:	sub    rsp,0x30
   e:	mov    rax,QWORD PTR fs:0x28
  17:	mov    QWORD PTR [rsp+0x28],rax
  1c:	xor    eax,eax
  1e:	mov    rbx,rsp
  21:	mov    rdi,rbx
  24:	call   29 <handle_key+0x29>
			25: R_X86_64_PLT32	load_key-0x4
  29:	mov    esi,0x20
  2e:	mov    rdi,rbx
  31:	call   36 <handle_key+0x36>
			32: R_X86_64_PLT32	use_key-0x4
  36:	mov    rax,QWORD PTR [rsp+0x28]
  3b:	sub    rax,QWORD PTR fs:0x28
  44:	jne    4c <handle_key+0x4c>
  46:	add    rsp,0x30
  4a:	pop    rbx
  4b:	ret
  4c:	call   51 <handle_key+0x51>
			4d: R_X86_64_PLT32	__stack_chk_fail-0x4
  51:	data16 cs nop WORD PTR [rax+rax*1+0x0]
  5c:	nop    DWORD PTR [rax+0x0]

0000000000000060 <handle_key_safe>:
  60:	endbr64
  64:	push   rbx
  65:	mov    esi,0x20
  6a:	sub    rsp,0x30
  6e:	mov    rax,QWORD PTR fs:0x28
  77:	mov    QWORD PTR [rsp+0x28],rax
  7c:	xor    eax,eax
  7e:	mov    rbx,rsp
  81:	mov    rdi,rbx
  84:	call   89 <handle_key_safe+0x29>
			85: R_X86_64_PLT32	load_key-0x4
  89:	mov    esi,0x20
  8e:	mov    rdi,rbx
  91:	call   96 <handle_key_safe+0x36>
			92: R_X86_64_PLT32	use_key-0x4
  96:	mov    edx,0x20
  9b:	mov    esi,0x20
  a0:	mov    rdi,rbx
  a3:	call   a8 <handle_key_safe+0x48>
			a4: R_X86_64_PLT32	__explicit_bzero_chk-0x4
  a8:	mov    rax,QWORD PTR [rsp+0x28]
  ad:	sub    rax,QWORD PTR fs:0x28
  b6:	jne    be <handle_key_safe+0x5e>
  b8:	add    rsp,0x30
  bc:	pop    rbx
  bd:	ret
  be:	call   c3 <handle_key_safe+0x63>
			bf: R_X86_64_PLT32	__stack_chk_fail-0x4
