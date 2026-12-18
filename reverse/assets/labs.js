/* Лабораторные практики «Реверс-инжиниринг в безопасной разработке».
   Всё выполняется в браузере: данные – window.LABDATA (assets/labdata.js),
   без внешних библиотек, eval и WebAssembly. */
(function () {
  'use strict';

  var D = window.LABDATA;
  var done = {};

  // ------------------------------------------------------------------ утилиты
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fromB64(s) {
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function hx(n, w) { return n.toString(16).padStart(w || 2, '0'); }
  function printable(b) { return b >= 0x20 && b < 0x7f; }
  function asciiOf(b) { return printable(b) ? String.fromCharCode(b) : '.'; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function toHex(u) { var s = ''; for (var i = 0; i < u.length; i++) s += hx(u[i]); return s; }
  function fmtSize(n) { return n.toLocaleString('ru-RU') + ' Б'; }

  // ------------------------------------------------------------------ SHA-256
  // Основной путь – WebCrypto. Запасной – реализация на JavaScript для браузеров,
  // где crypto.subtle недоступен (например, страница открыта не из безопасного контекста).
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function sha256js(msg) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var len = msg.length, total = ((len + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(total);
    buf.set(msg); buf[len] = 0x80;
    var bits = len * 8, dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(bits / 0x100000000));
    dv.setUint32(total - 4, bits >>> 0);
    var w = new Uint32Array(64);
    for (var off = 0; off < total; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (i = 16; i < 64; i++) {
        var x = w[i - 15], y = w[i - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (k + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        k = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + k) >>> 0;
    }
    return h.map(function (v) { return hx(v, 8); }).join('');
  }
  var hashEngine = (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === 'function')
    ? 'WebCrypto' : 'JavaScript';
  function sha256(u8) {
    if (hashEngine === 'WebCrypto') {
      return window.crypto.subtle.digest('SHA-256', u8).then(function (buf) {
        return toHex(new Uint8Array(buf));
      }, function () { hashEngine = 'JavaScript'; return sha256js(u8); });
    }
    return Promise.resolve(sha256js(u8));
  }
  function shaText(s) { return sha256(utf8(s)); }

  // ------------------------------------------------------------------ вывод результатов проверки
  // near – ответ относится к делу, но по условиям задания не доказан: в зачёт не идёт.
  var LABEL = { ok: 'Верно', bad: 'Неверно', part: 'Допустимо', near: 'Неточно', empty: 'Нет ответа' };
  var CHIP = { near: 'part' };
  function showResult(box, items, labId) {
    var good = items.filter(function (i) { return i.state === 'ok' || i.state === 'part'; }).length;
    var html = '<p class="res-sum"><b>Верно ' + good + ' из ' + items.length + '.</b>' +
      (good === items.length ? ' Откройте разбор ниже.' : ' Исправьте ответы и проверьте ещё раз.') + '</p><ul class="res-list">';
    items.forEach(function (i) {
      html += '<li><span class="chip chip-' + (CHIP[i.state] || i.state) + '">' + LABEL[i.state] + '</span> <b>' + esc(i.title) + '.</b> ' + i.text + '</li>';
    });
    box.innerHTML = html + '</ul>';
    if (labId) setDone(labId, good === items.length);
  }
  function setDone(labId, ok) {
    // Статус в оглавлении – по последней проверке: ошибка после успешной проверки снимает отметку.
    done[labId] = ok;
    var chip = $('[data-status="' + labId + '"]');
    if (chip) {
      chip.textContent = done[labId] ? 'пройдена' : 'есть ошибки';
      chip.className = 'chip ' + (done[labId] ? 'chip-ok' : 'chip-bad');
    }
    var n = Object.keys(done).filter(function (k) { return done[k]; }).length;
    var total = $('#progress');
    if (total) total.textContent = n + ' из 8';
  }
  function radioValue(name) {
    var r = $('input[name="' + name + '"]:checked');
    return r ? r.value : '';
  }
  function checkedValues(name) {
    return $$('input[name="' + name + '"]:checked').map(function (r) { return r.value; });
  }

  // ------------------------------------------------------------------ hex-дамп
  function hexLines(u8, start, end, marks) {
    // marks: функция(offset) -> имя класса или ''
    var out = [];
    for (var row = start; row < end; row += 16) {
      var hexPart = '', ascPart = '';
      for (var i = 0; i < 16; i++) {
        var o = row + i;
        if (o >= end || o >= u8.length) { hexPart += '   '; continue; }
        var cls = marks ? marks(o) : '';
        var hb = hx(u8[o]), ab = esc(asciiOf(u8[o]));
        if (cls) { hb = '<mark class="' + cls + '">' + hb + '</mark>'; ab = '<mark class="' + cls + '">' + ab + '</mark>'; }
        hexPart += hb + (i === 7 ? '  ' : ' ');
        ascPart += ab;
      }
      out.push('<span class="off">' + hx(row, 8) + '</span>  ' + hexPart + ' ' + ascPart);
    }
    return out.join('\n');
  }

  // ------------------------------------------------------------------ разбор ELF64
  var PT = { 0: 'NULL', 1: 'LOAD', 2: 'DYNAMIC', 3: 'INTERP', 4: 'NOTE', 5: 'SHLIB', 6: 'PHDR', 7: 'TLS',
    0x6474e550: 'GNU_EH_FRAME', 0x6474e551: 'GNU_STACK', 0x6474e552: 'GNU_RELRO', 0x6474e553: 'GNU_PROPERTY' };
  var DT = { 1: 'NEEDED', 2: 'PLTRELSZ', 3: 'PLTGOT', 4: 'HASH', 5: 'STRTAB', 6: 'SYMTAB', 7: 'RELA', 8: 'RELASZ',
    9: 'RELAENT', 10: 'STRSZ', 11: 'SYMENT', 12: 'INIT', 13: 'FINI', 14: 'SONAME', 15: 'RPATH', 20: 'PLTREL',
    21: 'DEBUG', 22: 'TEXTREL', 23: 'JMPREL', 24: 'BIND_NOW', 25: 'INIT_ARRAY', 26: 'FINI_ARRAY',
    27: 'INIT_ARRAYSZ', 28: 'FINI_ARRAYSZ', 29: 'RUNPATH', 30: 'FLAGS',
    0x6ffffef5: 'GNU_HASH', 0x6ffffff0: 'VERSYM', 0x6ffffff9: 'RELACOUNT', 0x6ffffffa: 'RELCOUNT',
    0x6ffffffb: 'FLAGS_1', 0x6ffffffe: 'VERNEED', 0x6fffffff: 'VERNEEDNUM' };
  var ET = { 0: 'NONE', 1: 'REL (объектный файл)', 2: 'EXEC (исполняемый файл с фиксированными адресами)',
    3: 'DYN (позиционно-независимый файл или разделяемая библиотека)', 4: 'CORE' };
  var EM = { 3: 'Intel 80386', 40: 'ARM', 62: 'AMD x86-64', 183: 'AArch64', 243: 'RISC-V' };

  function cstr(u8, off) {
    var s = '';
    for (var i = off; i < u8.length && u8[i] !== 0; i++) s += String.fromCharCode(u8[i]);
    return s;
  }
  function parseElf(u8) {
    var r = { ok: false };
    if (u8.length < 64 || u8[0] !== 0x7f || u8[1] !== 0x45 || u8[2] !== 0x4c || u8[3] !== 0x46) {
      r.error = 'Это не ELF: первые байты не 7F 45 4C 46.'; return r;
    }
    if (u8[4] !== 2 || u8[5] !== 1) { r.error = 'Поддерживаются только 64-разрядные ELF с порядком байтов little-endian.'; return r; }
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    function u16(o) { return dv.getUint16(o, true); }
    function u32(o) { return dv.getUint32(o, true); }
    function u64(o) { return Number(dv.getBigUint64(o, true)); }
    function i64(o) { return dv.getBigInt64(o, true); }
    try {
      r.e_type = u16(16); r.e_machine = u16(18); r.entry = u64(24);
      var phoff = u64(32), shoff = u64(40), phentsize = u16(54), phnum = u16(56);
      var shentsize = u16(58), shnum = u16(60), shstrndx = u16(62);
      r.phdrs = [];
      for (var i = 0; i < phnum; i++) {
        var o = phoff + i * phentsize;
        if (o + 56 > u8.length) break;
        r.phdrs.push({ type: u32(o), flags: u32(o + 4), offset: u64(o + 8), vaddr: u64(o + 16),
          filesz: u64(o + 32), memsz: u64(o + 40) });
      }
      r.sections = [];
      for (i = 0; i < shnum; i++) {
        o = shoff + i * shentsize;
        if (o + 64 > u8.length) break;
        r.sections.push({ nameOff: u32(o), type: u32(o + 4), addr: u64(o + 16), offset: u64(o + 24),
          size: u64(o + 32), link: u32(o + 40), entsize: u64(o + 56) });
      }
      if (r.sections[shstrndx]) {
        var strtab = r.sections[shstrndx];
        r.sections.forEach(function (s) { s.name = cstr(u8, strtab.offset + s.nameOff); });
      }
      r.dyn = [];
      var pd = r.phdrs.filter(function (p) { return p.type === 2; })[0];
      if (pd) {
        for (o = pd.offset; o + 16 <= pd.offset + pd.filesz && o + 16 <= u8.length; o += 16) {
          var tag = Number(i64(o)), val = u64(o + 8);
          if (tag === 0) break;
          r.dyn.push({ tag: tag, val: val });
        }
      }
      // Строки динамической секции: адрес DT_STRTAB переводим в смещение по сегментам LOAD.
      var strAddr = (r.dyn.filter(function (d) { return d.tag === 5; })[0] || {}).val;
      var strOff = vaddrToOffset(r, strAddr);
      r.needed = r.dyn.filter(function (d) { return d.tag === 1; }).map(function (d) {
        return strOff == null ? '?' : cstr(u8, strOff + d.val);
      });
      // Имена динамических символов – через секцию SHT_DYNSYM и связанную с ней таблицу строк.
      // Из обычной таблицы SHT_SYMTAB берём только неопределённые символы (st_shndx = 0) – ссылки на внешние функции.
      r.dynsyms = []; r.undefSyms = [];
      r.hasDynsym = false; r.hasSymtab = false;
      r.sections.forEach(function (s) {
        if ((s.type !== 11 && s.type !== 2) || !r.sections[s.link]) return;
        var names = r.sections[s.link];
        if (s.type === 11) r.hasDynsym = true; else r.hasSymtab = true;
        for (var so = s.offset; so + 24 <= s.offset + s.size; so += 24) {
          var nm = cstr(u8, names.offset + u32(so));
          if (!nm) continue;
          if (s.type === 11) r.dynsyms.push(nm);
          else if (u16(so + 6) === 0) r.undefSyms.push(nm);
        }
      });
      r.flags = (r.dyn.filter(function (d) { return d.tag === 30; })[0] || { val: 0 }).val;
      r.flags1 = (r.dyn.filter(function (d) { return d.tag === 0x6ffffffb; })[0] || { val: 0 }).val;
      var gs = r.phdrs.filter(function (p) { return p.type === 0x6474e551; })[0];
      r.gnuStack = gs ? gs.flags : null;
      r.nx = gs ? !(gs.flags & 1) : false;
      r.relro = r.phdrs.some(function (p) { return p.type === 0x6474e552; });
      r.bindNow = !!(r.flags & 0x8) || !!(r.flags1 & 0x1) || r.dyn.some(function (d) { return d.tag === 24; });
      r.pie = r.e_type === 3 && !!(r.flags1 & 0x08000000);
      r.canary = r.dynsyms.indexOf('__stack_chk_fail') >= 0;
      // Известные защищённые варианты функций glibc (_FORTIFY_SOURCE); прочие *_chk – только неподтверждённые признаки.
      var FORT = new RegExp('^__(' + "asprintf|confstr|dprintf|explicit_bzero|fdelt|fgets|fgets_unlocked|fgetws|fgetws_unlocked|fprintf|fread|fread_unlocked|fwprintf|getcwd|getdomainname|getgroups|gethostname|getlogin_r|gets|getwd|longjmp|mbsnrtowcs|mbsrtowcs|mbstowcs|memcpy|memmove|mempcpy|memset|obstack_printf|obstack_vprintf|poll|ppoll|pread|pread64|printf|read|readlink|readlinkat|realpath|recv|recvfrom|snprintf|sprintf|stpcpy|stpncpy|strcat|strcpy|strncat|strncpy|swprintf|syslog|ttyname_r|vasprintf|vdprintf|vfprintf|vfwprintf|vprintf|vsnprintf|vsprintf|vswprintf|vsyslog|vwprintf|wcpcpy|wcpncpy|wcrtomb|wcscat|wcscpy|wcsncat|wcsncpy|wcsnrtombs|wcsrtombs|wcstombs|wctomb|wmemcpy|wmemmove|wmempcpy|wmemset|wprintf" + ')_chk$');
      r.fortify = r.dynsyms.filter(function (n) { return FORT.test(n); });
      r.chkOther = r.dynsyms.filter(function (n) { return /_chk$/.test(n) && n !== '__stack_chk_fail' && !FORT.test(n); });
      r.canarySymtab = r.undefSyms.indexOf('__stack_chk_fail') >= 0;
      r.fortifySymtab = r.undefSyms.filter(function (n) { return FORT.test(n); });
      r.chkOtherSymtab = r.undefSyms.filter(function (n) { return /_chk$/.test(n) && n !== '__stack_chk_fail' && !FORT.test(n); });
      r.ok = true;
    } catch (e) {
      r.error = 'Файл повреждён или обрезан: ' + e.message;
    }
    return r;
  }
  function vaddrToOffset(r, addr) {
    if (addr == null) return null;
    for (var i = 0; i < r.phdrs.length; i++) {
      var p = r.phdrs[i];
      if (p.type === 1 && addr >= p.vaddr && addr < p.vaddr + p.filesz) return p.offset + (addr - p.vaddr);
    }
    return null;
  }
  function sectionAt(r, off) {
    if (!r || !r.sections) return '';
    for (var i = 0; i < r.sections.length; i++) {
      var s = r.sections[i];
      if (s.type !== 8 && s.size && off >= s.offset && off < s.offset + s.size) return s.name || '';
    }
    if (off < 64) return 'заголовок ELF';
    return '';
  }
  function rwx(f) { return (f & 4 ? 'R' : ' ') + (f & 2 ? 'W' : ' ') + (f & 1 ? 'E' : ' '); }
  function flagNames(v, table) {
    var out = [];
    Object.keys(table).forEach(function (bit) { if (v & Number(bit)) out.push(table[bit]); });
    return out.join(' ') || '0';
  }
  var DF = { 1: 'ORIGIN', 2: 'SYMBOLIC', 4: 'TEXTREL', 8: 'BIND_NOW', 16: 'STATIC_TLS' };
  var DF1 = { 1: 'NOW', 2: 'GLOBAL', 8: 'NODELETE', 0x80: 'ORIGIN', 0x8000000: 'PIE' };

  // Для объектного файла (тип REL) и файла без .dynsym отсутствие признака не доказывает отсутствие защиты:
  // такие строки помечаются «нельзя определить по этому файлу», а не «нет».
  function checksec(name, r) {
    if (!r.ok) return name + ': ' + r.error;
    var NA = 'нельзя определить по этому файлу';
    var rel = r.e_type === 1;
    var relNA = NA + ' (объектный файл REL: заголовков программы и динамической секции нет)';
    var noDyn = NA + ' (таблицы .dynsym нет' + (r.hasSymtab ? ', а в .symtab ссылки на ' : ', .symtab тоже нет');
    var relro = rel ? relNA : (r.relro ? (r.bindNow ? 'полный (GNU_RELRO и BIND_NOW)' : 'частичный (GNU_RELRO без BIND_NOW)') : 'нет (сегмента GNU_RELRO нет)');
    var canary = r.canary ? 'есть (__stack_chk_fail в .dynsym)'
      : (r.hasDynsym ? 'нет (__stack_chk_fail в .dynsym не найден)'
        : (r.canarySymtab ? 'есть (ссылка на __stack_chk_fail в .symtab)' : noDyn + (r.hasSymtab ? '__stack_chk_fail нет)' : ')')));
    var nx = rel ? relNA : (r.gnuStack == null ? 'нет данных (сегмента GNU_STACK нет)' : (r.nx ? 'есть (GNU_STACK ' + rwx(r.gnuStack).trim() + ')' : 'нет (GNU_STACK ' + rwx(r.gnuStack).trim() + ', стек исполняемый)'));
    var pie = rel ? relNA : (r.e_type === 3 ? (r.pie ? 'есть (тип DYN, флаг PIE в FLAGS_1)' : 'тип DYN без флага PIE: похоже на разделяемую библиотеку') : 'нет (тип ' + (ET[r.e_type] || r.e_type).split(' ')[0] + ')');
    var other = (r.hasDynsym ? r.chkOther : r.chkOtherSymtab) || [];
    var otherNote = other.length ? '; неподтверждённые признаки: ' + other.join(', ') : '';
    var fort = r.hasDynsym ? (r.fortify.length ? 'есть: ' + r.fortify.join(', ') + otherNote : (other.length ? 'нельзя определить: известных защищённых функций нет' + otherNote : 'функций *_chk нет'))
      : (r.fortifySymtab.length ? 'есть: ' + r.fortifySymtab.join(', ') + ' (ссылки в .symtab)' + otherNote : noDyn + (r.hasSymtab ? 'известных защищённых функций нет' + otherNote + ')' : ')'));
    return [
      'Файл:        ' + name,
      'RELRO:       ' + relro,
      'Канарейка:   ' + canary,
      'NX:          ' + nx,
      'PIE:         ' + pie,
      'FORTIFY:     ' + fort
    ].join('\n');
  }

  // ================================================================== Лабораторная 1
  var KIND = {
    elf: { name: 'ELF', why: '7F 45 4C 46 – «\\x7fELF». Пятый байт 02 – 64-разрядный файл, шестой 01 – порядок байтов little-endian.' },
    pe: { name: 'PE (MZ)', why: '4D 5A – «MZ», заголовок DOS. По смещению 0x3C записан адрес заголовка PE (здесь 0x80), по этому адресу – подпись «PE» и два нулевых байта. Заголовок собран для занятия, заглушка DOS – стандартная.' },
    zip: { name: 'ZIP', why: '50 4B 03 04 – «PK», локальный заголовок файла в архиве ZIP. Так же начинаются DOCX, XLSX и JAR: это ZIP-архивы.' },
    pdf: { name: 'PDF', why: '25 50 44 46 2D – «%PDF-», за ним версия формата.' },
    png: { name: 'PNG', why: '89 50 4E 47 0D 0A 1A 0A – подпись PNG, за ней блок IHDR с размером картинки.' },
    ar: { name: 'ar-архив (.a)', why: '21 3C 61 72 63 68 3E 0A – «!<arch>». Так хранятся статические библиотеки .a; внутри – объектные файлы, здесь crc.o.' },
    'class': { name: 'класс Java', why: 'CA FE BA BE – файл класса Java, затем версия формата (00 00 00 41: старшая версия 65). Заголовок собран для занятия.' },
    text: { name: 'текст C', why: 'Сигнатуры нет: печатные символы ASCII и байты UTF-8 (D0, D1 – кириллица). Начало «/*» – комментарий C.' }
  };
  var KIND_ORDER = ['elf', 'pe', 'zip', 'pdf', 'png', 'ar', 'class', 'text'];

  function initLab1() {
    var grid = $('#l1-samples');
    if (!grid) return;
    D.lab1.samples.forEach(function (s) {
      var u = fromB64(s.b64);
      var card = document.createElement('div');
      card.className = 'sample';
      var opts = '<option value="">выберите формат</option>' + KIND_ORDER.map(function (k) {
        return '<option value="' + k + '">' + esc(KIND[k].name) + '</option>';
      }).join('');
      card.innerHTML = '<h5 id="l1-s' + s.id + '-h">Образец ' + s.id + ' <small>' + s.len + ' байт</small></h5>' +
        '<div class="scroll" tabindex="0" role="region" aria-labelledby="l1-s' + s.id + '-h"><pre class="hex">' + hexLines(u, 0, u.length) + '</pre></div>' +
        '<label class="field">Формат образца ' + s.id + ' <select id="l1-a' + s.id + '">' + opts + '</select></label>';
      grid.appendChild(card);
    });
    $('#l1-check').addEventListener('click', function () {
      var items = D.lab1.samples.map(function (s) {
        var v = $('#l1-a' + s.id).value;
        var st = !v ? 'empty' : (v === s.kind ? 'ok' : 'bad');
        var text = st === 'ok' ? KIND[s.kind].why : (st === 'empty' ? 'Формат не выбран.' : 'Посмотрите на первые 4–8 байт и сравните с сигнатурами из подсказки.');
        return { state: st, title: 'Образец ' + s.id + (st === 'ok' ? ' – ' + KIND[s.kind].name : ''), text: esc(text) };
      });
      var folder = radioValue('l1-odd');
      items.push({
        state: !folder ? 'empty' : (folder === D.lab1.expect.odd ? 'ok' : 'bad'),
        title: 'Папка исходников',
        text: folder === D.lab1.expect.odd
          ? 'Файл ' + esc(folder) + ' начинается с 7F 45 4C 46, тип e_type = 1 (REL): это объектный файл, собранный компилятором, а не исходный текст.'
          : (folder ? 'У ' + esc(folder) + ' печатный текст. Откройте первые байты каждого файла и найдите тот, что начинается не с текста.' : 'Файл не выбран.')
      });
      showResult($('#l1-result'), items, 'lab-1');
    });
    // Папка исходников
    var tbody = $('#l1-folder tbody');
    D.lab1.folder.forEach(function (f, i) {
      var tr = document.createElement('tr');
      tr.innerHTML = '<td><code>' + esc(f.name) + '</code></td><td class="num">' + fmtSize(f.size) + '</td>' +
        '<td><button type="button" class="btn small" data-i="' + i + '">Первые байты</button></td>';
      tbody.appendChild(tr);
    });
    var radios = $('#l1-odd-list');
    D.lab1.folder.forEach(function (f) {
      var lab = document.createElement('label');
      lab.className = 'opt';
      lab.innerHTML = '<input type="radio" name="l1-odd" value="' + esc(f.name) + '"> <code>' + esc(f.name) + '</code>';
      radios.appendChild(lab);
    });
    tbody.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-i]');
      if (!b) return;
      var f = D.lab1.folder[Number(b.dataset.i)];
      var u = fromB64(f.b64);
      $('#l1-view-title').textContent = f.name + ': первые ' + Math.min(64, u.length) + ' байт';
      $('#l1-view').innerHTML = hexLines(u, 0, Math.min(64, u.length));
      $('#l1-view-wrap').hidden = false;
    });
  }

  // ================================================================== Лабораторная 2
  var hexState = { u8: null, pos: 0, mark: null };
  var PAGE = 512;
  function renderHex2() {
    var u = hexState.u8, start = Math.max(0, Math.min(hexState.pos - hexState.pos % 16, Math.max(0, u.length - 16)));
    var end = Math.min(u.length, start + PAGE);
    var m = hexState.mark;
    $('#l2-hex').innerHTML = hexLines(u, start, end, m ? function (o) { return o >= m[0] && o < m[1] ? 'hl' : ''; } : null);
    $('#l2-range').textContent = 'Показаны байты 0x' + hx(start, 4) + '–0x' + hx(end - 1, 4) + ' из 0x' + hx(u.length, 4) + '.';
    hexState.pos = start;
  }
  function jumpHex(off, len) {
    hexState.pos = Math.max(0, off - 64);
    hexState.mark = [off, off + (len || 1)];
    renderHex2();
    var wrap = $('#l2-hex-wrap');
    wrap.scrollTop = 0;
  }
  function findAll(u8, needle, limit) {
    var res = [];
    if (!needle.length) return res;
    outer: for (var i = 0; i + needle.length <= u8.length; i++) {
      for (var j = 0; j < needle.length; j++) if (u8[i + j] !== needle[j]) continue outer;
      res.push(i);
      if (res.length >= limit) break;
    }
    return res;
  }
  function extractStrings(u8, min) {
    var out = [], start = -1;
    for (var i = 0; i <= u8.length; i++) {
      var p = i < u8.length && (printable(u8[i]) || u8[i] === 9);
      if (p && start < 0) start = i;
      if (!p && start >= 0) {
        if (i - start >= min) {
          var s = '';
          for (var j = start; j < i; j++) s += String.fromCharCode(u8[j]);
          out.push({ off: start, s: s });
        }
        start = -1;
      }
    }
    return out;
  }
  function initLab2() {
    if (!$('#l2-hex')) return;
    hexState.u8 = fromB64(D.lab2.b64);
    $('#l2-info').textContent = D.lab2.file + ', ' + fmtSize(D.lab2.size) + ', SHA-256 ' + D.lab2.sha256;
    renderHex2();
    $('#l2-prev').addEventListener('click', function () { hexState.pos = Math.max(0, hexState.pos - PAGE); renderHex2(); });
    $('#l2-next').addEventListener('click', function () {
      hexState.pos = Math.min(hexState.u8.length - 16, hexState.pos + PAGE); renderHex2();
    });
    $('#l2-goto-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var raw = $('#l2-goto').value.trim();
      var st = $('#l2-search-status');
      if (!/^(0x)?[0-9a-f]+$/i.test(raw)) { st.textContent = 'Введите смещение шестнадцатеричным числом, например 0x2000 или 2000.'; return; }
      var v = parseInt(raw.replace(/^0x/i, ''), 16);
      if (isNaN(v) || v < 0 || v >= hexState.u8.length) { st.textContent = 'Смещение вне файла: от 0 до ' + hx(hexState.u8.length - 1) + ' (hex).'; return; }
      jumpHex(v, 1);
      st.textContent = 'Переход к смещению 0x' + hx(v, 4) + '.';
    });
    $('#l2-search-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var q = $('#l2-q').value, mode = radioValue('l2-mode') || 'text', needle;
      var st = $('#l2-search-status'), list = $('#l2-hits');
      list.innerHTML = '';
      if (mode === 'hex') {
        var clean = q.replace(/[\s,]/g, '').replace(/^0x/i, '');
        if (!/^([0-9a-f]{2})+$/i.test(clean)) { st.textContent = 'Введите байты в hex парами, например: 7f 45 4c 46.'; return; }
        needle = new Uint8Array(clean.match(/../g).map(function (b) { return parseInt(b, 16); }));
      } else {
        if (!q) { st.textContent = 'Введите текст для поиска.'; return; }
        needle = utf8(q);
      }
      var hits = findAll(hexState.u8, needle, 50);
      st.textContent = hits.length ? 'Найдено: ' + hits.length + (hits.length === 50 ? ' (показаны первые 50)' : '') + '. Выберите смещение, чтобы показать его в дампе.' : 'Совпадений нет.';
      hits.forEach(function (o) {
        var li = document.createElement('li');
        li.innerHTML = '<button type="button" class="link" data-off="' + o + '" data-len="' + needle.length + '">0x' + hx(o, 4) + '</button>';
        list.appendChild(li);
      });
      if (hits.length) jumpHex(hits[0], needle.length);
    });
    $('#l2-hits').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-off]');
      if (b) jumpHex(Number(b.dataset.off), Number(b.dataset.len));
    });
    var stringsCache = [];
    function renderStrings() {
      var f = $('#l2-filter').value.toLowerCase();
      var rows = stringsCache.filter(function (x) { return !f || x.s.toLowerCase().indexOf(f) >= 0; });
      $('#l2-strings-status').textContent = 'Строк длиной от ' + $('#l2-min').value + ' символов: ' + stringsCache.length +
        (f ? ', с фильтром «' + $('#l2-filter').value + '»: ' + rows.length : '') + '.';
      $('#l2-strings tbody').innerHTML = rows.map(function (x) {
        return '<tr><td><button type="button" class="link" data-off="' + x.off + '" data-len="' + x.s.length + '">0x' + hx(x.off, 4) + '</button></td><td><code>' + esc(x.s) + '</code></td></tr>';
      }).join('');
    }
    $('#l2-strings-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var min = Math.max(2, Math.min(64, parseInt($('#l2-min').value, 10) || 4));
      $('#l2-min').value = min;
      stringsCache = extractStrings(hexState.u8, min);
      $('#l2-strings-wrap').hidden = false;
      renderStrings();
    });
    $('#l2-filter').addEventListener('input', function () { if (stringsCache.length) renderStrings(); });
    $('#l2-strings').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-off]');
      if (b) { jumpHex(Number(b.dataset.off), Number(b.dataset.len)); $('#l2-hex-wrap').focus(); }
    });

    $('#l2-check').addEventListener('click', function () {
      var pw = $('#l2-pw').value.trim().replace(/^["'«]|["'»]$/g, '');
      // Адрес: схема и имя сервера – без учёта регистра, путь – с учётом регистра, как в файле.
      var url = $('#l2-url').value.trim().replace(/^["'«]|["'»]$/g, '');
      if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = 'https://' + url;
      url = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^\/?#]*/i, function (m) { return m.toLowerCase(); });
      // Версия: номер целиком или вся строка с именем библиотеки, без лишних цифр.
      var ver = $('#l2-ver').value.trim().replace(/^["'«]|["'»]$/g, '').replace(/\s+/g, ' ');
      Promise.all([shaText(pw), shaText(url), shaText(ver)]).then(function (h) {
        var e = D.lab2.expect;
        var verOk = h[2] === e.version || h[2] === e.versionFull;
        var items = [
          { state: !pw ? 'empty' : (h[0] === e.password ? 'ok' : 'bad'), title: 'Пароль',
            text: h[0] === e.password ? 'Строка лежит в .rodata сразу после «admin»: компилятор сложил константы подряд.' : 'Ищите строку рядом с «admin». Регистр важен.' },
          { state: !url ? 'empty' : (h[1] === e.url ? 'ok' : 'bad'), title: 'Адрес обновления',
            text: h[1] === e.url ? 'Адрес попал в файл целиком, вместе с путём.' : 'Попробуйте поиск по тексту «https». Путь в адресе впишите точно как в файле: регистр букв в нём важен.' },
          { state: !ver ? 'empty' : (verOk ? 'ok' : 'bad'), title: 'Версия библиотеки',
            text: verOk ? 'Строка версии – подсказка о заимствованном компоненте и его версии, но не доказательство: в динамических зависимостях auth указана только libc.so.6. Состав подтверждают по зависимостям, журналу сборки и сведениям разработчика.' : 'Ищите строку с именем библиотеки и номером версии вида N.N.N. Впишите номер целиком или всю строку вместе с именем библиотеки.' }
        ];
        showResult($('#l2-result'), items, 'lab-2');
      });
    });
  }

  // ================================================================== Лабораторная 3
  var lab3Parsed = {};
  function renderElf(name, r) {
    var box = $('#l3-elf');
    if (!r.ok) { box.innerHTML = '<p class="warn">' + esc(r.error) + '</p>'; return; }
    var h = '<h5>' + esc(name) + '</h5><div class="scroll" tabindex="0" role="region" aria-label="Заголовок ELF: ' + esc(name) + '"><table class="t"><caption>Заголовок ELF</caption><tbody>' +
      '<tr><th scope="row">e_type</th><td>' + r.e_type + ' – ' + esc(ET[r.e_type] || 'неизвестно') + '</td></tr>' +
      '<tr><th scope="row">e_machine</th><td>' + r.e_machine + ' – ' + esc(EM[r.e_machine] || 'другая архитектура') + '</td></tr>' +
      '<tr><th scope="row">Точка входа</th><td><code>0x' + r.entry.toString(16) + '</code></td></tr>' +
      '<tr><th scope="row">Нужные библиотеки</th><td>' + (r.needed.length ? r.needed.map(function (n) { return '<code>' + esc(n) + '</code>'; }).join(', ') : 'нет') + '</td></tr>' +
      '</tbody></table></div>';
    h += '<div class="scroll" tabindex="0" role="region" aria-label="Заголовки программы: ' + esc(name) + '"><table class="t"><caption>Заголовки программы (program headers)</caption><thead><tr><th scope="col">Тип</th><th scope="col">Права</th><th scope="col">Смещение</th><th scope="col">Адрес</th><th scope="col">Размер</th></tr></thead><tbody>' +
      r.phdrs.map(function (p) {
        var t = PT[p.type] || ('0x' + p.type.toString(16));
        var key = p.type === 0x6474e551 || p.type === 0x6474e552 || p.type === 2;
        return '<tr' + (key ? ' class="key"' : '') + '><td>' + t + '</td><td><code>' + rwx(p.flags) + '</code></td><td><code>0x' + p.offset.toString(16) + '</code></td><td><code>0x' + p.vaddr.toString(16) + '</code></td><td><code>0x' + p.memsz.toString(16) + '</code></td></tr>';
      }).join('') + '</tbody></table></div>';
    h += '<div class="scroll" tabindex="0" role="region" aria-label="Секция DYNAMIC: ' + esc(name) + '"><table class="t"><caption>Записи секции DYNAMIC</caption><thead><tr><th scope="col">Тег</th><th scope="col">Значение</th></tr></thead><tbody>' +
      r.dyn.map(function (d) {
        var t = DT[d.tag] || ('0x' + d.tag.toString(16)), v = '0x' + d.val.toString(16);
        if (d.tag === 30) v += ' (' + flagNames(d.val, DF) + ')';
        if (d.tag === 0x6ffffffb) v += ' (' + flagNames(d.val, DF1) + ')';
        var key = d.tag === 30 || d.tag === 0x6ffffffb || d.tag === 24;
        return '<tr' + (key ? ' class="key"' : '') + '><td>' + t + '</td><td><code>' + v + '</code></td></tr>';
      }).join('') + '</tbody></table></div>';
    function symList(list) {
      return list.map(function (n) {
        return n === '__stack_chk_fail' ? '<mark class="hl"><code>' + esc(n) + '</code></mark>' : '<code>' + esc(n) + '</code>';
      }).join(', ');
    }
    h += '<p><b>Динамические символы (.dynsym):</b> ' + (r.hasDynsym ? symList(r.dynsyms) : 'таблицы нет') + '</p>';
    if (!r.hasDynsym && r.undefSyms.length) h += '<p><b>Ссылки на внешние символы в .symtab:</b> ' + symList(r.undefSyms) + '</p>';
    box.innerHTML = h;
  }
  function initLab3() {
    if (!$('#l3-elf')) return;
    Object.keys(D.lab3.files).forEach(function (n) { lab3Parsed[n] = parseElf(fromB64(D.lab3.files[n])); });
    var tabs = $$('#l3-tabs button');
    tabs.forEach(function (b) {
      b.addEventListener('click', function () {
        tabs.forEach(function (t) { t.setAttribute('aria-pressed', t === b ? 'true' : 'false'); });
        renderElf(b.dataset.file, lab3Parsed[b.dataset.file]);
        $('#l3-own-status').textContent = 'Показан разбор файла ' + b.dataset.file + '.';
      });
    });
    renderElf('echo-hardened', lab3Parsed['echo-hardened']);
    $('#l3-own').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var r = parseElf(new Uint8Array(reader.result));
        lab3Parsed['свой файл: ' + f.name] = r;
        tabs.forEach(function (t) { t.setAttribute('aria-pressed', 'false'); });
        renderElf('свой файл: ' + f.name, r);
        $('#l3-own-status').textContent = r.ok ? 'Файл разобран в браузере, на сервер он не отправлялся.' : r.error;
      };
      reader.readAsArrayBuffer(f);
    });
    $('#l3-checksec').addEventListener('click', function () {
      $('#l3-cs').textContent = Object.keys(lab3Parsed).map(function (n) { return checksec(n, lab3Parsed[n]); }).join('\n\n');
      $('#l3-cs-wrap').hidden = false;
      $('#l3-own-status').textContent = 'Вывод «checksec» показан под кнопкой.';
    });
    var PROPS = [
      ['pie', 'PIE'], ['nx', 'Неисполняемый стек (NX)'], ['relro', 'RELRO (сегмент GNU_RELRO)'],
      ['bind_now', 'BIND_NOW'], ['canary', 'Канарейка (__stack_chk_fail)']
    ];
    $('#l3-check').addEventListener('click', function () {
      var items = [];
      ['echo-hardened', 'echo-plain'].forEach(function (file) {
        var exp = D.lab3.expect[file];
        PROPS.forEach(function (p) {
          var sel = $('#l3-' + file + '-' + p[0]).value;
          var want = exp[p[0]] ? 'yes' : 'no';
          var st = !sel ? 'empty' : (sel === want ? 'ok' : 'bad');
          items.push({ state: st, title: file + ': ' + p[1], text: st === 'ok' ? 'Совпадает с разбором файла.' : (st === 'empty' ? 'Не заполнено.' : 'Сверьтесь с таблицами разбора и с выводом «checksec».') });
        });
      });
      showResult($('#l3-result'), items, 'lab-3');
    });
  }

  // ================================================================== Лабораторная 4
  // Контекст в ASCII: подсвечены только байты, которые отличаются от другой сборки.
  function asciiCtx(u, other, s, e, pad) {
    var a = Math.max(0, s - pad), b = Math.min(u.length, e + pad), out = '';
    for (var i = a; i < b; i++) {
      var c = printable(u[i]) ? esc(String.fromCharCode(u[i])) : '<span class="np">·</span>';
      out += (i >= s && i < e && u[i] !== other[i]) ? '<mark class="hl">' + c + '</mark>' : c;
    }
    return out;
  }
  // Участки различий: различия через промежуток до трёх одинаковых байт объединяются,
  // но участок не переходит через границу секции (cuts – смещения границ секций обеих сборок).
  // Участок начинается и заканчивается различающимся байтом.
  function diffRanges(a, b, cuts) {
    var res = [], i = 0, n = Math.min(a.length, b.length);
    while (i < n) {
      if (a[i] === b[i]) { i++; continue; }
      var s = i, gap = 0, e = i;
      while (i < n) {
        if (i > s && cuts && cuts[i]) break;
        if (a[i] !== b[i]) { e = i + 1; gap = 0; } else if (++gap >= 4) break;
        i++;
      }
      res.push([s, e]);
    }
    if (a.length !== b.length) res.push([n, Math.max(a.length, b.length)]);
    return res;
  }
  function sectionCuts(list) {
    var cuts = {};
    list.forEach(function (r) {
      (r.sections || []).forEach(function (s) {
        if (s.type === 8 || !s.size) return;
        cuts[s.offset] = true; cuts[s.offset + s.size] = true;
      });
    });
    return cuts;
  }
  function countDiff(a, b, s, e) {
    var k = 0;
    for (var i = s; i < e; i++) if (i >= a.length || i >= b.length || a[i] !== b[i]) k++;
    return k;
  }
  function initLab4() {
    if (!$('#l4-hashes')) return;
    var files = {};
    D.lab4.names.forEach(function (n) { files[n] = fromB64(D.lab4.files[n]); });
    var tb = $('#l4-hashes tbody');
    tb.innerHTML = D.lab4.names.map(function (n) {
      return '<tr><td><code>' + n + '</code></td><td class="num">' + fmtSize(files[n].length) + '</td><td><code class="hash" id="l4-h-' + n + '">ещё не посчитан</code></td></tr>';
    }).join('');
    $('#l4-src').textContent = D.lab4.source;
    $('#l4-cmds').textContent = D.lab4.commands.join('\n');
    $('#l4-hash').addEventListener('click', function () {
      var st = $('#l4-hash-status');
      st.textContent = 'Считаю…';
      Promise.all(D.lab4.names.map(function (n) { return sha256(files[n]); })).then(function (hs) {
        var bad = [];
        hs.forEach(function (h, i) {
          var n = D.lab4.names[i];
          $('#l4-h-' + n).textContent = h;
          if (h !== D.lab4.expect.sha256[n]) bad.push(n);
        });
        st.textContent = 'Готово, способ расчёта: ' + hashEngine + '.' + (bad.length ? ' Внимание: не совпали с эталоном генератора: ' + bad.join(', ') + '.' : ' Все четыре значения совпали с эталоном, рассчитанным при подготовке данных.');
      });
    });
    var elf1 = parseElf(files['version-build1']), elf2 = parseElf(files['version-build2']);
    var cuts = sectionCuts([elf1, elf2]);
    $('#l4-only-text').addEventListener('change', function () { if (!$('#l4-diff-wrap').hidden) $('#l4-diff').click(); });
    $('#l4-diff').addEventListener('click', function () {
      var a = files['version-build1'], b = files['version-build2'];
      var ranges = diffRanges(a, b, cuts), total = 0;
      for (var i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) total++;
      var onlyText = $('#l4-only-text').checked;
      var rows = ranges.map(function (r) {
        var ctxA = asciiCtx(a, b, r[0], r[1], 16), ctxB = asciiCtx(b, a, r[0], r[1], 16);
        var s1 = sectionAt(elf1, r[0]), s2 = sectionAt(elf2, r[0]);
        return { r: r, sec: s1 === s2 ? s1 : (s1 || '–') + ' / ' + (s2 || '–'), n: countDiff(a, b, r[0], r[1]), ctxA: ctxA, ctxB: ctxB,
          // «Текст рядом»: в различии или в 8 байтах вокруг есть печатная последовательность от 6 символов.
          text: /[\x20-\x7e]{6,}/.test(String.fromCharCode.apply(null, Array.prototype.slice.call(a, Math.max(0, r[0] - 8), r[1] + 8)).replace(/[^\x20-\x7e]/g, '\n')) };
      }).filter(function (x) { return !onlyText || x.text; });
      $('#l4-diff-status').textContent = 'Размеры: ' + a.length + ' и ' + b.length + ' байт. Различаются ' + total + ' байт в ' + ranges.length + ' участках' + (onlyText ? ', показаны участки с текстом рядом: ' + rows.length : '') + '.';
      $('#l4-diff-table tbody').innerHTML = rows.map(function (x) {
        var r = x.r, n = Math.min(r[1] - r[0], 16);
        var ha = toHex(a.subarray(r[0], r[0] + n)).replace(/(..)/g, '$1 ').trim();
        var hb = toHex(b.subarray(r[0], r[0] + n)).replace(/(..)/g, '$1 ').trim();
        return '<tr><td><code>0x' + hx(r[0], 4) + '</code></td><td class="nw">' + esc(x.sec || '–') + '</td><td class="num">' + x.n + '</td>' +
          '<td class="nw"><code>' + ha + (r[1] - r[0] > 16 ? ' …' : '') + '</code><br><code>' + hb + (r[1] - r[0] > 16 ? ' …' : '') + '</code></td>' +
          '<td><code class="ctx">' + x.ctxA + '</code><br><code class="ctx">' + x.ctxB + '</code></td></tr>';
      }).join('');
      $('#l4-diff-wrap').hidden = false;
    });
    $('#l4-check').addEventListener('click', function () {
      var e = D.lab4.expect, picked = checkedValues('l4-what');
      var items = [];
      var KEYS = { date: 'Дата сборки (__DATE__)', time: 'Время сборки (__TIME__)', path: 'Путь к исходному файлу (__FILE__)',
        compiler: 'Версия компилятора (секция .comment)', user: 'Имя учётной записи, под которой шла сборка' };
      Object.keys(KEYS).forEach(function (k) {
        var want = !!e.differs[k], got = picked.indexOf(k) >= 0;
        var why = {
          date: want ? 'Даты разные: сборки сделаны в разные дни.' : 'Дата одинаковая: обе сборки сделаны в один день. В разные дни разошлась бы и она.',
          time: 'Время компиляции разное: между сборками прошло несколько секунд.',
          path: 'Во второй сборке компилятор получил абсолютный путь к файлу, и он попал в строку __FILE__.',
          compiler: 'Строка «GCC: …» в секции .comment одинаковая: компилятор тот же.',
          user: 'Имени учётной записи в этих файлах нет.'
        }[k];
        items.push({ state: got === want ? 'ok' : 'bad', title: KEYS[k] + (want ? ' – различается' : ' – не различается'), text: esc(why) });
      });
      var rep = radioValue('l4-repro');
      items.push({ state: !rep ? 'empty' : ((rep === 'yes') === e.reproEqual ? 'ok' : 'bad'), title: 'Хеши version-repro1 и version-repro2',
        text: e.reproEqual ? 'Совпадают: время зафиксировано переменной SOURCE_DATE_EPOCH, путь к файлу одинаковый, поэтому совпадает и build-id.' : 'Не совпадают.' });
      var g = radioValue('l4-gost');
      items.push({ state: !g ? 'empty' : (g === 'b' ? 'ok' : 'bad'), title: 'ГОСТ Р 56939-2024, п. 5.13.2.6',
        text: 'Требуется предсказуемость результатов сборок; полное бинарное соответствие, по примечанию к пункту, не требуется.' });
      showResult($('#l4-result'), items, 'lab-4');
    });
  }

  // ================================================================== Лабораторная 5
  var NORM5 = {
    'pod2-1': 'ПОД.2, цель 1: обращение к артефактам вне контролируемого репозитория',
    'pod2-2': 'ПОД.2, цель 2: код, анализ которого не выполнен',
    'pod2-3': 'ПОД.2, цель 3: в дистрибутиве исполняемые файлы, не собранные из исходных кодов',
    'pod1-1': 'ПОД.1, усиление 1: модификация машинного кода помимо стандартных средств (компилятора, компоновщика)'
  };
  function initLab5() {
    if (!$('#l5-log')) return;
    var log = D.lab5.log;
    var filter = 'all', hashSel = '';
    function render() {
      var q = $('#l5-q').value.toLowerCase();
      var rows = log.filter(function (r) {
        return (filter === 'all' || r.ev === filter) && (!q || (r.obj + ' ' + r.proc).toLowerCase().indexOf(q) >= 0);
      });
      $('#l5-log tbody').innerHTML = rows.map(function (r) {
        var hcell = r.hash ? '<button type="button" class="link hashbtn" data-h="' + r.hash + '" aria-pressed="' + (hashSel === r.hash) + '" title="Подсветить строки с таким же хешем">' + r.hash.slice(0, 12) + '…</button>' : '';
        return '<tr class="' + (hashSel && r.hash === hashSel ? 'same' : '') + (r.ev === 'сеть' ? ' ev-net' : '') + '"><td class="num">' + r.n + '</td><td class="num">' + r.t + '</td><td class="num">' + r.pid + '</td><td>' + esc(r.proc) + '</td><td>' + esc(r.ev) + '</td><td><code>' + esc(r.obj) + '</code></td><td>' + hcell + '</td></tr>';
      }).join('');
      $('#l5-count').textContent = 'Строк показано: ' + rows.length + ' из ' + log.length + (hashSel ? '. Подсвечены строки с хешем ' + hashSel.slice(0, 12) + '…' : '') + '.';
    }
    $$('#l5-filters button').forEach(function (b) {
      b.addEventListener('click', function () {
        filter = b.dataset.ev;
        $$('#l5-filters button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        render();
      });
    });
    $('#l5-q').addEventListener('input', render);
    $('#l5-log').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-h]');
      if (!b) return;
      hashSel = hashSel === b.dataset.h ? '' : b.dataset.h;
      render();
      var again = $('#l5-log button[data-h="' + b.dataset.h + '"]');
      if (again) again.focus();
    });
    render();
    var rowOpts = '<option value="">строка</option>' + log.map(function (r) { return '<option value="' + r.n + '">' + r.n + '</option>'; }).join('');
    var normOpts = '<option value="">норма</option>' + Object.keys(NORM5).map(function (k) { return '<option value="' + k + '">' + esc(NORM5[k]) + '</option>'; }).join('');
    $$('.l5-row').forEach(function (s) { s.innerHTML = rowOpts; });
    $$('.l5-norm').forEach(function (s) { s.innerHTML = normOpts; });
    var TITLES = { net: 'Скачивание из интернета', prebuilt: 'Готовая библиотека', patched: 'Изменение после компоновки' };
    var ROWHINT = {
      net: 'Ищите событие «сеть» и процесс, который его вызвал.',
      prebuilt: 'Ищите файл, который читают и копируют, но ни один процесс в журнале его не создавал.',
      patched: 'Ищите запись в уже скомпонованный файл после работы ld. Нажмите на хеш, чтобы увидеть, где он меняется.'
    };
    var NORMWHY = {
      net: 'По условиям примера внешние серверы в интернете разработчик не контролирует, поэтому скачивание с зеркала в интернете – обращение сборки к артефакту вне контролируемого разработчиком репозитория.',
      prebuilt: 'По условиям примера библиотека – готовый файл стороннего поставщика без исходных текстов, и она попала в каталог dist: это исполняемый файл, не собираемый разработчиком из исходных кодов.',
      patched: 'По условиям примера сценарий после компоновки переписывает машинный код: это действие помимо стандартных средств систем программирования, таких как компилятор и компоновщик (усиление 1 ПОД.1, уровни контроля 5 и 4). Само по себе оно не недостаток: разработчик описывает и обосновывает модификацию, лаборатория оценивает описание, затронутые модули идут на экспертизу кода.'
    };
    var NEAR = 'Вторая цель (код без анализа) может относиться к делу, но по журналу её не установить: он показывает происхождение файлов, а не результаты анализа.';
    $('#l5-check').addEventListener('click', function () {
      var items = [];
      ['net', 'prebuilt', 'patched'].forEach(function (k) {
        var exp = D.lab5.expect[k];
        var row = Number($('#l5-' + k + '-row').value), norm = $('#l5-' + k + '-norm').value;
        var rowOk = exp.rows.indexOf(row) >= 0;
        items.push({ state: !row ? 'empty' : (rowOk ? 'ok' : 'bad'), title: TITLES[k] + ': строка',
          text: rowOk ? 'Подходят строки ' + exp.rows.join(', ') + '.' : esc(ROWHINT[k]) });
        var st = !norm ? 'empty' : (norm === exp.norm ? 'ok' : (exp.also.indexOf(norm) >= 0 ? 'part' : (norm === 'pod2-2' && k !== 'patched' ? 'near' : 'bad')));
        items.push({ state: st, title: TITLES[k] + ': норма',
          text: st === 'ok' ? esc(NORMWHY[k]) : (st === 'part' ? 'Тоже относится к делу, но точнее – ' + esc(NORM5[exp.norm]) + '. ' + esc(NORMWHY[k]) : (st === 'near' ? esc(NEAR) + ' Выберите требование, которое журнал подтверждает напрямую.' :(st === 'empty' ? 'Норма не выбрана.' : 'Перечитайте цели ПОД.2 и усиление 1 ПОД.1 в блоке «Связь с нормами».'))) });
      });
      showResult($('#l5-result'), items, 'lab-5');
    });
  }

  // ================================================================== Лабораторная 6
  function initLab6() {
    if (!$('#l6-form')) return;
    var L = D.lab6;
    $('#l6-form tbody').innerHTML = L.formular.map(function (f, i) {
      return '<tr><td class="num">' + (i + 1) + '</td><td><code>' + esc(f.name) + '</code></td><td><code class="hash">' + f.sha256 + '</code></td></tr>';
    }).join('');
    var bytes = L.files.map(function (f) { return fromB64(f.b64); });
    $('#l6-dist tbody').innerHTML = L.files.map(function (f, i) {
      return '<tr><td><code>' + esc(f.name) + '</code></td><td class="num">' + fmtSize(f.size) + '</td><td><code class="hash" id="l6-h' + i + '">ещё не посчитан</code></td><td>' +
        (f.text ? '<button type="button" class="btn small" data-i="' + i + '">Содержимое</button>' : '') + '</td></tr>';
    }).join('');
    $('#l6-hash').addEventListener('click', function () {
      var st = $('#l6-hash-status');
      st.textContent = 'Считаю…';
      Promise.all(bytes.map(sha256)).then(function (hs) {
        var bad = [];
        hs.forEach(function (h, i) {
          $('#l6-h' + i).textContent = h;
          if (h !== L.expect.delivered[L.files[i].name]) bad.push(L.files[i].name);
        });
        st.textContent = 'Готово, способ расчёта: ' + hashEngine + '. Сравните каждую строку с формуляром.' + (bad.length ? ' Внимание: расчёт не совпал с данными генератора для ' + bad.join(', ') + '.' : '');
      });
    });
    $('#l6-dist').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-i]');
      if (!b) return;
      var i = Number(b.dataset.i);
      $('#l6-view-title').textContent = L.files[i].name;
      $('#l6-view').textContent = new TextDecoder('utf-8').decode(bytes[i]);
      $('#l6-view-wrap').hidden = false;
    });
    var opts = $('#l6-pick');
    L.files.forEach(function (f) {
      var lab = document.createElement('label');
      lab.className = 'opt';
      lab.innerHTML = '<input type="radio" name="l6-file" value="' + esc(f.name) + '"> <code>' + esc(f.name) + '</code>';
      opts.appendChild(lab);
    });
    $('#l6-check').addEventListener('click', function () {
      var f = radioValue('l6-file'), alg = radioValue('l6-alg');
      var items = [
        { state: !f ? 'empty' : (f === L.expect.mismatch ? 'ok' : 'bad'), title: 'Подменённый файл',
          text: f === L.expect.mismatch ? 'Хеш ' + esc(f) + ' не совпадает с формуляром. В содержимом есть подозрительная строка: сценарий скачивает и выполняет код с внешнего сервера. Что её добавили при подмене, задано условиями учебного примера.' : 'Посчитайте SHA-256 всех файлов и сравните с формуляром построчно, хотя бы первые и последние 8 символов.' },
        { state: !alg ? 'empty' : (alg === 'gost' ? 'ok' : 'bad'), title: 'Алгоритм в сертификации',
          text: 'По Методике контрольные суммы рассчитывают по ГОСТ 34.11-2012 (алгоритм «Стрибог»). SHA-256 здесь только потому, что он есть в браузере.' }
      ];
      showResult($('#l6-result'), items, 'lab-6');
    });
  }

  // ================================================================== Лабораторные 7 и 8: листинги
  function renderListing(text, opts) {
    return text.split('\n').map(function (line) {
      var e = esc(line);
      if (opts && opts.calls && /\bcall\b|R_X86_64_PLT32/.test(line)) e = '<mark class="hl">' + e + '</mark>';
      if (opts && opts.refs) {
        e = e.replace(/# ([0-9a-f]{4}) (&lt;[^&]*&gt;)/, function (m, addr, rest) {
          return '# <button type="button" class="ref" data-addr="' + addr + '" aria-label="Показать строку по адресу 0x' + addr + '">' + addr + '</button> ' + rest;
        });
      }
      return e;
    }).join('\n');
  }
  function initLab7() {
    if (!$('#l7-o0')) return;
    $('#l7-src').textContent = D.lab7.source;
    function draw() {
      var hl = $('#l7-hl').checked;
      $('#l7-o0').innerHTML = renderListing(D.lab7.O0, { calls: hl });
      $('#l7-o2').innerHTML = renderListing(D.lab7.O2, { calls: hl });
    }
    $('#l7-hl').addEventListener('change', draw);
    draw();
    $('#l7-check').addEventListener('click', function () {
      var c = D.lab7.expect.calls;
      var gone = c['O0:handle_key'].filter(function (x) { return c['O2:handle_key'].indexOf(x) < 0; });
      var safe = c['O2:handle_key_safe'].filter(function (x) { return /explicit_bzero/.test(x); })[0];
      var q1 = radioValue('l7-gone'), q2 = radioValue('l7-safe'), q3 = radioValue('l7-why');
      var items = [
        { state: !q1 ? 'empty' : (gone.indexOf(q1) >= 0 ? 'ok' : 'bad'), title: 'Что исчезло при -O2',
          text: gone.indexOf(q1) >= 0 ? 'В handle_key при -O0 есть перемещение «R_X86_64_PLT32 memset», при -O2 его нет.' : 'Сравните строки с R_X86_64_PLT32 в функции handle_key для обеих сборок.' },
        { state: !q2 ? 'empty' : (q2 === 'chk' && safe ? 'ok' : 'bad'), title: 'Очистка в handle_key_safe',
          text: 'При -O2 вызов на месте: ' + esc(safe || '') + '. Это вариант explicit_bzero с проверкой размера буфера, его подставляет защита _FORTIFY_SOURCE, которую gcc в Ubuntu включает при оптимизации.' },
        { state: !q3 ? 'empty' : (q3 === 'dse' ? 'ok' : 'bad'), title: 'Почему исчез memset',
          text: q3 === 'inline' ? 'Нулевых записей в стек (mov … ,0) в листинге -O2 нет: очистка не встроена, а удалена.' : 'Массив key после memset никто не читает, и компилятор вправе считать такую запись лишней. Ошибки в исходном тексте нет, неопределённого поведения тоже.' }
      ];
      showResult($('#l7-result'), items, 'lab-7');
    });
  }

  function parseRodata(text) {
    var mem = {};
    text.split('\n').forEach(function (line) {
      var m = line.match(/^ ([0-9a-f]{4,}) ((?:[0-9a-f]{2,8} ?){1,4})/);
      if (!m) return;
      var addr = parseInt(m[1], 16);
      m[2].trim().split(/\s+/).join('').match(/../g).forEach(function (b, i) { mem[addr + i] = parseInt(b, 16); });
    });
    return mem;
  }
  function initLab8() {
    if (!$('#l8-asm')) return;
    var mem = parseRodata(D.lab8.rodata);
    $('#l8-asm').innerHTML = renderListing(D.lab8.listing, { refs: true });
    $('#l8-ro').textContent = D.lab8.rodata;
    $$('[data-fill="lab8.insnCount"]').forEach(function (n) { n.textContent = D.lab8.insnCount; });
    $('#l8-asm').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-addr]');
      if (!b) return;
      var a = parseInt(b.dataset.addr, 16), s = '';
      while (mem[a] !== undefined && mem[a] !== 0 && s.length < 80) { s += String.fromCharCode(mem[a]); a++; }
      $('#l8-ref').innerHTML = 'Адрес <code>0x' + esc(b.dataset.addr) + '</code> в .rodata: строка «<code>' + esc(s) + '</code>», ' + s.length + ' символов.';
    });
    $('#l8-ndv-show').addEventListener('click', function () {
      $('#l8-ndv-model').hidden = false;
      $('#l8-ndv-model').focus();
    });
    $('#l8-check').addEventListener('click', function () {
      // Имя сравнивается с учётом регистра: strcmp сравнивает байты.
      var user = $('#l8-user').value.trim().replace(/^["'«]|["'»]$/g, '');
      // Длина – только целое число, без дробной части и показателя степени.
      var lenEl = $('#l8-len'), lenRaw = lenEl.value.trim();
      var lenBad = !!(lenEl.validity && lenEl.validity.badInput) || (lenRaw !== '' && !/^\d+$/.test(lenRaw));
      var len = lenRaw === '' || lenBad ? NaN : Number(lenRaw);
      var ch = $('#l8-char').value.trim().replace(/^["'«]|["'»]$/g, '');
      // Число переводится в символ, только если оно помещается в байт: иначе 0x10023 дало бы тот же «#».
      var code = /^0x[0-9a-f]+$/i.test(ch) ? parseInt(ch, 16) : (/^\d{2,3}$/.test(ch) ? parseInt(ch, 10) : -1);
      if (code >= 0 && code <= 0xff) ch = String.fromCharCode(code);
      var v = radioValue('l8-variant');
      Promise.all([shaText(user), shaText(ch)]).then(function (h) {
        var e = D.lab8.expect;
        var items = [
          { state: !user ? 'empty' : (h[0] === e.user ? 'ok' : 'bad'), title: 'Служебная учётная запись',
            text: h[0] === e.user ? 'Третий вызов strcmp сравнивает имя со строкой по адресу 0x2019.' : 'Нажмите на адреса в комментариях к командам lea: третья строка – второе имя. Регистр букв важен: strcmp сравнивает байты.' },
          { state: lenBad ? 'bad' : (isNaN(len) ? 'empty' : (len === e.len ? 'ok' : 'bad')), title: 'Длина пароля',
            text: len === e.len ? 'После strlen идёт cmp rax,0x8 и переход je: длина должна быть ровно 8 байт. strlen считает байты до завершающего нуля, а не символы.' : 'Смотрите команду cmp сразу после вызова strlen. Длину впишите целым числом байт.' },
          { state: !ch ? 'empty' : (h[1] === e.char ? 'ok' : 'bad'), title: 'Первый символ',
            text: h[1] === e.char ? 'cmp BYTE PTR [r12],0x23: байт 0x23 – символ «#». В r12 лежит указатель на пароль, без смещения – значит, первый символ.' : 'Найдите сравнение байта по адресу из r12 и переведите константу из hex в символ ASCII.' },
          { state: !v ? 'empty' : (v === e.variant ? 'ok' : 'bad'), title: 'Вариант кода',
            text: v === e.variant ? 'Вариант Б: И-условие, длина ровно 8, проверяется нулевой символ.' : 'Проверьте три вещи: и/или, «==» или «>=» для длины, какой по счёту символ сравнивается.' }
        ];
        showResult($('#l8-result'), items, 'lab-8');
      });
    });
  }

  // ================================================================== запуск
  function init() {
    if (!D) {
      var warn = $('#data-missing');
      if (warn) warn.hidden = false;
      return;
    }
    var tc = $$('[data-fill="toolchain"]');
    tc.forEach(function (n) { n.textContent = D.toolchain; });
    initLab1(); initLab2(); initLab3(); initLab4(); initLab5(); initLab6(); initLab7(); initLab8();
    var eng = $('#hash-engine');
    if (eng) eng.textContent = hashEngine === 'WebCrypto' ? 'встроенный в браузер WebCrypto' : 'реализация на JavaScript (WebCrypto недоступен)';
    window.REVERSE_LABS = { parseElf: parseElf, sha256: sha256, sha256js: sha256js, checksec: checksec, extractStrings: extractStrings, diffRanges: diffRanges };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
