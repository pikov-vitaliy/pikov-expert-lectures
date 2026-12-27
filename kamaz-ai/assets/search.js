/* Поиск по сайту: кнопка .site-search-open в шапке, форма .site-search-form на странице, клавиша «/» и окно с результатами.
   Указатель assets/search-index.json и правила записи слов poisk.js загружаются при первом открытии.
   Адрес с «#poisk» открывает окно сразу: туда ведёт ссылка «Поиск» со страниц материалов, где этого сценария нет.
   На «Практике» клавиша «/» остаётся за её собственным поиском. Без JavaScript кнопка и форма скрыты. */
(() => {
  'use strict';
  const own = document.currentScript;
  const buttons = Array.from(document.querySelectorAll('.site-search-open')), forms = Array.from(document.querySelectorAll('.site-search-form'));
  if (!own || !buttons.length || typeof HTMLDialogElement === 'undefined') return;
  const assets = new URL('.', own.src), site = new URL('..', own.src), version = new URL(own.src).search;
  const LABEL = 'Вопрос, термин или задание';
  const ORDER = { термин: 5, вопрос: 4, задание: 3, лекция: 2, совет: 2, документ: 1 };
  const MOST = 30;

  /* ---------- загрузка ---------- */
  let loading = null;
  function script(url) {
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = ok;
      s.onerror = () => no(new Error(`не загрузился ${url}`));
      document.head.append(s);
    });
  }
  function load() {
    if (loading) return loading;
    loading = (async () => {
      if (!window.KursPoisk) await script(new URL('poisk.js' + version, assets));
      const res = await fetch(new URL('search-index.json', assets), { cache: 'no-cache' });
      if (!res.ok) throw new Error(`указатель поиска: ответ ${res.status}`);
      const { base, fold, codesOf } = window.KursPoisk;
      return (await res.json()).map((r) => {
        const title = fold(r.t), place = fold(r.g), text = fold(r.x);
        return { r, title, place, text, tCodes: codesOf(` ${base(r.t)} `), gCodes: codesOf(` ${base(r.g)} `), xCodes: codesOf(` ${base(r.x)} `) };
      });
    })();
    loading.catch(() => { loading = null; }); // следующая попытка загрузит заново
    return loading;
  }

  /* ---------- оценка ---------- */
  function weigh(e, t) {
    const { indexOfWord } = window.KursPoisk;
    let s = 0;
    for (const a of t.alts) {
      if (e.tCodes.has(a)) s = Math.max(s, 60);
      if (e.gCodes.has(a)) s = Math.max(s, 40);
      if (e.xCodes.has(a)) s = Math.max(s, 14);
    }
    if (t.alts.size) return s;
    const i = indexOfWord(e.title, t);
    if (i >= 0) return 40 + (i === 0 ? 10 : 0);
    if (indexOfWord(e.place, t) >= 0) return 15;
    return indexOfWord(e.text, t) >= 0 ? 10 : 0;
  }
  /** Записи по убыванию близости. Нет ни одной со всеми словами – те, где слов больше половины. */
  function find(index, str) {
    const { parse, fold } = window.KursPoisk;
    const tokens = parse(str), whole = fold(str).trim();
    if (!tokens.length) return { tokens, found: [], exact: true };
    const rows = index.map((e) => {
      const each = tokens.map((t) => weigh(e, t)), hits = each.filter(Boolean).length;
      const sum = each.reduce((a, b) => a + b, 0) / tokens.length;
      // запрос целиком в заголовке или в названии места весит больше, чем те же слова вразброс
      const phrase = tokens.length > 1 && ` ${e.title} ${e.place} `.includes(whole) ? 30 : 0;
      return { e, hits, score: sum + phrase + (e.title === whole ? 100 : 0) + (ORDER[e.r.k] || 0) };
    });
    const exact = rows.some((x) => x.hits === tokens.length);
    const need = exact ? tokens.length : Math.floor(tokens.length / 2) + 1;
    const found = rows.filter((x) => x.hits >= need).sort((a, b) => b.hits - a.hits || b.score - a.score);
    return { tokens, found: found.map((x) => x.e.r), exact };
  }

  /* ---------- окно ---------- */
  let box = null, input, note, list, further, timer = 0, turn = 0;
  function el(tag, props, ...kids) {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  }
  function make() {
    input = el('input', { type: 'search', id: 'ss-q', name: 'q', autocomplete: 'off', spellcheck: false, placeholder: 'Например: токен, цена, DFMEA, К-2' });
    note = el('p', { className: 'ss-note' });
    note.setAttribute('role', 'status');
    list = el('ol', { className: 'ss-list' });
    further = el('a', { className: 'ss-further', hidden: true }, 'Искать в полных текстах заданий и документов');
    const close = el('button', { type: 'button', className: 'ss-close' }, '✕');
    close.setAttribute('aria-label', 'Закрыть поиск');
    const label = el('label', { htmlFor: 'ss-q' }, LABEL);
    box = el('dialog', { className: 'ss-box' }, el('div', { className: 'ss-head' }, label, close, input), el('div', { className: 'ss-body' }, note, list, further));
    box.setAttribute('aria-label', 'Поиск по курсу');
    document.body.append(box);
    close.addEventListener('click', () => box.close());
    // нажатие мимо окна закрывает его: у <dialog> это нажатие приходится на него самого, а не на содержимое
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => document.documentElement.classList.remove('ss-lock'));
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 120); });
    box.addEventListener('keydown', keys);
    list.addEventListener('click', go);
  }
  function keys(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // сочетания браузера
    const links = Array.from(list.querySelectorAll('a'));
    const at = links.indexOf(document.activeElement);
    if (e.key === 'Enter' && e.target === input) {
      e.preventDefault();
      clearTimeout(timer);
      run().then(() => { const a = list.querySelector('a'); if (a) a.focus(); });
    } else if (e.key === 'ArrowDown' && links.length) {
      e.preventDefault();
      links[Math.min(at + 1, links.length - 1)].focus();
    } else if (e.key === 'ArrowUp' && at >= 0) {
      e.preventDefault();
      (at ? links[at - 1] : input).focus();
    }
  }
  function row(r, tokens) {
    const { marked, snippet } = window.KursPoisk;
    return el('li', {}, el('a', { href: new URL(r.u, site).href },
      el('span', { className: 'ss-kind' }, r.k), el('b', {}, marked(r.t, tokens)),
      el('span', { className: 'ss-place' }, r.g), el('span', { className: 'ss-text' }, snippet(r.x, tokens, 60, 110))));
  }
  async function run() {
    const str = input.value.trim(), mine = ++turn;
    further.href = new URL('praktika.html?q=' + encodeURIComponent(str), site).href;
    further.hidden = !str;
    if (!str) {
      note.textContent = 'Ищет по вопросам, глоссарию, советам, лекциям, заданиям и документам кейса.';
      list.replaceChildren();
      load().catch(() => {}); // причина: заранее, пока человек печатает; о неудаче скажет поиск ниже
      return;
    }
    let index;
    try { index = await load(); } catch (err) {
      if (mine !== turn) return;
      list.replaceChildren();
      note.textContent = 'Поиск не загрузился. Проверьте связь и повторите запрос.';
      return;
    }
    if (mine !== turn) return; // пока указатель загружался, запрос изменился
    const { tokens, found, exact } = find(index, str);
    const n = found.length;
    if (!tokens.length) note.textContent = window.KursPoisk.hint(str);
    else if (!n) note.textContent = 'Ничего не найдено. Попробуйте одно слово, термин или обозначение.';
    else note.textContent = (exact ? `Найдено: ${n}` : `Всех слов сразу нет нигде, похожих записей: ${n}`) + (n > MOST ? `, показаны первые ${MOST}` : '');
    list.replaceChildren(...found.slice(0, MOST).map((r) => row(r, tokens)));
    list.parentNode.scrollTop = 0; // прокручивается не сам список, а .ss-body вокруг него
  }
  function go(e) {
    const a = e.target.closest('a');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    const to = new URL(a.href), here = to.pathname === location.pathname && to.hash;
    box.close();
    // то же место этой же страницы: перехода не будет, а открыть его всё равно нужно
    if (here && to.hash === location.hash) { e.preventDefault(); window.dispatchEvent(new HashChangeEvent('hashchange')); const t = document.getElementById(to.hash.slice(1)); if (t) t.scrollIntoView(); }
  }
  function open(query) {
    if (!box) make();
    if (query !== undefined) input.value = query;
    document.documentElement.classList.add('ss-lock');
    if (!box.open) box.showModal();
    input.focus();
    input.select();
    run();
  }

  /* ---------- входы ---------- */
  buttons.forEach((b) => {
    const text = b.textContent.trim();
    b.replaceChildren(el('span', { className: 'ss-icon', ariaHidden: 'true' }), el('span', { className: 'ss-word' }, text));
    b.setAttribute('aria-label', `${text}: ${LABEL.toLowerCase()}`);
    b.title = document.querySelector('#pr-q') ? 'Поиск по курсу' : 'Поиск по курсу, клавиша «/»';
    b.hidden = false;
    b.addEventListener('click', () => open());
  });
  forms.forEach((f) => {
    f.hidden = false;
    f.addEventListener('submit', (e) => { e.preventDefault(); open(new FormData(f).get('q') || ''); });
  });
  function called() { if (location.hash === '#poisk') open(); }
  window.addEventListener('hashchange', called);
  called();
  // при загрузке браузер переходит к якорю уже после сценария и снимает фокус с поля
  window.addEventListener('load', () => setTimeout(() => { if (box && box.open) input.focus(); }));
  if (!document.querySelector('#pr-q')) document.addEventListener('keydown', (e) => {
    const at = document.activeElement;
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (box && box.open) || (at && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)))) return;
    e.preventDefault();
    open();
  });
})();
