/* Правила поиска курса: общие для «Практики» (praktika.js), «Вопросов» (faq.js) и поиска по сайту (search.js),
   чтобы одна и та же запись находилась везде одинаково.
   Одинаково читаются: «ё» и «е»; дефис, тире и минус; похожие латинские и русские буквы («КТ» латиницей и по-русски);
   обозначения К-2, К2, K2, «к 2»; номера 5.2 и 5-2. */
((root) => {
  'use strict';
  // какой русской буквой могла быть латинская в обозначении: по виду или по звучанию
  const LAT = { a: 'а', b: 'вб', c: 'сц', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'нх', i: 'и', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'пр', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'у', z: 'з' };
  // буквы, одинаковые на вид
  const TWIN = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };
  // длина строки не меняется: по найденному месту размечается исходный текст
  const base = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[‐‑–—−]/g, '-').replace(/\u00a0/g, ' ');
  const fold = (s) => base(s).replace(/[abcehkmoptxy]/g, (c) => TWIN[c]);
  const CODE = /(^|[^a-zа-я0-9.])([a-zа-я]{1,3})\s?-?\s?0*(\d{1,3})([a-zа-я]?)(?![a-zа-я0-9])/g;
  const DOT = /(^|[^\d.,])(\d{1,2})[.-](\d{1,2})(?![\d])/g;
  const PREPOSITION = /^(в|на|по|из|от|до|за|п|пп|и|или|к|о|с|не|но)$/;
  // служебные слова не ищутся, если в запросе есть другие: они встречаются в каждом тексте
  const STOP = new Set(('а без бы в во вот для до его ее ей если есть же за и из или им их к как ко ли мне мы на над не нет ни но о об он она они от по под при с со '
    + 'та так такое такой то тот ты у уже чем что чтобы эта эти это этот я').split(' ').map(fold));

  function latVariants(letters) {
    let res = [''];
    for (const ch of letters) {
      const opts = /[a-z]/.test(ch) ? (LAT[ch] || ch) : ch;
      const next = [];
      for (const r of res) for (const o of opts) next.push(r + o);
      res = next.slice(0, 16);
    }
    return res;
  }
  /** Обозначение в общей записи: буквы, номер, буква после номера; «К-2а» – это и «к2а», и «к2». */
  const codeOf = (letters, n, tail) => latVariants(letters).flatMap((l) => (tail ? [l + Number(n) + latVariants(tail)[0], l + Number(n)] : [l + Number(n)]));
  /** Обозначения и номера текста в общей записи: «К-2» и «K2» дают «к2», «5-2» – «5.2». Вход – после base(). */
  function codesOf(text) {
    const set = new Set();
    for (const m of text.matchAll(CODE)) for (const c of codeOf(m[2], m[3], m[4])) set.add(c);
    for (const m of text.matchAll(DOT)) set.add(`${Number(m[2])}.${Number(m[3])}`);
    return set;
  }
  /** Слово без окончания: «подписка» -> «подпис», «цены» -> «цен». */
  const stem = (w) => (w.length > 5 ? w.slice(0, Math.max(5, w.length - 2)) : /^[а-я]{3,4}[аеиоуыюяй]$/.test(w) ? w.slice(0, -1) : w);
  /** Запрос -> слова: {alts – варианты обозначения; word – слово или его основа; start – слово начинается с неё;
      tail – сколько букв может идти после неё}. */
  function parse(str) {
    let s = ' ' + base(str) + ' ';
    const tokens = [], common = [];
    s = s.replace(/(^|\s)([a-zа-я]{1,3})\s-?\s?(\d{1,3})(?=\s)/g, (m, p, l, n) => (PREPOSITION.test(l) && !/^(к|о|п)$/.test(l) ? m : `${p}${l}-${n}`));
    for (const w of s.split(/[\s,;:!?()«»"“”]+/).filter(Boolean)) {
      const raw = w.replace(/^[.]+|[.]+$/g, '');
      const t = { raw, alts: new Set(), word: '', start: false, tail: Infinity };
      const c = /^([a-zа-я]{1,3})-?0*(\d{1,3})([а-яa-z]?)$/.exec(raw);
      if (c) for (const l of latVariants(c[1])) t.alts.add(l + Number(c[2]) + (c[3] ? latVariants(c[3])[0] : ''));
      const d = /^(\d{1,2})[.-](\d{1,2})$/.exec(raw);
      if (d) t.alts.add(`${Number(d[1])}.${Number(d[2])}`);
      const f = fold(raw);
      if (!t.alts.size) {
        if (!/[a-zа-я0-9]/.test(raw) || (raw.length === 1 && !/\d/.test(raw))) continue;
      }
      const whole = STOP.has(f) || /^[a-zа-я]{2}$/.test(raw);
      t.word = whole ? f : stem(f);
      // короткая основа встречается внутри чужих слов («цен» в «оценка»): её ищут только в начале слова
      t.start = whole || t.word.length < 5;
      if (whole) t.tail = 0;
      else if (t.start && t.word !== f) t.tail = 3;
      (STOP.has(f) ? common : tokens).push(t);
    }
    return tokens.length ? tokens : common;
  }
  /** Что подсказать, если в запросе нечего искать; пустая строка – подсказка не нужна. */
  const hint = (str) => (!str.trim() || parse(str).length ? '' : 'Добавьте номер или ещё одну букву: К-2, ТЗ, DFMEA');
  const isLetter = (c) => c !== undefined && /[a-zа-я0-9]/.test(c);
  /** Место слова в тексте (после fold) начиная с from; -1 – слова нет. */
  function indexOfWord(folded, t, from = 0) {
    for (let i = folded.indexOf(t.word, from); i >= 0; i = folded.indexOf(t.word, i + 1)) {
      if (t.start && isLetter(folded[i - 1])) continue;
      let k = 0;
      while (k <= t.tail && k < 4 && isLetter(folded[i + t.word.length + k])) k += 1;
      if (k <= t.tail) return i;
    }
    return -1;
  }
  /** Есть ли слово запроса в тексте. Обозначение и номер сравниваются целиком: «К-2» – это не начало «К-20». */
  const has = (codes, folded, t) => (t.alts.size ? [...t.alts].some((a) => codes.has(a)) : indexOfWord(folded, t) >= 0);
  function countWord(folded, t, most = 8) {
    let n = 0;
    for (let i = indexOfWord(folded, t); i >= 0 && n < most; i = indexOfWord(folded, t, i + t.word.length)) n += 1;
    return n;
  }
  /** Участки исходного текста, которые совпали с запросом: [[начало, конец]] по возрастанию. */
  function hitRanges(text, tokens) {
    const b = ' ' + base(text) + ' ', f = fold(text), hits = [];
    for (const t of tokens) {
      if (t.alts.size) {
        for (const m of b.matchAll(CODE)) {
          if (codeOf(m[2], m[3], m[4]).some((c) => t.alts.has(c))) hits.push([m.index + m[1].length - 1, m.index + m[0].length - 1]);
        }
        for (const m of b.matchAll(DOT)) if (t.alts.has(`${Number(m[2])}.${Number(m[3])}`)) hits.push([m.index + m[1].length - 1, m.index + m[0].length - 1]);
      } else {
        for (let i = indexOfWord(f, t); i >= 0 && hits.length < 40; i = indexOfWord(f, t, i + t.word.length)) hits.push([i, i + t.word.length]);
      }
    }
    return hits.filter((h) => h[0] >= 0).sort((x, y) => x[0] - y[0]);
  }
  /** Текст элемента для поиска: соседние абзацы, ячейки и строки не склеиваются; skip – что не читать. Работает только в браузере. */
  function textOf(el, skip = () => false) {
    let text = '';
    (function walk(n) {
      if (n.nodeType === 3) text += n.nodeValue;
      if (n.nodeType !== 1 || skip(n)) return;
      n.childNodes.forEach(walk);
      if (/^(P|LI|TR|H[1-6]|DIV|PRE|TD|TH|DT|DD|SUMMARY|FIGCAPTION|BLOCKQUOTE|BR)$/.test(n.tagName)) text += ' ';
    })(el);
    return text.replace(/\s+/g, ' ').trim();
  }
  /** Текст с пометкой найденного; работает только в браузере. */
  function marked(text, tokens) {
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (const [a, b] of hitRanges(text, tokens)) {
      if (a < pos) continue;
      const m = document.createElement('mark');
      m.textContent = text.slice(a, b);
      frag.append(text.slice(pos, a), m);
      pos = b;
    }
    frag.append(text.slice(pos));
    return frag;
  }
  function snippet(text, tokens, before = 80, after = 170) {
    const hits = hitRanges(text, tokens);
    const at = hits.length ? hits[0][0] : 0;
    const a = Math.max(0, at - before), b = Math.min(text.length, at + after);
    const frag = document.createDocumentFragment();
    frag.append(a ? '…' : '', marked(text.slice(a, b), tokens), b < text.length ? '…' : '');
    return frag;
  }

  const api = { base, fold, CODE, DOT, latVariants, codesOf, stem, parse, hint, indexOfWord, has, countWord, hitRanges, textOf, marked, snippet };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KursPoisk = api;
})(typeof self === 'undefined' ? globalThis : self);
