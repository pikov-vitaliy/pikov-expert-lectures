
wipe-O0.o:     file format elf64-x86-64


Disassembly of section .text:

0000000000000000 <handle_key>:
   0:	endbr64
   4:	push   rbp
   5:	mov    rbp,rsp
   8:	sub    rsp,0x30
   c:	mov    rax,QWORD PTR fs:0x28
  15:	mov    QWORD PTR [rbp-0x8],rax
  19:	xor    eax,eax
  1b:	lea    rax,[rbp-0x30]
  1f:	mov    esi,0x20
  24:	mov    rdi,rax
  27:	call   2c <handle_key+0x2c>
			28: R_X86_64_PLT32	load_key-0x4
  2c:	lea    rax,[rbp-0x30]
  30:	mov    esi,0x20
  35:	mov    rdi,rax
  38:	call   3d <handle_key+0x3d>
			39: R_X86_64_PLT32	use_key-0x4
  3d:	lea    rax,[rbp-0x30]
  41:	mov    edx,0x20
  46:	mov    esi,0x0
  4b:	mov    rdi,rax
  4e:	call   53 <handle_key+0x53>
			4f: R_X86_64_PLT32	memset-0x4
  53:	nop
  54:	mov    rax,QWORD PTR [rbp-0x8]
  58:	sub    rax,QWORD PTR fs:0x28
  61:	je     68 <handle_key+0x68>
  63:	call   68 <handle_key+0x68>
			64: R_X86_64_PLT32	__stack_chk_fail-0x4
  68:	leave
  69:	ret

000000000000006a <handle_key_safe>:
  6a:	endbr64
  6e:	push   rbp
  6f:	mov    rbp,rsp
  72:	sub    rsp,0x30
  76:	mov    rax,QWORD PTR fs:0x28
  7f:	mov    QWORD PTR [rbp-0x8],rax
  83:	xor    eax,eax
  85:	lea    rax,[rbp-0x30]
  89:	mov    esi,0x20
  8e:	mov    rdi,rax
  91:	call   96 <handle_key_safe+0x2c>
			92: R_X86_64_PLT32	load_key-0x4
  96:	lea    rax,[rbp-0x30]
  9a:	mov    esi,0x20
  9f:	mov    rdi,rax
  a2:	call   a7 <handle_key_safe+0x3d>
			a3: R_X86_64_PLT32	use_key-0x4
  a7:	lea    rax,[rbp-0x30]
  ab:	mov    esi,0x20
  b0:	mov    rdi,rax
  b3:	call   b8 <handle_key_safe+0x4e>
			b4: R_X86_64_PLT32	explicit_bzero-0x4
  b8:	nop
  b9:	mov    rax,QWORD PTR [rbp-0x8]
  bd:	sub    rax,QWORD PTR fs:0x28
  c6:	je     cd <handle_key_safe+0x63>
  c8:	call   cd <handle_key_safe+0x63>
			c9: R_X86_64_PLT32	__stack_chk_fail-0x4
  cd:	leave
  ce:	ret
