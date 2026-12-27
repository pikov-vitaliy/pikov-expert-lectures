/* Страница «Практика» (praktika.html): поиск по всем заданиям, документам и обозначениям, боковая панель с документом
   рядом с заданием, отметки выполненных шагов, копирование запросов.
   Обозначения ищутся в любой записи: К-2, К2, K2 (латиница), «документ 5-2» и «5.2»; правила записи – в poisk.js.
   Отметки шагов хранятся только в браузере слушателя; без localStorage страница работает так же. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const main = $('#main');
  if (!main || !$('#pr-q')) return;

  /* ---------- раскрыть нужное место по адресу #… ---------- */
  function openChain(el) {
    for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    if (el.tagName === 'DETAILS') el.open = true;
  }
  function goTo(id, flash = true) {
    const el = document.getElementById(id);
    if (!el) return false;
    openChain(el);
    requestAnimationFrame(() => {
      el.scrollIntoView({ block: 'start' });
      const f = el.tagName === 'DETAILS' ? $('summary', el) : el;
      if (f && !f.matches('summary,a,button,input')) f.setAttribute('tabindex', '-1');
      if (f) f.focus({ preventScroll: true });
      if (flash) {
        el.classList.add('pr-flash');
        setTimeout(() => el.classList.remove('pr-flash'), 1800);
      }
    });
    return true;
  }
  const decode = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const fromHash = () => { const id = decode(location.hash.slice(1)); if (id) goTo(id); };
  window.addEventListener('hashchange', fromHash);

  /* ---------- боковая панель ---------- */
  const drawer = $('#pr-drawer'), dBody = $('#pr-drawer-body'), dTitle = $('#pr-drawer-title'), dKind = $('#pr-drawer-kind');
  const dGoto = $('#pr-drawer-goto'), dBack = $('#pr-drawer-back'), dClose = $('#pr-drawer-close');
  const narrow = window.matchMedia('(max-width: 1100px)');
  narrow.addEventListener('change', () => { main.inert = !drawer.hidden && narrow.matches; });
  let stack = [], opener = null;

  function paneSource(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    const item = el.matches('[data-pane]') ? el : el.closest('[data-pane]');
    return item ? { item, el } : null;
  }
  function renderPane(id) {
    const src = paneSource(id);
    if (!src) return false;
    const { item, el } = src;
    dKind.textContent = item.dataset.kind || '';
    dTitle.textContent = item.dataset.title || '';
    dGoto.href = '#' + id;
    const body = (item.querySelector(':scope > .pr-body') || item).cloneNode(true);
    body.removeAttribute('id');
    const innerId = el !== item ? el.id : '';
    let mark = null;
    $$('[id]', body).forEach((x) => { if (innerId && x.id === innerId) mark = x; x.removeAttribute('id'); });
    $$('input[type=checkbox]', body).forEach((x) => { x.disabled = true; });
    $$('.pr-copy, .pr-tcopy, .pr-reset, .pr-up', body).forEach((x) => x.remove());
    $$('.pr-pre', body).forEach((x) => { const p = $('pre', x); if (p) x.replaceWith(p); });
    $$('details', body).forEach((x) => { x.open = true; });
    dBody.replaceChildren(body);
    addCopy(body);
    dBody.scrollTop = 0;
    if (mark) { mark.classList.add('pr-flash'); setTimeout(() => { mark.scrollIntoView({ block: 'start' }); }, 30); }
    dBack.hidden = stack.length < 2;
    return true;
  }
  function openPane(id, from) {
    if (!paneSource(id)) return false;
    if (drawer.hidden) { opener = from || document.activeElement; stack = []; }
    if (stack[stack.length - 1] !== id) stack.push(id);
    if (!renderPane(id)) return false;
    // панель – отдельный шаг истории: «Назад» закрывает её, а страница остаётся
    if (drawer.hidden) history.pushState({ pane: 1 }, '', location.href);
    drawer.hidden = false;
    main.inert = narrow.matches;
    document.body.classList.add('pr-has-drawer');
    if (!drawer.contains(document.activeElement)) dClose.focus({ preventScroll: true });
    return true;
  }
  function closePane() {
    if (drawer.hidden) return;
    drawer.hidden = true;
    main.inert = false;
    document.body.classList.remove('pr-has-drawer');
    stack = [];
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    opener = null;
  }
  const paneState = () => Boolean(history.state && history.state.pane);
  /** Закрыть панель крестиком или Esc: вместе с её шагом истории. */
  function dismissPane() { if (paneState()) history.back(); else closePane(); }
  /** Перейти к месту страницы: шаг панели, если он есть, заменяется шагом перехода. */
  function goFrom(id) {
    history[paneState() ? 'replaceState' : 'pushState'](null, '', '#' + id);
    goTo(id);
  }
  dClose.addEventListener('click', dismissPane);
  dBack.addEventListener('click', () => { stack.pop(); const id = stack[stack.length - 1]; if (id) { renderPane(id); if (dBack.hidden) dClose.focus({ preventScroll: true }); } else dismissPane(); });
  dGoto.addEventListener('click', (e) => {
    e.preventDefault();
    const id = dGoto.getAttribute('href').slice(1);
    closePane();
    goFrom(id);
  });
  // обычная ссылка на место этой же страницы внутри панели: закрыть панель и показать место
  dBody.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.classList.contains('pr-ref') || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const id = decode(a.getAttribute('href').slice(1));
    closePane();
    goFrom(id);
  });
  window.addEventListener('popstate', () => {
    if (!drawer.hidden) { closePane(); return; }
    if (!paneState()) fromHash();
  });
  // страница открыта заново с шага панели: самой панели уже нет
  if (paneState()) history.replaceState(null, '', location.href);
  // Esc закрывает верхнее: если открыт поиск по сайту, панель остаётся
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !drawer.hidden && !document.querySelector('dialog[open]')) { e.preventDefault(); dismissPane(); } });

  // ссылка на документ, задание или обозначение открывается сбоку; с Ctrl, Cmd, Shift и средней кнопкой – как обычная ссылка
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a.pr-ref');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const id = decode((a.getAttribute('href') || '').replace(/^#/, ''));
    if (openPane(id, a)) e.preventDefault();
  });

  /* ---------- копирование запросов и таблиц ---------- */
  async function copyText(text, node) {
    try { await navigator.clipboard.writeText(text); return true; } catch (err) { /* ниже – запасной способ */ }
    try {
      const box = node.closest('details');
      if (box) box.open = true;
      const r = document.createRange();
      r.selectNodeContents(node);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      return document.execCommand('copy');
    } catch (err) { return false; }
  }
  function say(button, ok, label) {
    button.textContent = ok ? 'Скопировано' : 'Выделено: Ctrl+C';
    setTimeout(() => { button.textContent = label; }, 2000);
  }
  function copyButton(label, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pr-copy';
    b.textContent = label;
    b.addEventListener('click', async (e) => { e.preventDefault(); e.stopPropagation(); say(b, await fn(), label); });
    return b;
  }
  function tableText(t) {
    return $$('tr', t).map((tr) => $$('th,td', tr).map((c) => { const k = c.cloneNode(true); $$('br', k).forEach((x) => x.replaceWith(' / ')); return k; }).map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join('\t')).join('\n');
  }
  // таблица копируется и разметкой (для Word), и текстом с табуляцией (для Excel и чата)
  async function copyTable(t) {
    const clean = t.cloneNode(true);
    $$('a', clean).forEach((a) => a.replaceWith(document.createTextNode(a.textContent)));
    $$('*', clean).forEach((x) => { x.removeAttribute('id'); x.removeAttribute('class'); x.removeAttribute('title'); });
    clean.setAttribute('border', '1');
    clean.setAttribute('style', 'border-collapse:collapse');
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([clean.outerHTML], { type: 'text/html' }),
        'text/plain': new Blob([tableText(t)], { type: 'text/plain' }),
      })]);
      return true;
    } catch (err) { return copyText(tableText(t), t); }
  }
  function addCopy(root) {
    $$('details.pr-prompt', root).forEach((d) => {
      const sum = $('summary', d), pre = $('pre', d);
      if (!pre || $('.pr-copy', sum)) return;
      sum.append(copyButton('Копировать запрос', () => copyText(pre.textContent.replace(/\n$/, ''), pre)));
    });
    $$('pre', root).forEach((pre) => {
      if (pre.closest('details.pr-prompt') || pre.parentElement.classList.contains('pr-pre')) return;
      const box = document.createElement('div');
      box.className = 'pr-pre';
      pre.replaceWith(box);
      box.append(pre, copyButton('Копировать', () => copyText(pre.textContent.replace(/\n$/, ''), pre)));
    });
    $$('.table-wrap', root).forEach((w) => {
      const t = $('table', w);
      if (!t || (w.nextElementSibling && w.nextElementSibling.classList.contains('pr-tcopy'))) return;
      const p = document.createElement('p');
      p.className = 'pr-tcopy';
      p.append(copyButton('Копировать таблицу', () => copyTable(t)));
      w.after(p);
    });
  }
  addCopy(main);

  /* ---------- отметки шагов ---------- */
  const KEY = 'kamaz-praktika-shagi';
  // каждое поле – отдельный ключ: две открытые вкладки не затирают отметки друг друга
  const store = {
    has(k) { try { return localStorage.getItem(`${KEY}:${k}`) === '1'; } catch (e) { return false; } },
    set(k, v) { try { if (v) localStorage.setItem(`${KEY}:${k}`, '1'); else localStorage.removeItem(`${KEY}:${k}`); } catch (e) { /* без хранилища отметки живут до закрытия страницы */ } },
  };
  // браузер может запретить хранение: пробная запись показывает это сразу, до первой отметки
  const canStore = (() => {
    try {
      localStorage.setItem(`${KEY}:proba`, '1');
      const ok = localStorage.getItem(`${KEY}:proba`) === '1';
      localStorage.removeItem(`${KEY}:proba`);
      return ok;
    } catch (e) { return false; }
  })();
  const noStore = $('#pr-nostore');
  if (noStore && !canStore) noStore.hidden = false;
  const ticks = $$('input[data-step]', main);
  const totalN = $('#pr-total-n'), totalFill = $('#pr-total-fill'), cont = $('#pr-continue');
  const firstOpen = () => ticks.find((b) => !b.checked);
  function total() {
    if (!totalN || !ticks.length) return;
    const n = ticks.filter((b) => b.checked).length;
    totalN.textContent = `${n} из ${ticks.length}`;
    totalFill.style.setProperty('--done', `${(n / ticks.length * 100).toFixed(1)}%`);
    cont.textContent = n === 0 ? 'Начать' : n === ticks.length ? 'Всё заполнено' : 'Продолжить с места остановки';
  }
  function progress(route) {
    const boxes = $$('input[data-step]', route);
    const n = boxes.filter((b) => b.checked).length;
    const el = $('.pr-progress', route);
    if (el) { el.textContent = n ? `${n} из ${boxes.length}` : ''; el.classList.toggle('is-full', n === boxes.length && n > 0); }
  }
  const routes = $$('.pr-route'), resets = [];
  /** Счётчики всех разделов, общий счёт и кнопки сброса – по нынешним отметкам. */
  function recount() {
    routes.forEach(progress);
    total();
    resets.forEach((show) => show());
  }
  /** Кнопка сброса отметок boxes: 10 секунд после нажатия она возвращает снятое. */
  function resetButton(button, boxes, question) {
    const label = button.textContent;
    let taken = [], timer = 0;
    const show = () => { button.hidden = !taken.length && !boxes.some((b) => b.checked); };
    const forget = () => { clearTimeout(timer); taken = []; button.textContent = label; show(); };
    button.addEventListener('click', () => {
      if (taken.length) {
        taken.forEach((b) => { b.checked = true; store.set(b.dataset.step, true); });
        forget();
      } else {
        const now = boxes.filter((b) => b.checked);
        if (!now.length || (question && !window.confirm(question))) return;
        taken = now;
        taken.forEach((b) => { b.checked = false; store.set(b.dataset.step, false); });
        button.textContent = 'Отметки сняты. Вернуть';
        timer = setTimeout(forget, 10000);
      }
      recount();
    });
    resets.push(show);
  }
  routes.forEach((route) => {
    const boxes = $$('input[data-step]', route), reset = $('.pr-reset', route);
    boxes.forEach((b) => {
      b.checked = store.has(b.dataset.step);
      b.addEventListener('change', () => { store.set(b.dataset.step, b.checked); recount(); });
    });
    if (reset) resetButton(reset, boxes, '');
  });
  const resetAll = $('#pr-reset-all');
  if (resetAll) resetButton(resetAll, ticks, 'Снять все отметки? Файл Word не изменится.');
  recount();
  window.addEventListener('storage', (e) => {
    if (!e.key || !e.key.startsWith(KEY + ':')) return;
    const b = ticks.find((x) => x.dataset.step === e.key.slice(KEY.length + 1));
    if (!b) return;
    b.checked = e.newValue === '1';
    recount();
  });
  if (cont) cont.addEventListener('click', () => {
    const b = firstOpen() || ticks[0];
    const item = b && b.closest('.pr-field');
    if (!item) return;
    const route = b.closest('details.pr-route');
    $$('details.pr-route').forEach((d) => { if (d !== route) d.open = false; });
    goTo(item.id);
  });

  /* ---------- развернуть / свернуть всё ---------- */
  const toggleAll = (open) => $$('details.pr-item, details.pr-sub, details.pr-prompt', main).forEach((d) => { d.open = open; });
  $$('[data-pr-all]').forEach((b) => b.addEventListener('click', () => toggleAll(b.dataset.prAll === 'open')));
  // печатается то, что открыто: раскрыт хотя бы один документ – закрытые, карта и первый экран на бумагу не идут (praktika.css);
  // всё целиком – кнопкой «Развернуть всё»
  window.addEventListener('beforeprint', () => {
    const items = $$('details.pr-item', main), open = items.filter((d) => d.open).length;
    document.body.classList.toggle('pr-print-open', open > 0 && open < items.length);
  });
  window.addEventListener('afterprint', () => document.body.classList.remove('pr-print-open'));

  /* ---------- поиск ---------- */
  const q = $('#pr-q'), out = $('#pr-results'), list = $('#pr-results-list'), count = $('#pr-results-count'), clear = $('#pr-clear');
  const { base, fold, codesOf, parse, hint, indexOfWord, countWord, textOf, marked, snippet } = window.KursPoisk;
  let index = null;
  function build() {
    if (index) return index;
    index = [];
    const service = (n) => n.matches('script,style,.pr-copy,.pr-tcopy,.pr-noindex,.pr-up,.pr-tick');
    const add = (el, kind, label, mod, title, text, code, sub = false) => {
      const nt = base(title), nx = base(text);
      index.push({ id: el.id, kind, sub, label, mod, title, text, nt: fold(title), nx: fold(text), boost: el.dataset.book ? 20 : 0, code: code ? codesOf(' ' + base(code) + ' ') : new Set(), tCodes: codesOf(' ' + nt + ' '), xCodes: codesOf(' ' + nx + ' ') });
    };
    $$('[data-idx]', main).forEach((el) => {
      const body = el.querySelector(':scope > .pr-body') || el;
      const { idx, kind = '', mod = '', title = '', code = '' } = el.dataset;
      add(el, idx, kind, mod, title, textOf(body, (n) => service(n) || (n !== body && n.hasAttribute('data-idx'))), code);
      // поля тетради и подзадания – отдельными записями: поиск приводит прямо к ним
      $$('.pr-field[id]', body).forEach((f) => add(f, idx, kind, mod, `${title} · ${$('h4', f).textContent.trim()}`, textOf(f, service), '', true));
      const heads = $$('h3[id],h4[id]', body);
      heads.forEach((h) => {
        const nodes = [], lvl = h.tagName;
        for (let n = h.nextElementSibling; n && !(/^H[1-4]$/.test(n.tagName) && n.tagName <= lvl); n = n.nextElementSibling) nodes.push(n);
        add(h, idx, kind, mod, `${title} · ${h.textContent.trim()}`, nodes.map((n) => textOf(n, service)).join(' '), '', true);
      });
    });
    return index;
  }
  const WEIGHT = { code: 8, route: 7, doc: 6, task: 6, sub: 4, home: 5, other: 1 };
  function score(e, tokens) {
    let total = 0;
    for (const t of tokens) {
      let s = 0;
      for (const a of t.alts) {
        if (e.code.has(a)) s = Math.max(s, (e.code.size > 5 ? 90 : 120) + e.boost);
        if (e.tCodes.has(a)) s = Math.max(s, 45);
        if (e.xCodes.has(a)) s = Math.max(s, 16);
      }
      if (!t.alts.size) {
        const i = indexOfWord(e.nt, t), n = countWord(e.nx, t);
        if (i >= 0) s = Math.max(s, 34 + (i === 0 ? 6 : 0));
        if (n) s = Math.max(s, 8 + Math.min(6, n - 1));
      }
      if (!s) return 0;
      total += s;
    }
    return total + (e.sub ? WEIGHT.sub : WEIGHT[e.kind] || 0);
  }
  function resultItem(e, tokens) {
    const li = document.createElement('li'), a = document.createElement('a'), badge = document.createElement('span'), t = document.createElement('b'), sn = document.createElement('span');
    a.className = 'pr-hit';
    a.href = '#' + e.id;
    a.dataset.go = e.id;
    badge.className = `pr-badge pr-badge-${e.kind}`;
    badge.textContent = e.label;
    t.append(marked(e.title, tokens));
    sn.className = 'pr-snip';
    sn.append(snippet(e.text, tokens));
    a.append(badge, t, sn);
    li.append(a);
    if (paneSource(e.id)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pr-side';
      b.dataset.side = e.id;
      b.textContent = 'Открыть сбоку';
      b.setAttribute('aria-label', 'Открыть сбоку: ' + e.title);
      li.append(b);
    }
    return li;
  }
  let filter = 'all', mod = '';
  function run() {
    const str = q.value.trim();
    clear.hidden = !str;
    const tokens = parse(str);
    const url = new URL(location.href);
    if (str) url.searchParams.set('q', str); else url.searchParams.delete('q');
    try { history.replaceState(history.state, '', url); } catch (e) { /* причина: у файла, открытого с диска, адрес менять нельзя */ }
    if (!tokens.length) {
      count.textContent = hint(str);
      list.replaceChildren();
      out.hidden = !count.textContent;
      return;
    }
    let found = build().map((e) => [score(e, tokens), e]).filter((x) => x[0] > 0);
    if (mod) found = found.filter((x) => x[1].mod.split(' ').includes(mod));
    const total = found.length;
    if (filter !== 'all') found = found.filter((x) => filter.split(',').includes(x[1].kind));
    found.sort((x, y) => y[0] - x[0]);
    const top = found.slice(0, 40);
    const only = /^м([1-5])$/.exec(tokens.length === 1 ? [...tokens[0].alts].find((a) => /^м[1-5]$/.test(a)) || '' : '');
    count.textContent = top.length
      ? `Найдено: ${found.length}${found.length < total ? ` (всего ${total})` : ''}${found.length > 40 ? ', показаны первые 40' : ''}`
      : only ? `Модуль ${only[1]} выбирают кнопкой «М${only[1]}» под строкой поиска: нажмите её и введите слово`
      : 'Ничего не найдено. Попробуйте одно обозначение (К-2, Ф-2, документ 3.2) или одно слово из задания.';
    list.replaceChildren(...top.map(([, e]) => resultItem(e, tokens)));
    out.hidden = false;
    // поиск начат внизу страницы: выдача – сразу под строкой поиска
    const r = out.getBoundingClientRect();
    if (r.top > window.innerHeight * 0.8 || r.top < 120) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 190), behavior: 'instant' });
  }
  if ('requestIdleCallback' in window) requestIdleCallback(() => build(), { timeout: 4000 });
  let timer = 0;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 120); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); run(); const first = $('.pr-hit', list); if (first) first.focus(); }
    if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; run(); }
  });
  clear.addEventListener('click', () => { q.value = ''; run(); q.focus(); });
  $$('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.filter;
    $$('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (q.value.trim()) run(); else q.focus();
  }));
  $$('[data-mod-filter]').forEach((b) => b.addEventListener('click', () => {
    mod = mod === b.dataset.modFilter ? '' : b.dataset.modFilter;
    $$('[data-mod-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.modFilter === mod)));
    if (q.value.trim()) run(); else q.focus();
  }));
  list.addEventListener('click', (e) => {
    const side = e.target.closest('[data-side]');
    if (side) { openPane(side.dataset.side, side); return; }
    const a = e.target.closest('[data-go]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    goFrom(a.dataset.go);
  });
  $$('[data-try]').forEach((b) => b.addEventListener('click', () => { q.value = b.dataset.try; run(); q.focus(); out.scrollIntoView({ block: 'nearest' }); }));
  // клавиша «/» – к поиску
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) return;
    e.preventDefault();
    q.focus();
    q.select();
  });

  const start = new URL(location.href).searchParams.get('q');
  if (start) { q.value = start; run(); }
  if (location.hash) setTimeout(fromHash, 60);
})();
